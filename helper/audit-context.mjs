// Read-only dynamic audit context collector for Poteto Advisor.
// Selects only live, active rule and memory files based on the current Mira window
// (Bot DM, Work Session, or Global/Group/General), strictly excluding backups,
// archives, and dated one-off checklists. All defaults resolve via os.homedir()
// and mirasimHome(), with optional user overrides via config.json or env vars.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { mirasimHome } from './host.mjs';
import { expandHome, loadUserConfig, parsePathList } from './config.mjs';

const DATED_CHECKLIST_RE = /^20\d{6}-.*(?:核对单|checklist)\.md$/i;
const DEFAULT_MAX_EXCERPT_CHARS = 5500;
const MAX_SCAN_DIR_FILES = 16;

const WORKSPACE_RULE_FILES = [
  ['AGENTS.md', '项目 AGENTS.md'],
  ['CLAUDE.md', '项目 CLAUDE.md'],
  ['GEMINI.md', '项目 GEMINI.md'],
  ['.cursorrules', '项目 .cursorrules'],
  ['.windsurfrules', '项目 .windsurfrules'],
  [path.join('.github', 'copilot-instructions.md'), '项目 copilot-instructions.md'],
  [path.join('.gemini', 'AGENTS.md'), '项目 .gemini/AGENTS.md'],
];

const WORKSPACE_RULE_DIRS = [
  [path.join('.gemini', 'rules'), ['.md'], '项目 .gemini/rules'],
  [path.join('.cursor', 'rules'), ['.md', '.mdc'], '项目 .cursor/rules'],
];

export function defaultAssistantsJsonPath() {
  return path.join(mirasimHome(), 'chat', 'assistants.json');
}

export function defaultAssistantMemoryDir() {
  return path.join(mirasimHome(), 'chat', 'assistant-memory');
}

export function defaultMatrixMemoryPath() {
  return path.join(defaultAssistantMemoryDir(), 'matrix.md');
}

export function isExcludedAuditPath(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return false;
  const base = path.basename(raw);
  if (base.includes('.bak')) return true;
  if (base.endsWith('.archive.md')) return true;
  const segments = raw.split(/[\\/]+/).filter(Boolean);
  if (segments.some((seg) => seg.includes('_archive'))) return true;
  if (DATED_CHECKLIST_RE.test(base)) return true;
  return false;
}

function readAssistantsList(assistantsJsonPath) {
  try {
    if (!assistantsJsonPath || !fs.existsSync(assistantsJsonPath)) return [];
    const parsed = JSON.parse(fs.readFileSync(assistantsJsonPath, 'utf8'));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && Array.isArray(parsed.assistants)) return parsed.assistants;
    return [];
  } catch (_) {
    return [];
  }
}

function findAssistantForContext(activeCtx, assistants) {
  if (!activeCtx || !Array.isArray(assistants) || !assistants.length) return null;
  const rawId = String(activeCtx.assistantId || '').trim();
  const rawPeer = String(activeCtx.peerUid || '').trim();
  const peerStripped = rawPeer.replace(/^ai-/, '');
  const rawName = String(activeCtx.assistantName || activeCtx.title || '').trim();

  const byId = (id) => {
    if (!id) return null;
    const low = id.toLowerCase();
    return assistants.find((a) => a && String(a.id || '').trim().toLowerCase() === low) || null;
  };

  if (rawId) {
    const hit = byId(rawId);
    if (hit) return hit;
  }
  if (rawPeer) {
    const lowPeer = rawPeer.toLowerCase();
    const hit = assistants.find(
      (a) => a && (
        String(a.uid || '').trim().toLowerCase() === lowPeer
        || String(a.id || '').trim().toLowerCase() === peerStripped.toLowerCase()
      ),
    );
    if (hit) return hit;
  }
  if (rawName) {
    const lowName = rawName.toLowerCase();
    const hit = assistants.find((a) => a && String(a.name || '').trim().toLowerCase() === lowName);
    if (hit) return hit;
  }
  return null;
}

function isMiraBot(assistant, activeCtx) {
  const id = String((assistant && assistant.id) || '').trim().toLowerCase();
  const peerUid = String((activeCtx && activeCtx.peerUid) || '').trim().toLowerCase();
  const name = String((assistant && assistant.name) || '').trim();
  return id === 'matrix' || peerUid === 'ai-matrix' || /^mira\s*bot$/i.test(name);
}

