#!/usr/bin/env node
// Poteto Advisor local helper (本机助手 v0.3.0).
// Bridges the sandboxed Mira right-rail panel to:
//   1. Real-time active room/session binding, live composer draft mirroring, and model inheritance
//   2. Composer insert / full replace (multiline-safe, NEVER sends) / exact undo
//   3. Model & quota discovery and direct-run execution via Mira host (:4970)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Host } from './host.mjs';
import { createContextReader } from './context-reader.mjs';
import { createComposer } from './composer.mjs';
import { createModelRunner } from './model-runner.mjs';
import { listStrategies, openStrategyDir, strategyListSignature } from './strategy-loader.mjs';

export const VERSION = '0.5.0';
const APP_ID = 'advisor';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function dataDir() {
  if (process.env.POTETO_ADVISOR_DATA) return process.env.POTETO_ADVISOR_DATA;
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'poteto-advisor');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'poteto-advisor');
  }
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'poteto-advisor');
}

const DATA = dataDir();
fs.mkdirSync(DATA, { recursive: true });
try { fs.chmodSync(DATA, 0o700); } catch (_) { /* per-user folder already */ }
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
    if (!fn) throw Object.assign(new Error('unknown op: ' + op), { code: 'invalid' });
    const data = await fn(args || {});
    const kv = { ['r.' + id]: { ok: true, data, at: Date.now() } };
    if (op === 'runAdvisor') kv['latest.result'] = data;
    if (op === 'catalog') kv['helper.catalog'] = data;
    if (op === 'activeContext') kv['helper.context'] = data;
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
  log(`土豆参谋本机助手 ${VERSION} 启动，数据目录 ${DATA}`);
  let pids = [];
  let pidsAt = 0;
  let hbAt = 0;
  let hbSeq = 0;
  let catAt = 0;
  let catRefreshing = false;
  let pendingCatalog = null;
  let ctxProbeAt = 0;
  let ctxWriteAt = 0;
  let lastTargetSig = '';
  let lastFullSig = '';
  let stratProbeAt = 0;
  let lastStratSig = '';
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
        hbAt = 0;
        catAt = 0;
        ctxProbeAt = 0;
        ctxWriteAt = 0;
        lastTargetSig = '';
        lastFullSig = '';
        stratProbeAt = 0;
        lastStratSig = '';
      }

      const now = Date.now();
      if (now - pidsAt > 20000) {
        const next = await host.pluginIds(APP_ID);
        if (next.join() !== pids.join()) {
          log('服务的插件：' + (next.join('、') || '（暂未找到 poteto-advisor，装好插件后会自动连上）'));
        }
        pids = next;
        pidsAt = now;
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

      if (pids.length && now - ctxProbeAt >= 800) {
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

      if (pids.length && (stratProbeAt === 0 || now - stratProbeAt >= 2000)) {
        stratProbeAt = now;
        const stratScan = listStrategies();
        const sig = strategyListSignature(stratScan);
        if (sig !== lastStratSig) {
          kvToWrite['helper.strategies'] = stratScan;
          lastStratSig = sig;
          log(`已扫描参谋策略目录：${stratScan.strategies.map((s) => s.name).join('、')}（${stratScan.dir}）`);
        }
      }

      if (pids.length && (now - hbAt >= 5000 || Object.keys(kvToWrite).length > 0)) {
        hbSeq++;
        kvToWrite['helper.hb'] = {
          v: VERSION,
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

      await sleep(380);
    } catch (e) {
      if (/is not loaded|offline/.test(String(e.message || e))) pidsAt = 0;
      log('轮询异常：' + (e.message || e));
      await sleep(2000);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
export { main, ops };
