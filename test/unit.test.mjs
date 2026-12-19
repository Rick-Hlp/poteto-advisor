#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { sanitizeAdvisorResult, buildDirectPrompt } from '../src/prompts.mjs';
import { reportResult, sync } from '../pro.mira/functions.js';
import { formatChatEvents, resolveRoomMeta, resolveInheritedModel, createContextReader, cleanSessionTitle } from '../helper/context-reader.mjs';
import { orderedComposersFor, stripPlaceholder, createComposer, CHAT_TEXTBOX_SEL, SESSION_INPUT_SEL } from '../helper/composer.mjs';
import { isExcludedAuditPath, collectTopBloatedMemories, collectAuditContext } from '../helper/audit-context.mjs';
import {
  DEFAULT_STRATEGY_DIR,
  DEFAULT_STRATEGY_ID,
  isExcludedStrategyFile,
  listStrategies,
  loadStrategy,
  strategyListSignature,
} from '../helper/strategy-loader.mjs';
import { resolveValidEffort, pickDefaultDirectModel, createModelRunner } from '../helper/model-runner.mjs';
import { Host } from '../helper/host.mjs';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log('PASS:', name);
}
async function testAsync(name, fn) {
  await fn();
  passed++;
  console.log('PASS:', name);
}

test('sanitizeAdvisorResult protects 全局底线 from deletion category', () => {
  const res = sanitizeAdvisorResult(
    {
      action: 'audit',
      summary: '体检完成',
      rows: [
        { file: '全局底线.md', original: '1. 删数据先同意', category: '建议删', suggestion: '删掉', reason: '测试误删' },
        { file: '旧规则.md', original: '检查语法', category: '改自动检查', suggestion: '写成 node --check', reason: '可自动化' },
      ],
    },
    { action: 'audit' },
  );
  assert.equal(res.rows[0].category, '保留');
  assert.ok(res.guardTriggered);
  assert.equal(res.rows[1].category, '改自动检查');
  assert.equal(res.readOnly, true);
});

test('buildDirectPrompt injects DM/group context into polish when includeContext=true', () => {
  const p = buildDirectPrompt({
    action: 'polish',
    scenario: 'general',
    draft: '刚才那个继续做，把报错修掉',
    contextKind: 'dm',
    contextTitle: 'Mira Bot',
    contextCount: 2,
    contextText: '[#3698 Rick 16:45] 土豆参谋要绑定Bot和群聊\n[#3701 Mira Bot 16:49] 已安排升级',
    includeContext: true,
  });
  assert.match(p, /Bot 私聊（Mira Bot）最近 2 条对话上下文/);
  assert.match(p, /土豆参谋要绑定Bot和群聊/);
  assert.match(p, /具象化/);
});

test('buildDirectPrompt omits context when includeContext=false', () => {
  const p = buildDirectPrompt({
    action: 'polish',
    scenario: 'general',
    draft: '刚才那个继续做',
    contextKind: 'dm',
    contextTitle: 'Mira Bot',
    contextCount: 5,
    contextText: '[#1 Rick] 不应出现的上文',
    includeContext: false,
  });
  assert.doesNotMatch(p, /不应出现的上文/);
  assert.match(p, /已关闭「关联最近对话」/);
});

test('resolveRoomMeta distinguishes dm, group, and general with peer names', () => {
  const meta = {
    me: { uid: 'usr_1' },
    rooms: [
      { id: 'dm-ai-matrix+usr_1', kind: 'dm', members: ['usr_1', 'ai-matrix'], lastSeq: 3701 },
      { id: 'g-group', kind: 'group', title: '气垫船', lastSeq: 99 },
      { id: 'general', kind: 'general', lastSeq: 12 },
    ],
    assistants: [{ id: 'matrix', uid: 'ai-matrix', name: 'Mira Bot' }],
    people: [{ uid: 'usr_1', name: 'Rick' }],
  };
  const dm = resolveRoomMeta('dm-ai-matrix+usr_1', meta);
  assert.equal(dm.kind, 'dm');
  assert.equal(dm.title, 'Mira Bot');
  const grp = resolveRoomMeta('g-group', meta);
  assert.equal(grp.kind, 'group');
  assert.equal(grp.title, '气垫船');
  const gen = resolveRoomMeta('general', meta);
  assert.equal(gen.kind, 'general');
  assert.equal(gen.title, '大厅');
});

test('formatChatEvents filters retracted events, uses card.said, and caps default limit at 10', () => {
  const formatted = formatChatEvents([
    { kind: 'message', seq: 1, ts: '2026-12-18T16:45:00+08:00', name: 'Rick', text: '旧消息' },
    { kind: 'message', seq: 2, ts: '2026-12-18T16:46:00+08:00', name: 'Rick', text: '被撤回', retracted: true },
    { kind: 'message', seq: 3, ts: '2026-12-18T16:49:00+08:00', name: 'Mira Bot', text: '派单标题', card: { title: '派单标题', said: '真实回复正文' } },
  ]);
  assert.equal(formatted.messageCount, 2);
  assert.match(formatted.contextText, /#1 Rick 16:45/);
  assert.doesNotMatch(formatted.contextText, /被撤回/);
  assert.match(formatted.contextText, /真实回复正文/);

  const many = Array.from({ length: 14 }, (_, i) => ({
    kind: 'message',
    seq: i + 1,
    ts: '2026-12-18T16:50:00+08:00',
    name: 'Rick',
    text: `消息${i + 1}`,
  }));
  const cappedDefault = formatChatEvents(many);
  assert.equal(cappedDefault.messageCount, 10);
  assert.doesNotMatch(cappedDefault.contextText, /消息4\b/);
  assert.match(cappedDefault.contextText, /消息5\b/);
  assert.match(cappedDefault.contextText, /消息14\b/);

  const cappedExplicit = formatChatEvents(many, { limit: 25 });
  assert.equal(cappedExplicit.messageCount, 10);
});

test('composer ordering prioritizes chat textbox for dm/group and session input for session', () => {
  assert.equal(orderedComposersFor('dm')[0][0], CHAT_TEXTBOX_SEL);
  assert.equal(orderedComposersFor('group')[0][0], CHAT_TEXTBOX_SEL);
  assert.equal(orderedComposersFor('session')[0][0], SESSION_INPUT_SEL);
  assert.equal(stripPlaceholder('发消息到 Mira Bot'), '');
  assert.equal(stripPlaceholder('发消息到 气垫船'), '');
  assert.equal(stripPlaceholder('输入消息…'), '');
  assert.equal(stripPlaceholder('第一行\n第二行'), '第一行\n第二行');
});

// Async test: Host.interact serializes concurrent calls so replies never cross-resolve
{
  const h = new Host();
  const order = [];
  let inFlight = 0;
  let maxInFlight = 0;
  h.request = async (frame) => {
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    order.push('start:' + frame.args.tag);
    await new Promise((r) => setTimeout(r, frame.args.delay));
    order.push('end:' + frame.args.tag);
    inFlight--;
    return { ok: true, result: { ok: true, tag: frame.args.tag } };
  };
  const [a, b, c] = await Promise.all([
    h.interact({ action: 'read', tag: '1', delay: 25 }),
    h.interact({ action: 'read', tag: '2', delay: 5 }),
    h.interact({ action: 'read', tag: '3', delay: 5 }),
  ]);
  assert.equal(maxInFlight, 1);
  assert.deepEqual([a.tag, b.tag, c.tag], ['1', '2', '3']);
  assert.deepEqual(order, ['start:1', 'end:1', 'start:2', 'end:2', 'start:3', 'end:3']);
  passed++;
  console.log('PASS: Host.interact strictly serializes concurrent shellOp calls');
}

// Async test: composer uses live contextReader + setValue for DM multiline replace and undo
{
  let domValue = '发消息到 Mira Bot';
  const calls = [];
  const fakeHost = {
    async interact(args) {
      calls.push(args.action);
      if (args.action === 'read' && args.selector === CHAT_TEXTBOX_SEL) {
        return { ok: true, window: 'main', text: domValue.replace(/\n/g, ' ') };
      }
      if (args.action === 'setValue' && args.selector === CHAT_TEXTBOX_SEL) {
        domValue = args.value;
        return { ok: true, window: 'main', text: domValue };
      }
      return { ok: false, error: 'not found' };
    },
  };
  const fakeCtx = {
    async detectActiveContext() {
      return { kind: 'dm', title: 'Mira Bot', window: 'main', targetId: 'dm-ai-matrix+usr' };
    },
  };
  const comp = createComposer(fakeHost, () => {}, fakeCtx);
  const r = await comp.replaceDraft({ text: '行1\n行2', preferKind: 'session' });
  assert.equal(r.method, 'setValue');
  assert.equal(r.sent, false);
  assert.equal(r.where, '私聊输入框 · Mira Bot');
  assert.equal(domValue, '行1\n行2');
  assert.ok(!calls.includes('paste'), 'DM composer must never fall back to synthetic paste');
  assert.equal(calls[calls.length - 1], 'click', 'replaceDraft clicks main composer to focus cursor after write');
  passed++;
  console.log('PASS: composer prioritizes live contextReader, uses setValue for DM multiline, and focuses composer via click');
}

// Async test: session fetchActiveContextHistory aligns to 10 messages & detectActiveContext caches contextCount
{
  let historyCalls = 0;
  const fakeHost = {
    async interact(args) {
      if (args.command === 'nav.history.state') {
        return { ok: true, data: { current: { tab: 'tasks', sessionKey: 'codex:s1', layer: 'session' } } };
      }
      if (args.action === 'read' && args.selector === SESSION_INPUT_SEL) {
        return { ok: true, window: 'main', text: '草稿' };
      }
      return { ok: false };
    },
    async request(frame) {
      if (frame.type === 'chatOpen') {
        return { ok: true, rooms: [], assistants: [{ id: 'matrix', uid: 'ai-matrix', name: 'Mira Bot', agent: 'antigravity', model: 'gemini-4-neon' }], people: [] };
      }
      if (frame.type === 'listSessions') {
        return { sessions: [{ sessionKey: 'codex:s1', title: '测试会话', agent: 'codex', model: 'gpt-5.4' }] };
      }
      if (frame.type === 'getHistory') {
        historyCalls++;
        const turns = Array.from({ length: 7 }, (_, i) => ({
          prompt: `问${i + 1}`,
          text: `答${i + 1}`,
        }));
        return { type: 'history', reqId: frame.reqId, turns };
      }
      return {};
    },
  };
  const reader = createContextReader(fakeHost, () => {});
  const ctx1 = await reader.detectActiveContext(null, null);
  assert.equal(ctx1.kind, 'session');
  assert.equal(ctx1.contextCount, 10);
  assert.equal(historyCalls, 1);

  const ctx2 = await reader.detectActiveContext(null, null);
  assert.equal(ctx2.contextCount, 10);
  assert.equal(historyCalls, 1, 'detectActiveContext should reuse 10s contextCount cache');

  const hist = await reader.fetchActiveContextHistory(ctx1);
  assert.equal(hist.messageCount, 10);
  assert.doesNotMatch(hist.contextText, /用户：问2\b/);
  assert.match(hist.contextText, /用户：问3\b/);
  assert.match(hist.contextText, /助手：答7\b/);
  passed++;
  console.log('PASS: session history aligns to 10-message limit and detectActiveContext caches contextCount');
}

// Async test for sandboxed tool reportResult
{
  const store = new Map();
  let statusSet = null;
  const ctx = {
    space: {
      storage: {
        async set(k, v) { store.set(k, v); },
        async get(k) { return store.get(k); },
      },
      status: {
        async set(id, short, line) { statusSet = { id, short, line }; },
      },
    },
  };
  const r = await reportResult({
    action: 'audit',
    summary: '扫描3个文件',
    rows: [
      { file: '/Users/rick/个人沉淀/库/规则/全局底线.md', original: '不推送主分支', category: '建议删', suggestion: '移除', reason: '误判' },
    ],
  }, ctx);
  assert.equal(r.ok, true);
  const stored = store.get('latest.result');
  assert.equal(stored.rows[0].category, '保留');
  assert.equal(statusSet.id, 'advisor');
  passed++;
  console.log('PASS: reportResult stores sanitized result & protects 全局底线');
}

test('resolveInheritedModel inherits session model, Bot DM model, and Mira Bot for channels', () => {
  const catalog = {
    models: [
      { key: 'antigravity::gemini-4-neon', agent: 'antigravity', agentLabel: 'Antigravity', modelId: 'gemini-4-neon', label: 'gemini 4 neon', isByok: false, efforts: ['low', 'medium', 'high'] },
      { key: 'claude::profile:swe', agent: 'claude', agentLabel: 'Claude Code', modelId: 'profile:swe', label: 'SWE-2.1 · Devin', isByok: true, efforts: ['low', 'medium', 'high', 'max'] },
      { key: 'codex::gpt-6.3-astra', agent: 'codex', agentLabel: 'Codex', modelId: 'gpt-6.3-astra', label: 'gpt-6.3-astra', isByok: false, efforts: ['low', 'medium', 'high', 'xhigh'] },
    ],
  };
  const miraBot = { id: 'matrix', uid: 'ai-matrix', name: 'Mira Bot', agent: 'antigravity', model: 'gemini-4-neon', effort: 'high', chatEffort: 'medium', credit: 'credit' };
  const sweBot = { id: 'swe-2-1', uid: 'ai-swe-2-1', name: 'SWE-2.1 Bot', agent: 'claude', model: 'profile:swe', effort: 'max', credit: 'account' };

  const fromSess = resolveInheritedModel({ kind: 'session', session: { agent: 'codex', model: 'gpt-6.3-astra', effort: 'high' }, assistant: null, miraBot, catalog });
  assert.equal(fromSess.agent, 'codex');
  assert.equal(fromSess.modelId, 'gpt-6.3-astra');
  assert.equal(fromSess.sourceKind, 'session');

  const fromBot = resolveInheritedModel({ kind: 'dm', session: null, assistant: sweBot, miraBot, catalog });
  assert.equal(fromBot.agent, 'claude');
  assert.equal(fromBot.modelId, 'profile:swe');
  assert.equal(fromBot.label, 'SWE-2.1 · Devin');
  assert.equal(fromBot.isByok, true);
  assert.equal(fromBot.sourceKind, 'bot');

  const fromGroup = resolveInheritedModel({ kind: 'group', session: null, assistant: null, miraBot, catalog });
  assert.equal(fromGroup.agent, 'antigravity');
  assert.equal(fromGroup.modelId, 'gemini-4-neon');
  assert.equal(fromGroup.sourceKind, 'mira-bot');
});

// Async test: sync writes kv and drains q.* atomically
{
  const store = new Map([['q.req1', { op: 'ping', args: {} }], ['helper.hb', { seq: 1 }]]);
  const ctx = {
    space: {
      storage: {
        async set(k, v) { store.set(k, v); },
        async get(k) { return store.get(k); },
        async remove(k) { store.delete(k); },
        async keys() { return [...store.keys()]; },
      },
    },
  };
  const out = await sync({ kv: { 'helper.hb': { seq: 2 } } }, ctx);
  assert.equal(out.q['q.req1'].op, 'ping');
  assert.equal(store.has('q.req1'), false);
  assert.equal(store.get('helper.hb').seq, 2);
  passed++;
  console.log('PASS: sync writes heartbeat/context and takes pending q.* in one call');
}

test('resolveValidEffort defaults to medium when unspecified, caps inherited heavy efforts, and preserves valid request', () => {
  const cat = {
    models: [
      { agent: 'antigravity', modelId: 'gemini-4-neon', efforts: ['low', 'medium', 'high'], defaultEffort: 'low' },
      { agent: 'codex', modelId: 'gpt-5.4', efforts: ['low', 'medium', 'high', 'xhigh'], defaultEffort: 'low' },
      { agent: 'claude', modelId: 'fast-only', efforts: ['low', 'high'], defaultEffort: 'high' },
    ],
  };
  assert.equal(resolveValidEffort('antigravity', 'gemini-4-neon', '', cat, false), 'medium');
  assert.equal(resolveValidEffort('antigravity', 'gemini-4-neon', 'high', cat, false), 'high');
  assert.equal(resolveValidEffort('codex', 'gpt-5.4', 'xhigh', cat, true), 'medium');
  assert.equal(resolveValidEffort('codex', 'gpt-5.4', 'xhigh', cat, false), 'xhigh');
  assert.equal(resolveValidEffort('claude', 'fast-only', '', cat, false), 'low');
});

test('pickDefaultDirectModel prioritizes balanced flagship models', () => {
  const cat = {
    models: [
      { key: 'claude::profile:swe', agent: 'claude', modelId: 'profile:swe', isByok: true },
      { key: 'codex::gpt-5.4', agent: 'codex', modelId: 'gpt-5.4', isByok: false },
      { key: 'antigravity::gemini-4-neon', agent: 'antigravity', modelId: 'gemini-4-neon', isByok: false },
    ],
  };
  assert.equal(pickDefaultDirectModel(cat).key, 'antigravity::gemini-4-neon');
  const withoutNeon = { models: cat.models.filter((m) => m.key !== 'antigravity::gemini-4-neon') };
  assert.equal(pickDefaultDirectModel(withoutNeon).key, 'codex::gpt-5.4');
});

test('plugin.json declares a plain right-rail app (no session scope)', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  const app = manifest.extensions['pro.mira'].contributes.apps[0];
  assert.equal(manifest.version, '0.5.0');
  assert.equal(app.scope, undefined);
  assert.ok(Array.isArray(app.surfaces) && app.surfaces.includes('desktop'));
});

