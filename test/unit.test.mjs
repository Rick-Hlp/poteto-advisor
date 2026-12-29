#!/usr/bin/env node
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import {
  sanitizeAdvisorResult,
  buildDirectPrompt,
  cleanMarkdownToPlainText,
  SESSION_PROMPTS,
  RULE_SLIM_CRITERIA,
} from '../src/prompts.mjs';
import { reportResult, sync } from '../pro.mira/functions.js';
import { formatChatEvents, resolveRoomMeta, resolveInheritedModel, createContextReader, cleanSessionTitle } from '../helper/context-reader.mjs';
import {
  orderedComposersFor,
  stripPlaceholder,
  createComposer,
  chatComposerExactSel,
  chatComposerThreadSel,
  sessionComposerByTurnSel,
  sessionComposerByMountSel,
  sessionComposerAnyVisibleSel,
  CHAT_TEXTBOX_SEL,
  CHAT_FIELD_SEL,
  SESSION_INPUT_SEL,
} from '../helper/composer.mjs';
import { isExcludedAuditPath, collectAuditContext } from '../helper/audit-context.mjs';
import {
  DEFAULT_STRATEGY_ID,
  getDefaultStrategyDir,
  getStandardStrategyDir,
  ensureSeedStrategies,
  isExcludedStrategyFile,
  listStrategies,
  loadStrategy,
  strategyListSignature,
  buildOpenDirCommand,
} from '../helper/strategy-loader.mjs';
import { loadUserConfig, resolvePromptCwd, resolveStrategyDir } from '../helper/config.mjs';
import { resolveValidEffort, pickDefaultDirectModel, createModelRunner } from '../helper/model-runner.mjs';
import { Host } from '../helper/host.mjs';
import {
  HOST_STATUS_LINE,
  isMainModule,
  writePidRecord,
  readPidRecord,
  stopPreviousInstance,
  removePidRecordIfOwned,
} from '../helper/advisor-helper.mjs';
import {
  findMiraRuntime,
  findLinuxRuntime,
  buildLinuxLaunchers,
  linuxStartupFiles,
  buildWindowsVbs,
  windowsStartupScriptPath,
} from '../helper/install.mjs';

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

// Simulates the Mira window DOM relevant to composer resolution:
// generic live selectors, exact-room/thread chat composers, mount/turn-pinned session composers,
// and hidden-pane exclusion. Model state is explicit so tests can reproduce split-pane ambiguity.
function makeFakeComposerDom({
  chatRooms = [],            // [{ room, text, threads = 0 }]
  sessionTiles = [],         // [{ mountKey, text, turnSessions = [], hidden = false }]
  channelsChatRooms = [],
} = {}) {
  const state = {
    chatRooms: chatRooms.map((r) => ({ text: '', threads: 0, ...r })),
    sessionTiles: sessionTiles.map((t) => ({ text: '输入消息…', turnSessions: [], hidden: false, ...t })),
    channelsChatRooms: channelsChatRooms.map((r) => ({ text: '', threads: 0, ...r })),
    writes: [],
  };
  const inMain = (target) => target !== 'channels';

  function matchCount(sel, target) {
    const rooms = inMain(target) ? state.chatRooms : state.channelsChatRooms;
    const tiles = inMain(target) ? state.sessionTiles : [];
    if (sel === CHAT_TEXTBOX_SEL || sel === CHAT_FIELD_SEL) {
      return rooms.length;
    }
    if (sel === SESSION_INPUT_SEL) {
      return tiles.filter((t) => !t.hidden).length;
    }
    const exactM = /^\[data-chat-composer="((?:[^"\\]|\\.)*)"\]/.exec(sel);
    if (exactM) {
      const room = exactM[1].replace(/\\(.)/g, '$1');
      return rooms.filter((r) => r.room === room).length;
    }
    const threadM = /^\[data-chat-composer\^="((?:[^"\\]|\\.)*)#"\]/.exec(sel);
    if (threadM) {
      const room = threadM[1].replace(/\\(.)/g, '$1');
      return rooms.filter((r) => r.room === room).reduce((n, r) => n + r.threads, 0);
    }
    if (sel.includes('[data-turn-session=')) {
      const m = /\[data-turn-session="((?:[^"\\]|\\.)*)"\]/.exec(sel);
      const key = m ? m[1].replace(/\\(.)/g, '$1') : '';
      return tiles.filter((t) => !t.hidden && t.turnSessions.includes(key)).length;
    }
    const mountM = /^\[data-tile-key="((?:[^"\\]|\\.)*)"\]/.exec(sel);
    if (mountM) {
      const mk = mountM[1].replace(/\\(.)/g, '$1');
      return tiles.filter((t) => !t.hidden && t.mountKey === mk).length;
    }
    if (sel.startsWith('[data-tile-key] [data-composer="input"]')) {
      return tiles.filter((t) => !t.hidden).length;
    }
    return 0;
  }

  function entryAt(sel, target) {
    const rooms = inMain(target) ? state.chatRooms : state.channelsChatRooms;
    const tiles = inMain(target) ? state.sessionTiles : [];
    if (sel === CHAT_TEXTBOX_SEL || sel === CHAT_FIELD_SEL) return rooms[0] || null;
    if (sel === SESSION_INPUT_SEL) return tiles.filter((t) => !t.hidden)[0] || null;
    const exactM = /^\[data-chat-composer="((?:[^"\\]|\\.)*)"\]/.exec(sel);
    if (exactM) {
      const room = exactM[1].replace(/\\(.)/g, '$1');
      return rooms.filter((r) => r.room === room)[0] || null;
    }
    if (sel.includes('[data-turn-session=')) {
      const m = /\[data-turn-session="((?:[^"\\]|\\.)*)"\]/.exec(sel);
      const key = m ? m[1].replace(/\\(.)/g, '$1') : '';
      return tiles.filter((t) => !t.hidden && t.turnSessions.includes(key))[0] || null;
    }
    const mountM = /^\[data-tile-key="((?:[^"\\]|\\.)*)"\]/.exec(sel);
    if (mountM) {
      const mk = mountM[1].replace(/\\(.)/g, '$1');
      return tiles.filter((t) => !t.hidden && t.mountKey === mk)[0] || null;
    }
    if (sel.startsWith('[data-tile-key] [data-composer="input"]')) {
      return tiles.filter((t) => !t.hidden)[0] || null;
    }
    return null;
  }

  const host = {
    async interact(args, target) {
      const window = inMain(target) ? 'main' : 'channels';
      if (args.action === 'read') {
        const matched = matchCount(args.selector, target);
        if (!matched) return { ok: false, matched: 0, error: 'no element matched' };
        const entry = entryAt(args.selector, target);
        return { ok: true, matched, window, text: entry ? String(entry.text || '') : '' };
      }
      if (args.action === 'setValue') {
        const matched = matchCount(args.selector, target);
        if (!matched) return { ok: false, matched: 0, error: 'no element matched' };
        const entry = entryAt(args.selector, target);
        if (entry) {
          entry.text = args.value;
          state.writes.push({ selector: args.selector, value: args.value, window });
        }
        return { ok: true, matched, window, text: args.value };
      }
      if (args.action === 'click' || args.action === 'paste' || args.action === 'press') {
        const matched = matchCount(args.selector, target);
        return { ok: matched > 0, matched, window };
      }
      return { ok: false, error: 'unknown action' };
    },
  };
  return { host, state };
}

test('sanitizeAdvisorResult protects user-declared protected rule files without substring or cross-path false positives', () => {
  const res = sanitizeAdvisorResult(
    {
      action: 'audit',
      summary: '体检完成',
      rows: [
        { file: 'core-baseline.md', original: '1. 删数据先同意', category: '建议删', suggestion: '删掉', reason: '测试误删' },
        { file: '/tmp/rules/ai.md', original: '核心规则', category: '建议删', suggestion: '删掉', reason: '测试精确匹配' },
        { file: 'main.md', original: '普通文档', category: '建议删', suggestion: '删掉', reason: '不应被 ai.md 误匹配' },
        { file: '.cursorrules', original: '旧规则', category: '建议删', suggestion: '删掉', reason: '不应被 rules.md 误匹配' },
        { file: '/repo/AGENTS.md', original: '项目规则', category: '建议删', suggestion: '删掉', reason: '不应被 ~/.gemini/AGENTS.md 误匹配' },
        { file: '旧规则.md', original: '检查语法', category: '改自动检查', suggestion: '写成 node --check', reason: '可自动化' },
      ],
    },
    { action: 'audit', protectedFiles: ['/tmp/rules/core-baseline.md', '/tmp/rules/ai.md', '/tmp/rules/rules.md', '/home/u/.gemini/AGENTS.md'] },
  );
  assert.equal(res.rows[0].category, '保留');
  assert.equal(res.rows[1].category, '保留');
  assert.equal(res.rows[2].category, '建议删');
  assert.equal(res.rows[3].category, '建议删');
  assert.equal(res.rows[4].category, '建议删');
  assert.equal(res.rows[5].category, '改自动检查');
  assert.ok(res.guardTriggered);
  assert.equal(res.readOnly, true);
});

test('buildDirectPrompt injects DM/group context into polish when includeContext=true', () => {
  const p = buildDirectPrompt({
    action: 'polish',
    draft: '刚才那个继续做，把报错修掉',
    contextKind: 'dm',
    contextTitle: 'Mira Bot',
    contextCount: 2,
    contextText: '[#3698 Alice 16:45] 土豆参谋要绑定Bot和群聊\n[#3701 Mira Bot 16:49] 已安排升级',
    includeContext: true,
  });
  assert.match(p, /Bot 私聊（Mira Bot）最近 2 条对话上下文/);
  assert.match(p, /土豆参谋要绑定Bot和群聊/);
  assert.match(p, /具象化/);
});

test('buildDirectPrompt omits context when includeContext=false', () => {
  const p = buildDirectPrompt({
    action: 'polish',
    draft: '刚才那个继续做',
    contextKind: 'dm',
    contextTitle: 'Mira Bot',
    contextCount: 5,
    contextText: '[#1 Alice] 不应出现的上文',
    includeContext: false,
  });
  assert.doesNotMatch(p, /不应出现的上文/);
  assert.match(p, /已关闭「关联最近对话」/);
});

test('resolveRoomMeta distinguishes dm, group, and general with peer names', () => {
  const meta = {
    me: { uid: 'usr_1' },
    rooms: [
      { id: 'dm-ai-matrix+fixture-user', kind: 'dm', members: ['usr_1', 'ai-matrix'], lastSeq: 3701 },
      { id: 'g-group', kind: 'group', title: '气垫船', lastSeq: 99 },
      { id: 'general', kind: 'general', lastSeq: 12 },
    ],
    assistants: [{ id: 'matrix', uid: 'ai-matrix', name: 'Mira Bot' }],
    people: [{ uid: 'usr_1', name: 'Alice' }],
  };
  const dm = resolveRoomMeta('dm-ai-matrix+fixture-user', meta);
  assert.equal(dm.kind, 'dm');
  assert.equal(dm.title, 'Mira Bot');
  const grp = resolveRoomMeta('g-group', meta);
  assert.equal(grp.kind, 'group');
  assert.equal(grp.title, '气垫船');
  const gen = resolveRoomMeta('general', meta);
  assert.equal(gen.kind, 'general');
  assert.equal(gen.title, '大厅');
});

