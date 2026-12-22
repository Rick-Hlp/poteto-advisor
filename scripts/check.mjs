#!/usr/bin/env node
// Automated structural verification gate for Poteto Advisor (v0.7.0).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SESSION_PROMPTS } from '../src/prompts.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

function assert(cond, msg) {
  if (!cond) {
    console.error('FAIL:', msg);
    process.exit(1);
  }
  console.log('PASS:', msg);
}

const jsFiles = [
  'src/prompts.mjs',
  'pro.mira/functions.js',
  'pro.mira/ui/panel.js',
  'helper/config.mjs',
  'helper/host.mjs',
  'helper/context-reader.mjs',
  'helper/composer.mjs',
  'helper/audit-context.mjs',
  'helper/strategy-loader.mjs',
  'helper/model-runner.mjs',
  'helper/advisor-helper.mjs',
  'helper/install.mjs',
  'scripts/sync-manifest.mjs',
  'scripts/check.mjs',
  'test/unit.test.mjs',
];

let checkedJs = 0;
for (const rel of jsFiles) {
  const abs = path.join(ROOT, rel);
  assert(fs.existsSync(abs), `file exists: ${rel}`);
  execFileSync(process.execPath, ['--check', abs], { stdio: 'pipe' });
  checkedJs++;
}
console.log(`PASS: node --check verified ${checkedJs} JS/MJS files`);

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8'));
const helperSrc = fs.readFileSync(path.join(ROOT, 'helper/advisor-helper.mjs'), 'utf8');
const panelJs = fs.readFileSync(path.join(ROOT, 'pro.mira/ui/panel.js'), 'utf8');
const helperVerMatch = /export const VERSION = '([^']+)'/.exec(helperSrc);
const panelVerMatch = /const PANEL_VERSION = '([^']+)'/.exec(panelJs);
assert(
  helperVerMatch && helperVerMatch[1] === pkg.version
    && panelVerMatch && panelVerMatch[1] === pkg.version
    && manifest.version === pkg.version,
  `versions aligned across package.json, plugin.json, helper, and panel (${pkg.version})`,
);