test('plugin.json keeps the right-rail app as the only entry (no inbox.header slot)', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  const contributes = manifest.extensions['pro.mira'].contributes;
  assert.ok(Array.isArray(contributes.apps) && contributes.apps.length === 1);
  assert.equal(contributes.slots, undefined);
});

test('cleanSessionTitle strips <handover> tags and collapses whitespace', () => {
  assert.equal(
    cleanSessionTitle('<handover from="zcode" to="claude">Grok 账号管线维护</handover>'),
    'Grok 账号管线维护',
  );
  assert.equal(
    cleanSessionTitle('  <handover   from="a">  多  余   空  白 </handover>  '),
    '多 余 空 白',
  );
  assert.equal(cleanSessionTitle(null), '');
});

const DYNAMIC_RESULT_IDS = new Set([
  'emptyState',
  'emptyDesc',
  'historyBanner',
  'btnApplyReplace',
  'btnApplyUndo',
  'btnCopyNew',
  'undoConflictCard',
  'btnUndoKeepCurrent',
  'btnUndoCopyOrig',
  'btnUndoForceOrig',
  'btnToggleSideBySide',
  'btnToggleOrig',
  'btnToggleChanges',
  'btnToggleAuditFiles',
  'auditFilesList',
  'btnCopyTable',
]);

function decodeHtml(s) {
  return String(s || '')
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

function makeStubNode(id, initialClasses = [], opts = {}) {
  const classes = new Set(initialClasses.filter(Boolean));
  const listeners = new Map();
  let html = '';
  const node = {
    id,
    value: '',
    checked: false,
    disabled: Boolean(opts.disabled),
    textContent: opts.textContent || '',
    title: '',
    className: [...classes].join(' '),
    src: '',
    style: {},
    dataset: { ...(opts.dataset || {}) },
    clientWidth: opts.clientWidth || 360,
    classList: {
      add: (...names) => {
        names.forEach((n) => classes.add(n));
        node.className = [...classes].join(' ');
      },
      remove: (...names) => {
        names.forEach((n) => classes.delete(n));
        node.className = [...classes].join(' ');
      },
      toggle: (name, force) => {
        const on = typeof force === 'boolean' ? force : !classes.has(name);
        if (on) classes.add(name);
        else classes.delete(name);
        node.className = [...classes].join(' ');
        return on;
      },
      contains: (name) => classes.has(name),
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatch: (type, eventObj = {}) => {
      const evt = { target: node, stopPropagation() {}, preventDefault() {}, ...eventObj };
      for (const fn of [...(listeners.get(type) || [])]) fn(evt);
    },
    querySelectorAll: (sel) => (opts.querySelectorAll ? opts.querySelectorAll(sel, html) : []),
    querySelector: () => null,
    setAttribute: () => {},
    focus: () => {},
    select: () => {},
    contains: () => false,
    scrollIntoView: () => {},
  };
  Object.defineProperty(node, 'innerHTML', {
    get: () => html,
    set: (val) => {
      html = String(val || '');
      if (opts.onSetHtml) opts.onSetHtml(html);
    },
  });
  return node;
}

function findMatchingClose(html, tagName, fromIdx) {
  const re = new RegExp(`<(/?)${tagName}\\b[^>]*>`, 'gi');
  re.lastIndex = fromIdx;
  let depth = 1;
  let m;
  while ((m = re.exec(html))) {
    if (m[1] === '/') {
      depth -= 1;
      if (depth === 0) return m.index;
    } else if (!/\/\s*>$/.test(m[0])) {
      depth += 1;
    }
  }
  return html.length;
}

function parseHtmlNodes(html) {
  const nodes = [];
  const openRe = /<(button|div|span|pre|ul|input|textarea)\b([^>]*)>/gi;
  let m;
  while ((m = openRe.exec(html))) {
    const tag = m[1].toLowerCase();
    const attrs = m[2];
    const idMatch = /\bid="([^"]+)"/i.exec(attrs);
    const classMatch = /\bclass="([^"]*)"/i.exec(attrs);
    const strippedAttrs = attrs.replace(/"[^"]*"/g, '');
    const disabled = /(?:^|\s)disabled(?:\s*=|\s|$)/i.test(strippedAttrs);
    const dataset = {};
    const dataRe = /\bdata-([a-z0-9-]+)="([^"]*)"/gi;
    let dm;
    while ((dm = dataRe.exec(attrs))) {
      const key = dm[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      dataset[key] = decodeHtml(dm[2]);
    }
    let textContent = '';
    if (tag !== 'input') {
      const closeIdx = findMatchingClose(html, tag, m.index + m[0].length);
      textContent = decodeHtml(html.slice(m.index + m[0].length, closeIdx).replace(/<[^>]+>/g, '')).trim();
    }
    const classes = classMatch ? classMatch[1].split(/\s+/).filter(Boolean) : [];
    const node = makeStubNode(idMatch ? idMatch[1] : '', classes, { disabled, textContent, dataset });
    nodes.push({ tag, node });
  }
  return nodes;
}