function readTargetMeta(filePath, label, role, maxExcerptChars) {
  const targetPath = String(filePath || '').trim();
  if (!targetPath || !fs.existsSync(targetPath)) {
    return {
      path: targetPath,
      label,
      role,
      exists: false,
      bytes: 0,
      lines: 0,
      chars: 0,
      excerpt: '',
      truncated: false,
    };
  }
  try {
    const st = fs.statSync(targetPath);
    if (!st.isFile()) {
      return {
        path: targetPath,
        label,
        role,
        exists: false,
        bytes: 0,
        lines: 0,
        chars: 0,
        excerpt: '',
        truncated: false,
      };
    }
    const buf = fs.readFileSync(targetPath);
    const text = buf.toString('utf8');
    const lines = text ? text.split(/\r?\n/).length : 0;
    const chars = text.length;
    const truncated = chars > maxExcerptChars;
    const excerpt = truncated ? text.slice(0, maxExcerptChars) + '\n…（内容过长已截断）' : text;
    return {
      path: targetPath,
      label,
      role,
      exists: true,
      bytes: buf.length,
      lines,
      chars,
      excerpt,
      truncated,
    };
  } catch (_) {
    return {
      path: targetPath,
      label,
      role,
      exists: false,
      bytes: 0,
      lines: 0,
      chars: 0,
      excerpt: '',
      truncated: false,
    };
  }
}

export function collectTopBloatedMemories(memoryDir = defaultAssistantMemoryDir(), limit = 5) {
  const cap = Math.max(0, Number(limit) || 5);
  if (!cap || !memoryDir || !fs.existsSync(memoryDir)) return [];
  let entries = [];
  try {
    entries = fs.readdirSync(memoryDir, { withFileTypes: true });
  } catch (_) {
    return [];
  }

  const items = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith('.md')) continue;
    const fullPath = path.join(memoryDir, entry.name);
    if (isExcludedAuditPath(fullPath)) continue;
    try {
      const buf = fs.readFileSync(fullPath);
      const text = buf.toString('utf8');
      items.push({
        path: fullPath,
        name: entry.name,
        botId: entry.name.slice(0, -3),
        bytes: buf.length,
        lines: text ? text.split(/\r?\n/).length : 0,
        chars: text.length,
      });
    } catch (_) { /* ignore unreadable file */ }
  }

  items.sort((a, b) => (b.bytes - a.bytes) || a.name.localeCompare(b.name));
  return items.slice(0, cap);
}

function normalizeMatchToken(s) {
  return String(s || '').trim().toLowerCase().replace(/[^a-z0-9\u4e00-\u9fa5]+/g, '');
}