const mira = manifest.extensions && manifest.extensions['pro.mira'];
assert(mira && mira.apiVersion === 1, 'plugin.json has pro.mira apiVersion=1');
assert(manifest.license === 'MIT', 'plugin.json license is MIT');
assert(typeof manifest.homepage === 'string' && /^https:\/\//.test(manifest.homepage), 'plugin.json declares https homepage');
assert(
  typeof manifest.description === 'string' && manifest.description.length > 80 && manifest.description.length <= 500,
  `plugin.json English description concise & complete (${manifest.description ? manifest.description.length : 0} <= 500 chars)`,
);
assert(
  typeof mira.descriptionZh === 'string' && mira.descriptionZh.length > 40 && mira.descriptionZh.length <= 240,
  `plugin.json descriptionZh within Mira 240-char limit (${mira.descriptionZh ? mira.descriptionZh.length : 0} chars)`,
);

const licenseText = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
assert(/Lauren Tan/.test(licenseText) && /2026/.test(licenseText) && /MIT/.test(licenseText), 'LICENSE preserves Lauren Tan 2026 MIT notice');

const fnSource = fs.readFileSync(path.join(ROOT, 'pro.mira/functions.js'), 'utf8');
assert(!/\bimport\b/.test(fnSource), 'pro.mira/functions.js contains zero "import" occurrences');
assert(/export async function sync\b/.test(fnSource), 'pro.mira/functions.js exports sync()');
assert(!/'土豆参谋 · '/.test(fnSource), 'pro.mira/functions.js avoids duplicate plugin-title prefix in status.set');

const iconSize = fs.statSync(path.join(ROOT, 'pro.mira/assets/icon.png')).size;
assert(iconSize > 0 && iconSize <= 128 * 1024, `icon.png within 128KB (${iconSize} bytes)`);

assert(typeof mira.cover === 'string' && mira.cover.startsWith('pro.mira/'), 'plugin.json declares cover inside pro.mira/');
const coverAbs = path.join(ROOT, mira.cover);
assert(fs.existsSync(coverAbs), `cover exists: ${mira.cover}`);
const coverSize = fs.statSync(coverAbs).size;
assert(coverSize > 0 && coverSize <= 1024 * 1024, `cover within 1MB (${coverSize} bytes)`);

assert(Array.isArray(mira.screenshots) && mira.screenshots.length >= 1 && mira.screenshots.length <= 5, `plugin.json declares 1..5 screenshots (${mira.screenshots ? mira.screenshots.length : 0})`);
for (let i = 0; i < mira.screenshots.length; i++) {
  const s = mira.screenshots[i];
  assert(s && typeof s.src === 'string' && s.src.startsWith('pro.mira/'), `screenshots[${i}].src inside pro.mira/`);
  const sAbs = path.join(ROOT, s.src);
  assert(fs.existsSync(sAbs), `screenshots[${i}] exists: ${s.src}`);
  const sSize = fs.statSync(sAbs).size;
  assert(sSize > 0 && sSize <= 1024 * 1024, `screenshots[${i}] within 1MB (${sSize} bytes)`);
  assert(typeof s.captionZh === 'string' && s.captionZh.length > 0 && s.captionZh.length <= 140, `screenshots[${i}].captionZh within 140 chars (${s.captionZh ? s.captionZh.length : 0})`);
  assert(typeof s.caption === 'string' && s.caption.length > 0 && s.caption.length <= 140, `screenshots[${i}].caption within 140 chars (${s.caption ? s.caption.length : 0})`);
}

const skillPath = path.join(ROOT, 'skills/poteto-advisor/SKILL.md');
assert(fs.existsSync(skillPath), 'bundled helper skill exists: skills/poteto-advisor/SKILL.md');
const skillText = fs.readFileSync(skillPath, 'utf8');
assert(/^---\s*\nname:\s*poteto-advisor\b/m.test(skillText), 'SKILL.md has valid frontmatter name: poteto-advisor');
assert(/Mira\.exe/.test(skillText) && /Mira\.app/.test(skillText) && /systemctl --user/.test(skillText),
  'SKILL.md covers Windows, macOS, and Linux helper installation');
assert(!/(?:curl|wget)\s+[^\n]*\|\s*(?:sh|bash)|(?:iwr|irm)\s+[^\n]*\|\s*iex/i.test(skillText), 'SKILL.md contains no risky pipe-to-shell instructions');

const mascotPath = path.join(ROOT, 'pro.mira/ui/mascot.png');
assert(fs.existsSync(mascotPath), 'pro.mira/ui/mascot.png exists as standalone image asset');
const mascotBuf = fs.readFileSync(mascotPath);
assert(mascotBuf.length > 0 && mascotBuf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), `mascot.png is valid PNG (${mascotBuf.length} bytes)`);
assert(!fs.existsSync(path.join(ROOT, 'pro.mira/ui/avatars.js')), 'deprecated inline pro.mira/ui/avatars.js removed');
assert(!fs.existsSync(path.join(ROOT, 'pro.mira/assets/poteto-invest.png')), 'dead pro.mira/assets/poteto-invest.png removed');

const panelHtml = fs.readFileSync(path.join(ROOT, 'pro.mira/ui/panel.html'), 'utf8');
assert(panelHtml.includes('src="mascot.png"'), 'panel.html references standalone mascot.png');
assert(!panelHtml.includes('avatars.js'), 'panel.html no longer loads avatars.js');
assert(!panelHtml.includes('data:image/'), 'panel.html contains no inline base64 data URIs');
assert(!/\.\.\/assets\//.test(panelHtml), 'panel.html has no relative ../assets/ paths');
assert(!panelHtml.includes('固化默认') && !panelHtml.includes('带0条上文'), 'panel.html excludes deprecated copy');

// Anti-obfuscation line length check across pro.mira/ text files (market threshold is 5000 chars).
const MAX_UI_LINE_CHARS = 500;
const uiTextFiles = [
  'pro.mira/functions.js',
  'pro.mira/ui/panel.html',
  'pro.mira/ui/panel.css',
  'pro.mira/ui/panel.js',
];
let globalMaxLineBytes = 0;
let globalMaxLineFile = '';
for (const rel of uiTextFiles) {
  const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
  assert(!txt.includes('data:image/'), `${rel} contains zero inline data:image/ URIs`);
  const lines = txt.split(/\r?\n/);
  let fileMaxChars = 0;
  let fileMaxBytes = 0;
  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const bytes = Buffer.byteLength(line, 'utf8');
    if (line.length > fileMaxChars) fileMaxChars = line.length;
    if (bytes > fileMaxBytes) fileMaxBytes = bytes;
    if (bytes > globalMaxLineBytes) {
      globalMaxLineBytes = bytes;
      globalMaxLineFile = `${rel}:${idx + 1}`;
    }
    if (line.length > MAX_UI_LINE_CHARS) {
      assert(false, `${rel}:${idx + 1} line length ${line.length} exceeds ${MAX_UI_LINE_CHARS} chars`);
    }
  }
  console.log(`PASS: ${rel} max line ${fileMaxChars} chars / ${fileMaxBytes} bytes (<= ${MAX_UI_LINE_CHARS} chars)`);
}
console.log(`PASS: pro.mira/ anti-obfuscation line check passed (longest line ${globalMaxLineBytes} bytes at ${globalMaxLineFile})`);