async function createPanelHarness({
  prefs = {},
  drafts = null,
  hb = { seq: 1, at: Date.now(), v: '0.5.0' },
  context = { kind: 'dm', title: 'Mira Bot', targetId: 'dm-1', draftText: '', contextCount: 3 },
  catalog = { capturedAt: 1, models: [] },
  onHelperCall = null,
  clipboard = undefined,
  execCommand = undefined,
} = {}) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const panelCode = fs.readFileSync(path.join(root, 'pro.mira/ui/panel.js'), 'utf8');
  const elements = new Map();
  let dynamicResultEls = new Map();
  const parsedChildren = new Map();
  const calls = [];
  const toasts = [];
  const intervals = [];
  const timeouts = [];
  let pollFn = null;

  const INITIAL_HIDDEN = new Set([
    'draftDirtyTag',
    'draftConflictBar',
    'draftConflictPreview',
    'busyBar',
    'errorWrap',
    'errorBar',
    'errorActions',
    'crossSessionBar',
    'offlineBar',
    'offlineHelp',
    'manualCopyBar',
    'strategyMenu',
    'strategyFallbackNote',
    'followModeCard',
    'customModeBox',
    'modelSearchHint',
  ]);

  function queryParsed(containerId, sel) {
    const list = parsedChildren.get(containerId) || [];
    const attrMatch = /^\[data-([a-z0-9-]+)\]$/i.exec(sel);
    if (attrMatch) {
      const dsKey = attrMatch[1].replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
      return list.filter(({ node }) => dsKey in node.dataset).map(({ node }) => node);
    }
    if (sel.startsWith('.')) {
      const cls = sel.slice(1);
      return list.filter(({ node }) => node.classList.contains(cls)).map(({ node }) => node);
    }
    return [];
  }

  const modeTabButtons = ['default', 'follow', 'custom'].map((mode) => (
    makeStubNode('', mode === 'default' ? ['mode-tab', 'active'] : ['mode-tab'], { dataset: { mode } })
  ));

  const getEl = (id) => {
    if (dynamicResultEls.has(id)) return dynamicResultEls.get(id);
    if (DYNAMIC_RESULT_IDS.has(id)) return null;
    if (!elements.has(id)) {
      const isHtmlContainer = id === 'resultArea' || id === 'modelList' || id === 'agentPills' || id === 'quotaControl';
      const nodeOpts = id === 'modelModeTabs'
        ? { querySelectorAll: (sel) => (sel === '[data-mode]' ? modeTabButtons : []) }
        : isHtmlContainer
          ? {
              onSetHtml: (html) => {
                const parsed = parseHtmlNodes(html);
                parsedChildren.set(id, parsed);
                if (id === 'resultArea') {
                  dynamicResultEls = new Map();
                  for (const { node: child } of parsed) {
                    if (child.id) dynamicResultEls.set(child.id, child);
                  }
                }
              },
              querySelectorAll: (sel) => queryParsed(id, sel),
            }
          : {};
      const node = makeStubNode(id, INITIAL_HIDDEN.has(id) ? ['hidden'] : [], nodeOpts);
      if (id === 'ctxToggle') node.checked = true;
      elements.set(id, node);
    }
    return elements.get(id);
  };

  const store = new Map([['ui.prefs', prefs]]);
  if (drafts !== null) store.set('ui.drafts', drafts);
  if (hb !== null) store.set('helper.hb', hb);
  if (context !== null) store.set('helper.context', context);
  if (catalog !== null) store.set('helper.catalog', catalog);

  const defaultHelperCall = (op, args) => {
    if (op === 'readDraft') return { ok: true, data: { found: true, text: '', bindingTitle: 'Mira Bot' } };
    if (op === 'runAdvisor') {
      return {
        ok: true,
        data: {
          id: 'res-' + calls.length,
          action: args.action,
          diagnosis: '诊断完成',
          suggestions: [],
          execution: args.expectedBinding
            ? {
                bindingKind: args.expectedBinding.kind,
                bindingTargetId: args.expectedBinding.targetId,
                bindingTitle: args.expectedBinding.title,
              }
            : {},
        },
      };
    }
    return { ok: true, data: {} };
  };

  const space = {
    ui: {
      toast: (msg) => {
        toasts.push(String(msg || ''));
        return undefined;
      },
      status: () => undefined,
    },
    session: { bound: () => false },
    fn: async (name, args) => {
      if (name === 'pull') {
        const out = {};
        for (const k of args.keys || []) out[k] = store.has(k) ? store.get(k) : null;
        return out;
      }
      return {};
    },
    storage: {
      get: async (k) => (store.has(k) ? store.get(k) : null),
      set: async (k, v) => {
        store.set(k, v);
        if (k.startsWith('q.')) {
          const id = k.slice(2);
          calls.push({ op: v.op, args: v.args, id });
          const res = onHelperCall ? onHelperCall(v.op, v.args, id, store) : defaultHelperCall(v.op, v.args);
          if (res && typeof res.then === 'function') {
            res.then((resolved) => {
              if (resolved !== undefined) store.set('r.' + id, resolved);
            });
          } else if (res !== undefined) {
            store.set('r.' + id, res);
          }
        }
      },
      remove: async (k) => { store.delete(k); },
    },
  };

  const document = {
    visibilityState: 'visible',
    activeElement: null,
    body: {
      appendChild: () => {},
      removeChild: () => {},
    },
    createElement: (tag) => makeStubNode(tag),
    getElementById: getEl,
    addEventListener: () => {},
    ...(execCommand !== undefined ? { execCommand } : {}),
  };

  const sandbox = {
    document,
    space,
    window: { space, __POTETO_AVATARS: {} },
    navigator: clipboard !== undefined ? { clipboard } : {},
    console,
    Date,
    Math,
    JSON,
    Map,
    Set,
    Promise,
    Array,
    Object,
    String,
    Number,
    Boolean,
    RegExp,
    Error,
    setTimeout: (fn, ms) => {
      const t = globalThis.setTimeout(fn, ms >= 200 ? 5 : 0);
      timeouts.push(t);
      return t;
    },
    clearTimeout: (t) => globalThis.clearTimeout(t),
    setInterval: (fn, ms) => {
      if (ms === 1000) {
        pollFn = fn;
        return 1000 + intervals.length;
      }
      const t = globalThis.setInterval(fn, ms);
      intervals.push(t);
      return t;
    },
    clearInterval: (t) => {
      if (typeof t === 'number' && t >= 1000) return;
      globalThis.clearInterval(t);
    },
  };

  vm.runInNewContext(panelCode, sandbox, { filename: 'panel.js' });
  const flush = (ms = 20) => new Promise((r) => globalThis.setTimeout(r, ms));
  await flush(20);

  return {
    getEl,
    store,
    calls,
    toasts,
    flush,
    async poll() {
      if (pollFn) pollFn();
      await flush(20);
    },
    dispose() {
      intervals.forEach((t) => globalThis.clearInterval(t));
      timeouts.forEach((t) => globalThis.clearTimeout(t));
    },
  };
}

async function runPanelStuckScenario({ includeContext, initialDraft = '', readDraftText = '' }) {
  const h = await createPanelHarness({
    prefs: { includeContext },
    onHelperCall: (op, args) => {
      if (op === 'readDraft') return { ok: true, data: { found: true, text: readDraftText, bindingTitle: 'Mira Bot' } };
      if (op === 'runAdvisor') return { ok: true, data: { id: 'res-1', action: args.action, diagnosis: '诊断完成', suggestions: [] } };
      return { ok: true, data: {} };
    },
  });
  try {
    if (initialDraft) {
      h.getEl('draftBox').value = initialDraft;
      h.getEl('draftBox').dispatch('input');
    }
    h.getEl('btnStuck').dispatch('click');
    await h.flush(40);
    return { calls: h.calls, errorBar: h.getEl('errorBar') };
  } finally {
    h.dispose();
  }
}

{
  const { calls, errorBar } = await runPanelStuckScenario({
    includeContext: false,
    initialDraft: '',
    readDraftText: '',
  });
  const readDraftCalls = calls.filter((c) => c.op === 'readDraft');
  const runCalls = calls.filter((c) => c.op === 'runAdvisor');
  assert.equal(readDraftCalls.length, 1);
  assert.equal(runCalls.length, 0);
  assert.equal(errorBar.className, 'info-bar');
  assert.match(errorBar.textContent, /已关闭上下文且输入框为空/);
  passed++;
  console.log('PASS: panel blocks stuck when includeContext=false and draft remains empty after readDraft');
}

{
  const { calls } = await runPanelStuckScenario({
    includeContext: false,
    initialDraft: '',
    readDraftText: '先帮我梳理登录报错',
  });
  const readDraftCalls = calls.filter((c) => c.op === 'readDraft');
  const runCalls = calls.filter((c) => c.op === 'runAdvisor');
  assert.equal(readDraftCalls.length, 1);
  assert.equal(runCalls.length, 1);
  assert.equal(runCalls[0].args.action, 'stuck');
  assert.equal(runCalls[0].args.includeContext, false);
  assert.equal(runCalls[0].args.draft, '先帮我梳理登录报错');
  passed++;
  console.log('PASS: panel pulls live draft via readDraft and runs stuck when includeContext=false');
}

{
  const { calls } = await runPanelStuckScenario({
    includeContext: false,
    initialDraft: '面板草稿内容',
    readDraftText: '',
  });
  const runCalls = calls.filter((c) => c.op === 'runAdvisor');
  assert.equal(runCalls.length, 1);
  assert.equal(runCalls[0].args.action, 'stuck');
  assert.equal(runCalls[0].args.includeContext, false);
  assert.equal(runCalls[0].args.draft, '面板草稿内容');
  passed++;
  console.log('PASS: panel runs stuck directly with panel draft when includeContext=false');
}

{
  const { calls } = await runPanelStuckScenario({
    includeContext: true,
    initialDraft: '',
    readDraftText: '不应被回读的文字',
  });
  const readDraftCalls = calls.filter((c) => c.op === 'readDraft');
  const runCalls = calls.filter((c) => c.op === 'runAdvisor');
  assert.equal(readDraftCalls.length, 0);
  assert.equal(runCalls.length, 1);
  assert.equal(runCalls[0].args.action, 'stuck');
  assert.equal(runCalls[0].args.includeContext, true);
  assert.equal(runCalls[0].args.draft, '');
  passed++;
  console.log('PASS: panel keeps original stuck behavior with includeContext=true and empty draft');
}

