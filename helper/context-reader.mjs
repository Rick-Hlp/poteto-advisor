// Active binding, live composer draft & model-inheritance reader for Poteto Advisor.
// Identifies Work Session, Bot DM, Group Chat, or General room, reads live composer text,
// resolves inherited model (session -> session model, Bot DM -> Bot model, group/channel -> Mira Bot model),
// and fetches ONLY the currently active room/session's recent history when requested.
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';

const LIVE = ':not([inert] *):not([hidden] *):not([aria-hidden="true"] *):not([data-pane-hidden] *)';
export const CHAT_TEXTBOX_SEL = '[data-chat-composer] [role="textbox"]' + LIVE;
export const CHAT_FIELD_SEL = '[data-chat-field]' + LIVE;
export const SESSION_INPUT_SEL = '[data-composer="input"]' + LIVE;

const PLACEHOLDER_RE = /^(?:发消息到|回复\s|在话题中回复|给\s*.+\s*发消息|输入消息|Message |Reply |Ask |Type a message)/i;
const PLACEHOLDER_NAME_RE = /^(?:发消息到|给\s*)(.+?)(?:\s*发消息)?$/;

export const DEFAULT_CONTEXT_LIMIT = 10;
export const MAX_CONTEXT_LIMIT = 50;
const MAX_ITEM_CHARS = 420;
const MAX_TOTAL_CHARS = 4500;
const META_TTL_MS = 30000;
const CTX_COUNT_TTL_MS = 10000;