const composerSrc = fs.readFileSync(path.join(ROOT, 'helper/composer.mjs'), 'utf8');
assert(composerSrc.includes('target_mismatch') && composerSrc.includes('undo_conflict'), 'helper/composer.mjs enforces target_mismatch and undo_conflict guards');
assert(!/action:\s*['"]press['"]/.test(composerSrc), 'helper/composer.mjs uses Mira interact action "key" (never invalid "press")');

const runnerSrc = fs.readFileSync(path.join(ROOT, 'helper/model-runner.mjs'), 'utf8');
assert(!/child_process|mirasimBin/.test(runnerSrc), 'helper/model-runner.mjs discovers agents over WebSocket without spawning mirasim CLI');

const installSrc = fs.readFileSync(path.join(ROOT, 'helper/install.mjs'), 'utf8');
assert(
  installSrc.includes('Mira.exe')
    && installSrc.includes('Startup')
    && installSrc.includes('wscript.exe')
    && installSrc.includes("'//B'")
    && installSrc.includes('0xff, 0xfe'),
  'helper/install.mjs supports Windows Startup VBS (UTF-16LE BOM, wscript //B) alongside macOS LaunchAgent',
);

assert(!/space\.ui\.toast\([^)]*\)\.catch/.test(panelJs), 'panel.js never chains .catch() directly on space.ui.toast()');
assert(!/\.\.\/assets\//.test(panelJs), 'panel.js never falls back to broken relative ../assets/ paths');
assert(panelJs.includes('Mira.exe') && panelJs.includes('STORE_INSTALL_CMD_WIN'), 'panel.js ships Windows PowerShell install command');
assert(
  panelHtml.includes('id="quickGuideCard"') && panelHtml.includes('id="btnQuickGuide"') && panelHtml.includes('id="btnGuideLang"'),
  'panel.html includes bilingual top-bar hover quick-guide popover',
);
const statusTooltipMatch = /const STATUS_TOOLTIP = '([^']+)'/.exec(panelJs);
assert(
  statusTooltipMatch
    && !statusTooltipMatch[1].startsWith('土豆参谋')
    && statusTooltipMatch[1].length <= 80,
  `panel.js STATUS_TOOLTIP <= 80 chars without duplicate title prefix (${statusTooltipMatch ? statusTooltipMatch[1].length : 0} chars)`,
);

const app = mira.contributes.apps[0];
assert(app && app.scope === 'session' && Array.isArray(app.surfaces), 'right-rail app declares session scope for zero-config basic mode');
assert(Array.isArray(app.prompts) && app.prompts.length === 3, 'app declares 3 session prompts (stuck, polish, audit)');
assert(
  Array.isArray(mira.permissions)
    && mira.permissions.includes('session:read')
    && mira.permissions.includes('session:prompt'),
  'app declares session:read and session:prompt permissions for offline basic mode',
);
assert(!mira.contributes.slots, 'no inbox.header slot: the only entry is the right rail');

const seedFiles = ['strategies/土豆姐（默认）.md', 'strategies/简洁工程风.md'];
for (const rel of seedFiles) {
  const abs = path.join(ROOT, rel);
  assert(fs.existsSync(abs) && fs.readFileSync(abs, 'utf8').trim().length > 40, `seed strategy template exists: ${rel}`);
}