// Context Hygiene dynamic audit tests (isolated in os.tmpdir())
test('isExcludedAuditPath excludes checklists, backups, and archives while allowing live .md files', () => {
  assert.equal(isExcludedAuditPath('/Users/rick/个人沉淀/库/规则/20261213-全助手规则切换与独有条款核对单.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/20261218-其他核对单.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/AGENTS.md.bak'), true);
  assert.equal(isExcludedAuditPath('/tmp/matrix.md.bak-20261214-120000'), true);
  assert.equal(isExcludedAuditPath('/tmp/bot.archive.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/_archive-20261214/foo.md'), true);
  assert.equal(isExcludedAuditPath('/Users/rick/个人沉淀/库/规则/全局底线.md'), false);
  assert.equal(isExcludedAuditPath('/Users/rick/.mirasim/chat/assistant-memory/matrix.md'), false);
  assert.equal(isExcludedAuditPath('/Users/rick/.gemini/config/plugins/rick-core/rules/AGENTS.md'), false);
});

{
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-audit-'));
  try {
    const rulesDir = path.join(tmpRoot, 'rules');
    const packsDir = path.join(rulesDir, '项目规则包');
    const hoverPackDir = path.join(packsDir, 'HOVER-BLOG');
    const archivePackDir = path.join(packsDir, '_archive-20261214');
    const memDir = path.join(tmpRoot, 'assistant-memory');
    const memArchiveDir = path.join(memDir, '_archive-20261214');
    const projDir = path.join(tmpRoot, 'hover-blog');
    for (const d of [rulesDir, packsDir, hoverPackDir, archivePackDir, memDir, memArchiveDir, projDir]) {
      fs.mkdirSync(d, { recursive: true });
    }

    const globalBaselinePath = path.join(rulesDir, '全局底线.md');
    const globalAgentsPath = path.join(tmpRoot, 'AGENTS.md');
    const routingTablePath = path.join(rulesDir, '双主力路由与档位表.md');
    const assistantsJsonPath = path.join(tmpRoot, 'assistants.json');
    const matrixMemoryPath = path.join(memDir, 'matrix.md');

    fs.writeFileSync(globalBaselinePath, '# 全局底线\n1. 删数据先同意\n');
    fs.writeFileSync(globalAgentsPath, '# 全局 AGENTS\n称呼 Rick\n');
    fs.writeFileSync(routingTablePath, '# 双主力路由\nAntigravity + Codex\n');
    fs.writeFileSync(path.join(rulesDir, '20261213-全助手规则切换与独有条款核对单.md'), '历史核对单');

    fs.writeFileSync(path.join(projDir, 'AGENTS.md'), '# hover-blog 项目规则\n先跑测试再交付\n');
    fs.writeFileSync(path.join(hoverPackDir, '发布规范.md'), '# 发布规范\n静态构建检查\n');
    fs.writeFileSync(path.join(hoverPackDir, '旧版.md.bak-20261214'), '备份不应纳入');
    fs.writeFileSync(path.join(archivePackDir, 'hover-blog.md'), '归档不应纳入');

    fs.writeFileSync(assistantsJsonPath, JSON.stringify({
      assistants: [
        { id: 'matrix', uid: 'ai-matrix', name: 'Mira Bot', agent: 'antigravity', model: 'gemini-4-neon', job: '总控调度' },
        {
          id: 'etf-bot',
          uid: 'ai-etf-bot',
          name: 'ETF 观察员',
          agent: 'codex',
          model: 'gpt-5.4',
          job: '每日跟踪宽基 ETF 溢价与估值，严禁自动下单',
          rules: ['仅手工挂单', '口径区分份与手'],
          skills: ['spreadsheets'],
        },
      ],
    }));

    // Create 6 live memories + noise files to verify Top 5 sorting and exclusion
    fs.writeFileSync(matrixMemoryPath, 'M'.repeat(400) + '\nline2');
    fs.writeFileSync(path.join(memDir, 'etf-bot.md'), 'E'.repeat(1200) + '\nline2\nline3');
    fs.writeFileSync(path.join(memDir, 'alpha.md'), 'A'.repeat(2500));
    fs.writeFileSync(path.join(memDir, 'beta.md'), 'B'.repeat(1800));
    fs.writeFileSync(path.join(memDir, 'gamma.md'), 'G'.repeat(900));
    fs.writeFileSync(path.join(memDir, 'delta.md'), 'D'.repeat(200));
    // Noise files that must be excluded even if huge
    fs.writeFileSync(path.join(memDir, 'huge.archive.md'), 'X'.repeat(9999));
    fs.writeFileSync(path.join(memDir, 'huge.md.bak-20261214'), 'Y'.repeat(9999));
    fs.writeFileSync(path.join(memArchiveDir, 'nested.md'), 'Z'.repeat(9999));

    const opts = {
      globalBaselinePath,
      globalAgentsPath,
      routingTablePath,
      projectRulePacksDir: packsDir,
      assistantsJsonPath,
      assistantMemoryDir: memDir,
      matrixMemoryPath,
    };

    // (b) bot-dm scenario
    test('collectAuditContext handles bot-dm with bot job/rules, live memory, baseline, and global AGENTS', () => {
      const ctx = collectAuditContext({ kind: 'dm', assistantId: 'etf-bot', peerUid: 'ai-etf-bot', title: 'ETF 观察员' }, opts);
      assert.equal(ctx.scope, 'bot-dm');
      assert.equal(ctx.bot.id, 'etf-bot');
      assert.match(ctx.bot.job, /严禁自动下单/);
      assert.deepEqual(ctx.bot.rules, ['仅手工挂单', '口径区分份与手']);
      const targetPaths = ctx.targets.map((t) => t.path);
      assert.deepEqual(targetPaths, [
        path.join(memDir, 'etf-bot.md'),
        globalBaselinePath,
        globalAgentsPath,
      ]);
      assert.ok(ctx.filesChecked.includes(assistantsJsonPath));
      assert.ok(ctx.filesChecked.includes(path.join(memDir, 'etf-bot.md')));
      assert.ok(ctx.filesChecked.every((p) => !isExcludedAuditPath(p)));
      const memTarget = ctx.targets.find((t) => t.role === 'bot-memory');
      assert.equal(memTarget.exists, true);
      assert.equal(memTarget.lines, 3);
      assert.ok(memTarget.bytes > 1200);
    });

    // (c) session scenario
    test('collectAuditContext handles session with project AGENTS.md, matching rule pack, global AGENTS, and baseline', () => {
      const ctx = collectAuditContext({ kind: 'session', title: 'hover-blog 改版', workdir: projDir }, opts);
      assert.equal(ctx.scope, 'session');
      const targetPaths = ctx.targets.map((t) => t.path);
      assert.ok(targetPaths.includes(path.join(projDir, 'AGENTS.md')));
      assert.ok(targetPaths.includes(path.join(hoverPackDir, '发布规范.md')));
      assert.ok(targetPaths.includes(globalAgentsPath));
      assert.ok(targetPaths.includes(globalBaselinePath));
      assert.ok(!targetPaths.some((p) => p.includes('.bak') || p.includes('_archive')));
      assert.equal(ctx.filesChecked.length, 4);
    });

    // (d) global scenario (Mira Bot DM, group, general)
    test('collectAuditContext handles global scope (Mira Bot DM, group, general) and top 5 bloated live memories', () => {
      for (const active of [
        { kind: 'dm', assistantId: 'matrix', peerUid: 'ai-matrix', title: 'Mira Bot' },
        { kind: 'group', title: '气垫船' },
        { kind: 'general', title: '大厅' },
      ]) {
        const ctx = collectAuditContext(active, opts);
        assert.equal(ctx.scope, 'global');
        assert.deepEqual(ctx.targets.map((t) => t.path), [
          globalAgentsPath,
          globalBaselinePath,
          routingTablePath,
          matrixMemoryPath,
        ]);
        assert.equal(ctx.topBloatedMemories.length, 5);
        assert.deepEqual(
          ctx.topBloatedMemories.map((m) => m.botId),
          ['alpha', 'beta', 'etf-bot', 'gamma', 'matrix'],
        );
        assert.ok(ctx.topBloatedMemories.every((m) => !isExcludedAuditPath(m.path)));
      }

      const directTop = collectTopBloatedMemories(memDir, 5);
      assert.equal(directTop.length, 5);
      assert.equal(directTop[0].botId, 'alpha');
      assert.equal(directTop[0].bytes, 2500);
    });

    // (e) buildDirectPrompt for all 3 audit scopes
    test('buildDirectPrompt renders bot-dm, session, and global audit prompts without 20261213 checklist hardcoding', () => {
      const dmCtx = collectAuditContext({ kind: 'dm', assistantId: 'etf-bot', peerUid: 'ai-etf-bot', title: 'ETF 观察员' }, opts);
      const dmPrompt = buildDirectPrompt({ action: 'audit', auditContext: dmCtx });
      assert.match(dmPrompt, /scope=bot-dm/);
      assert.match(dmPrompt, /assistants\.json/);
      assert.match(dmPrompt, /严禁自动下单/);
      assert.match(dmPrompt, /全局底线\.md/);
      assert.doesNotMatch(dmPrompt, /20261213/);

      const sessCtx = collectAuditContext({ kind: 'session', title: 'hover-blog', workdir: projDir }, opts);
      const sessPrompt = buildDirectPrompt({ action: 'audit', auditContext: sessCtx });
      assert.match(sessPrompt, /scope=session/);
      assert.match(sessPrompt, /hover-blog/);
      assert.match(sessPrompt, /发布规范\.md/);
      assert.doesNotMatch(sessPrompt, /20261213/);

      const globCtx = collectAuditContext({ kind: 'group', title: '气垫船' }, opts);
      const globPrompt = buildDirectPrompt({ action: 'audit', auditContext: globCtx });
      assert.match(globPrompt, /scope=global/);
      assert.match(globPrompt, /Top 5/);
      assert.match(globPrompt, /alpha\.md/);
      assert.doesNotMatch(globPrompt, /huge\.archive\.md/);
      assert.doesNotMatch(globPrompt, /20261213/);
    });

    // (f) sanitizeAdvisorResult audit noise filtering, defaultFilesChecked fallback, and baseline protection
    test('sanitizeAdvisorResult filters noise filesChecked, falls back to defaultFilesChecked, and protects 全局底线', () => {
      const filtered = sanitizeAdvisorResult(
        {
          action: 'audit',
          summary: '体检完成',
          filesChecked: [
            '/Users/rick/个人沉淀/库/规则/20261213-全助手规则切换与独有条款核对单.md',
            '/Users/rick/.mirasim/chat/assistant-memory/foo.archive.md',
            '/Users/rick/.mirasim/chat/assistant-memory/foo.md.bak-20261214',
            '/Users/rick/.mirasim/chat/assistant-memory/_archive-20261214/old.md',
          ],
          rows: [
            { file: '全局底线.md', original: '不推送主分支', category: '建议删', suggestion: '移除', reason: '误删测试' },
          ],
        },
        {
          action: 'audit',
          defaultFilesChecked: [
            globalAgentsPath,
            globalBaselinePath,
            '/tmp/ignored.md.bak',
            globalBaselinePath,
          ],
        },
      );
      assert.deepEqual(filtered.filesChecked, [globalAgentsPath, globalBaselinePath]);
      assert.equal(filtered.rows[0].category, '保留');
      assert.ok(filtered.guardTriggered);
    });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

// External .md strategy loader & prompt shell-vs-soul tests
test('isExcludedStrategyFile filters hidden, backup, archive, README, and non-md files', () => {
  assert.equal(isExcludedStrategyFile('土豆姐（默认）.md'), false);
  assert.equal(isExcludedStrategyFile('Rick方案.md'), false);
  assert.equal(isExcludedStrategyFile('自定义策略.md'), false);
  assert.equal(isExcludedStrategyFile('.DS_Store'), true);
  assert.equal(isExcludedStrategyFile('.secret.md'), true);
  assert.equal(isExcludedStrategyFile('README.md'), true);
  assert.equal(isExcludedStrategyFile('readme.md'), true);
  assert.equal(isExcludedStrategyFile('Rick方案.md.bak'), true);
  assert.equal(isExcludedStrategyFile('Rick方案.bak-20261218.md'), true);
  assert.equal(isExcludedStrategyFile('old.archive.md'), true);
  assert.equal(isExcludedStrategyFile('notes.txt'), true);
});

{
  const tmpStratDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-strat-'));
  try {
    fs.writeFileSync(path.join(tmpStratDir, '土豆姐（默认）.md'), '土豆姐正文：先对齐再干活');
    fs.writeFileSync(path.join(tmpStratDir, 'Rick方案.md'), 'Rick方案正文：结论先行、反迎合、要命中数');
    fs.writeFileSync(path.join(tmpStratDir, 'README.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, '.hidden.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, 'draft.bak.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, 'old.archive.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, 'empty.md'), '   \n  ');

    test('listStrategies scans directory, filters noise, and orders default + Rick方案 first', () => {
      const res = listStrategies(tmpStratDir);
      assert.equal(res.exists, true);
      assert.deepEqual(res.strategies.map((s) => s.id), ['土豆姐（默认）', 'Rick方案', 'empty']);
      assert.equal(res.defaultId, DEFAULT_STRATEGY_ID);
    });

    test('loadStrategy hot-reads edits and newly added .md files without restart', () => {
      const s1 = loadStrategy('Rick方案', tmpStratDir);
      assert.equal(s1.fallback, false);
      assert.equal(s1.name, 'Rick方案');
      assert.match(s1.body, /结论先行/);

      const sigBefore = strategyListSignature(listStrategies(tmpStratDir));
      fs.writeFileSync(path.join(tmpStratDir, 'Rick方案.md'), 'Rick方案热更新V2：同口径对比');
      fs.writeFileSync(path.join(tmpStratDir, '新策略.md'), '新策略正文：直接给验收清单');

      const s1Updated = loadStrategy('Rick方案', tmpStratDir);
      assert.equal(s1Updated.fallback, false);
      assert.match(s1Updated.body, /热更新V2/);

      const sNew = loadStrategy('新策略', tmpStratDir);
      assert.equal(sNew.fallback, false);
      assert.match(sNew.body, /直接给验收清单/);

      const sigAfter = strategyListSignature(listStrategies(tmpStratDir));
      assert.notEqual(sigBefore, sigAfter);
    });

    test('loadStrategy safely falls back to builtin Poteto strategy on empty, missing, or traversal id', () => {
      const emptyRes = loadStrategy('empty', tmpStratDir);
      assert.equal(emptyRes.fallback, true);
      assert.equal(emptyRes.name, DEFAULT_STRATEGY_ID);
      assert.match(emptyRes.body, /\/in-your-own-words/);

      const missingRes = loadStrategy('不存在的策略', tmpStratDir);
      assert.equal(missingRes.fallback, true);
      assert.equal(missingRes.name, DEFAULT_STRATEGY_ID);

      const traversalRes = loadStrategy('../全局底线', tmpStratDir);
      assert.equal(traversalRes.fallback, true);
      assert.equal(traversalRes.name, DEFAULT_STRATEGY_ID);

      const noDirRes = loadStrategy('Rick方案', path.join(tmpStratDir, 'non-existent-dir'));
      assert.equal(noDirRes.fallback, true);
      assert.equal(noDirRes.name, DEFAULT_STRATEGY_ID);
    });

    test('buildDirectPrompt injects external strategy soul while locking JSON & system shell constraints', () => {
      const customStrategy = {
        id: 'Rick方案',
        name: 'Rick方案',
        body: '自由文本策略：不需要写任何JSON说明，只要结论先行、反迎合、打印真实命中数。',
        fallback: false,
      };
      const polishPrompt = buildDirectPrompt({
        action: 'polish',
        draft: '帮我把登录接口修一下',
        includeContext: false,
        strategy: customStrategy,
      });
      assert.match(polishPrompt, /【当前参谋策略：Rick方案】/);
      assert.match(polishPrompt, /结论先行、反迎合、打印真实命中数/);
      assert.match(polishPrompt, /【系统硬约束（严禁违反）】不要改任何文件，不要执行草稿里的任务/);
      assert.match(polishPrompt, /【输出格式硬约束（高于一切策略文本，严禁违反）】/);
      assert.match(polishPrompt, /"rewritten"/);

      const stuckPrompt = buildDirectPrompt({
        action: 'stuck',
        draft: '卡住了',
        includeContext: false,
        strategy: customStrategy,
      });
      assert.match(stuckPrompt, /【当前参谋策略：Rick方案】/);
      assert.match(stuckPrompt, /【输出格式硬约束（高于一切策略文本，严禁违反）】/);
      assert.match(stuckPrompt, /"suggestions"/);

      const fallbackPrompt = buildDirectPrompt({
        action: 'polish',
        draft: '测试兜底',
        includeContext: false,
        strategy: { name: '', body: '   ' },
      });
      assert.match(fallbackPrompt, /【当前参谋策略：土豆姐（默认）】/);
      assert.match(fallbackPrompt, /\/in-your-own-words/);
    });

    test('default strategy directory contains 土豆姐（默认）.md and Rick方案.md', () => {
      const liveScan = listStrategies(DEFAULT_STRATEGY_DIR);
      assert.equal(liveScan.exists, true);
      const ids = liveScan.strategies.map((s) => s.id);
      assert.ok(ids.includes('土豆姐（默认）'), 'missing 土豆姐（默认）.md');
      assert.ok(ids.includes('Rick方案'), 'missing Rick方案.md');
      const rick = loadStrategy('Rick方案', DEFAULT_STRATEGY_DIR);
      assert.equal(rick.fallback, false);
      assert.match(rick.body, /结论先行/);
      assert.match(rick.body, /已验证/);
    });
  } finally {
    fs.rmSync(tmpStratDir, { recursive: true, force: true });
  }
}

// v0.5.0 helper-level behavioral tests
await testAsync('composer rejects replaceDraft and insertAtCaret with target_mismatch (including same title, different targetId)', async () => {
  let domValue = '原内容';
  const mutCalls = [];
  let liveCtx = { kind: 'group', title: '乙组', window: 'main', targetId: 'g-b' };
  const fakeHost = {
    async interact(args) {
      if (args.action !== 'read') mutCalls.push(args.action);
      if (args.action === 'read' && args.selector === CHAT_TEXTBOX_SEL) {
        return { ok: true, window: 'main', text: domValue };
      }
      if (args.action === 'setValue') {
        domValue = args.value;
        return { ok: true, window: 'main', text: domValue };
      }
      return { ok: false, error: 'not found' };
    },
  };
  const comp = createComposer(fakeHost, () => {}, { detectActiveContext: async () => liveCtx });

  await assert.rejects(
    () => comp.replaceDraft({ text: '新内容', expectedTargetId: 'g-a', expectedKind: 'group', expectedTitle: '甲项目' }),
    (err) => err.code === 'target_mismatch' && err.details.expectedTargetId === 'g-a' && err.details.actualTargetId === 'g-b',
  );
  await assert.rejects(
    () => comp.insertAtCaret({ text: '追加句', expectedTargetId: 'g-a', expectedKind: 'group', expectedTitle: '甲项目' }),
    (err) => err.code === 'target_mismatch' && err.details.expectedTargetId === 'g-a' && err.details.actualTargetId === 'g-b',
  );

  liveCtx = { kind: 'group', title: '重名群聊', window: 'main', targetId: 'g-b' };
  await assert.rejects(
    () => comp.replaceDraft({ text: '新内容', expectedTargetId: 'g-a', expectedKind: 'group', expectedTitle: '重名群聊' }),
    (err) => err.code === 'target_mismatch' && err.details.actualTitle === '重名群聊' && err.details.actualTargetId === 'g-b',
  );
  await assert.rejects(
    () => comp.insertAtCaret({ text: '追加句', expectedTargetId: 'g-a', expectedKind: 'group', expectedTitle: '重名群聊' }),
    (err) => err.code === 'target_mismatch' && err.details.actualTargetId === 'g-b',
  );
  assert.deepEqual(mutCalls, []);
  assert.equal(domValue, '原内容');
});

await testAsync('composer replaceDraft enforces undo_conflict when modified after replace and allows force=true', async () => {
  let domValue = '新版\n千万保留这一行';
  const mutCalls = [];
  const fakeHost = {
    async interact(args) {
      if (args.action !== 'read') mutCalls.push(args.action);
      if (args.action === 'read' && args.selector === CHAT_TEXTBOX_SEL) {
        return { ok: true, window: 'main', text: domValue };
      }
      if (args.action === 'setValue' && args.selector === CHAT_TEXTBOX_SEL) {
        domValue = args.value;
        return { ok: true, window: 'main', text: domValue };
      }
      return { ok: true, window: 'main' };
    },
  };
  const comp = createComposer(fakeHost, () => {}, {
    detectActiveContext: async () => ({ kind: 'group', title: '甲项目', window: 'main', targetId: 'g-a' }),
  });

  await assert.rejects(
    () => comp.replaceDraft({
      text: '原稿',
      isUndo: true,
      expectedCurrent: '新版',
      force: false,
      expectedTargetId: 'g-a',
      expectedKind: 'group',
      expectedTitle: '甲项目',
    }),
    (err) => err.code === 'undo_conflict' && err.details.currentText === '新版\n千万保留这一行',
  );
  assert.deepEqual(mutCalls, []);
  assert.equal(domValue, '新版\n千万保留这一行');

  const forced = await comp.replaceDraft({
    text: '原稿',
    isUndo: true,
    expectedCurrent: '新版',
    force: true,
    expectedTargetId: 'g-a',
    expectedKind: 'group',
    expectedTitle: '甲项目',
  });
  assert.equal(forced.ok, true);
  assert.equal(forced.previous, '新版\n千万保留这一行');
  assert.equal(forced.current, '原稿');
  assert.equal(domValue, '原稿');
});

await testAsync('composer replaceDraft returns previous="" when composer only had placeholder text', async () => {
  let domValue = '发消息到 Mira Bot';
  const fakeHost = {
    async interact(args) {
      if (args.action === 'read' && args.selector === CHAT_TEXTBOX_SEL) {
        return { ok: true, window: 'main', text: domValue };
      }
      if (args.action === 'setValue' && args.selector === CHAT_TEXTBOX_SEL) {
        domValue = args.value;
        return { ok: true, window: 'main', text: domValue };
      }
      return { ok: true, window: 'main' };
    },
  };
  const comp = createComposer(fakeHost, () => {}, {
    detectActiveContext: async () => ({ kind: 'dm', title: 'Mira Bot', window: 'main', targetId: 'dm-1' }),
  });
  const r = await comp.replaceDraft({
    text: '改写后的正文',
    expectedTargetId: 'dm-1',
    expectedKind: 'dm',
    expectedTitle: 'Mira Bot',
  });
  assert.equal(r.ok, true);
  assert.equal(r.previous, '');
  assert.equal(r.current, '改写后的正文');
  assert.equal(domValue, '改写后的正文');
});

await testAsync('model-runner honors respectEmptyDraft and pins execution binding to expectedBinding', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-runner-'));
  const origHome = process.env.HOME;
  try {
    const binDir = path.join(tmpHome, '.mirasim', 'bin');
    fs.mkdirSync(binDir, { recursive: true });
    const capturedPath = path.join(tmpHome, 'captured-argv.json');
    const fakeCli = path.join(binDir, 'mirasim');
    fs.writeFileSync(
      fakeCli,
      `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
if (args.includes('agents')) {
  process.stdout.write(JSON.stringify({ agents: [{ id: 'antigravity', label: 'Antigravity', installed: true }] }));
} else {
  fs.writeFileSync(${JSON.stringify(capturedPath)}, JSON.stringify(args));
  process.stdout.write(JSON.stringify({ sessionKey: '', text: JSON.stringify({ rewritten: '改写结果', changes: ['更清楚'] }) }));
}
`,
      { mode: 0o755 },
    );

    process.env.HOME = tmpHome;
    const historyTargets = [];
    const fakeHost = {
      port: 0,
      async request(frame) {
        if (frame.type === 'getCatalog') {
          return {
            type: 'catalog',
            agent: 'antigravity',
            models: [{ id: 'gemini-4-neon', label: 'gemini 4 neon' }],
            effort: [{ id: 'low' }, { id: 'medium' }, { id: 'high' }],
            defaultEffort: 'medium',
          };
        }
        if (frame.type === 'getRelay') return { type: 'relay', relay: { available: false } };
        if (frame.type === 'getSpaceCredit') return { type: 'spaceCredit', ok: false };
        if (frame.type === 'getModelLayer') return { type: 'modelLayer', providers: [] };
        return {};
      },
      async collect() { return []; },
      sendRaw() {},
    };
    const fakeCtx = {
      async detectActiveContext() {
        return {
          kind: 'group',
          targetId: 'g-b',
          title: '乙组',
          draftText: '乙组未清空草稿',
          inheritedModel: { agent: 'antigravity', modelId: 'gemini-4-neon', label: 'gemini 4 neon', sourceLabel: 'Mira Bot' },
        };
      },
      async fetchActiveContextHistory(ctx) {
        historyTargets.push({ targetId: ctx.targetId, title: ctx.title, kind: ctx.kind });
        return {
          kind: ctx.kind,
          targetId: ctx.targetId,
          title: ctx.title,
          messageCount: 2,
          contextText: `[#1 Rick] ${ctx.title}上文`,
        };
      },
    };

    const runner = createModelRunner(fakeHost, () => {}, fakeCtx);

    await runner.runAdvisor({
      action: 'polish',
      draft: '',
      respectEmptyDraft: true,
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
    });
    let argv = JSON.parse(fs.readFileSync(capturedPath, 'utf8'));
    let promptText = argv[argv.indexOf('--text') + 1];
    assert.doesNotMatch(promptText, /乙组未清空草稿/);

    const pinnedRes = await runner.runAdvisor({
      action: 'polish',
      draft: '甲项目草稿',
      respectEmptyDraft: true,
      expectedBinding: { kind: 'group', targetId: 'g-a', title: '甲项目', workdir: '' },
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
    });
    argv = JSON.parse(fs.readFileSync(capturedPath, 'utf8'));
    promptText = argv[argv.indexOf('--text') + 1];
    assert.equal(pinnedRes.execution.bindingTargetId, 'g-a');
    assert.equal(pinnedRes.execution.bindingTitle, '甲项目');
    assert.equal(pinnedRes.execution.contextSession, '甲项目');
    assert.equal(historyTargets[historyTargets.length - 1].targetId, 'g-a');
    assert.match(promptText, /甲项目上文/);
    assert.doesNotMatch(promptText, /乙组未清空草稿/);
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

// v0.5.0 panel VM invariant tests (P0 / P1 / P2)
await testAsync('P0-1: late polish and audit results from 甲项目 never show in 乙组 and show crossSessionBar', async () => {
  let resolvePolish;
  let resolveAudit;
  const h = await createPanelHarness({
    context: { kind: 'group', targetId: 'g-a', title: '甲项目', draftText: '甲项目原稿', contextCount: 3 },
    onHelperCall: (op, args) => {
      if (op === 'runAdvisor' && args.action === 'polish') {
        return new Promise((r) => { resolvePolish = r; });
      }
      if (op === 'runAdvisor' && args.action === 'audit') {
        return new Promise((r) => { resolveAudit = r; });
      }
      return { ok: true, data: {} };
    },
  });
  try {
    h.getEl('btnPolish').dispatch('click');
    await h.flush(20);
    assert.equal(typeof resolvePolish, 'function');

    h.store.set('helper.context', { kind: 'group', targetId: 'g-b', title: '乙组', draftText: '乙组草稿', contextCount: 2 });
    await h.poll();
    assert.equal(h.getEl('draftBox').value, '乙组草稿');

    resolvePolish({
      ok: true,
      data: {
        id: 'res-ga-polish',
        action: 'polish',
        original: '甲项目原稿',
        rewritten: '甲项目改写结果',
        changes: ['收紧目标'],
        execution: { bindingKind: 'group', bindingTargetId: 'g-a', bindingTitle: '甲项目' },
      },
    });
    await h.flush(40);
    assert.doesNotMatch(h.getEl('resultArea').innerHTML, /甲项目改写结果/);
    assert.equal(h.getEl('crossSessionBar').classList.contains('hidden'), false);
    assert.match(h.getEl('crossSessionText').textContent, /甲项目/);

    h.store.set('helper.context', { kind: 'group', targetId: 'g-a', title: '甲项目', draftText: '甲项目原稿', contextCount: 3 });
    await h.poll();
    assert.match(h.getEl('resultArea').innerHTML, /甲项目改写结果/);

    h.getEl('btnDismissCross').dispatch('click');
    h.getEl('btnAudit').dispatch('click');
    await h.flush(20);
    assert.equal(typeof resolveAudit, 'function');

    h.store.set('helper.context', { kind: 'group', targetId: 'g-b', title: '乙组', draftText: '乙组草稿', contextCount: 2 });
    await h.poll();
    resolveAudit({
      ok: true,
      data: {
        id: 'res-ga-audit',
        action: 'audit',
        summary: '甲项目体检结论',
        filesChecked: ['AGENTS.md'],
        rows: [],
        execution: { bindingKind: 'group', bindingTargetId: 'g-a', bindingTitle: '甲项目' },
      },
    });
    await h.flush(40);
    assert.doesNotMatch(h.getEl('resultArea').innerHTML, /甲项目体检结论/);
    assert.equal(h.getEl('crossSessionBar').classList.contains('hidden'), false);
    assert.match(h.getEl('crossSessionText').textContent, /规则体检/);
  } finally {
    h.dispose();
  }
});

await testAsync('P0-2: manual draft edit shows 已手改 + draftConflictBar on poll, and offline edit carries over to empty main composer', async () => {
  const hOnline = await createPanelHarness({
    context: { kind: 'group', targetId: 'g-a', title: '甲项目', draftText: '原始主框', contextCount: 3 },
  });
  try {
    assert.equal(hOnline.getEl('draftBox').value, '原始主框');
    assert.equal(hOnline.getEl('draftDirtyTag').classList.contains('hidden'), true);

    hOnline.getEl('draftBox').value = '我的手改稿';
    hOnline.getEl('draftBox').dispatch('input');
    assert.equal(hOnline.getEl('draftDirtyTag').classList.contains('hidden'), false);

    hOnline.store.set('helper.context', { kind: 'group', targetId: 'g-a', title: '甲项目', draftText: '主框后来新内容', contextCount: 3 });
    await hOnline.poll();
    assert.equal(hOnline.getEl('draftBox').value, '我的手改稿');
    assert.equal(hOnline.getEl('draftConflictBar').classList.contains('hidden'), false);
    assert.equal(hOnline.getEl('draftConflictPreview').textContent, '主框后来新内容');
  } finally {
    hOnline.dispose();
  }

  const hOffline = await createPanelHarness({ hb: null, context: null });
  try {
    assert.equal(hOffline.getEl('helperPill').textContent, '未连接');
    hOffline.getEl('draftBox').value = '离线写下的灵感';
    hOffline.getEl('draftBox').dispatch('input');
    assert.equal(hOffline.getEl('draftDirtyTag').classList.contains('hidden'), false);

    hOffline.store.set('helper.hb', { seq: 2, at: Date.now(), v: '0.5.0' });
    hOffline.store.set('helper.context', { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '', contextCount: 3 });
    await hOffline.poll();
    assert.equal(hOffline.getEl('draftBox').value, '离线写下的灵感');
    assert.equal(hOffline.getEl('draftDirtyTag').classList.contains('hidden'), false);
    assert.equal(hOffline.getEl('draftConflictBar').classList.contains('hidden'), true);
    assert.equal(hOffline.store.get('ui.drafts')['dm:dm-1'].text, '离线写下的灵感');
  } finally {
    hOffline.dispose();
  }
});

await testAsync('P0-3: empty rewritten blocks replace, empty baseline undo restores "", and post-replace edit triggers undoConflictCard', async () => {
  const hEmpty = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '保留原稿', contextCount: 3 },
    onHelperCall: (op) => {
      if (op === 'runAdvisor') {
        return {
          ok: true,
          data: {
            id: 'pol-empty',
            action: 'polish',
            original: '保留原稿',
            rewritten: '   ',
            changes: [],
            execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
          },
        };
      }
      return { ok: true, data: {} };
    },
  });
  try {
    hEmpty.getEl('btnPolish').dispatch('click');
    await hEmpty.flush(40);
    const btnRep = hEmpty.getEl('btnApplyReplace');
    assert.ok(btnRep);
    assert.equal(btnRep.disabled, true);
    assert.match(btnRep.textContent, /正文为空/);
    btnRep.dispatch('click');
    await hEmpty.flush(20);
    assert.equal(hEmpty.calls.filter((c) => c.op === 'replaceDraft').length, 0);
  } finally {
    hEmpty.dispose();
  }

  let liveText = '';
  const hFlow = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '原稿', contextCount: 3 },
    onHelperCall: (op, args) => {
      if (op === 'readDraft') return { ok: true, data: { found: true, text: liveText, bindingTitle: 'Mira Bot' } };
      if (op === 'runAdvisor') {
        return {
          ok: true,
          data: {
            id: 'pol-ok',
            action: 'polish',
            original: '原稿',
            rewritten: '新版改写稿',
            changes: ['更具体'],
            execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
          },
        };
      }
      if (op === 'replaceDraft') {
        const previous = liveText;
        liveText = args.text;
        return { ok: true, data: { ok: true, where: '私聊输入框 · Mira Bot', previous, current: liveText } };
      }
      return { ok: true, data: {} };
    },
  });
  try {
    hFlow.getEl('btnPolish').dispatch('click');
    await hFlow.flush(40);

    // Replace when main composer was empty baseline ""
    hFlow.getEl('btnApplyReplace').dispatch('click');
    await hFlow.flush(40);
    assert.equal(hFlow.getEl('btnApplyReplace').disabled, true);
    assert.equal(hFlow.getEl('btnApplyReplace').textContent, '已回填');
    hFlow.getEl('btnApplyReplace').dispatch('click');
    await hFlow.flush(20);
    assert.equal(hFlow.calls.filter((c) => c.op === 'replaceDraft').length, 1);

    hFlow.getEl('btnApplyUndo').dispatch('click');
    await hFlow.flush(40);
    const undoCall = hFlow.calls.filter((c) => c.op === 'replaceDraft')[1];
    assert.equal(undoCall.args.isUndo, true);
    assert.equal(undoCall.args.text, '');
    assert.equal(hFlow.getEl('draftBox').value, '');
    assert.equal(liveText, '');

    // Re-apply from non-empty baseline, simulate post-replace edit, then resolve conflict
    liveText = '初始草稿';
    hFlow.getEl('btnApplyReplace').dispatch('click');
    await hFlow.flush(40);
    assert.equal(liveText, '新版改写稿');

    liveText = '新版改写稿\n千万保留这一行';
    hFlow.getEl('btnApplyUndo').dispatch('click');
    await hFlow.flush(40);
    assert.equal(hFlow.calls.filter((c) => c.op === 'replaceDraft').length, 3);
    const conflictCard = hFlow.getEl('undoConflictCard');
    assert.ok(conflictCard);
    assert.match(conflictCard.textContent, /千万保留这一行/);
    assert.equal(liveText, '新版改写稿\n千万保留这一行');

    hFlow.getEl('btnUndoForceOrig').dispatch('click');
    await hFlow.flush(40);
    const forceCall = hFlow.calls.filter((c) => c.op === 'replaceDraft')[3];
    assert.equal(forceCall.args.isUndo, true);
    assert.equal(forceCall.args.force, true);
    assert.equal(forceCall.args.text, '初始草稿');
    assert.equal(hFlow.getEl('undoConflictCard'), null);
    assert.equal(hFlow.getEl('draftBox').value, '初始草稿');
  } finally {
    hFlow.dispose();
  }
});

