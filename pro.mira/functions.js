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

// Agent tool callback: poteto_advisor_report_result
export async function reportResult(args, ctx) {
  const a = args && typeof args === 'object' ? args : {};
  const action = ['stuck', 'polish', 'audit'].includes(a.action) ? a.action : 'stuck';
  const scenario = 'general';
  const payload = {
    id: 'res-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
    action,
    scenario,
    at: Date.now(),
    execution: {
      channel: 'session',
      channelLabel: '当前会话（官方通道）',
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
      ? a.suggestions.slice(0, 3).map((s, i) => ({
          label: String(s?.label || '建议问法 ' + (i + 1)).trim(),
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
    payload.summary = String(a.summary || '只读体检完成，未改动任何规则文件。').trim();
    payload.filesChecked = Array.isArray(a.filesChecked) ? a.filesChecked.map((x) => String(x || '').trim()).filter(Boolean) : [];
    const rows = Array.isArray(a.rows) ? a.rows.slice(0, 40) : [];
    let protectedCount = 0;
    payload.rows = rows.map((r) => {
      const file = String(r?.file || '').trim();
      const original = String(r?.original || '').trim();
      let category = String(r?.category || '保留').trim();
      let suggestion = String(r?.suggestion || '').trim();
      let reason = String(r?.reason || '').trim();
      if ((/全局底线/.test(file) || /全局底线/.test(original)) && /删/.test(category)) {
        category = '保留';
        suggestion = '永久保留（全局底线受保护）';
        reason = (reason ? reason + '；' : '') + '全局底线条目禁止列入建议删除';
        protectedCount++;
      }
      return { file, original, category, suggestion, reason };
    }).filter((r) => r.file || r.original);
    if (protectedCount) payload.guardTriggered = '已自动保护 ' + protectedCount + ' 条全局底线';
    payload.markdownTable = String(a.markdownTable || '').trim() || buildTable(payload.rows);
    payload.readOnly = true;
  }

  await ctx.space.storage.set('latest.result', payload);
  try {
    const shortMap = { stuck: '有诊断', polish: '已改写', audit: '已体检' };
    await ctx.space.status.set('advisor', shortMap[action] || '就绪', '土豆参谋 · ' + (shortMap[action] || '新结果已到'));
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
