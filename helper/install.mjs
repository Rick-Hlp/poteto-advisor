#!/usr/bin/env node
// Installs or uninstalls the Poteto Advisor local helper as a login item
// using Mira's embedded Node runtime (ELECTRON_RUN_AS_NODE=1):
//   macOS:   LaunchAgent  ~/Library/LaunchAgents/pro.poteto-advisor.helper.plist
//   Windows: Startup VBS  %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\poteto-advisor-helper.vbs
//   Linux:   systemd user unit, or XDG Autostart when no user manager is available
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { VERSION, isMainModule, readPidRecord, stopPreviousInstance } from './advisor-helper.mjs';
import { mirasimHome } from './host.mjs';
import { configPath, dataDir, defaultStrategyDir, resolveStrategyDir } from './config.mjs';
import { ensureSeedStrategies } from './strategy-loader.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);
export const LABEL = 'pro.poteto-advisor.helper';
export const WIN_STARTUP_FILE = 'poteto-advisor-helper.vbs';
const LINUX_UNIT = LABEL + '.service';
const LINUX_DESKTOP = LABEL + '.desktop';

export function findLinuxRuntime({ env = process.env, home = os.homedir(), execPath = process.execPath } = {}) {
  const override = env.POTETO_ADVISOR_MIRA_BIN?.trim();
  const dirs = [...(env.PATH || '').split(path.delimiter), path.join(home, '.local', 'bin'), '/opt/Mira', '/opt/mira'];
  const mira = dirs.filter(path.isAbsolute).flatMap((dir) => [path.join(dir, 'mira'), path.join(dir, 'Mira')]);
  const candidates = override
    ? [{ runtime: path.resolve(override), electron: true }]
    : [
        { runtime: env.APPIMAGE || execPath, electron: Boolean(process.versions.electron || env.ELECTRON_RUN_AS_NODE === '1') },
        ...mira.map((runtime) => ({ runtime, electron: true })),
        ...dirs.filter(path.isAbsolute).map((dir) => ({ runtime: path.join(dir, 'node'), electron: false })),
      ];
  for (const { runtime, electron } of candidates) {
    try {
      fs.accessSync(runtime, fs.constants.X_OK);
      const output = execFileSync(runtime, ['-e',
        'if (+process.versions.node.split(".")[0] >= 22 && typeof WebSocket === "function") console.log("poteto-runtime-ready")',
      ], {
        env: { ...env, ELECTRON_RUN_AS_NODE: electron ? '1' : '' },
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        timeout: 3000,
      });
      if (output.trim() === 'poteto-runtime-ready') return { runtime, electron };
    } catch (_) { /* try the next installed runtime */ }
  }
  throw new Error('Linux 需要 Node.js 22+ 或可用的 Mira 内置 Node。自定义 Mira 路径可通过 POTETO_ADVISOR_MIRA_BIN 指定。');
}

export function linuxStartupFiles({ env = process.env, home = os.homedir() } = {}) {
  const config = path.posix.isAbsolute(env.XDG_CONFIG_HOME || '') ? env.XDG_CONFIG_HOME : path.posix.join(home, '.config');
  return {
    unit: path.posix.join(config, 'systemd', 'user', LINUX_UNIT),
    enabled: path.posix.join(config, 'systemd', 'user', 'default.target.wants', LINUX_UNIT),
    desktop: path.posix.join(config, 'autostart', LINUX_DESKTOP),
  };
}