await testAsync('P1-3: btnClearDraft prevents auto-pull on polish/stuck and contextCount=0 shows 暂无上文 and blocks empty stuck', async () => {
  const h = await createPanelHarness({
    prefs: { includeContext: false },
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '主框旧草稿', contextCount: 3 },
  });
  try {
    assert.equal(h.getEl('draftBox').value, '主框旧草稿');
    h.getEl('btnClearDraft').dispatch('click');
    assert.equal(h.getEl('draftBox').value, '');
    assert.equal(h.store.get('ui.drafts')['dm:dm-1'], undefined);

    h.getEl('btnPolish').dispatch('click');
    await h.flush(20);
    h.getEl('btnStuck').dispatch('click');
    await h.flush(20);
    assert.equal(h.calls.filter((c) => c.op === 'readDraft').length, 0);
    assert.equal(h.calls.filter((c) => c.op === 'runAdvisor').length, 0);
    assert.equal(h.getEl('draftBox').value, '');

    await h.poll();
    assert.equal(h.getEl('draftBox').value, '');
    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '新输入的一句话', contextCount: 3 });
    await h.poll();
    assert.equal(h.getEl('draftBox').value, '新输入的一句话');

    h.getEl('ctxToggle').checked = true;
    h.getEl('ctxToggle').dispatch('change');
    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-new', title: '新会话Bot', draftText: '', contextCount: 0 });
    await h.poll();
    assert.equal(h.getEl('ctxToggleLabel').textContent, '暂无上文');
    h.getEl('btnStuck').dispatch('click');
    await h.flush(20);
    assert.equal(h.calls.filter((c) => c.op === 'runAdvisor').length, 0);
    assert.match(h.getEl('errorBar').textContent, /暂无历史对话上文/);
  } finally {
    h.dispose();
  }
});