function findMatchingProjectRulePackFiles(projectRulePacksDir, workdir, sessionTitle) {
  if (!projectRulePacksDir || !fs.existsSync(projectRulePacksDir)) return [];
  const candidates = [];
  if (workdir) candidates.push(path.basename(workdir));
  if (sessionTitle) candidates.push(String(sessionTitle));

  const rawTokens = candidates.map((c) => String(c || '').trim().toLowerCase()).filter(Boolean);
  const normTokens = candidates.map(normalizeMatchToken).filter((t) => t.length >= 2);
  if (!rawTokens.length && !normTokens.length) return [];

  let entries = [];
  try {
    entries = fs.readdirSync(projectRulePacksDir, { withFileTypes: true });
  } catch (_) {
    return [];
  }

  const matched = [];
  const dirs = entries.filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name));
  for (const dir of dirs) {
    const dirPath = path.join(projectRulePacksDir, dir.name);
    if (isExcludedAuditPath(dirPath)) continue;
    const rawDir = dir.name.toLowerCase();
    const normDir = normalizeMatchToken(dir.name);
    if (!normDir) continue;

    const isHit = rawTokens.some((t) => t === rawDir || t.includes(rawDir) || rawDir.includes(t))
      || normTokens.some((t) => t === normDir || t.includes(normDir) || normDir.includes(t));
    if (!isHit) continue;

    let files = [];
    try {
      files = fs.readdirSync(dirPath, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    const mdFiles = files
      .filter((f) => f.isFile() && f.name.endsWith('.md'))
      .sort((a, b) => a.name.localeCompare(b.name));
    for (const f of mdFiles) {
      const fullPath = path.join(dirPath, f.name);
      if (isExcludedAuditPath(fullPath)) continue;
      matched.push({
        path: fullPath,
        label: `项目规则：${dir.name}/${f.name}`,
        role: 'project-rule-pack',
      });
    }
  }
  return matched;
}

function collectWorkspaceRuleTargets(workdir) {
  if (!workdir || !fs.existsSync(workdir)) return [];
  const baseName = path.basename(workdir);
  const out = [];

  for (const [rel, baseLabel] of WORKSPACE_RULE_FILES) {
    const abs = path.join(workdir, rel);
    if (isExcludedAuditPath(abs)) continue;
    try {
      if (fs.statSync(abs).isFile()) {
        out.push({ path: abs, role: 'project-rule', label: `${baseLabel}（${baseName || workdir}）` });
      }
    } catch (_) { /* skip missing */ }
  }

  for (const [relDir, exts, labelPrefix] of WORKSPACE_RULE_DIRS) {
    const absDir = path.join(workdir, relDir);
    if (isExcludedAuditPath(absDir)) continue;
    let entries = [];
    try {
      if (!fs.statSync(absDir).isDirectory()) continue;
      entries = fs.readdirSync(absDir, { withFileTypes: true });
    } catch (_) {
      continue;
    }
    const files = entries
      .filter((e) => e.isFile() && exts.some((ext) => e.name.toLowerCase().endsWith(ext)))
      .sort((a, b) => a.name.localeCompare(b.name))
      .slice(0, MAX_SCAN_DIR_FILES);
    for (const f of files) {
      const abs = path.join(absDir, f.name);
      if (isExcludedAuditPath(abs)) continue;
      out.push({ path: abs, role: 'project-rule', label: `${labelPrefix}/${f.name}` });
    }
  }

  return out;
}

function collectDefaultUserGlobalTargets(homeDir, miraDir) {
  const candidates = [
    [path.join(miraDir, 'AGENTS.md'), 'global-agents', 'Mira 全局 AGENTS.md'],
    [path.join(miraDir, 'chat', 'rules.md'), 'mira-rules', 'Mira 聊天规则'],
    [path.join(homeDir, '.claude', 'CLAUDE.md'), 'global-agents', '用户 ~/.claude/CLAUDE.md'],
    [path.join(homeDir, '.codex', 'AGENTS.md'), 'global-agents', '用户 ~/.codex/AGENTS.md'],
    [path.join(homeDir, '.gemini', 'AGENTS.md'), 'global-agents', '用户 ~/.gemini/AGENTS.md'],
    [path.join(homeDir, '.gemini', 'GEMINI.md'), 'global-agents', '用户 ~/.gemini/GEMINI.md'],
  ];
  const out = [];
  for (const [abs, role, label] of candidates) {
    if (isExcludedAuditPath(abs)) continue;
    try {
      if (fs.statSync(abs).isFile()) out.push({ path: abs, role, label });
    } catch (_) { /* skip absent optional user files */ }
  }
  return out;
}

function expandConfiguredAuditPaths(pathList, role, labelPrefix) {
  const out = [];
  for (const raw of parsePathList(pathList)) {
    const abs = expandHome(raw);
    if (!abs || isExcludedAuditPath(abs)) continue;
    let st = null;
    try {
      st = fs.statSync(abs);
    } catch (_) {
      out.push({ path: abs, role, label: labelPrefix ? `${labelPrefix}：${path.basename(abs)}` : path.basename(abs) });
      continue;
    }
    if (st.isDirectory()) {
      let entries = [];
      try {
        entries = fs.readdirSync(abs, { withFileTypes: true });
      } catch (_) {
        continue;
      }
      const files = entries
        .filter((e) => e.isFile() && /\.(md|mdc|txt)$/i.test(e.name))
        .sort((a, b) => a.name.localeCompare(b.name))
        .slice(0, MAX_SCAN_DIR_FILES);
      for (const f of files) {
        const full = path.join(abs, f.name);
        if (isExcludedAuditPath(full)) continue;
        out.push({ path: full, role, label: labelPrefix ? `${labelPrefix}：${f.name}` : f.name });
      }
    } else if (st.isFile()) {
      const base = path.basename(abs);
      out.push({ path: abs, role, label: labelPrefix ? `${labelPrefix}：${base}` : base });
    }
  }
  return out;
}

function dedupePaths(list) {
  const seen = new Set();
  const out = [];
  for (const item of list) {
    const p = String(item || '').trim();
    if (!p || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out;
}

export function collectAuditContext(activeCtx = null, options = {}) {
  const useUserConfig = options.useUserConfig !== false;
  const userCfg = useUserConfig ? loadUserConfig() : {
    projectRulePacksDir: '',
    extraAuditPaths: [],
    protectedFiles: [],
  };

  const homeDir = options.homeDir ? expandHome(options.homeDir) : os.homedir();
  const miraDir = options.mirasimHomeDir ? expandHome(options.mirasimHomeDir) : mirasimHome();
  const assistantsJsonPath = options.assistantsJsonPath || path.join(miraDir, 'chat', 'assistants.json');
  const memoryDir = options.assistantMemoryDir || options.memoryDir || path.join(miraDir, 'chat', 'assistant-memory');
  const matrixMemoryPath = options.matrixMemoryPath || path.join(memoryDir, 'matrix.md');
  const projectRulePacksDir = options.projectRulePacksDir !== undefined
    ? expandHome(options.projectRulePacksDir)
    : userCfg.projectRulePacksDir;

  const extraAuditPaths = options.extraAuditPaths !== undefined
    ? parsePathList(options.extraAuditPaths)
    : userCfg.extraAuditPaths;

  const protectedFiles = options.protectedFiles !== undefined
    ? parsePathList(options.protectedFiles)
    : userCfg.protectedFiles;

  const maxExcerptChars = Number(options.maxExcerptChars) > 0 ? Number(options.maxExcerptChars) : DEFAULT_MAX_EXCERPT_CHARS;

  const assistants = readAssistantsList(assistantsJsonPath);
  const rawTargets = [];
  let scope = 'global';
  let scopeLabel = '全机公共活规则';
  let bot = null;
  let workdir = '';
  let topBloatedMemories = [];
  const extraFilesChecked = [];

  const globalUserTargets = options.globalTargets
    ? options.globalTargets
    : collectDefaultUserGlobalTargets(homeDir, miraDir);

  const protectedTargets = protectedFiles.map((p) => ({
    path: p,
    role: 'protected',
    label: `${path.basename(p)}（永久受保护）`,
  }));

  const customExtraTargets = expandConfiguredAuditPaths(extraAuditPaths, 'extra-rule', '自定义规则');

  if (activeCtx && activeCtx.kind === 'dm') {
    const matched = findAssistantForContext(activeCtx, assistants);
    if (matched && !isMiraBot(matched, activeCtx)) {
      scope = 'bot-dm';
      bot = {
        id: String(matched.id || '').trim(),
        name: String(matched.name || matched.id || '').trim(),
        agent: String(matched.agent || '').trim(),
        model: String(matched.model || '').trim(),
        job: String(matched.job || '').trim(),
        rules: Array.isArray(matched.rules) ? matched.rules : [],
        skills: Array.isArray(matched.skills) ? matched.skills : [],
      };
      scopeLabel = `Bot 私聊：${bot.name}`;
      if (assistantsJsonPath && !isExcludedAuditPath(assistantsJsonPath) && fs.existsSync(assistantsJsonPath)) {
        extraFilesChecked.push(assistantsJsonPath);
      }
      rawTargets.push(
        { path: path.join(memoryDir, `${bot.id}.md`), role: 'bot-memory', label: `${bot.name} 活记忆` },
        ...protectedTargets,
        ...globalUserTargets,
        ...customExtraTargets,
      );
    }
  } else if (activeCtx && activeCtx.kind === 'session') {
    scope = 'session';
    workdir = String(activeCtx.workdir || '').trim();
    const baseName = workdir ? path.basename(workdir) : '';
    const title = String(activeCtx.title || '').trim();
    scopeLabel = `工作会话：${title || baseName || '当前会话'}`;
    rawTargets.push(...collectWorkspaceRuleTargets(workdir));
    if (projectRulePacksDir) {
      rawTargets.push(...findMatchingProjectRulePackFiles(projectRulePacksDir, workdir, title));
    }
    rawTargets.push(
      ...globalUserTargets,
      ...protectedTargets,
      ...customExtraTargets,
    );
  }

  if (scope === 'global') {
    if (activeCtx && activeCtx.kind === 'group') {
      scopeLabel = `公共活规则（群聊：${activeCtx.title || '群聊'}）`;
    } else if (activeCtx && activeCtx.kind === 'general') {
      scopeLabel = '公共活规则（大厅）';
    } else if (activeCtx && activeCtx.kind === 'dm') {
      scopeLabel = `公共活规则（${activeCtx.title || 'Mira Bot'}）`;
    } else {
      scopeLabel = '公共活规则';
    }
    rawTargets.push(
      ...globalUserTargets,
      ...protectedTargets,
      ...customExtraTargets,
      { path: matrixMemoryPath, role: 'matrix-memory', label: 'Mira Bot 活记忆' },
    );
    topBloatedMemories = collectTopBloatedMemories(memoryDir, 5);
  }

  const seenTargetPaths = new Set();
  const targets = [];
  for (const t of rawTargets) {
    if (!t || !t.path || isExcludedAuditPath(t.path)) continue;
    if (seenTargetPaths.has(t.path)) continue;
    seenTargetPaths.add(t.path);
    targets.push(readTargetMeta(t.path, t.label, t.role, maxExcerptChars));
  }

  const filesChecked = dedupePaths([
    ...extraFilesChecked,
    ...targets.filter((t) => t.exists).map((t) => t.path),
  ]);

  return {
    scope,
    scopeLabel,
    bot,
    workdir,
    targets,
    filesChecked,
    topBloatedMemories,
    protectedFiles,
  };
}
