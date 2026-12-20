// External .md strategy directory scanner and hot-reloader for Poteto Advisor.
// Scans the resolved strategy directory live on startup and before every run,
// separating strategy soul (.md) from the hardcoded prompt/JSON shell in src/prompts.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DEFAULT_STRATEGY_NAME, BUILTIN_POTETO_STRATEGY_BODY } from '../src/prompts.mjs';
import { defaultStrategyDir, loadUserConfig, resolveStrategyDir } from './config.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.dirname(HERE);

export const DEFAULT_STRATEGY_ID = DEFAULT_STRATEGY_NAME;
export const SEED_STRATEGIES_DIR = path.join(ROOT, 'strategies');

export function getDefaultStrategyDir() {
  return resolveStrategyDir();
}

export function getStandardStrategyDir() {
  return defaultStrategyDir();
}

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

function extractStrategyDescription(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    const lines = raw.split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      if (/^#{1,6}\s/.test(trimmed)) continue;
      if (/^[-*_]{3,}$/.test(trimmed)) continue;
      const cleaned = trimmed
        .replace(/^[-*+]\s+/, '')
        .replace(/^\d+\.\s+/, '')
        .replace(/\*\*(.+?)\*\*/g, '$1')
        .replace(/`([^`]+)`/g, '$1')
        .trim();
      if (!cleaned) continue;
      return cleaned.length > 36 ? cleaned.slice(0, 35) + '…' : cleaned;
    }
  } catch (_) { /* ignore description read error */ }
  return '';
}

function sortStrategies(items, preferredOrder = []) {
  const order = [DEFAULT_STRATEGY_ID, ...(Array.isArray(preferredOrder) ? preferredOrder : [])];
  const rank = (id) => {
    const idx = order.indexOf(id);
    return idx >= 0 ? idx : order.length + 1;
  };
  return [...items].sort((a, b) => {
    const ra = rank(a.id);
    const rb = rank(b.id);
    if (ra !== rb) return ra - rb;
    return a.name.localeCompare(b.name, 'zh-CN');
  });
}

export function ensureSeedStrategies(dir, seedDir = SEED_STRATEGIES_DIR) {
  const targetDir = dir ? String(dir) : resolveStrategyDir();
  fs.mkdirSync(targetDir, { recursive: true });
  const existingMd = fs.readdirSync(targetDir, { withFileTypes: true })
    .filter((ent) => (ent.isFile() || ent.isSymbolicLink()) && !isExcludedStrategyFile(ent.name));
  if (existingMd.length > 0) {
    return { ok: true, dir: targetDir, seeded: [] };
  }

  const seeded = [];
  if (seedDir && fs.existsSync(seedDir)) {
    const entries = fs.readdirSync(seedDir, { withFileTypes: true })
      .filter((ent) => ent.isFile() && !isExcludedStrategyFile(ent.name))
      .sort((a, b) => a.name.localeCompare(b.name, 'zh-CN'));
    for (const ent of entries) {
      const dst = path.join(targetDir, ent.name);
      if (fs.existsSync(dst)) continue;
      fs.copyFileSync(path.join(seedDir, ent.name), dst);
      seeded.push(ent.name);
    }
  }
  if (!seeded.length) {
    const fallbackFile = `${DEFAULT_STRATEGY_ID}.md`;
    const dst = path.join(targetDir, fallbackFile);
    if (!fs.existsSync(dst)) {
      fs.writeFileSync(dst, `# ${DEFAULT_STRATEGY_ID}\n\n${BUILTIN_POTETO_STRATEGY_BODY}\n`);
      seeded.push(fallbackFile);
    }
  }
  return { ok: true, dir: targetDir, seeded };
}

export function listStrategies(dir, options = {}) {
  const targetDir = dir ? String(dir) : resolveStrategyDir();
  const preferredOrder = Array.isArray(options.preferredOrder)
    ? options.preferredOrder
    : (dir ? [] : loadUserConfig().preferredStrategyOrder);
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
          description: extractStrategyDescription(fullPath),
          mtimeMs: Math.round(fstat.mtimeMs || 0),
          bytes: fstat.size || 0,
          fallback: false,
        });
      }
    }
  } catch (_) {
    exists = false;
  }

  const sorted = sortStrategies(strategies, preferredOrder);
  if (!sorted.length) {
    sorted.push({
      id: DEFAULT_STRATEGY_ID,
      name: DEFAULT_STRATEGY_NAME,
      fileName: '',
      path: '',
      description: '适用：需求模糊，先对齐目标与验收',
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
  return `${scanResult && scanResult.exists ? '1' : '0'}|${(scanResult && scanResult.dir) || ''}|${list.map((s) => `${s.id}:${s.mtimeMs}:${s.bytes}`).join(',')}`;
}

export function loadStrategy(strategyId, dir) {
  const targetDir = dir ? String(dir) : resolveStrategyDir();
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

export function buildOpenDirCommand(targetDir, platform = process.platform) {
  const resolved = path.resolve(String(targetDir || ''));
  if (platform === 'darwin') return { cmd: 'open', args: [resolved], detached: false };
  if (platform === 'win32') return { cmd: 'explorer.exe', args: [resolved], detached: true };
  return { cmd: 'xdg-open', args: [resolved], detached: false };
}

export function openStrategyDir(dir) {
  const targetDir = dir ? String(dir) : resolveStrategyDir();
  const seedRes = ensureSeedStrategies(targetDir);
  const spec = buildOpenDirCommand(targetDir, process.platform);
  return new Promise((resolve, reject) => {
    if (spec.detached) {
      // Windows explorer.exe often exits with code 1 even after successfully opening a folder.
      const child = spawn(spec.cmd, spec.args, {
        detached: true,
        stdio: 'ignore',
        windowsHide: true,
      });
      let settled = false;
      child.once('error', (err) => {
        if (settled) return;
        settled = true;
        reject(new Error(`打开策略目录失败：${err.message || err}`));
      });
      child.once('spawn', () => {
        if (settled) return;
        settled = true;
        child.unref();
        resolve({ ok: true, dir: targetDir, seeded: seedRes.seeded });
      });
      return;
    }
    execFile(spec.cmd, spec.args, { timeout: 8000 }, (err) => {
      if (err) {
        reject(new Error(`打开策略目录失败：${err.message || err}`));
        return;
      }
      resolve({ ok: true, dir: targetDir, seeded: seedRes.seeded });
    });
  });
}
