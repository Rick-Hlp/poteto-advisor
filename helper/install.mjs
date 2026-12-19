#!/usr/bin/env node
// Installs or uninstalls the Poteto Advisor local helper as a macOS LaunchAgent
// using Mira's embedded Node runtime (ELECTRON_RUN_AS_NODE=1).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDir } from './advisor-helper.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
const DATA = dataDir();
const LABEL = 'pro.poteto-advisor.helper';
const args = process.argv.slice(2);
const has = (k) => args.includes(k);

function miraRuntime() {
  if (process.platform === 'darwin') {
    for (const p of ['/Applications/Mira.app/Contents/MacOS/Mira', path.join(os.homedir(), 'Applications/Mira.app/Contents/MacOS/Mira')]) {
      if (fs.existsSync(p)) return p;
    }
  }
  return process.execPath;
}

const plistPath = path.join(os.homedir(), 'Library', 'LaunchAgents', LABEL + '.plist');

if (has('--uninstall')) {
  if (process.platform === 'darwin') {
    try { execFileSync('launchctl', ['bootout', 'gui/' + process.getuid() + '/' + LABEL], { stdio: 'ignore' }); } catch (_) { /* not loaded */ }
    fs.rmSync(plistPath, { force: true });
  }
  console.log('已移除土豆参谋本机助手开机自启（数据目录保留在 ' + DATA + '）');
  process.exit(0);
}

const app = path.join(DATA, 'app');
fs.mkdirSync(path.join(app, 'helper'), { recursive: true });
fs.mkdirSync(path.join(app, 'src'), { recursive: true });
for (const f of ['advisor-helper.mjs', 'host.mjs', 'context-reader.mjs', 'composer.mjs', 'audit-context.mjs', 'strategy-loader.mjs', 'model-runner.mjs']) {
  fs.copyFileSync(path.join(HERE, f), path.join(app, 'helper', f));
}
fs.copyFileSync(path.join(ROOT, 'src', 'prompts.mjs'), path.join(app, 'src', 'prompts.mjs'));
fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ type: 'module', private: true }) + '\n');

const runtime = miraRuntime();
const script = path.join(app, 'helper', 'advisor-helper.mjs');
const electron = /Mira(\.exe)?$/i.test(runtime);

if (process.platform === 'darwin') {
  const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  fs.mkdirSync(path.dirname(plistPath), { recursive: true });
  const plistXml = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${LABEL}</string>
  <key>ProgramArguments</key><array><string>${xml(runtime)}</string><string>${xml(script)}</string></array>
  <key>EnvironmentVariables</key><dict>${electron ? '<key>ELECTRON_RUN_AS_NODE</key><string>1</string>' : ''}<key>POTETO_ADVISOR_DATA</key><string>${xml(DATA)}</string><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(path.join(DATA, 'launchd.log'))}</string>
  <key>StandardErrorPath</key><string>${xml(path.join(DATA, 'launchd.log'))}</string>
</dict></plist>
`;
  fs.writeFileSync(plistPath, plistXml);
  execFileSync('plutil', ['-lint', plistPath], { stdio: 'inherit' });

  const dom = 'gui/' + process.getuid();
  try { execFileSync('launchctl', ['bootout', dom + '/' + LABEL], { stdio: 'ignore' }); } catch (_) { /* not loaded */ }
  for (let k = 0; ; k++) {
    try {
      execFileSync('launchctl', ['bootstrap', dom, plistPath], { stdio: 'pipe' });
      break;
    } catch (e) {
      if (k >= 10) throw e;
      execFileSync('sleep', ['0.5']);
    }
  }
  console.log('已装好并启动土豆参谋本机助手：' + plistPath);
} else {
  console.log('非 macOS 平台，请手动运行：' + (electron ? 'ELECTRON_RUN_AS_NODE=1 ' : '') + runtime + ' ' + script);
}
console.log('数据与日志目录：' + DATA);