export function cssAttr(value) {
  return String(value == null ? '' : value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function clampContextLimit(limit) {
  const n = Math.floor(Number(limit));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_CONTEXT_LIMIT;
  return Math.max(1, Math.min(MAX_CONTEXT_LIMIT, n));
}

export function stripPlaceholder(raw) {
  const s = String(raw || '');
  return PLACEHOLDER_RE.test(s.trim()) ? '' : s;
}

export function cleanSessionTitle(raw) {
  return String(raw || '')
    .replace(/<\/?handover\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function formatTimeShort(ts) {
  const value = typeof ts === 'number' ? new Date(ts) : null;
  const s = value && Number.isFinite(value.getTime()) ? value.toISOString() : String(ts || '');
  const m = /T(\d{2}:\d{2})/.exec(s);
  return m ? m[1] : '';
}

function findMiraBot(assistants) {
  const list = Array.isArray(assistants) ? assistants : [];
  return list.find((a) => a && (a.id === 'matrix' || a.uid === 'ai-matrix'))
    || list.find((a) => a && /mira\s*bot/i.test(String(a.name || '')))
    || null;
}

export function resolveRoomMeta(roomId, meta) {
  const id = String(roomId || '').trim();
  const rooms = (meta && Array.isArray(meta.rooms)) ? meta.rooms : [];
  const assistants = (meta && Array.isArray(meta.assistants)) ? meta.assistants : [];
  const people = (meta && Array.isArray(meta.people)) ? meta.people : [];
  const myUid = meta && meta.me && meta.me.uid ? String(meta.me.uid) : '';
  const miraBot = findMiraBot(assistants);

  const room = rooms.find((r) => r && r.id === id) || null;
  let kind = room && room.kind ? room.kind : '';
  if (!kind) {
    if (id === 'general') kind = 'general';
    else if (id.startsWith('dm-')) kind = 'dm';
    else if (id.startsWith('g-')) kind = 'group';
    else kind = 'group';
  }

  let title = room && room.title ? String(room.title).trim() : '';
  let peerUid = '';
  let assistant = null;

  const findAssistant = (uid) => {
    if (!uid) return null;
    return assistants.find((x) => x && (x.uid === uid || ('ai-' + x.id) === uid || x.id === uid)) || null;
  };
  const findPerson = (uid) => {
    if (!uid) return null;
    return people.find((x) => x && x.uid === uid) || null;
  };

  if (kind === 'general') {
    title = title || '大厅';
  } else if (kind === 'dm') {
    const members = (room && Array.isArray(room.members)) ? room.members : [];
    peerUid = members.find((u) => u && u !== myUid) || '';
    if (!peerUid && id.startsWith('dm-')) {
      const parts = id.slice(3).split('+');
      peerUid = parts.find((u) => u && u !== myUid) || parts[0] || '';
    }
    assistant = findAssistant(peerUid);
    if (assistant && assistant.name) {
      title = String(assistant.name).trim();
    } else {
      const person = findPerson(peerUid);
      if (person && person.name) title = String(person.name).trim();
    }
    if (!title && peerUid) {
      title = peerUid.replace(/^ai-/, '');
    }
  }

  return {
    id,
    kind: kind === 'dm' ? 'dm' : kind === 'general' ? 'general' : 'group',
    title: title || id,
    peerUid,
    assistant,
    miraBot,
    lastSeq: room && typeof room.lastSeq === 'number' ? room.lastSeq : null,
  };
}

function normalizeEffortForModel(requestedEffort, catalogModel) {
  const eff = String(requestedEffort || '').trim();
  const list = catalogModel && Array.isArray(catalogModel.efforts) ? catalogModel.efforts : [];
  if (!list.length) return eff || '';
  if (eff && list.includes(eff)) return eff;
  if (list.includes('medium')) return 'medium';
  if (list.includes('low')) return 'low';
  return catalogModel.defaultEffort || list[0] || '';
}

function enrichModelRecord({ agent, modelId, effort, credit, sourceKind, sourceLabel, catalog }) {
  const ag = String(agent || '').trim();
  const mid = String(modelId || '').trim();
  if (!ag || !mid) return null;

  const models = (catalog && Array.isArray(catalog.models)) ? catalog.models : [];
  const exact = models.find((m) => m && m.agent === ag && m.modelId === mid)
    || models.find((m) => m && m.modelId === mid)
    || null;

  const isByok = exact ? Boolean(exact.isByok) : mid.startsWith('profile:');
  const agentLabelMap = { antigravity: 'Antigravity', codex: 'Codex', claude: 'Claude Code', grok: 'Grok Build' };
  const agentLabel = (exact && exact.agentLabel) || agentLabelMap[ag] || ag;
  const label = (exact && exact.label) || (isByok ? `${agentLabel} 自定义模型` : mid);
  const resolvedEffort = normalizeEffortForModel(effort, exact);

  return {
    key: `${ag}::${mid}`,
    agent: ag,
    agentLabel,
    modelId: mid,
    label,
    effort: resolvedEffort,
    isByok,
    providerName: (exact && exact.providerName) || '',
    credit: String(credit || '').trim(),
    sourceKind,
    sourceLabel,
  };
}

// Resolve inherited model strictly per Rick's policy:
// - Work session -> current session's agent/model/effort
// - Bot DM -> current Bot's agent/model/effort
// - Group / Channel / General -> Mira Bot's agent/model/effort
// Falls back to Mira Bot if a session or human DM has no model configured.
export function resolveInheritedModel({ kind, session, assistant, miraBot, catalog }) {
  const fromMiraBot = (sourceLabel = '频道默认 · Mira Bot') => {
    if (miraBot && miraBot.agent && miraBot.model) {
      return enrichModelRecord({
        agent: miraBot.agent,
        modelId: miraBot.model,
        effort: miraBot.chatEffort || miraBot.effort || 'medium',
        credit: miraBot.credit || '',
        sourceKind: 'mira-bot',
        sourceLabel,
        catalog,
      });
    }
    return null;
  };

  if (kind === 'session') {
    if (session && session.agent && session.model) {
      return enrichModelRecord({
        agent: session.agent,
        modelId: session.model,
        effort: session.effort || 'medium',
        credit: '',
        sourceKind: 'session',
        sourceLabel: '当前会话模型',
        catalog,
      });
    }
    return fromMiraBot('回退 · Mira Bot');
  }

  if (kind === 'dm') {
    if (assistant && assistant.agent && assistant.model) {
      return enrichModelRecord({
        agent: assistant.agent,
        modelId: assistant.model,
        effort: assistant.chatEffort || assistant.effort || 'medium',
        credit: assistant.credit || '',
        sourceKind: 'bot',
        sourceLabel: `${assistant.name || assistant.id} 模型`,
        catalog,
      });
    }
    return fromMiraBot('默认 · Mira Bot');
  }

  if (kind === 'group' || kind === 'general') {
    return fromMiraBot('频道默认 · Mira Bot');
  }

  return fromMiraBot('默认 · Mira Bot');
}

function sliceAndCapLines(lines, { limit = DEFAULT_CONTEXT_LIMIT, maxChars } = {}) {
  const cappedLimit = clampContextLimit(limit);
  const charBudget = typeof maxChars === 'number' && maxChars > 0
    ? maxChars
    : Math.max(MAX_TOTAL_CHARS, cappedLimit * MAX_ITEM_CHARS);
  const sliced = (Array.isArray(lines) ? lines : []).slice(-cappedLimit);
  const finalLines = [];
  let total = 0;
  for (let i = sliced.length - 1; i >= 0; i--) {
    const line = sliced[i];
    if (finalLines.length > 0 && total + line.length + 1 > charBudget) break;
    finalLines.unshift(line);
    total += line.length + 1;
  }
  return {
    messageCount: finalLines.length,
    contextText: finalLines.join('\n'),
  };
}

function chatMessages(events) {
  const list = Array.isArray(events) ? events : [];
  const kept = [];
  for (const ev of list) {
    if (!ev || ev.kind !== 'message') continue;
    if (ev.retracted || ev.purged) continue;
    const rawText = String(ev.text || '').trim();
    const cardSaid = ev.card && typeof ev.card.said === 'string' ? ev.card.said.trim() : '';
    const cardTitle = ev.card && typeof ev.card.title === 'string' ? ev.card.title.trim() : '';
    let body = rawText;
    if (cardSaid) {
      body = rawText && rawText !== cardSaid && rawText !== cardTitle
        ? `${rawText}\n${cardSaid}`
        : cardSaid;
    }
    body = body.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (!body) continue;

    const who = String(ev.name || ev.by || '成员').trim();
    const t = formatTimeShort(ev.ts);
    const seqTag = typeof ev.seq === 'number' ? `#${ev.seq}` : '';
    const head = [seqTag, who, t].filter(Boolean).join(' ');
    const snippet = body.length > MAX_ITEM_CHARS ? body.slice(0, MAX_ITEM_CHARS) + '…' : body;
    kept.push({
      id: seqTag || '',
      sequence: seqTag,
      role: String(ev.by || '').startsWith('ai-') ? '助手' : '成员',
      who: who.slice(0, 48),
      time: t,
      body,
      line: `[${head.slice(0, 80)}] ${snippet}`,
    });
  }

  return kept;
}

export function formatChatEvents(events, opts) {
  return sliceAndCapLines(chatMessages(events).map((message) => message.line), opts);
}

export function normalizeContextMode(mode, includeContext) {
  if (mode === 'draft' || mode === 'selected' || mode === 'all' || mode === 'recent') return mode;
  return includeContext === false ? 'draft' : 'recent';
}

function sessionMessages(turns) {
  const messages = [];
  for (const turn of turns) {
    if (!turn) continue;
    const time = formatTimeShort(turn.ts || turn.at || turn.createdAt || turn.startedAt);
    for (const [side, role, raw] of [['user', '用户', turn.prompt], ['assistant', '助手', turn.text]]) {
      const body = String(raw || '').replace(/\s+/g, ' ').trim();
      if (!body) continue;
      messages.push({
        id: turn.taskId ? `${turn.taskId}:${side}` : '',
        sequence: '',
        role,
        time,
        body,
        line: `${role}：${body.slice(0, MAX_ITEM_CHARS)}${body.length > MAX_ITEM_CHARS ? '…' : ''}`,
      });
    }
  }
  return messages;
}

function contextSelectionError() {
  return Object.assign(new Error('所选消息已变动或超出最近 50 条，请重新勾选。'), { code: 'context_selection_changed' });
}

export function createContextReader(host, log) {
  let metaCache = null;
  let metaAt = 0;
  let lastSessionList = [];
  let sessionListAt = 0;

  async function getChatMeta(force = false) {
    if (!force && metaCache && Date.now() - metaAt < META_TTL_MS) return metaCache;
    try {
      const reqId = 'pa-co-' + Date.now().toString(36);
      const r = await host.request(
        { type: 'chatOpen', reqId },
        (m) => (m.type === 'chatOpened' && m.reqId === reqId ? m : undefined),
        6000,
      );
      if (r && r.ok !== false) {
        metaCache = {
          me: r.me || null,
          rooms: Array.isArray(r.rooms) ? r.rooms : [],
          assistants: Array.isArray(r.assistants) ? r.assistants : [],
          people: Array.isArray(r.people) ? r.people : [],
        };
        metaAt = Date.now();
        return metaCache;
      }
    } catch (e) {
      log && log('读取聊天房间元数据失败：' + (e.message || e));
    }
    return metaCache;
  }

  async function getSessions(force = false) {
    if (!force && lastSessionList.length && Date.now() - sessionListAt < 12000) return lastSessionList;
    try {
      const reqId = 'pa-ls-' + Date.now().toString(36);
      const res = await host.request(
        { type: 'listSessions', reqId, limit: 150 },
        (m) => (m.type === 'sessions' && m.reqId === reqId ? m : undefined),
        6000,
      );
      const list = (res && Array.isArray(res.sessions) ? res.sessions : [])
        .filter((s) => s && !String(s.title || '').startsWith('🥔 土豆参谋'));
      lastSessionList = list;
      sessionListAt = Date.now();
      return list;
    } catch (_) {
      return lastSessionList;
    }
  }

  async function readNavState(target) {
    const r = await host.interact({ action: 'ui', command: 'nav.history.state' }, target).catch(() => null);
    if (r && r.ok && r.data && r.data.current) return r.data;
    return null;
  }

  const sessionTurnMetaCache = new Map();
  async function getSessionTurnMeta(sessionKey) {
    if (!sessionKey) return null;
    const cached = sessionTurnMetaCache.get(sessionKey);
    if (cached && Date.now() - cached.at < 30000) return cached.data;
    try {
      const hReq = 'pa-sm-' + Date.now().toString(36);
      const hRes = await host.request(
        { type: 'getHistory', reqId: hReq, sessionKey, limit: 2 },
        (m) => (m.type === 'history' && m.reqId === hReq ? m : undefined),
        5000,
      );
      const turns = hRes && Array.isArray(hRes.turns) ? hRes.turns : [];
      const last = turns.length ? turns[turns.length - 1] : null;
      const data = {
        agent: (last && last.agent) || String(sessionKey).split(':')[0] || '',
        model: (last && last.model) || '',
        effort: (last && last.effort) || '',
        title: cleanSessionTitle(hRes && hRes.title)
          || (last && last.prompt ? cleanSessionTitle(last.prompt).slice(0, 28) : ''),
      };
      sessionTurnMetaCache.set(sessionKey, { at: Date.now(), data });
      return data;
    } catch (_) {
      return null;
    }
  }

  async function probeComposer(sel, target) {
    const r = await host.interact({ action: 'read', selector: sel }, target).catch(() => null);
    if (r && r.ok) return { ok: true, text: String(r.text || ''), matched: r.matched || 1, window: r.window || target || 'main' };
    return { ok: false, text: '', matched: 0, window: target || 'main' };
  }

  async function readSessionComposerLive(mountKey, sessionKey, target) {
    if (mountKey) {
      const mSel = `[data-tile-key="${cssAttr(mountKey)}"] [data-composer="input"]${LIVE}`;
      const p = await probeComposer(mSel, target);
      if (p.ok && p.matched === 1) {
        return { ...p, selector: mSel, exact: true };
      }
    }
    if (sessionKey) {
      const tSel = `[data-tile-key]:has([data-turn-session="${cssAttr(sessionKey)}"]${LIVE}) [data-composer="input"]${LIVE}`;
      const p = await probeComposer(tSel, target);
      if (p.ok && p.matched === 1) {
        return { ...p, selector: tSel, exact: true };
      }
    }
    const p = await probeComposer(SESSION_INPUT_SEL, target);
    if (p.ok && p.matched > 1) {
      // Split-pane with multiple visible session composers and no exact tile match:
      // do not mirror another pane's draft into this session.
      return { ok: true, text: '', matched: p.matched, window: p.window, selector: SESSION_INPUT_SEL, exact: false };
    }
    return { ...p, selector: SESSION_INPUT_SEL, exact: p.ok && p.matched === 1 };
  }

  async function readChatComposerLive(target, roomId = '') {
    const rid = String(roomId || '').trim();
    if (rid) {
      const exactSel = `[data-chat-composer="${cssAttr(rid)}"] [role="textbox"]${LIVE}`;
      const exact = await probeComposer(exactSel, target);
      if (exact.ok && exact.matched === 1) {
        return {
          ok: true,
          raw: exact.text,
          text: stripPlaceholder(exact.text),
          selector: exactSel,
          window: exact.window,
        };
      }
    }
    const primary = await probeComposer(CHAT_TEXTBOX_SEL, target);
    if (primary.ok) {
      if (rid && primary.matched > 1) {
        return { ok: true, raw: '', text: '', selector: CHAT_TEXTBOX_SEL, window: primary.window };
      }
      const cleaned = stripPlaceholder(primary.text);
      if (cleaned) return { ok: true, raw: primary.text, text: cleaned, selector: CHAT_TEXTBOX_SEL, window: primary.window };
      // Double check [data-chat-field] in case textbox returned only placeholder while field holds text.
      const fallback = await probeComposer(CHAT_FIELD_SEL, target);
      const fbClean = (fallback.ok && (!rid || fallback.matched <= 1)) ? stripPlaceholder(fallback.text) : '';
      return {
        ok: true,
        raw: fbClean ? fallback.text : primary.text,
        text: fbClean,
        selector: fbClean ? CHAT_FIELD_SEL : CHAT_TEXTBOX_SEL,
        window: primary.window,
      };
    }
    const fallback = await probeComposer(CHAT_FIELD_SEL, target);
    if (fallback.ok) {
      if (rid && fallback.matched > 1) {
        return { ok: true, raw: '', text: '', selector: CHAT_FIELD_SEL, window: fallback.window };
      }
      return {
        ok: true,
        raw: fallback.text,
        text: stripPlaceholder(fallback.text),
        selector: CHAT_FIELD_SEL,
        window: fallback.window,
      };
    }
    return { ok: false, raw: '', text: '', selector: '', window: target || 'main' };
  }

  function extractNameFromPlaceholder(raw) {
    const m = PLACEHOLDER_NAME_RE.exec(String(raw || '').trim());
    return m && m[1] ? m[1].trim() : '';
  }

  const contextCountCache = new Map();
  const contextCountInFlight = new Set();
  function resolveContextCount(kind, targetId, lastSeq) {
    if (!kind || kind === 'none' || !targetId) return 0;
    const key = `${kind}:${targetId}`;
    const cached = contextCountCache.get(key);
    const now = Date.now();
    if (cached && now - cached.at < CTX_COUNT_TTL_MS && cached.lastSeq === lastSeq) {
      return cached.count;
    }
    if (!contextCountInFlight.has(key)) {
      contextCountInFlight.add(key);
      fetchActiveContextHistory({ kind, title: '', targetId }, { limit: MAX_CONTEXT_LIMIT })
        .then((res) => {
          const count = Math.max(0, Math.min(MAX_CONTEXT_LIMIT, Number(res && res.messageCount) || 0));
          contextCountCache.set(key, { lastSeq, count, at: Date.now() });
        })
        .catch(() => {})
        .finally(() => {
          contextCountInFlight.delete(key);
        });
    }
    return cached ? cached.count : null;
  }

  async function listAvailableTargets(catalog = null) {
    const [meta, sessions] = await Promise.all([
      getChatMeta(false),
      getSessions(false),
    ]);
    const miraBot = findMiraBot(meta && meta.assistants);
    const rooms = (meta && Array.isArray(meta.rooms)) ? meta.rooms : [];
    const dmTargets = [];
    const otherRoomTargets = [];
    const seenRooms = new Set();

    for (const r of rooms) {
      if (!r || !r.id || seenRooms.has(r.id)) continue;
      seenRooms.add(r.id);
      const resolved = resolveRoomMeta(r.id, meta);
      const inheritedModel = resolveInheritedModel({
        kind: resolved.kind,
        session: null,
        assistant: resolved.assistant,
        miraBot: resolved.miraBot || miraBot,
        catalog,
      });
      const lastActiveAt = Math.max(
        Date.parse(r.last && r.last.ts) || 0,
        Date.parse(r.handed && r.handed.ts) || 0,
      );
      const item = {
        kind: resolved.kind,
        targetId: r.id,
        title: resolved.title,
        peerUid: resolved.peerUid || '',
        assistantId: (resolved.assistant && resolved.assistant.id) || '',
        assistantName: (resolved.assistant && resolved.assistant.name) || '',
        agent: (resolved.assistant && resolved.assistant.agent) || '',
        inheritedModel,
        lastSeq: resolved.lastSeq,
        lastActiveAt,
      };
      if (resolved.kind === 'dm') dmTargets.push(item);
      else otherRoomTargets.push(item);
    }

    const sortRoomsDesc = (a, b) => (
      ((b.lastActiveAt || 0) - (a.lastActiveAt || 0))
      || ((Number(b.lastSeq) || 0) - (Number(a.lastSeq) || 0))
      || String(a.title || '').localeCompare(String(b.title || ''), 'zh-CN')
    );
    dmTargets.sort(sortRoomsDesc);
    otherRoomTargets.sort(sortRoomsDesc);

    const sessionTargets = [];
    const orderedSessions = (Array.isArray(sessions) ? sessions : [])
      .filter((s) => s && s.sessionKey)
      .map((s) => ({ s, lastActiveAt: Number(s.updatedAt || s.createdAt || 0) || 0 }))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt)
      .slice(0, 15);
    for (const { s, lastActiveAt } of orderedSessions) {
      const fallbackAgent = s.agent || String(s.sessionKey).split(':')[0] || '';
      const title = cleanSessionTitle(s.title)
        || (s.workdir ? path.basename(s.workdir) : '')
        || (fallbackAgent ? `${fallbackAgent} 工作会话` : s.sessionKey);
      const inheritedModel = resolveInheritedModel({
        kind: 'session',
        session: {
          agent: fallbackAgent,
          model: s.model || '',
          effort: s.effort || '',
        },
        assistant: null,
        miraBot,
        catalog,
      });
      sessionTargets.push({
        kind: 'session',
        targetId: s.sessionKey,
        title,
        workdir: s.workdir || '',
        agent: fallbackAgent,
        inheritedModel,
        lastActiveAt,
      });
    }

    return {
      capturedAt: Date.now(),
      targets: [...dmTargets, ...otherRoomTargets, ...sessionTargets],
    };
  }

  async function detectActiveContext(sessionHint, catalog = null) {
    const nav = await readNavState(undefined);
    const cur = (nav && nav.current) || {};
    const tab = String(cur.tab || '');
    const layer = cur.layer || null;
    const navMountKey = cur.mountKey ? String(cur.mountKey) : '';
    const navSessionKey = cur.sessionKey ? String(cur.sessionKey) : '';
    const curRoom = cur.room ? String(cur.room).trim() : '';

    // Decide fast probe order to avoid unnecessary extra interact round-trips.
    const likelySession = tab === 'tasks' || Boolean(navSessionKey) || layer === 'session';
    let chatBox = { ok: false, raw: '', text: '', selector: '', window: 'main' };
    let sessionBox = { ok: false, text: '', matched: 0, window: 'main', selector: SESSION_INPUT_SEL };

    if (likelySession) {
      sessionBox = await readSessionComposerLive(navMountKey, navSessionKey, undefined);
      if (!sessionBox.ok && curRoom) {
        chatBox = await readChatComposerLive(undefined, curRoom);
      }
    } else if (curRoom) {
      chatBox = await readChatComposerLive(undefined, curRoom);
      if (!chatBox.ok) {
        sessionBox = await readSessionComposerLive(navMountKey, navSessionKey, undefined);
      }
    } else {
      chatBox = await readChatComposerLive(undefined, '');
      if (!chatBox.ok) {
        sessionBox = await readSessionComposerLive(navMountKey, navSessionKey, undefined);
      }
    }

    const sessionDominant = (
      (tab === 'tasks' || Boolean(cur.sessionKey))
      || (layer === 'session' && sessionBox.ok && !chatBox.ok)
      || (!chatBox.ok && sessionBox.ok)
    );

    const meta = await getChatMeta(false);
    const miraBot = findMiraBot(meta && meta.assistants);

    if (sessionDominant) {
      const navSessionKey = cur.sessionKey ? String(cur.sessionKey) : '';
      const navMountKey = cur.mountKey ? String(cur.mountKey) : '';
      const resolvedKey = navSessionKey || (sessionHint && sessionHint.sessionKey) || '';

      const list = await getSessions(false);
      let picked = null;
      if (resolvedKey) {
        picked = list.find((s) => s.sessionKey === resolvedKey) || null;
        if (!picked) {
          const fresh = await getSessions(true);
          picked = fresh.find((s) => s.sessionKey === resolvedKey) || null;
        }
      }
      if (!picked && !resolvedKey && sessionHint && sessionHint.title) {
        picked = list.find((s) => s.title === sessionHint.title && (!sessionHint.agent || s.agent === sessionHint.agent)) || null;
      }
      if (!picked && !resolvedKey && sessionHint && sessionHint.folder) {
        picked = list.find((s) => s.workdir && path.basename(s.workdir) === sessionHint.folder) || null;
      }
      if (!picked && !resolvedKey) {
        picked = list.find((s) => s.open) || list[0] || null;
      }

      const targetId = resolvedKey || (picked && picked.sessionKey) || '';
      // The sidebar-fallback target (no nav-resolved session) is a display hint only —
      // the write path must refuse to trust it (cannot prove which tile it belongs to).
      const targetGuessed = !resolvedKey && Boolean(targetId);
      const turnMeta = (!picked || !picked.model) && targetId ? await getSessionTurnMeta(targetId) : null;
      const fallbackAgent = targetId ? String(targetId).split(':')[0] : '';
      const sessionObj = {
        agent: (picked && picked.agent) || (turnMeta && turnMeta.agent) || (sessionHint && sessionHint.agent) || fallbackAgent,
        model: (picked && picked.model) || (turnMeta && turnMeta.model) || (sessionHint && sessionHint.model) || '',
        effort: (picked && picked.effort) || (turnMeta && turnMeta.effort) || '',
      };
      const title = cleanSessionTitle(picked && picked.title)
        || cleanSessionTitle(sessionHint && sessionHint.title)
        || cleanSessionTitle(turnMeta && turnMeta.title)
        || (picked && picked.workdir ? path.basename(picked.workdir) : '')
        || (fallbackAgent ? `${fallbackAgent} 工作会话` : '当前工作会话');
      const draftText = sessionBox.ok ? stripPlaceholder(sessionBox.text) : '';
      const inheritedModel = resolveInheritedModel({
        kind: 'session',
        session: sessionObj,
        assistant: null,
        miraBot,
        catalog,
      });

      const contextCount = resolveContextCount('session', targetId, null);

      return {
        kind: 'session',
        title,
        targetId,
        mountKey: navMountKey,
        navActiveSessionKey: navSessionKey,
        targetGuessed,
        workdir: (picked && picked.workdir) || '',
        agent: sessionObj.agent || '',
        window: 'main',
        tab: tab || 'tasks',
        layer,
        composerSelector: sessionBox.selector || SESSION_INPUT_SEL,
        composerKind: '会话输入框',
        composerFound: sessionBox.ok,
        draftText,
        draftWhere: `会话 · ${title}`,
        inheritedModel,
        lastSeq: null,
        contextCount,
        capturedAt: Date.now(),
      };
    }

    if (cur.room || chatBox.ok) {
      const roomId = String(cur.room || '').trim();
      let resolved = roomId ? resolveRoomMeta(roomId, meta) : null;
      if (resolved && resolved.title === roomId && meta) {
        const freshMeta = await getChatMeta(true);
        resolved = resolveRoomMeta(roomId, freshMeta);
      }

      const fallbackTitle = extractNameFromPlaceholder(chatBox.raw);
      const kind = resolved ? resolved.kind : 'dm';
      const title = (resolved && resolved.title && resolved.title !== roomId ? resolved.title : fallbackTitle)
        || (resolved && resolved.title)
        || '当前聊天';
      const kindLabel = kind === 'dm' ? '私聊输入框' : kind === 'general' ? '大厅输入框' : '群聊输入框';
      const shortKind = kind === 'dm' ? '私聊' : kind === 'general' ? '大厅' : '群聊';
      const inheritedModel = resolveInheritedModel({
        kind,
        session: null,
        assistant: resolved ? resolved.assistant : null,
        miraBot: (resolved && resolved.miraBot) || miraBot,
        catalog,
      });

      const lastSeq = resolved ? resolved.lastSeq : null;
      const contextCount = resolveContextCount(kind, roomId, lastSeq);

      return {
        kind,
        title,
        targetId: roomId,
        peerUid: (resolved && resolved.peerUid) || '',
        assistantId: (resolved && resolved.assistant && resolved.assistant.id) || '',
        assistantName: (resolved && resolved.assistant && resolved.assistant.name) || '',
        agent: (resolved && resolved.assistant && resolved.assistant.agent) || '',
        window: 'main',
        tab: tab || 'chats',
        layer,
        composerSelector: chatBox.selector || CHAT_TEXTBOX_SEL,
        composerKind: kindLabel,
        composerFound: chatBox.ok,
        draftText: chatBox.text || '',
        draftWhere: `${shortKind} · ${title}`,
        inheritedModel,
        lastSeq,
        contextCount,
        capturedAt: Date.now(),
      };
    }

    // Fallback: standalone channels window if open.
    const chState = await host.interact({ action: 'ui', command: 'chat.state' }, 'channels').catch(() => null);
    const chRoomId = String((chState && chState.data && chState.data.room) || '').trim();
    const chBox = await readChatComposerLive('channels', chRoomId);
    if (chBox.ok) {
      const roomId = chRoomId;
      const resolved = roomId ? resolveRoomMeta(roomId, meta) : null;
      const fallbackTitle = extractNameFromPlaceholder(chBox.raw);
      const kind = resolved ? resolved.kind : 'dm';
      const title = (resolved && resolved.title && resolved.title !== roomId ? resolved.title : fallbackTitle)
        || (resolved && resolved.title)
        || '频道窗口';
      const shortKind = kind === 'dm' ? '私聊' : kind === 'general' ? '大厅' : '群聊';
      const inheritedModel = resolveInheritedModel({
        kind,
        session: null,
        assistant: resolved ? resolved.assistant : null,
        miraBot: (resolved && resolved.miraBot) || miraBot,
        catalog,
      });

      const lastSeq = resolved ? resolved.lastSeq : null;
      const contextCount = resolveContextCount(kind, roomId, lastSeq);

      return {
        kind,
        title,
        targetId: roomId,
        peerUid: (resolved && resolved.peerUid) || '',
        assistantId: (resolved && resolved.assistant && resolved.assistant.id) || '',
        assistantName: (resolved && resolved.assistant && resolved.assistant.name) || '',
        agent: (resolved && resolved.assistant && resolved.assistant.agent) || '',
        window: 'channels',
        tab: 'chats',
        layer: null,
        composerSelector: chBox.selector || CHAT_TEXTBOX_SEL,
        composerKind: kind === 'dm' ? '私聊输入框' : '群聊输入框',
        composerFound: true,
        draftText: chBox.text || '',
        draftWhere: `${shortKind} · ${title}`,
        inheritedModel,
        lastSeq,
        contextCount,
        capturedAt: Date.now(),
      };
    }

    return {
      kind: 'none',
      title: '',
      targetId: '',
      agent: '',
      window: 'main',
      tab,
      layer,
      composerSelector: '',
      composerKind: '',
      composerFound: false,
      draftText: '',
      draftWhere: '',
      inheritedModel: resolveInheritedModel({ kind: 'none', session: null, assistant: null, miraBot, catalog }),
      lastSeq: null,
      contextCount: 0,
      capturedAt: Date.now(),
    };
  }

  // Remote requests carry an explicit target and never resolve desktop focus.
  async function readTargetMessages(ctx, limit) {
    if (!ctx?.targetId || !['session', 'dm', 'group', 'general'].includes(ctx.kind)) return [];
    const reqId = 'pa-history-' + randomUUID();
    if (ctx.kind === 'session') {
      const hRes = await host.request(
        { type: 'getHistory', reqId, sessionKey: ctx.targetId, limit: Math.max(12, limit) },
        (m) => (m.type === 'history' && m.reqId === reqId ? m : undefined),
        8000,
      );
      if (!hRes || hRes.ok === false || !Array.isArray(hRes.turns)) throw new Error('读取工作会话历史失败');
      return sessionMessages(hRes.turns);
    }
    const res = await host.request(
      { type: 'chatHistory', reqId, room: ctx.targetId, limit: Math.max(15, limit + 20) },
      (m) => (m.type === 'chatPage' && m.reqId === reqId ? m : undefined),
      8000,
    );
    if (!res || res.ok === false || !Array.isArray(res.events)) throw new Error('读取聊天历史失败');
    return chatMessages(res.events);
  }

  function selectableMessages(ctx, messages) {
    const window = messages.slice(-MAX_CONTEXT_LIMIT);
    const ids = window.map((message) => {
      // Bind identifiers to both their target and content. A changed or retracted
      // message must be selected again, and duplicate unkeyed turns are ambiguous.
      return createHash('sha256')
        .update(JSON.stringify([ctx.kind, ctx.targetId, message.id, message.role, message.time, message.body]))
        .digest('base64url').slice(0, 22);
    });
    const repeated = new Set(ids.filter((id, index) => ids.indexOf(id) !== index));
    return window.map((message, index) => ({
      ...message,
      id: repeated.has(ids[index]) ? '' : ids[index],
      sequence: message.sequence || `#${index + 1}`,
    }));
  }

  async function listContextMessages(ctx) {
    if (!ctx?.targetId || !['session', 'dm', 'group', 'general'].includes(ctx.kind)) {
      throw Object.assign(new Error('请先选择对话'), { code: 'invalid_target' });
    }
    const messages = selectableMessages(ctx, await readTargetMessages(ctx, MAX_CONTEXT_LIMIT));
    return {
      kind: ctx.kind,
      targetId: ctx.targetId,
      limit: MAX_CONTEXT_LIMIT,
      messages: messages.map(({ id, sequence, role, who, time, body }) => ({
        id, sequence, role, who, time, preview: body.replace(/\s+/g, ' ').slice(0, 80),
      })),
    };
  }

  async function fetchActiveContextHistory(activeCtx, { limit = DEFAULT_CONTEXT_LIMIT, maxChars, mode, messageIds } = {}) {
    const ctx = activeCtx || await detectActiveContext(null);
    const result = { kind: ctx?.kind || 'none', title: ctx?.title || '', targetId: ctx?.targetId || '' };
    const selectionMode = normalizeContextMode(mode);
    const empty = { ...result, messageCount: 0, contextText: '' };
    if (selectionMode === 'draft') return empty;

    const bounded = selectionMode === 'recent' ? clampContextLimit(limit) : MAX_CONTEXT_LIMIT;
    const selectedIds = selectionMode === 'selected' && Array.isArray(messageIds) ? new Set(messageIds) : null;
    if (selectionMode === 'selected' && (!selectedIds?.size || selectedIds.size > MAX_CONTEXT_LIMIT || !ctx?.targetId)) {
      throw contextSelectionError();
    }
    try {
      const messages = await readTargetMessages(ctx, bounded);
      if (selectedIds) {
        const selected = selectableMessages(ctx, messages).filter((message) => message.id && selectedIds.has(message.id));
        if (selected.length !== selectedIds.size) throw contextSelectionError();
        return { ...result, messageCount: selected.length, contextText: selected.map((message) => message.line).join('\n') };
      }
      const options = { limit: bounded, maxChars: maxChars ?? (mode ? bounded * (MAX_ITEM_CHARS + 84) : undefined) };
      return { ...result, ...sliceAndCapLines(messages.map((message) => message.line), options) };
    } catch (e) {
      if (mode) throw e;
      log?.('读取上下文失败：' + (e.message || e));
      return empty;
    }
  }

  return {
    detectActiveContext,
    fetchActiveContextHistory,
    listContextMessages,
    getChatMeta,
    listAvailableTargets,
  };
}
