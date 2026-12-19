// External .md strategy directory scanner and hot-reloader for Poteto Advisor.
// Scans /Users/rick/个人沉淀/库/参谋策略/ live on startup and before every run,
// separating strategy soul (.md) from the hardcoded prompt/JSON shell in src/prompts.mjs.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { DEFAULT_STRATEGY_NAME, BUILTIN_POTETO_STRATEGY_BODY } from '../src/prompts.mjs';

export const DEFAULT_STRATEGY_DIR = path.join(os.homedir(), '个人沉淀', '库', '参谋策略');
export const DEFAULT_STRATEGY_ID = DEFAULT_STRATEGY_NAME;

export const BUILTIN_FALLBACK_STRATEGY = Object.freeze({
  id: DEFAULT_STRATEGY_ID,
  name: DEFAULT_STRATEGY_NAME,
  body: BUILTIN_POTETO_STRATEGY_BODY,
  path: '',
  fallback: true,
});

export function isExcludedStrategyFile(fileName) {
  const name = String(fileName || '').trim();
  if (!name) return true;
  if (name.startsWith('.')) return true;
  if (!/\.md$/i.test(name)) return true;
  const lower = name.toLowerCase();
  if (lower === 'readme.md') return true;
  if (lower.includes('.bak')) return true;
  if (lower.endsWith('.archive.md')) return true;
  return false;
}

function sortStrategies(items) {
  const rank = (id) => {
    if (id === DEFAULT_STRATEGY_ID) return 0;
    if (id === 'Rick方案') return 1;
    return 2;
  };
  return [...items].sort((a, b) => {
    const ra = rank(a.id);
    const rb = rank(b.id);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}

export function listStrategies(dir = DEFAULT_STRATEGY_DIR) {
  const targetDir = String(dir || DEFAULT_STRATEGY_DIR);
  const strategies = [];
  let exists = false;
  try {
    const st = fs.statSync(targetDir);
    exists = st.isDirectory();
    if (exists) {
      const entries = fs.readdirSync(targetDir, { withFileTypes: true });
      for (const ent of entries) {
        if (!ent.isFile() && !ent.isSymbolicLink()) continue;
        if (isExcludedStrategyFile(ent.name)) continue;
        const fullPath = path.join(targetDir, ent.name);
        let fstat = null;
        try {
          fstat = fs.statSync(fullPath);
          if (!fstat.isFile()) continue;
        } catch (_) {
          continue;
        }
        const id = ent.name.replace(/\.md$/i, '');
        if (!id) continue;
        strategies.push({
          id,
          name: id,
          fileName: ent.name,
          path: fullPath,
          mtimeMs: Math.round(fstat.mtimeMs || 0),
          bytes: fstat.size || 0,
          fallback: false,
        });
      }
    }
  } catch (_) {
    exists = false;
  }

  const sorted = sortStrategies(strategies);
  if (!sorted.length) {
    sorted.push({
      id: DEFAULT_STRATEGY_ID,
      name: DEFAULT_STRATEGY_NAME,
      fileName: '',
      path: '',
      mtimeMs: 0,
      bytes: BUILTIN_POTETO_STRATEGY_BODY.length,
      fallback: true,
    });
  }

  return {
    ok: true,
    dir: targetDir,
    exists,
    strategies: sorted,
    defaultId: sorted[0].id,
    scannedAt: Date.now(),
  };
}

export function strategyListSignature(scanResult) {
  const list = (scanResult && Array.isArray(scanResult.strategies)) ? scanResult.strategies : [];
  return `${scanResult && scanResult.exists ? '1' : '0'}|${list.map((s) => `${s.id}:${s.mtimeMs}:${s.bytes}`).join(',')}`;
}

export function loadStrategy(strategyId, dir = DEFAULT_STRATEGY_DIR) {
  const targetDir = String(dir || DEFAULT_STRATEGY_DIR);
  const requestedId = String(strategyId || '').trim();
  const scan = listStrategies(targetDir);

  let chosen = null;
  if (requestedId && !/[\\/]/.test(requestedId) && !requestedId.includes('..')) {
    chosen = scan.strategies.find((s) => s.id === requestedId) || null;
  }
  if (!chosen && !requestedId) {
    chosen = scan.strategies.find((s) => s.id === DEFAULT_STRATEGY_ID) || scan.strategies[0] || null;
  }

  if (!chosen || chosen.fallback || !chosen.path) {
    return {
      ...BUILTIN_FALLBACK_STRATEGY,
      requestedId: requestedId || DEFAULT_STRATEGY_ID,
      fallbackReason: requestedId ? `未找到策略文件「${requestedId}.md」，已自动回退到内置土豆姐策略` : '策略目录暂无可用文件，已自动回退到内置土豆姐策略',
    };
  }

  try {
    const raw = fs.readFileSync(chosen.path, 'utf8');
    const body = raw.replace(/^\uFEFF/, '').trim();
    if (!body) {
      return {
        ...BUILTIN_FALLBACK_STRATEGY,
        requestedId: chosen.id,
        fallbackReason: `策略文件「${chosen.fileName}」内容为空，已自动回退到内置土豆姐策略`,
      };
    }
    return {
      id: chosen.id,
      name: chosen.name,
      body,
      path: chosen.path,
      fileName: chosen.fileName,
      mtimeMs: chosen.mtimeMs,
      bytes: chosen.bytes,
      fallback: false,
      requestedId: requestedId || chosen.id,
      fallbackReason: '',
    };
  } catch (e) {
    return {
      ...BUILTIN_FALLBACK_STRATEGY,
      requestedId: chosen.id,
      fallbackReason: `读取策略文件失败（${e.message || e}），已自动回退到内置土豆姐策略`,
    };
  }
}

export function openStrategyDir(dir = DEFAULT_STRATEGY_DIR) {
  const targetDir = String(dir || DEFAULT_STRATEGY_DIR);
  fs.mkdirSync(targetDir, { recursive: true });
  return new Promise((resolve, reject) => {
    const cmd = process.platform === 'darwin'
      ? 'open'
      : (process.platform === 'win32' ? 'explorer' : 'xdg-open');
    execFile(cmd, [targetDir], { timeout: 8000 }, (err) => {
      if (err) {
        reject(new Error(`打开策略目录失败：${err.message || err}`));
        return;
      }
      resolve({ ok: true, dir: targetDir });
    });
  });
}
