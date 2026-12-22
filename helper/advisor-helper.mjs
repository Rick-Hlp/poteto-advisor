#!/usr/bin/env node
// Poteto Advisor local helper (本机助手 v0.7.6).
// Bridges the sandboxed Mira right-rail panel to:
//   1. Real-time active room/session binding, live composer draft mirroring, and model inheritance
//   2. Composer insert / full replace (multiline-safe, NEVER sends) / exact undo
//   3. Model & quota discovery and direct-run execution via Mira host (:4970)
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDir, loadUserConfig } from './config.mjs';
import { Host } from './host.mjs';
import { createContextReader } from './context-reader.mjs';
import { createComposer } from './composer.mjs';
import { createModelRunner } from './model-runner.mjs';
import { listStrategies, openStrategyDir, strategyListSignature } from './strategy-loader.mjs';

export const VERSION = '0.7.6';
export const HOST_STATUS_LINE = '提问参谋与草稿改写（只回填不发送）：诊断卡点、改写提问、只读体检规则';
export { dataDir };
const APP_ID = 'advisor';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function canonicalModulePath(p, platform = process.platform) {
  if (!p) return '';
  let raw = String(p);
  if (platform === 'win32') {
    raw = raw.replace(/^\/([a-zA-Z]:[\\/])/, '$1');
  }
  let resolved = platform === 'win32' ? path.win32.resolve(raw) : path.resolve(raw);
  if (platform === process.platform) {
    try {
      resolved = typeof fs.realpathSync.native === 'function'
        ? fs.realpathSync.native(resolved)
        : fs.realpathSync(resolved);
    } catch (_) { /* keep path.resolve fallback */ }
  }
  return platform === 'win32' ? resolved.toLowerCase() : resolved;
}

export function isMainModule(argv1, metaUrl, platform = process.platform) {
  if (!argv1 || !metaUrl) return false;
  return canonicalModulePath(argv1, platform) === canonicalModulePath(fileURLToPath(metaUrl), platform);
}

export function pidFilePath(dir = dataDir()) {
  return path.join(dir, 'helper.pid');
}

export function readPidRecord(dir = dataDir()) {
  const file = pidFilePath(dir);
  try {
    if (!fs.existsSync(file)) return null;
    const raw = fs.readFileSync(file, 'utf8').trim();
    if (!raw) return null;
    if (/^\d+$/.test(raw)) return { pid: Number(raw) };
    const parsed = JSON.parse(raw);
    if (parsed && Number.isInteger(parsed.pid) && parsed.pid > 0) return parsed;
  } catch (_) { /* ignore malformed pid file */ }
  return null;
}

export function writePidRecord(dir = dataDir(), pid = process.pid, scriptPath = fileURLToPath(import.meta.url)) {
  const file = pidFilePath(dir);
  fs.mkdirSync(dir, { recursive: true });
  const payload = JSON.stringify({ pid, v: VERSION, script: scriptPath, at: Date.now() }) + '\n';
  fs.writeFileSync(file, payload, 'utf8');
  return file;
}

export function removePidRecordIfOwned(dir = dataDir(), pid = process.pid) {
  const rec = readPidRecord(dir);
  if (rec && rec.pid === pid) {
    try { fs.rmSync(pidFilePath(dir), { force: true }); } catch (_) { /* ignore */ }
  }
}

export function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return Boolean(e && e.code === 'EPERM');
  }
}

export function readProcessCommandLine(pid, platform = process.platform) {
  if (!Number.isInteger(pid) || pid <= 0) return '';
  try {
    if (platform === 'win32') {
      const out = execFileSync(
        'powershell.exe',
        [
          '-NoProfile',
          '-NonInteractive',
          '-Command',
          `(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}" -ErrorAction SilentlyContinue).CommandLine`,
        ],
        { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 4000, windowsHide: true },
      );
      return String(out || '').trim();
    }
    const out = execFileSync(
      'ps',
      ['-p', String(pid), '-o', 'command='],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 },
    );
    return String(out || '').trim();
  } catch (_) {
    return '';
  }
}