for (const id of ['stuck', 'polish', 'audit']) {
  const prompt = SESSION_PROMPTS[id];
  const manifestPrompt = app.prompts.find((p) => p.id === id);
  assert(typeof prompt === 'string' && prompt.length > 0 && prompt.length <= 4000, `prompt "${id}" valid (${prompt ? prompt.length : 0})`);
  assert(manifestPrompt && manifestPrompt.prompt === prompt, `plugin.json prompt "${id}" synced with src/prompts.mjs`);
  if (id === 'audit') {
    assert(/绝对只读/.test(prompt) && /受保护规则文件/.test(prompt), 'audit prompt enforces read-only + protected rule file guard');
  }
}

// Anti-personal-path leak check across all tracked/non-ignored repo text files.
const forbiddenPatterns = [
  new RegExp('/Users/' + 'rick', 'i'),
  new RegExp('\u4e2a\u4eba\u6c89\u6dc0'),
  new RegExp('\u5168\u5c40\u5e95\u7ebf'),
];
const ignoreDirs = new Set(['.git', 'node_modules', 'dist-plugin']);
const textExts = new Set(['.js', '.mjs', '.cjs', '.json', '.html', '.css', '.md', '.txt', '.yml', '.yaml']);
let scannedForLeaks = 0;
const leakHits = [];
function walkLeakCheck(dir) {
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ignoreDirs.has(ent.name)) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      walkLeakCheck(full);
    } else if (ent.isFile() && textExts.has(path.extname(ent.name).toLowerCase())) {
      scannedForLeaks++;
      const text = fs.readFileSync(full, 'utf8');
      for (const re of forbiddenPatterns) {
        if (re.test(text)) {
          leakHits.push(`${path.relative(ROOT, full)} matched ${re}`);
        }
      }
    }
  }
}
walkLeakCheck(ROOT);
assert(scannedForLeaks >= 15 && leakHits.length === 0, `personal path leak check scanned ${scannedForLeaks} files (0 hits${leakHits.length ? '; leaks: ' + leakHits.join(', ') : ''})`);

function runMiraPluginCheck() {
  const binDir = path.join(os.homedir(), '.mirasim', 'bin');
  const candidates = process.env.MIRASIM_PUBLISH_BIN
    ? [process.env.MIRASIM_PUBLISH_BIN]
    : (process.platform === 'win32'
        ? [path.join(binDir, 'mirasim-publish.exe'), path.join(binDir, 'mirasim-publish.cmd')]
        : [path.join(binDir, 'mirasim-publish')]);
  for (const bin of candidates) {
    try {
      if (!fs.existsSync(bin)) continue;
      const isCmd = process.platform === 'win32' && /\.cmd$/i.test(bin);
      const out = execFileSync(bin, ['plugin', 'check', ROOT, '--json'], { encoding: 'utf8', shell: isCmd });
      return JSON.parse(out);
    } catch (_) { /* try next candidate */ }
  }
  const macPublishCjs = '/Applications/Mira.app/Contents/Resources/publish-cli.cjs';
  if (process.platform === 'darwin' && fs.existsSync(macPublishCjs)) {
    const out = execFileSync(process.execPath, [macPublishCjs, 'plugin', 'check', ROOT, '--json'], {
      encoding: 'utf8',
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' },
    });
    return JSON.parse(out);
  }
  return null;
}

const parsed = runMiraPluginCheck();
if (parsed) {
  assert(parsed.ok === true && Array.isArray(parsed.findings), 'Mira local plugin validation succeeded');
  for (const finding of parsed.findings) {
    console.log(`Mira ${finding.level}: ${finding.code} (${finding.path})`);
  }
  // Local verification supports the optional, user-installed helper. Report Mira's
  // market-policy diagnostic for that existing installer and fail on other findings.
  const allowedInstallerPaths = ['helper/install.mjs', 'dist-plugin/helper/install.mjs'];
  const unexpected = parsed.findings.filter((finding) => !(
    finding.level === 'warn' && finding.code === 'external_daemon' && allowedInstallerPaths.includes(finding.path)
  ));
  assert(unexpected.length === 0, `mirasim-publish plugin check has no unexpected findings (${parsed.pages.map((p) => `${p.ui}:${p.bytes}B/${p.files}files`).join(', ')})`);
} else {
  console.log('SKIP: mirasim-publish binary not available in current environment');
}