export function buildLinuxLaunchers({ runtime, electron, script, data, launcher, miraHome }) {
  const shellQuote = (s) => "'" + s.replaceAll("'", "'\\''") + "'";
  const systemdQuote = (s) => JSON.stringify(s.replaceAll('%', '%%'));
  // Desktop Entry values split and unescape before Exec parses the quoted argument.
  const desktopQuote = (s) => '"' + s.replaceAll('%', '%%').replace(/["`$\\]/g, '\\$&').replaceAll('\\', '\\\\') + '"';
  const startupLog = path.posix.join(data, 'startup.log');
  return {
    launcher: [
      '#!/bin/sh',
      'umask 077',
      `export POTETO_ADVISOR_DATA=${shellQuote(data)} MIRASIM_HOME=${shellQuote(miraHome)}`,
      electron ? 'export ELECTRON_RUN_AS_NODE=1' : 'unset ELECTRON_RUN_AS_NODE',
      `exec ${shellQuote(runtime)} ${shellQuote(script)} > /dev/null 2>> ${shellQuote(startupLog)}`,
      '',
    ].join('\n'),
    unit: [
      '[Unit]', 'Description=Poteto Advisor local helper',
      '[Service]', 'Type=exec', `ExecStart=:/bin/sh ${systemdQuote(launcher)}`,
      'Restart=on-failure', 'RestartSec=3',
      '[Install]', 'WantedBy=default.target', '',
    ].join('\n'),
    desktop: [
      '[Desktop Entry]', 'Type=Application', 'Name=Poteto Advisor local helper',
      `Exec=/bin/sh ${desktopQuote(launcher)}`, 'Terminal=false', '',
    ].join('\n'),
  };
}

function systemctl(...args) {
  execFileSync('systemctl', ['--user', ...args], { stdio: ['ignore', 'ignore', 'pipe'], timeout: 8000 });
}

function systemdUserAvailable() {
  try {
    systemctl('show-environment');
    return true;
  } catch (_) {
    return false;
  }
}

async function removeLinuxAutostart(files, data, systemd) {
  if (systemd && (fs.existsSync(files.unit) || fs.existsSync(files.enabled))) {
    systemctl('disable', '--now', LINUX_UNIT);
  }
  for (const file of [files.desktop, files.enabled, files.unit]) fs.rmSync(file, { force: true });
  if (systemd) systemctl('daemon-reload');
  await stopPreviousInstance(data, process.pid);
}

async function startLinuxHelper({ files, data, systemd, launchers, launcher }) {
  fs.writeFileSync(launcher, launchers.launcher, { mode: 0o700 });
  fs.chmodSync(launcher, 0o700);
  const file = systemd ? files.unit : files.desktop;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, systemd ? launchers.unit : launchers.desktop);
  const startedAt = Date.now();
  let pid;
  try {
    if (systemd) {
      systemctl('daemon-reload');
      systemctl('enable', '--now', LINUX_UNIT);
    } else {
      const child = spawn(launcher, [], { detached: true, stdio: 'ignore' });
      pid = await new Promise((resolve, reject) => {
        child.once('error', reject);
        child.once('spawn', () => resolve(child.pid));
      });
      child.unref();
    }
    for (let attempt = 0; attempt < 30; attempt++) {
      const record = readPidRecord(data);
      if (record?.at >= startedAt && (systemd || record.pid === pid)) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    throw new Error('助手没有写入启动记录');
  } catch (err) {
    await removeLinuxAutostart(files, data, systemd);
    throw new Error(`${err.message}。请检查 ${path.join(data, 'startup.log')}`, { cause: err });
  }
}

export function findMiraRuntime({
  platform = process.platform,
  env = process.env,
  homeDir = os.homedir(),
  existsSync = fs.existsSync,
  execPath = process.execPath,
} = {}) {
  const join = platform === 'win32' ? path.win32.join : path.posix.join;
  if (platform === 'darwin') {
    for (const p of ['/Applications/Mira.app/Contents/MacOS/Mira', join(homeDir, 'Applications', 'Mira.app', 'Contents', 'MacOS', 'Mira')]) {
      if (existsSync(p)) return p;
    }
  }
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || join(homeDir, 'AppData', 'Local');
    const progFiles = env.ProgramFiles || 'C:\\Program Files';
    const progFilesX86 = env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)';
    for (const p of [
      join(localAppData, 'Programs', 'Mira', 'Mira.exe'),
      join(progFiles, 'Mira', 'Mira.exe'),
      join(progFilesX86, 'Mira', 'Mira.exe'),
    ]) {
      if (existsSync(p)) return p;
    }
  }
  return execPath;
}

export function windowsStartupScriptPath({ env = process.env, homeDir = os.homedir() } = {}) {
  const appData = env.APPDATA || path.win32.join(homeDir, 'AppData', 'Roaming');
  return path.win32.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', WIN_STARTUP_FILE);
}

export function buildWindowsVbs({ runtime, script, data, electron }) {
  const q = (s) => String(s || '').replace(/"/g, '""');
  const lines = [
    'Set sh = CreateObject("WScript.Shell")',
    'Set env = sh.Environment("PROCESS")',
  ];
  if (electron) lines.push('env("ELECTRON_RUN_AS_NODE") = "1"');
  lines.push(`env("POTETO_ADVISOR_DATA") = "${q(data)}"`);
  lines.push(`sh.Run """${q(runtime)}"" ""${q(script)}""", 0, False`);
  const content = lines.join('\r\n') + '\r\n';
  // UTF-16LE with BOM ensures Windows Script Host handles CJK usernames and paths without ANSI corruption.
  return Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(content, 'utf16le')]);
}