test('formatChatEvents filters retracted events, uses card.said, defaults to 10, and caps at 50', () => {
  const formatted = formatChatEvents([
    { kind: 'message', seq: 1, ts: '2026-12-18T16:45:00+08:00', name: 'Alice', text: '旧消息' },
    { kind: 'message', seq: 2, ts: '2026-12-18T16:46:00+08:00', name: 'Alice', text: '被撤回', retracted: true },
    { kind: 'message', seq: 3, ts: '2026-12-18T16:49:00+08:00', name: 'Mira Bot', text: '派单标题', card: { title: '派单标题', said: '真实回复正文' } },
  ]);
  assert.equal(formatted.messageCount, 2);
  assert.match(formatted.contextText, /#1 Alice 16:45/);
  assert.doesNotMatch(formatted.contextText, /被撤回/);
  assert.match(formatted.contextText, /真实回复正文/);

  const many = Array.from({ length: 60 }, (_, i) => ({
    kind: 'message',
    seq: i + 1,
    ts: '2026-12-18T16:50:00+08:00',
    name: 'Alice',
    text: `消息${i + 1}`,
  }));
  const cappedDefault = formatChatEvents(many);
  assert.equal(cappedDefault.messageCount, 10);
  assert.doesNotMatch(cappedDefault.contextText, /消息50\b/);
  assert.match(cappedDefault.contextText, /消息51\b/);
  assert.match(cappedDefault.contextText, /消息60\b/);

  const explicit25 = formatChatEvents(many, { limit: 25 });
  assert.equal(explicit25.messageCount, 25);
  assert.match(explicit25.contextText, /消息36\b/);
  assert.match(explicit25.contextText, /消息60\b/);

  const cappedMax = formatChatEvents(many, { limit: 80 });
  assert.equal(cappedMax.messageCount, 50);
  assert.doesNotMatch(cappedMax.contextText, /消息10\b/);
  assert.match(cappedMax.contextText, /消息11\b/);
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

// Async test: composer uses live contextReader + exact-room setValue for DM multiline replace
{
  let domValue = '发消息到 Mira Bot';
  const calls = [];
  const exactSel = chatComposerExactSel('dm-ai-matrix+usr');
  const fakeHost = {
    async interact(args) {
      calls.push(args.action);
      if (args.action === 'read' && args.selector === exactSel) {
        return { ok: true, matched: 1, window: 'main', text: domValue.replace(/\n/g, ' ') };
      }
      if (args.action === 'setValue' && args.selector === exactSel) {
        domValue = args.value;
        return { ok: true, matched: 1, window: 'main', text: domValue };
      }
      return { ok: false, matched: 0, error: 'not found' };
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
  console.log('PASS: composer prioritizes live contextReader, uses exact-room setValue for DM multiline, and focuses composer via click');
}

// Async test: session fetchActiveContextHistory defaults to 10, supports up to 50, and detectActiveContext caches actual contextCount non-blockingly
{
  let historyCalls = 0;
  const fakeHost = {
    async interact(args) {
      if (args.command === 'nav.history.state') {
        return { ok: true, data: { current: { tab: 'tasks', sessionKey: 'codex:s1', layer: 'session' } } };
      }
      if (args.action === 'read' && args.selector === SESSION_INPUT_SEL) {
        return { ok: true, matched: 1, window: 'main', text: '草稿' };
      }
      return { ok: false, matched: 0 };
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
  assert.equal(ctx1.contextCount, null, 'first detectActiveContext must return immediately without blocking on history RPC');
  assert.equal(historyCalls, 1);

  await new Promise((r) => setTimeout(r, 20));
  const ctx2 = await reader.detectActiveContext(null, null);
  assert.equal(ctx2.contextCount, 14);
  assert.equal(historyCalls, 1, 'detectActiveContext should reuse 10s contextCount cache');

  const hist = await reader.fetchActiveContextHistory(ctx1);
  assert.equal(hist.messageCount, 10);
  assert.doesNotMatch(hist.contextText, /用户：问2\b/);
  assert.match(hist.contextText, /用户：问3\b/);
  assert.match(hist.contextText, /助手：答7\b/);

  const hist20 = await reader.fetchActiveContextHistory(ctx1, { limit: 20 });
  assert.equal(hist20.messageCount, 14);
  assert.match(hist20.contextText, /用户：问1\b/);
  passed++;
  console.log('PASS: session history defaults to 10, supports up to 50, and detectActiveContext caches actual contextCount non-blockingly');
}

// Async test: slow chatHistory never blocks detectActiveContext and background refresh populates cache
{
  let slowCalls = 0;
  const slowHost = {
    async interact(args) {
      if (args.command === 'nav.history.state') {
        return { ok: true, data: { current: { tab: 'chats', room: 'dm-slow' } } };
      }
      if (args.action === 'read') return { ok: true, matched: 1, window: 'main', text: '' };
      return { ok: false, matched: 0 };
    },
    async request(frame) {
      if (frame.type === 'chatOpen') {
        return {
          ok: true,
          rooms: [{ id: 'dm-slow', kind: 'dm', title: 'Slow Bot', lastSeq: 5 }],
          assistants: [{ id: 'slow', uid: 'ai-slow', name: 'Slow Bot', agent: 'codex', model: 'gpt-5.4' }],
          people: [],
        };
      }
      if (frame.type === 'chatHistory') {
        slowCalls++;
        await new Promise((r) => setTimeout(r, 80));
        return {
          type: 'chatPage',
          reqId: frame.reqId,
          events: [
            { kind: 'message', seq: 1, ts: '2026-12-21T10:00:00Z', name: 'Alice', text: '消息1' },
            { kind: 'message', seq: 2, ts: '2026-12-21T10:01:00Z', name: 'Slow Bot', text: '回复1' },
          ],
        };
      }
      return {};
    },
  };
  const slowReader = createContextReader(slowHost, () => {});
  const t0 = Date.now();
  const c1 = await slowReader.detectActiveContext(null, null);
  const elapsed = Date.now() - t0;
  assert.equal(c1.contextCount, null);
  assert.ok(elapsed < 60, `detectActiveContext must not wait for 80ms chatHistory (took ${elapsed}ms)`);
  assert.equal(slowCalls, 1);

  await new Promise((r) => setTimeout(r, 110));
  const c2 = await slowReader.detectActiveContext(null, null);
  assert.equal(c2.contextCount, 2);
  assert.equal(slowCalls, 1);
  passed++;
  console.log('PASS: detectActiveContext returns immediately under slow chatHistory and caches count in background');
}

// Async test for sandboxed tool reportResult
{
  const store = new Map([['helper.protectedFiles', ['/tmp/rules/core-baseline.md']]]);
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
      { file: '/tmp/rules/core-baseline.md', original: '不推送主分支', category: '建议删', suggestion: '移除', reason: '误判' },
    ],
    markdownTable: '| core-baseline.md | 不推送主分支 | 建议删 |',
  }, ctx);
  assert.equal(r.ok, true);
  const stored = store.get('latest.result');
  assert.equal(stored.rows[0].category, '保留');
  assert.match(stored.markdownTable, /\| 保留 \|/);
  assert.doesNotMatch(stored.markdownTable, /建议删 \|/);
  assert.equal(statusSet.id, 'advisor');
  assert.equal((await reportResult({ action: 'audit', markdownTable: '| x |' }, ctx)).ok, false);
  assert.equal((await reportResult({ action: 'audit', rows: [] }, ctx)).ok, true);
  assert.equal(store.get('latest.result').markdownTable, '');
  assert.equal(statusSet.short, '无建议');
  passed++;
  console.log('PASS: reportResult stores sanitized result & protects configured protectedFiles');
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

test('plugin.json declares v0.7.7 session-scoped app with zero-config basic mode prompts and marketplace metadata', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'plugin.json'), 'utf8'));
  const mira = manifest.extensions['pro.mira'];
  const app = mira.contributes.apps[0];
  assert.equal(manifest.version, '0.7.7');
  assert.ok(mira.descriptionZh.length <= 240, 'descriptionZh stays within Mira 240-char cap');
  assert.equal(mira.cover, 'pro.mira/assets/cover.png');
  assert.equal(mira.screenshots.length, 5);
  assert.equal(mira.screenshots[0].src, mira.cover);
  assert.equal(app.scope, 'session');
  assert.deepEqual(app.surfaces, ['desktop', 'web', 'phone']);
  assert.deepEqual(app.prompts.map((p) => p.id), ['stuck', 'polish', 'audit']);
  assert.deepEqual(mira.permissions, ['session:read', 'session:prompt']);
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
  hb = { seq: 1, at: Date.now(), v: '0.7.7' },
  now = () => Date.now(),
  strategies = null,
  context = { kind: 'dm', title: 'Mira Bot', targetId: 'dm-1', draftText: '', contextCount: 3 },
  targets = null,
  catalog = { capturedAt: 1, models: [] },
  onHelperCall = null,
  sessionSdk = null,
  fillComposer = null,
  clipboard = undefined,
  execCommand = undefined,
  hostPlatform = undefined,
  platform = 'MacIntel',
  userAgent = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)',
} = {}) {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const panelCode = fs.readFileSync(path.join(root, 'pro.mira/ui/panel.js'), 'utf8');
  const elements = new Map();
  let dynamicResultEls = new Map();
  const parsedChildren = new Map();
  const calls = [];
  const toasts = [];
  const statuses = [];
  const docListeners = new Map();
  const intervals = [];
  const timeouts = [];
  let pollFn = null;

  const INITIAL_HIDDEN = new Set([
    'quickGuideCard',
    'guideBodyEn',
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
    'versionBar',
    'manualCopyBar',
    'strategyMenu',
    'strategyFallbackNote',
    'btnWebTargetTrigger',
    'webTargetMenu',
    'webQuickBar',
    'ctxLimitMenu',
    'ctxLimitWarn',
    'ctxLimitErr',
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
  const ctxPresetButtons = ['1', '2', '5', '10', '20', '50'].map((val) => (
    makeStubNode('', val === '10' ? ['ctx-preset-btn', 'active'] : ['ctx-preset-btn'], { dataset: { ctxPreset: val } })
  ));

  const getEl = (id) => {
    if (dynamicResultEls.has(id)) return dynamicResultEls.get(id);
    if (DYNAMIC_RESULT_IDS.has(id)) return null;
    if (!elements.has(id)) {
      const isHtmlContainer = id === 'resultArea' || id === 'modelList' || id === 'agentPills' || id === 'quotaControl' || id === 'webTargetOptions' || id === 'webQuickBar' || id === 'ctxMessages' || id === 'strategyOptions';
      const nodeOpts = id === 'modelModeTabs'
        ? { querySelectorAll: (sel) => (sel === '[data-mode]' ? modeTabButtons : []) }
        : id === 'ctxLimitPresets'
          ? { querySelectorAll: (sel) => (sel === '[data-ctx-preset]' ? ctxPresetButtons : []) }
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
  if (strategies) store.set('helper.strategies', strategies);
  if (drafts !== null) store.set('ui.drafts', drafts);
  if (hb !== null) store.set('helper.hb', hb);
  if (context !== null) store.set('helper.context', context);
  if (targets !== null) store.set('helper.targets', targets);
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
    platform: hostPlatform,
    ui: {
      toast: (msg) => {
        toasts.push(String(msg || ''));
        return undefined;
      },
      status: (short, line) => {
        statuses.push({ short: String(short || ''), line: String(line || '') });
        return undefined;
      },
      ...(fillComposer ? { fillComposer } : {}),
    },
    session: sessionSdk || { bound: () => false },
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
    addEventListener: (type, fn) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type).push(fn);
    },
    ...(execCommand !== undefined ? { execCommand } : {}),
  };

  const lsMap = new Map();
  const sandbox = {
    document,
    space,
    window: { space },
    localStorage: {
      getItem: (k) => (lsMap.has(k) ? lsMap.get(k) : null),
      setItem: (k, v) => { lsMap.set(k, String(v)); },
      removeItem: (k) => { lsMap.delete(k); },
    },
    navigator: {
      platform,
      userAgent,
      ...(clipboard !== undefined ? { clipboard } : {}),
    },
    console,
    Date: class extends Date { static now() { return now(); } },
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
      if (ms === 450 || ms === 1000) {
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
    statuses,
    flush,
    dispatchDoc(type, eventObj = {}) {
      const evt = { preventDefault() {}, stopPropagation() {}, ...eventObj };
      for (const fn of [...(docListeners.get(type) || [])]) fn(evt);
    },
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
  assert.equal(isExcludedAuditPath('/tmp/rules/20261213-全助手规则切换与独有条款核对单.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/20261218-migration-checklist.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/AGENTS.md.bak'), true);
  assert.equal(isExcludedAuditPath('/tmp/matrix.md.bak-20261214-120000'), true);
  assert.equal(isExcludedAuditPath('/tmp/bot.archive.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/_archive-20261214/foo.md'), true);
  assert.equal(isExcludedAuditPath('/tmp/rules/core-baseline.md'), false);
  assert.equal(isExcludedAuditPath('/tmp/.mirasim/chat/assistant-memory/matrix.md'), false);
  assert.equal(isExcludedAuditPath('/tmp/.codex/AGENTS.md'), false);
});

{
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-audit-'));
  try {
    const fakeHome = path.join(tmpRoot, 'home');
    const fakeMira = path.join(fakeHome, '.mirasim');
    const rulesDir = path.join(tmpRoot, 'rules');
    const packsDir = path.join(rulesDir, 'project-packs');
    const hoverPackDir = path.join(packsDir, 'HOVER-BLOG');
    const archivePackDir = path.join(packsDir, '_archive-20261214');
    const memDir = path.join(fakeMira, 'chat', 'assistant-memory');
    const memArchiveDir = path.join(memDir, '_archive-20261214');
    const projDir = path.join(tmpRoot, 'hover-blog');
    const projGeminiRules = path.join(projDir, '.gemini', 'rules');
    const codexDir = path.join(fakeHome, '.codex');
    for (const d of [fakeHome, fakeMira, rulesDir, packsDir, hoverPackDir, archivePackDir, memDir, memArchiveDir, projDir, projGeminiRules, codexDir]) {
      fs.mkdirSync(d, { recursive: true });
    }

    const protectedBaselinePath = path.join(rulesDir, 'core-baseline.md');
    const globalAgentsPath = path.join(codexDir, 'AGENTS.md');
    const routingTablePath = path.join(rulesDir, 'routing-table.md');
    const assistantsJsonPath = path.join(fakeMira, 'chat', 'assistants.json');
    const matrixMemoryPath = path.join(memDir, 'matrix.md');

    fs.writeFileSync(protectedBaselinePath, '# 核心底线\n1. 删数据先同意\n');
    fs.writeFileSync(globalAgentsPath, '# 用户全局 AGENTS\n结论先行\n');
    fs.writeFileSync(routingTablePath, '# 模型路由表\nAntigravity + Codex\n');
    fs.writeFileSync(path.join(rulesDir, '20261213-全助手规则切换与独有条款核对单.md'), '历史核对单');

    fs.writeFileSync(path.join(projDir, 'AGENTS.md'), '# hover-blog 项目规则\n先跑测试再交付\n');
    fs.writeFileSync(path.join(projDir, 'CLAUDE.md'), '# hover-blog CLAUDE 规则\n保持精简\n');
    fs.writeFileSync(path.join(projDir, '.cursorrules'), 'use strict mode\n');
    fs.writeFileSync(path.join(projGeminiRules, 'style.md'), '# Gemini Style Rule\nkeep concise\n');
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

    // Live memories plus noise files that must be excluded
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
      useUserConfig: false,
      homeDir: fakeHome,
      mirasimHomeDir: fakeMira,
      projectRulePacksDir: packsDir,
      extraAuditPaths: [routingTablePath],
      protectedFiles: [protectedBaselinePath],
    };

    test('collectAuditContext handles bot-dm with bot job/rules, live memory, protected files, and user global rules', () => {
      const ctx = collectAuditContext({ kind: 'dm', assistantId: 'etf-bot', peerUid: 'ai-etf-bot', title: 'ETF 观察员' }, opts);
      assert.equal(ctx.scope, 'bot-dm');
      assert.equal(ctx.bot.id, 'etf-bot');
      assert.match(ctx.bot.job, /严禁自动下单/);
      assert.deepEqual(ctx.bot.rules, ['仅手工挂单', '口径区分份与手']);
      const targetPaths = ctx.targets.map((t) => t.path);
      assert.deepEqual(targetPaths, [
        path.join(memDir, 'etf-bot.md'),
        protectedBaselinePath,
        globalAgentsPath,
        routingTablePath,
      ]);
      assert.deepEqual(ctx.protectedFiles, [protectedBaselinePath]);
      assert.ok(ctx.filesChecked.includes(assistantsJsonPath));
      assert.ok(ctx.filesChecked.includes(path.join(memDir, 'etf-bot.md')));
      assert.ok(ctx.filesChecked.every((p) => !isExcludedAuditPath(p)));
      const memTarget = ctx.targets.find((t) => t.role === 'bot-memory');
      assert.equal(memTarget.exists, true);
      assert.equal(memTarget.lines, 3);
      assert.ok(memTarget.bytes > 1200);
    });

    test('collectAuditContext handles session with universal workspace rules (AGENTS/CLAUDE/.cursorrules/.gemini), rule packs, and protected files', () => {
      const ctx = collectAuditContext({ kind: 'session', title: 'hover-blog 改版', workdir: projDir }, opts);
      assert.equal(ctx.scope, 'session');
      const targetPaths = ctx.targets.map((t) => t.path);
      assert.ok(targetPaths.includes(path.join(projDir, 'AGENTS.md')));
      assert.ok(targetPaths.includes(path.join(projDir, 'CLAUDE.md')));
      assert.ok(targetPaths.includes(path.join(projDir, '.cursorrules')));
      assert.ok(targetPaths.includes(path.join(projGeminiRules, 'style.md')));
      assert.ok(targetPaths.includes(path.join(hoverPackDir, '发布规范.md')));
      assert.ok(targetPaths.includes(globalAgentsPath));
      assert.ok(targetPaths.includes(protectedBaselinePath));
      assert.ok(!targetPaths.some((p) => p.includes('.bak') || p.includes('_archive')));
      assert.equal(ctx.filesChecked.length, 8);
    });

    test('collectAuditContext handles global scope (Mira Bot DM, group, general)', () => {
      for (const active of [
        { kind: 'dm', assistantId: 'matrix', peerUid: 'ai-matrix', title: 'Mira Bot' },
        { kind: 'group', title: '气垫船' },
        { kind: 'general', title: '大厅' },
      ]) {
        const ctx = collectAuditContext(active, opts);
        assert.equal(ctx.scope, 'global');
        assert.deepEqual(ctx.targets.map((t) => t.path), [
          globalAgentsPath,
          protectedBaselinePath,
          routingTablePath,
          matrixMemoryPath,
        ]);
      }
    });

    test('buildDirectPrompt renders bot-dm, session, and global audit prompts without leaking author paths', () => {
      const dmCtx = collectAuditContext({ kind: 'dm', assistantId: 'etf-bot', peerUid: 'ai-etf-bot', title: 'ETF 观察员' }, opts);
      const dmPrompt = buildDirectPrompt({ action: 'audit', auditContext: dmCtx });
      assert.match(dmPrompt, /scope=bot-dm/);
      assert.match(dmPrompt, /assistants\.json/);
      assert.match(dmPrompt, /严禁自动下单/);
      assert.match(dmPrompt, /core-baseline\.md/);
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
      assert.doesNotMatch(globPrompt, /Top 5|alpha\.md/);
      for (const p of [dmPrompt, sessPrompt, globPrompt, buildDirectPrompt({ action: 'audit' }), SESSION_PROMPTS.audit]) {
        assert.ok(p.includes(RULE_SLIM_CRITERIA), 'every audit prompt carries the same criteria');
        assert.doesNotMatch(p, /6~12|markdownTable|第 8 条/);
      }
      const emptyCtx = { ...globCtx, targets: [{ path: '/tmp/empty/AGENTS.md', label: '空', exists: true, bytes: 0, lines: 0 }] };
      assert.doesNotMatch(buildDirectPrompt({ action: 'audit', auditContext: emptyCtx }), /\/tmp\/empty/);
      assert.doesNotMatch(globPrompt, /huge\.archive\.md/);
      assert.doesNotMatch(globPrompt, /20261213/);
    });

    test('sanitizeAdvisorResult filters noise filesChecked, falls back to defaultFilesChecked, and protects configured protectedFiles', () => {
      const filtered = sanitizeAdvisorResult(
        {
          action: 'audit',
          summary: '体检完成',
          filesChecked: [
            '/tmp/rules/20261213-全助手规则切换与独有条款核对单.md',
            '/tmp/.mirasim/chat/assistant-memory/foo.archive.md',
            '/tmp/.mirasim/chat/assistant-memory/foo.md.bak-20261214',
            '/tmp/.mirasim/chat/assistant-memory/_archive-20261214/old.md',
          ],
          rows: [
            { file: 'core-baseline.md', original: '不推送主分支', category: '建议删', suggestion: '移除', reason: '误删测试' },
          ],
          markdownTable: '| core-baseline.md | 不推送主分支 | 建议删 | 移除 | 误删测试 |',
        },
        {
          action: 'audit',
          defaultFilesChecked: [
            globalAgentsPath,
            protectedBaselinePath,
            '/tmp/ignored.md.bak',
            protectedBaselinePath,
          ],
          protectedFiles: [protectedBaselinePath],
        },
      );
      assert.deepEqual(filtered.filesChecked, [globalAgentsPath, protectedBaselinePath]);
      assert.equal(filtered.rows[0].category, '保留');
      assert.ok(filtered.guardTriggered);
      assert.match(filtered.markdownTable, /\| 保留 \|/);
      assert.doesNotMatch(filtered.markdownTable, /建议删 \|/);

      const none = sanitizeAdvisorResult({ action: 'audit', summary: '没有值得瘦身的内容', rows: [], markdownTable: '| 表头 |' }, { action: 'audit' });
      assert.deepEqual([none.rows, none.markdownTable, none.unparsedText], [[], '', undefined]);
      assert.equal(sanitizeAdvisorResult({ rows: [], unparsedText: '原文' }, { action: 'audit' }).unparsedText, '原文');
    });
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
}

// External .md strategy loader & prompt shell-vs-soul tests
test('isExcludedStrategyFile filters hidden, backup, archive, README, and non-md files', () => {
  assert.equal(isExcludedStrategyFile('土豆姐（默认）.md'), false);
  assert.equal(isExcludedStrategyFile('简洁工程风.md'), false);
  assert.equal(isExcludedStrategyFile('自定义策略.md'), false);
  assert.equal(isExcludedStrategyFile('.DS_Store'), true);
  assert.equal(isExcludedStrategyFile('.secret.md'), true);
  assert.equal(isExcludedStrategyFile('README.md'), true);
  assert.equal(isExcludedStrategyFile('readme.md'), true);
  assert.equal(isExcludedStrategyFile('简洁工程风.md.bak'), true);
  assert.equal(isExcludedStrategyFile('简洁工程风.bak-20261218.md'), true);
  assert.equal(isExcludedStrategyFile('old.archive.md'), true);
  assert.equal(isExcludedStrategyFile('notes.txt'), true);
});

{
  const tmpStratDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-strat-'));
  try {
    fs.writeFileSync(path.join(tmpStratDir, '土豆姐（默认）.md'), '# 土豆姐（默认）\n\n先对齐再干活');
    fs.writeFileSync(path.join(tmpStratDir, '简洁工程风.md'), '# 简洁工程风\n\n结论先行、反迎合、要命中数');
    fs.writeFileSync(path.join(tmpStratDir, 'README.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, '.hidden.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, 'draft.bak.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, 'old.archive.md'), '应被忽略');
    fs.writeFileSync(path.join(tmpStratDir, 'empty.md'), '   \n  ');

    test('listStrategies scans directory, extracts descriptions, filters noise, and orders preferred strategies first', () => {
      const res = listStrategies(tmpStratDir, { preferredOrder: ['简洁工程风'] });
      assert.equal(res.exists, true);
      assert.deepEqual(res.strategies.map((s) => s.id), ['土豆姐（默认）', '简洁工程风', 'empty']);
      assert.equal(res.defaultId, DEFAULT_STRATEGY_ID);
      assert.match(res.strategies[1].description, /结论先行/);
    });

    test('loadStrategy hot-reads edits and newly added .md files without restart', () => {
      const s1 = loadStrategy('简洁工程风', tmpStratDir);
      assert.equal(s1.fallback, false);
      assert.equal(s1.name, '简洁工程风');
      assert.match(s1.body, /结论先行/);

      const sigBefore = strategyListSignature(listStrategies(tmpStratDir));
      fs.writeFileSync(path.join(tmpStratDir, '简洁工程风.md'), '简洁工程风热更新V2：同口径对比');
      fs.writeFileSync(path.join(tmpStratDir, '新策略.md'), '新策略正文：直接给验收清单');

      const s1Updated = loadStrategy('简洁工程风', tmpStratDir);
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

      const traversalRes = loadStrategy('../secret-rules', tmpStratDir);
      assert.equal(traversalRes.fallback, true);
      assert.equal(traversalRes.name, DEFAULT_STRATEGY_ID);

      const noDirRes = loadStrategy('简洁工程风', path.join(tmpStratDir, 'non-existent-dir'));
      assert.equal(noDirRes.fallback, true);
      assert.equal(noDirRes.name, DEFAULT_STRATEGY_ID);
    });

    test('buildDirectPrompt injects external strategy soul while locking JSON & system shell constraints', () => {
      const customStrategy = {
        id: '简洁工程风',
        name: '简洁工程风',
        body: '自由文本策略：不需要写任何JSON说明，只要结论先行、反迎合、打印真实命中数。',
        fallback: false,
      };
      const polishPrompt = buildDirectPrompt({
        action: 'polish',
        draft: '帮我把登录接口修一下',
        includeContext: false,
        strategy: customStrategy,
      });
      assert.match(polishPrompt, /【当前参谋策略：简洁工程风】/);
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
      assert.match(stuckPrompt, /【当前参谋策略：简洁工程风】/);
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

    test('ensureSeedStrategies populates clean isolated directory with repo seed templates and preserves user edits', () => {
      const cleanSeedTarget = path.join(tmpStratDir, 'fresh-user-strategies');
      const seeded = ensureSeedStrategies(cleanSeedTarget);
      assert.equal(seeded.ok, true);
      assert.ok(seeded.seeded.includes('土豆姐（默认）.md'));
      assert.ok(seeded.seeded.includes('简洁工程风.md'));

      const scan = listStrategies(cleanSeedTarget);
      assert.equal(scan.exists, true);
      const ids = scan.strategies.map((s) => s.id);
      assert.ok(ids.includes('土豆姐（默认）'));
      assert.ok(ids.includes('简洁工程风'));

      const defaultStrat = loadStrategy('土豆姐（默认）', cleanSeedTarget);
      assert.equal(defaultStrat.fallback, false);
      assert.match(defaultStrat.body, /\/in-your-own-words/);

      // Second call must be a no-op and preserve user edits.
      fs.writeFileSync(path.join(cleanSeedTarget, '土豆姐（默认）.md'), '# 自定义改版\n保留我的修改');
      const second = ensureSeedStrategies(cleanSeedTarget);
      assert.deepEqual(second.seeded, []);
      assert.match(loadStrategy('土豆姐（默认）', cleanSeedTarget).body, /保留我的修改/);
    });
  } finally {
    fs.rmSync(tmpStratDir, { recursive: true, force: true });
  }
}

test('config.mjs resolves universal defaults, config.json overrides, env overrides, and valid prompt cwd', () => {
  const tmpCfgRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-cfg-'));
  const savedEnv = {
    POTETO_ADVISOR_DATA: process.env.POTETO_ADVISOR_DATA,
    POTETO_ADVISOR_STRATEGY_DIR: process.env.POTETO_ADVISOR_STRATEGY_DIR,
    POTETO_ADVISOR_EXTRA_AUDIT_PATHS: process.env.POTETO_ADVISOR_EXTRA_AUDIT_PATHS,
    POTETO_ADVISOR_PROTECTED_FILES: process.env.POTETO_ADVISOR_PROTECTED_FILES,
    MIRASIM_HOME: process.env.MIRASIM_HOME,
  };
  try {
    const fakeData = path.join(tmpCfgRoot, 'data');
    const fakeMira = path.join(tmpCfgRoot, 'mira-home');
    const customStrat = path.join(tmpCfgRoot, 'my-strats');
    const validWorkdir = path.join(tmpCfgRoot, 'workspace');
    fs.mkdirSync(fakeData, { recursive: true });
    fs.mkdirSync(validWorkdir, { recursive: true });

    process.env.POTETO_ADVISOR_DATA = fakeData;
    process.env.MIRASIM_HOME = fakeMira;
    delete process.env.POTETO_ADVISOR_STRATEGY_DIR;
    delete process.env.POTETO_ADVISOR_EXTRA_AUDIT_PATHS;
    delete process.env.POTETO_ADVISOR_PROTECTED_FILES;

    assert.equal(getStandardStrategyDir(), path.join(fakeMira, 'poteto-advisor', 'strategies'));
    assert.equal(getDefaultStrategyDir(), path.join(fakeMira, 'poteto-advisor', 'strategies'));

    fs.writeFileSync(path.join(fakeData, 'config.json'), JSON.stringify({
      strategyDir: customStrat,
      extraAuditPaths: ['/tmp/a.md'],
      protectedFiles: ['/tmp/core.md'],
      preferredStrategyOrder: ['自定义置顶'],
    }));
    const cfg = loadUserConfig(fakeData);
    assert.equal(cfg.strategyDir, customStrat);
    assert.deepEqual(cfg.extraAuditPaths, ['/tmp/a.md']);
    assert.deepEqual(cfg.protectedFiles, ['/tmp/core.md']);
    assert.deepEqual(cfg.preferredStrategyOrder, ['自定义置顶']);
    assert.equal(resolveStrategyDir(), customStrat);

    process.env.POTETO_ADVISOR_STRATEGY_DIR = path.join(tmpCfgRoot, 'env-strats');
    process.env.POTETO_ADVISOR_PROTECTED_FILES = '/tmp/env-prot.md';
    assert.equal(resolveStrategyDir(), path.join(tmpCfgRoot, 'env-strats'));
    assert.deepEqual(loadUserConfig(fakeData).protectedFiles, ['/tmp/core.md', '/tmp/env-prot.md']);

    // P0-1: resolvePromptCwd picks existing workdir, else falls back to guaranteed existing directory.
    assert.equal(resolvePromptCwd(validWorkdir), validWorkdir);
    const fallbackCwd = resolvePromptCwd(path.join(tmpCfgRoot, 'does-not-exist-xyz'));
    assert.equal(fs.existsSync(fallbackCwd), true);
    assert.equal(fs.statSync(fallbackCwd).isDirectory(), true);
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
    fs.rmSync(tmpCfgRoot, { recursive: true, force: true });
  }
});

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
  const dom = makeFakeComposerDom({ chatRooms: [{ room: 'g-a', text: '新版\n千万保留这一行' }] });
  const mutCalls = [];
  const fakeHost = {
    async interact(args, target) {
      if (args.action !== 'read') mutCalls.push(args.action);
      return dom.host.interact(args, target);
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
  assert.equal(dom.state.chatRooms[0].text, '新版\n千万保留这一行');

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
  assert.equal(dom.state.chatRooms[0].text, '原稿');
});

await testAsync('composer replaceDraft returns previous="" when composer only had placeholder text', async () => {
  const dom = makeFakeComposerDom({ chatRooms: [{ room: 'dm-1', text: '发消息到 Mira Bot' }] });
  const comp = createComposer(dom.host, () => {}, {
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
  assert.equal(dom.state.chatRooms[0].text, '改写后的正文');
});

await testAsync('composer REFUSES to write when a thread panel of the same room is open (never guesses)', async () => {
  const dom = makeFakeComposerDom({ chatRooms: [{ room: 'g-a', text: '原文', threads: 1 }] });
  const comp = createComposer(dom.host, () => {}, {
    detectActiveContext: async () => ({ kind: 'group', title: '甲项目', window: 'main', targetId: 'g-a' }),
  });
  await assert.rejects(
    () => comp.replaceDraft({ text: '新内容', expectedTargetId: 'g-a', expectedKind: 'group', expectedTitle: '甲项目' }),
    (err) => err.code === 'thread_ambiguous' && err.details.threadCount === 1,
  );
  await assert.rejects(
    () => comp.insertAtCaret({ text: '追加', expectedTargetId: 'g-a', expectedKind: 'group', expectedTitle: '甲项目' }),
    (err) => err.code === 'thread_ambiguous',
  );
  assert.equal(dom.state.chatRooms[0].text, '原文', 'thread ambiguity must leave every composer untouched');
  assert.equal(dom.state.writes.length, 0);
});

await testAsync('composer session write pins to turn-evidence tile and refuses split-pane ambiguity', async () => {
  // Split view: TWO visible session tiles; target session 'claude:s1' is pinned by visible turn evidence.
  const dom = makeFakeComposerDom({
    sessionTiles: [
      { mountKey: 'mk-1', text: '其他会话草稿', turnSessions: ['codex:s9'] },
      { mountKey: 'mk-2', text: '', turnSessions: ['claude:s1'] },
    ],
  });
  const comp = createComposer(dom.host, () => {}, {
    detectActiveContext: async () => ({
      kind: 'session', title: '目标会话', window: 'main', targetId: 'claude:s1',
      mountKey: 'mk-2', navActiveSessionKey: 'claude:s1',
    }),
  });
  const r = await comp.replaceDraft({
    text: '精确落框',
    expectedTargetId: 'claude:s1',
    expectedKind: 'session',
    expectedTitle: '目标会话',
  });
  assert.equal(r.ok, true);
  assert.equal(dom.state.sessionTiles[1].text, '精确落框', 'write must land on the tile pinned to the target session');
  assert.equal(dom.state.sessionTiles[0].text, '其他会话草稿', 'the other pane must stay untouched');
  assert.ok(dom.state.writes[0].selector.includes('mk-2') || dom.state.writes[0].selector.includes('claude:s1'));

  // Same session visible in two tiles at once → cannot decide → refuse.
  const domAmb = makeFakeComposerDom({
    sessionTiles: [
      { mountKey: 'mk-1', text: 'A', turnSessions: ['claude:s1'] },
      { mountKey: 'mk-2', text: 'B', turnSessions: ['claude:s1'] },
    ],
  });
  const compAmb = createComposer(domAmb.host, () => {}, {
    detectActiveContext: async () => ({
      kind: 'session', title: '目标会话', window: 'main', targetId: 'claude:s1',
      mountKey: '', navActiveSessionKey: 'claude:s1',
    }),
  });
  await assert.rejects(
    () => compAmb.replaceDraft({ text: '不该落笔', expectedTargetId: 'claude:s1', expectedKind: 'session' }),
    (err) => err.code === 'ambiguous_composer' || err.code === 'target_unverifiable',
  );
  assert.equal(domAmb.state.sessionTiles[0].text, 'A');
  assert.equal(domAmb.state.sessionTiles[1].text, 'B');
  assert.equal(domAmb.state.writes.length, 0, 'ambiguous split view must never be written');
});

await testAsync('composer session write refuses hidden-pane-only match (data-pane-hidden filtered)', async () => {
  // Maximized solo view: the target session's tile is pushed out of view (data-pane-hidden).
  const dom = makeFakeComposerDom({
    sessionTiles: [
      { mountKey: 'mk-1', text: '', turnSessions: ['claude:s1'], hidden: true },
      { mountKey: 'mk-2', text: '', turnSessions: ['codex:s9'] },
    ],
  });
  const comp = createComposer(dom.host, () => {}, {
    detectActiveContext: async () => ({
      kind: 'session', title: '目标会话', window: 'main', targetId: 'claude:s1',
      mountKey: 'mk-1', navActiveSessionKey: 'claude:s1',
    }),
  });
  await assert.rejects(
    () => comp.replaceDraft({ text: '绝不可见写入', expectedTargetId: 'claude:s1', expectedKind: 'session' }),
    (err) => err.code === 'target_unverifiable' || err.code === 'ambiguous_composer',
  );
  assert.equal(dom.state.writes.length, 0, 'a hidden pane composer must never receive text');
});

// Protocol-fake host simulating the real Mira host over the WebSocket protocol:
// prompt frames receive async `accepted` replies, getHistory polls settle per `settleAfterPolls`,
// stop frames flip the turn to done/interrupted. Everything sendRaw'd is captured for assertions.
function makeProtocolFakeHost({
  sessionKey = 'sess-fake-1',
  taskId = 'task-fake-1',
  turnText = JSON.stringify({ rewritten: '改写结果', changes: ['更清楚'] }),
  settleAfterPolls = 1,      // getHistory poll count at which the turn completes (if not stopped)
  acceptDelayMs = 0,         // delay before `accepted` is delivered
  neverSettle = false,       // stay running unless a stop frame arrives
} = {}) {
  const sent = [];
  const state = {
    stopFrames: [],
    subscribeFrames: [],
    historyPolls: 0,
    acceptedDelivered: false,
    interrupted: false,
  };
  let subscriber = null;
  const host = {
    port: 0,
    subscribe(fn) { subscriber = fn; },
    sendRaw(frame) {
      sent.push(frame);
      if (frame.type === 'prompt') {
        const timer = setTimeout(() => {
          state.acceptedDelivered = true;
          if (subscriber) subscriber({ type: 'accepted', clientRef: frame.clientRef, sessionKey, taskId });
        }, acceptDelayMs);
        if (timer && typeof timer.unref === 'function') timer.unref();
      } else if (frame.type === 'stop') {
        state.stopFrames.push(frame);
        state.interrupted = true;
      } else if (frame.type === 'subscribe') {
        state.subscribeFrames.push(frame);
      }
    },
    async request(frame) {
      if (frame.type === 'ready') {
        return {
          type: 'init',
          agents: [{ id: 'antigravity', label: 'Antigravity', installed: true }],
        };
      }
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
      if (frame.type === 'getHistory') {
        state.historyPolls += 1;
        let done = false;
        let error = '';
        let incomplete = false;
        if (state.interrupted) {
          done = true;
          error = 'Interrupted by user.';
          incomplete = true;
        } else if (!neverSettle && state.historyPolls >= settleAfterPolls) {
          done = true;
        }
        return {
          type: 'history',
          reqId: frame.reqId,
          turns: [{
            taskId,
            phase: done ? 'done' : 'running',
            text: done && !incomplete ? turnText : (incomplete ? '半截输出' : ''),
            error,
            incomplete,
            modelLabel: 'gemini 4 neon',
          }],
          turnLegs: { [taskId]: 'local' },
          turnAccounts: { [taskId]: 'tester@example.com' },
        };
      }
      return {};
    },
    async collect() { return []; },
  };
  return { host, sent, state };
}

function makeGroupContextReader(historyTargets) {
  return {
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
        contextText: `[#1 Alice] ${ctx.title}上文`,
      };
    },
  };
}

for (const action of ['polish', 'stuck']) {
  await testAsync(`Desktop keeps ${action} results in the requesting session when the SDK supplies a different title without an ID`, async () => {
    const marker = '参谋测试结果';
    const turnText = JSON.stringify(action === 'stuck'
      ? { diagnosis: marker, suggestions: [{ text: '继续' }] }
      : { rewritten: marker, changes: [] });
    const { host } = makeProtocolFakeHost({ turnText });
    host.interact = async (args) => {
      if (args.command === 'nav.history.state') return { ok: true, data: { current: { tab: 'tasks' } } };
      return { ok: true, matched: 1, text: '测试草稿', window: 'main' };
    };
    const reader = createContextReader(host, () => {});
    const runner = createModelRunner(host, () => {}, reader);
    const context = await reader.detectActiveContext(null);
    assert.equal(context.targetId, '');

    let run;
    const h = await createPanelHarness({
      hostPlatform: 'desktop',
      context,
      sessionSdk: { bound: () => true, info: async () => ({ title: 'SDK 会话标题' }) },
      onHelperCall(op, args) {
        if (op !== 'runAdvisor') return { ok: true, data: {} };
        run = runner.runAdvisor({ ...args, agent: 'antigravity', model: 'gemini-4-neon', autoInherit: false });
        return run.then((data) => ({ ok: true, data }));
      },
    });
    try {
      h.getEl(action === 'stuck' ? 'btnStuck' : 'btnPolish').dispatch('click');
      await h.flush();
      assert.ok(run);
      const data = await run;
      await h.flush();
      assert.ok(h.getEl('resultArea').innerHTML.includes(marker), 'result must appear in the requesting panel');
      assert.equal(data.execution.bindingTitle, context.title);
      assert.equal(data.execution.bindingTargetId, '');

      h.store.set('helper.context', { ...context, targetId: 'codex:other' });
      h.store.set('latest.result', { ...data, id: 'polled-result' });
      await h.poll();
      assert.ok(!h.getEl('resultArea').innerHTML.includes(marker), 'a same-title session with an ID stays isolated');
      h.store.set('helper.context', context);
      await h.poll();
      assert.ok(h.getEl('resultArea').innerHTML.includes(marker));
    } finally {
      h.dispose();
    }
  });
}

await testAsync('model-runner honors respectEmptyDraft and pins execution binding to expectedBinding', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-runner-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    const historyTargets = [];
    const fake = makeProtocolFakeHost();
    const runner = createModelRunner(fake.host, () => {}, makeGroupContextReader(historyTargets));

    await runner.runAdvisor({
      action: 'polish',
      draft: '',
      respectEmptyDraft: true,
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
    });
    let promptFrame = fake.sent.find((f) => f.type === 'prompt');
    assert.ok(promptFrame, 'a prompt frame must be sent over the host protocol');
    assert.ok(promptFrame.clientRef.startsWith('poteto-run-'), 'prompt frame carries its clientRef');
    assert.ok(promptFrame.workdir && fs.existsSync(promptFrame.workdir) && fs.statSync(promptFrame.workdir).isDirectory(), `prompt workdir must exist (got ${promptFrame.workdir})`);
    assert.doesNotMatch(promptFrame.prompt, /乙组未清空草稿/);
    assert.equal(fake.state.acceptedDelivered, true, 'host accepted the prompt frame');

    const pinnedRes = await runner.runAdvisor({
      action: 'polish',
      draft: '甲项目草稿',
      respectEmptyDraft: true,
      expectedBinding: { kind: 'group', targetId: 'g-a', title: '甲项目', workdir: '' },
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
    });
    promptFrame = fake.sent.filter((f) => f.type === 'prompt').pop();
    assert.equal(pinnedRes.execution.bindingTargetId, 'g-a');
    assert.equal(pinnedRes.execution.bindingTitle, '甲项目');
    assert.equal(pinnedRes.execution.contextSession, '甲项目');
    assert.equal(pinnedRes.execution.channel, 'direct');
    assert.equal(pinnedRes.execution.sessionKey, 'sess-fake-1');
    assert.equal(historyTargets[historyTargets.length - 1].targetId, 'g-a');
    assert.match(promptFrame.prompt, /甲项目上文/);
    assert.doesNotMatch(promptFrame.prompt, /乙组未清空草稿/);
    // Settled sessions get renamed and archived as housekeeping.
    assert.ok(fake.sent.some((f) => f.type === 'renameSession' && f.sessionKey === 'sess-fake-1'), 'settled session renamed');
    assert.ok(fake.sent.some((f) => f.type === 'setSessionArchived' && f.sessionKey === 'sess-fake-1' && f.archived === true), 'settled session archived');
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

await testAsync('model-runner abortRun sends stop frame, generation is interrupted, run rejects aborted', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-runner-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    const logs = [];
    const fake = makeProtocolFakeHost({ neverSettle: true });
    const runner = createModelRunner(fake.host, (m) => logs.push(m), makeGroupContextReader([]));

    const runPromise = runner.runAdvisor({
      action: 'polish',
      draft: '长草稿',
      clientReqId: 'req-abort-1',
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: false,
    });
    runPromise.catch(() => {}); // rejection asserted below

    // Wait until the host accepted the prompt so the run record carries sessionKey.
    for (let i = 0; i < 50 && !fake.state.acceptedDelivered; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    assert.equal(fake.state.acceptedDelivered, true);
    assert.ok(fake.sent.some((f) => f.type === 'subscribe' && f.sessionKey === 'sess-fake-1'), 'runner subscribes to its session after accepted');

    const abortRes = await runner.abortRun({ clientReqId: 'req-abort-1' });
    assert.equal(abortRes.ok, true);
    assert.equal(abortRes.found, true);
    assert.equal(abortRes.sessionKey, 'sess-fake-1');
    assert.equal(abortRes.confirmed, true, 'abort confirmed via settled interrupted turn');
    assert.ok(abortRes.proof && abortRes.proof.incomplete === true, 'proof records incomplete=true');
    assert.match(abortRes.proof.error, /Interrupted by user/i);

    assert.equal(fake.state.stopFrames.length, 1, 'exactly one stop frame sent');
    assert.equal(fake.state.stopFrames[0].type, 'stop');
    assert.equal(fake.state.stopFrames[0].sessionKey, 'sess-fake-1');
    assert.equal(fake.state.stopFrames[0].taskId, 'task-fake-1');

    await assert.rejects(runPromise, (err) => err.code === 'aborted');
    assert.ok(logs.some((l) => l.includes('中止指令已发送') && l.includes('用户点击停止等待')), 'log records the stop frame with user tag');
    assert.ok(logs.some((l) => l.includes('中止确认') && l.includes('incomplete=true')), 'log records abort confirmation');
    // Even an aborted run's session is archived so it never pollutes the sidebar.
    assert.ok(fake.sent.some((f) => f.type === 'setSessionArchived' && f.archived === true), 'aborted session archived');

    // Re-aborting is idempotent and does not send a second stop frame.
    const again = await runner.abortRun({ clientReqId: 'req-abort-1' });
    assert.equal(again.ok, true);
    assert.equal(fake.state.stopFrames.length, 1, 'no duplicate stop frame');
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

await testAsync('model-runner abortRun before accepted registers pending abort and replays stop on accept', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-runner-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    const logs = [];
    // accepted arrives 1500ms late; the abort is requested while the run is still unaccepted.
    const fake = makeProtocolFakeHost({ neverSettle: true, acceptDelayMs: 1200 });
    const runner = createModelRunner(fake.host, (m) => logs.push(m), makeGroupContextReader([]));

    const runPromise = runner.runAdvisor({
      action: 'stuck',
      draft: '卡住了',
      clientReqId: 'req-early-abort',
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: false,
    });
    runPromise.catch(() => {});

    // Abort once the prompt frame is sent but before accepted arrives (acceptDelayMs=1200).
    // runAdvisor spends time in discovery/context prework before sendRaw, so we key on the frame itself.
    for (let i = 0; i < 200 && !fake.sent.some((f) => f.type === 'prompt'); i++) {
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.ok(fake.sent.some((f) => f.type === 'prompt'), 'prompt frame sent');
    assert.equal(fake.state.acceptedDelivered, false, 'accepted must not have arrived yet');
    const early = await runner.abortRun({ clientReqId: 'req-early-abort' });
    assert.equal(early.ok, true);
    assert.equal(early.found, true);
    assert.equal(early.pendingAccept, true, 'abort registered as pending while waiting for accepted');
    assert.equal(fake.state.stopFrames.length, 0, 'no stop frame before accepted exists');
    assert.ok(logs.some((l) => l.includes('中止请求已登记')), 'log records pending abort registration');

    await assert.rejects(runPromise, (err) => err.code === 'aborted');
    assert.equal(fake.state.stopFrames.length, 1, 'stop frame replayed once accepted arrived');
    assert.equal(fake.state.stopFrames[0].sessionKey, 'sess-fake-1');
    assert.ok(logs.some((l) => l.includes('accepted 后补发')), 'log records the replayed stop frame');

    // Unknown reqId is a no-op, never an error.
    const missing = await runner.abortRun({ clientReqId: 'req-nonexistent' });
    assert.equal(missing.ok, true);
    assert.equal(missing.found, false);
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
    assert.match(h.getEl('crossSessionText').textContent, /规则瘦身建议/);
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

    hOffline.store.set('helper.hb', { seq: 2, at: Date.now(), v: '0.7.7' });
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
    assert.equal(h.getEl('auditBtnLabel').textContent, '本项目规则瘦身建议');

    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-etf', assistantId: 'etf-bot', peerUid: 'ai-etf-bot', title: 'ETF 观察员', contextCount: 2 });
    await h.poll();
    assert.equal(h.getEl('auditBtnLabel').textContent, '该 Bot 规则瘦身建议');

    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-matrix', assistantId: 'matrix', peerUid: 'ai-matrix', title: 'Mira Bot', contextCount: 5 });
    await h.poll();
    assert.equal(h.getEl('auditBtnLabel').textContent, '公共规则瘦身建议');

    h.store.set('helper.context', { kind: 'group', targetId: 'g-1', title: '气垫船', contextCount: 8 });
    await h.poll();
    assert.equal(h.getEl('auditBtnLabel').textContent, '公共规则瘦身建议');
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
    const deskRunCall = h.calls.find((c) => c.op === 'runAdvisor');
    assert.ok(deskRunCall, 'Desktop Electron UA calls runAdvisor');
    assert.equal(deskRunCall.args.strictBinding, false, 'Desktop Electron UA must send strictBinding: false');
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

// v0.6.0 universal plugin tests: zero-config offline basic mode (space.session.send) & helper version alignment
await testAsync('v0.6.0: offline basic mode uses space.session.send beside a Work Session and renders result with copy fallback', async () => {
  const sent = [];
  const h = await createPanelHarness({
    hb: null,
    context: null,
    sessionSdk: {
      bound: () => true,
      info: async () => ({ title: '重构登录接口', agent: 'codex', folder: 'auth-service' }),
      send: async (promptId, selection) => {
        sent.push({ promptId, selection });
        return { session: 'codex:s1' };
      },
    },
  });
  try {
    assert.equal(h.getEl('helperPill').textContent, '基础模式');
    assert.match(h.getEl('bindText').textContent, /重构登录接口/);
    assert.equal(h.getEl('offlineBar').classList.contains('hidden'), false);
    assert.match(h.getEl('offlineMsg').textContent, /基础功能开箱即用/);

    h.getEl('draftBox').value = '把登录报错修好';
    h.getEl('draftBox').dispatch('input');
    h.getEl('btnPolish').dispatch('click');
    await h.flush(20);
    assert.deepEqual(sent, [{ promptId: 'polish', selection: '把登录报错修好' }]);
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), false);

    // Simulate agent invoking poteto_advisor_report_result -> writes latest.result
    h.store.set('latest.result', {
      id: 'res-sdk-1',
      action: 'polish',
      original: '把登录报错修好',
      rewritten: '先复现登录接口 500 报错，定位根因后修复并附测试输出。',
      changes: ['补齐复现与验证证据'],
      execution: { channel: 'session', channelLabel: '当前会话（原生通道）' },
    });
    await h.poll();
    assert.equal(h.getEl('busyBar').classList.contains('hidden'), true);
    assert.match(h.getEl('resultArea').innerHTML, /一键复制新版/);
    assert.match(h.getEl('resultArea').innerHTML, /先复现登录接口 500 报错/);
  } finally {
    h.dispose();
  }
});

await testAsync('v0.6.0: outdated helper version triggers versionBar alert and aligned version hides it', async () => {
  const hOld = await createPanelHarness({
    hb: { seq: 1, at: Date.now(), v: '0.5.0' },
  });
  try {
    assert.equal(hOld.getEl('helperPill').textContent, '在线');
    assert.equal(hOld.getEl('versionBar').classList.contains('hidden'), false);
    assert.match(hOld.getEl('versionMsg').textContent, /v0\.5\.0/);
    assert.match(hOld.getEl('versionMsg').textContent, /v0\.7\.7/);

    hOld.getEl('btnDismissVersion').dispatch('click');
    assert.equal(hOld.getEl('versionBar').classList.contains('hidden'), true);
  } finally {
    hOld.dispose();
  }

  const hCur = await createPanelHarness({
    hb: { seq: 1, at: Date.now(), v: '0.7.7' },
  });
  try {
    assert.equal(hCur.getEl('helperPill').textContent, '在线');
    assert.equal(hCur.getEl('versionBar').classList.contains('hidden'), true);
  } finally {
    hCur.dispose();
  }
});

test('cleanMarkdownToPlainText cleans headings, bullets, checkboxes, and bold while preserving structure', () => {
  const input = [
    '## 一、目标',
    '完成模板样式定稿。',
    '',
    '### 三、先对齐再动手 & 验收标准',
    '- **力气档位**：先做方案对齐与轻量样板对比，确认方向后再精修整套模板，避免返工。',
    '- **第一步先停下来对齐**：请先完成 MIRA 官网信息检索，然后用大白话复述你理解的「模板页面清单（含 2～3 版风格方向差异）」，如果有没对齐的地方，**每次只问 1 个最关键的问题**。',
    '- **验收标准与真实证据**：',
    '  - [ ] 列出实际查到的 MIRA 官网信息与本地图标路径，不凭空编造品牌元素；',
    '  * [ ] 页面清单覆盖封面、封底、3～4 种正文页版式；',
    '  - [x] 已核对既有视觉规范；',
    '  - [X] 已提供 16:9 样板预览图。',
    '  * 附注子项',
    '    - 孙级子项',
    '###### 补充说明 ###',
    '__重要提醒__ 与 *斜体强调* 及 _下划线斜体_ 和 ***加粗斜体***',
  ].join('\n');

  const expected = [
    '一、目标',
    '完成模板样式定稿。',
    '',
    '三、先对齐再动手 & 验收标准',
    '• 力气档位：先做方案对齐与轻量样板对比，确认方向后再精修整套模板，避免返工。',
    '• 第一步先停下来对齐：请先完成 MIRA 官网信息检索，然后用大白话复述你理解的「模板页面清单（含 2～3 版风格方向差异）」，如果有没对齐的地方，每次只问 1 个最关键的问题。',
    '• 验收标准与真实证据：',
    '  □ 列出实际查到的 MIRA 官网信息与本地图标路径，不凭空编造品牌元素；',
    '  □ 页面清单覆盖封面、封底、3～4 种正文页版式；',
    '  ☑ 已核对既有视觉规范；',
    '  ☑ 已提供 16:9 样板预览图。',
    '  • 附注子项',
    '    • 孙级子项',
    '补充说明',
    '重要提醒 与 斜体强调 及 下划线斜体 和 加粗斜体',
  ].join('\n');

  const out = cleanMarkdownToPlainText(input);
  assert.equal(out, expected);
  assert.equal(cleanMarkdownToPlainText(out), out, 'cleaner must be idempotent');
  assert.equal(cleanMarkdownToPlainText('  - [ ] 单独缩进子项'), '  □ 单独缩进子项');
  assert.equal(cleanMarkdownToPlainText('### **加粗标题**'), '加粗标题');
  assert.equal(cleanMarkdownToPlainText('### 支持 C#'), '支持 C#');
  assert.equal(cleanMarkdownToPlainText('#3976 提到的条目'), '#3976 提到的条目');
});

test('cleanMarkdownToPlainText preserves commands, paths, identifiers, wildcards, math, and fenced code blocks', () => {
  const input = [
    '请核对 **src/prompts.mjs**、__pro.mira/ui/panel.js__、**src/**/*.mjs** 和 **__init__.py**。',
    '变量名 foo_bar、foo_bar_baz、foo__bar__baz、__init__、__pycache__、__proto__、_config.yml 不得被误改。',
    '通配符 *.mjs、*.test.mjs、src/**/*.mjs、test/**/*.mjs、foo_*.js、dist/* 与 _archive/a.md、_drafts/b.md 保持原样。',
    '算式 2 * 3 = 6、2*3 + 4*5、2**3 + 4**5、x**2 + y**2、(a+b)**2 与 URL https://example.com/a_b/c__d 不得被误伤。',
    '执行命令 `HOME=$(mktemp -d) npm test` 与 grep -r --include=\'*.mjs\' foo_bar src/，以及 ```inline **raw**``` 和 **显示/回填**。',
    '---',
    '* * *',
    '```sh',
    '# 围栏内注释不能去井号',
    '- [ ] 围栏内复选框不能转换',
    '- **围栏内列表与星号不能改动**',
    'echo "__keep__" && ls *.mjs',
    '```',
    '~~~txt',
    '### 波浪线围栏同样原样保留',
    '~~~',
    '- **围栏外恢复清洗**：完成。',
  ].join('\n');

  const expected = [
    '请核对 src/prompts.mjs、pro.mira/ui/panel.js、src/**/*.mjs 和 __init__.py。',
    '变量名 foo_bar、foo_bar_baz、foo__bar__baz、__init__、__pycache__、__proto__、_config.yml 不得被误改。',
    '通配符 *.mjs、*.test.mjs、src/**/*.mjs、test/**/*.mjs、foo_*.js、dist/* 与 _archive/a.md、_drafts/b.md 保持原样。',
    '算式 2 * 3 = 6、2*3 + 4*5、2**3 + 4**5、x**2 + y**2、(a+b)**2 与 URL https://example.com/a_b/c__d 不得被误伤。',
    '执行命令 `HOME=$(mktemp -d) npm test` 与 grep -r --include=\'*.mjs\' foo_bar src/，以及 ```inline **raw**``` 和 显示/回填。',
    '---',
    '* * *',
    '```sh',
    '# 围栏内注释不能去井号',
    '- [ ] 围栏内复选框不能转换',
    '- **围栏内列表与星号不能改动**',
    'echo "__keep__" && ls *.mjs',
    '```',
    '~~~txt',
    '### 波浪线围栏同样原样保留',
    '~~~',
    '• 围栏外恢复清洗：完成。',
  ].join('\n');

  const out = cleanMarkdownToPlainText(input);
  assert.equal(out, expected);
  assert.equal(cleanMarkdownToPlainText(out), out);

  // Regression guards: bold directory paths, multi-dot bold filenames, block comments, quoted wildcards, symbolic math, dunders, and linear runtime.
  assert.equal(cleanMarkdownToPlainText('请看 **src/**、**dist/** 和 **build/**'), '请看 src/、dist/ 和 build/');
  assert.equal(cleanMarkdownToPlainText('请看 **src/**和**文件**，以及 *src/* 和 ls dist/**'), '请看 src/和文件，以及 src/ 和 ls dist/**');
  assert.equal(cleanMarkdownToPlainText('**src/** 和 **dist/**/*.mjs**'), 'src/ 和 dist/**/*.mjs');
  assert.equal(cleanMarkdownToPlainText('/** jsdoc */ and /* block */'), '/** jsdoc */ and /* block */');
  assert.equal(
    cleanMarkdownToPlainText('请核对 **src/prompts.mjs**、__pro.mira/ui/panel.js__、**src/**、**src/**/*.mjs** 和 **__init__.py**。'),
    '请核对 src/prompts.mjs、pro.mira/ui/panel.js、src/、src/**/*.mjs 和 __init__.py。',
  );
  assert.equal(
    cleanMarkdownToPlainText('__bar.config.js__ 和 _bar.config.js_ 和 __foo.test.mjs__ 和 __v1.2.3__'),
    'bar.config.js 和 bar.config.js 和 foo.test.mjs 和 v1.2.3',
  );
  assert.equal(cleanMarkdownToPlainText('See __init__.py. and __module__ and __annotations__'), 'See __init__.py. and __module__ and __annotations__');
  assert.equal(cleanMarkdownToPlainText('/* comment */ /* next */'), '/* comment */ /* next */');
  assert.equal(cleanMarkdownToPlainText('grep "*error*" app.log && find . -name \'*test*\''), 'grep "*error*" app.log && find . -name \'*test*\'');
  assert.equal(cleanMarkdownToPlainText('公式 2**-1、x**-2、x**n + y**m、(a+b)*(c+d)*(e+f) 和 *(重要说明)*'), '公式 2**-1、x**-2、x**n + y**m、(a+b)*(c+d)*(e+f) 和 (重要说明)');
  assert.equal(cleanMarkdownToPlainText('- [ ]\n  - [x]'), '□\n  ☑');

  const t0 = performance.now();
  cleanMarkdownToPlainText('**' + 'a'.repeat(16000));
  cleanMarkdownToPlainText('a/'.repeat(1600) + '!**');
  cleanMarkdownToPlainText('a'.repeat(1600) + '*' + 'b'.repeat(1600) + '!');
  assert.ok(performance.now() - t0 < 100, 'cleaner must stay linear on long ASCII strings');
});

test('prompts instruct clean plain-text output and sanitizeAdvisorResult cleans polish/stuck without touching audit', () => {
  assert.match(SESSION_PROMPTS.polish, /纯文本排版/);
  assert.match(SESSION_PROMPTS.polish, /###/);
  assert.match(SESSION_PROMPTS.stuck, /纯文本排版/);

  const directPolish = buildDirectPrompt({ action: 'polish', draft: '修好报错', includeContext: false });
  const directStuck = buildDirectPrompt({ action: 'stuck', draft: '怎么问', includeContext: false });
  assert.match(directPolish, /纯文本排版/);
  assert.match(directStuck, /纯文本排版/);

  const polishRes = sanitizeAdvisorResult({
    action: 'polish',
    original: '### 原稿保留 **不改**',
    rewritten: '### 一、目标\n- **要求**：验证 `foo_bar`\n  - [ ] 贴出输出',
    changes: ['补齐验收'],
  }, { action: 'polish' });
  assert.equal(polishRes.original, '### 原稿保留 **不改**');
  assert.equal(polishRes.rewritten, '一、目标\n• 要求：验证 `foo_bar`\n  □ 贴出输出');

  const stuckRes = sanitizeAdvisorResult({
    action: 'stuck',
    diagnosis: '目标不清',
    suggestions: [
      { label: '先对齐', text: '### 先别动手\n- **第一步**：复述目标\n  - [ ] 列出 foo_bar 与 *.mjs', why: '防跑偏' },
    ],
  }, { action: 'stuck' });
  assert.equal(stuckRes.suggestions[0].text, '先别动手\n• 第一步：复述目标\n  □ 列出 foo_bar 与 *.mjs');

  const auditRes = sanitizeAdvisorResult({
    action: 'audit',
    summary: '扫描完成',
    rows: [{ file: 'AGENTS.md', original: '- **不要猜测**', category: '保留', suggestion: '保持原样', reason: '硬底线' }],
    markdownTable: '| 规则文件 | 原文摘要 | 分类 | 建议改法 | 理由 |\n|---|---|---|---|---|\n| AGENTS.md | - **不要猜测** | 保留 | 保持原样 | 硬底线 |',
  }, { action: 'audit' });
  assert.equal(auditRes.rows[0].original, '- **不要猜测**');
  assert.match(auditRes.markdownTable, /^\| 规则文件 \|/);
  assert.match(auditRes.markdownTable, /- \*\*不要猜测\*\*/);
});

await testAsync('panel.js cleans polish display/replace/copy and stuck display/insert/copy while preserving original, undo, and audit', async () => {
  const copied = [];
  const rawPolish = [
    '### 三、先对齐再动手 & 验收标准',
    '- **力气档位**：先做方案对齐与轻量样板对比。',
    '- **验收标准**：',
    '  - [ ] 列出实际查到的 **MIRA 官网** 信息与 `src/prompts.mjs`；',
    '  - [x] 保留 foo_bar 与 *.mjs。',
  ].join('\n');
  const expectedPolish = cleanMarkdownToPlainText(rawPolish);

  const rawSug = '### 先停一下\n- **目标**：先复述边界\n  - [ ] 核对 **最关键的问题** 和 foo_bar';
  const expectedSug = cleanMarkdownToPlainText(rawSug);

  const h = await createPanelHarness({
    clipboard: { writeText: async (text) => { copied.push(text); } },
    onHelperCall: (op, args) => {
      if (op === 'replaceDraft') return { ok: true, data: { previous: '原始草稿 **原样**', where: '私聊输入框' } };
      if (op === 'insertDraft') return { ok: true, data: { where: '私聊输入框' } };
      return { ok: true, data: {} };
    },
  });
  try {
    h.store.set('latest.result', {
      id: 'res-md-polish',
      action: 'polish',
      original: '原始草稿 **原样**',
      rewritten: rawPolish,
      changes: ['补齐验收'],
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
    });
    await h.poll();

    const polishHtml = h.getEl('resultArea').innerHTML;
    assert.ok(!polishHtml.includes('### 三、先对齐再动手'), 'rendered polish must strip heading hashes');
    assert.ok(!polishHtml.includes('- **力气档位**'), 'rendered polish must strip raw bullet + bold');
    assert.ok(!polishHtml.includes('- [ ]'), 'rendered polish must convert task checkbox');
    assert.ok(polishHtml.includes('三、先对齐再动手 &amp; 验收标准'));
    assert.ok(polishHtml.includes('• 力气档位：先做方案对齐与轻量样板对比。'));
    assert.ok(polishHtml.includes('  □ 列出实际查到的 MIRA 官网 信息与 `src/prompts.mjs`；'));
    assert.ok(polishHtml.includes('  ☑ 保留 foo_bar 与 *.mjs。'));
    assert.ok(polishHtml.includes('原始草稿 **原样**'), 'original draft must remain verbatim');

    h.getEl('btnCopyNew').dispatch('click');
    await h.flush(20);
    assert.equal(copied[copied.length - 1], expectedPolish);

    h.getEl('btnApplyReplace').dispatch('click');
    await h.flush(30);
    const replaceCall = h.calls.find((c) => c.op === 'replaceDraft');
    assert.ok(replaceCall);
    assert.equal(replaceCall.args.text, expectedPolish);
    assert.equal(h.getEl('draftBox').value, expectedPolish);

    h.store.set('latest.result', {
      id: 'res-md-stuck',
      action: 'stuck',
      diagnosis: '先对齐范围',
      suggestions: [{ label: '先对齐', text: rawSug, why: '防跑偏' }],
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
    });
    await h.poll();

    const stuckHtml = h.getEl('resultArea').innerHTML;
    assert.ok(!stuckHtml.includes('### 先停一下'));
    assert.ok(stuckHtml.includes('• 目标：先复述边界'));
    assert.ok(stuckHtml.includes('  □ 核对 最关键的问题 和 foo_bar'));

    const insertBtn = h.getEl('resultArea').querySelectorAll('[data-insert]')[0];
    const copySugBtn = h.getEl('resultArea').querySelectorAll('[data-copy-sug]')[0];
    copySugBtn.dispatch('click');
    await h.flush(20);
    assert.equal(copied[copied.length - 1], expectedSug);

    insertBtn.dispatch('click');
    await h.flush(30);
    const insertCall = h.calls.find((c) => c.op === 'insertDraft');
    assert.ok(insertCall);
    assert.equal(insertCall.args.text, expectedSug);

    const auditTable = '| 规则文件 | 原文摘要 | 分类 | 建议改法 | 理由 |\n|---|---|---|---|---|\n| AGENTS.md | **硬红线** | 保留 | 不改 | 底线 |';
    h.store.set('latest.result', {
      id: 'res-md-audit',
      action: 'audit',
      summary: '体检完成',
      filesChecked: ['AGENTS.md'],
      rows: [{ file: 'AGENTS.md', original: '**硬红线**', category: '保留', suggestion: '不改', reason: '底线' }],
      markdownTable: auditTable,
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
    });
    await h.poll();
    h.getEl('btnCopyTable').dispatch('click');
    await h.flush(20);
    assert.equal(copied[copied.length - 1], auditTable, 'audit markdown table must remain untouched');
  } finally {
    h.dispose();
  }
});

test('src/prompts.mjs and pro.mira/ui/panel.js keep identical cleanMarkdownToPlainText implementation', () => {
  const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
  const normBlock = (source) => {
    const src = source.replace(/\r\n/g, '\n');
    const start = src.indexOf('const DUNDER_IDENTIFIERS = new Set([');
    const end = src.indexOf('\n  return out.join(\'\\n\');\n}', start) !== -1
      ? src.indexOf('\n  return out.join(\'\\n\');\n}', start) + '\n  return out.join(\'\\n\');\n}'.length
      : src.indexOf('\n    return out.join(\'\\n\');\n  }', start) + '\n    return out.join(\'\\n\');\n  }'.length;
    assert.ok(start !== -1 && end > start, 'cleaner block must exist');
    return src.slice(start, end)
      .split('\n')
      .map((l) => l.trim().replace(/^export\s+/, ''))
      .filter((l) => l && !l.startsWith('//'))
      .join('\n');
  };
  const promptBlock = normBlock(fs.readFileSync(path.join(root, 'src/prompts.mjs'), 'utf8'));
  const panelBlock = normBlock(fs.readFileSync(path.join(root, 'pro.mira/ui/panel.js'), 'utf8'));
  assert.equal(panelBlock, promptBlock, 'panel.js cleaner must match src/prompts.mjs byte-for-byte');
});

// --- P1/P2 audit fixes (#4015) & Context Limit Picker tests ---

await testAsync('P1-1: insertAtCaret and replaceDraft unconditionally enforce resolveWriteTarget even without binding args', async () => {
  // Active context has no roomId (kind=none), while generic composers exist in main and channels windows.
  // Unconstrained readDraft may still probe via findField, but writes MUST refuse without falling back.
  const { host, state } = makeFakeComposerDom({
    chatRooms: [{ room: 'dm-other', text: '主窗陌生框' }],
    channelsChatRooms: [{ room: 'dm-chan', text: '频道窗陌生框' }],
  });
  const ctxReader = {
    async detectActiveContext() {
      return { kind: 'none', title: '', targetId: '', window: 'main' };
    },
  };
  const comp = createComposer(host, () => {}, ctxReader);

  const readRes = await comp.readDraft({ probe: true });
  assert.equal(readRes.found, true);
  assert.equal(readRes.text, '主窗陌生框');

  await assert.rejects(
    () => comp.replaceDraft({ text: '禁止瞎写', expectedTargetId: '', expectedKind: 'none' }),
    (err) => err.code === 'target_unverifiable' || err.code === 'no_composer',
  );
  await assert.rejects(
    () => comp.insertAtCaret({ text: '禁止追加', expectedTargetId: '', expectedKind: 'none' }),
    (err) => err.code === 'target_unverifiable' || err.code === 'no_composer',
  );
  assert.equal(state.writes.length, 0, 'zero writes permitted when binding cannot be proven');
});

await testAsync('P1-2: session write refuses ambiguous_composer when setValue matched !== 1 without paste fallback', async () => {
  const actions = [];
  const mountSel = sessionComposerByMountSel('tile-s1');
  const fakeHost = {
    async interact(args) {
      actions.push(args.action);
      if (args.action === 'read' && args.selector === mountSel) {
        return { ok: true, matched: 1, window: 'main', text: '旧草稿' };
      }
      if (args.action === 'setValue' && args.selector === mountSel) {
        // Simulates DOM changing between probe and setValue so setValue matched 2 elements.
        return { ok: true, matched: 2, window: 'main', text: args.value };
      }
      return { ok: true, matched: 2, window: 'main', text: '' };
    },
  };
  const ctxReader = {
    async detectActiveContext() {
      return {
        kind: 'session',
        title: '测试项目',
        targetId: 'codex:s1',
        mountKey: 'tile-s1',
        navActiveSessionKey: 'codex:s1',
        targetGuessed: false,
        window: 'main',
      };
    },
  };
  const comp = createComposer(fakeHost, () => {}, ctxReader);

  await assert.rejects(
    () => comp.replaceDraft({ text: '新草稿', expectedTargetId: 'codex:s1', expectedKind: 'session' }),
    (err) => err.code === 'ambiguous_composer' && err.details && err.details.matched === 2,
  );
  await assert.rejects(
    () => comp.insertAtCaret({ text: '追加', expectedTargetId: 'codex:s1', expectedKind: 'session' }),
    (err) => err.code === 'ambiguous_composer' && err.details && err.details.matched === 2,
  );
  assert.ok(!actions.includes('paste'), 'must NEVER fall back to paste when matched !== 1');
  assert.ok(!actions.includes('press'), 'must NEVER fall back to cmdA+paste when matched !== 1');
});

await testAsync('P2-1: targetGuessed always refuses session writes even when expectedTargetId is supplied', async () => {
  const { host, state } = makeFakeComposerDom({
    sessionTiles: [
      { mountKey: 'tile-bg', text: '隔壁可见旧会话草稿', turnSessions: ['codex:old-bg'] },
    ],
  });
  const ctxReader = {
    async detectActiveContext() {
      return {
        kind: 'session',
        title: '旧后台会话',
        targetId: 'codex:old-bg',
        mountKey: 'tile-new-welcome',
        navActiveSessionKey: '',
        targetGuessed: true,
        window: 'main',
      };
    },
  };
  const comp = createComposer(host, () => {}, ctxReader);

  await assert.rejects(
    () => comp.replaceDraft({
      text: '不应写入隔壁旧会话',
      expectedTargetId: 'codex:old-bg',
      expectedKind: 'session',
      expectedTitle: '旧后台会话',
    }),
    (err) => err.code === 'target_unverifiable',
  );
  assert.equal(state.writes.length, 0);
});

await testAsync('P1-3: abortRun during pre-prompt preparation and out-of-order abortRun both block prompt frame', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-p13-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    const logs = [];
    const fake = makeProtocolFakeHost({ neverSettle: true });
    let releaseContext;
    const slowCtxReader = {
      async detectActiveContext() {
        await new Promise((r) => { releaseContext = r; });
        return { kind: 'group', targetId: 'g-1', title: '测试群', draftText: '', contextCount: 1 };
      },
      async fetchActiveContextHistory() {
        return { kind: 'group', targetId: 'g-1', title: '测试群', messageCount: 0, contextText: '' };
      },
    };
    const runner = createModelRunner(fake.host, (m) => logs.push(m), slowCtxReader);

    // Case 1: abortRun arrives while runAdvisor is still inside detectActiveContext (before sendRaw).
    const p1 = runner.runAdvisor({
      action: 'polish',
      draft: '测试预处理中止',
      clientReqId: 'req-prep-abort',
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: false,
    });
    p1.catch(() => {});
    for (let i = 0; i < 80 && !releaseContext; i++) {
      await new Promise((r) => setTimeout(r, 15));
    }
    assert.ok(releaseContext, 'runAdvisor reached detectActiveContext');
    const ab1 = await runner.abortRun({ clientReqId: 'req-prep-abort' });
    assert.equal(ab1.ok, true);
    assert.equal(ab1.found, true);
    assert.equal(ab1.beforePrompt, true);
    assert.equal(ab1.confirmed, true);
    releaseContext();
    await assert.rejects(p1, (err) => err.code === 'aborted');
    assert.equal(fake.sent.filter((f) => f.type === 'prompt').length, 0, 'zero prompt frames sent on pre-prompt abort');

    // Case 2: abortRun arrives BEFORE runAdvisor even starts (out-of-order).
    const ab2 = await runner.abortRun({ clientReqId: 'req-ooo-abort' });
    assert.equal(ab2.ok, true);
    assert.equal(ab2.found, false);
    const p2 = runner.runAdvisor({
      action: 'stuck',
      draft: '乱序取消',
      clientReqId: 'req-ooo-abort',
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: false,
    });
    await assert.rejects(p2, (err) => err.code === 'aborted');
    assert.equal(fake.sent.filter((f) => f.type === 'prompt').length, 0, 'zero prompt frames sent on out-of-order abort');
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

await testAsync('P1-4 & P2-3: timeout archives session with accurate copy, failed stop retries on re-abort, and fetchTurnMeta bounds timeout', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-p23-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;

    // Subcase A: timeout WITH sessionKey sends stop, renames, and archives.
    const fake1 = makeProtocolFakeHost({ neverSettle: true });
    const runner1 = createModelRunner(fake1.host, () => {}, makeGroupContextReader([]));
    await assert.rejects(
      () => runner1.runAdvisor({
        action: 'polish',
        draft: '超时测试',
        clientReqId: 'req-to-with-sess',
        agent: 'antigravity',
        model: 'gemini-4-neon',
        includeContext: false,
        _timeoutBudgetMs: 120,
      }),
      (err) => err.code === 'timeout' && /已自动发送中止指令/.test(err.message),
    );
    assert.equal(fake1.state.stopFrames.length, 1, 'timeout stop frame sent');
    assert.ok(fake1.sent.some((f) => f.type === 'renameSession' && f.sessionKey === 'sess-fake-1'), 'timeout renames session');
    assert.ok(fake1.sent.some((f) => f.type === 'setSessionArchived' && f.sessionKey === 'sess-fake-1' && f.archived === true), 'timeout archives session');

    // Subcase B: timeout WITHOUT sessionKey (accepted never arrives) reports distinct message.
    const fake2 = makeProtocolFakeHost({ neverSettle: true, acceptDelayMs: 60000 });
    const runner2 = createModelRunner(fake2.host, () => {}, makeGroupContextReader([]));
    await assert.rejects(
      () => runner2.runAdvisor({
        action: 'stuck',
        draft: '无会话超时',
        clientReqId: 'req-to-no-sess',
        agent: 'antigravity',
        model: 'gemini-4-neon',
        includeContext: false,
        _timeoutBudgetMs: 80,
      }),
      (err) => err.code === 'timeout' && /尚未收到会话确认/.test(err.message),
    );

    // Subcase C: transient WS error fails first sendStopFrame, retry via abortRun succeeds and respects bounded fetchTurnMeta timeout.
    const fake3 = makeProtocolFakeHost({ neverSettle: true });
    let failFirstStop = true;
    const origSendRaw = fake3.host.sendRaw;
    fake3.host.sendRaw = (frame) => {
      if (frame && frame.type === 'stop' && failFirstStop) {
        failFirstStop = false;
        throw new Error('ws transient drop');
      }
      return origSendRaw(frame);
    };
    const seenHistoryTimeouts = [];
    const origRequest = fake3.host.request;
    fake3.host.request = async (frame, matcher, timeoutMs) => {
      if (frame && frame.type === 'getHistory') seenHistoryTimeouts.push(timeoutMs);
      return origRequest(frame, matcher, timeoutMs);
    };
    const runner3 = createModelRunner(fake3.host, () => {}, makeGroupContextReader([]));
    const p3 = runner3.runAdvisor({
      action: 'polish',
      draft: '断线重发stop',
      clientReqId: 'req-stop-retry',
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: false,
    });
    p3.catch(() => {});
    for (let i = 0; i < 60 && !fake3.state.acceptedDelivered; i++) {
      await new Promise((r) => setTimeout(r, 20));
    }
    const abRes = await runner3.abortRun({ clientReqId: 'req-stop-retry' });
    assert.equal(abRes.ok, true);
    assert.equal(abRes.confirmed, true);
    assert.equal(fake3.state.stopFrames.length, 1, 'stop frame retried and delivered after transient failure');
    assert.ok(seenHistoryTimeouts.some((t) => typeof t === 'number' && t <= 3500), 'abortRun bounds fetchTurnMeta timeout');
    await assert.rejects(p3, (err) => err.code === 'aborted');
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

await testAsync('P2-2: detectActiveContext pins live draft to mountKey/exact-room and avoids split-pane cross-read', async () => {
  const rightTileSel = sessionComposerByMountSel('tile-right');
  const fakeHost = {
    async interact(args) {
      if (args.command === 'nav.history.state') {
        return { ok: true, data: { current: { tab: 'tasks', sessionKey: 'codex:s-right', mountKey: 'tile-right', layer: 'session' } } };
      }
      if (args.action === 'read' && args.selector === rightTileSel) {
        return { ok: true, matched: 1, window: 'main', text: '右屏真实草稿' };
      }
      if (args.action === 'read' && args.selector === SESSION_INPUT_SEL) {
        return { ok: true, matched: 2, window: 'main', text: '左屏干扰草稿' };
      }
      return { ok: false, matched: 0 };
    },
    async request(frame) {
      if (frame.type === 'chatOpen') return { ok: true, rooms: [], assistants: [], people: [] };
      if (frame.type === 'listSessions') {
        return { sessions: [{ sessionKey: 'codex:s-right', title: '右屏会话', agent: 'codex', model: 'gpt-5.4' }] };
      }
      if (frame.type === 'getHistory') return { type: 'history', reqId: frame.reqId, turns: [] };
      return {};
    },
  };
  const reader = createContextReader(fakeHost, () => {});
  const ctx = await reader.detectActiveContext(null, null);
  assert.equal(ctx.draftText, '右屏真实草稿', 'must read mountKey-pinned draft instead of left pane first-match');

  // Chat exact-room live draft pinning.
  const exactRoomSel = chatComposerExactSel('dm-room-b');
  const chatHost = {
    async interact(args) {
      if (args.command === 'nav.history.state') {
        return { ok: true, data: { current: { tab: 'chats', room: 'dm-room-b' } } };
      }
      if (args.action === 'read' && args.selector === exactRoomSel) {
        return { ok: true, matched: 1, window: 'main', text: '房间B草稿' };
      }
      if (args.action === 'read' && args.selector === CHAT_TEXTBOX_SEL) {
        return { ok: true, matched: 2, window: 'main', text: '房间A串台草稿' };
      }
      return { ok: false, matched: 0 };
    },
    async request(frame) {
      if (frame.type === 'chatOpen') {
        return { ok: true, rooms: [{ id: 'dm-room-b', kind: 'dm', title: 'Bot B', lastSeq: 1 }], assistants: [], people: [] };
      }
      if (frame.type === 'chatHistory') return { type: 'chatPage', reqId: frame.reqId, events: [] };
      return {};
    },
  };
  const chatReader = createContextReader(chatHost, () => {});
  const chatCtx = await chatReader.detectActiveContext(null, null);
  assert.equal(chatCtx.draftText, '房间B草稿', 'must read exact-room draft instead of another room first-match');
});

await testAsync('P2-2 & P2-4: handleUndo passes binding args to readDraft, and runEpoch blocks late abortRun callback from clobbering newer run', async () => {
  let resolveLateAbort;
  let runIndex = 0;
  const h = await createPanelHarness({
    context: { kind: 'group', targetId: 'g-1', title: '甲组', draftText: '改后稿', contextCount: 5 },
    onHelperCall: (op, args) => {
      if (op === 'runAdvisor') {
        runIndex += 1;
        if (runIndex === 1) return new Promise(() => {}); // hangs until user clicks stopWaiting
        return { ok: false, code: 'run_failed', err: '第二次请求真实报错' };
      }
      if (op === 'abortRun') {
        return new Promise((resolve) => { resolveLateAbort = resolve; });
      }
      if (op === 'readDraft') {
        return { ok: true, data: { found: true, text: '改后稿', targetId: 'g-1', bindingTitle: '甲组' } };
      }
      if (op === 'replaceDraft') {
        return { ok: true, data: { previous: '改后稿', current: '原稿', where: '群聊输入框 · 甲组' } };
      }
      return { ok: true, data: {} };
    },
  });
  try {
    // 1. Verify handleUndo pre-check readDraft receives expectedTargetId/expectedKind/expectedTitle.
    h.store.set('latest.result', {
      id: 'res-undo-bind',
      action: 'polish',
      original: '原稿',
      rewritten: '改后稿',
      changes: ['优化'],
      execution: { bindingKind: 'group', bindingTargetId: 'g-1', bindingTitle: '甲组' },
    });
    h.store.set('undo.draft', {
      text: '原稿',
      appliedText: '改后稿',
      at: Date.now(),
      preferKind: 'group',
      targetId: 'g-1',
      targetKey: 'group:g-1',
      bindingTitle: '甲组',
    });
    await h.poll();
    h.getEl('btnApplyUndo').dispatch('click');
    await h.flush(35);
    const readCall = h.calls.find((c) => c.op === 'readDraft');
    assert.ok(readCall, 'handleUndo invoked readDraft');
    assert.equal(readCall.args.expectedTargetId, 'g-1');
    assert.equal(readCall.args.expectedKind, 'group');
    assert.equal(readCall.args.expectedTitle, '甲组');

    // 2. Verify runEpoch blocks late abortRun from Request #1 overwriting Request #2 error banner.
    h.getEl('draftBox').value = '草稿A';
    h.getEl('draftBox').dispatch('input');
    h.getEl('btnPolish').dispatch('click');
    await h.flush(20);
    h.getEl('btnCancelWait').dispatch('click');
    await h.flush(20);
    assert.ok(resolveLateAbort, 'abortRun for Request #1 is in flight');

    // Launch Request #2 which fails quickly so pendingRequest becomes null again.
    h.getEl('btnPolish').dispatch('click');
    await h.flush(35);
    assert.equal(h.getEl('errorBar').textContent, '第二次请求真实报错');

    // Now late abortRun from Request #1 resolves — must NOT overwrite Request #2 error bar.
    resolveLateAbort({ ok: true, data: { found: true, confirmed: true } });
    await h.flush(25);
    assert.equal(h.getEl('errorBar').textContent, '第二次请求真实报错', 'late abortRun must not clobber newer run status');
  } finally {
    h.dispose();
  }
});

await testAsync('P1-4 & P2-4: stopWaiting aborts old helperCall poll immediately via shouldStop and uses 18s abortRun timeout', async () => {
  const panelCode = fs.readFileSync(path.join(path.dirname(path.dirname(fileURLToPath(import.meta.url))), 'pro.mira/ui/panel.js'), 'utf8');
  assert.match(panelCode, /helperCall\('abortRun',\s*\{\s*clientReqId:\s*req\.reqId\s*\},\s*18000\)/, 'panel.js uses 18000ms timeout for abortRun');

  let rGetCountAfterCancel = 0;
  let cancelled = false;
  const h = await createPanelHarness({
    context: { kind: 'group', targetId: 'g-1', title: '甲组', draftText: '测试中断轮询', contextCount: 3 },
    onHelperCall: (op) => {
      if (op === 'runAdvisor') return new Promise(() => {}); // never answers
      if (op === 'abortRun') return { ok: true, data: { found: true, confirmed: true } };
      return { ok: true, data: {} };
    },
  });
  try {
    const origGet = h.store.get.bind(h.store);
    h.store.get = (k) => {
      if (cancelled && typeof k === 'string' && k.startsWith('r.')) rGetCountAfterCancel += 1;
      return origGet(k);
    };
    h.getEl('btnPolish').dispatch('click');
    await h.flush(30);
    h.getEl('btnCancelWait').dispatch('click');
    await h.flush(60);
    cancelled = true;
    rGetCountAfterCancel = 0;
    await new Promise((r) => setTimeout(r, 600));
    assert.equal(rGetCountAfterCancel, 0, 'cancelled runAdvisor helperCall must stop polling storageGet');
  } finally {
    h.dispose();
  }
});

await testAsync('Context limit picker: default 10, actual count when lower, presets 1/2/5/10/20/50, custom 1-50 clamp/block, >20 warning, per-session memory, and >10 end-to-end backend', async () => {
  // Part 1: Panel UI behavior & per-session memory
  const h = await createPanelHarness({
    context: { kind: 'dm', targetId: 'dm-short', title: '短会话', draftText: '问一句', contextCount: 4 },
  });
  try {
    // Session with 4 messages < default limit 10 -> displays 全部 4 条
    assert.equal(h.getEl('ctxToggleLabel').textContent, '全部 4 条');

    // Open picker and click preset "2" -> 4 >= 2 -> displays 最近 2 条
    h.getEl('btnCtxLimit').dispatch('click');
    assert.ok(!h.getEl('ctxLimitMenu').classList.contains('hidden'));
    const presets = h.getEl('ctxLimitPresets').querySelectorAll('[data-ctx-preset]');
    assert.deepEqual(presets.map((b) => b.dataset.ctxPreset), ['1', '2', '5', '10', '20', '50']);
    presets[1].dispatch('click'); // preset 2
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 2 条');
    assert.ok(h.getEl('ctxLimitMenu').classList.contains('hidden'), 'picker closes after selecting preset');

    // Run stuck -> runAdvisor receives contextLimit=2
    h.getEl('btnStuck').dispatch('click');
    await h.flush(30);
    const run1 = h.calls.find((c) => c.op === 'runAdvisor');
    assert.equal(run1.args.contextLimit, 2);

    // Switch to a new long session (25 messages) -> defaults back to 10 (最近 10 条)
    h.store.set('helper.context', { kind: 'group', targetId: 'g-long', title: '长群聊', draftText: '问一句', contextCount: 25 });
    await h.poll();
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 10 条');

    // Open picker, test invalid input blocked, >20 warning shown, and >50 clamped to 50
    h.getEl('btnCtxLimit').dispatch('click');
    h.getEl('ctxLimitInput').value = 'abc';
    h.getEl('btnCtxLimitApply').dispatch('click');
    assert.ok(!h.getEl('ctxLimitErr').classList.contains('hidden'), 'invalid input shows error');
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 10 条', 'invalid input leaves limit unchanged');

    h.getEl('ctxLimitInput').value = '30';
    h.getEl('ctxLimitInput').dispatch('input');
    assert.ok(!h.getEl('ctxLimitWarn').classList.contains('hidden'), '>20 shows cost/latency warning');
    assert.match(h.getEl('ctxLimitWarn').textContent, /条数越多耗时与额度越高/);

    h.getEl('ctxLimitInput').value = '88';
    h.getEl('btnCtxLimitApply').dispatch('click');
    assert.equal(h.getEl('ctxLimitInput').value, '50', '>50 clamped to 50');
    // Session has 25 messages < limit 50 -> displays 全部 25 条
    assert.equal(h.getEl('ctxToggleLabel').textContent, '全部 25 条');

    h.getEl('btnCtxLimit').dispatch('click');
    h.getEl('ctxLimitInput').value = '0';
    h.getEl('btnCtxLimitApply').dispatch('click');
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 1 条', '<1 clamped to 1');

    // Set g-long to preset 20 -> 25 >= 20 -> displays 最近 20 条
    h.getEl('btnCtxLimit').dispatch('click');
    presets[4].dispatch('click'); // preset 20
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 20 条');

    // Run stuck on g-long -> runAdvisor receives contextLimit=20
    h.getEl('btnStuck').dispatch('click');
    await h.flush(30);
    const run2 = h.calls.filter((c) => c.op === 'runAdvisor')[1];
    assert.equal(run2.args.contextLimit, 20);

    // Switch back to dm-short -> remembers 2!
    h.store.set('helper.context', { kind: 'dm', targetId: 'dm-short', title: '短会话', draftText: '问一句', contextCount: 4 });
    await h.poll();
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 2 条');

    // Verify persisted per-target map in ui.prefs
    const savedPrefs = h.store.get('ui.prefs');
    assert.equal(savedPrefs.contextLimitsByTarget['dm-short'], 2);
    assert.equal(savedPrefs.contextLimitsByTarget['g-long'], 20);
  } finally {
    h.dispose();
  }

  // Part 2: End-to-end backend model-runner + context-reader honors contextLimit=25 (>10)
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-ctx50-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    const events = Array.from({ length: 35 }, (_, i) => ({
      kind: 'message',
      seq: i + 1,
      ts: '2026-12-19T22:00:00+08:00',
      name: 'Alice',
      text: `历史消息#${i + 1}`,
    }));
    const fake = makeProtocolFakeHost({ replyText: JSON.stringify({ diagnosis: 'ok', suggestions: [{ label: '问', text: '继续', why: '理由' }] }) });
    const origReq = fake.host.request;
    fake.host.request = async (frame, matcher, timeoutMs) => {
      if (frame.type === 'chatOpen') {
        return { ok: true, rooms: [{ id: 'g-big', kind: 'group', title: '大群', lastSeq: 35 }], assistants: [], people: [] };
      }
      if (frame.type === 'chatHistory') {
        return { type: 'chatPage', reqId: frame.reqId, events: events.slice(-frame.limit) };
      }
      return origReq(frame, matcher, timeoutMs);
    };
    fake.host.interact = async (args) => {
      if (args.command === 'nav.history.state') {
        return { ok: true, data: { current: { tab: 'chats', room: 'g-big' } } };
      }
      if (args.action === 'read') return { ok: true, matched: 1, window: 'main', text: '' };
      return { ok: false, matched: 0 };
    };
    const reader = createContextReader(fake.host, () => {});
    const runner = createModelRunner(fake.host, () => {}, reader);
    const res = await runner.runAdvisor({
      action: 'stuck',
      draft: '看看前25条',
      clientReqId: 'req-ctx-25',
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
      contextLimit: 25,
    });
    assert.equal(res.execution.contextMessageCount, 25, 'backend must pass full 25 messages through');
    assert.equal(res.execution.contextLimit, 25);
    const promptFrame = fake.sent.find((f) => f.type === 'prompt');
    assert.match(promptFrame.prompt, /历史消息#11\b/);
    assert.match(promptFrame.prompt, /历史消息#35\b/);
    assert.doesNotMatch(promptFrame.prompt, /历史消息#10\b/);
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

// v0.7.0 Windows support, WS agent discovery, single-instance PID, and hover quick-guide tests
test('v0.7.0: install.mjs resolves Windows Mira.exe runtime and builds UTF-16LE BOM Startup VBS', () => {
  const localExe = 'C:\\Users\\张三\\AppData\\Local\\Programs\\Mira\\Mira.exe';
  const pickedLocal = findMiraRuntime({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\张三\\AppData\\Local', ProgramFiles: 'C:\\Program Files' },
    homeDir: 'C:\\Users\\张三',
    existsSync: (p) => p === localExe,
    execPath: 'C:\\Program Files\\nodejs\\node.exe',
  });
  assert.equal(pickedLocal, localExe);

  const fallbackExe = findMiraRuntime({
    platform: 'win32',
    env: { LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local', ProgramFiles: 'C:\\Program Files' },
    homeDir: 'C:\\Users\\u',
    existsSync: () => false,
    execPath: 'C:\\Program Files\\nodejs\\node.exe',
  });
  assert.equal(fallbackExe, 'C:\\Program Files\\nodejs\\node.exe');

  const startup = windowsStartupScriptPath({ env: { APPDATA: 'C:\\Users\\张三\\AppData\\Roaming' }, homeDir: 'C:\\Users\\张三' });
  assert.equal(startup, 'C:\\Users\\张三\\AppData\\Roaming\\Microsoft\\Windows\\Start Menu\\Programs\\Startup\\poteto-advisor-helper.vbs');

  const vbsBuf = buildWindowsVbs({
    runtime: localExe,
    script: 'C:\\Users\\张三\\AppData\\Roaming\\poteto-advisor\\app\\helper\\advisor-helper.mjs',
    data: 'C:\\Users\\张三\\AppData\\Roaming\\poteto-advisor',
    electron: true,
  });
  assert.equal(vbsBuf[0], 0xff);
  assert.equal(vbsBuf[1], 0xfe);
  const decoded = vbsBuf.subarray(2).toString('utf16le');
  assert.match(decoded, /ELECTRON_RUN_AS_NODE.*= "1"/);
  assert.match(decoded, /POTETO_ADVISOR_DATA.*张三/);
  assert.match(decoded, /sh\.Run .* 0, False/);
});

await testAsync('v0.7.0: advisor-helper handles Windows case-insensitive main check and single-instance PID cleanup', async () => {
  const fileUrl = 'file:///C:/Users/Test/advisor-helper.mjs';
  assert.equal(isMainModule('c:/users/test/advisor-helper.mjs', fileUrl, 'win32'), true);
  assert.equal(isMainModule('/tmp/other.mjs', fileUrl, 'win32'), false);

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-pid-'));
  try {
    writePidRecord(tmpDir, 999991, '/app/advisor-helper.mjs');
    const rec = readPidRecord(tmpDir);
    assert.equal(rec.pid, 999991);

    const killed = [];
    // Recycled PID belonging to an unrelated process must NOT be killed, only stale pid file removed.
    const recycledRes = await stopPreviousInstance(tmpDir, 12345, {
      killFn: (pid, sig) => killed.push({ pid, sig }),
      readCmdLineFn: () => '/Applications/Safari.app/Contents/MacOS/Safari',
      waitMs: 80,
    });
    assert.equal(recycledRes.stopped, false);
    assert.equal(recycledRes.stale, true);
    assert.deepEqual(killed, []);
    assert.equal(readPidRecord(tmpDir), null);

    // Matching advisor-helper.mjs command line IS terminated cleanly.
    writePidRecord(tmpDir, 999991, '/app/advisor-helper.mjs');
    const res = await stopPreviousInstance(tmpDir, 12345, {
      killFn: (pid, sig) => {
        killed.push({ pid, sig });
      },
      readCmdLineFn: () => 'C:\\Users\\u\\AppData\\Local\\Programs\\Mira\\Mira.exe C:\\Users\\u\\AppData\\Roaming\\poteto-advisor\\app\\helper\\advisor-helper.mjs',
      waitMs: 80,
    });
    assert.equal(res.stopped, true);
    assert.deepEqual(killed, [{ pid: 999991, sig: 'SIGTERM' }]);

    // Stale PID (ESRCH) removes pid file cleanly
    writePidRecord(tmpDir, 999992, '/app/advisor-helper.mjs');
    const staleRes = await stopPreviousInstance(tmpDir, 12345, {
      killFn: () => {
        const e = new Error('no such process');
        e.code = 'ESRCH';
        throw e;
      },
      readCmdLineFn: () => 'node /app/advisor-helper.mjs',
      waitMs: 80,
    });
    assert.equal(staleRes.stale, true);
    assert.equal(readPidRecord(tmpDir), null);

    writePidRecord(tmpDir, 55555, '/app/advisor-helper.mjs');
    removePidRecordIfOwned(tmpDir, 44444);
    assert.equal(readPidRecord(tmpDir).pid, 55555);
    removePidRecordIfOwned(tmpDir, 55555);
    assert.equal(readPidRecord(tmpDir), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('v0.7.0: strategy-loader builds platform-specific open-dir commands with detached explorer.exe on win32', () => {
  const mac = buildOpenDirCommand('/tmp/strats', 'darwin');
  assert.equal(mac.cmd, 'open');
  assert.equal(mac.detached, false);

  const win = buildOpenDirCommand('/tmp/strats', 'win32');
  assert.equal(win.cmd, 'explorer.exe');
  assert.equal(win.detached, true);

  const lin = buildOpenDirCommand('/tmp/strats', 'linux');
  assert.equal(lin.cmd, 'xdg-open');
  assert.equal(lin.detached, false);
});

await testAsync('v0.7.0: model-runner discovers installed agents via WebSocket ready/init once per connection and adopts agents push', async () => {
  const requestedTypes = [];
  let subscriber = null;
  const fakeWs = {};
  const fakeHost = {
    port: 4970,
    ws: fakeWs,
    subscribe(fn) { subscriber = fn; },
    async request(frame) {
      requestedTypes.push(frame.type);
      if (frame.type === 'ready') {
        return {
          type: 'init',
          agents: [
            { id: 'codex', label: 'Codex', installed: true },
            { id: 'kimi', label: 'Kimi', installed: true },
            { id: 'hidden-one', label: 'Hidden', installed: true, hidden: true },
            { id: 'not-installed', label: 'Absent', installed: false },
          ],
        };
      }
      if (frame.type === 'getCatalog') {
        return {
          type: 'catalog',
          agent: frame.agent,
          models: [{ id: `${frame.agent}-m1`, label: `${frame.agent} M1` }],
          effort: [{ id: 'medium' }],
        };
      }
      if (frame.type === 'getRelay') return { type: 'relay', relay: { available: false } };
      if (frame.type === 'getSpaceCredit') return { type: 'spaceCredit', ok: false };
      if (frame.type === 'getModelLayer') return { type: 'modelLayer', providers: [] };
      return {};
    },
    async collect() { return []; },
  };
  const runner = createModelRunner(fakeHost, () => {});
  const cat = await runner.discoverOptions({ force: true });
  assert.equal(requestedTypes.filter((t) => t === 'ready').length, 1);
  assert.deepEqual(cat.models.map((m) => m.agent), ['codex', 'kimi']);

  // Second forced refresh on same WS reuses cached agents without re-sending ready
  await runner.discoverOptions({ force: true });
  assert.equal(requestedTypes.filter((t) => t === 'ready').length, 1);

  // Live agents push frame updates agent list immediately
  subscriber({ type: 'agents', agents: [{ id: 'claude', label: 'Claude Code', installed: true }] });
  const cat2 = await runner.discoverOptions({ force: true });
  assert.deepEqual(cat2.models.map((m) => m.agent), ['claude']);
  assert.equal(requestedTypes.filter((t) => t === 'ready').length, 1);
});

await testAsync('v0.7.0: composer session fallback sends Mira interact action "key" instead of invalid "press"', async () => {
  const actions = [];
  let domText = '旧草稿';
  const mountSel = sessionComposerByMountSel('tile-fb');
  const fakeHost = {
    async interact(args) {
      actions.push(args);
      if (args.action === 'read' && args.selector === mountSel) {
        return { ok: true, matched: 1, window: 'main', text: domText };
      }
      if (args.action === 'setValue') {
        return { ok: false, matched: 1, error: 'setValue refused' };
      }
      if (args.action === 'key') {
        return { ok: true, matched: 1, window: 'main', text: args.key };
      }
      if (args.action === 'paste') {
        domText = args.value;
        return { ok: true, matched: 1, window: 'main', text: args.value };
      }
      if (args.action === 'click') {
        return { ok: true, matched: 1, window: 'main' };
      }
      return { ok: false, matched: 0 };
    },
  };
  const fakeCtx = {
    async detectActiveContext() {
      return {
        kind: 'session',
        title: '测试',
        targetId: 'codex:s-fb',
        mountKey: 'tile-fb',
        navActiveSessionKey: 'codex:s-fb',
        window: 'main',
      };
    },
  };
  const comp = createComposer(fakeHost, () => {}, fakeCtx);
  const res = await comp.replaceDraft({ text: '新草稿', expectedTargetId: 'codex:s-fb', expectedKind: 'session' });
  assert.equal(res.ok, true);
  assert.equal(res.method, 'selectAll+paste-fallback');
  const keyCall = actions.find((a) => a.action === 'key');
  assert.ok(keyCall && keyCall.key === 'a', 'fallback uses action: "key"');
  assert.equal(actions.some((a) => a.action === 'press'), false, 'never sends invalid action: "press"');
});

await testAsync('v0.7.0: panel switches install command, manual copy hint, and file-manager toast on Windows', async () => {
  const copied = [];
  const h = await createPanelHarness({
    hb: null,
    context: null,
    platform: 'Win32',
    userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
    clipboard: {
      async writeText(text) {
        copied.push(text);
      },
    },
  });
  try {
    assert.match(h.getEl('offlineStoreCmd').textContent, /Mira\.exe/);
    assert.match(h.getEl('offlineStoreCmd').textContent, /Get-ChildItem/);
    assert.match(h.getEl('offlineStoreCmd').textContent, /Out-Host/);
    assert.match(h.getEl('offlineStoreCmd').textContent, /Remove-Item Env:ELECTRON_RUN_AS_NODE/);
    h.getEl('btnCopyInstallCmd').dispatch('click');
    await h.flush(20);
    assert.equal(copied.length, 1);
    assert.match(copied[0], /Mira\.exe/);

    // Switch OS tab to macOS and copy macOS command
    h.getEl('btnOsMac').dispatch('click');
    assert.match(h.getEl('offlineStoreCmd').textContent, /Mira\.app/);
    h.getEl('btnCopyInstallCmd').dispatch('click');
    await h.flush(20);
    assert.match(copied[1], /Mira\.app/);

    // Manual copy fallback shows Ctrl+C on Windows
    const hNoClip = await createPanelHarness({
      hb: { seq: 1, at: Date.now(), v: '0.7.7' },
      platform: 'Win32',
      userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)',
      clipboard: { async writeText() { throw new Error('blocked'); } },
      execCommand: () => false,
      onHelperCall: (op) => (op === 'openStrategyDir' ? { ok: true, data: { ok: true, dir: 'C:\\Users\\u\\.mirasim\\poteto-advisor\\strategies' } } : { ok: true, data: {} }),
    });
    try {
      hNoClip.getEl('btnCopyUpgradeCmd').dispatch('click');
      await hNoClip.flush(20);
      assert.match(hNoClip.getEl('manualCopyHint').textContent, /Ctrl\+C/);

      hNoClip.getEl('btnOpenStrategyDirMenu').dispatch('click');
      await hNoClip.flush(30);
      assert.ok(hNoClip.toasts.some((t) => t.includes('文件资源管理器')));
    } finally {
      hNoClip.dispose();
    }
  } finally {
    h.dispose();
  }
});

await testAsync('v0.7.0: top-bar hover quick-guide opens on hover/pin, closes on leave/Escape, and status tooltip avoids duplicate prefix', async () => {
  const h = await createPanelHarness({
    hb: { seq: 1, at: Date.now(), v: '0.7.7' },
  });
  try {
    // Check right-rail status tooltip never duplicates "土豆参谋" and stays <= 80 chars
    assert.ok(h.statuses.length > 0);
    for (const s of h.statuses) {
      assert.ok(!s.line.startsWith('土豆参谋'), `status line should not duplicate title: ${s.line}`);
      assert.ok(s.line.length <= 80);
    }
    assert.ok(!HOST_STATUS_LINE.startsWith('土豆参谋') && HOST_STATUS_LINE.length <= 80);

    // Hovering ? button opens quick guide card
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), true);
    h.getEl('btnQuickGuide').dispatch('mouseenter');
    await h.flush(30);
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), false);

    // Moving cursor onto card keeps it open, leaving hides it
    h.getEl('btnQuickGuide').dispatch('mouseleave');
    h.getEl('quickGuideCard').dispatch('mouseenter');
    await h.flush(30);
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), false);
    h.getEl('quickGuideCard').dispatch('mouseleave');
    await h.flush(30);
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), true);

    // Hovering brand title also opens it
    h.getEl('brandName').dispatch('mouseenter');
    await h.flush(30);
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), false);

    // Clicking ? pins it open so mouseleave does not dismiss it
    h.getEl('btnQuickGuide').dispatch('click');
    h.getEl('btnQuickGuide').dispatch('mouseleave');
    await h.flush(30);
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), false);

    // Bilingual EN/ZH toggle inside quickGuideCard switches cleanly
    assert.equal(h.getEl('guideBodyZh').classList.contains('hidden'), false);
    assert.equal(h.getEl('guideBodyEn').classList.contains('hidden'), true);
    h.getEl('btnGuideLang').dispatch('click');
    assert.equal(h.getEl('guideBodyZh').classList.contains('hidden'), true);
    assert.equal(h.getEl('guideBodyEn').classList.contains('hidden'), false);
    assert.equal(h.getEl('btnGuideLang').textContent, '中文');
    h.getEl('btnGuideLang').dispatch('click');
    assert.equal(h.getEl('guideBodyZh').classList.contains('hidden'), false);
    assert.equal(h.getEl('btnGuideLang').textContent, 'EN');

    // Opening ctxLimitMenu closes quickGuideCard (mutual exclusion)
    h.getEl('btnCtxLimit').dispatch('click');
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), true);
    assert.equal(h.getEl('ctxLimitMenu').classList.contains('hidden'), false);

    // Clicking ? closes ctxLimitMenu and opens quickGuideCard, Escape closes it
    h.getEl('btnQuickGuide').dispatch('click');
    assert.equal(h.getEl('ctxLimitMenu').classList.contains('hidden'), true);
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), false);
    h.dispatchDoc('keydown', { key: 'Escape' });
    assert.equal(h.getEl('quickGuideCard').classList.contains('hidden'), true);
  } finally {
    h.dispose();
  }
});

await testAsync('v0.7.0: stuck suggestions use 方案 A/B + pick-one hint when multiple and stay clean when single', async () => {
  const h = await createPanelHarness({
    hb: { seq: 1, at: Date.now(), v: '0.7.7' },
  });
  try {
    // Multiple suggestions: show pick-one hint + 方案 A / 方案 B pills, and strip leading 1. / 方案 B： prefixes
    h.store.set('latest.result', {
      id: 'res-stuck-multi',
      action: 'stuck',
      diagnosis: '还没对齐根因。',
      suggestions: [
        { label: '1. 先对齐根因', text: '请先复述根因。', why: '避免猜偏' },
        { label: '方案 2：3D 模型质检', text: '请先查模型数据。', why: '用数据拍板' },
      ],
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
    });
    await h.poll();
    const multiHtml = h.getEl('resultArea').innerHTML;
    assert.match(multiHtml, /备选问法（任选一条点进草稿即可，不用全发）/);
    assert.match(multiHtml, /方案 A/);
    assert.match(multiHtml, /方案 B/);
    assert.match(multiHtml, /<span class="sug-head-title">先对齐根因<\/span>/);
    assert.match(multiHtml, /<span class="sug-head-title">3D 模型质检<\/span>/);
    assert.doesNotMatch(multiHtml, /<span class="sug-head-title">1\./);
    assert.doesNotMatch(multiHtml, /<span class="sug-head-title">方案 2/);

    // Single suggestion: stay clean without multi-option hint or 方案 A / 1. prefix
    h.store.set('latest.result', {
      id: 'res-stuck-single',
      action: 'stuck',
      diagnosis: '单条问法足够。',
      suggestions: [
        { label: '1) 先对齐再动手', text: '先复述你的理解。', why: '直奔主题' },
      ],
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-1', bindingTitle: 'Mira Bot' },
    });
    await h.poll();
    const singleHtml = h.getEl('resultArea').innerHTML;
    assert.doesNotMatch(singleHtml, /备选问法（任选一条/);
    assert.doesNotMatch(singleHtml, /方案 A/);
    assert.match(singleHtml, /<span class="sug-head-title">先对齐再动手<\/span>/);

    // sanitizeAdvisorResult also strips leading prefixes while preserving real leading digits like "3D"
    const san = sanitizeAdvisorResult({
      action: 'stuck',
      diagnosis: 'ok',
      suggestions: [
        { label: '2、定死验收标准', text: '给证据' },
        { label: 'Option A: 3D 渲染检查', text: '查贴图' },
      ],
    }, { action: 'stuck' });
    assert.equal(san.suggestions[0].label, '定死验收标准');
    assert.equal(san.suggestions[1].label, '3D 渲染检查');
  } finally {
    h.dispose();
  }
});

await testAsync('v0.7.0: suggestion prefix cleaning keeps decimals and clock times, identical across prompts/functions/panel', async () => {
  const cases = [
    ['1.5 倍超时阈值', '1.5 倍超时阈值'],
    ['方案 1.5 倍重试', '方案 1.5 倍重试'],
    ['Option 2.0 rollout', 'Option 2.0 rollout'],
    ['1:30 前回滚', '1:30 前回滚'],
    ['1.先复述', '先复述'],
    ['2. 3 个指标', '3 个指标'],
    ['方案 2：3D 模型质检', '3D 模型质检'],
    ['【3】查日志', '查日志'],
  ];
  // sanitizeAdvisorResult caps suggestion count, so check each label on its own.
  for (const [input, expected] of cases) {
    const one = sanitizeAdvisorResult({ action: 'stuck', diagnosis: 'ok', suggestions: [{ label: input, text: 't' }] }, { action: 'stuck' });
    assert.equal(one.suggestions[0].label, expected, `label ${input}`);
  }
  const fnSrc = (rel) => {
    const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', rel), 'utf8').replace(/\r\n/g, '\n');
    const m = /function stripLeadingSuggestionPrefix\(raw\) \{[\s\S]*?\n\s*return s;\n\s*\}/.exec(src);
    assert.ok(m, `stripLeadingSuggestionPrefix found in ${rel}`);
    return m[0].split('\n').map((l) => l.trim()).join('\n');
  };
  const base = fnSrc('src/prompts.mjs');
  assert.equal(fnSrc('pro.mira/functions.js'), base, 'functions.js copy matches src/prompts.mjs');
  assert.equal(fnSrc('pro.mira/ui/panel.js'), base, 'panel.js copy matches src/prompts.mjs');
});

await testAsync('v0.7.2: Web Chrome UA reuses local helper engine with manual target picker and native fillComposer while isolating Desktop focus & composer', async () => {
  const filled = [];
  const h = await createPanelHarness({
    hb: { seq: 42, at: Date.now(), v: '0.7.7' },
    context: {
      kind: 'dm',
      title: '会议梳理与PPT助手',
      targetId: 'dm-ppt',
      draftText: 'desktop draft',
      contextCount: 5,
    },
    targets: {
      capturedAt: Date.now(),
      targets: [
        {
          kind: 'dm',
          targetId: 'dm-ppt',
          title: '会议梳理与PPT助手',
          peerUid: 'ai-ppt',
          assistantId: 'ppt',
          assistantName: '会议梳理与PPT助手',
          agent: 'antigravity',
          inheritedModel: { key: 'antigravity::gemini-4-neon', agent: 'antigravity', modelId: 'gemini-4-neon', label: 'gemini 4 neon', sourceLabel: '会议梳理与PPT助手 模型' },
        },
        {
          kind: 'dm',
          targetId: 'dm-ai-codex',
          title: '官定-Codex',
          peerUid: 'ai-codex',
          assistantId: 'codex',
          assistantName: '官定-Codex',
          agent: 'codex',
          inheritedModel: { key: 'codex::gpt-5.4', agent: 'codex', modelId: 'gpt-5.4', label: 'GPT-5.4', sourceLabel: '官定-Codex 模型' },
        },
      ],
    },
    fillComposer: async (text, opts) => {
      filled.push({ text, mode: opts && opts.mode });
      return { ok: true };
    },
    onHelperCall: (op, args) => {
      if (op === 'runAdvisor') {
        return {
          ok: true,
          data: {
            id: 'res-web-polish',
            action: 'polish',
            original: args.draft,
            rewritten: '网页端改写后的清晰提问',
            changes: ['明确范围'],
            execution: {
              bindingKind: args.expectedBinding.kind,
              bindingTargetId: args.expectedBinding.targetId,
              bindingTitle: args.expectedBinding.title,
            },
          },
        };
      }
      return { ok: true, data: {} };
    },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });
  try {
    // Initially does NOT bind to Desktop's 会议梳理与PPT助手
    assert.equal(h.getEl('helperPill').textContent, '网页在线');
    assert.equal(h.getEl('helperPill').className, 'status-dot status-online');
    assert.match(h.getEl('bindText').textContent, /点此选择当前对话/);
    assert.doesNotMatch(h.getEl('bindText').textContent, /会议梳理与PPT助手/);
    assert.equal(h.getEl('draftBox').value, '');
    assert.equal(h.statuses.length, 0, 'Web tab must not overwrite shared host status badge');
    assert.equal(h.getEl('offlineBar').classList.contains('hidden'), true);
    assert.equal(h.getEl('btnReadDraft').classList.contains('hidden'), true);
    assert.equal(h.getEl('btnWebTargetTrigger').classList.contains('hidden'), false);

    // Desktop latest.result must not trigger a misleading cross-session notice on Web
    h.store.set('latest.result', {
      id: 'res-desktop-dm',
      action: 'stuck',
      diagnosis: '桌面端结果',
      suggestions: [],
      execution: { bindingKind: 'dm', bindingTargetId: 'dm-ppt', bindingTitle: '会议梳理与PPT助手' },
    });
    await h.poll();
    assert.equal(h.getEl('crossSessionBar').classList.contains('hidden'), true);

    // Open web target picker and select dm · 官定-Codex
    h.getEl('btnWebTargetTrigger').dispatch('click');
    assert.equal(h.getEl('webTargetMenu').classList.contains('hidden'), false);
    h.getEl('btnTargetDm').dispatch('click');
    const opts = h.getEl('webTargetOptions').querySelectorAll('[data-web-target-key]');
    const codexOpt = opts.find((b) => b.dataset.webTargetKey === 'dm:dm-ai-codex');
    assert.ok(codexOpt, '官定-Codex option must be listed in webTargetOptions');
    codexOpt.dispatch('click');

    assert.match(h.getEl('bindText').textContent, /私聊 · 官定-Codex/);
    assert.equal(h.getEl('auditBtnLabel').textContent, '该 Bot 规则瘦身建议');

    // Run polish -> sends expectedBinding.targetId='dm-ai-codex' with respectEmptyDraft=true
    h.getEl('draftBox').value = '帮我看看这个报错';
    h.getEl('draftBox').dispatch('input');
    h.getEl('btnPolish').dispatch('click');
    await h.flush(40);

    const runCall = h.calls.find((c) => c.op === 'runAdvisor');
    assert.ok(runCall, 'Web online mode calls runAdvisor on local helper');
    assert.equal(runCall.args.expectedBinding.targetId, 'dm-ai-codex');
    assert.equal(runCall.args.expectedBinding.assistantId, 'codex');
    assert.equal(runCall.args.respectEmptyDraft, true);
    assert.equal(runCall.args.strictBinding, true, 'Web Chrome UA must send strictBinding: true');

    // Replace uses native space.ui.fillComposer and NEVER calls Desktop replaceDraft or readDraft
    const btnReplace = h.getEl('btnApplyReplace');
    assert.ok(btnReplace, 'btnApplyReplace should render when native fillComposer is available');
    btnReplace.dispatch('click');
    await h.flush(30);
    assert.deepEqual(filled, [{ text: '网页端改写后的清晰提问', mode: 'replace' }]);
    assert.equal(
      h.calls.some((c) => ['readDraft', 'replaceDraft', 'insertDraft'].includes(c.op)),
      false,
      'Web surface must NEVER call Desktop composer RPCs',
    );
    assert.equal(h.statuses.length, 0);
  } finally {
    h.dispose();
  }
});

await testAsync('v0.7.2: Web Safari UA without helper beside bound Work Session uses sdk basic mode', async () => {
  const sent = [];
  const h = await createPanelHarness({
    hb: null,
    context: {
      kind: 'dm',
      title: '会议梳理与PPT助手',
      targetId: 'dm-ppt',
      draftText: 'desktop draft',
      contextCount: 4,
    },
    sessionSdk: {
      bound: () => true,
      info: async () => ({ sessionKey: 'codex:web-s1', title: '网页工作会话', agent: 'codex' }),
      send: async (promptId, draft) => {
        sent.push({ promptId, draft });
      },
    },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15',
  });
  try {
    assert.equal(h.getEl('helperPill').textContent, '网页基础');
    assert.equal(h.getEl('helperPill').className, 'status-dot status-basic');
    assert.match(h.getEl('bindText').textContent, /网页工作会话/);
    assert.doesNotMatch(h.getEl('bindText').textContent, /会议梳理与PPT助手/);
    assert.equal(h.getEl('draftBox').value, '');
    assert.equal(h.statuses.length, 0);

    h.getEl('draftBox').value = '请帮我润色这句话';
    h.getEl('draftBox').dispatch('input');
    h.getEl('btnPolish').dispatch('click');
    await h.flush(30);
    assert.deepEqual(sent, [{ promptId: 'polish', draft: '请帮我润色这句话' }]);
    assert.equal(h.calls.length, 0);
  } finally {
    h.dispose();
  }
});

await testAsync('v0.7.2: Mira Desktop Electron UA stays online, binds to helper context, mirrors draft, and uses Desktop replaceDraft', async () => {
  const h = await createPanelHarness({
    hb: { seq: 9, at: Date.now(), v: '0.7.7' },
    context: {
      kind: 'dm',
      title: '会议梳理与PPT助手',
      targetId: 'dm-ppt',
      draftText: 'desktop draft',
      contextCount: 5,
    },
    onHelperCall: (op, args) => {
      if (op === 'runAdvisor') {
        return {
          ok: true,
          data: {
            id: 'res-desk-polish',
            action: 'polish',
            original: 'desktop draft',
            rewritten: '桌面端改写稿',
            changes: ['清晰'],
            execution: { bindingKind: 'dm', bindingTargetId: 'dm-ppt', bindingTitle: '会议梳理与PPT助手' },
          },
        };
      }
      if (op === 'replaceDraft') {
        return { ok: true, data: { ok: true, where: '私聊输入框', previous: 'desktop draft', current: args.text } };
      }
      return { ok: true, data: {} };
    },
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) @mirasim/desktop/0.0.912 Chrome/134.0.0.0 Electron/45.4.1 Safari/537.36',
  });
  try {
    assert.equal(h.getEl('helperPill').textContent, '在线');
    assert.equal(h.getEl('helperPill').className, 'status-dot status-online');
    assert.match(h.getEl('bindText').textContent, /会议梳理与PPT助手/);
    assert.equal(h.getEl('draftBox').value, 'desktop draft');
    assert.ok(h.statuses.length > 0);
    h.getEl('btnPolish').dispatch('click');
    await h.flush(40);
    const deskRunCall = h.calls.find((c) => c.op === 'runAdvisor');
    assert.ok(deskRunCall, 'Desktop Electron UA calls runAdvisor');
    assert.equal(deskRunCall.args.strictBinding, false, 'Desktop Electron UA must send strictBinding: false');
    h.getEl('btnApplyReplace').dispatch('click');
    await h.flush(40);
    assert.equal(h.calls.filter((c) => c.op === 'replaceDraft').length, 1);
  } finally {
    h.dispose();
  }
});

await testAsync('v0.7.3: listAvailableTargets sorts rooms & sessions by lastActiveAt desc using last.ts and handed.ts', async () => {
  const fakeHost = {
    async request(frame) {
      if (frame.type === 'chatOpen') {
        return {
          ok: true,
          me: { uid: 'usr_1' },
          rooms: [
            { id: 'dm-alpha', kind: 'dm', members: ['usr_1', 'ai-alpha'], lastSeq: 90, last: { ts: '2026-12-20T08:00:00Z' } },
            { id: 'dm-zeta', kind: 'dm', members: ['usr_1', 'ai-zeta'], lastSeq: 5, last: { ts: '2026-12-21T07:30:00Z' } },
            { id: 'dm-mid', kind: 'dm', members: ['usr_1', 'ai-mid'], lastSeq: 40, last: { ts: '2026-12-20T10:00:00Z' }, handed: { ts: '2026-12-21T07:45:00Z' } },
            { id: 'g-aaa', kind: 'group', title: 'Alpha群', lastSeq: 200, last: { ts: '2026-12-19T12:00:00Z' } },
            { id: 'g-zzz', kind: 'group', title: 'Zeta群', lastSeq: 12, last: { ts: '2026-12-21T06:00:00Z' } },
          ],
          assistants: [
            { id: 'alpha', uid: 'ai-alpha', name: 'Alpha Bot', agent: 'codex', model: 'gpt-5.4' },
            { id: 'zeta', uid: 'ai-zeta', name: 'Zeta Bot', agent: 'codex', model: 'gpt-5.4' },
            { id: 'mid', uid: 'ai-mid', name: 'Mid Bot', agent: 'antigravity', model: 'gemini-4-neon' },
          ],
          people: [{ uid: 'usr_1', name: 'Alice' }],
        };
      }
      if (frame.type === 'listSessions') {
        return {
          sessions: [
            { sessionKey: 'codex:old', title: '旧会话', agent: 'codex', updatedAt: 1700000000000 },
            { sessionKey: 'codex:newest', title: '最新会话', agent: 'codex', updatedAt: 1790000000000 },
            { sessionKey: 'claude:mid', title: '中间会话', agent: 'claude', createdAt: 1750000000000 },
          ],
        };
      }
      return {};
    },
  };
  const reader = createContextReader(fakeHost, () => {});
  const res = await reader.listAvailableTargets(null);
  const dms = res.targets.filter((t) => t.kind === 'dm');
  const grps = res.targets.filter((t) => t.kind === 'group');
  const sess = res.targets.filter((t) => t.kind === 'session');
  assert.deepEqual(dms.map((t) => t.targetId), ['dm-mid', 'dm-zeta', 'dm-alpha']);
  assert.equal(dms[0].lastActiveAt, Date.parse('2026-12-21T07:45:00Z'));
  assert.deepEqual(grps.map((t) => t.targetId), ['g-zzz', 'g-aaa']);
  assert.deepEqual(sess.map((t) => t.targetId), ['codex:newest', 'claude:mid', 'codex:old']);
  assert.equal(sess[0].lastActiveAt, 1790000000000);
});

await testAsync('v0.7.3: Web Chrome UA renders top-5 #webQuickBar, 1-click switches binding, supports pin to front, and Desktop hides #webQuickBar', async () => {
  const mkTarget = (kind, id, title, ts) => ({
    kind,
    targetId: id,
    title,
    lastSeq: 1,
    lastActiveAt: ts,
  });
  const sixTargets = {
    capturedAt: Date.now(),
    targets: [
      mkTarget('dm', 'dm-old', '最老私聊', 1000),
      mkTarget('dm', 'dm-r2', '次新私聊', 5000),
      mkTarget('group', 'g-r1', '最热群聊', 6000),
      mkTarget('dm', 'dm-r3', '第三私聊', 4000),
      mkTarget('session', 'codex:r4', '第四会话', 3000),
      mkTarget('group', 'g-r5', '第五群聊', 2000),
    ],
  };

  const hWeb = await createPanelHarness({
    hb: { seq: 50, at: Date.now(), v: '0.7.7' },
    targets: sixTargets,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  });
  try {
    const quickBar = hWeb.getEl('webQuickBar');
    assert.equal(quickBar.classList.contains('hidden'), false, 'Web Chrome UA shows #webQuickBar');
    const chips = quickBar.querySelectorAll('[data-web-quick-key]');
    assert.equal(chips.length, 5, '#webQuickBar renders top 5 targets');
    assert.deepEqual(
      chips.map((c) => c.dataset.webQuickKey),
      ['group:g-r1', 'dm:dm-r2', 'dm:dm-r3', 'session:codex:r4', 'group:g-r5'],
    );

    // 1-click quick chip immediately switches effectiveBinding()
    chips[1].dispatch('click');
    assert.match(hWeb.getEl('bindText').textContent, /私聊 · 次新私聊/);
    const updatedChips = quickBar.querySelectorAll('[data-web-quick-key]');
    assert.equal(updatedChips[1].classList.contains('is-active'), true);

    // Open menu and pin the oldest room (dm-old) -> moves to front of #webQuickBar with ★
    hWeb.getEl('btnWebTargetTrigger').dispatch('click');
    assert.doesNotMatch(hWeb.getEl('webTargetOptions').innerHTML, /最热群聊|第四会话/);
    hWeb.getEl('btnTargetGroup').dispatch('click');
    assert.match(hWeb.getEl('webTargetOptions').innerHTML, /最热群聊/);
    assert.doesNotMatch(hWeb.getEl('webTargetOptions').innerHTML, /次新私聊|第四会话/);
    hWeb.getEl('btnTargetSession').dispatch('click');
    assert.match(hWeb.getEl('webTargetOptions').innerHTML, /第四会话/);
    assert.doesNotMatch(hWeb.getEl('webTargetOptions').innerHTML, /最热群聊|次新私聊/);
    hWeb.getEl('btnTargetDm').dispatch('click');
    const pinBtns = hWeb.getEl('webTargetOptions').querySelectorAll('[data-web-pin]');
    const oldPinBtn = pinBtns.find((b) => b.dataset.webPin === 'dm:dm-old');
    assert.ok(oldPinBtn, 'dm-old pin button exists');
    oldPinBtn.dispatch('click');
    assert.equal(hWeb.getEl('webTargetMenu').classList.contains('hidden'), false, 'pinning keeps menu open');

    const pinnedChips = quickBar.querySelectorAll('[data-web-quick-key]');
    assert.equal(pinnedChips.length, 5);
    assert.equal(pinnedChips[0].dataset.webQuickKey, 'dm:dm-old', 'pinned room moves to front of #webQuickBar');
    assert.match(pinnedChips[0].textContent, /★/);
  } finally {
    hWeb.dispose();
  }

  // Desktop Electron UA keeps #webQuickBar hidden
  const hDesk = await createPanelHarness({
    hb: { seq: 51, at: Date.now(), v: '0.7.7' },
    targets: sixTargets,
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) @mirasim/desktop/0.0.912 Chrome/134.0.0.0 Electron/45.4.1 Safari/537.36',
  });
  try {
    assert.equal(hDesk.getEl('webQuickBar').classList.contains('hidden'), true, 'Desktop Electron UA keeps #webQuickBar hidden');
  } finally {
    hDesk.dispose();
  }
});

await testAsync('v0.7.4: strictBinding=true with empty expectedBinding skips Desktop detectActiveContext & history and never leaks Desktop room', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-strict-empty-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    let detectCalls = 0;
    let historyCalls = 0;
    const fake = makeProtocolFakeHost({
      replyText: JSON.stringify({ original: '纯草稿', rewritten: '纯草稿改写', changes: ['更明确'], note: '' }),
    });
    const ctxReader = {
      async detectActiveContext() {
        detectCalls += 1;
        return {
          kind: 'dm',
          targetId: 'dm-ai-matrix',
          title: 'Mira Bot',
          workdir: '',
          draftText: '桌面端残留草稿',
          inheritedModel: null,
        };
      },
      async fetchActiveContextHistory(ctx) {
        historyCalls += 1;
        return {
          kind: ctx.kind,
          targetId: ctx.targetId,
          title: ctx.title,
          messageCount: 3,
          contextText: '[#1 Alice] 桌面端不应泄露的私聊记录',
        };
      },
    };
    const runner = createModelRunner(fake.host, () => {}, ctxReader);
    const res = await runner.runAdvisor({
      action: 'polish',
      draft: '纯草稿',
      respectEmptyDraft: true,
      strictBinding: true,
      expectedBinding: { kind: 'none', targetId: '', title: '' },
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
    });
    assert.equal(detectCalls, 0, 'strictBinding=true must skip detectActiveContext completely');
    assert.equal(historyCalls, 0, 'strictBinding=true with empty expectedBinding must not fetch history');
    assert.equal(res.execution.contextMessageCount, 0);
    assert.equal(res.execution.bindingKind, 'none');
    assert.equal(res.execution.bindingTargetId, '');
    const promptFrame = fake.sent.find((f) => f.type === 'prompt');
    assert.ok(promptFrame);
    assert.doesNotMatch(promptFrame.prompt, /桌面端不应泄露的私聊记录/);
    assert.doesNotMatch(promptFrame.prompt, /Mira Bot/);
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

await testAsync('v0.7.4: strictBinding=true with explicit expectedBinding skips detectActiveContext and fetches history strictly for Room A', async () => {
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), 'poteto-strict-pinned-'));
  const origHome = process.env.HOME;
  try {
    process.env.HOME = tmpHome;
    let detectCalls = 0;
    const historyTargets = [];
    const fake = makeProtocolFakeHost({
      replyText: JSON.stringify({ original: '看看报错', rewritten: '请定位 Codex 私聊里的报错', changes: ['结合上文'], note: '' }),
    });
    const ctxReader = {
      async detectActiveContext() {
        detectCalls += 1;
        return {
          kind: 'dm',
          targetId: 'dm-ai-matrix',
          title: 'Mira Bot',
          workdir: '',
          draftText: '桌面端 Mira Bot 草稿',
          inheritedModel: null,
        };
      },
      async fetchActiveContextHistory(ctx) {
        historyTargets.push({ kind: ctx.kind, targetId: ctx.targetId, title: ctx.title });
        return {
          kind: ctx.kind,
          targetId: ctx.targetId,
          title: ctx.title,
          messageCount: 2,
          contextText: `[#1 Alice] ${ctx.title} 专属上文`,
        };
      },
    };
    const runner = createModelRunner(fake.host, () => {}, ctxReader);
    const res = await runner.runAdvisor({
      action: 'polish',
      draft: '看看报错',
      respectEmptyDraft: true,
      strictBinding: true,
      expectedBinding: {
        kind: 'dm',
        targetId: 'dm-ai-codex',
        title: '官定-Codex',
        workdir: '',
        peerUid: 'ai-codex',
        assistantId: 'codex',
        assistantName: '官定-Codex',
        agent: 'codex',
      },
      agent: 'antigravity',
      model: 'gemini-4-neon',
      includeContext: true,
    });
    assert.equal(detectCalls, 0, 'strictBinding=true must skip detectActiveContext completely');
    assert.equal(historyTargets.length, 1);
    assert.equal(historyTargets[0].targetId, 'dm-ai-codex');
    assert.equal(res.execution.bindingTargetId, 'dm-ai-codex');
    assert.equal(res.execution.bindingKind, 'dm');
    assert.equal(res.execution.contextMessageCount, 2);
    const promptFrame = fake.sent.find((f) => f.type === 'prompt');
    assert.ok(promptFrame);
    assert.match(promptFrame.prompt, /官定-Codex 专属上文/);
    assert.doesNotMatch(promptFrame.prompt, /Mira Bot/);
  } finally {
    if (origHome === undefined) delete process.env.HOME;
    else process.env.HOME = origHome;
    fs.rmSync(tmpHome, { recursive: true, force: true });
  }
});

test('Linux startup uses XDG config paths and quotes Unicode, spaces, and shell metacharacters', () => {
  const data = "/home/test/参谋 ' $ %";
  const launcher = data + '/app/start-helper.sh';
  const built = buildLinuxLaunchers({
    runtime: '/usr/bin/node', electron: false, script: data + '/app/helper/advisor-helper.mjs',
    data, launcher, miraHome: '/home/test/.mirasim',
  });
  assert.equal(linuxStartupFiles({ env: { XDG_CONFIG_HOME: '/test/config' } }).desktop,
    '/test/config/autostart/pro.poteto-advisor.helper.desktop');
  assert.equal(linuxStartupFiles({ env: { XDG_CONFIG_HOME: 'relative' }, home: '/home/test' }).enabled,
    '/home/test/.config/systemd/user/default.target.wants/pro.poteto-advisor.helper.service');
  assert.ok(built.launcher.includes("参谋 '\\'' $ %"));
  assert.ok(built.unit.includes('ExecStart=:/bin/sh "/home/test/参谋 \' $ %%/app/start-helper.sh"'));
  assert.ok(built.desktop.includes('%%/app/start-helper.sh'));
});

test('Linux runtime validates WebSocket-capable Node and rejects a bad explicit Mira binary', () => {
  assert.deepEqual(findLinuxRuntime({ env: {}, execPath: process.execPath }), {
    runtime: process.execPath, electron: false,
  });
  assert.throws(() => findLinuxRuntime({ env: { POTETO_ADVISOR_MIRA_BIN: './missing-runtime-for-test' } }), /Node.js 22/);
});

await testAsync('Mobile host marker uses the native session and ignores desktop results and clipboard focus', async () => {
  const requests = [];
  const fills = [];
  const h = await createPanelHarness({
    hostPlatform: 'phone',
    hb: { seq: 1, at: Date.now() - 60_000, v: '0.7.7' },
    userAgent: 'Chrome/131.0 Electron/35.0',
    sessionSdk: {
      bound: () => true,
      info: async () => ({ sessionKey: 'test:mobile', title: '验收工作会话' }),
      send: async (...args) => requests.push(args),
    },
    fillComposer: async (...args) => fills.push(args),
    clipboard: { writeText: async () => { throw new Error('blocked'); } },
    execCommand: () => assert.fail('touch mode must not use the focus-stealing copy fallback'),
  });
  try {
    assert.equal(h.getEl('helperPill').textContent, '手机基础');
    assert.match(h.getEl('bindText').textContent, /验收工作会话/);
    h.getEl('btnStuck').dispatch('click');
    await h.flush();
    assert.equal(requests[0][0], 'stuck');
    assert.equal(h.calls.length, 0);
    h.store.set('latest.result', {
      id: 'desktop', action: 'stuck', at: Date.now(), diagnosis: '其他窗口的诊断',
      execution: { channel: 'direct' },
    });
    await h.poll();
    assert.doesNotMatch(h.getEl('resultArea').innerHTML, /其他窗口的诊断/);
    h.store.set('latest.result', {
      id: 'mobile', action: 'stuck', at: Date.now(), diagnosis: '当前会话诊断',
      execution: { channel: 'session' },
      suggestions: [{ text: '如何验收？' }],
    });
    await h.poll();
    h.getEl('resultArea').querySelectorAll('[data-insert]')[0].dispatch('click');
    await h.flush();
    assert.equal(fills[0][0], '如何验收？');
    assert.equal(fills[0][1].mode, 'append');
    h.getEl('manualCopyText').focus = () => assert.fail('touch mode must not focus the textarea');
    h.getEl('resultArea').querySelectorAll('[data-copy-sug]')[0].dispatch('click');
    await h.flush();
    assert.equal(h.getEl('manualCopyText').value, '如何验收？');
    assert.match(h.getEl('manualCopyHint').textContent, /长按/);
  } finally {
    h.dispose();
  }
});

await testAsync('Phone relay keeps desktop context and composer isolated and falls back to the native Work Session', async () => {
  let currentTime = Date.now();
  let leaveRunPending = false;
  const sends = [];
  const fills = [];
  const work = { kind: 'session', targetId: 'test:active', title: '当前工作会话', lastActiveAt: 1 };
  const room = { kind: 'group', targetId: 'g-demo', title: '示例群聊', lastActiveAt: 2 };
  const h = await createPanelHarness({
    hostPlatform: 'phone',
    now: () => currentTime,
    hb: { seq: 1, at: currentTime, v: '0.7.7', contextSelection: true },
    context: { kind: 'dm', targetId: 'dm-desktop', title: '桌面焦点', draftText: '桌面草稿' },
    targets: { targets: [work, room] },
    strategies: { strategies: [{ id: 'engineering', name: '工程风' }, { id: 'brief', name: '精简风' }] },
    prefs: { modelMode: 'custom', selectedModel: 'codex::example', selectedEffort: 'high', selectedStrategy: 'engineering' },
    catalog: {
      capturedAt: 1,
      models: [{ key: 'codex::example', agent: 'codex', modelId: 'example', label: '示例模型', efforts: ['low', 'high'] }],
    },
    sessionSdk: {
      bound: () => true,
      info: async () => ({ sessionKey: work.targetId, title: work.title }),
      send: async (...args) => sends.push(args),
    },
    fillComposer: async (...args) => fills.push(args),
    onHelperCall: (op, args) => {
      if (op === 'contextMessages') {
        return { ok: true, data: {
          ...args.binding,
          messages: Array.from({ length: 6 }, (_, i) => ({
            id: 'message-' + (i + 1), sequence: '#' + (i + 1),
            role: i % 2 ? '助手' : '用户', time: '10:30', preview: '上下文示例 ' + (i + 1),
          })),
        } };
      }
      if (op === 'listStrategies') return { ok: true, data: {} };
      assert.equal(op, 'runAdvisor', 'phone must use the explicit target relay only');
      if (leaveRunPending) return undefined;
      const { kind, targetId, title } = args.expectedBinding;
      return { ok: true, data: {
        id: args.clientReqId,
        action: args.action,
        diagnosis: '中继诊断',
        suggestions: [{ text: '如何查验结果？' }],
        execution: { channel: 'direct', clientSurface: 'phone', bindingKind: kind, bindingTargetId: targetId, bindingTitle: title },
      } };
    },
  });
  try {
    assert.equal(h.getEl('helperPill').textContent, '主机中继在线');
    assert.match(h.getEl('bindText').textContent, /当前工作会话/);
    assert.doesNotMatch(h.getEl('bindText').textContent, /桌面焦点/);
    assert.equal(h.getEl('draftBox').value, '');
    assert.equal(h.calls.length, 0);

    h.getEl('btnStrategyTrigger').dispatch('click');
    h.getEl('strategyOptions').querySelectorAll('[data-strategy-id]').find((b) => b.dataset.strategyId === 'brief').dispatch('click');
    assert.equal(h.getEl('strategyCurrentName').textContent, '精简风');
    h.getEl('btnCtxLimit').dispatch('click');
    h.getEl('btnContextSelected').dispatch('click');
    await h.flush();
    assert.equal(h.calls.find((call) => call.op === 'contextMessages').args.binding.targetId, work.targetId);
    const messages = h.getEl('ctxMessages').querySelectorAll('[data-message-id]');
    assert.equal(messages.length, 6);
    h.getEl('btnSelectAllContext').dispatch('click');
    assert.ok(messages.every((node) => node.checked));
    h.getEl('btnSelectRecentContext').dispatch('click');
    assert.equal(messages[0].checked, false);
    assert.equal(messages[5].checked, true);
    h.getEl('btnClearContext').dispatch('click');
    assert.ok(messages.every((node) => !node.checked));
    for (const node of [messages[1], messages[4]]) {
      node.checked = true;
      node.dispatch('change');
    }
    assert.match(h.getEl('ctxMessageStatus').textContent, /已选 2 条/);
    h.getEl('btnUseSelection').dispatch('click');
    h.getEl('btnStuck').dispatch('click');
    await h.flush();
    const call = h.calls.find((c) => c.op === 'runAdvisor');
    assert.equal(call.args.clientSurface, 'phone');
    assert.equal(call.args.strictBinding, true);
    assert.equal(call.args.respectEmptyDraft, true);
    assert.equal(call.args.expectedBinding.targetId, work.targetId);
    assert.equal(call.args.contextMode, 'selected');
    assert.deepEqual(Array.from(call.args.contextMessageIds), ['message-2', 'message-5']);
    assert.equal(call.args.strategy, 'brief');
    assert.equal(call.args.model, 'example');
    assert.equal(call.args.effort, 'high');
    assert.equal(sends.length, 0);
    h.getEl('resultArea').querySelectorAll('[data-insert]')[0].dispatch('click');
    await h.flush();
    assert.equal(fills[0][0], '如何查验结果？');

    assert.equal(h.getEl('webQuickBar').classList.contains('hidden'), true);
    h.getEl('btnWebTargetTrigger').dispatch('click');
    assert.match(h.getEl('webTargetOptions').innerHTML, /当前工作会话/);
    assert.doesNotMatch(h.getEl('webTargetOptions').innerHTML, /示例群聊/);
    h.getEl('btnTargetGroup').dispatch('click');
    const roomOption = h.getEl('webTargetOptions').querySelectorAll('[data-web-target-key]').find((b) => b.dataset.webTargetKey === 'group:g-demo');
    roomOption.dispatch('click');
    assert.match(h.getEl('bindText').textContent, /示例群聊/);
    assert.equal(h.getEl('ctxToggleLabel').textContent, '最近 10 条');
    assert.equal(h.getEl('ctxSourceLabel').textContent, '群聊 · 示例群聊');
    h.getEl('draftBox').value = '群聊草稿';
    h.getEl('draftBox').dispatch('input');
    h.getEl('btnStuck').dispatch('click');
    await h.flush();
    assert.equal(h.getEl('resultArea').querySelectorAll('[data-insert]').length, 0, 'room result cannot fill the open Work Session');
    leaveRunPending = true;
    h.getEl('btnStuck').dispatch('click');
    await h.flush();
    currentTime += 41_000;
    await h.poll();
    assert.equal(h.getEl('helperPill').textContent, '手机基础');
    assert.match(h.getEl('bindText').textContent, /当前工作会话/);
    assert.equal(h.getEl('errorWrap').classList.contains('hidden'), true);
    assert.equal(sends.length, 0, 'an interrupted relay is never automatically submitted a second time');
    h.getEl('btnStuck').dispatch('click');
    await h.flush();
    assert.equal(sends[0][0], 'stuck');
    assert.notEqual(sends[0][1], '群聊草稿');

    h.store.set('helper.hb', { seq: 2, at: currentTime, v: '0.7.7', contextSelection: true });
    await h.poll();
    assert.equal(h.getEl('helperPill').textContent, '主机中继在线');
    assert.match(h.getEl('bindText').textContent, /示例群聊/);
    assert.equal(h.getEl('draftBox').value, '群聊草稿');
    assert.ok(h.calls.every((c) => !['activeContext', 'readDraft', 'insertDraft', 'replaceDraft'].includes(c.op)));
  } finally {
    h.dispose();
  }
});

await testAsync('All four context modes pass the exact ordered message content to the model', async () => {
  const messages = Array.from({ length: 55 }, (_, i) => ({
    kind: 'message', seq: i + 1, by: i % 2 ? 'ai-test' : 'test-user',
    ts: '2026-12-22T10:30:00+08:00', text: 'FIXTURE-MESSAGE-' + String(i + 1).padStart(2, '0'),
  }));
  const fake = makeProtocolFakeHost({ replyText: JSON.stringify({ diagnosis: 'ok', suggestions: [{ text: '继续' }] }) });
  const hostRequest = fake.host.request;
  const historyRequests = [];
  const chat = { kind: 'group', targetId: 'g-fixture', title: '示例群聊' };
  const session = { kind: 'session', targetId: 'codex:fixture', title: '示例工作会话' };
  fake.host.interact = () => assert.fail('remote history and runs must not inspect desktop focus');
  fake.host.request = async (frame, matcher, timeoutMs) => {
    if (frame.type === 'chatHistory') {
      historyRequests.push(frame);
      assert.equal(frame.room, chat.targetId);
      return { events: messages.slice(-frame.limit) };
    }
    if (frame.type === 'getHistory' && frame.sessionKey === session.targetId) {
      return { turns: [
        { taskId: 'turn-1', prompt: 'TURN-ONE-USER', text: 'TURN-ONE-ASSISTANT' },
        { taskId: 'turn-2', prompt: 'TURN-TWO-USER', text: 'TURN-TWO-ASSISTANT' },
      ] };
    }
    return hostRequest(frame, matcher, timeoutMs);
  };
  const reader = createContextReader(fake.host, () => {});
  const runner = createModelRunner(fake.host, () => {}, reader);
  const summary = await reader.listContextMessages(chat);
  assert.equal(summary.messages.length, 50);
  assert.equal(summary.messages[0].sequence, '#6');
  assert.equal(summary.messages[0].role, '助手');
  assert.equal(summary.messages[0].time, '10:30');
  assert.equal(summary.messages[0].preview, 'FIXTURE-MESSAGE-06');
  assert.ok(Buffer.byteLength(JSON.stringify(summary)) < 24_000);
  const base = {
    action: 'stuck', draft: '验收提问', agent: 'antigravity', model: 'gemini-4-neon',
    clientSurface: 'phone', expectedBinding: chat,
  };
  for (const [options, expected] of [
    [{ contextMode: 'recent', contextLimit: 2 }, [54, 55]],
    [{ contextMode: 'all', contextLimit: 2 }, Array.from({ length: 50 }, (_, i) => i + 6)],
    [{ contextMode: 'selected', contextMessageIds: [summary.messages[49].id, summary.messages[1].id] }, [7, 55]],
    [{ contextMode: 'draft' }, []],
  ]) {
    const before = historyRequests.length;
    const response = await runner.runAdvisor({ ...base, ...options });
    const actualPrompt = fake.sent.filter((frame) => frame.type === 'prompt').at(-1).prompt;
    const included = Array.from(actualPrompt.matchAll(/FIXTURE-MESSAGE-(\d\d)/g), (match) => Number(match[1]));
    assert.deepEqual(included, expected);
    assert.equal(response.execution.contextMessageCount, expected.length);
    if (!expected.length) assert.equal(historyRequests.length, before, 'draft mode must not request history');
  }

  const sessionSummary = await reader.listContextMessages(session);
  const selected = [sessionSummary.messages[0].id, sessionSummary.messages[3].id];
  const result = await runner.runAdvisor({ ...base, expectedBinding: session, contextMode: 'selected', contextMessageIds: selected });
  const sessionPrompt = fake.sent.filter((frame) => frame.type === 'prompt').at(-1).prompt;
  assert.deepEqual(sessionPrompt.match(/TURN-(?:ONE|TWO)-(?:USER|ASSISTANT)/g), ['TURN-ONE-USER', 'TURN-TWO-ASSISTANT']);
  assert.equal(result.execution.contextMessageCount, 2);
  const promptCount = fake.sent.filter((frame) => frame.type === 'prompt').length;
  messages[6].retracted = true;
  await assert.rejects(
    () => runner.runAdvisor({ ...base, contextMode: 'selected', contextMessageIds: [summary.messages[1].id] }),
    (error) => error.code === 'context_selection_changed',
  );
  await assert.rejects(
    () => runner.runAdvisor({ ...base, expectedBinding: session, contextMode: 'selected', contextMessageIds: [summary.messages[2].id] }),
    (error) => error.code === 'context_selection_changed',
  );
  assert.equal(fake.sent.filter((frame) => frame.type === 'prompt').length, promptCount);
});

console.log(`ALL ${passed} UNIT TESTS PASSED`);