await testAsync('P1-4: auditBtnLabel updates accurately for session, non-Mira-Bot dm, Mira Bot dm, and group', async () => {
  const h = await createPanelHarness({
    context: { kind: 'session', targetId: 'codex:s1', title: 'mira-poteto-advisor', contextCount: 4 },
  });
  try {
    assert.equal(h.getEl('auditBtnLabel').textContent, '体检本项目规则');

    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-etf', assistantId: 'etf-bot', peerUid: 'ai-etf-bot', title: 'ETF 观察员', contextCount: 2 });
    await h.poll();
    assert.equal(h.getEl('auditBtnLabel').textContent, '体检该 Bot 规则');

    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-matrix', assistantId: 'matrix', peerUid: 'ai-matrix', title: 'Mira Bot', contextCount: 5 });
    await h.poll();
    assert.equal(h.getEl('auditBtnLabel').textContent, '体检公共规则');

    h.store.set('helper.context', { kind: 'group', targetId: 'g-1', title: '气垫船', contextCount: 8 });
    await h.poll();
    assert.equal(h.getEl('auditBtnLabel').textContent, '体检公共规则');
  } finally {
    h.dispose();
  }
});

await testAsync('P1-6: copy failure opens manualCopyBar with text and never toasts 已复制到剪贴板', async () => {
  for (const envOpts of [
    { clipboard: undefined, execCommand: undefined },
    { clipboard: { writeText: async () => { throw new Error('denied'); } }, execCommand: () => false },
  ]) {
    const h = await createPanelHarness({
      ...envOpts,
      context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '原稿', contextCount: 3 },
      onHelperCall: (op) => {
        if (op === 'runAdvisor') {
          return {
            ok: true,
            data: {
              id: 'pol-copy',
              action: 'polish',
              original: '原稿',
              rewritten: '待手动复制的正文内容',
              changes: ['清晰'],
              execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
            },
          };
        }
        return { ok: true, data: {} };
      },
    });
    try {
      h.getEl('btnPolish').dispatch('click');
      await h.flush(40);
      h.getEl('btnCopyNew').dispatch('click');
      await h.flush(20);
      assert.equal(h.getEl('manualCopyBar').classList.contains('hidden'), false);
      assert.equal(h.getEl('manualCopyText').value, '待手动复制的正文内容');
      assert.ok(h.toasts.every((t) => !/已复制到剪贴板/.test(t)));
      h.getEl('btnCloseManualCopy').dispatch('click');
      assert.equal(h.getEl('manualCopyBar').classList.contains('hidden'), true);
      assert.equal(h.getEl('manualCopyText').value, '');
    } finally {
      h.dispose();
    }
  }
});