export function buildLaunchAgentPlist({ label = LABEL, runtime, script, data, electron }) {
  const xml = (s) => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>${xml(label)}</string>
  <key>ProgramArguments</key><array><string>${xml(runtime)}</string><string>${xml(script)}</string></array>
  <key>EnvironmentVariables</key><dict>${electron ? '<key>ELECTRON_RUN_AS_NODE</key><string>1</string>' : ''}<key>POTETO_ADVISOR_DATA</key><string>${xml(data)}</string><key>PATH</key><string>/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin</string></dict>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><true/>
  <key>ThrottleInterval</key><integer>10</integer>
  <key>ProcessType</key><string>Background</string>
  <key>StandardOutPath</key><string>${xml(path.join(data, 'launchd.log'))}</string>
  <key>StandardErrorPath</key><string>${xml(path.join(data, 'launchd.log'))}</string>
</dict></plist>
`;
}

async function runInstaller() {
  const DATA = dataDir();
  const args = process.argv.slice(2);
  const has = (k) => args.includes(k);
  const plistPath = path.join(os.homedir(), 'Library', 'LaunchAgents', LABEL + '.plist');
  const winScript = process.platform === 'win32'
    ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', WIN_STARTUP_FILE)
    : windowsStartupScriptPath();
  const linux = process.platform === 'linux';
  const linuxFiles = linux ? linuxStartupFiles() : null;
  const systemd = linux && systemdUserAvailable();

  if (has('--uninstall')) {
    if (process.platform === 'darwin') {
      try { execFileSync('launchctl', ['bootout', 'gui/' + process.getuid() + '/' + LABEL], { stdio: 'ignore' }); } catch (_) { /* not loaded */ }
      fs.rmSync(plistPath, { force: true });
    } else if (process.platform === 'win32') {
      await stopPreviousInstance(DATA, process.pid);
      fs.rmSync(winScript, { force: true });
    } else if (linux) {
      await removeLinuxAutostart(linuxFiles, DATA, systemd);
    } else {
      await stopPreviousInstance(DATA, process.pid);
    }
    console.log('已移除土豆参谋本机助手开机自启（数据目录保留在 ' + DATA + '）');
    return;
  }

  const linuxRuntime = linux ? findLinuxRuntime() : null;
  if (linux) await removeLinuxAutostart(linuxFiles, DATA, systemd);

  const app = path.join(DATA, 'app');
  fs.mkdirSync(path.join(app, 'helper'), { recursive: true });
  fs.mkdirSync(path.join(app, 'src'), { recursive: true });
  fs.mkdirSync(path.join(app, 'strategies'), { recursive: true });

  for (const f of [
    'advisor-helper.mjs',
    'config.mjs',
    'host.mjs',
    'context-reader.mjs',
    'composer.mjs',
    'audit-context.mjs',
    'strategy-loader.mjs',
    'model-runner.mjs',
  ]) {
    fs.copyFileSync(path.join(HERE, f), path.join(app, 'helper', f));
  }
  fs.copyFileSync(path.join(ROOT, 'src', 'prompts.mjs'), path.join(app, 'src', 'prompts.mjs'));

  const seedSrcDir = path.join(ROOT, 'strategies');
  if (fs.existsSync(seedSrcDir)) {
    for (const ent of fs.readdirSync(seedSrcDir, { withFileTypes: true })) {
      if (!ent.isFile() || !ent.name.endsWith('.md')) continue;
      fs.copyFileSync(path.join(seedSrcDir, ent.name), path.join(app, 'strategies', ent.name));
    }
  }
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ type: 'module', private: true }) + '\n');

  const resolvedStratDir = resolveStrategyDir();
  if (path.resolve(resolvedStratDir) === path.resolve(defaultStrategyDir())) {
    ensureSeedStrategies(resolvedStratDir, path.join(app, 'strategies'));
  }

  const runtime = linuxRuntime?.runtime || findMiraRuntime();
  const script = path.join(app, 'helper', 'advisor-helper.mjs');
  const electron = linuxRuntime?.electron ?? /Mira(\.exe)?$/i.test(runtime);

  if (process.platform === 'darwin') {
    fs.mkdirSync(path.dirname(plistPath), { recursive: true });
    const plistXml = buildLaunchAgentPlist({ label: LABEL, runtime, script, data: DATA, electron });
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
    console.log(`已装好并启动土豆参谋本机助手 v${VERSION}：${plistPath}`);
  } else if (process.platform === 'win32') {
    await stopPreviousInstance(DATA, process.pid);
    fs.mkdirSync(path.dirname(winScript), { recursive: true });
    fs.writeFileSync(winScript, buildWindowsVbs({ runtime, script, data: DATA, electron }));
    execFileSync('wscript.exe', ['//B', '//Nologo', winScript]);
    console.log(`已装好并启动土豆参谋本机助手 v${VERSION}（Windows 开机自启）：${winScript}`);
  } else if (linux) {
    const launcher = path.join(app, 'start-helper.sh');
    const launchers = buildLinuxLaunchers({ runtime, electron, script, data: DATA, launcher, miraHome: mirasimHome() });
    await startLinuxHelper({ files: linuxFiles, data: DATA, systemd, launchers, launcher });
    console.log(`已装好并启动土豆参谋本机助手 v${VERSION}（${systemd ? 'systemd 用户服务' : 'XDG 登录自启'}）`);
    console.log(`打开 Mira 后验证连接日志：tail -f "${path.join(DATA, 'helper.log')}"（已连上 Mira / 服务的插件）`);
  } else {
    console.log(`当前系统暂不支持自动开机自启，请手动运行本机助手 v${VERSION}：` + (electron ? 'ELECTRON_RUN_AS_NODE=1 ' : '') + runtime + ' ' + script);
  }
  console.log('数据与日志目录：' + DATA);
  console.log('用户配置文件：' + configPath(DATA));
  console.log('策略目录：' + resolvedStratDir);
}

if (isMainModule(process.argv[1], import.meta.url)) {
  runInstaller().catch((err) => {
    console.error('安装土豆参谋本机助手失败：', err && err.message ? err.message : err);
    process.exit(1);
  });
}
