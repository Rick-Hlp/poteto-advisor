// Sandboxed Mira plugin functions for Poteto Advisor.
// Plain JS only: do NOT write the prohibited module keyword anywhere in this file.

function buildTable(rows) {
  const esc = (v) => String(v || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  return [
    '| 规则文件 | 原文摘要 | 分类 | 建议改法 | 理由 |',
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${esc(r.file)} | ${esc(r.original)} | ${esc(r.category)} | ${esc(r.suggestion)} | ${esc(r.reason)} |`),
  ].join('\n');
}

function basenameOf(p) {
  const parts = String(p || '').trim().split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function normalizePathForMatch(p) {
  return String(p || '').trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase();
}

function isProtectedRow(file, original, protectedFiles) {
  if (!Array.isArray(protectedFiles) || !protectedFiles.length) return false;
  const fNorm = normalizePathForMatch(file);
  const fHasDir = fNorm.includes('/');
  const fBase = basenameOf(fNorm).toLowerCase();
  const fStem = fBase.replace(/\.[^.]+$/, '');
  const oLow = String(original || '').trim().toLowerCase();

  for (const raw of protectedFiles) {
    const eNorm = normalizePathForMatch(raw);
    if (!eNorm) continue;
    const eHasDir = eNorm.includes('/');
    const eBase = basenameOf(eNorm).toLowerCase();
    const eStem = eBase.replace(/\.[^.]+$/, '');

    if (fNorm && fNorm === eNorm) return true;
    if (fHasDir && eHasDir) {
      if (fNorm.endsWith('/' + eNorm) || eNorm.endsWith('/' + fNorm)) return true;
      continue;
    }
    if (fBase && eBase && (fBase === eBase || (fStem && eStem && fStem === eStem))) return true;
    if (!fBase && oLow && eBase && oLow.includes(eBase)) return true;
  }
  return false;
}

function stripLeadingSuggestionPrefix(raw) {
  let s = String(raw || '').trim();
  for (let i = 0; i < 3; i++) {
    const next = s
      .replace(/^(?:方案|备选|选项)\s*(?:[A-Za-z]|[0-9]+|[一二三四五])\s*(?:(?:[.:](?!\d)|[：、·\-—)\]])\s*|\s+)/i, '')
      .replace(/^(?:Option|Choice)\s*(?:[A-Za-z]|[0-9]+)\s*(?:(?:[.:](?!\d)|[：、·\-—)\]])\s*|\s+)/i, '')
      .replace(/^[(\[（【]?\s*(?:\d+|[一二三四五])\s*(?:[.:](?!\d)|[、：)\]）】])\s*/, '')
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

// Agent tool callback: poteto_advisor_report_result
export async function reportResult(args, ctx) {
  const a = args && typeof args === 'object' ? args : {};
  const action = ['stuck', 'polish', 'audit'].includes(a.action) ? a.action : 'stuck';
  if (action === 'audit' && !Array.isArray(a.rows)) {
    return { ok: false, error: 'rows must be an array; pass [] when there is nothing to suggest' };
  }
  const payload = {
    id: 'res-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    action,
    at: Date.now(),
    execution: {
      channel: 'session',
      channelLabel: '当前会话（原生通道）',
      modelSourceLabel: '当前会话',
      quotaLabel: '跟随当前会话额度',
    },
  };
  if (typeof a.auditScopeLabel === 'string' && a.auditScopeLabel.trim()) {
    payload.execution.auditScopeLabel = String(a.auditScopeLabel).trim();
  }

  if (action === 'stuck') {
    payload.diagnosis = String(a.diagnosis || '').trim() || '先别急着展开，先对齐目标和验收标准。';
    payload.missing = String(a.missing || '').trim();
    payload.terms = Array.isArray(a.terms)
      ? a.terms.slice(0, 5).map((t) => ({ term: String(t?.term || '').trim(), plain: String(t?.plain || '').trim() })).filter((t) => t.term)
      : [];
    payload.suggestions = Array.isArray(a.suggestions)
      ? a.suggestions.slice(0, 3).map((s) => ({
          label: stripLeadingSuggestionPrefix(s?.label) || '建议问法',
          text: String(s?.text || '').trim(),
          why: String(s?.why || '').trim(),
        })).filter((s) => s.text)
      : [];
  } else if (action === 'polish') {
    payload.original = String(a.original || '').trim();
    payload.rewritten = String(a.rewritten || '').trim();
    payload.changes = Array.isArray(a.changes) ? a.changes.slice(0, 6).map((x) => String(x || '').trim()).filter(Boolean) : [];
    payload.terms = Array.isArray(a.terms)
      ? a.terms.slice(0, 5).map((t) => ({ term: String(t?.term || '').trim(), plain: String(t?.plain || '').trim() })).filter((t) => t.term)
      : [];
    payload.note = String(a.note || '').trim();
  } else {
    payload.summary = String(a.summary || '已看完，未改动任何规则文件。').trim();
    payload.filesChecked = Array.isArray(a.filesChecked) ? a.filesChecked.map((x) => String(x || '').trim()).filter(Boolean) : [];
    let storedProtected = [];
    try {
      const got = await ctx.space.storage.get('helper.protectedFiles');
      const val = got && typeof got === 'object' && 'value' in got ? got.value : got;
      if (Array.isArray(val)) storedProtected = val;
    } catch (_) { /* ignore storage read errors */ }
    const argProtected = Array.isArray(a.protectedFiles) ? a.protectedFiles : [];
    const protectedFiles = [...storedProtected, ...argProtected].map((x) => String(x || '').trim()).filter(Boolean);

    const rows = Array.isArray(a.rows) ? a.rows.slice(0, 40) : [];
    let protectedCount = 0;
    payload.rows = rows.map((r) => {
      const file = String(r?.file || '').trim();
      const original = String(r?.original || '').trim();
      let category = String(r?.category || '保留').trim();
      let suggestion = String(r?.suggestion || '').trim();
      let reason = String(r?.reason || '').trim();
      if (isProtectedRow(file, original, protectedFiles) && /删/.test(category)) {
        category = '保留';
        suggestion = '永久保留（受保护规则文件）';
        reason = (reason ? reason + '；' : '') + '受保护规则文件条目禁止列入建议删除';
        protectedCount++;
      }
      return { file, original, category, suggestion, reason };
    }).filter((r) => r.file || r.original);
    if (protectedCount) payload.guardTriggered = '已自动保护 ' + protectedCount + ' 条受保护规则';
    // Always rebuilt from the guarded rows, so the copied table cannot contradict the cards.
    payload.markdownTable = payload.rows.length ? buildTable(payload.rows) : '';
    payload.readOnly = true;
  }

  await ctx.space.storage.set('latest.result', payload);
  try {
    const shortMap = { stuck: '有诊断', polish: '已改写', audit: '有建议' };
    const lineMap = {
      stuck: '卡壳诊断已送达 · 提问参谋（只回填不发送）',
      polish: '草稿改写已送达 · 对比后一键回填（不发送）',
      audit: '规则瘦身建议已送达 · 零文件改动',
    };
    await ctx.space.status.set('advisor', (action === 'audit' && !payload.rows.length ? '无建议' : shortMap[action]) || '就绪', lineMap[action] || '提问参谋与草稿改写（只回填不发送）');
  } catch (_) { /* status update is best effort */ }
  return { ok: true, id: payload.id, stored: 'latest.result' };
}

// Page side: optionally write { ack: { key, value } }, then read up to 8 keys.
export async function pull(args, ctx) {
  const a = args || {};
  if (a.ack && typeof a.ack.key === 'string') await ctx.space.storage.set(a.ack.key, a.ack.value);
  const out = {};
  for (const k of (Array.isArray(a.keys) ? a.keys : []).slice(0, 8)) {
    if (typeof k === 'string') out[k] = await ctx.space.storage.get(k);
  }
  return out;
}

// Helper side: write (null removes) up to 12 keys, then read up to 2 keys back.
export async function put(args, ctx) {
  const a = args || {};
  const kv = a.kv && typeof a.kv === 'object' ? a.kv : {};
  let n = 0;
  for (const k of Object.keys(kv).slice(0, 12)) {
    if (kv[k] === null) await ctx.space.storage.remove(k);
    else await ctx.space.storage.set(k, kv[k]);
    n++;
  }
  const read = {};
  for (const k of (Array.isArray(a.read) ? a.read : []).slice(0, 2)) {
    if (typeof k === 'string') read[k] = await ctx.space.storage.get(k);
  }
  return { n, read };
}

// Helper side: single round-trip sync (write heartbeat/context kv + take pending q.* requests).
export async function sync(args, ctx) {
  const a = args || {};
  const kv = a.kv && typeof a.kv === 'object' ? a.kv : {};
  for (const k of Object.keys(kv).slice(0, 8)) {
    if (kv[k] === null) await ctx.space.storage.remove(k);
    else await ctx.space.storage.set(k, kv[k]);
  }
  const keys = await ctx.space.storage.keys();
  const q = {};
  let n = 0;
  for (const k of keys) {
    if (!k.startsWith('q.') || n >= 6) continue;
    q[k] = await ctx.space.storage.get(k);
    await ctx.space.storage.remove(k);
    n++;
  }
  return { q, keys };
}

// Helper side: take up to 6 pending requests q.* in one call.
export async function take(args, ctx) {
  const keys = await ctx.space.storage.keys();
  const out = {};
  let n = 0;
  for (const k of keys) {
    if (!k.startsWith('q.') || n >= 6) continue;
    out[k] = await ctx.space.storage.get(k);
    await ctx.space.storage.remove(k);
    n++;
  }
  return { q: out, keys };
}