await testAsync('P2: modelSearchInput searches across all catalog models and displays modelSearchHint', async () => {
  const h = await createPanelHarness({
    prefs: { modelMode: 'custom' },
    catalog: {
      capturedAt: 1,
      models: [
        { key: 'antigravity::gemini-4-neon', agent: 'antigravity', agentLabel: 'Antigravity', modelId: 'gemini-4-neon', label: 'gemini 4 neon', isByok: false, efforts: ['low', 'medium', 'high'] },
        { key: 'codex::special-alpha', agent: 'codex', agentLabel: 'Codex', modelId: 'special-alpha', label: 'Special Alpha', isByok: false, efforts: ['medium'] },
      ],
    },
  });
  try {
    h.getEl('modelSummaryBtn').dispatch('click');
    h.getEl('modelSearchInput').value = 'special-alpha';
    h.getEl('modelSearchInput').dispatch('input');
    assert.match(h.getEl('modelList').innerHTML, /Special Alpha/);
    assert.equal(h.getEl('modelSearchHint').classList.contains('hidden'), false);
    assert.match(h.getEl('modelSearchHint').textContent, /跨全部模型/);
  } finally {
    h.dispose();
  }
});

await testAsync('executeUndoWrite passes expectedCurrent, handleUndo rejects mismatched live.targetId, and pollState ignores stale undo.draft', async () => {
  let liveText = '初始草稿';
  let readTargetId = 'dm-1';
  const h = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: liveText, contextCount: 3 },
    onHelperCall: (op, args) => {
      if (op === 'readDraft') {
        return { ok: true, data: { found: true, text: liveText, targetId: readTargetId, bindingTitle: readTargetId === 'dm-1' ? 'Mira Bot' : '其他会话' } };
      }
      if (op === 'runAdvisor') {
        return {
          ok: true,
          data: {
            id: 'pol-undo-arm',
            action: 'polish',
            original: '初始草稿',
            rewritten: '新版改写稿',
            changes: ['清晰'],
            execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
          },
        };
      }
      if (op === 'replaceDraft') {
        const previous = liveText;
        liveText = args.text;
        return { ok: true, data: { ok: true, where: '私聊输入框 · Mira Bot', previous, current: liveText } };
      }
      return { ok: true, data: {} };
    },
  });
  try {
    h.getEl('btnPolish').dispatch('click');
    await h.flush(40);
    h.getEl('btnApplyReplace').dispatch('click');
    await h.flush(40);

    const staleUndo = { ...h.store.get('undo.draft') };
    h.getEl('btnApplyUndo').dispatch('click');
    await h.flush(40);
    const undoCall = h.calls.filter((c) => c.op === 'replaceDraft')[1];
    assert.equal(undoCall.args.isUndo, true);
    assert.equal(undoCall.args.expectedCurrent, '新版改写稿');
    assert.equal(h.store.get('undo.draft'), undefined);

    h.store.set('undo.draft', staleUndo);
    await h.poll();
    assert.equal(h.getEl('btnApplyUndo').disabled, true);

    liveText = '初始草稿';
    h.getEl('btnApplyReplace').dispatch('click');
    await h.flush(40);
    assert.equal(h.calls.filter((c) => c.op === 'replaceDraft').length, 3);

    readTargetId = 'dm-other';
    h.getEl('btnApplyUndo').dispatch('click');
    await h.flush(40);
    assert.equal(h.calls.filter((c) => c.op === 'replaceDraft').length, 3);
    assert.match(h.getEl('errorBar').textContent, /不一致/);
  } finally {
    h.dispose();
  }
});

