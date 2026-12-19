#!/usr/bin/env node
// Automated structural verification gate for Poteto Advisor (v0.3.0).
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
  'pro.mira/ui/avatars.js',
  'pro.mira/ui/panel.js',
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
  execFileSync('node', ['--check', abs], { stdio: 'pipe' });
  checkedJs++;
}
console.log(`PASS: node --check verified ${checkedJs} JS/MJS files`);

const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'plugin.json'), 'utf8'));
const helperSrc = fs.readFileSync(path.join(ROOT, 'helper/advisor-helper.mjs'), 'utf8');
const helperVerMatch = /export const VERSION = '([^']+)'/.exec(helperSrc);
assert(helperVerMatch && helperVerMatch[1] === pkg.version && manifest.version === pkg.version, `versions aligned (${pkg.version})`);

const mira = manifest.extensions && manifest.extensions['pro.mira'];
assert(mira && mira.apiVersion === 1, 'plugin.json has pro.mira apiVersion=1');
assert(manifest.license === 'MIT', 'plugin.json license is MIT');

const licenseText = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8');
assert(/Lauren Tan/.test(licenseText) && /2026/.test(licenseText) && /MIT/.test(licenseText), 'LICENSE preserves Lauren Tan 2026 MIT notice');

const fnSource = fs.readFileSync(path.join(ROOT, 'pro.mira/functions.js'), 'utf8');
assert(!/\bimport\b/.test(fnSource), 'pro.mira/functions.js contains zero "import" occurrences');
assert(/export async function sync\b/.test(fnSource), 'pro.mira/functions.js exports sync()');

const iconSize = fs.statSync(path.join(ROOT, 'pro.mira/assets/icon.png')).size;
assert(iconSize > 0 && iconSize <= 128 * 1024, `icon.png within 128KB (${iconSize} bytes)`);

const avatarsJs = fs.readFileSync(path.join(ROOT, 'pro.mira/ui/avatars.js'), 'utf8');
assert(avatarsJs.includes('data:image/png;base64,') && avatarsJs.includes('"general"') && avatarsJs.includes('"invest"'), 'sandbox inline avatars.js has general + invest data URIs');

const panelHtml = fs.readFileSync(path.join(ROOT, 'pro.mira/ui/panel.html'), 'utf8');
assert(panelHtml.includes('src="data:image/png;base64,'), 'panel.html embeds initial mascot data URI (zero broken-image first paint)');
assert(!panelHtml.includes('__POTETO_GENERAL_URI__'), 'panel.html has no unreplaced URI placeholder');
assert(!/\.\.\/assets\//.test(panelHtml), 'panel.html has no relative ../assets/ paths');
assert(!panelHtml.includes('固化默认') && !panelHtml.includes('带0条上文'), 'panel.html excludes deprecated copy (固化默认 / 带0条上文)');

const composerSrc = fs.readFileSync(path.join(ROOT, 'helper/composer.mjs'), 'utf8');
assert(composerSrc.includes('target_mismatch') && composerSrc.includes('undo_conflict'), 'helper/composer.mjs enforces target_mismatch and undo_conflict guards');

const panelJs = fs.readFileSync(path.join(ROOT, 'pro.mira/ui/panel.js'), 'utf8');
assert(!/space\.ui\.toast\([^)]*\)\.catch/.test(panelJs), 'panel.js never chains .catch() directly on space.ui.toast()');
assert(!/\.\.\/assets\//.test(panelJs), 'panel.js never falls back to broken relative ../assets/ paths');

const app = mira.contributes.apps[0];
// Note: where a right-rail page opens (Bot page vs. 会话 page) is decided by the Mira host's
// global opener stack, not by `scope`. The panel has no session-panel code path, so it declares
// no session scope / prompts / permissions.
assert(app && !app.scope && Array.isArray(app.surfaces), 'right-rail app declared (no session scope)');
assert(!app.prompts, 'app declares no session prompts');
assert(Array.isArray(mira.permissions) && !mira.permissions.includes('session:read') && !mira.permissions.includes('session:prompt'), 'app requests no session permissions');
assert(!mira.contributes.slots, 'no inbox.header slot: the only entry is the right rail');

const promptsSrc = fs.readFileSync(path.join(ROOT, 'src/prompts.mjs'), 'utf8');
assert(!promptsSrc.includes('20261213-全助手规则切换与独有条款核对单.md'), 'src/prompts.mjs has no hardcoded 20261213 checklist path');

for (const id of ['stuck-general', 'polish-general', 'audit-rules']) {
  const prompt = SESSION_PROMPTS[id];
  assert(typeof prompt === 'string' && prompt.length > 0 && prompt.length <= 4000, `prompt "${id}" valid (${prompt ? prompt.length : 0})`);
  if (id === 'audit-rules') {
    assert(/绝对只读/.test(prompt) && /全局底线\.md/.test(prompt), 'audit-rules prompt enforces read-only + global baseline protection');
  }
}

const pubBin = path.join(os.homedir(), '.mirasim', 'bin', 'mirasim-publish');
if (fs.existsSync(pubBin)) {
  const out = execFileSync(pubBin, ['plugin', 'check', ROOT], { encoding: 'utf8' });
  console.log('PASS: mirasim-publish plugin check:\n' + out.trim());
} else {
  console.log('SKIP: mirasim-publish binary not found at ' + pubBin);
}
