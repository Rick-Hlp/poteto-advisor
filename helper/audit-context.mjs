// Read-only dynamic audit context collector for Poteto Advisor.
// Selects only live, active rule/memory files based on the current Mira window
// (Bot DM, Work Session, or Global/Group/General), strictly excluding backups,
// archives, and one-off historical checklists.
import fs from 'node:fs';
import path from 'node:path';

export const GLOBAL_BASELINE_PATH = '/Users/rick/个人沉淀/库/规则/全局底线.md';
export const GLOBAL_AGENTS_PATH = '/Users/rick/.gemini/config/plugins/rick-core/rules/AGENTS.md';
export const ROUTING_TABLE_PATH = '/Users/rick/个人沉淀/库/规则/双主力路由与档位表.md';
export const PROJECT_RULE_PACKS_DIR = '/Users/rick/个人沉淀/库/规则/项目规则包';
export const ASSISTANTS_JSON_PATH = '/Users/rick/.mirasim/chat/assistants.json';
export const ASSISTANT_MEMORY_DIR = '/Users/rick/.mirasim/chat/assistant-memory';
export const MATRIX_MEMORY_PATH = '/Users/rick/.mirasim/chat/assistant-memory/matrix.md';

const ONE_OFF_CHECKLIST_NAME = '20261213-全助手规则切换与独有条款核对单.md';
const DATED_CHECKLIST_RE = /^20\d{6}-.*核对单\.md$/;
const DEFAULT_MAX_EXCERPT_CHARS = 5500;

export function isExcludedAuditPath(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return false;
  const base = path.basename(raw);
  if (base.includes('.bak')) return true;
  if (base.endsWith('.archive.md')) return true;
  const segments = raw.split(/[\\/]+/).filter(Boolean);
  if (segments.some((seg) => seg.includes('_archive'))) return true;
  if (base === ONE_OFF_CHECKLIST_NAME || DATED_CHECKLIST_RE.test(base)) return true;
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

export function collectTopBloatedMemories(memoryDir = ASSISTANT_MEMORY_DIR, limit = 5) {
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
        label: `项目规则包：${dir.name}/${f.name}`,
        role: 'project-rule-pack',
      });
    }
  }
  return matched;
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
  const globalBaselinePath = options.globalBaselinePath || GLOBAL_BASELINE_PATH;
  const globalAgentsPath = options.globalAgentsPath || GLOBAL_AGENTS_PATH;
  const routingTablePath = options.routingTablePath || ROUTING_TABLE_PATH;
  const projectRulePacksDir = options.projectRulePacksDir || PROJECT_RULE_PACKS_DIR;
  const assistantsJsonPath = options.assistantsJsonPath || ASSISTANTS_JSON_PATH;
  const memoryDir = options.assistantMemoryDir || options.memoryDir || ASSISTANT_MEMORY_DIR;
  const matrixMemoryPath = options.matrixMemoryPath || MATRIX_MEMORY_PATH;
  const maxExcerptChars = Number(options.maxExcerptChars) > 0 ? Number(options.maxExcerptChars) : DEFAULT_MAX_EXCERPT_CHARS;

  const assistants = readAssistantsList(assistantsJsonPath);
  const rawTargets = [];
  let scope = 'global';
  let scopeLabel = '全机公共活规则';
  let bot = null;
  let workdir = '';
  let topBloatedMemories = [];
  const extraFilesChecked = [];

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
        { path: globalBaselinePath, role: 'baseline', label: '全局底线（永久受保护）' },
        { path: globalAgentsPath, role: 'global-agents', label: '全局 AGENTS.md' },
      );
    }
  } else if (activeCtx && activeCtx.kind === 'session') {
    scope = 'session';
    workdir = String(activeCtx.workdir || '').trim();
    const baseName = workdir ? path.basename(workdir) : '';
    const title = String(activeCtx.title || '').trim();
    scopeLabel = `工作会话：${title || baseName || '当前会话'}`;
    if (workdir) {
      const projAgents = path.join(workdir, 'AGENTS.md');
      if (!isExcludedAuditPath(projAgents) && fs.existsSync(projAgents)) {
        rawTargets.push({
          path: projAgents,
          role: 'project-agents',
          label: `项目 AGENTS.md（${baseName || workdir}）`,
        });
      }
    }
    const packFiles = findMatchingProjectRulePackFiles(projectRulePacksDir, workdir, title);
    rawTargets.push(...packFiles);
    rawTargets.push(
      { path: globalAgentsPath, role: 'global-agents', label: '全局 AGENTS.md' },
      { path: globalBaselinePath, role: 'baseline', label: '全局底线（永久受保护）' },
    );
  }

  if (scope === 'global') {
    if (activeCtx && activeCtx.kind === 'group') {
      scopeLabel = `全机公共活规则（群聊：${activeCtx.title || '群聊'}）`;
    } else if (activeCtx && activeCtx.kind === 'general') {
      scopeLabel = '全机公共活规则（大厅）';
    } else if (activeCtx && activeCtx.kind === 'dm') {
      scopeLabel = `全机公共活规则（${activeCtx.title || 'Mira Bot'}）`;
    } else {
      scopeLabel = '全机公共活规则';
    }
    rawTargets.push(
      { path: globalAgentsPath, role: 'global-agents', label: '全局 AGENTS.md' },
      { path: globalBaselinePath, role: 'baseline', label: '全局底线（永久受保护）' },
      { path: routingTablePath, role: 'routing-table', label: '双主力路由与档位表' },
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
  };
}
