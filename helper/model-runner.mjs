// Model & quota discovery and real direct-run execution via Mira host protocol.
// Supports auto-inherited model (Work Session -> session model, Bot DM -> Bot model,
// Group/Channel -> Mira Bot model) and manual model/quota/effort override.
import { buildDirectPrompt, sanitizeAdvisorResult } from '../src/prompts.mjs';
import { collectAuditContext } from './audit-context.mjs';
import { resolvePromptCwd } from './config.mjs';
import { clampContextLimit, MAX_CONTEXT_LIMIT, normalizeContextMode } from './context-reader.mjs';
import { loadStrategy } from './strategy-loader.mjs';

const AGENT_META = [
  { id: 'antigravity', label: 'Antigravity' },
  { id: 'codex', label: 'Codex' },
  { id: 'claude', label: 'Claude Code' },
  { id: 'grok', label: 'Grok Build' },
];

const ACTION_TITLES = {
  stuck: '卡壳诊断',
  polish: '草稿优化',
  audit: '规则瘦身建议（只读）',
};

function formatQuotaWindow(windows) {
  if (!Array.isArray(windows) || !windows.length) return '';
  const parts = [];
  for (const w of windows.slice(0, 3)) {
    const rem = typeof w.remainingPercent === 'number' ? Math.round(w.remainingPercent) + '%' : null;
    const tag = [w.detail || w.pool, w.label].filter(Boolean).join(' ');
    if (rem) parts.push(`${tag ? tag + ' ' : ''}剩${rem}`);
  }
  return parts.join(' / ');
}

function summarizeAccount(accEntry) {
  if (!accEntry) return { signedIn: false, summary: '未检测到本地账号' };
  const accounts = Array.isArray(accEntry.accounts) ? accEntry.accounts : [];
  const active = accounts.find((a) => a.current) || accounts[0] || null;
  const signedIn = Boolean(accEntry.defaultSignedIn || (active && active.signedIn));
  const usage = (active && active.usage && active.usage.ok ? active.usage : null)
    || (accEntry.defaultUsage && accEntry.defaultUsage.ok ? accEntry.defaultUsage : null);
  const winStr = usage ? formatQuotaWindow(usage.windows) : '';
  const who = (active && (active.email || active.id)) || accEntry.defaultEmail || '';
  const summary = [
    signedIn ? '已登录' : '未登录',
    who ? who.split('@')[0] : '',
    winStr,
  ].filter(Boolean).join(' · ');
  return { signedIn, summary, hasUsage: !!winStr };
}