export async function stopPreviousInstance(
  dir = dataDir(),
  currentPid = process.pid,
  { killFn = process.kill, readCmdLineFn = readProcessCommandLine, waitMs = 600 } = {},
) {
  const rec = readPidRecord(dir);
  if (!rec || !rec.pid || rec.pid === currentPid) {
    return { stopped: false, pid: rec ? rec.pid : 0 };
  }
  const oldPid = rec.pid;
  const cmdLine = String(readCmdLineFn(oldPid) || '').trim();
  // Guard against recycled PIDs after reboot/crash: only terminate if the live process really is advisor-helper.mjs.
  if (!cmdLine || !/advisor-helper\.mjs/i.test(cmdLine)) {
    try { fs.rmSync(pidFilePath(dir), { force: true }); } catch (_) { /* ignore */ }
    return { stopped: false, stale: true, pid: oldPid };
  }
  let signaled = false;
  try {
    killFn(oldPid, 'SIGTERM');
    signaled = true;
  } catch (e) {
    if (!e || e.code === 'ESRCH') {
      try { fs.rmSync(pidFilePath(dir), { force: true }); } catch (_) { /* ignore */ }
      return { stopped: false, stale: true, pid: oldPid };
    }
  }
  const deadline = Date.now() + Math.max(50, Number(waitMs) || 600);
  while (signaled && Date.now() < deadline) {
    if (!isProcessAlive(oldPid)) break;
    await sleep(60);
  }
  return { stopped: signaled, pid: oldPid };
}

const DATA = dataDir();
const LOG = path.join(DATA, 'helper.log');

function log(...a) {
  const line = new Date().toISOString() + ' ' + a.join(' ');
  console.log(line);
  try {
    if (fs.existsSync(LOG) && fs.statSync(LOG).size > 2 * 1048576) fs.renameSync(LOG, LOG + '.1');
    fs.appendFileSync(LOG, line + '\n');
  } catch (_) { /* best effort */ }
}

const host = new Host(log);
const contextReader = createContextReader(host, log);
const composer = createComposer(host, log, contextReader);
const runner = createModelRunner(host, log, contextReader);
const seenReq = new Set();

const ops = {
  async ping() {
    return { ok: true, v: VERSION, pid: process.pid, port: host.port, platform: process.platform, at: Date.now() };
  },
  async catalog(args) {
    return runner.discoverOptions({ force: Boolean(args && args.force) });
  },
  async activeContext(args) {
    return contextReader.detectActiveContext((args && args.sessionHint) || null, runner.getCachedCatalog());
  },
  async listTargets() {
    return contextReader.listAvailableTargets(runner.getCachedCatalog());
  },
  async contextMessages(args) {
    return contextReader.listContextMessages(args?.binding);
  },
  async readDraft(args) {
    return composer.readDraft(args || {});
  },
  async insertDraft(args) {
    return composer.insertAtCaret(args || {});
  },
  async replaceDraft(args) {
    return composer.replaceDraft(args || {});
  },
  async runAdvisor(args) {
    return runner.runAdvisor(args || {});
  },
  async abortRun(args) {
    return runner.abortRun(args || {});
  },
  async listStrategies() {
    return listStrategies();
  },
  async openStrategyDir() {
    return openStrategyDir();
  },
};

async function answer(pid, id, op, args) {
  const fn = ops[op];
  try {
    if (['phone', 'web'].includes(args?.clientSurface) && ['activeContext', 'readDraft', 'insertDraft', 'replaceDraft', 'openStrategyDir'].includes(op)) {
      throw Object.assign(new Error('请在主机端操作桌面输入框或目录'), { code: 'invalid_surface' });
    }
    if (!Object.hasOwn(ops, op) || !fn) throw Object.assign(new Error('unknown op: ' + op), { code: 'invalid' });
    const data = await fn(args || {});
    const kv = { ['r.' + id]: { ok: true, data, at: Date.now() } };
    if (op === 'runAdvisor' && !['phone', 'web'].includes(args?.clientSurface)) kv['latest.result'] = data;
    if (op === 'catalog') kv['helper.catalog'] = data;
    if (op === 'activeContext') kv['helper.context'] = data;
    if (op === 'listTargets') kv['helper.targets'] = data;
    if (op === 'listStrategies') kv['helper.strategies'] = data;
    await host.plugin(pid, 'fn.call', { name: 'put', args: { kv } }).catch(async () => {
      for (const [k, v] of Object.entries(kv)) await host.set(pid, k, v);
    });
  } catch (e) {
    const errObj = {
      ok: false,
      code: e.code || 'error',
      err: String(e.message || e),
      ...(e.details ? { details: e.details } : {}),
      at: Date.now(),
    };
    await host.set(pid, 'r.' + id, errObj).catch(() => {});
  }
}

