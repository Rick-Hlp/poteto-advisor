// Shared configuration and path resolution for Poteto Advisor local helper.
// Reads optional user overrides from <dataDir>/config.json and environment variables
// while keeping all defaults universal and free of machine-specific paths.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mirasimHome } from './host.mjs';

export function dataDir() {
  if (process.env.POTETO_ADVISOR_DATA && process.env.POTETO_ADVISOR_DATA.trim()) {
    return process.env.POTETO_ADVISOR_DATA.trim();
  }
  if (process.platform === 'win32') {
    return path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'poteto-advisor');
  }
  if (process.platform === 'darwin') {
    return path.join(os.homedir(), 'Library', 'Application Support', 'poteto-advisor');
  }
  return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'poteto-advisor');
}

export function configPath(dir = dataDir()) {
  return path.join(dir, 'config.json');
}

export function expandHome(p) {
  const raw = String(p || '').trim();
  if (!raw) return '';
  if (raw === '~') return os.homedir();
  if (raw.startsWith('~/') || raw.startsWith('~\\')) {
    return path.join(os.homedir(), raw.slice(2));
  }
  return raw;
}

export function parsePathList(input) {
  if (Array.isArray(input)) {
    return dedupe(input.map(expandHome).filter(Boolean));
  }
  const raw = String(input || '').trim();
  if (!raw) return [];
  const items = [];
  for (const line of raw.split(/\r?\n/)) {
    for (const part of line.split(',')) {
      const trimmed = part.trim();
      if (!trimmed) continue;
      if (path.delimiter === ':' && !/^[a-zA-Z]:[\\/]/.test(trimmed)) {
        for (const seg of trimmed.split(':')) {
          const s = expandHome(seg);
          if (s) items.push(s);
        }
      } else {
        for (const seg of trimmed.split(';')) {
          const s = expandHome(seg);
          if (s) items.push(s);
        }
      }
    }
  }
  return dedupe(items);
}

function dedupe(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (!item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

export function loadUserConfig(dir = dataDir()) {
  const cfgFile = configPath(dir);
  let fileCfg = {};
  try {
    if (fs.existsSync(cfgFile)) {
      const parsed = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        fileCfg = parsed;
      }
    }
  } catch (_) {
    fileCfg = {};
  }

  const strategyDir = expandHome(process.env.POTETO_ADVISOR_STRATEGY_DIR || fileCfg.strategyDir || '');
  const projectRulePacksDir = expandHome(
    process.env.POTETO_ADVISOR_PROJECT_RULE_PACKS_DIR || fileCfg.projectRulePacksDir || '',
  );
  const extraAuditPaths = dedupe([
    ...parsePathList(fileCfg.extraAuditPaths),
    ...parsePathList(process.env.POTETO_ADVISOR_EXTRA_AUDIT_PATHS),
  ]);
  const protectedFiles = dedupe([
    ...parsePathList(fileCfg.protectedFiles),
    ...parsePathList(process.env.POTETO_ADVISOR_PROTECTED_FILES),
  ]);
  const preferredStrategyOrder = Array.isArray(fileCfg.preferredStrategyOrder)
    ? fileCfg.preferredStrategyOrder.map((s) => String(s || '').trim()).filter(Boolean)
    : [];

  return {
    configFile: cfgFile,
    strategyDir,
    projectRulePacksDir,
    extraAuditPaths,
    protectedFiles,
    preferredStrategyOrder,
  };
}

export function defaultStrategyDir() {
  return path.join(mirasimHome(), 'poteto-advisor', 'strategies');
}

export function resolveStrategyDir(overrideDir) {
  const explicit = expandHome(overrideDir);
  if (explicit) return explicit;
  const cfg = loadUserConfig();
  return cfg.strategyDir || defaultStrategyDir();
}

export function resolvePromptCwd(workdir) {
  const candidate = expandHome(workdir);
  if (candidate) {
    try {
      if (fs.statSync(candidate).isDirectory()) return candidate;
    } catch (_) { /* fall through */ }
  }
  const d = dataDir();
  try {
    fs.mkdirSync(d, { recursive: true });
    if (fs.statSync(d).isDirectory()) return d;
  } catch (_) { /* fall through */ }
  return os.homedir();
}