function extractJsonObject(text) {
  const raw = String(text || '').trim();
  if (!raw) return null;
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidates = [];
  if (fenced && fenced[1]) candidates.push(fenced[1].trim());
  const first = raw.indexOf('{');
  const last = raw.lastIndexOf('}');
  if (first !== -1 && last > first) candidates.push(raw.slice(first, last + 1));
  candidates.push(raw);
  for (const c of candidates) {
    try {
      const parsed = JSON.parse(c);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (_) { /* try next */ }
  }
  return null;
}

export function pickDefaultDirectModel(cat) {
  const list = (cat && Array.isArray(cat.models)) ? cat.models : [];
  if (!list.length) return null;
  const preferredKeys = [
    'antigravity::gemini-4-neon',
    'codex::gpt-5.4',
    'claude::claude-sonnet-4-6',
    'antigravity::gemini-3-flash',
    'antigravity::gemini-2.5-flash',
    'codex::gpt-5.4-mini',
  ];
  for (const k of preferredKeys) {
    const hit = list.find((m) => m.key === k);
    if (hit) return hit;
  }
  return list.find((m) => !m.isByok) || list[0];
}

export function resolveValidEffort(agent, modelId, requestedEffort, cat, isInherited) {
  const list = (cat && Array.isArray(cat.models)) ? cat.models : [];
  const hit = list.find((m) => m && m.agent === agent && m.modelId === modelId)
    || list.find((m) => m && m.modelId === modelId)
    || null;
  const allowed = hit && Array.isArray(hit.efforts) ? hit.efforts : [];
  if (!allowed.length) return '';
  // Keep advisor fast and responsive: cap very heavy inherited efforts (max/ultra) to medium if supported.
  let eff = String(requestedEffort || '').trim();
  if (isInherited && (eff === 'max' || eff === 'ultra' || eff === 'xhigh')) {
    if (allowed.includes('medium')) eff = 'medium';
    else if (allowed.includes('low')) eff = 'low';
  }
  if (eff && allowed.includes(eff)) return eff;
  if (allowed.includes('medium')) return 'medium';
  if (allowed.includes('low')) return 'low';
  return hit.defaultEffort || allowed[0] || '';
}

export function createModelRunner(host, log, contextReader = null) {
  let cachedCatalog = null;
  let cachedAgents = null;
  let cachedAgentsWs = null;

  // --- Direct-protocol execution with real abort support ---
  // Instead of black-boxing `mirasim ui-cli prompt` as a child process (where the sessionKey
  // only appears in stdout AFTER the turn settles — making mid-run abort impossible), we speak
  // the host protocol directly over the existing WebSocket:
  //   prompt frame → accepted{sessionKey, taskId} arrives the moment the turn starts
  //   stop frame   → genuinely interrupts the host-side generation ("Interrupted by user")
  // Every run is registered by clientReqId at the very start of runAdvisor so `abortRun`
  // can cancel it even during pre-prompt preparation, plus a TTL set for out-of-order aborts.
  const activeRuns = new Map();
  const abortedReqIds = new Map();
  const ABORTED_REQ_TTL_MS = 120000;
  const ABORT_CONFIRM_MS = 7000;

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function sweepRuns() {
    const now = Date.now();
    for (const [ref, rec] of activeRuns) {
      if (now - rec.startedAt > 600000) activeRuns.delete(ref);
    }
    for (const [reqKey, at] of abortedReqIds) {
      if (now - at > ABORTED_REQ_TTL_MS) abortedReqIds.delete(reqKey);
    }
  }

  function cleanupAdvisorSession(sessionKey, act) {
    if (!sessionKey) return;
    try {
      host.sendRaw({ type: 'renameSession', sessionKey, title: `🥔 土豆参谋 · ${ACTION_TITLES[act] || act}` });
      host.sendRaw({ type: 'setSessionArchived', sessionKey, archived: true });
    } catch (_) { /* ignore cleanup error */ }
  }

  function sendStopFrame(rec, tag) {
    if (!rec.sessionKey || rec.stopSentAt) return false;
    const frame = { type: 'stop', sessionKey: rec.sessionKey };
    if (rec.taskId) frame.taskId = rec.taskId;
    try {
      host.sendRaw(frame);
      rec.stopSentAt = Date.now();
      log(`中止指令已发送${tag ? `（${tag}）` : ''}：req=${rec.key} session=${rec.sessionKey} task=${rec.taskId || 'n/a'} frame=${JSON.stringify(frame)}`);
      return true;
    } catch (e) {
      log(`中止指令发送失败：req=${rec.key} err=${e.message || e}`);
      return false;
    }
  }

  if (typeof host.subscribe === 'function') {
    host.subscribe((m) => {
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'agents' && Array.isArray(m.agents)) {
        cachedAgents = m.agents;
        cachedAgentsWs = host.ws || true;
        return;
      }
      if (m.type === 'accepted' && typeof m.clientRef === 'string') {
        const rec = activeRuns.get(m.clientRef);
        if (rec && !rec.sessionKey) {
          rec.sessionKey = typeof m.sessionKey === 'string' ? m.sessionKey : '';
          rec.taskId = typeof m.taskId === 'string' ? m.taskId : '';
          rec.acceptedAt = Date.now();
          rec.state = 'running';
          if (rec.sessionKey) {
            try { host.sendRaw({ type: 'subscribe', sessionKey: rec.sessionKey }); } catch (_) { /* best effort */ }
          }
          if (rec.abortRequested) sendStopFrame(rec, 'accepted 后补发');
        }
      } else if (m.type === 'error' && typeof m.clientRef === 'string') {
        const rec = activeRuns.get(m.clientRef);
        if (rec && !rec.errorMsg) {
          rec.errorMsg = m.message || 'prompt rejected';
          rec.state = 'error';
        }
      }
    });
  }

  async function fetchTurnMeta(rec, timeoutMs = 6000) {
    try {
      const reqId = 'pa-th-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
      const boundedTimeout = Math.max(400, Math.min(6000, Number(timeoutMs) || 6000));
      const h = await host.request(
        { type: 'getHistory', reqId, sessionKey: rec.sessionKey, limit: 6 },
        (m) => (m.type === 'history' && m.reqId === reqId ? m : undefined),
        boundedTimeout,
      );
      const turns = h && Array.isArray(h.turns) ? h.turns : [];
      const turn = (rec.taskId && turns.find((t) => t && t.taskId === rec.taskId)) || turns[turns.length - 1] || null;
      return { turn, history: h };
    } catch (_) {
      return { turn: null, history: null };
    }
  }

  async function waitForSettle(rec, budgetMs) {
    const started = Date.now();
    for (;;) {
      if (rec.errorMsg && !rec.sessionKey) return { settled: false, fatal: rec.errorMsg };
      if (rec.abortRequested && rec.sessionKey && !rec.stopSentAt) {
        sendStopFrame(rec, '断线补发');
      }
      if (rec.sessionKey) {
        const { turn, history } = await fetchTurnMeta(rec);
        if (turn && turn.phase === 'done') {
          const aborted = rec.abortRequested || /interrupted by user/i.test(String(turn.error || ''));
          return { settled: true, turn, history, aborted };
        }
      }
      if (rec.abortRequested && rec.abortRequestedAt && Date.now() - rec.abortRequestedAt > 30000) {
        return { settled: true, turn: null, history: null, aborted: true, abortUnconfirmed: true };
      }
      if (Date.now() - started > budgetMs) return { settled: false, timeout: true };
      await sleep(900);
    }
  }

  async function abortRun({ clientReqId } = {}) {
    const key = String(clientReqId || '').trim();
    if (!key) return { ok: false, error: 'missing clientReqId' };
    sweepRuns();
    const rec = [...activeRuns.values()].find((r) => r.key === key);
    if (!rec) {
      abortedReqIds.set(key, Date.now());
      return { ok: true, found: false, note: '没有该请求对应的运行记录（已登记拦截以防乱序到达）' };
    }
    if (rec.abortRequested) {
      if (rec.sessionKey && !rec.stopSentAt) {
        sendStopFrame(rec, '重试补发');
      }
      return {
        ok: true,
        found: true,
        already: true,
        sessionKey: rec.sessionKey,
        stopSentAt: rec.stopSentAt,
        confirmed: Boolean(rec.abortConfirmed),
      };
    }
    rec.abortRequested = true;
    rec.abortRequestedAt = Date.now();
    if (!rec.promptSent) {
      rec.abortConfirmed = true;
      log(`中止请求已确认（发送前拦截）：req=${key} ref=${rec.clientRef}`);
      return { ok: true, found: true, beforePrompt: true, confirmed: true };
    }
    if (!rec.sessionKey) {
      log(`中止请求已登记（等待 accepted 后补发）：req=${key} ref=${rec.clientRef}`);
      return { ok: true, found: true, pendingAccept: true };
    }
    sendStopFrame(rec, '用户点击停止等待');
    const deadline = Date.now() + ABORT_CONFIRM_MS;
    let proof = null;
    while (Date.now() < deadline) {
      if (rec.sessionKey && !rec.stopSentAt) {
        sendStopFrame(rec, '重试补发');
      }
      const remaining = deadline - Date.now();
      if (remaining <= 0) break;
      const { turn } = await fetchTurnMeta(rec, Math.min(3500, remaining));
      if (turn && turn.phase === 'done') {
        proof = {
          phase: turn.phase,
          error: String(turn.error || ''),
          incomplete: turn.incomplete === true,
          textLen: String(turn.text || '').length,
        };
        rec.abortConfirmed = true;
        log(`中止确认：req=${key} session=${rec.sessionKey} turn=${turn.taskId || rec.taskId || 'n/a'} phase=${proof.phase} incomplete=${proof.incomplete} error=${proof.error || '(none)'} textLen=${proof.textLen}`);
        break;
      }
      const waitLeft = deadline - Date.now();
      if (waitLeft <= 0) break;
      await sleep(Math.min(600, waitLeft));
    }
    if (!proof) {
      log(`中止待确认：req=${key} session=${rec.sessionKey} 已发送 stop 帧，${Math.round(ABORT_CONFIRM_MS / 1000)}s 内未在历史中看到回合结束`);
    }
    return {
      ok: true,
      found: true,
      sessionKey: rec.sessionKey,
      taskId: rec.taskId,
      stopSentAt: rec.stopSentAt,
      confirmed: Boolean(rec.abortConfirmed),
      proof,
    };
  }

  function getCachedCatalog() {
    return cachedCatalog;
  }

  async function discoverOptions({ force = false } = {}) {
    if (cachedCatalog && !force && Date.now() - cachedCatalog.capturedAt < 20000) {
      return cachedCatalog;
    }

    const wsMarker = host.ws || true;
    const needReady = !Array.isArray(cachedAgents) || cachedAgentsWs !== wsMarker;
    const [initFrame, relayFrame, spaceCreditFrame, modelLayerFrame, accountFrames] = await Promise.all([
      needReady
        ? host.request({ type: 'ready' }, (m) => (m.type === 'init' ? m : undefined), 8000).catch(() => null)
        : Promise.resolve(null),
      host.request({ type: 'getRelay' }, (m) => (m.type === 'relay' ? m : undefined), 8000).catch(() => null),
      host.request({ type: 'getSpaceCredit', reqId: 'pa-sc-' + Date.now().toString(36) }, (m) => (m.type === 'spaceCredit' ? m : undefined), 5000).catch(() => null),
      host.request({ type: 'getModelLayer' }, (m) => (m.type === 'modelLayer' ? m : undefined), 8000).catch(() => null),
      host.collect({ type: 'listAccounts' }, (m) => m.type === 'accounts', { quietMs: 250, maxMs: 2000 }).catch(() => []),
    ]);

    if (initFrame && Array.isArray(initFrame.agents)) {
      cachedAgents = initFrame.agents;
      cachedAgentsWs = wsMarker;
    }

    const installedAgents = Array.isArray(cachedAgents)
      ? cachedAgents.filter((a) => a.installed && !a.hidden)
      : AGENT_META.map((a) => ({ id: a.id, label: a.label, installed: true }));

    const providersById = new Map();
    for (const p of (modelLayerFrame && modelLayerFrame.providers) || []) {
      providersById.set(p.id, p);
    }

    const accountsByAgent = {};
    for (const af of accountFrames || []) {
      if (af.agent) accountsByAgent[af.agent] = summarizeAccount(af);
    }

    const catalogs = await Promise.all(
      installedAgents.map((a) =>
        host.request({ type: 'getCatalog', agent: a.id }, (m) => (m.type === 'catalog' && m.agent === a.id ? m : undefined), 8000)
          .catch(() => null),
      ),
    );

    const models = [];
    const seen = new Set();
    for (let i = 0; i < installedAgents.length; i++) {
      const ag = installedAgents[i];
      const cat = catalogs[i];
      if (!cat || !Array.isArray(cat.models)) continue;
      const effList = Array.isArray(cat.effort) ? cat.effort.map((e) => e.id) : [];
      for (const m of cat.models) {
        if (!m || !m.id) continue;
        const provider = m.providerId ? providersById.get(m.providerId) : null;
        if (provider && provider.validation && provider.validation.state === 'invalid') continue;
        const key = `${ag.id}::${m.id}`;
        if (seen.has(key)) continue;
        seen.add(key);

        const isByok = String(m.id).startsWith('profile:');
        const byokBal = provider && provider.validation && provider.validation.balance
          ? `${provider.validation.balance.amount} ${provider.validation.balance.currency}`
          : '';
        const modelEfforts = (cat.effortByModel && Array.isArray(cat.effortByModel[m.id]))
          ? cat.effortByModel[m.id].map((e) => e.id)
          : effList;

        models.push({
          key,
          agent: ag.id,
          agentLabel: ag.label || ag.id,
          modelId: m.id,
          label: m.label || m.id,
          maker: m.maker || '',
          tier: m.tier || (isByok ? 'byok' : 'native'),
          isByok,
          providerName: m.providerName || (provider && provider.name) || '',
          byokBalance: byokBal,
          efforts: modelEfforts,
          defaultEffort: cat.defaultEffort || (modelEfforts.includes('medium') ? 'medium' : modelEfforts.includes('low') ? 'low' : modelEfforts[0] || ''),
        });
      }
    }

    const relay = (relayFrame && relayFrame.relay) || {};
    const relayWin = relay.usage && relay.usage.ok ? formatQuotaWindow(relay.usage.windows) : '';
    const relayConfigured = Boolean(relay.available && relay.configured);
    const relayMode = relay.mode === 'cloud' ? 'cloud' : 'local';

    const spaceCreditAvailable = Boolean(spaceCreditFrame && spaceCreditFrame.ok);
    const spaceCreditNote = spaceCreditAvailable
      ? '空间共享额度可用'
      : `当前空间未开通（${(spaceCreditFrame && spaceCreditFrame.reason) || 'not-available'}）`;

    const quotaSources = [
      {
        id: 'local',
        label: '本机自有账号 / BYOK',
        shortLabel: '自有账号',
        available: true,
        note: '走本机已登录账号或自有 API Key',
      },
      {
        id: 'cloud:personal',
        label: relayWin ? `Mira 平台个人额度（${relayWin}）` : 'Mira 平台个人额度',
        shortLabel: '平台额度',
        available: relayConfigured,
        note: relayConfigured
          ? `经 ${relay.host || 'relay.mirasim.ai'} 平台额度结算${relayWin ? ' · ' + relayWin : ''}`
          : '未登录 Mira 平台中转',
      },
      {
        id: 'cloud:space',
        label: spaceCreditAvailable ? '空间共享额度' : '空间共享额度（未开通）',
        shortLabel: '空间额度',
        available: spaceCreditAvailable,
        note: spaceCreditNote,
      },
      {
        id: 'default',
        label: `Mira 全局默认（${relayMode === 'cloud' ? '平台' : '自有'}）`,
        shortLabel: '全局默认',
        available: true,
        note: `跟随当前设置 relay.mode=${relayMode}`,
      },
    ];

    cachedCatalog = {
      ok: true,
      capturedAt: Date.now(),
      relayMode,
      relayHost: relay.host || 'relay.mirasim.ai',
      models,
      quotaSources,
      accountsByAgent,
    };
    log(`已刷新本机模型与额度目录：${models.length} 个模型，${quotaSources.filter((q) => q.available).length} 个可用额度来源`);
    return cachedCatalog;
  }

  function mapQuotaFlags(quotaSource) {
    if (quotaSource === 'local') return { route: 'local', routePay: null, spaceCreditOnly: false, label: '自有账号 / BYOK' };
    if (quotaSource === 'cloud:personal') return { route: 'cloud', routePay: 'personal', spaceCreditOnly: false, label: '平台个人额度' };
    if (quotaSource === 'cloud:space') return { route: 'cloud', routePay: 'space', spaceCreditOnly: true, label: '空间共享额度' };
    return { route: null, routePay: null, spaceCreditOnly: false, label: 'Mira 全局默认' };
  }

  async function runAdvisor({
    action,
    clientReqId = '',
    draft,
    agent,
    model,
    effort,
    quotaSource,
    sessionHint,
    includeContext = true,
    contextLimit = 10,
    contextMode,
    contextMessageIds,
    clientSurface,
    autoInherit = false,
    strategy = '',
    respectEmptyDraft = false,
    expectedBinding = null,
    strictBinding = false,
    _timeoutBudgetMs = 150000,
  }) {
    sweepRuns();
    const clientRef = 'poteto-run-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    const runKey = String(clientReqId || '').trim() || clientRef;
    const earlyAborted = Boolean(clientReqId && abortedReqIds.has(runKey));
    if (earlyAborted) abortedReqIds.delete(runKey);
    const rec = {
      key: runKey,
      clientRef,
      sessionKey: '',
      taskId: '',
      state: 'preparing',
      promptSent: false,
      abortRequested: earlyAborted,
      abortRequestedAt: earlyAborted ? Date.now() : 0,
      abortConfirmed: earlyAborted,
      startedAt: Date.now(),
      stopSentAt: 0,
    };
    activeRuns.set(clientRef, rec);

    const checkPrePromptAbort = (stage) => {
      if (!rec.abortRequested) return;
      rec.abortConfirmed = true;
      log(`直跑参谋已中止（发送前拦截·${stage}）：req=${rec.key} 未建会话未发 prompt`);
      throw Object.assign(new Error('已按你的要求中止本次生成'), { code: 'aborted' });
    };

    try {
      checkPrePromptAbort('entry');

      const act = ['stuck', 'polish', 'audit'].includes(action) ? action : 'stuck';
      const t0 = Date.now();
      const mode = normalizeContextMode(contextMode, includeContext);
      const wantContext = mode !== 'draft' && (act === 'stuck' || act === 'polish');
      strictBinding = strictBinding || clientSurface === 'phone' || clientSurface === 'web';

      const cat = cachedCatalog || await discoverOptions({ force: false }).catch(() => null);
      checkPrePromptAbort('after-catalog');

      let activeCtx = null;
      if (!strictBinding && contextReader && typeof contextReader.detectActiveContext === 'function') {
        activeCtx = await contextReader.detectActiveContext(sessionHint, cat).catch(() => null);
      }
      checkPrePromptAbort('after-context');

      // Without a session ID the panel routes results by title. Its background
      // probe has no SDK hint, so keep the title captured when the user clicked.
      if (expectedBinding?.kind === 'session' && !expectedBinding.targetId && expectedBinding.title
          && activeCtx?.kind === 'session' && !activeCtx.targetId) {
        activeCtx = { ...activeCtx, title: expectedBinding.title };
      }

      const hasExpectedBinding = Boolean(expectedBinding && typeof expectedBinding === 'object' && expectedBinding.targetId);
      const bindingMatchesActive = !strictBinding && hasExpectedBinding && Boolean(
        activeCtx
        && activeCtx.targetId === expectedBinding.targetId
        && (!expectedBinding.kind || expectedBinding.kind === 'none' || activeCtx.kind === expectedBinding.kind),
      );
      // Use the snapshot binding when the user switched windows before/during execution so history, audit scope, and receipt stay attached to the original target.
      const targetCtx = hasExpectedBinding
        ? (bindingMatchesActive
            ? activeCtx
            : {
                kind: expectedBinding.kind || 'none',
                targetId: expectedBinding.targetId,
                title: expectedBinding.title || '',
                workdir: expectedBinding.workdir || '',
                peerUid: expectedBinding.peerUid || '',
                assistantId: expectedBinding.assistantId || '',
                assistantName: expectedBinding.assistantName || '',
                agent: expectedBinding.agent || '',
                draftText: '',
                inheritedModel: expectedBinding.inheritedModel || null,
              })
        : (strictBinding
            ? { kind: 'none', targetId: '', title: '', workdir: '', draftText: '', inheritedModel: null }
            : activeCtx);

      let targetAgent = String(agent || '').trim();
      let targetModel = String(model || '').trim();
      let targetEffort = String(effort || '').trim();
      let modelSourceLabel = '手动指定';
      let modelDisplayLabel = '';
      const isInherited = Boolean(autoInherit || !targetAgent || !targetModel);

      if (isInherited) {
        const inh = targetCtx && targetCtx.inheritedModel;
        if (inh && inh.agent && inh.modelId) {
          targetAgent = inh.agent;
          targetModel = inh.modelId;
          targetEffort = targetEffort || inh.effort || 'medium';
          modelSourceLabel = `继承 · ${inh.sourceLabel || '默认'}`;
          modelDisplayLabel = inh.label || inh.modelId;
        } else {
          const fb = pickDefaultDirectModel(cat);
          if (!fb) {
            throw Object.assign(new Error('未找到可用运行模型，请先在 Mira 设置中登录至少一个智能体账号'), { code: 'invalid_model' });
          }
          targetAgent = fb.agent;
          targetModel = fb.modelId;
          targetEffort = targetEffort || 'medium';
          modelSourceLabel = '默认兜底';
          modelDisplayLabel = fb.label || fb.modelId;
        }
      } else if (cat && Array.isArray(cat.models)) {
        const hit = cat.models.find((m) => m.agent === targetAgent && m.modelId === targetModel);
        if (hit) modelDisplayLabel = hit.label || targetModel;
      }

      const isByokModel = targetModel.startsWith('profile:');
      let effectiveQuota = quotaSource || 'local';
      if (isByokModel && (effectiveQuota === 'cloud:personal' || effectiveQuota === 'cloud:space')) {
        effectiveQuota = 'local';
      }
      const qInfo = mapQuotaFlags(effectiveQuota);
      const finalEffort = resolveValidEffort(targetAgent, targetModel, targetEffort, cat, isInherited);

      const effectiveDraft = respectEmptyDraft
        ? String(draft || '').trim()
        : (String(draft || '').trim() || (targetCtx && targetCtx.draftText ? String(targetCtx.draftText).trim() : ''));

      let ctxData = {
        kind: (targetCtx && targetCtx.kind) || 'none',
        title: (targetCtx && targetCtx.title) || (sessionHint && sessionHint.title) || '',
        targetId: (targetCtx && targetCtx.targetId) || '',
        messageCount: 0,
        contextText: '',
      };

      const boundedContextLimit = mode === 'all' || mode === 'selected' ? MAX_CONTEXT_LIMIT : clampContextLimit(contextLimit);
      if (wantContext && mode === 'selected' && (!targetCtx?.targetId || !contextReader?.fetchActiveContextHistory)) {
        throw Object.assign(new Error('请先选择对话及消息'), { code: 'invalid_target' });
      }
      if (wantContext && targetCtx && targetCtx.kind !== 'none' && contextReader && typeof contextReader.fetchActiveContextHistory === 'function') {
        ctxData = await contextReader.fetchActiveContextHistory(targetCtx, {
          limit: boundedContextLimit,
          ...(contextMode ? { mode, messageIds: contextMessageIds } : {}),
        });
      }
      checkPrePromptAbort('after-history');

      const auditContext = act === 'audit' ? collectAuditContext(targetCtx) : null;
      const loadedStrategy = (act === 'stuck' || act === 'polish') ? loadStrategy(strategy) : null;

      const promptText = buildDirectPrompt({
        action: act,
        draft: effectiveDraft,
        contextText: wantContext ? ctxData.contextText : '',
        sessionTitle: ctxData.title || (sessionHint && sessionHint.title) || '',
        contextKind: ctxData.kind,
        contextTitle: ctxData.title,
        contextCount: wantContext ? ctxData.messageCount : 0,
        includeContext: wantContext,
        auditContext,
        strategy: loadedStrategy,
      });

      const promptCwd = resolvePromptCwd(targetCtx && targetCtx.workdir);

      const promptFrame = {
        type: 'prompt',
        clientRef,
        agent: targetAgent,
        model: targetModel,
        prompt: promptText,
        workdir: promptCwd,
        quiet: true,
      };
      if (finalEffort) promptFrame.effort = finalEffort;
      if (qInfo.route === 'local') promptFrame.route = 'local';
      else if (qInfo.route === 'cloud') promptFrame.route = 'cloud';
      if (qInfo.spaceCreditOnly) promptFrame.spaceCreditOnly = true;

      checkPrePromptAbort('before-sendRaw');

      log(
        `直跑参谋开始：action=${act} cwd=${promptCwd} strategy=${loadedStrategy ? loadedStrategy.name + (loadedStrategy.fallback ? '(fallback)' : '') : 'n/a'} source=${modelSourceLabel} agent=${targetAgent} model=${modelDisplayLabel || targetModel} effort=${finalEffort || 'default'} quota=${effectiveQuota} binding=${ctxData.kind}:${ctxData.title || ctxData.targetId || 'none'} includeContext=${wantContext} ctxMsgs=${wantContext ? ctxData.messageCount : 0}/${boundedContextLimit} draftLen=${effectiveDraft.length} ref=${clientRef}`,
      );

      rec.state = 'starting';
      rec.promptSent = true;
      try {
        host.sendRaw(promptFrame);
      } catch (e) {
        throw Object.assign(new Error(`参谋执行失败：${e.message || e}`), { code: 'run_failed' });
      }

      const budgetMs = typeof _timeoutBudgetMs === 'number' && _timeoutBudgetMs > 0 ? _timeoutBudgetMs : 150000;
      const outcome = await waitForSettle(rec, budgetMs);

      if (!outcome.settled) {
        if (outcome.fatal) {
          throw Object.assign(new Error(`参谋执行失败：${outcome.fatal}`), { code: 'run_failed' });
        }
        if (outcome.timeout) {
          if (rec.sessionKey) {
            rec.abortRequested = true;
            rec.abortRequestedAt = Date.now();
            sendStopFrame(rec, '超时自动止损');
            cleanupAdvisorSession(rec.sessionKey, act);
          }
          const timeoutMsg = rec.stopSentAt > 0
            ? '参谋执行超时（150 秒），已自动发送中止指令'
            : '参谋执行超时（150 秒），尚未收到会话确认或中止指令未能发送，请稍后重试';
          throw Object.assign(new Error(timeoutMsg), { code: 'timeout' });
        }
        throw Object.assign(new Error('参谋执行失败：未知原因'), { code: 'run_failed' });
      }

      const turn = outcome.turn || {};
      const sessionKey = rec.sessionKey || '';

      cleanupAdvisorSession(sessionKey, act);

      if (outcome.aborted) {
        log(`直跑参谋已中止：session=${sessionKey} task=${rec.taskId || 'n/a'} error=${turn.error || '(unconfirmed)'} 用户主动停止，结果已丢弃`);
        throw Object.assign(new Error('已按你的要求中止本次生成'), { code: 'aborted' });
      }

      if (turn.error) {
        throw Object.assign(new Error(`参谋执行失败：${turn.error}`), { code: 'run_failed' });
      }

      let actualModel = modelDisplayLabel || targetModel;
      let actualRoute = qInfo.route || 'default';
      let actualLeg = '';
      let actualAccount = '';

      try {
        const h = outcome.history;
        if (h) {
          if (turn.modelLabel || turn.model) {
            actualModel = turn.modelLabel || modelDisplayLabel || turn.model;
          }
          if (h.turnLegs && typeof h.turnLegs === 'object') {
            const legs = Object.values(h.turnLegs).filter((v) => v !== null && v !== undefined && v !== false);
            if (legs.length) {
              const last = legs[legs.length - 1];
              actualLeg = last === true ? 'cloud' : String(last);
            }
          }
          if (h.turnAccounts && typeof h.turnAccounts === 'object') {
            const accs = Object.values(h.turnAccounts).filter(Boolean);
            if (accs.length) actualAccount = String(accs[accs.length - 1]);
          }
        }
      } catch (_) { /* receipt lookup is best effort */ }

      const rawText = String(turn.text || '').trim();
      const extracted = extractJsonObject(rawText);
      const parsed = extracted || (
        act === 'polish'
          ? (rawText
              ? { original: effectiveDraft, rewritten: rawText, changes: [`已按「${(loadedStrategy && loadedStrategy.name) || '土豆姐（默认）'}」策略改写`], note: '' }
              : { original: effectiveDraft, rewritten: '', changes: [], note: '' })
          : act === 'audit'
            ? { summary: '模型没有按格式返回，下面是原文，未经受保护规则检查。', filesChecked: [], rows: [], unparsedText: rawText }
            : { diagnosis: rawText.slice(0, 260), suggestions: [{ label: '建议追问', text: rawText, why: '参谋直跑返回内容' }] }
      );

      const sanitized = sanitizeAdvisorResult(parsed, {
        action: act,
        originalDraft: effectiveDraft,
        defaultFilesChecked: auditContext ? auditContext.filesChecked : [],
        protectedFiles: auditContext ? auditContext.protectedFiles : [],
      });
      sanitized.id = 'dir-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
      sanitized.execution = {
        ...(clientReqId ? { clientReqId: String(clientReqId) } : {}),
        channel: 'direct',
        channelLabel: `${targetAgent} / ${actualModel}`,
        modelDisplayLabel: actualModel,
        modelSourceLabel,
        inherited: isInherited,
        requestedAgent: targetAgent,
        requestedModel: targetModel,
        actualModel,
        effort: finalEffort || 'default',
        quotaSource: effectiveQuota,
        quotaLabel: qInfo.label,
        actualLeg: actualLeg || actualRoute,
        actualAccount,
        sessionKey,
        contextSession: ctxData.title || '',
        bindingKind: ctxData.kind || 'none',
        bindingTitle: ctxData.title || '',
        bindingTargetId: ctxData.targetId || '',
        contextIncluded: Boolean(wantContext && ctxData.messageCount > 0),
        contextRequested: wantContext,
        contextMessageCount: wantContext ? ctxData.messageCount : 0,
        contextLimit: boundedContextLimit,
        contextMode: wantContext ? mode : 'draft',
        ...(clientSurface ? { clientSurface } : {}),
        elapsedMs: Date.now() - t0,
        ...(loadedStrategy
          ? {
              strategyId: loadedStrategy.id,
              strategyName: loadedStrategy.name,
              strategyFallback: Boolean(loadedStrategy.fallback),
              strategyFallbackReason: loadedStrategy.fallbackReason || '',
              strategyPath: loadedStrategy.path || '',
            }
          : {}),
        ...(act === 'audit' && auditContext
          ? {
              auditScope: auditContext.scope,
              auditScopeLabel: auditContext.scopeLabel,
            }
          : {}),
      };

      log(
        `直跑参谋完成：session=${sessionKey} source=${modelSourceLabel} actualModel=${actualModel} leg=${sanitized.execution.actualLeg} binding=${ctxData.kind}:${ctxData.title || ''} ctxIncluded=${sanitized.execution.contextIncluded} ctxMsgs=${sanitized.execution.contextMessageCount}/${boundedContextLimit} elapsed=${sanitized.execution.elapsedMs}ms`,
      );
      return sanitized;
    } finally {
      activeRuns.delete(clientRef);
    }
  }

  return {
    discoverOptions,
    getCachedCatalog,
    runAdvisor,
    abortRun,
  };
}