async function sweepOldResults(pid, keys) {
  const now = Date.now();
  for (const k of keys) {
    if (!k.startsWith('r.')) continue;
    const v = await host.get(pid, k).catch(() => null);
    if (!v || !v.at || now - v.at > 180000) {
      await host.remove(pid, k).catch(() => {});
    }
  }
}

async function syncOnce(pid, pendingKv) {
  let q = {};
  let keys = [];
  const hasKv = pendingKv && Object.keys(pendingKv).length > 0;
  try {
    await host.fnBudget(3);
    const r = await host.plugin(pid, 'fn.call', { name: 'sync', args: { kv: hasKv ? pendingKv : {} } });
    q = (r && r.q) || {};
    keys = (r && r.keys) || [];
  } catch (e) {
    if (e.code === 'rate_limited') return { keys: [], syncedKv: false };
    // Fallback if older plugin version without sync function is loaded
    if (hasKv) {
      for (const [k, v] of Object.entries(pendingKv)) {
        await host.set(pid, k, v).catch(() => {});
      }
    }
    try {
      const r = await host.plugin(pid, 'fn.call', { name: 'take', args: {} });
      q = (r && r.q) || {};
      keys = (r && r.keys) || [];
    } catch (_) {
      keys = await host.keys(pid).catch(() => []);
      for (const k of keys) {
        if (!k.startsWith('q.')) continue;
        q[k] = await host.get(pid, k).catch(() => null);
        await host.remove(pid, k).catch(() => {});
      }
    }
  }

  for (const [k, v] of Object.entries(q)) {
    const id = k.slice(2);
    const tag = pid + '\n' + id;
    if (seenReq.has(tag)) continue;
    seenReq.add(tag);
    if (!v || typeof v !== 'object' || !v.op) continue;
    answer(pid, id, v.op, v.args).catch((e) => log('处理请求出错', v.op, e.message || e));
  }
  return { keys, syncedKv: true };
}

