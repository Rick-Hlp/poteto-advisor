// Model & quota discovery and real direct-run execution via Mira host protocol.
// Supports auto-inherited model (Work Session -> session model, Bot DM -> Bot model,
// Group/Channel -> Mira Bot model) and manual model/quota/effort override.
import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildDirectPrompt, sanitizeAdvisorResult } from '../src/prompts.mjs';
import { collectAuditContext } from './audit-context.mjs';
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
  audit: '规则体检（只读）',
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

function mirasimBin() {
  const p = path.join(os.homedir(), '.mirasim', 'bin', 'mirasim');
  return fs.existsSync(p) ? p : 'mirasim';
}

function execCliJson(args, timeoutMs = 15000) {
  return new Promise((resolve, reject) => {
    execFile(mirasimBin(), args, { timeout: timeoutMs, maxBuffer: 4 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) {
        reject(new Error((stderr || err.message || 'cli failed').trim().slice(0, 300)));
        return;
      }
      try {
        resolve(JSON.parse(stdout));
      } catch (e) {
        reject(new Error('invalid JSON from mirasim ui-cli: ' + e.message));
      }
    });
  });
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

  function getCachedCatalog() {
    return cachedCatalog;
  }

  async function discoverOptions({ force = false } = {}) {
    if (cachedCatalog && !force && Date.now() - cachedCatalog.capturedAt < 20000) {
      return cachedCatalog;
    }

    const portArgs = host.port ? ['--port', String(host.port)] : [];

    const [agentsRes, relayFrame, spaceCreditFrame, modelLayerFrame, accountFrames] = await Promise.all([
      execCliJson(['ui-cli', ...portArgs, 'agents']).catch(() => null),
      host.request({ type: 'getRelay' }, (m) => (m.type === 'relay' ? m : undefined), 8000).catch(() => null),
      host.request({ type: 'getSpaceCredit', reqId: 'pa-sc-' + Date.now().toString(36) }, (m) => (m.type === 'spaceCredit' ? m : undefined), 5000).catch(() => null),
      host.request({ type: 'getModelLayer' }, (m) => (m.type === 'modelLayer' ? m : undefined), 8000).catch(() => null),
      host.collect({ type: 'listAccounts' }, (m) => m.type === 'accounts', { quietMs: 250, maxMs: 2000 }).catch(() => []),
    ]);

    const installedAgents = agentsRes && Array.isArray(agentsRes.agents)
      ? agentsRes.agents.filter((a) => a.installed && !a.hidden)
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
    autoInherit = false,
    strategy = '',
    respectEmptyDraft = false,
    expectedBinding = null,
  }) {
    const act = ['stuck', 'polish', 'audit'].includes(action) ? action : 'stuck';
    const sc = 'general';
    const t0 = Date.now();
    const wantContext = includeContext !== false && (act === 'stuck' || act === 'polish');

    const cat = cachedCatalog || await discoverOptions({ force: false }).catch(() => null);

    let activeCtx = null;
    if (contextReader && typeof contextReader.detectActiveContext === 'function') {
      activeCtx = await contextReader.detectActiveContext(sessionHint, cat).catch(() => null);
    }

    const hasExpectedBinding = Boolean(expectedBinding && typeof expectedBinding === 'object' && expectedBinding.targetId);
    const bindingMatchesActive = hasExpectedBinding && Boolean(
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
              draftText: '',
              inheritedModel: null,
            })
      : activeCtx;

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

    if (wantContext && targetCtx && targetCtx.kind !== 'none' && contextReader && typeof contextReader.fetchActiveContextHistory === 'function') {
      ctxData = await contextReader.fetchActiveContextHistory(targetCtx, {
        limit: Math.max(1, Math.min(10, Number(contextLimit) || 10)),
      });
    }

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

    const args = ['ui-cli'];
    if (host.port) args.push('--port', String(host.port));
    args.push('prompt', '--agent', targetAgent, '--model', targetModel, '--cwd', '/Users/rick/projects/space-apps', '--quiet', '--timeout', '150000', '--text', promptText);
    if (finalEffort) args.push('--effort', finalEffort);
    if (qInfo.route === 'local') args.push('--route', 'own');
    else if (qInfo.route === 'cloud') args.push('--route', 'platform');
    if (qInfo.spaceCreditOnly) args.push('--space-credit');

    log(
      `直跑参谋开始：action=${act} scenario=${sc} strategy=${loadedStrategy ? loadedStrategy.name + (loadedStrategy.fallback ? '(fallback)' : '') : 'n/a'} source=${modelSourceLabel} agent=${targetAgent} model=${modelDisplayLabel || targetModel} effort=${finalEffort || 'default'} quota=${effectiveQuota} binding=${ctxData.kind}:${ctxData.title || ctxData.targetId || 'none'} includeContext=${wantContext} ctxMsgs=${wantContext ? ctxData.messageCount : 0} draftLen=${effectiveDraft.length}`,
    );
    const runRes = await execCliJson(args, 165000);
    if (runRes.error) {
      throw Object.assign(new Error(`参谋执行失败：${runRes.error}`), { code: 'run_failed' });
    }

    const sessionKey = runRes.sessionKey || '';
    let actualModel = modelDisplayLabel || targetModel;
    let actualRoute = qInfo.route || 'default';
    let actualLeg = '';
    let actualAccount = '';

    if (sessionKey) {
      try {
        const hReq = 'pa-vr-' + Date.now().toString(36);
        const h = await host.request(
          { type: 'getHistory', reqId: hReq, sessionKey, limit: 2 },
          (m) => (m.type === 'history' && m.reqId === hReq ? m : undefined),
          6000,
        );
        const lastTurn = h && Array.isArray(h.turns) && h.turns.length ? h.turns[h.turns.length - 1] : null;
        if (lastTurn && (lastTurn.modelLabel || lastTurn.model)) {
          actualModel = lastTurn.modelLabel || modelDisplayLabel || lastTurn.model;
        }
        if (h && h.turnLegs && typeof h.turnLegs === 'object') {
          const legs = Object.values(h.turnLegs).filter((v) => v !== null && v !== undefined && v !== false);
          if (legs.length) {
            const last = legs[legs.length - 1];
            actualLeg = last === true ? 'cloud' : String(last);
          }
        }
        if (h && h.turnAccounts && typeof h.turnAccounts === 'object') {
          const accs = Object.values(h.turnAccounts).filter(Boolean);
          if (accs.length) actualAccount = String(accs[accs.length - 1]);
        }
      } catch (_) { /* receipt lookup is best effort */ }

      try {
        host.sendRaw({ type: 'renameSession', sessionKey, title: `🥔 土豆参谋 · ${ACTION_TITLES[act] || act}` });
        host.sendRaw({ type: 'setSessionArchived', sessionKey, archived: true });
      } catch (_) { /* ignore cleanup error */ }
    }

    const rawText = String(runRes.text || '').trim();
    const extracted = extractJsonObject(rawText);
    const parsed = extracted || (
      act === 'polish'
        ? (rawText
            ? { original: effectiveDraft, rewritten: rawText, changes: [`已按「${(loadedStrategy && loadedStrategy.name) || '土豆姐（默认）'}」策略改写`], note: '' }
            : { original: effectiveDraft, rewritten: '', changes: [], note: '' })
        : act === 'audit'
          ? { summary: '只读规则体检完成（原始文本返回）', filesChecked: [], rows: [], markdownTable: rawText }
          : { diagnosis: rawText.slice(0, 260), suggestions: [{ label: '建议追问', text: rawText, why: '参谋直跑返回内容' }] }
    );

    const sanitized = sanitizeAdvisorResult(parsed, {
      action: act,
      originalDraft: effectiveDraft,
      defaultFilesChecked: auditContext ? auditContext.filesChecked : [],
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
            topBloatedMemories: auditContext.topBloatedMemories,
          }
        : {}),
    };

    log(
      `直跑参谋完成：session=${sessionKey} source=${modelSourceLabel} actualModel=${actualModel} leg=${sanitized.execution.actualLeg} binding=${ctxData.kind}:${ctxData.title || ''} ctxIncluded=${sanitized.execution.contextIncluded} ctxMsgs=${sanitized.execution.contextMessageCount} elapsed=${sanitized.execution.elapsedMs}ms`,
    );
    return sanitized;
  }

  return {
    discoverOptions,
    getCachedCatalog,
    runAdvisor,
  };
}