await testAsync('stopping request #1 and retrying #2 ignores late #1 by clientReqId and preserves #2 busy state', async () => {
  const resolvers = [];
  const reqIds = [];
  const h = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '测试草稿', contextCount: 3 },
    onHelperCall: (op, args) => {
      if (op === 'runAdvisor') {
        reqIds.push(args.clientReqId);
        return new Promise((r) => { resolvers.push(r); });
      }
      return { ok: true, data: {} };
    },
  });
  try {
    h.getEl('btnPolish').dispatch('click');
    await h.flush(20);
    assert.equal(reqIds.length, 1);
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), false);

    h.getEl('btnCancelWait').dispatch('click');
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), true);

    h.getEl('btnPolish').dispatch('click');
    await h.flush(20);
    assert.equal(reqIds.length, 2);
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), false);

    // Late arrival via pollState carrying request #1's clientReqId
    h.store.set('latest.result', {
      id: 'res-late-1-poll',
      action: 'polish',
      original: '测试草稿',
      rewritten: '过期结果#1',
      changes: [],
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot', clientReqId: reqIds[0] },
    });
    await h.poll();
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), false);
    assert.doesNotMatch(h.getEl('resultArea').innerHTML, /过期结果#1/);

    // Late arrival of request #1 RPC promise
    resolvers[0]({
      ok: true,
      data: {
        id: 'res-late-1-rpc',
        action: 'polish',
        original: '测试草稿',
        rewritten: '过期RPC#1',
        changes: [],
        execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot', clientReqId: reqIds[0] },
      },
    });
    await h.flush(30);
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), false);
    assert.doesNotMatch(h.getEl('resultArea').innerHTML, /过期RPC#1/);

    resolvers[1]({
      ok: true,
      data: {
        id: 'res-ok-2',
        action: 'polish',
        original: '测试草稿',
        rewritten: '正式结果#2',
        changes: [],
        execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot', clientReqId: reqIds[1] },
      },
    });
    await h.flush(30);
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), true);
    assert.match(h.getEl('resultArea').innerHTML, /正式结果#2/);
  } finally {
    h.dispose();
  }
});

await testAsync('official reportResult payload (channel=session, no bindingKind) renders immediately in current view', async () => {
  const h = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '原稿', contextCount: 3 },
  });
  try {
    const storeMap = new Map();
    await reportResult({
      action: 'stuck',
      diagnosis: '官方通道诊断结果',
      suggestions: [{ label: '问法1', text: '请先明确目标', why: '聚焦' }],
    }, {
      space: {
        storage: { set: async (k, v) => storeMap.set(k, v) },
        status: { set: async () => {} },
      },
    });
    const officialPayload = storeMap.get('latest.result');
    assert.equal(officialPayload.execution.channel, 'session');
    assert.equal(officialPayload.execution.bindingKind, undefined);

    h.store.set('latest.result', officialPayload);
    await h.poll();
    assert.match(h.getEl('resultArea').innerHTML, /官方通道诊断结果/);

    // Bound result for another session stays strictly isolated.
    h.store.set('latest.result', {
      id: 'res-other-bound',
      action: 'stuck',
      diagnosis: '其他会话诊断不应串入',
      suggestions: [],
      execution: { bindingKind: 'group', bindingTargetId: 'g-other', bindingTitle: '他组' },
    });
    await h.poll();
    assert.doesNotMatch(h.getEl('resultArea').innerHTML, /其他会话诊断不应串入/);
    assert.match(h.getEl('resultArea').innerHTML, /官方通道诊断结果/);
    assert.equal(h.getEl('crossSessionBar').classList.contains('hidden'), false);
  } finally {
    h.dispose();
  }
});

await testAsync('rapid double-click on #btnApplyReplace fires only 1 replaceDraft RPC', async () => {
  let resolveReplace;
  const h = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '原稿', contextCount: 3 },
    onHelperCall: (op, args) => {
      if (op === 'runAdvisor') {
        return {
          ok: true,
          data: {
            id: 'pol-lock',
            action: 'polish',
            original: '原稿',
            rewritten: '改写后',
            changes: [],
            execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
          },
        };
      }
      if (op === 'replaceDraft') {
        return new Promise((r) => {
          resolveReplace = () => r({ ok: true, data: { ok: true, where: '私聊输入框', previous: '原稿', current: args.text } });
        });
      }
      return { ok: true, data: {} };
    },
  });
  try {
    h.getEl('btnPolish').dispatch('click');
    await h.flush(40);
    const btnRep = h.getEl('btnApplyReplace');
    btnRep.dispatch('click');
    btnRep.dispatch('click');
    await h.flush(30);
    assert.equal(h.calls.filter((c) => c.op === 'replaceDraft').length, 1);
    assert.equal(typeof resolveReplace, 'function');
    resolveReplace();
    await h.flush(40);
    assert.equal(h.calls.filter((c) => c.op === 'replaceDraft').length, 1);
  } finally {
    h.dispose();
  }
});

await testAsync('composer.readDraft rejects target_mismatch and does not cross into channels window when bound to main', async () => {
  const seenTargets = [];
  let liveCtx = { kind: 'group', targetId: 'g-a', title: '甲项目', window: 'main' };
  const fakeHost = {
    async interact(args, target) {
      seenTargets.push(target === undefined ? 'main' : target);
      if (target === 'channels') {
        return { ok: true, window: 'channels', text: '频道草稿不应被串读' };
      }
      return { ok: false, error: 'not found in main' };
    },
  };
  const comp = createComposer(fakeHost, () => {}, { detectActiveContext: async () => liveCtx });

  await assert.rejects(
    () => comp.readDraft({ probe: true, expectedTargetId: 'g-other', expectedKind: 'group', expectedTitle: '他组' }),
    (err) => err.code === 'target_mismatch' && err.details.actualTargetId === 'g-a',
  );
  assert.deepEqual(seenTargets, []);

  const probed = await comp.readDraft({ probe: true, preferKind: 'group' });
  assert.equal(probed.found, false);
  assert.ok(seenTargets.length > 0);
  assert.ok(seenTargets.every((t) => t === 'main'));
});

await testAsync('carryOverOfflineDraft carries over on initial online load and preserves offline text via conflict bar when dm:dm-1 is dirty', async () => {
  const hReload = await createPanelHarness({
    drafts: { none: { text: '重载前离线草稿', dirty: true, lastLive: '' } },
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '', contextCount: 3 },
  });
  try {
    assert.equal(hReload.getEl('draftBox').value, '重载前离线草稿');
    assert.equal(hReload.getEl('draftDirtyTag').classList.contains('hidden'), false);
    assert.equal(hReload.getEl('draftConflictBar').classList.contains('hidden'), true);
    assert.equal(hReload.store.get('ui.drafts')['dm:dm-1'].text, '重载前离线草稿');
    assert.equal(hReload.store.get('ui.drafts').none, undefined);
  } finally {
    hReload.dispose();
  }

  const hConflict = await createPanelHarness({
    drafts: {
      none: { text: '离线期间另一份手改', dirty: true, lastLive: '' },
      'dm:dm-1': { text: '线上已手改草稿', dirty: true, lastLive: '主框旧草稿' },
    },
    context: { kind: 'dm', targetId: 'dm-1', title: 'Mira Bot', draftText: '主框新变化', contextCount: 3 },
  });
  try {
    assert.equal(hConflict.getEl('draftBox').value, '线上已手改草稿');
    assert.equal(hConflict.getEl('draftConflictBar').classList.contains('hidden'), false);
    assert.match(hConflict.getEl('draftConflictText').textContent, /离线期间另有一份手改草稿/);
    assert.equal(hConflict.getEl('draftConflictPreview').textContent, '离线期间另一份手改');
    assert.equal(hConflict.getEl('btnToggleMainPreview').textContent, '查看离线草稿');
    assert.equal(hConflict.getEl('btnUseMainDraft').textContent, '采用离线草稿');
    assert.equal(hConflict.store.get('ui.drafts').none, undefined);

    hConflict.getEl('btnToggleMainPreview').dispatch('click');
    assert.equal(hConflict.getEl('btnToggleMainPreview').textContent, '收起离线草稿');
    assert.equal(hConflict.getEl('draftConflictPreview').classList.contains('hidden'), false);

    hConflict.getEl('btnUseMainDraft').dispatch('click');
    assert.equal(hConflict.getEl('draftBox').value, '离线期间另一份手改');
    assert.equal(hConflict.getEl('draftDirtyTag').classList.contains('hidden'), false);
    assert.equal(hConflict.getEl('draftConflictBar').classList.contains('hidden'), true);
  } finally {
    hConflict.dispose();
  }
});

await testAsync('quotaControl updates the active tab quota after switching between 固定模型 and 临时选择', async () => {
  const h = await createPanelHarness({
    prefs: {
      modelMode: 'default',
      pinnedDefault: { key: 'codex::gpt-5.4', quota: 'local', effort: 'medium' },
      selectedModel: 'codex::gpt-5.4',
      selectedQuota: 'local',
    },
    catalog: {
      capturedAt: 1,
      models: [
        { key: 'codex::gpt-5.4', agent: 'codex', agentLabel: 'Codex', modelId: 'gpt-5.4', label: 'GPT-5.4', isByok: false, efforts: ['medium'] },
      ],
      quotaSources: [
        { id: 'local', label: '自有账号', shortLabel: '自有账号', available: true },
        { id: 'relay', label: '中转额度', shortLabel: '中转', available: true },
      ],
    },
  });
  try {
    h.getEl('modelSummaryBtn').dispatch('click');
    const modeTabs = h.getEl('modelModeTabs').querySelectorAll('[data-mode]');
    const tabDefault = modeTabs.find((b) => b.dataset.mode === 'default');
    const tabCustom = modeTabs.find((b) => b.dataset.mode === 'custom');
    assert.ok(tabDefault && tabCustom);

    tabCustom.dispatch('click');
    let quotaBtns = h.getEl('quotaControl').querySelectorAll('[data-quota-id]');
    quotaBtns.find((b) => b.dataset.quotaId === 'relay').dispatch('click');
    await h.flush(20);
    assert.equal(h.store.get('ui.prefs').selectedQuota, 'relay');
    assert.equal(h.store.get('ui.prefs').pinnedDefault.quota, 'local');

    tabDefault.dispatch('click');
    quotaBtns = h.getEl('quotaControl').querySelectorAll('[data-quota-id]');
    assert.equal(quotaBtns.find((b) => b.dataset.quotaId === 'local').classList.contains('active'), true);
    quotaBtns.find((b) => b.dataset.quotaId === 'relay').dispatch('click');
    await h.flush(20);
    assert.equal(h.store.get('ui.prefs').pinnedDefault.quota, 'relay');

    tabCustom.dispatch('click');
    quotaBtns = h.getEl('quotaControl').querySelectorAll('[data-quota-id]');
    quotaBtns.find((b) => b.dataset.quotaId === 'local').dispatch('click');
    await h.flush(20);
    assert.equal(h.store.get('ui.prefs').selectedQuota, 'local');
    assert.equal(h.store.get('ui.prefs').pinnedDefault.quota, 'relay');
  } finally {
    h.dispose();
  }
});

console.log(`ALL ${passed} UNIT TESTS PASSED`);