async function main() {
  fs.mkdirSync(DATA, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(DATA, 0o700); } catch (_) { /* per-user folder already */ }
  const prev = await stopPreviousInstance(DATA, process.pid);
  if (prev.stopped) {
    log(`已结束旧版助手进程 PID=${prev.pid}，准备接管单实例`);
  }
  writePidRecord(DATA, process.pid);
  const cleanupPid = () => {
    removePidRecordIfOwned(DATA, process.pid);
    host.close();
  };
  process.once('SIGINT', () => { cleanupPid(); process.exit(0); });
  process.once('SIGTERM', () => { cleanupPid(); process.exit(0); });
  process.once('exit', () => removePidRecordIfOwned(DATA, process.pid));

  log(`土豆参谋本机助手 ${VERSION} 启动，数据目录 ${DATA}`);
  let pids = [];
  let pidsAt = 0;
  let statusAnnouncedFor = new Set();
  let hbAt = 0;
  let hbSeq = 0;
  let catAt = 0;
  let catRefreshing = false;
  let pendingCatalog = null;
  let ctxProbeAt = 0;
  let ctxWriteAt = 0;
  let targetsProbeAt = 0;
  let lastTargetsSig = '';
  let lastTargetSig = '';
  let lastFullSig = '';
  let stratProbeAt = 0;
  let lastStratSig = '';
  let lastProtectedSig = '';
  let sweepAt = 0;

  const triggerCatalogRefresh = (force) => {
    if (catRefreshing) return;
    catRefreshing = true;
    runner.discoverOptions({ force })
      .then((cat) => {
        if (cat) {
          pendingCatalog = cat;
          lastFullSig = '';
        }
      })
      .catch((e) => log('刷新模型目录失败：' + (e.message || e)))
      .finally(() => { catRefreshing = false; });
  };

  for (;;) {
    try {
      if (!host.connected) {
        if (!(await host.connect())) {
          await sleep(3000);
          continue;
        }
        pidsAt = 0;
        statusAnnouncedFor = new Set();
        hbAt = 0;
        catAt = 0;
        ctxProbeAt = 0;
        ctxWriteAt = 0;
        targetsProbeAt = 0;
        lastTargetsSig = '';
        lastTargetSig = '';
        lastFullSig = '';
        stratProbeAt = 0;
        lastStratSig = '';
        lastProtectedSig = '';
      }

      const now = Date.now();
      if (now - pidsAt > 20000) {
        const next = await host.pluginIds(APP_ID);
        if (next.join() !== pids.join()) {
          log('服务的插件：' + (next.join('、') || '（暂未找到 poteto-advisor，装好插件后会自动连上）'));
        }
        pids = next;
        pidsAt = now;
        for (const pid of pids) {
          if (statusAnnouncedFor.has(pid)) continue;
          statusAnnouncedFor.add(pid);
          host.plugin(pid, 'status.set', { app: APP_ID, short: '在线', line: HOST_STATUS_LINE }).catch(() => {});
        }
      }

      if (pids.length && (catAt === 0 || now - catAt > 120000)) {
        triggerCatalogRefresh(catAt === 0);
        catAt = now;
      }

      const kvToWrite = {};
      if (pids.length && pendingCatalog) {
        kvToWrite['helper.catalog'] = pendingCatalog;
        pendingCatalog = null;
      }

      if (pids.length && now - ctxProbeAt >= 250) {
        ctxProbeAt = now;
        const ctx = await contextReader.detectActiveContext(null, runner.getCachedCatalog()).catch(() => null);
        if (ctx) {
          const targetSig = `${ctx.kind}|${ctx.targetId}|${ctx.title}|${ctx.window}`;
          const inhKey = ctx.inheritedModel ? `${ctx.inheritedModel.key}:${ctx.inheritedModel.label}` : '';
          const fullSig = `${targetSig}|${ctx.composerFound}|${ctx.contextCount ?? ''}|${inhKey}|${ctx.draftText || ''}`;
          if (targetSig !== lastTargetSig) {
            const mInfo = ctx.inheritedModel ? `${ctx.inheritedModel.sourceLabel}:${ctx.inheritedModel.label}` : '无模型';
            log(`当前绑定目标切换：${ctx.kind} · ${ctx.title || ctx.targetId || '未命名'}（${mInfo}）`);
            lastTargetSig = targetSig;
          }
          if (fullSig !== lastFullSig || now - ctxWriteAt > 15000) {
            kvToWrite['helper.context'] = ctx;
            lastFullSig = fullSig;
            ctxWriteAt = now;
          }
        }
      }

      if (pids.length && (targetsProbeAt === 0 || now - targetsProbeAt >= 10000)) {
        targetsProbeAt = now;
        const targetsData = await contextReader.listAvailableTargets(runner.getCachedCatalog()).catch(() => null);
        if (targetsData && Array.isArray(targetsData.targets)) {
          const sig = targetsData.targets
            .map((t) => `${t.kind}:${t.targetId}:${t.title}:${t.lastActiveAt || 0}`)
            .join('\n');
          if (sig !== lastTargetsSig) {
            kvToWrite['helper.targets'] = targetsData;
            lastTargetsSig = sig;
          }
        }
      }

      if (pids.length && (stratProbeAt === 0 || now - stratProbeAt >= 2000)) {
        stratProbeAt = now;
        const stratScan = listStrategies();
        const sig = strategyListSignature(stratScan);
        if (sig !== lastStratSig) {
          kvToWrite['helper.strategies'] = stratScan;
          lastStratSig = sig;
          log(`已扫描参谋策略目录：${stratScan.strategies.map((s) => s.name).join('、')}（${stratScan.dir}）`);
        }
        const prot = loadUserConfig().protectedFiles;
        const protSig = prot.join('\n');
        if (protSig !== lastProtectedSig) {
          kvToWrite['helper.protectedFiles'] = prot;
          lastProtectedSig = protSig;
        }
      }

      if (pids.length && (now - hbAt >= 5000 || Object.keys(kvToWrite).length > 0)) {
        hbSeq++;
        kvToWrite['helper.hb'] = {
          v: VERSION,
          contextSelection: true,
          pid: process.pid,
          port: host.port,
          seq: hbSeq,
          at: now,
        };
        hbAt = now;
      }

      for (const pid of pids) {
        const { keys } = await syncOnce(pid, kvToWrite);
        if (now - sweepAt > 60000) await sweepOldResults(pid, keys);
      }
      if (now - sweepAt > 60000) sweepAt = now;
      if (seenReq.size > 4000) seenReq.clear();

      await sleep(150);
    } catch (e) {
      if (/is not loaded|offline/.test(String(e.message || e))) pidsAt = 0;
      log('轮询异常：' + (e.message || e));
      await sleep(2000);
    }
  }
}

if (isMainModule(process.argv[1], import.meta.url)) {
  main();
}
export { main, ops };
