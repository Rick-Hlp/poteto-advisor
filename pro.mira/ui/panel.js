// Poteto Advisor Mira right-rail panel (v0.7.7).
// Universal Mira plugin panel with zero-config session basic mode (space.session.send),
// local helper enhanced mode (macOS, Windows, Linux login auto-start), helper version alignment,
// hoverable quick-guide popover, strict cross-session isolation, manual draft conflict
// resolution, empty/duplicate rewrite guards, live undo conflict checks, and copy fallback.
(function () {
  const $ = (id) => document.getElementById(id);
  const el = {
    app: $('app'),
    topCard: $('topCard'),
    mascotWrap: $('mascotWrap'),
    mascotImg: $('mascotImg'),
    brandName: $('brandName'),
    helperPill: $('helperPill'),
    btnQuickGuide: $('btnQuickGuide'),
    quickGuideCard: $('quickGuideCard'),
    quickGuideDrawer: $('quickGuideDrawer'),
    guideTitleText: $('guideTitleText'),
    guideBadgeText: $('guideBadgeText'),
    btnGuideLang: $('btnGuideLang'),
    guideBodyZh: $('guideBodyZh'),
    guideBodyEn: $('guideBodyEn'),
    btnCloseQuickGuide: $('btnCloseQuickGuide'),
    bindingBar: $('bindingBar'),
    bindTargetWrap: $('bindTargetWrap'),
    bindDot: $('bindDot'),
    bindText: $('bindText'),
    btnWebTargetTrigger: $('btnWebTargetTrigger'),
    webTargetMenu: $('webTargetMenu'),
    webTargetSearch: $('webTargetSearch'),
    webTargetOptions: $('webTargetOptions'),
    webQuickBar: $('webQuickBar'),
    ctxPicker: $('ctxPicker'),
    ctxToggleWrap: $('ctxToggleWrap'),
    ctxToggle: $('ctxToggle'),
    btnCtxLimit: $('btnCtxLimit'),
    ctxToggleLabel: $('ctxToggleLabel'),
    ctxLimitMenu: $('ctxLimitMenu'),
    ctxLimitMeta: $('ctxLimitMeta'),
    ctxLimitPresets: $('ctxLimitPresets'),
    ctxLimitInput: $('ctxLimitInput'),
    btnCtxLimitApply: $('btnCtxLimitApply'),
    ctxLimitWarn: $('ctxLimitWarn'),
    ctxLimitErr: $('ctxLimitErr'),
    contextModes: $('contextModes'),
    ctxRecentControls: $('ctxRecentControls'),
    ctxSelection: $('ctxSelection'),
    ctxMessageStatus: $('ctxMessageStatus'),
    ctxMessages: $('ctxMessages'),
    btnUseSelection: $('btnUseSelection'),
    btnRefresh: $('btnRefresh'),
    draftDirtyTag: $('draftDirtyTag'),
    btnReadDraft: $('btnReadDraft'),
    btnClearDraft: $('btnClearDraft'),
    draftBox: $('draftBox'),
    draftConflictBar: $('draftConflictBar'),
    draftConflictText: $('draftConflictText'),
    draftConflictPreview: $('draftConflictPreview'),
    btnKeepDirtyDraft: $('btnKeepDirtyDraft'),
    btnToggleMainPreview: $('btnToggleMainPreview'),
    btnUseMainDraft: $('btnUseMainDraft'),
    btnStuck: $('btnStuck'),
    btnPolish: $('btnPolish'),
    busyBar: $('busyBar'),
    busyText: $('busyText'),
    busyTimer: $('busyTimer'),
    btnCancelWait: $('btnCancelWait'),
    errorWrap: $('errorWrap'),
    errorBar: $('errorBar'),
    errorActions: $('errorActions'),
    btnRetryAction: $('btnRetryAction'),
    btnSwitchModelFromErr: $('btnSwitchModelFromErr'),
    crossSessionBar: $('crossSessionBar'),
    crossSessionText: $('crossSessionText'),
    btnDismissCross: $('btnDismissCross'),
    offlineBar: $('offlineBar'),
    offlineMsg: $('offlineMsg'),
    btnReconnect: $('btnReconnect'),
    btnCopyInstallCmd: $('btnCopyInstallCmd'),
    btnToggleHelp: $('btnToggleHelp'),
    offlineHelp: $('offlineHelp'),
    offlineCmdTitle: $('offlineCmdTitle'),
    offlineOsTabs: $('offlineOsTabs'),
    btnOsMac: $('btnOsMac'),
    btnOsWin: $('btnOsWin'),
    btnOsLinux: $('btnOsLinux'),
    offlineStoreCmd: $('offlineStoreCmd'),
    versionBar: $('versionBar'),
    versionMsg: $('versionMsg'),
    btnCopyUpgradeCmd: $('btnCopyUpgradeCmd'),
    btnDismissVersion: $('btnDismissVersion'),
    manualCopyBar: $('manualCopyBar'),
    manualCopyHint: $('manualCopyHint'),
    manualCopyText: $('manualCopyText'),
    btnCloseManualCopy: $('btnCloseManualCopy'),
    btnAudit: $('btnAudit'),
    auditBtnLabel: $('auditBtnLabel'),
    auditScopeHint: $('auditScopeHint'),
    strategyPicker: $('strategyPicker'),
    btnStrategyTrigger: $('btnStrategyTrigger'),
    strategyCurrentName: $('strategyCurrentName'),
    strategyMenu: $('strategyMenu'),
    strategyOptions: $('strategyOptions'),
    btnOpenStrategyDirMenu: $('btnOpenStrategyDirMenu'),
    strategyFallbackNote: $('strategyFallbackNote'),
    modelCard: $('modelCard'),
    modelDrawer: $('modelDrawer'),
    modelSummaryBtn: $('modelSummaryBtn'),
    modelSummaryText: $('modelSummaryText'),
    modelSummaryAction: $('modelSummaryAction'),
    modelModeTabs: $('modelModeTabs'),
    modeScopeHint: $('modeScopeHint'),
    defaultModeCard: $('defaultModeCard'),
    defaultModelTitle: $('defaultModelTitle'),
    defaultModelSub: $('defaultModelSub'),
    btnGoCustomFromDefault: $('btnGoCustomFromDefault'),
    followModeCard: $('followModeCard'),
    followModelTitle: $('followModelTitle'),
    followSourceBadge: $('followSourceBadge'),
    followModelSub: $('followModelSub'),
    customModeBox: $('customModeBox'),
    customSelectedHint: $('customSelectedHint'),
    btnPinDefault: $('btnPinDefault'),
    agentPills: $('agentPills'),
    modelSearchInput: $('modelSearchInput'),
    modelSearchHint: $('modelSearchHint'),
    modelList: $('modelList'),
    quotaControl: $('quotaControl'),
    effortRow: $('effortRow'),
    effortPills: $('effortPills'),
    resultArea: $('resultArea'),
  };

  function detectWindowsPlatform() {
    if (typeof navigator === 'undefined' || !navigator) return false;
    return /win/i.test(String(navigator.platform || '')) || /Windows/i.test(String(navigator.userAgent || ''));
  }

  function detectWebSurface() {
    if (typeof navigator === 'undefined' || !navigator) return false;
    const ua = String(navigator.userAgent || '');
    if (/\bElectron\//i.test(ua) || /@mirasim\/desktop/i.test(ua)) return false;
    return /\b(?:Chrome|CriOS|Safari|Firefox|FxiOS|Edg|EdgA|OPR)\//i.test(ua);
  }

  const hasSpace = typeof window.space !== 'undefined' && window.space;
  const hostPlatform = String((hasSpace && (space.host?.platform || space.platform)) || '').toLowerCase();
  const userAgent = typeof navigator !== 'undefined' ? String(navigator.userAgent || '') : '';
  const narrowTouch = typeof window.matchMedia === 'function'
    && window.matchMedia('(max-width: 600px) and (hover: none) and (pointer: coarse)').matches;
  const mobilePlatform = /^(mobile|ios|ipados|android|iphone|ipad|phone|tablet)$/.test(hostPlatform);
  const desktopPlatform = /^(desktop|macos|darwin|windows|win32|linux)$/.test(hostPlatform);
  const IS_MOBILE = mobilePlatform || (!desktopPlatform && (/Android|iPhone|iPad|iPod|Mobile\//i.test(userAgent)
    || (narrowTouch && !/\bElectron\/|@mirasim\/desktop/i.test(userAgent))));
  const TOUCH_LAYOUT = IS_MOBILE || narrowTouch;
  const USE_GUIDE_DRAWER = TOUCH_LAYOUT && hasFn(el.quickGuideDrawer, 'showModal');

  const PANEL_VERSION = '0.7.7';
  const WEB_TARGET_STORAGE_KEY = 'poteto_advisor_web_target_v1';
  const WEB_PINS_STORAGE_KEY = 'poteto_advisor_web_pins_v1';
  const MAX_WEB_PINS = 5;
  const IS_WINDOWS = detectWindowsPlatform();
  const IS_WEB_SURFACE = IS_MOBILE || hostPlatform === 'web' || (!desktopPlatform && detectWebSurface());
  const CLIENT_SURFACE = IS_MOBILE ? 'phone' : IS_WEB_SURFACE ? 'web' : 'desktop';
  const TARGET_CATEGORIES = {
    recent: { button: 'btnTargetRecent', label: '最近对话' },
    dm: { button: 'btnTargetDm', label: 'Bot / 私聊' },
    group: { button: 'btnTargetGroup', label: '群聊' },
    session: { button: 'btnTargetSession', label: '工作会话' },
    general: { button: 'btnTargetGeneral', label: '大厅' },
  };
  const INSTALL_OS = IS_WINDOWS ? 'win' : (/Linux/i.test(hostPlatform + ' ' + userAgent) ? 'linux' : 'mac');
  const STORE_INSTALL_CMD_MAC = 'H=$(find ~/.mirasim/plugins/cache -path \'*poteto-advisor*/helper/install.mjs\' 2>/dev/null | sort -V | tail -n 1) && [ -n "$H" ] && ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$H"';
  const STORE_INSTALL_CMD_WIN = [
    '$h=(Get-ChildItem "$env:USERPROFILE\\.mirasim\\plugins\\cache" -Recurse -Filter install.mjs -ErrorAction SilentlyContinue',
    '| Where-Object { $_.FullName -like \'*poteto-advisor*\\helper\\install.mjs\' }',
    '| Sort-Object LastWriteTime | Select-Object -Last 1).FullName;',
    'if ($h) { try { $env:ELECTRON_RUN_AS_NODE=\'1\'; & "$env:LOCALAPPDATA\\Programs\\Mira\\Mira.exe" $h | Out-Host }',
    'finally { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue } }',
  ].join(' ');
  const STORE_INSTALL_CMD_LINUX = [
    "H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1)",
    '[ -n "$H" ] && if command -v node >/dev/null; then node "$H"; else ELECTRON_RUN_AS_NODE=1 mira "$H"; fi',
  ].join('\n');
  const AUTO_MODEL_VALUE = '__auto__';
  const LEGACY_SESSION_VALUE = '__session__';
  const DEFAULT_STRATEGY_ID = '土豆姐（默认）';
  const HB_OFFLINE_MS = 40000;
  const DEFAULT_CONTEXT_LIMIT = 10;
  const MAX_CONTEXT_LIMIT = 50;
  const CONTEXT_LIMIT_WARN_THRESHOLD = 20;
  const MAX_REMEMBERED_CTX_TARGETS = 100;
  const STATUS_TOOLTIP = '提问参谋与草稿改写（只回填不发送）：诊断卡点、改写提问、规则瘦身建议';
  const STATUS_THROTTLE_MS = 2200;
  const VALID_MODES = ['default', 'follow', 'custom'];
  const MODE_SCOPE_HINTS = {
    default: '固定模型：跨会话保存使用',
    follow: '跟随当前：自动继承当前窗口模型',
    custom: '临时选择：本次测试选用，可随时设为固定模型',
  };
  const EFFORT_LABELS = {
    low: '省额',
    medium: '标准',
    high: '深度',
    max: '极深',
    ultra: '极深',
    xhigh: '极深',
  };
  const DEFAULT_PREFERRED_KEYS = [
    'antigravity::gemini-4-neon',
    'codex::gpt-5.4',
    'claude::claude-sonnet-4-6',
    'antigravity::gemini-3-flash',
    'antigravity::gemini-2.5-flash',
    'codex::gpt-5.4-mini',
  ];
  const RECOMMENDED_IDS = [
    'gemini-4-neon',
    'gemini-3-flash',
    'gemini-2.5-flash',
    'gpt-5.4-mini',
    'gpt-5.4',
    'claude-sonnet',
    'claude-opus',
    'swe-2.1',
  ];
  const ACTION_LABELS = {
    stuck: '卡壳诊断',
    polish: '草稿改写',
    audit: '规则瘦身建议',
  };
  const KIND_LABELS = {
    dm: '私聊',
    group: '群聊',
    general: '大厅',
    session: '会话',
  };

  const state = {
    initialized: false,
    helperOnline: false,
    helperInfo: null,
    lastHbSeq: -1,
    lastHbAt: 0,
    lastHbSeenLocalAt: 0,
    catalog: null,
    activeContext: null,
    webTargets: [],
    webSelectedTarget: null,
    webPinnedTargetKeys: [],
    webTargetMenuOpen: false,
    webTargetCategory: 'recent',
    webTargetSearch: '',
    lastWebTargetOptionsSig: '',
    lastWebQuickBarSig: '',
    strategies: [{ id: DEFAULT_STRATEGY_ID, name: DEFAULT_STRATEGY_ID, fallback: true }],
    strategyDir: '~/.mirasim/poteto-advisor/strategies',
    selectedStrategy: DEFAULT_STRATEGY_ID,
    strategyFallbackNotice: '',
    strategyMenuOpen: false,
    modelMode: 'default',
    pinnedDefault: { key: '', quota: 'local', effort: 'medium' },
    followQuota: 'local',
    followEffort: '',
    selectedModel: '',
    selectedQuota: 'local',
    selectedEffort: 'medium',
    modelDrawerOpen: false,
    modelFilterAgent: 'recommended',
    modelSearch: '',
    includeContext: true,
    contextLimit: DEFAULT_CONTEXT_LIMIT,
    contextLimitByTarget: new Map(),
    contextChoice: null,
    contextPreview: null,
    ctxMenuOpen: false,
    busy: false,
    busyStartedAt: 0,
    busyTimerId: null,
    runEpoch: 0,
    pendingRequest: null,
    cancelledReqIds: new Set(),
    suppressedPolls: [],
    lastAction: '',
    activeErrorMsg: '',
    activeErrorTone: '',
    crossSessionMsg: '',
    crossSessionTargetKey: '',
    offlineHelpOpen: false,
    installOs: INSTALL_OS,
    guideOpen: false,
    guidePinned: false,
    guideLang: (typeof navigator !== 'undefined' && navigator && /^en\b/i.test(String(navigator.language || ''))) ? 'en' : 'zh',
    guideShowTimer: null,
    guideHideTimer: null,
    versionDismissed: '',
    lastResult: null,
    lastResultId: '',
    resultsByTarget: new Map(),
    draftStore: new Map(),
    conflictPreviewOpen: false,
    undoByTarget: new Map(),
    undoClearedAtByTarget: new Map(),
    undoConflict: null,
    originalExpandedById: new Set(),
    changesExpandedById: new Set(),
    auditFilesOpenById: new Set(),
    sideBySideById: new Set(),
    sessionInfo: null,
    sdkBound: false,
    lastTargetKey: '',
    lastStatusAt: 0,
    lastStatusShort: '',
    lastStrategyOptionsSig: '',
    lastAgentPillsSig: '',
    lastModelListSig: '',
    lastQuotaSig: '',
    polling: false,
    writingComposer: false,
    composerRefByTarget: new Map(),
  };

  function normText(s) {
    return String(s || '').replace(/\s+/g, ' ').trim();
  }

  const DUNDER_IDENTIFIERS = new Set([
    'init', 'main', 'name', 'file', 'doc', 'dict', 'class', 'proto', 'pycache',
    'all', 'version', 'future', 'slots', 'new', 'del', 'call', 'str', 'repr',
    'eq', 'ne', 'lt', 'le', 'gt', 'ge', 'hash', 'len', 'iter', 'next', 'enter',
    'exit', 'getitem', 'setitem', 'delitem', 'contains', 'getattr', 'setattr',
    'delattr', 'bool', 'dirname', 'filename', 'esmodule', 'module', 'annotations',
    'qualname', 'bases', 'mro', 'post_init', 'aenter', 'aexit', 'fspath',
    'truediv', 'weakref', 'package', 'spec', 'loader', 'cached', 'builtins',
    'subclasses', 'init_subclass', 'prepare', 'class_getitem', 'missing',
    'format', 'bytes', 'index', 'await', 'aiter', 'anext', 'copy', 'deepcopy',
    'reduce', 'getstate', 'setstate', 'sizeof', 'dir',
  ]);

  const GLOB_TOKEN_RE = new RegExp([
    '(?<![A-Za-z0-9._~/-])(?:~|\\.\\.?|\\/)?(?:[A-Za-z0-9._-]+\\/)+\\*{1,2}(?:\\/(?:\\*\\*|(?:[A-Za-z0-9._?[\\]-]|\\*(?!\\*))+))+(?![A-Za-z0-9_])',
    '(?<![A-Za-z0-9._~/-])(?:~|\\.\\.?|\\/)?(?:[A-Za-z0-9._-]+\\/)+\\*{1,2}(?![A-Za-z0-9_*])',
    '(?<![A-Za-z0-9_*])\\*{2}\\/(?:[A-Za-z0-9._?[\\]-]|\\*(?!\\*)|\\/)+(?![A-Za-z0-9_])',
    '(?<![A-Za-z0-9_*])\\*\\.[A-Za-z0-9][A-Za-z0-9_.-]*(?![A-Za-z0-9_.])',
    '(?<![A-Za-z0-9_-])[A-Za-z0-9_-]+(?<!\\*)\\*(?!\\*)[A-Za-z0-9_-]*\\.[A-Za-z0-9][A-Za-z0-9_.-]*(?![A-Za-z0-9_.])',
  ].join('|'), 'g');

  function stripInlineMarkdownLine(line) {
    if (!line || (!line.includes('*') && !line.includes('_'))) return line;

    const stash = [];
    const hold = (token) => {
      const idx = stash.length;
      stash.push(token);
      return `\uE000${idx}\uE001`;
    };

    let s = line;
    s = s.replace(/(`+)([^\n]*?)\1/g, (m) => hold(m));
    s = s.replace(/\/\*(?!\*(?!\s))[^\n]*?(?<!\*)\*\//g, (m) => hold(m));
    s = s.replace(/(?<![A-Za-z0-9._-])\/\*\*\s[^\n]*?\*\//g, (m) => hold(m));
    s = s.replace(/https?:\/\/[^\s<>()'"`*]+/g, (m) => {
      const trimmed = m.replace(/_+$/, '');
      const tail = m.slice(trimmed.length);
      return trimmed ? hold(trimmed) + tail : m;
    });
    s = s.replace(/(^|[\s(])(--[A-Za-z0-9_-]+=(?:'[^'\n]*'|"[^"\n]*"|[^\s)]+))/g, (_, pre, tok) => pre + hold(tok));
    s = s.replace(/(?<![A-Za-z0-9])(["'])[^\s"'\n]*[*_][^\s"'\n]*\1/g, (m) => hold(m));
    s = s.replace(GLOB_TOKEN_RE, (m, offset, str) => {
      if (m.endsWith('**') && str.slice(Math.max(0, offset - 2), offset) === '**'
        && str.slice(offset + m.length, offset + m.length + 2) !== '**') {
        return hold(m.slice(0, -2)) + '**';
      }
      if (m.endsWith('*') && !m.endsWith('**')
        && str.slice(Math.max(0, offset - 1), offset) === '*'
        && str.slice(Math.max(0, offset - 2), offset) !== '**'
        && str.slice(offset + m.length, offset + m.length + 1) !== '*') {
        return hold(m.slice(0, -1)) + '*';
      }
      return hold(m);
    });
    s = s.replace(/(?<!\*)\*\*(\uE000\d+\uE001)\*\*(?!\*)/g, '$1');
    s = s.replace(/(?<!\*)\*(\uE000\d+\uE001)\*(?!\*)/g, '$1');
    s = s.replace(/(?<![A-Za-z0-9._~/-])(?:~|\.\.?|\/)?(?:[A-Za-z0-9._-]+\/)+[A-Za-z0-9._-]*/g, (m, offset, str) => {
      if (m.endsWith('/') && str[offset + m.length] === '*') return m;
      if (!m.startsWith('/')) {
        const sym = /^(__|_)(.+)\1$/.exec(m);
        if (sym && sym[2].includes('/')) return sym[1] + hold(sym[2]) + sym[1];
      }
      const lastSlash = m.lastIndexOf('/');
      const lastSeg = m.slice(lastSlash + 1);
      if (lastSeg.endsWith('_') && !lastSeg.startsWith('_')) {
        const core = m.replace(/_+$/, '');
        const tail = m.slice(core.length);
        if (core.includes('/') && !core.endsWith('/')) return hold(core) + tail;
      }
      return hold(m);
    });
    s = s.replace(/(?<![A-Za-z0-9_])_{1,2}[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9]+)+(?![A-Za-z0-9_]|\.[A-Za-z0-9_])/g, (m) => hold(m));
    s = s.replace(/(?<![A-Za-z0-9_])__([A-Za-z][A-Za-z0-9_]*)__(?![A-Za-z0-9_])/g, (m, inner) => (
      DUNDER_IDENTIFIERS.has(inner.toLowerCase()) ? hold(m) : m
    ));
    s = s.replace(/(?<![A-Za-z0-9_])__[A-Za-z][A-Za-z0-9_]*__(?=\()/g, (m) => hold(m));
    s = s.replace(
      /(?:\b[A-Za-z0-9_]+|\([A-Za-z0-9_+\-*/\s]+\))\*\*(?:[+-]?[A-Za-z0-9_]+|\([A-Za-z0-9_+\-*/\s]+\))/g,
      (m) => hold(m),
    );
    s = s.replace(/\([A-Za-z0-9_+\-.\s]+\)(?:\*(?:\([A-Za-z0-9_+\-.\s]+\)|[A-Za-z0-9_]+))+/g, (m) => hold(m));

    s = s.replace(/(?<!\*)\*\*\*([^\s*](?:[^*\n]*?[^\s*])?)\*\*\*(?!\*)/g, '$1');
    s = s.replace(/(?<![A-Za-z0-9_])___([^\s_](?:[^_\n]*?[^\s_])?)___(?![A-Za-z0-9_]|\.[A-Za-z0-9])/g, '$1');
    s = s.replace(/(?<!\*)\*\*([^\s*](?:(?:(?!\*\*)[^\n])*?[^\s*])?)\*\*(?!\*)/g, '$1');
    s = s.replace(/(?<![A-Za-z0-9_])__([^\s_](?:(?:(?!__)[^\n])*?[^\s_])?)__(?![A-Za-z0-9_(]|\.[A-Za-z0-9])/g, '$1');
    s = s.replace(/(?<![A-Za-z0-9*])\*([^\s*](?:[^*\n]*?[^\s*])?)\*(?![A-Za-z0-9*])/g, '$1');
    s = s.replace(/(?<![A-Za-z0-9_])_([^\s_](?:[^_\n]*?[^\s_])?)_(?![A-Za-z0-9_]|\.[A-Za-z0-9])/g, '$1');

    return s.replace(/\uE000(\d+)\uE001/g, (_, idx) => stash[Number(idx)]);
  }

  function cleanMarkdownToPlainText(text) {
    if (text == null) return '';
    const normalized = String(text).replace(/\r\n?/g, '\n');
    if (!normalized) return '';

    const lines = normalized.split('\n');
    const out = [];
    let activeFence = null;

    for (const rawLine of lines) {
      if (activeFence) {
        out.push(rawLine);
        const closeMatch = /^[ \t]{0,3}(`{3,}|~{3,})[ \t]*$/.exec(rawLine);
        if (closeMatch && closeMatch[1][0] === activeFence.ch && closeMatch[1].length >= activeFence.len) {
          activeFence = null;
        }
        continue;
      }

      const openMatch = /^[ \t]{0,3}(`{3,}|~{3,})(.*)$/.exec(rawLine);
      if (openMatch) {
        const marker = openMatch[1];
        const info = openMatch[2] || '';
        if (marker[0] !== '`' || !info.includes('`')) {
          activeFence = { ch: marker[0], len: marker.length };
          out.push(rawLine);
          continue;
        }
      }

      const headingMatch = /^[ \t]{0,3}#{1,6}[ \t]+(\S.*?)(?:[ \t]+#+)?[ \t]*$/.exec(rawLine);
      if (headingMatch) {
        out.push(stripInlineMarkdownLine(headingMatch[1]));
        continue;
      }

      if (/^[ \t]*([-*_])(?:[ \t]*\1){2,}[ \t]*$/.test(rawLine)) {
        out.push(rawLine);
        continue;
      }

      const taskMatch = /^([ \t]*)[-*][ \t]+\[([ xX]?)\](?:[ \t]+(.*)|[ \t]*)$/.exec(rawLine);
      if (taskMatch) {
        const checked = taskMatch[2].toLowerCase() === 'x';
        const body = taskMatch[3] ? stripInlineMarkdownLine(taskMatch[3]) : '';
        out.push(`${taskMatch[1]}${checked ? '☑' : '□'}${body ? ' ' + body : ''}`);
        continue;
      }

      const bulletMatch = /^([ \t]*)[-*][ \t]+(\S.*)$/.exec(rawLine);
      if (bulletMatch) {
        out.push(`${bulletMatch[1]}• ${stripInlineMarkdownLine(bulletMatch[2])}`);
        continue;
      }

      out.push(stripInlineMarkdownLine(rawLine));
    }

    return out.join('\n');
  }

  function hasFn(obj, name) {
    return Boolean(obj && typeof obj[name] === 'function');
  }

  function setAttr(node, k, v) {
    if (hasFn(node, 'setAttribute')) node.setAttribute(k, v);
  }

  function safeFocus(node) {
    if (hasFn(node, 'focus')) {
      try { node.focus(); } catch (_) { /* ignore focus errors */ }
    }
  }

  function makeTargetKey(kind, targetId, title) {
    if (!kind || kind === 'none') return 'none';
    return `${kind}:${targetId || title || ''}`;
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function wrapBreakable(str) {
    return esc(str).replace(/(\/|::)/g, '$1<wbr>');
  }

  // Mira's sandbox space.ui.toast() / status() may return undefined synchronously.
  function safePromise(maybePromise) {
    if (maybePromise && typeof maybePromise.then === 'function') {
      return maybePromise.catch(() => null);
    }
    return Promise.resolve(maybePromise);
  }

  function toast(msg) {
    if (!hasSpace || !space.ui || !hasFn(space.ui, 'toast')) return;
    try {
      safePromise(space.ui.toast(String(msg || '')));
    } catch (_) { /* ignore toast errors */ }
  }

  function updateHostStatus(shortText, force) {
    if (IS_WEB_SURFACE) return;
    if (!hasSpace || !space.ui || !hasFn(space.ui, 'status')) return;
    const text = String(shortText || '土豆参谋');
    const now = Date.now();
    if (!force && text === state.lastStatusShort && now - state.lastStatusAt < STATUS_THROTTLE_MS) return;
    if (!force && now - state.lastStatusAt < STATUS_THROTTLE_MS) return;
    state.lastStatusShort = text;
    state.lastStatusAt = now;
    try {
      safePromise(space.ui.status(text, STATUS_TOOLTIP));
    } catch (_) { /* ignore status errors */ }
  }

  function parseColorLuminance(color) {
    if (!color || color === 'transparent') return null;
    const raw = String(color).trim();
    const rgbMatch = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i.exec(raw);
    if (rgbMatch) {
      const alpha = rgbMatch[4] !== undefined ? Number(rgbMatch[4]) : 1;
      if (alpha === 0) return null;
      return (0.2126 * Number(rgbMatch[1]) + 0.7152 * Number(rgbMatch[2]) + 0.0722 * Number(rgbMatch[3])) / 255;
    }
    const hexMatch = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(raw);
    if (hexMatch) {
      const h = hexMatch[1].length === 3
        ? hexMatch[1].split('').map((c) => c + c).join('')
        : hexMatch[1];
      const r = Number('0x' + h.slice(0, 2));
      const g = Number('0x' + h.slice(2, 4));
      const b = Number('0x' + h.slice(4, 6));
      return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
    return null;
  }

  function syncThemeContrast() {
    if (typeof window.getComputedStyle !== 'function') return;
    const docEl = typeof document !== 'undefined' ? document.documentElement : null;
    if (!docEl || !docEl.dataset) return;
    const body = document.body || docEl;
    try {
      const bodyStyle = window.getComputedStyle(body);
      const rootStyle = window.getComputedStyle(docEl);
      const bgVar = rootStyle && hasFn(rootStyle, 'getPropertyValue')
        ? rootStyle.getPropertyValue('--background').trim()
        : '';
      const lum = parseColorLuminance(bgVar)
        ?? parseColorLuminance(bodyStyle && bodyStyle.backgroundColor)
        ?? parseColorLuminance(rootStyle && rootStyle.backgroundColor);
      if (lum !== null) {
        docEl.dataset.paTheme = lum < 0.4 ? 'dark' : 'light';
      }
    } catch (_) { /* ignore style probe failure */ }
  }

  function getPanelWidth() {
    if (el.app && typeof el.app.clientWidth === 'number' && el.app.clientWidth > 0) {
      return el.app.clientWidth;
    }
    if (typeof window.innerWidth === 'number' && window.innerWidth > 0) {
      return window.innerWidth;
    }
    return 360;
  }

  function refreshHistoryBanner() {
    const show = Boolean(state.lastResult && (state.busy || state.activeErrorMsg));
    const banner = $('historyBanner');
    if (banner && banner.classList) {
      banner.classList.toggle('hidden', !show);
    }
  }

  function setError(msg, tone, opts) {
    const text = msg ? String(msg) : '';
    const resolvedTone = tone === 'info' ? 'info' : 'error';
    state.activeErrorMsg = text;
    state.activeErrorTone = text ? resolvedTone : '';

    if (!text) {
      el.errorBar.className = 'error-bar hidden';
      el.errorBar.textContent = '';
      if (el.errorWrap) el.errorWrap.className = 'error-wrap hidden';
      if (el.errorActions && el.errorActions.classList) el.errorActions.classList.add('hidden');
      refreshHistoryBanner();
      return;
    }

    el.errorBar.textContent = text;
    el.errorBar.className = resolvedTone === 'info' ? 'info-bar' : 'error-bar';
    if (el.errorWrap) {
      el.errorWrap.className = resolvedTone === 'info' ? 'error-wrap is-info' : 'error-wrap is-error';
    }
    const showActions = Boolean(opts && opts.showActions);
    if (el.errorActions && el.errorActions.classList) {
      el.errorActions.classList.toggle('hidden', !showActions);
    }
    if (el.btnRetryAction) {
      el.btnRetryAction.disabled = !state.lastAction;
    }
    refreshHistoryBanner();
  }

  function stopBusyTimer() {
    if (state.busyTimerId !== null) {
      clearInterval(state.busyTimerId);
      state.busyTimerId = null;
    }
  }

  function updateBusyTimerLabel() {
    if (!el.busyTimer || !state.busyStartedAt) return;
    const elapsed = Math.max(0, (Date.now() - state.busyStartedAt) / 1000);
    el.busyTimer.textContent = `${elapsed.toFixed(1)}s`;
  }

  function setBusy(on, text) {
    state.busy = Boolean(on);
    if (el.mascotWrap && el.mascotWrap.classList) {
      el.mascotWrap.classList.toggle('thinking', state.busy);
    }
    el.btnStuck.disabled = state.busy;
    el.btnPolish.disabled = state.busy;
    el.btnAudit.disabled = state.busy;
    if (state.busy) {
      state.busyStartedAt = Date.now();
      if (el.busyText) el.busyText.textContent = text || '土豆姐正在琢磨…';
      updateBusyTimerLabel();
      stopBusyTimer();
      state.busyTimerId = setInterval(updateBusyTimerLabel, 200);
      if (el.busyBar && el.busyBar.classList) el.busyBar.classList.remove('hidden');
      updateHostStatus('思考中', true);
    } else {
      stopBusyTimer();
      state.busyStartedAt = 0;
      if (el.busyBar && el.busyBar.classList) el.busyBar.classList.add('hidden');
      updateHostStatus(state.helperOnline ? '在线' : (canSessionSend() ? '基础' : '未连接'), false);
    }
    refreshHistoryBanner();
  }

  function showCrossSessionNotice(msg, targetKey) {
    state.crossSessionMsg = msg || '';
    state.crossSessionTargetKey = state.crossSessionMsg ? (targetKey || '') : '';
    if (!el.crossSessionBar || !el.crossSessionText) return;
    el.crossSessionText.textContent = state.crossSessionMsg;
    if (el.crossSessionBar.classList) {
      el.crossSessionBar.classList.toggle('hidden', !state.crossSessionMsg);
    }
  }

  function showManualCopy(text) {
    if (!el.manualCopyBar || !el.manualCopyText) return;
    if (el.manualCopyHint) {
      el.manualCopyHint.textContent = TOUCH_LAYOUT
        ? '剪贴板不可用，请长按下方文字，选取后点「复制」'
        : `自动复制失败，请手动全选下方内容按 ${INSTALL_OS === 'mac' ? 'Cmd+C' : 'Ctrl+C'}`;
    }
    el.manualCopyText.value = String(text || '');
    if (el.manualCopyBar.classList) el.manualCopyBar.classList.remove('hidden');
    if (TOUCH_LAYOUT) {
      el.manualCopyBar.scrollIntoView?.({ block: 'nearest' });
      return;
    }
    safeFocus(el.manualCopyText);
    if (hasFn(el.manualCopyText, 'select')) {
      try { el.manualCopyText.select(); } catch (_) { /* ignore select error */ }
    }
  }

  function hideManualCopy() {
    if (el.manualCopyBar && el.manualCopyBar.classList) {
      el.manualCopyBar.classList.add('hidden');
    }
    if (el.manualCopyText) el.manualCopyText.value = '';
  }

  function refreshSdkBound() {
    try {
      state.sdkBound = Boolean(hasSpace && space.session && hasFn(space.session, 'bound') && space.session.bound());
    } catch (_) {
      state.sdkBound = false;
    }
    return state.sdkBound;
  }

  function canSessionSend() {
    return Boolean(refreshSdkBound() && hasSpace && space.session && hasFn(space.session, 'send'));
  }

  function canUseDesktopComposer() {
    return Boolean(state.helperOnline && !IS_WEB_SURFACE);
  }

  function canUseNativeWebFill() {
    if (!hasSpace || !hasFn(space.ui, 'fillComposer')) return false;
    const bound = refreshSdkBound();
    // Desktop without the local helper: only where Mira can aim at one composer and undo the fill (0.0.941+).
    if (!IS_WEB_SURFACE) return bound && !state.helperOnline && hasFn(space.ui, 'composer');
    const b = effectiveBinding();
    if (bound && b.source === 'web-pick') return b.kind === 'session' && b.targetId === state.sessionInfo?.sessionKey;
    return !IS_MOBILE || bound;
  }

  // Mira 0.0.941+: composer() names the message box the user is at when they press a button. The name carries none
  // of the draft. Filling by it never lands in another chat, and answers `conflict` when the user has edited since.
  async function markComposer(targetKey) {
    if (!hasSpace || !hasFn(space.ui, 'composer')) return;
    state.composerRefByTarget.delete(targetKey);
    try {
      const box = await space.ui.composer();
      if (box && box.ref) state.composerRefByTarget.set(targetKey, box.ref);
    } catch (_) { /* fill without a name, as before */ }
  }

  // Throws with Mira's code when nothing was filled in. Older versions answer nothing: taken as filled, as before.
  async function nativeFill(text, mode, targetKey) {
    const ref = state.composerRefByTarget.get(targetKey);
    const r = await safePromise(space.ui.fillComposer(text, ref ? { mode, ref } : { mode }));
    if (r && r.ok === false) throw Object.assign(new Error('fill_refused'), { code: r.code });
  }

  function nativeFilledLabel() {
    if (IS_MOBILE) return '已回填到当前会话（未发送）';
    return IS_WEB_SURFACE ? '已回填到当前网页输入框（未发送）' : '已回填到输入框（未发送）';
  }

  function canFillComposer() {
    return canUseDesktopComposer() || canUseNativeWebFill();
  }

  function loadWebSelectedTarget() {
    if (!IS_WEB_SURFACE) return null;
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return null;
      const raw = localStorage.getItem(WEB_TARGET_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && parsed.kind && parsed.kind !== 'none' && parsed.targetId) {
        state.webSelectedTarget = parsed;
        return parsed;
      }
    } catch (_) { /* ignore storage errors */ }
    return null;
  }

  function saveWebSelectedTarget(target) {
    if (!IS_WEB_SURFACE) return;
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      if (!target) {
        localStorage.removeItem(WEB_TARGET_STORAGE_KEY);
      } else {
        localStorage.setItem(WEB_TARGET_STORAGE_KEY, JSON.stringify(target));
      }
    } catch (_) { /* ignore storage errors */ }
  }

  function loadWebPinnedTargetKeys() {
    if (!IS_WEB_SURFACE) return [];
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return [];
      const raw = localStorage.getItem(WEB_PINS_STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        const clean = [];
        for (const k of parsed) {
          if (typeof k === 'string' && k && !clean.includes(k)) {
            clean.push(k);
            if (clean.length >= MAX_WEB_PINS) break;
          }
        }
        state.webPinnedTargetKeys = clean;
        return clean;
      }
    } catch (_) { /* ignore storage errors */ }
    return [];
  }

  function saveWebPinnedTargetKeys() {
    if (!IS_WEB_SURFACE) return;
    try {
      if (typeof localStorage === 'undefined' || !localStorage) return;
      localStorage.setItem(
        WEB_PINS_STORAGE_KEY,
        JSON.stringify(state.webPinnedTargetKeys.slice(0, MAX_WEB_PINS)),
      );
    } catch (_) { /* ignore storage errors */ }
  }

  function toggleWebTargetPin(targetKey) {
    const key = String(targetKey || '').trim();
    if (!key) return;
    const prev = Array.isArray(state.webPinnedTargetKeys) ? state.webPinnedTargetKeys : [];
    if (prev.includes(key)) {
      state.webPinnedTargetKeys = prev.filter((k) => k !== key);
    } else {
      state.webPinnedTargetKeys = [key, ...prev].slice(0, MAX_WEB_PINS);
    }
    saveWebPinnedTargetKeys();
    state.lastWebTargetOptionsSig = '';
    state.lastWebQuickBarSig = '';
    renderWebQuickBar();
    if (state.webTargetMenuOpen) renderWebTargetMenu();
  }

  function getWebQuickTargets(limit = 5) {
    const all = Array.isArray(state.webTargets) ? state.webTargets : [];
    if (!all.length) return [];
    const byKey = new Map();
    for (const t of all) {
      if (!t || !t.targetId) continue;
      const k = `${t.kind}:${t.targetId}`;
      if (!byKey.has(k)) byKey.set(k, t);
    }
    const out = [];
    const seen = new Set();
    const pins = Array.isArray(state.webPinnedTargetKeys) ? state.webPinnedTargetKeys : [];
    for (const k of pins) {
      if (out.length >= limit) break;
      const hit = byKey.get(k);
      if (hit && !seen.has(k)) {
        seen.add(k);
        out.push({ target: hit, key: k, pinned: true });
      }
    }
    const recent = [...byKey.entries()]
      .filter(([k]) => !seen.has(k))
      .sort((a, b) => (
        ((Number(b[1].lastActiveAt) || 0) - (Number(a[1].lastActiveAt) || 0))
        || ((Number(b[1].lastSeq) || 0) - (Number(a[1].lastSeq) || 0))
      ));
    for (const [k, t] of recent) {
      if (out.length >= limit) break;
      seen.add(k);
      out.push({ target: t, key: k, pinned: false });
    }
    return out;
  }

  function applyWebTargets(payload) {
    if (!payload || typeof payload !== 'object' || !Array.isArray(payload.targets)) return;
    const targets = payload.targets.filter((target) => target?.targetId
      && Object.hasOwn(TARGET_CATEGORIES, target.kind) && target.kind !== 'recent');
    const signature = JSON.stringify(targets);
    if (signature === state.webTargetsSignature) return;
    state.webTargetsSignature = signature;
    state.webTargets = targets;
    if (state.webSelectedTarget && state.webSelectedTarget.targetId) {
      const fresh = state.webTargets.find((t) => (
        t && t.targetId === state.webSelectedTarget.targetId && t.kind === state.webSelectedTarget.kind
      ));
      if (fresh) {
        state.webSelectedTarget = { ...state.webSelectedTarget, ...fresh };
        saveWebSelectedTarget(state.webSelectedTarget);
      }
    }
    renderWebQuickBar();
    if (state.webTargetMenuOpen) renderWebTargetMenu();
  }

  function compareSemver(a, b) {
    const parse = (v) => String(v || '').trim().replace(/^v/i, '').split('-')[0].split('.').map((n) => Number.parseInt(n, 10) || 0);
    const pa = parse(a);
    const pb = parse(b);
    for (let i = 0; i < 3; i++) {
      const diff = (pa[i] || 0) - (pb[i] || 0);
      if (diff !== 0) return diff > 0 ? 1 : -1;
    }
    return 0;
  }

  function isHelperOutdated() {
    const hv = state.helperInfo && typeof state.helperInfo.v === 'string' ? state.helperInfo.v.trim() : '';
    return Boolean(state.helperOnline && hv && compareSemver(hv, PANEL_VERSION) < 0);
  }

  function effectiveBinding() {
    if (IS_WEB_SURFACE) {
      const picked = state.webSelectedTarget;
      if (state.helperOnline && picked && picked.kind && picked.kind !== 'none' && picked.targetId) {
        const label = KIND_LABELS[picked.kind] || '对话';
        const title = picked.title || picked.targetId || '已选对话';
        const composerKind = picked.kind === 'session'
          ? '会话输入框'
          : (picked.kind === 'dm' ? '私聊输入框' : (picked.kind === 'general' ? '大厅输入框' : '群聊输入框'));
        return {
          kind: picked.kind,
          kindLabel: label,
          title,
          targetId: picked.targetId || '',
          targetKey: makeTargetKey(picked.kind, picked.targetId, title),
          composerKind,
          draftText: '',
          draftWhere: `${label} · ${title}`,
          inheritedModel: picked.inheritedModel || null,
          contextCount: null,
          workdir: picked.workdir || '',
          peerUid: picked.peerUid || '',
          assistantId: picked.assistantId || '',
          assistantName: picked.assistantName || '',
          agent: picked.agent || '',
          isChat: picked.kind === 'dm' || picked.kind === 'group' || picked.kind === 'general',
          source: 'web-pick',
        };
      }
    } else {
      const ctx = state.helperOnline && state.activeContext && state.activeContext.kind && state.activeContext.kind !== 'none'
        ? state.activeContext
        : null;

      if (ctx) {
        const label = KIND_LABELS[ctx.kind] || '窗口';
        const title = ctx.title || ctx.targetId || '当前窗口';
        return {
          kind: ctx.kind,
          kindLabel: label,
          title,
          targetId: ctx.targetId || '',
          targetKey: makeTargetKey(ctx.kind, ctx.targetId, title),
          composerKind: ctx.composerKind || '',
          draftText: typeof ctx.draftText === 'string' ? ctx.draftText : '',
          draftWhere: ctx.draftWhere || `${label} · ${title}`,
          inheritedModel: ctx.inheritedModel || null,
          contextCount: typeof ctx.contextCount === 'number' ? Math.max(0, Math.min(MAX_CONTEXT_LIMIT, ctx.contextCount)) : null,
          workdir: ctx.workdir || '',
          peerUid: ctx.peerUid || '',
          assistantId: ctx.assistantId || '',
          assistantName: ctx.assistantName || '',
          agent: ctx.agent || '',
          isChat: ctx.kind === 'dm' || ctx.kind === 'group' || ctx.kind === 'general',
          source: 'helper',
        };
      }
    }

    if (refreshSdkBound()) {
      const title = (state.sessionInfo && (state.sessionInfo.title || state.sessionInfo.agent)) || '当前工作会话';
      const tid = state.sessionInfo?.sessionKey || '';
      const sdkTarget = IS_WEB_SURFACE && state.helperOnline
        ? state.webTargets.find((target) => target.kind === 'session' && target.targetId === tid)
        : null;
      return {
        kind: 'session',
        kindLabel: '会话',
        title,
        targetId: tid,
        targetKey: makeTargetKey('session', tid, title),
        composerKind: '会话输入框',
        draftText: '',
        draftWhere: `会话 · ${title}`,
        inheritedModel: sdkTarget?.inheritedModel || null,
        contextCount: null,
        workdir: sdkTarget?.workdir || (state.sessionInfo && state.sessionInfo.workdir) || '',
        isChat: false,
        source: 'sdk',
      };
    }

    return {
      kind: 'none',
      kindLabel: '',
      title: '',
      targetId: '',
      targetKey: 'none',
      composerKind: '',
      draftText: '',
      draftWhere: '',
      inheritedModel: null,
      contextCount: null,
      workdir: '',
      isChat: false,
      source: 'none',
    };
  }

  function isMiraBotBinding(b, activeCtx) {
    const id = String((activeCtx && activeCtx.assistantId) || (b && b.assistantId) || '').trim().toLowerCase();
    const peerUid = String((activeCtx && activeCtx.peerUid) || (b && b.peerUid) || '').trim().toLowerCase();
    const name = String((activeCtx && activeCtx.assistantName) || (b && b.assistantName) || (b && b.title) || '').trim();
    return id === 'matrix' || peerUid === 'ai-matrix' || /^mira\s*bot$/i.test(name);
  }

  function currentAuditMeta(b) {
    if (b.kind === 'session') {
      const name = b.title || '当前项目';
      return {
        btnLabel: '本项目规则瘦身建议',
        scopeShort: `工作会话「${name}」`,
        scopeHint: `范围：工作会话「${name}」· 零文件改动`,
      };
    }
    if (b.kind === 'dm' && !isMiraBotBinding(b, state.activeContext)) {
      const name = b.title || '当前 Bot';
      return {
        btnLabel: '该 Bot 规则瘦身建议',
        scopeShort: `Bot 私聊「${name}」`,
        scopeHint: `范围：Bot 私聊「${name}」· 零文件改动`,
      };
    }
    return {
      btnLabel: '公共规则瘦身建议',
      scopeShort: '公共活规则',
      scopeHint: '范围：公共活规则 · 零文件改动',
    };
  }

  function getDraftEntry(targetKey) {
    const key = targetKey || 'none';
    let entry = state.draftStore.get(key);
    if (!entry) {
      entry = { text: '', dirty: false, cleared: false, conflict: null, lastLive: '' };
      state.draftStore.set(key, entry);
    }
    return entry;
  }

  function draftStorageKey(key) {
    return IS_WEB_SURFACE ? `${key}.${CLIENT_SURFACE}` : key;
  }

  async function storageGet(key) {
    if (!hasSpace || !space.storage) return null;
    try {
      const r = await space.storage.get(key);
      return r && typeof r === 'object' && 'value' in r ? r.value : r;
    } catch (_) {
      return null;
    }
  }

  async function storageSet(key, value) {
    if (!hasSpace || !space.storage) return;
    try {
      await safePromise(space.storage.set(key, value));
    } catch (_) { /* ignore */ }
  }

  async function storageRemove(key) {
    if (!hasSpace || !space.storage) return;
    try {
      await safePromise(space.storage.remove(key));
    } catch (_) { /* ignore */ }
  }

  function persistDraftStore() {
    const out = {};
    let count = 0;
    for (const [k, v] of state.draftStore.entries()) {
      if (!v || !v.dirty) continue;
      out[k] = {
        text: String(v.text || ''),
        dirty: true,
        lastLive: String(v.lastLive || ''),
      };
      count += 1;
      if (count >= 30) break;
    }
    return storageSet(draftStorageKey('ui.drafts'), out);
  }

  async function persistUndoStore() {
    const out = {};
    let latest = null;
    let count = 0;
    for (const [k, rec] of state.undoByTarget.entries()) {
      if (!rec || typeof rec.text !== 'string') continue;
      out[k] = rec;
      if (!latest || (rec.at || 0) >= (latest.at || 0)) latest = rec;
      count += 1;
      if (count >= 20) break;
    }
    await storageSet(draftStorageKey('undo.byTarget'), out);
    if (latest) return storageSet(draftStorageKey('undo.draft'), latest);
    return storageRemove(draftStorageKey('undo.draft'));
  }

  function getUndoForBinding(b) {
    if (!b) return null;
    const direct = state.undoByTarget.get(b.targetKey);
    if (direct && typeof direct.text === 'string') return direct;
    if (b.targetId) {
      for (const rec of state.undoByTarget.values()) {
        if (rec && rec.targetId && rec.targetId === b.targetId && typeof rec.text === 'string') return rec;
      }
    }
    return null;
  }

  function renderDraftDirtyTag() {
    const b = effectiveBinding();
    const entry = getDraftEntry(b.targetKey);
    if (el.draftDirtyTag && el.draftDirtyTag.classList) {
      el.draftDirtyTag.classList.toggle('hidden', !entry.dirty);
    }
  }

  function renderDraftConflictBar() {
    if (!el.draftConflictBar) return;
    const b = effectiveBinding();
    const entry = getDraftEntry(b.targetKey);
    const hasConflict = Boolean(entry.dirty && entry.conflict && typeof entry.conflict.mainText === 'string');
    if (el.draftConflictBar.classList) {
      el.draftConflictBar.classList.toggle('hidden', !hasConflict);
    }
    if (!hasConflict) {
      state.conflictPreviewOpen = false;
      if (el.draftConflictPreview && el.draftConflictPreview.classList) {
        el.draftConflictPreview.classList.add('hidden');
      }
      return;
    }
    const isOfflineConflict = entry.conflict.label === '离线草稿';
    if (el.draftConflictText) {
      el.draftConflictText.textContent = isOfflineConflict
        ? '检测到你在离线期间另有一份手改草稿，请选择保留当前手改稿或采用离线草稿'
        : '主输入框内容已变化，已保留你的手改稿。';
    }
    if (el.draftConflictPreview) {
      el.draftConflictPreview.textContent = entry.conflict.mainText;
      if (el.draftConflictPreview.classList) {
        el.draftConflictPreview.classList.toggle('hidden', !state.conflictPreviewOpen);
      }
    }
    if (el.btnToggleMainPreview) {
      el.btnToggleMainPreview.textContent = isOfflineConflict
        ? (state.conflictPreviewOpen ? '收起离线草稿' : '查看离线草稿')
        : (state.conflictPreviewOpen ? '收起主框内容' : '查看主框内容');
      setAttr(el.btnToggleMainPreview, 'aria-expanded', String(state.conflictPreviewOpen));
    }
    if (el.btnUseMainDraft) {
      el.btnUseMainDraft.textContent = isOfflineConflict ? '采用离线草稿' : '采用主框内容';
    }
  }

  function updatePrimaryEmphasis() {
    const hasText = Boolean(String(el.draftBox.value || '').trim());
    if (el.btnStuck && el.btnStuck.classList) {
      el.btnStuck.classList.toggle('is-emphasized', !hasText);
    }
    if (el.btnPolish && el.btnPolish.classList) {
      el.btnPolish.classList.toggle('is-emphasized', hasText);
    }
  }

  function updateHeartbeatStatus(hb) {
    const now = Date.now();
    if (hb && typeof hb === 'object') {
      const seq = typeof hb.seq === 'number' ? hb.seq : -1;
      const at = typeof hb.at === 'number' ? hb.at : 0;
      const changed = (seq !== -1 && seq !== state.lastHbSeq) || (at > 0 && at !== state.lastHbAt);
      if (changed) {
        state.lastHbSeq = seq;
        state.lastHbAt = at;
        // The first record may be a cached heartbeat from a stopped host.
        if (!IS_WEB_SURFACE || at === 0 || Math.abs(now - at) < HB_OFFLINE_MS) {
          state.lastHbSeenLocalAt = now;
        }
      }
      state.helperInfo = hb;
    }
    state.helperOnline = state.lastHbSeenLocalAt > 0 && (now - state.lastHbSeenLocalAt < HB_OFFLINE_MS);
    return state.helperOnline;
  }

  function getStoreInstallCmd(osKey) {
    const commands = { win: STORE_INSTALL_CMD_WIN, mac: STORE_INSTALL_CMD_MAC, linux: STORE_INSTALL_CMD_LINUX };
    return commands[osKey || state.installOs] || STORE_INSTALL_CMD_MAC;
  }

  function clearGuideTimers() {
    if (state.guideShowTimer !== null) {
      clearTimeout(state.guideShowTimer);
      state.guideShowTimer = null;
    }
    if (state.guideHideTimer !== null) {
      clearTimeout(state.guideHideTimer);
      state.guideHideTimer = null;
    }
  }

  function renderQuickGuideLang() {
    const isEn = state.guideLang === 'en';
    if (el.guideTitleText) el.guideTitleText.textContent = isEn ? 'Poteto Advisor · Guide' : '土豆参谋 · 使用说明';
    if (el.guideBadgeText) el.guideBadgeText.textContent = isEn ? 'Fill only, no send' : '只回填不发送';
    if (el.btnGuideLang) el.btnGuideLang.textContent = isEn ? '中文' : 'EN';
    if (el.guideBodyZh && el.guideBodyZh.classList) el.guideBodyZh.classList.toggle('hidden', isEn);
    if (el.guideBodyEn && el.guideBodyEn.classList) el.guideBodyEn.classList.toggle('hidden', !isEn);
  }

  function setQuickGuideOpen(open, opts = {}) {
    clearGuideTimers();
    const next = Boolean(open);
    state.guideOpen = next;
    if (!next) {
      state.guidePinned = false;
    } else if (typeof opts.pinned === 'boolean') {
      state.guidePinned = opts.pinned;
    }
    if (next) {
      renderQuickGuideLang();
      if (state.ctxMenuOpen) setCtxMenuOpen(false);
      if (state.strategyMenuOpen) setStrategyMenuOpen(false);
      if (state.webTargetMenuOpen) setWebTargetMenuOpen(false);
    }
    if (el.quickGuideCard && el.quickGuideCard.classList) {
      el.quickGuideCard.classList.toggle('hidden', !next);
    }
    if (el.btnQuickGuide) {
      if (el.btnQuickGuide.classList) el.btnQuickGuide.classList.toggle('is-active', next);
      setAttr(el.btnQuickGuide, 'aria-expanded', String(next));
    }
    if (USE_GUIDE_DRAWER) {
      if (next && !el.quickGuideDrawer.open) el.quickGuideDrawer.showModal();
      if (!next && el.quickGuideDrawer.open) el.quickGuideDrawer.close();
    }
    if (!next && opts.returnFocus) {
      safeFocus(el.btnQuickGuide);
    }
  }

  function scheduleQuickGuideShow() {
    if (TOUCH_LAYOUT) return;
    if (state.guideHideTimer !== null) {
      clearTimeout(state.guideHideTimer);
      state.guideHideTimer = null;
    }
    if (state.guideOpen) return;
    if (state.guideShowTimer !== null) clearTimeout(state.guideShowTimer);
    state.guideShowTimer = setTimeout(() => {
      state.guideShowTimer = null;
      setQuickGuideOpen(true);
    }, 120);
  }

  function scheduleQuickGuideHide() {
    if (TOUCH_LAYOUT) return;
    if (state.guideShowTimer !== null) {
      clearTimeout(state.guideShowTimer);
      state.guideShowTimer = null;
    }
    if (state.guidePinned || !state.guideOpen) return;
    if (state.guideHideTimer !== null) clearTimeout(state.guideHideTimer);
    state.guideHideTimer = setTimeout(() => {
      state.guideHideTimer = null;
      if (!state.guidePinned) setQuickGuideOpen(false);
    }, 180);
  }

  function renderOfflineBar() {
    if (!el.offlineBar || !el.offlineBar.classList) return;
    const show = Boolean(state.initialized && !state.helperOnline && (!IS_MOBILE || !canSessionSend()));
    el.offlineBar.classList.toggle('hidden', !show);
    if (IS_WEB_SURFACE) {
      if (show && el.offlineMsg && IS_MOBILE) {
        el.offlineMsg.textContent = '请在工作会话旁打开土豆参谋，即可使用手机基础模式。';
      } else if (show && el.offlineMsg) {
        el.offlineMsg.textContent = canSessionSend()
          ? '网页端基础模式：已隔离桌面端本机助手（仅绑定桌面端主窗口），防止错绑会话或误回填；当前可走工作会话 + 一键复制，如需自动抓框与回填请使用 Mira 桌面端。'
          : '网页端已隔离桌面端本机助手（仅绑定桌面端主窗口），防止错绑会话或误回填；在工作会话旁打开可用基础模式，如需自动抓框与一键回填请使用 Mira 桌面端。';
      }
      for (const node of [el.btnReconnect, el.btnCopyInstallCmd, el.btnToggleHelp, el.offlineHelp]) {
        if (node && node.classList) node.classList.add('hidden');
      }
      if (el.btnToggleHelp) setAttr(el.btnToggleHelp, 'aria-expanded', 'false');
      return;
    }
    if (show && el.offlineMsg) {
      el.offlineMsg.textContent = canSessionSend()
        ? '基础功能开箱即用（走当前工作会话 + 一键复制）；如需自动抓框、一键回填与抽屉切模型，请安装本机助手（支持 macOS / Windows / Linux 登录自启）。'
        : '本机助手未连接：在工作会话旁打开即可开箱使用基础功能；如需私聊/群聊、自动抓框、一键回填与抽屉切模型，请安装本机助手（支持 macOS / Windows / Linux 登录自启）。';
    }
    const osKey = state.installOs;
    const activeCmd = getStoreInstallCmd(osKey);
    if (el.offlineCmdTitle) {
      el.offlineCmdTitle.textContent = osKey === 'win'
        ? '商店用户一键安装（Windows PowerShell，复用 Mira 内置 Node）：'
        : osKey === 'linux'
          ? '商店用户一键安装（Linux 终端，使用 Node 22+ 或 Mira 内置 Node）：'
          : '商店用户一键安装（macOS 终端，复用 Mira 内置 Node）：';
    }
    for (const [key, button] of [['mac', el.btnOsMac], ['win', el.btnOsWin], ['linux', el.btnOsLinux]]) {
      if (!button || !button.classList) continue;
      button.classList.toggle('active', osKey === key);
      setAttr(button, 'aria-selected', String(osKey === key));
    }
    if (el.offlineStoreCmd && el.offlineStoreCmd.textContent !== activeCmd) {
      el.offlineStoreCmd.textContent = activeCmd;
    }
    if (el.offlineHelp && el.offlineHelp.classList) {
      el.offlineHelp.classList.toggle('hidden', !(show && state.offlineHelpOpen));
    }
    if (el.btnToggleHelp) {
      setAttr(el.btnToggleHelp, 'aria-expanded', String(Boolean(show && state.offlineHelpOpen)));
    }
  }

  function renderVersionBar() {
    if (!el.versionBar || !el.versionBar.classList) return;
    const hv = state.helperInfo && typeof state.helperInfo.v === 'string' ? state.helperInfo.v.trim() : '';
    const show = Boolean(state.initialized && isHelperOutdated() && state.versionDismissed !== hv);
    el.versionBar.classList.toggle('hidden', !show);
    if (show && el.versionMsg) {
      el.versionMsg.textContent = `本机助手版本落后（当前 v${hv}，面板 v${PANEL_VERSION}）：请重新运行助手安装脚本同步升级，避免继续运行旧快照。`;
    }
  }

  function renderAuditEntry(b) {
    const meta = currentAuditMeta(b);
    if (el.auditBtnLabel) el.auditBtnLabel.textContent = meta.btnLabel;
    if (el.auditScopeHint) el.auditScopeHint.textContent = meta.scopeHint;
  }

  function ctxTargetKey(b) {
    if (b && b.targetId) return String(b.targetId);
    return (b && b.targetKey) || 'none';
  }

  function clampCtxLimitValue(v) {
    const n = Math.round(Number(v));
    if (!Number.isFinite(n)) return DEFAULT_CONTEXT_LIMIT;
    return Math.max(1, Math.min(MAX_CONTEXT_LIMIT, n));
  }

  function parseContextLimitInput(raw) {
    const s = String(raw == null ? '' : raw).trim();
    if (!s || !/^[+-]?\d+(?:\.\d+)?$/.test(s)) {
      return { ok: false, error: '请输入 1～50 之间的整数' };
    }
    const num = Math.round(Number(s));
    if (!Number.isFinite(num)) {
      return { ok: false, error: '请输入 1～50 之间的整数' };
    }
    if (num < 1) return { ok: true, value: 1, clamped: true, clampDir: 'min' };
    if (num > MAX_CONTEXT_LIMIT) return { ok: true, value: MAX_CONTEXT_LIMIT, clamped: true, clampDir: 'max' };
    return { ok: true, value: num, clamped: String(num) !== s, clampDir: '' };
  }

  function getContextLimitForBinding(b) {
    const key = ctxTargetKey(b);
    const saved = state.contextLimitByTarget.get(key);
    if (typeof saved === 'number' && Number.isFinite(saved) && saved >= 1 && saved <= MAX_CONTEXT_LIMIT) {
      return Math.round(saved);
    }
    return DEFAULT_CONTEXT_LIMIT;
  }

  function setContextLimitForBinding(b, nextLimit) {
    const key = ctxTargetKey(b);
    const val = clampCtxLimitValue(nextLimit);
    if (state.contextLimitByTarget.has(key)) state.contextLimitByTarget.delete(key);
    state.contextLimitByTarget.set(key, val);
    while (state.contextLimitByTarget.size > MAX_REMEMBERED_CTX_TARGETS) {
      const oldest = state.contextLimitByTarget.keys().next().value;
      if (oldest === undefined) break;
      state.contextLimitByTarget.delete(oldest);
    }
    state.contextLimit = val;
    return val;
  }

  function setCtxLimitError(msg) {
    if (!el.ctxLimitErr) return;
    const text = String(msg || '').trim();
    el.ctxLimitErr.textContent = text;
    if (el.ctxLimitErr.classList) el.ctxLimitErr.classList.toggle('hidden', !text);
  }

  function updateCtxLimitWarn(numToCheck) {
    if (!el.ctxLimitWarn) return;
    const show = typeof numToCheck === 'number' && Number.isFinite(numToCheck) && numToCheck > CONTEXT_LIMIT_WARN_THRESHOLD;
    if (show) el.ctxLimitWarn.textContent = '条数越多耗时与额度越高';
    if (el.ctxLimitWarn.classList) el.ctxLimitWarn.classList.toggle('hidden', !show);
  }

  function supportsContextModes() {
    return Boolean(state.helperOnline && state.helperInfo?.contextSelection);
  }

  function currentContextMode(b) {
    if (IS_MOBILE && !state.helperOnline) return 'recent';
    if (supportsContextModes() && state.contextChoice?.targetKey === b.targetKey) return state.contextChoice.mode;
    return state.includeContext ? 'recent' : 'draft';
  }

  function renderContextSelection() {
    const preview = state.contextPreview;
    const selected = state.contextChoice?.ids || new Set();
    const messages = preview?.messages || [];
    el.ctxMessageStatus.textContent = preview?.error || (preview?.loading
      ? '正在读取当前对话…'
      : messages.length ? `已选 ${selected.size} 条 · 列表最多 ${MAX_CONTEXT_LIMIT} 条` : '当前对话暂无可选消息');
    el.btnUseSelection.disabled = !selected.size || Boolean(preview?.loading || preview?.error);
    for (const input of el.ctxMessages.querySelectorAll('[data-message-id]')) {
      input.checked = selected.has(input.dataset.messageId);
    }
  }

  async function loadContextMessages(b) {
    const preview = { loading: true, messages: [] };
    state.contextPreview = preview;
    el.ctxMessages.innerHTML = '';
    renderContextSelection();
    try {
      const result = await helperCall('contextMessages', { binding: { kind: b.kind, targetId: b.targetId } }, 12000, {
        shouldStop: () => state.contextPreview !== preview || !state.helperOnline,
      });
      if (state.contextPreview !== preview || effectiveBinding().targetKey !== b.targetKey) return;
      if (result?.targetId !== b.targetId || result.kind !== b.kind || !Array.isArray(result.messages)) {
        throw new Error('当前对话发生变化，请刷新消息列表');
      }
      preview.messages = result.messages.slice(-MAX_CONTEXT_LIMIT);
      const ids = state.contextChoice.ids;
      const available = new Set(preview.messages.map((message) => message.id).filter(Boolean));
      for (const id of ids) if (!available.has(id)) ids.delete(id);
      el.ctxMessages.innerHTML = preview.messages.map((message) => `
        <label class="ctx-message">
          <input type="checkbox" data-message-id="${esc(message.id)}" ${message.id ? '' : 'disabled'}>
          <span><strong>${esc([message.sequence, message.role, message.who, message.time].filter(Boolean).join(' · '))}</strong>
          <span class="ctx-message-preview">${esc(message.preview)}</span></span>
        </label>`).join('');
      el.ctxMessages.querySelectorAll('[data-message-id]').forEach((input) => {
        input.addEventListener('change', () => {
          if (!input.dataset.messageId || state.contextPreview !== preview) return;
          if (input.checked) ids.add(input.dataset.messageId);
          else ids.delete(input.dataset.messageId);
          renderContextSelection();
          renderBindingBar();
        });
      });
    } catch (error) {
      if (state.contextPreview === preview && error.code !== 'cancelled') preview.error = error.message || '读取消息失败，请刷新重试';
    } finally {
      if (state.contextPreview === preview) {
        preview.loading = false;
        renderContextSelection();
        renderBindingBar();
      }
    }
  }

  function chooseContextMode(mode) {
    const b = effectiveBinding();
    if (!supportsContextModes() || (!b.targetId && mode === 'selected')) return;
    const prior = state.contextChoice;
    state.contextChoice = { targetKey: b.targetKey, mode, ids: prior?.targetKey === b.targetKey ? prior.ids : new Set() };
    state.includeContext = mode !== 'draft';
    if (mode === 'selected') {
      loadContextMessages(b);
    } else {
      state.contextPreview = null;
      if (mode === 'draft') setCtxMenuOpen(false, { returnFocus: true });
    }
    setCtxLimitError('');
    renderBindingBar();
    savePrefs();
  }

  function renderCtxLimitMenu(b, limit) {
    const category = TARGET_CATEGORIES[b.kind]?.label || b.kindLabel;
    $('ctxSourceLabel').textContent = b.title ? [category, b.title].filter(Boolean).join(' · ') : '当前未选对话';
    const mode = currentContextMode(b);
    el.contextModes.classList.toggle('hidden', !supportsContextModes());
    el.ctxRecentControls.classList.toggle('hidden', supportsContextModes() && mode !== 'recent');
    el.ctxSelection.classList.toggle('hidden', mode !== 'selected');
    $('btnContextSelected').disabled = !b.targetId;
    $('btnContextAll').disabled = !b.targetId;
    for (const [kind, id] of Object.entries({ recent: 'btnContextRecent', all: 'btnContextAll', selected: 'btnContextSelected', draft: 'btnContextDraft' })) {
      const button = $(id);
      button.classList.toggle('active', kind === mode);
      setAttr(button, 'aria-pressed', String(kind === mode));
    }
    if (el.ctxLimitMeta) {
      if (typeof b.contextCount === 'number') {
        el.ctxLimitMeta.textContent = b.contextCount === 0
          ? '本会话暂无消息'
          : b.contextCount === MAX_CONTEXT_LIMIT ? `最多读取 ${MAX_CONTEXT_LIMIT} 条` : `本会话共 ${b.contextCount} 条`;
      } else {
        el.ctxLimitMeta.textContent = '仅记住本会话';
      }
    }
    if (el.ctxLimitPresets && hasFn(el.ctxLimitPresets, 'querySelectorAll')) {
      el.ctxLimitPresets.querySelectorAll('[data-ctx-preset]').forEach((btn) => {
        const val = Number(btn && btn.dataset && btn.dataset.ctxPreset);
        if (btn && btn.classList) btn.classList.toggle('active', val === limit);
      });
    }
    const inputFocused = typeof document !== 'undefined' && document.activeElement === el.ctxLimitInput;
    if (el.ctxLimitInput && !inputFocused) {
      el.ctxLimitInput.value = String(limit);
    }
    const rawVal = el.ctxLimitInput && inputFocused ? Number(el.ctxLimitInput.value) : limit;
    updateCtxLimitWarn(mode === 'recent' ? (Number.isFinite(rawVal) && rawVal > 0 ? rawVal : limit) : null);
    if (mode === 'all') {
      el.ctxLimitWarn.textContent = `最多带入最近 ${MAX_CONTEXT_LIMIT} 条，每条正文最多 420 字。条数越多耗时与额度越高。`;
      el.ctxLimitWarn.classList.remove('hidden');
    }
  }

  function setCtxMenuOpen(open, opts = {}) {
    const next = Boolean(open);
    if (next && IS_MOBILE && !state.helperOnline) return;
    state.ctxMenuOpen = next;
    if (next && TOUCH_LAYOUT && state.modelDrawerOpen) setModelDrawerOpen(false);
    if (next && state.strategyMenuOpen) setStrategyMenuOpen(false);
    if (next && state.guideOpen) setQuickGuideOpen(false);
    if (next && state.webTargetMenuOpen) setWebTargetMenuOpen(false);
    if (el.ctxPicker && el.ctxPicker.classList) el.ctxPicker.classList.toggle('is-open', next);
    if (el.ctxLimitMenu && el.ctxLimitMenu.classList) el.ctxLimitMenu.classList.toggle('hidden', !next);
    if (el.btnCtxLimit && hasFn(el.btnCtxLimit, 'setAttribute')) {
      el.btnCtxLimit.setAttribute('aria-expanded', next ? 'true' : 'false');
    }
    if (next) {
      setCtxLimitError('');
      const b = effectiveBinding();
      const limit = getContextLimitForBinding(b);
      if (el.ctxLimitInput) el.ctxLimitInput.value = String(limit);
      renderCtxLimitMenu(b, limit);
      if (currentContextMode(b) === 'selected') loadContextMessages(b);
      if (TOUCH_LAYOUT) safeFocus($('btnCloseContext'));
    } else {
      state.contextPreview = null;
      if (opts.returnFocus) safeFocus(el.btnCtxLimit);
    }
  }

  function applyContextLimitChoice(nextLimit, { fromCustom = false, clampedDir = '' } = {}) {
    const b = effectiveBinding();
    const val = setContextLimitForBinding(b, nextLimit);
    state.contextChoice = null;
    state.includeContext = true;
    setCtxLimitError('');
    setCtxMenuOpen(false, { returnFocus: true });
    renderBindingBar();
    savePrefs();
    const parts = [`本会话上文上限已设为 ${val} 条`];
    if (clampedDir === 'max') parts.push(`已自动夹紧至上限 ${MAX_CONTEXT_LIMIT} 条`);
    else if (clampedDir === 'min') parts.push('已自动夹紧至下限 1 条');
    if (typeof b.contextCount === 'number' && b.contextCount > 0 && b.contextCount < val) {
      parts.push(`当前共 ${b.contextCount} 条将全部带入`);
    }
    if (val > CONTEXT_LIMIT_WARN_THRESHOLD) {
      parts.push('条数越多耗时与额度越高');
    }
    toast(parts.join(' · '));
  }

  function setWebTargetMenuOpen(open, opts = {}) {
    const next = Boolean(open && IS_WEB_SURFACE && state.helperOnline);
    state.webTargetMenuOpen = next;
    if (next && TOUCH_LAYOUT && state.modelDrawerOpen) setModelDrawerOpen(false);
    if (next && state.ctxMenuOpen) setCtxMenuOpen(false);
    if (next && state.strategyMenuOpen) setStrategyMenuOpen(false);
    if (next && state.guideOpen) setQuickGuideOpen(false);
    if (el.bindTargetWrap && el.bindTargetWrap.classList) {
      el.bindTargetWrap.classList.toggle('is-open', next);
    }
    if (el.webTargetMenu && el.webTargetMenu.classList) {
      el.webTargetMenu.classList.toggle('hidden', !next);
    }
    setAttr(el.btnWebTargetTrigger, 'aria-expanded', String(next));
    if (next) {
      const kind = effectiveBinding().kind;
      const availableKinds = new Set(state.webTargets.map((target) => target.kind));
      const category = [kind, 'session', 'dm', 'group', 'general'].find((candidate) => availableKinds.has(candidate)) || 'recent';
      selectTargetCategory(category);
      safeFocus(TOUCH_LAYOUT ? $('btnCloseTarget') : el.webTargetSearch);
      if (!state.webTargets.length && state.helperOnline) {
        helperCall('listTargets', {}, 6000)
          .then((res) => { if (res && Array.isArray(res.targets)) applyWebTargets(res); })
          .catch(() => {});
      }
    } else if (opts && opts.returnFocus) {
      safeFocus(el.btnWebTargetTrigger);
    }
  }

  function selectWebTarget(target, opts = {}) {
    if (!target || !target.targetId) return;
    const prevKey = state.lastTargetKey;
    state.webSelectedTarget = { ...target };
    saveWebSelectedTarget(state.webSelectedTarget);
    if (opts.closeMenu) setWebTargetMenuOpen(false, { returnFocus: Boolean(opts.returnFocus) });
    const nextB = effectiveBinding();
    state.lastTargetKey = nextB.targetKey;
    if (prevKey !== nextB.targetKey) {
      handleTargetSwitch(nextB, prevKey);
    }
    renderBindingBar();
    toast(`已选择：${nextB.kindLabel} · ${nextB.title}`);
  }

  function renderWebQuickBar() {
    if (!el.webQuickBar) return;
    const show = Boolean(IS_WEB_SURFACE && !TOUCH_LAYOUT && state.helperOnline && state.webTargets.length > 0);
    if (el.webQuickBar.classList) el.webQuickBar.classList.toggle('hidden', !show);
    if (!show) {
      state.lastWebQuickBarSig = '';
      return;
    }
    const items = getWebQuickTargets(5);
    const curKey = effectiveBinding().targetKey;
    const sig = items.map((it) => (
      `${it.key}:${it.target.title || ''}:${it.pinned ? 1 : 0}:${it.key === curKey ? 1 : 0}`
    )).join('|');
    if (sig === state.lastWebQuickBarSig) return;
    state.lastWebQuickBarSig = sig;

    el.webQuickBar.innerHTML = items.map((it) => {
      const t = it.target;
      const isAct = it.key === curKey;
      const kLabel = KIND_LABELS[t.kind] || '对话';
      const title = t.title || t.targetId;
      const star = it.pinned ? '<span class="web-quick-pin-star" aria-hidden="true">★</span>' : '';
      return `<button type="button" class="web-quick-chip${isAct ? ' is-active' : ''}" data-web-quick-key="${esc(it.key)}" title="${esc(kLabel + ' · ' + title)}">${star}<span class="web-quick-chip-label">${esc(title)}</span></button>`;
    }).join('');

    if (hasFn(el.webQuickBar, 'querySelectorAll')) {
      el.webQuickBar.querySelectorAll('[data-web-quick-key]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const pickedKey = (btn && btn.dataset && btn.dataset.webQuickKey) || '';
          const match = items.find((it) => it.key === pickedKey);
          if (match) selectWebTarget(match.target, { closeMenu: state.webTargetMenuOpen });
        });
      });
    }
  }

  function selectTargetCategory(kind) {
    state.webTargetCategory = kind;
    state.webTargetSearch = '';
    el.webTargetSearch.value = '';
    for (const [key, category] of Object.entries(TARGET_CATEGORIES)) {
      setAttr($(category.button), 'aria-pressed', String(key === kind));
    }
    el.webTargetSearch.placeholder = `搜索${TARGET_CATEGORIES[kind].label}`;
    renderWebTargetMenu();
    el.webTargetOptions.scrollTop = 0;
  }

  function renderWebTargetMenu() {
    const all = state.webTargets;
    const kind = state.webTargetCategory;
    const q = state.webTargetSearch.trim().toLowerCase();
    const pinned = new Set(state.webPinnedTargetKeys);
    const current = effectiveBinding().targetKey;
    const items = kind === 'recent'
      ? getWebQuickTargets(5).map(({ target }) => target)
      : all.filter((target) => target.kind === kind).sort((a, b) => (
          Number(b.lastActiveAt || 0) - Number(a.lastActiveAt || 0)
          || Number(b.lastSeq || 0) - Number(a.lastSeq || 0)
        ));
    const visible = items.filter((target) => {
      const label = KIND_LABELS[target.kind] || '';
      return `${label} ${target.title || ''} ${target.targetId} ${target.agent || ''}`.toLowerCase().includes(q);
    });
    const signature = JSON.stringify([kind, q, current, all.length, visible.map((target) => [
      target.kind, target.targetId, target.title, pinned.has(`${target.kind}:${target.targetId}`),
    ])]);
    if (signature === state.lastWebTargetOptionsSig) return;
    state.lastWebTargetOptionsSig = signature;

    if (!visible.length) {
      const message = !all.length ? '正在加载对话列表…' : q ? '当前分类没有匹配结果' : '当前分类暂无对话';
      el.webTargetOptions.innerHTML = `<div class="web-target-empty" role="status">${message}</div>`;
      return;
    }

    el.webTargetOptions.innerHTML = visible.map((target) => {
      const key = `${target.kind}:${target.targetId}`;
      const isCurrent = key === current;
      const isPinned = pinned.has(key);
      const title = target.title || target.targetId;
      const pinLabel = isPinned ? '取消置顶' : '置顶';
      const badge = kind === 'recent'
        ? `<span class="web-target-badge" data-kind="${esc(target.kind)}">${esc(KIND_LABELS[target.kind] || '对话')}</span>` : '';
      return `
        <div class="web-target-opt${isCurrent ? ' active' : ''}">
          <button class="web-target-opt-main" type="button" aria-pressed="${isCurrent}" data-web-target-key="${esc(key)}">
            ${badge}<span class="web-target-title">${esc(title)}</span>
            ${isCurrent ? '<span class="web-target-check" aria-hidden="true">✓</span>' : ''}
          </button>
          <button class="web-target-pin-btn${isPinned ? ' is-pinned' : ''}" type="button" data-web-pin="${esc(key)}"
            title="${pinLabel}" aria-label="${pinLabel} ${esc(title)}">${isPinned ? '★' : '☆'}</button>
        </div>`;
    }).join('');

    el.webTargetOptions.querySelectorAll('[data-web-pin]').forEach((button) => {
      button.addEventListener('click', () => {
        const key = button.dataset.webPin;
        toggleWebTargetPin(key);
        const refreshed = Array.from(el.webTargetOptions.querySelectorAll('[data-web-pin]')).find((item) => item.dataset.webPin === key);
        safeFocus(refreshed);
      });
    });
    el.webTargetOptions.querySelectorAll('[data-web-target-key]').forEach((button) => {
      button.addEventListener('click', () => {
        const selected = visible.find((target) => `${target.kind}:${target.targetId}` === button.dataset.webTargetKey);
        if (selected) selectWebTarget(selected, { closeMenu: true, returnFocus: true });
      });
    });
  }

  function renderBindingBar() {
    const b = effectiveBinding();
    const limit = getContextLimitForBinding(b);
    state.contextLimit = limit;
    const contextMode = currentContextMode(b);
    el.ctxPicker.classList.toggle('hidden', IS_MOBILE && !state.helperOnline);
    el.ctxPicker.classList.toggle('with-context-modes', supportsContextModes());

    if (el.bindingBar && el.bindingBar.dataset) el.bindingBar.dataset.kind = b.kind;
    if (el.btnReadDraft && el.btnReadDraft.classList) {
      el.btnReadDraft.classList.toggle('hidden', IS_WEB_SURFACE);
    }
    const showWebPicker = Boolean(IS_WEB_SURFACE && state.helperOnline);
    const targetCategory = TARGET_CATEGORIES[b.kind]?.label || '上下文来源';
    $('mobileTargetKind').textContent = targetCategory;
    $('mobileTargetName').textContent = b.title || '选对话';
    setAttr(el.btnWebTargetTrigger, 'aria-label', b.title ? `选对话，当前${targetCategory}：${b.title}` : '选对话');
    if (el.btnWebTargetTrigger && el.btnWebTargetTrigger.classList) {
      el.btnWebTargetTrigger.classList.toggle('hidden', !showWebPicker);
    }
    if (el.bindTargetWrap && el.bindTargetWrap.classList) {
      el.bindTargetWrap.classList.toggle('is-web-picker', showWebPicker);
    }
    if (el.ctxToggle) el.ctxToggle.checked = contextMode !== 'draft';
    if (el.ctxToggleWrap && el.ctxToggleWrap.classList) {
      el.ctxToggleWrap.classList.toggle('active', state.includeContext);
      el.ctxToggleWrap.classList.toggle('is-high', state.includeContext && limit > CONTEXT_LIMIT_WARN_THRESHOLD);
    }

    if (IS_WEB_SURFACE) {
      if (b.kind !== 'none') {
        const suffix = b.source === 'sdk' && !state.helperOnline ? '（基础模式）' : '';
        const caret = state.helperOnline ? ' ▾' : '';
        el.bindText.textContent = `${b.kindLabel} · ${b.title}${suffix}${caret}`;
        el.bindText.title = state.helperOnline
          ? `当前网页端已选择 ${b.kindLabel}「${b.title}」（已隔离桌面端焦点，点击可切换）`
          : `当前已通过基础模式绑定工作会话「${b.title}」`;
      } else {
        el.bindText.textContent = state.helperOnline
          ? '点此选择当前对话 ▾'
          : '在工作会话旁打开即可使用基础模式';
        el.bindText.title = state.helperOnline
          ? '点此手动选择当前网页端对话（已隔离桌面端焦点与输入框）'
          : '本机助手未连接；启动本机助手或在工作会话旁打开即可使用';
      }
    } else if (b.kind !== 'none') {
      const suffix = b.source === 'sdk' && !state.helperOnline ? '（基础模式）' : '';
      el.bindText.textContent = `${b.kindLabel} · ${b.title}${suffix}`;
      el.bindText.title = b.source === 'sdk'
        ? `当前已通过基础模式绑定工作会话「${b.title}」`
        : `当前已自动绑定 ${b.kindLabel}「${b.title}」`;
    } else if (!state.helperOnline) {
      el.bindText.textContent = '仅本地编辑 · 在工作会话旁打开可用基础模式';
      el.bindText.title = el.bindText.textContent;
    } else {
      el.bindText.textContent = '点击任意会话、Bot 私聊或频道自动绑定';
      el.bindText.title = el.bindText.textContent;
    }

    if (el.ctxToggleLabel) {
      if (contextMode === 'draft') {
        el.ctxToggleLabel.textContent = '仅草稿';
      } else if (contextMode === 'all') {
        el.ctxToggleLabel.textContent = '全部上下文';
      } else if (contextMode === 'selected') {
        el.ctxToggleLabel.textContent = `已选 ${state.contextChoice.ids.size} 条`;
      } else if (b.contextCount === 0) {
        el.ctxToggleLabel.textContent = '暂无上文';
      } else if (typeof b.contextCount === 'number' && b.contextCount > 0 && b.contextCount < limit) {
        el.ctxToggleLabel.textContent = `全部 ${b.contextCount} 条`;
      } else {
        el.ctxToggleLabel.textContent = `最近 ${limit} 条`;
      }
    }

    if (el.btnCtxLimit) {
      const warnSuffix = limit > CONTEXT_LIMIT_WARN_THRESHOLD ? '（条数越多耗时与额度越高）' : '';
      const countNote = typeof b.contextCount === 'number'
        ? (b.contextCount === 0
            ? '当前会话暂无历史消息'
            : `当前会话共 ${b.contextCount} 条，实际带入 ${Math.min(b.contextCount, limit)} 条`)
        : `上限 ${limit} 条`;
      el.btnCtxLimit.title = `选择本会话上下文范围：${countNote}（仅记住当前会话，切到新会话默认回 10 条）${warnSuffix}`;
    }

    renderWebQuickBar();
    renderCtxLimitMenu(b, limit);
    renderAuditEntry(b);
    renderDraftDirtyTag();
    renderDraftConflictBar();
    updatePrimaryEmphasis();
    renderOfflineBar();
    renderVersionBar();
    renderModelSummaryAndDrawer();
  }

  function renderEmptyState() {
    el.resultArea.innerHTML = `
      <div class="empty-state" id="emptyState">
        <div class="empty-title">准备就绪 · 只回填不发送</div>
        <p id="emptyDesc">点「我现在该问什么」可结合上文诊断；写了草稿点「帮我改这句话」对比回填。</p>
      </div>
    `;
  }

  function carryOverOfflineDraft(b) {
    if (!b || b.targetKey === 'none') return;
    const offlineEntry = state.draftStore.get('none');
    if (!offlineEntry || !offlineEntry.dirty || !String(offlineEntry.text || '').trim()) return;
    const nextEntry = getDraftEntry(b.targetKey);
    const incoming = typeof b.draftText === 'string' ? b.draftText : '';
    if (!nextEntry.dirty) {
      if (!incoming.trim()) {
        nextEntry.text = offlineEntry.text;
        nextEntry.dirty = true;
        nextEntry.cleared = false;
        nextEntry.conflict = null;
        nextEntry.lastLive = incoming;
      } else if (normText(incoming) !== normText(offlineEntry.text)) {
        nextEntry.text = offlineEntry.text;
        nextEntry.dirty = true;
        nextEntry.cleared = false;
        nextEntry.conflict = { mainText: incoming };
        nextEntry.lastLive = incoming;
      } else {
        nextEntry.text = incoming;
        nextEntry.dirty = false;
        nextEntry.cleared = false;
        nextEntry.conflict = null;
        nextEntry.lastLive = incoming;
      }
      el.draftBox.value = nextEntry.text;
    } else if (normText(nextEntry.text) !== normText(offlineEntry.text)) {
      nextEntry.conflict = { mainText: offlineEntry.text, label: '离线草稿' };
    }
    state.draftStore.delete('none');
    persistDraftStore();
  }

  function syncLiveDraftFromContext(b, targetSwitched) {
    const entry = getDraftEntry(b.targetKey);
    if (!canUseDesktopComposer()) {
      if (targetSwitched || el.draftBox.value !== entry.text) {
        el.draftBox.value = entry.text;
      }
      renderDraftDirtyTag();
      renderDraftConflictBar();
      updatePrimaryEmphasis();
      return;
    }

    const incoming = typeof b.draftText === 'string' ? b.draftText : '';
    const focused = document.activeElement === el.draftBox;

    // Never silently overwrite manual edits on blur, poll, switch, or reconnect.
    if (entry.dirty) {
      if (el.draftBox.value !== entry.text) el.draftBox.value = entry.text;
      if (incoming !== entry.lastLive) {
        entry.lastLive = incoming;
        const hasOfflineConflict = Boolean(entry.conflict && entry.conflict.label === '离线草稿');
        if (!hasOfflineConflict) {
          if (normText(incoming) === normText(entry.text)) {
            entry.dirty = false;
            entry.conflict = null;
            persistDraftStore();
          } else if (incoming.trim()) {
            entry.conflict = { mainText: incoming };
          }
        }
      }
      renderDraftDirtyTag();
      renderDraftConflictBar();
      updatePrimaryEmphasis();
      return;
    }

    if (entry.cleared) {
      if (targetSwitched) {
        entry.lastLive = incoming;
        el.draftBox.value = '';
      } else if (incoming !== entry.lastLive) {
        if (incoming.trim() !== '') {
          entry.cleared = false;
          entry.text = incoming;
          entry.lastLive = incoming;
          el.draftBox.value = incoming;
        } else {
          entry.lastLive = incoming;
        }
      }
      renderDraftDirtyTag();
      renderDraftConflictBar();
      updatePrimaryEmphasis();
      return;
    }

    if (targetSwitched) {
      entry.lastLive = incoming;
      entry.text = incoming;
      el.draftBox.value = incoming;
    } else if (incoming !== entry.lastLive) {
      entry.lastLive = incoming;
      if (!focused) {
        entry.text = incoming;
        if (normText(el.draftBox.value) !== normText(incoming) || incoming === '') {
          el.draftBox.value = incoming;
        }
      }
    }
    renderDraftDirtyTag();
    renderDraftConflictBar();
    updatePrimaryEmphasis();
  }

  function handleTargetSwitch(b, prevTargetKey) {
    setError('');
    if (state.ctxMenuOpen) setCtxMenuOpen(false, { returnFocus: true });
    if (state.contextChoice && state.contextChoice.targetKey !== b.targetKey) {
      state.includeContext = true;
      state.contextChoice = null;
    }
    if (state.webTargetMenuOpen) setWebTargetMenuOpen(false);
    state.contextLimit = getContextLimitForBinding(b);
    state.undoConflict = null;
    state.conflictPreviewOpen = false;
    if (state.crossSessionTargetKey && b.targetKey === state.crossSessionTargetKey) {
      showCrossSessionNotice('');
    }
    if (prevTargetKey === 'none' && b.targetKey !== 'none') {
      carryOverOfflineDraft(b);
    }
    syncLiveDraftFromContext(b, true);

    const cached = state.resultsByTarget.get(b.targetKey) || null;
    if (cached) {
      state.lastResult = cached;
      renderResult(cached);
    } else {
      state.lastResult = null;
      renderEmptyState();
    }
  }

  // Request-response RPC over plugin storage to local helper.
  async function helperCall(op, args, timeoutMs, opts) {
    if (!hasSpace) throw new Error('未连接到 Mira 插件运行环境');
    const shouldStop = opts && typeof opts.shouldStop === 'function' ? opts.shouldStop : null;
    const id = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
    await storageSet('q.' + id, { op, args: { ...args, ...(IS_WEB_SURFACE ? { clientSurface: CLIENT_SURFACE } : {}) }, at: Date.now() });
    const deadline = Date.now() + (timeoutMs || 15000);
    while (Date.now() < deadline) {
      if (shouldStop && shouldStop()) {
        await storageRemove('q.' + id).catch(() => {});
        const err = new Error('已停止等待');
        err.code = 'cancelled';
        throw err;
      }
      await new Promise((r) => setTimeout(r, 220));
      if (shouldStop && shouldStop()) {
        await storageRemove('q.' + id).catch(() => {});
        const err = new Error('已停止等待');
        err.code = 'cancelled';
        throw err;
      }
      const res = await storageGet('r.' + id);
      if (res && typeof res === 'object') {
        await storageRemove('r.' + id);
        if (res.ok) return res.data;
        const err = new Error(res.err || '助手执行失败');
        err.code = res.code || 'error';
        if (typeof res.currentText === 'string') err.currentText = res.currentText;
        else if (res.details && typeof res.details.currentText === 'string') err.currentText = res.details.currentText;
        if (res.details) err.details = res.details;
        throw err;
      }
    }
    await storageRemove('q.' + id);
    const err = new Error('本机助手响应超时，请稍后重试');
    err.code = 'timeout';
    throw err;
  }

  async function copyText(text) {
    const val = String(text || '');
    if (!val) return { ok: false };
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard && hasFn(navigator.clipboard, 'writeText')) {
        await navigator.clipboard.writeText(val);
        hideManualCopy();
        toast('已复制到剪贴板，手动粘贴进输入框即可');
        return { ok: true };
      }
    } catch (_) { /* fallback below */ }

    if (TOUCH_LAYOUT) {
      showManualCopy(val);
      return { ok: false };
    }

    let ok = false;
    if (typeof document !== 'undefined' && hasFn(document, 'createElement') && document.body && hasFn(document.body, 'appendChild')) {
      const ta = document.createElement('textarea');
      ta.value = val;
      if (ta.style) {
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
      }
      document.body.appendChild(ta);
      safeFocus(ta);
      if (hasFn(ta, 'select')) {
        try { ta.select(); } catch (_) { /* ignore */ }
      }
      try { ok = hasFn(document, 'execCommand') ? Boolean(document.execCommand('copy')) : false; } catch (_) { ok = false; }
      if (hasFn(document.body, 'removeChild')) document.body.removeChild(ta);
    }

    if (ok) {
      hideManualCopy();
      toast('已复制到剪贴板');
      return { ok: true };
    }
    showManualCopy(val);
    toast('自动复制失败，请手动全选下方内容复制');
    return { ok: false };
  }

  function renderHelperStatus() {
    if (IS_MOBILE) {
      el.app.classList.toggle('mobile-basic', !state.helperOnline);
      el.helperPill.className = state.helperOnline ? 'status-dot status-online' : 'status-dot status-basic';
      el.helperPill.textContent = state.helperOnline ? '主机中继在线' : '手机基础';
      el.helperPill.title = state.helperOnline ? '使用主机的对话上文、策略与模型' : '使用当前工作会话';
      if (!state.helperOnline) {
        if (state.ctxMenuOpen) setCtxMenuOpen(false);
        if (state.strategyMenuOpen) setStrategyMenuOpen(false);
        state.modelDrawerOpen = false;
      }
    } else if (IS_WEB_SURFACE) {
      if (state.helperOnline) {
        el.helperPill.className = 'status-dot status-online';
        el.helperPill.textContent = '网页在线';
        el.helperPill.title = '网页端已连本机参谋引擎（模型/策略/上下文可用）；已隔离桌面端焦点与输入框，请在下方选择当前对话';
      } else if (canSessionSend()) {
        el.helperPill.className = 'status-dot status-basic';
        el.helperPill.textContent = '网页基础';
        el.helperPill.title = '网页端基础模式（当前工作会话 + 一键复制）；已隔离桌面端本机助手，防止跨端错绑会话';
      } else {
        el.helperPill.className = 'status-dot status-offline';
        el.helperPill.textContent = '网页端';
        el.helperPill.title = '网页端模式：已隔离桌面端本机助手，防止错绑桌面端会话或误回填；在工作会话旁打开可用基础模式';
      }
    } else if (state.helperOnline) {
      const hv = state.helperInfo && state.helperInfo.v ? ` (v${state.helperInfo.v})` : '';
      el.helperPill.className = 'status-dot status-online';
      el.helperPill.textContent = '在线';
      el.helperPill.title = `本机助手在线${hv}：实时抓取输入框、自动继承模型、支持回填与撤销`;
      updateHostStatus('在线', false);
    } else if (canSessionSend()) {
      el.helperPill.className = 'status-dot status-basic';
      el.helperPill.textContent = '基础模式';
      el.helperPill.title = '基础功能开箱即用（当前工作会话 + 一键复制）；安装本机助手可解锁自动抓框与回填';
      updateHostStatus('基础', false);
    } else {
      el.helperPill.className = 'status-dot status-offline';
      el.helperPill.textContent = '未连接';
      el.helperPill.title = '本机助手未连接：在工作会话旁打开可用基础功能，或安装本机助手解锁自动抓框与回填';
      updateHostStatus('未连接', false);
    }
    renderBindingBar();
    if (state.lastResult) renderResult(state.lastResult);
  }

  function isRecommendedModel(m, inh) {
    if (!m) return false;
    if (inh && inh.key && m.key === inh.key) return true;
    const hay = `${m.modelId || ''} ${m.label || ''}`.toLowerCase();
    return RECOMMENDED_IDS.some((p) => hay.includes(p));
  }

  function orderModelsWithRecommendedFirst(models, inh) {
    return [...models].sort((a, b) => {
      const ar = isRecommendedModel(a, inh) ? 1 : 0;
      const br = isRecommendedModel(b, inh) ? 1 : 0;
      if (ar !== br) return br - ar;
      const ab = a.isByok ? 1 : 0;
      const bb = b.isByok ? 1 : 0;
      if (ab !== bb) return ab - bb;
      return 0;
    });
  }

  function formatEffortLabel(eff) {
    return EFFORT_LABELS[eff] || eff || '';
  }

  function getCatalogModels() {
    return (state.catalog && Array.isArray(state.catalog.models)) ? state.catalog.models : [];
  }

  function pickRecommendedDefaultModel(models) {
    const list = Array.isArray(models) ? models : getCatalogModels();
    if (!list.length) return null;
    for (const k of DEFAULT_PREFERRED_KEYS) {
      const hit = list.find((m) => m.key === k);
      if (hit) return hit;
    }
    return list.find((m) => !m.isByok) || list[0];
  }

  function findModelByKey(key) {
    if (!key) return null;
    return getCatalogModels().find((m) => m.key === key) || null;
  }

  function findModelForInherited(inh) {
    if (!inh) return null;
    const models = getCatalogModels();
    if (!models.length) return null;
    if (inh.key) {
      const byKey = models.find((m) => m.key === inh.key);
      if (byKey) return byKey;
    }
    if (inh.agent && inh.modelId) {
      const exact = models.find((m) => m.agent === inh.agent && m.modelId === inh.modelId);
      if (exact) return exact;
    }
    if (inh.modelId) {
      return models.find((m) => m.modelId === inh.modelId) || null;
    }
    return null;
  }

  function resolveEffortForModel(modelObj, preferredEffort, isFollow) {
    const allowed = modelObj && Array.isArray(modelObj.efforts) ? modelObj.efforts : [];
    if (!allowed.length) return '';
    let eff = String(preferredEffort || '').trim();
    if (isFollow && (eff === 'max' || eff === 'ultra' || eff === 'xhigh')) {
      if (allowed.includes('medium')) eff = 'medium';
      else if (allowed.includes('low')) eff = 'low';
    }
    if (eff && allowed.includes(eff)) return eff;
    if (allowed.includes('medium')) return 'medium';
    if (allowed.includes('low')) return 'low';
    return modelObj.defaultEffort || allowed[0] || '';
  }

  function getActiveQuotaForMode(mode) {
    if (mode === 'default') return (state.pinnedDefault && state.pinnedDefault.quota) || 'local';
    if (mode === 'follow') return state.followQuota || 'local';
    return state.selectedQuota || 'local';
  }

  function setActiveQuotaForMode(mode, quotaId) {
    const val = quotaId || 'local';
    if (mode === 'default') {
      state.pinnedDefault = { ...(state.pinnedDefault || {}), quota: val };
    } else if (mode === 'follow') {
      state.followQuota = val;
    } else {
      state.selectedQuota = val;
    }
  }

  function setActiveEffortForMode(mode, effortVal) {
    const val = effortVal || 'medium';
    if (mode === 'default') {
      state.pinnedDefault = { ...(state.pinnedDefault || {}), effort: val };
    } else if (mode === 'follow') {
      state.followEffort = val;
    } else {
      state.selectedEffort = val;
    }
  }

  function resolveActiveModelConfig(b) {
    const mode = VALID_MODES.includes(state.modelMode) ? state.modelMode : 'default';
    const models = getCatalogModels();
    const inh = b.inheritedModel || null;

    if (mode === 'follow') {
      const modelObj = findModelForInherited(inh);
      const effort = resolveEffortForModel(modelObj, state.followEffort || (inh && inh.effort) || 'medium', true);
      return {
        mode,
        modelObj,
        inh,
        quota: getActiveQuotaForMode('follow'),
        effort,
        isInherited: true,
        isCustomPinned: false,
      };
    }

    if (mode === 'custom') {
      const chosen = findModelByKey(state.selectedModel);
      const modelObj = chosen || pickRecommendedDefaultModel(models);
      const effort = resolveEffortForModel(modelObj, state.selectedEffort || 'medium', false);
      return {
        mode,
        modelObj,
        inh,
        quota: getActiveQuotaForMode('custom'),
        effort,
        isInherited: !modelObj,
        isCustomPinned: false,
      };
    }

    const pinnedKey = state.pinnedDefault && state.pinnedDefault.key;
    const pinnedHit = findModelByKey(pinnedKey);
    const modelObj = pinnedHit || pickRecommendedDefaultModel(models);
    const effort = resolveEffortForModel(modelObj, (state.pinnedDefault && state.pinnedDefault.effort) || 'medium', false);
    return {
      mode: 'default',
      modelObj,
      inh,
      quota: getActiveQuotaForMode('default'),
      effort,
      isInherited: !modelObj,
      isCustomPinned: Boolean(pinnedHit),
    };
  }

  function renderCatalog() {
    const models = getCatalogModels();
    if (state.selectedModel && !models.some((m) => m.key === state.selectedModel)) {
      state.selectedModel = '';
    }
    if (!state.selectedModel && models.length) {
      const def = pickRecommendedDefaultModel(models);
      if (def) state.selectedModel = def.key;
    }
    renderModelSummaryAndDrawer();
  }

  function resolveQuotaContext(cfg, b) {
    const sources = (state.catalog && Array.isArray(state.catalog.quotaSources) && state.catalog.quotaSources.length)
      ? state.catalog.quotaSources
      : [{ id: 'local', label: '自有账号 / BYOK', shortLabel: '自有账号', available: true }];

    if (cfg.mode === 'follow' && !state.helperOnline && b.kind === 'session') {
      return { mode: 'static', staticText: '跟随会话额度', shortLabel: '跟随会话', activeQuotaId: 'local', sources: [] };
    }

    const isByok = cfg.modelObj ? Boolean(cfg.modelObj.isByok) : Boolean(cfg.inh && cfg.inh.isByok);
    if (isByok) {
      setActiveQuotaForMode(cfg.mode, 'local');
      return { mode: 'static', staticText: '自有账号 / BYOK（锁定）', shortLabel: '自有账号', activeQuotaId: 'local', sources: [] };
    }

    const available = sources.filter((q) => q.available);
    let activeId = cfg.quota;
    if (!available.some((q) => q.id === activeId)) {
      activeId = available[0] ? available[0].id : 'local';
      setActiveQuotaForMode(cfg.mode, activeId);
    }
    const activeObj = available.find((q) => q.id === activeId) || available[0] || { id: 'local', shortLabel: '自有账号' };

    if (available.length <= 1) {
      return {
        mode: 'static',
        staticText: activeObj.shortLabel || activeObj.label || '自有账号',
        shortLabel: activeObj.shortLabel || '自有账号',
        activeQuotaId: activeObj.id,
        sources: available,
      };
    }

    return {
      mode: 'pills',
      staticText: '',
      shortLabel: activeObj.shortLabel || activeObj.label || '自有账号',
      activeQuotaId: activeObj.id,
      sources: available,
    };
  }

  function renderModelSummaryAndDrawer() {
    const b = effectiveBinding();
    const cfg = resolveActiveModelConfig(b);
    const quotaCtx = resolveQuotaContext(cfg, b);
    const inh = cfg.inh;

    if (!state.helperOnline) {
      el.modelSummaryText.textContent = canSessionSend()
        ? '基础模式：走当前工作会话（装助手可切模型）'
        : '本机助手未连接（工作会话旁可用基础模式）';
    } else {
      const modePrefix = cfg.mode === 'follow' ? '跟随当前' : (cfg.mode === 'custom' ? '临时选择' : '固定模型');
      let modelNamePart = '正在加载…';
      if (cfg.mode === 'follow') {
        modelNamePart = (inh && inh.label) || (cfg.modelObj && cfg.modelObj.label) || '自动继承';
      } else if (cfg.modelObj) {
        modelNamePart = cfg.modelObj.label;
      } else if (inh && inh.label) {
        modelNamePart = inh.label;
      }
      const effTag = cfg.effort ? formatEffortLabel(cfg.effort) : '';
      const summaryParts = [modePrefix, modelNamePart, quotaCtx.shortLabel];
      if (effTag) summaryParts.push(effTag);
      el.modelSummaryText.textContent = '下次使用：' + summaryParts.join(' · ');
    }

    el.modelSummaryAction.textContent = state.modelDrawerOpen ? '收起' : '切换';
    if (el.modelCard && el.modelCard.classList) el.modelCard.classList.toggle('is-open', state.modelDrawerOpen);
    setAttr(el.modelSummaryBtn, 'aria-expanded', String(state.modelDrawerOpen));
    el.modelDrawer.inert = !state.modelDrawerOpen;

    el.modelModeTabs.querySelectorAll('[data-mode]').forEach((btn) => {
      if (btn && btn.dataset) btn.classList.toggle('active', btn.dataset.mode === cfg.mode);
    });
    if (el.modeScopeHint) {
      el.modeScopeHint.textContent = MODE_SCOPE_HINTS[cfg.mode] || MODE_SCOPE_HINTS.default;
    }
    el.defaultModeCard.classList.toggle('hidden', cfg.mode !== 'default');
    el.followModeCard.classList.toggle('hidden', cfg.mode !== 'follow');
    el.customModeBox.classList.toggle('hidden', cfg.mode !== 'custom');

    if (cfg.mode === 'default') {
      el.defaultModelTitle.textContent = cfg.modelObj
        ? `${cfg.modelObj.agentLabel} · ${cfg.modelObj.label}`
        : (state.helperOnline ? '正在加载推荐主力模型…' : '本机助手未连接（仅本地编辑）');
      el.defaultModelSub.textContent = cfg.isCustomPinned
        ? '已固定 · 跨会话保存使用，可在「临时选择」中更换'
        : '开箱推荐主力均衡模型 · 可在「临时选择」中设为固定模型';
    }

    if (cfg.mode === 'follow') {
      el.followModelTitle.textContent = inh && inh.label
        ? `${inh.sourceLabel} · ${inh.label}`
        : '自动继承当前窗口模型';
      el.followSourceBadge.textContent = (inh && inh.sourceLabel) || '自动';
      el.followModelSub.textContent = inh && inh.label
        ? (cfg.modelObj ? `${cfg.modelObj.agentLabel} · 支持本机直跑` : '将自动继承当前窗口模型')
        : '自动跟随当前会话 / Bot / 频道默认模型';
    }

    const allModels = getCatalogModels();
    if (cfg.mode === 'custom') {
      const agentMap = new Map();
      for (const m of allModels) {
        if (!agentMap.has(m.agent)) agentMap.set(m.agent, m.agentLabel || m.agent);
      }
      const filterTabs = [
        { id: 'recommended', label: '推荐' },
        { id: 'all', label: `全部(${allModels.length})` },
        ...[...agentMap.entries()].map(([id, label]) => ({ id, label })),
      ];
      if (!filterTabs.some((t) => t.id === state.modelFilterAgent)) {
        state.modelFilterAgent = 'recommended';
      }

      const pillsSig = filterTabs.map((t) => `${t.id}:${t.label}:${t.id === state.modelFilterAgent ? 1 : 0}`).join('|');
      if (pillsSig !== state.lastAgentPillsSig) {
        state.lastAgentPillsSig = pillsSig;
        el.agentPills.innerHTML = filterTabs
          .map((t) => `<button type="button" class="agent-pill${t.id === state.modelFilterAgent ? ' active' : ''}" data-agent-filter="${esc(t.id)}">${esc(t.label)}</button>`)
          .join('');
        el.agentPills.querySelectorAll('[data-agent-filter]').forEach((btn) => {
          btn.addEventListener('click', () => {
            state.modelFilterAgent = (btn && btn.dataset && btn.dataset.agentFilter) || 'recommended';
            renderModelSummaryAndDrawer();
          });
        });
      }

      const q = state.modelSearch.trim().toLowerCase();
      let filteredByTab = allModels;
      if (state.modelFilterAgent === 'recommended') {
        const rec = allModels.filter((m) => isRecommendedModel(m, inh));
        filteredByTab = rec.length ? rec : allModels.slice(0, 8);
      } else if (state.modelFilterAgent !== 'all') {
        filteredByTab = allModels.filter((m) => m.agent === state.modelFilterAgent);
      }

      let filtered = filteredByTab;
      let outsideMatches = false;
      if (q) {
        const matchFn = (m) => `${m.label} ${m.modelId} ${m.agentLabel} ${m.providerName || ''}`.toLowerCase().includes(q);
        // Global search across ALL catalog models regardless of active filter tab.
        filtered = allModels.filter(matchFn);
        if (state.modelFilterAgent !== 'all') {
          const tabKeys = new Set(filteredByTab.filter(matchFn).map((m) => m.key));
          outsideMatches = filtered.some((m) => !tabKeys.has(m.key));
        }
      }
      if (el.modelSearchHint && el.modelSearchHint.classList) {
        const showSearchHint = Boolean(q && state.modelFilterAgent !== 'all' && filtered.length > 0);
        el.modelSearchHint.classList.toggle('hidden', !showSearchHint);
        if (showSearchHint) {
          el.modelSearchHint.textContent = outsideMatches
            ? `全局搜索结果（跨全部模型，共 ${filtered.length} 项）`
            : `全局搜索结果（共 ${filtered.length} 项）`;
        }
      }

      const ordered = orderModelsWithRecommendedFirst(filtered, inh);
      const activeKey = cfg.modelObj ? cfg.modelObj.key : state.selectedModel;
      const listSig = !allModels.length
        ? `empty:${state.helperOnline ? 1 : 0}`
        : !ordered.length
          ? `nomatch:${q}`
          : ordered.map((m) => `${m.key}:${m.key === activeKey ? 1 : 0}:${m.byokBalance || ''}`).join('|');

      if (listSig !== state.lastModelListSig) {
        state.lastModelListSig = listSig;
        if (!allModels.length) {
          el.modelList.innerHTML = `<div class="model-list-empty">${state.helperOnline ? '正在加载可用模型目录…' : '本机助手未连接，连接后可选择全部模型'}</div>`;
        } else if (!ordered.length) {
          el.modelList.innerHTML = '<div class="model-list-empty">没有匹配的模型，换个关键词试试</div>';
        } else {
          el.modelList.innerHTML = ordered.map((m) => {
            const active = m.key === activeKey;
            const meta = m.isByok
              ? (m.byokBalance || m.providerName || 'BYOK')
              : m.agentLabel;
            return `
              <button type="button" class="model-opt${active ? ' active' : ''}" data-model-key="${esc(m.key)}">
                <span class="model-opt-main">
                  <span class="model-opt-name">${wrapBreakable(m.label)}</span>
                </span>
                <span class="model-opt-meta">${esc(meta)}</span>
              </button>
            `;
          }).join('');
          el.modelList.querySelectorAll('[data-model-key]').forEach((btn) => {
            btn.addEventListener('click', () => {
              const key = (btn && btn.dataset && btn.dataset.modelKey) || '';
              state.selectedModel = key;
              const picked = findModelByKey(key);
              if (picked) {
                state.selectedEffort = resolveEffortForModel(picked, state.selectedEffort || 'medium', false);
              }
              renderModelSummaryAndDrawer();
              savePrefs();
            });
          });
        }
      }

      const isAlreadyPinned = Boolean(
        cfg.modelObj
        && state.pinnedDefault
        && state.pinnedDefault.key === cfg.modelObj.key
        && state.pinnedDefault.quota === quotaCtx.activeQuotaId
        && state.pinnedDefault.effort === (cfg.effort || 'medium'),
      );
      el.customSelectedHint.textContent = cfg.modelObj
        ? `已选：${cfg.modelObj.label}`
        : '请在上方点选模型';
      el.btnPinDefault.disabled = !cfg.modelObj || isAlreadyPinned;
      el.btnPinDefault.textContent = isAlreadyPinned ? '已固定' : '设为固定模型';
    }

    const quotaSig = quotaCtx.mode === 'static'
      ? `static:${cfg.mode}:${quotaCtx.staticText}`
      : `${cfg.mode}:` + quotaCtx.sources.map((s) => `${s.id}:${s.shortLabel || s.label}:${s.id === quotaCtx.activeQuotaId ? 1 : 0}`).join('|');

    if (quotaSig !== state.lastQuotaSig) {
      state.lastQuotaSig = quotaSig;
      if (quotaCtx.mode === 'static') {
        el.quotaControl.innerHTML = `<span class="quota-static">${esc(quotaCtx.staticText)}</span>`;
      } else {
        el.quotaControl.innerHTML = quotaCtx.sources.map((src) => `
          <button type="button" class="mini-pill${src.id === quotaCtx.activeQuotaId ? ' active' : ''}" data-quota-id="${esc(src.id)}">${esc(src.shortLabel || src.label)}</button>
        `).join('');
        el.quotaControl.querySelectorAll('[data-quota-id]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const liveMode = VALID_MODES.includes(state.modelMode) ? state.modelMode : 'default';
            setActiveQuotaForMode(liveMode, (btn && btn.dataset && btn.dataset.quotaId) || 'local');
            renderModelSummaryAndDrawer();
            savePrefs();
          });
        });
      }
    }

    const efforts = (cfg.modelObj && Array.isArray(cfg.modelObj.efforts)) ? cfg.modelObj.efforts : [];
    const hasEffort = efforts.length > 0;
    el.effortRow.classList.toggle('hidden', !hasEffort);
    if (hasEffort) {
      const validEff = cfg.effort;
      setActiveEffortForMode(cfg.mode, validEff);
      Array.from(el.effortPills.querySelectorAll('.mini-pill')).forEach((btn) => {
        if (!btn || !btn.dataset) return;
        const eff = btn.dataset.eff;
        const ok = efforts.includes(eff);
        btn.classList.toggle('hidden', !ok);
        btn.classList.toggle('active', eff === validEff);
      });
    }
  }

  async function savePrefs() {
    const contextLimitsByTarget = {};
    for (const [k, v] of state.contextLimitByTarget.entries()) {
      if (k && typeof v === 'number' && v >= 1 && v <= MAX_CONTEXT_LIMIT) {
        contextLimitsByTarget[k] = Math.round(v);
      }
    }
    await storageSet('ui.prefs', {
      modelMode: state.modelMode,
      pinnedDefault: state.pinnedDefault,
      followQuota: state.followQuota,
      followEffort: state.followEffort,
      selectedModel: state.selectedModel,
      selectedQuota: state.selectedQuota,
      selectedEffort: state.selectedEffort,
      selectedStrategy: state.selectedStrategy,
      includeContext: state.includeContext,
      contextLimitsByTarget,
    });
  }

  async function loadPrefs() {
    const p = await storageGet('ui.prefs');
    if (p && typeof p === 'object') {
      if (typeof p.modelMode === 'string' && VALID_MODES.includes(p.modelMode)) {
        state.modelMode = p.modelMode;
      } else if (typeof p.selectedModel === 'string' && p.selectedModel && p.selectedModel !== AUTO_MODEL_VALUE && p.selectedModel !== LEGACY_SESSION_VALUE) {
        state.modelMode = 'custom';
      } else {
        state.modelMode = 'default';
      }

      if (p.pinnedDefault && typeof p.pinnedDefault === 'object') {
        state.pinnedDefault = {
          key: typeof p.pinnedDefault.key === 'string' ? p.pinnedDefault.key : '',
          quota: typeof p.pinnedDefault.quota === 'string' ? p.pinnedDefault.quota : 'local',
          effort: typeof p.pinnedDefault.effort === 'string' ? p.pinnedDefault.effort : 'medium',
        };
      }
      if (typeof p.followQuota === 'string') state.followQuota = p.followQuota;
      if (typeof p.followEffort === 'string') state.followEffort = p.followEffort;

      if (typeof p.selectedModel === 'string' && p.selectedModel !== AUTO_MODEL_VALUE && p.selectedModel !== LEGACY_SESSION_VALUE) {
        state.selectedModel = p.selectedModel;
      }
      if (typeof p.selectedQuota === 'string') state.selectedQuota = p.selectedQuota;
      if (typeof p.selectedEffort === 'string') state.selectedEffort = p.selectedEffort;
      if (typeof p.selectedStrategy === 'string' && p.selectedStrategy.trim()) {
        state.selectedStrategy = p.selectedStrategy.trim();
      }
      if (typeof p.includeContext === 'boolean') state.includeContext = p.includeContext;
      if (p.contextLimitsByTarget && typeof p.contextLimitsByTarget === 'object') {
        for (const [k, v] of Object.entries(p.contextLimitsByTarget)) {
          if (!k || typeof v !== 'number' || !Number.isFinite(v)) continue;
          const clamped = Math.max(1, Math.min(MAX_CONTEXT_LIMIT, Math.round(v)));
          state.contextLimitByTarget.set(k, clamped);
        }
      }
    }

    const drafts = await storageGet(draftStorageKey('ui.drafts'));
    if (drafts && typeof drafts === 'object') {
      for (const [k, v] of Object.entries(drafts)) {
        if (!v || typeof v !== 'object') continue;
        state.draftStore.set(k, {
          text: typeof v.text === 'string' ? v.text : '',
          dirty: Boolean(v.dirty),
          cleared: false,
          conflict: null,
          lastLive: typeof v.lastLive === 'string' ? v.lastLive : '',
        });
      }
    }

    const undoMap = await storageGet(draftStorageKey('undo.byTarget'));
    if (undoMap && typeof undoMap === 'object') {
      for (const [k, rec] of Object.entries(undoMap)) {
        if (rec && typeof rec.text === 'string') state.undoByTarget.set(k, rec);
      }
    }
    const undo = await storageGet(draftStorageKey('undo.draft'));
    if (undo && typeof undo.text === 'string') {
      const uKey = undo.targetKey || (undo.targetId ? `id:${undo.targetId}` : 'none');
      if (!state.undoByTarget.has(uKey)) state.undoByTarget.set(uKey, undo);
    }
  }

  function strategySubtitle(s) {
    if (!s) return '外置策略 · 热读取';
    if (s.description) return String(s.description).trim();
    if (s.id === DEFAULT_STRATEGY_ID || s.name === DEFAULT_STRATEGY_ID) return '适用：需求模糊，先对齐目标与验收';
    return '外置策略 · 热读取';
  }

  function getActiveStrategy() {
    const list = Array.isArray(state.strategies) && state.strategies.length
      ? state.strategies
      : [{ id: DEFAULT_STRATEGY_ID, name: DEFAULT_STRATEGY_ID, fallback: true }];
    const hit = list.find((s) => s && s.id === state.selectedStrategy);
    if (hit) return hit;
    return list.find((s) => s && s.id === DEFAULT_STRATEGY_ID) || list[0];
  }

  function applyStrategyCatalog(payload) {
    if (!payload || typeof payload !== 'object') return;
    const signature = JSON.stringify([payload.dir, payload.defaultId, payload.strategies]);
    if (signature === state.strategySignature) return;
    state.strategySignature = signature;
    if (typeof payload.dir === 'string' && payload.dir.trim()) {
      state.strategyDir = payload.dir.trim();
    }
    if (Array.isArray(payload.strategies) && payload.strategies.length) {
      state.strategies = payload.strategies;
      if (!state.strategies.some((s) => s.id === state.selectedStrategy)) {
        const missingName = state.selectedStrategy;
        const fallbackId = (payload.defaultId && state.strategies.some((s) => s.id === payload.defaultId))
          ? payload.defaultId
          : state.strategies[0].id;
        state.selectedStrategy = fallbackId;
        state.strategyFallbackNotice = `原选策略「${missingName}」已不可用，已自动回退到「${fallbackId}」。`;
      }
    }
    renderStrategyPicker();
  }

  function getStrategyMenuItems() {
    const items = [];
    if (el.strategyOptions && hasFn(el.strategyOptions, 'querySelectorAll')) {
      items.push(...Array.from(el.strategyOptions.querySelectorAll('[data-strategy-id]')));
    }
    if (!IS_WEB_SURFACE && el.btnOpenStrategyDirMenu) items.push(el.btnOpenStrategyDirMenu);
    return items;
  }

  function setStrategyMenuOpen(open, opts) {
    state.strategyMenuOpen = Boolean(open);
    if (state.strategyMenuOpen && TOUCH_LAYOUT && state.modelDrawerOpen) setModelDrawerOpen(false);
    if (state.strategyMenuOpen && state.ctxMenuOpen) setCtxMenuOpen(false);
    if (state.strategyMenuOpen && state.guideOpen) setQuickGuideOpen(false);
    if (state.strategyMenuOpen && state.webTargetMenuOpen) setWebTargetMenuOpen(false);
    if (el.strategyPicker && el.strategyPicker.classList) {
      el.strategyPicker.classList.toggle('is-open', state.strategyMenuOpen);
    }
    if (el.strategyMenu && el.strategyMenu.classList) {
      el.strategyMenu.classList.toggle('hidden', !state.strategyMenuOpen);
    }
    setAttr(el.btnStrategyTrigger, 'aria-expanded', String(state.strategyMenuOpen));
    if (state.strategyMenuOpen && TOUCH_LAYOUT) {
      safeFocus($('btnCloseStrategy'));
    } else if (state.strategyMenuOpen && opts && opts.focusActive) {
      const items = getStrategyMenuItems();
      const activeBtn = items.find((node) => node.classList && node.classList.contains('active')) || items[0];
      safeFocus(activeBtn);
    } else if (!state.strategyMenuOpen && opts && opts.returnFocus) {
      safeFocus(el.btnStrategyTrigger);
    }
  }

  function renderStrategyPicker() {
    const list = Array.isArray(state.strategies) && state.strategies.length
      ? state.strategies
      : [{ id: DEFAULT_STRATEGY_ID, name: DEFAULT_STRATEGY_ID, fallback: true }];
    const active = getActiveStrategy();
    if (el.strategyCurrentName) {
      el.strategyCurrentName.textContent = active.name || DEFAULT_STRATEGY_ID;
    }
    if (el.btnStrategyTrigger) {
      el.btnStrategyTrigger.title = `当前策略：${active.name || DEFAULT_STRATEGY_ID}（目录：${state.strategyDir}，修改 .md 后免重启生效）`;
    }
    if (el.strategyFallbackNote && el.strategyFallbackNote.classList) {
      el.strategyFallbackNote.textContent = state.strategyFallbackNotice;
      el.strategyFallbackNote.classList.toggle('hidden', !state.strategyFallbackNotice);
    }
    if (!el.strategyOptions) return;

    const sig = list.map((s) => `${s.id}:${s.name}:${strategySubtitle(s)}:${s.id === active.id ? 1 : 0}`).join('|');
    if (sig === state.lastStrategyOptionsSig) return;
    state.lastStrategyOptionsSig = sig;

    let focusedStrategyId = '';
    let focusedDirBtn = false;
    const prevFocus = typeof document !== 'undefined' ? document.activeElement : null;
    if (state.strategyMenuOpen && prevFocus) {
      if (prevFocus === el.btnOpenStrategyDirMenu) focusedDirBtn = true;
      else if (prevFocus.dataset && prevFocus.dataset.strategyId) focusedStrategyId = prevFocus.dataset.strategyId;
    }

    el.strategyOptions.innerHTML = list.map((s) => {
      const isAct = s.id === active.id;
      const sub = strategySubtitle(s);
      return `
        <button type="button" class="strategy-opt${isAct ? ' active' : ''}" role="option" aria-selected="${isAct}" data-strategy-id="${esc(s.id)}">
          <span class="strategy-opt-body">
            <span class="strategy-opt-name">${esc(s.name)}</span>
            <span class="strategy-opt-sub">${esc(sub)}</span>
          </span>
          <span class="strategy-opt-check">${isAct ? '✓' : ''}</span>
        </button>
      `;
    }).join('');

    if (hasFn(el.strategyOptions, 'querySelectorAll')) {
      const buttons = el.strategyOptions.querySelectorAll('[data-strategy-id]');
      buttons.forEach((btn) => {
        btn.addEventListener('click', () => {
          const nextId = (btn && btn.dataset && btn.dataset.strategyId) || DEFAULT_STRATEGY_ID;
          state.selectedStrategy = nextId;
          state.strategyFallbackNotice = '';
          setStrategyMenuOpen(false, { returnFocus: true });
          renderStrategyPicker();
          savePrefs();
          toast(`已切换策略：${nextId}`);
        });
      });
      if (focusedDirBtn) {
        safeFocus(el.btnOpenStrategyDirMenu);
      } else if (focusedStrategyId) {
        const match = Array.from(buttons).find((b) => b && b.dataset && b.dataset.strategyId === focusedStrategyId);
        safeFocus(match || el.btnStrategyTrigger);
      }
    }
  }

  async function openStrategyDirectory() {
    setStrategyMenuOpen(false, { returnFocus: true });
    if (IS_WEB_SURFACE) return;
    if (!state.helperOnline) {
      setError(`本机助手未连接，请手动打开目录：${state.strategyDir}`, 'info');
      return;
    }
    try {
      const r = await helperCall('openStrategyDir', {}, 8000);
      const fmName = IS_WINDOWS ? '文件资源管理器' : state.helperInfo?.platform === 'linux' ? '文件管理器' : 'Finder';
      toast(`已在 ${fmName} 打开策略目录（改完 .md 直接点按钮即生效）`);
      if (r && r.dir) state.strategyDir = r.dir;
    } catch (e) {
      setError(e.message || `打开策略目录失败：${state.strategyDir}`, 'info');
    }
  }

  function targetKeyFromResult(res, fallbackKey) {
    const ex = (res && res.execution) || {};
    if (ex.bindingKind && ex.bindingKind !== 'none') {
      return makeTargetKey(ex.bindingKind, ex.bindingTargetId, ex.bindingTitle);
    }
    if (ex.bindingKind === 'none') return 'none';
    return fallbackKey || '';
  }

  function isResultMatchedToBinding(res, b) {
    if (!res || !b) return true;
    const ex = res.execution || {};
    if (!ex.bindingKind || ex.bindingKind === 'none') return true;
    const rKey = makeTargetKey(ex.bindingKind, ex.bindingTargetId, ex.bindingTitle);
    if (rKey !== b.targetKey) return false;
    if (ex.bindingTargetId && b.targetId && ex.bindingTargetId !== b.targetId) return false;
    return true;
  }

  function shouldSuppressPolledResult(latest, resTargetKey) {
    const ex = (latest && latest.execution) || {};
    if (ex.clientReqId && state.cancelledReqIds.has(ex.clientReqId)) return true;
    const now = Date.now();
    state.suppressedPolls = state.suppressedPolls.filter((s) => now < s.until);
    return state.suppressedPolls.some((s) => (
      s.action === latest.action
      && (!s.targetKey || !resTargetKey || s.targetKey === resTargetKey)
    ));
  }

  let pollTick = 0;
  async function pollState(forceCatalog) {
    if (!hasSpace || state.polling) return;
    if (!forceCatalog && typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    state.polling = true;
    const wantCatalog = Boolean(forceCatalog || pollTick % 30 === 0 || (state.helperOnline && !state.catalog));
    pollTick += 1;
    try {
      let data = {};
      const keys = ['helper.hb', 'helper.strategies', 'latest.result', 'helper.targets'];
      if (!IS_WEB_SURFACE) keys.push('helper.context', 'undo.draft');
      if (wantCatalog) keys.push('helper.catalog');
      try {
        data = await space.fn('pull', { keys }) || {};
        for (const key of keys) {
          const value = data[key];
          if (value && typeof value === 'object' && 'value' in value) data[key] = value.value;
        }
      } catch (_) {
        for (const key of keys) data[key] = await storageGet(key);
      }

      const wasOnline = state.helperOnline;
      updateHeartbeatStatus(data['helper.hb']);
      if (IS_MOBILE && wasOnline && !state.helperOnline) {
        if (state.pendingRequest?.direct) {
          state.pendingRequest.cancelled = true;
          state.pendingRequest = null;
          setBusy(false);
        }
        toast('主机已离线，已切回手机基础模式');
      }

      if (IS_WEB_SURFACE) {
        state.activeContext = null;
      } else if (data['helper.context'] && typeof data['helper.context'] === 'object') {
        state.activeContext = data['helper.context'];
      }

      if (state.helperOnline && data['helper.targets'] && typeof data['helper.targets'] === 'object') {
        applyWebTargets(data['helper.targets']);
      }

      if (state.helperOnline && data['helper.strategies'] && typeof data['helper.strategies'] === 'object') {
        applyStrategyCatalog(data['helper.strategies']);
      }

      if (state.helperOnline && data['helper.catalog'] && (!state.catalog || data['helper.catalog'].capturedAt !== state.catalog.capturedAt)) {
        state.catalog = data['helper.catalog'];
        renderCatalog();
      }

      const b = effectiveBinding();
      const prevTargetKey = state.lastTargetKey;
      const targetSwitched = Boolean(prevTargetKey && b.targetKey !== prevTargetKey);
      if (!prevTargetKey) {
        state.lastTargetKey = b.targetKey;
        if (b.targetKey !== 'none') carryOverOfflineDraft(b);
        syncLiveDraftFromContext(b, true);
      } else if (targetSwitched) {
        state.lastTargetKey = b.targetKey;
        handleTargetSwitch(b, prevTargetKey);
      } else {
        syncLiveDraftFromContext(b, false);
      }

      if (wasOnline !== state.helperOnline || forceCatalog) {
        renderHelperStatus();
      } else {
        renderBindingBar();
      }

      if (data['undo.draft'] && typeof data['undo.draft'].text === 'string') {
        const u = data['undo.draft'];
        const uKey = u.targetKey || (u.targetId ? `id:${u.targetId}` : '');
        const clearedAt = Math.max(
          state.undoClearedAtByTarget.get(uKey) || 0,
          u.targetId ? (state.undoClearedAtByTarget.get('id:' + u.targetId) || 0) : 0,
        );
        if (uKey && !state.undoByTarget.has(uKey) && (u.at || 0) > clearedAt) {
          state.undoByTarget.set(uKey, u);
        }
      }

      const latest = data['latest.result'];
      if (latest && latest.id && latest.id !== state.lastResultId) {
        state.lastResultId = latest.id;
        const resTargetKey = targetKeyFromResult(latest, '');
        if (IS_MOBILE) {
          const req = state.pendingRequest;
          if (latest.execution?.channel !== 'session' || !req || req.direct || req.action !== latest.action
            || req.targetKey !== b.targetKey || latest.at < req.startedAt) return;
        }
        // Remote direct results are returned to their requester through its private response key.
        if (['phone', 'web'].includes(latest.execution?.clientSurface)) return;
        if (shouldSuppressPolledResult(latest, resTargetKey)) {
          return;
        }
        // Official reportResult omits bindingKind, so show it in the current view.
        if (resTargetKey === '') {
          const storageKey = b.targetKey || 'none';
          state.resultsByTarget.set(storageKey, latest);
          state.lastResult = latest;
          if (state.busy && (!state.pendingRequest || state.pendingRequest.action === latest.action)) {
            state.pendingRequest = null;
            setBusy(false);
          }
          renderResult(latest);
        } else {
          state.resultsByTarget.set(resTargetKey, latest);
          if (resTargetKey === b.targetKey) {
            state.lastResult = latest;
            if (state.busy && (!state.pendingRequest || state.pendingRequest.action === latest.action)) {
              state.pendingRequest = null;
              setBusy(false);
            }
            renderResult(latest);
          } else if (resTargetKey !== 'none') {
            if (state.busy && state.pendingRequest && state.pendingRequest.targetKey === resTargetKey && state.pendingRequest.action === latest.action) {
              state.pendingRequest = null;
              setBusy(false);
            }
            if (!IS_WEB_SURFACE) {
              const ex = latest.execution || {};
              const resTitle = ex.bindingTitle || ex.bindingTargetId || '原会话';
              const actLabel = ACTION_LABELS[latest.action] || '分析';
              showCrossSessionNotice(`「${resTitle}」的${actLabel}已完成 · 切回原会话查看`, resTargetKey);
            }
          }
        }
      }
    } finally {
      state.polling = false;
    }
  }

  async function refreshAll() {
    setError('');
    await pollState(true);
    if (state.helperOnline) {
      try {
        if (IS_WEB_SURFACE) {
          const targetsRes = await helperCall('listTargets', {}, 8000).catch(() => null);
          if (targetsRes && Array.isArray(targetsRes.targets)) {
            applyWebTargets(targetsRes);
          }
        } else {
          const ctx = await helperCall('activeContext', { sessionHint: state.sessionInfo || null }, 8000).catch(() => null);
          if (ctx) {
            state.activeContext = ctx;
            const b = effectiveBinding();
            const prevKey = state.lastTargetKey;
            if (prevKey && b.targetKey !== prevKey) {
              state.lastTargetKey = b.targetKey;
              handleTargetSwitch(b, prevKey);
            } else {
              syncLiveDraftFromContext(b, false);
            }
          }
        }
        const cat = await helperCall('catalog', { force: true }, 12000).catch(() => null);
        if (cat && cat.ok) {
          state.catalog = cat;
          renderCatalog();
        }
        const strats = await helperCall('listStrategies', {}, 8000).catch(() => null);
        if (strats && strats.ok) {
          applyStrategyCatalog(strats);
        }
        renderBindingBar();
        toast(IS_WEB_SURFACE ? '已刷新对话列表、策略与模型目录' : '已同步当前窗口、策略与模型列表');
      } catch (e) {
        setError(e.message || '刷新失败，请稍后重试', 'info');
      }
    } else if (IS_MOBILE) {
      toast('已刷新当前会话，保留本地草稿');
    } else if (IS_WEB_SURFACE) {
      toast('网页端已隔离桌面端助手焦点，仅同步本页状态');
    } else {
      toast('本机助手未连接，已保留本地草稿');
    }
  }

  async function readComposerDraft(silent) {
    if (!canUseDesktopComposer()) {
      if (!silent) {
        toast(IS_WEB_SURFACE ? '网页端已隔离桌面端输入框，请直接在草稿框编辑' : '本机助手未连接，请直接在草稿框编辑');
      }
      return el.draftBox.value;
    }
    const b = effectiveBinding();
    const entry = getDraftEntry(b.targetKey);
    try {
      const readArgs = { probe: Boolean(silent), preferKind: b.kind || 'auto' };
      if (b.kind !== 'none') {
        readArgs.expectedTargetId = b.targetId || '';
        readArgs.expectedKind = b.kind;
        readArgs.expectedTitle = b.title || '';
      }
      const r = await helperCall('readDraft', readArgs, 8000);
      if (effectiveBinding().targetKey !== b.targetKey) return '';
      if (r && r.found) {
        const incoming = typeof r.text === 'string' ? r.text : '';
        entry.lastLive = incoming;
        if (entry.dirty) {
          if (incoming && normText(incoming) !== normText(entry.text)) {
            entry.conflict = { mainText: incoming };
            state.conflictPreviewOpen = false;
            renderDraftConflictBar();
            if (!silent) toast('主输入框有不同内容，已保留手改稿，请在下方选择');
          } else if (!silent) {
            toast('已保留当前手改稿');
          }
          return entry.text;
        }
        entry.cleared = false;
        entry.conflict = null;
        entry.text = incoming;
        el.draftBox.value = incoming;
        persistDraftStore();
        renderDraftDirtyTag();
        renderDraftConflictBar();
        updatePrimaryEmphasis();
        if (!silent) toast(incoming ? `已读取「${r.bindingTitle || '主输入框'}」草稿` : '当前主输入框暂无文字');
        return el.draftBox.value;
      }
      if (!silent) toast('未检测到可见主输入框');
      return el.draftBox.value;
    } catch (e) {
      if (!silent && effectiveBinding().targetKey === b.targetKey) {
        setError(e.message || '读取草稿超时，请稍后重试', 'info');
      }
      return el.draftBox.value;
    }
  }

  function stopWaiting() {
    if (!state.pendingRequest) return;
    const req = state.pendingRequest;
    const stopEpoch = state.runEpoch;
    req.cancelled = true;
    state.cancelledReqIds.add(req.reqId);
    if (state.cancelledReqIds.size > 200) {
      const oldest = state.cancelledReqIds.values().next().value;
      if (oldest !== undefined) state.cancelledReqIds.delete(oldest);
    }
    state.suppressedPolls.push({
      action: req.action,
      targetKey: req.targetKey,
      until: Date.now() + 180000,
    });
    state.pendingRequest = null;
    setBusy(false);
    // Really interrupt the host-side generation: the helper sends a `stop` frame for this exact run.
    // Local waiting state is already cleared above regardless of what happens next.
    if (state.helperOnline) {
      helperCall('abortRun', { clientReqId: req.reqId }, 18000)
        .then((r) => {
          if (state.runEpoch !== stopEpoch || state.pendingRequest) return;
          if (r && r.confirmed) {
            setError('已中止本次生成（后台已确认停止），结果不会覆盖当前视图', 'info');
          } else if (r && r.found && r.pendingAccept) {
            setError('已登记中止：生成一旦开始会立即收到停止指令', 'info');
          } else if (r && r.found) {
            setError('已发送中止指令，正在等待后台确认停止…', 'info');
          } else {
            setError('已停止等待本次结果（未找到进行中的后台生成）', 'info');
          }
        })
        .catch(() => {
          if (state.runEpoch !== stopEpoch || state.pendingRequest) return;
          setError('已停止等待；但中止指令未能送达本机助手，后台可能仍在运行', 'info');
        });
    } else {
      setError('已停止等待本次结果（本机助手不在线，无法中止后台生成）', 'info');
    }
  }

  async function runAction(action) {
    if (state.busy) return;
    setError('');
    state.lastAction = action;

    const b = effectiveBinding();
    const contextMode = currentContextMode(b);
    const includeContext = contextMode !== 'draft';
    const messageIds = contextMode === 'selected' ? Array.from(state.contextChoice.ids) : [];
    if (action !== 'audit' && contextMode === 'selected' && !messageIds.length) {
      setError('请先勾选要带入的消息，或切换上下文范围。', 'info');
      setCtxMenuOpen(true);
      return;
    }
    if (action !== 'audit') markComposer(b.targetKey);
    const entry = getDraftEntry(b.targetKey);
    let draftText = String(el.draftBox.value || '').trim();

    if (!entry.cleared && !draftText && b.draftText && b.draftText.trim()) {
      draftText = b.draftText.trim();
      entry.text = draftText;
      el.draftBox.value = draftText;
      updatePrimaryEmphasis();
    }

    // Respect explicit清空此处: never auto-pull main composer after user cleared locally.
    if (!entry.cleared && (action === 'polish' || (action === 'stuck' && !includeContext)) && !draftText && canUseDesktopComposer()) {
      const pulled = await readComposerDraft(true);
      if (effectiveBinding().targetKey !== b.targetKey) return;
      if (pulled && pulled.trim()) draftText = pulled.trim();
    }

    if (action === 'polish' && !draftText) {
      setError('当前草稿为空。请先写一句粗糙想法，再点「帮我改这句话」（或点「我现在该问什么」结合上文诊断）。', 'info');
      return;
    }

    if (action === 'stuck' && !includeContext && !draftText) {
      setError('当前已关闭上下文且输入框为空：请先写一句想法，或切换上下文范围后再点「我现在该问什么」。', 'info');
      return;
    }

    if (IS_WEB_SURFACE && state.helperOnline && !b.targetId && b.source === 'sdk' && (includeContext || action === 'audit')) {
      setError('请从「选对话」选中要读取的工作会话。只处理草稿时可切到「仅草稿」。', 'info');
      setWebTargetMenuOpen(true);
      return;
    }

    if (IS_WEB_SURFACE && state.helperOnline && b.kind === 'none' && action === 'stuck' && includeContext && !draftText) {
      setError('请先在顶栏选择当前对话（或先在草稿框写一句想法）再点「我现在该问什么」。', 'info');
      return;
    }

    if (action === 'stuck' && includeContext && contextMode !== 'selected' && b.contextCount === 0 && !draftText) {
      setError('当前草稿为空且暂无历史对话上文，请先写一句想法再点「我现在该问什么」。', 'info');
      return;
    }

    if (!state.helperOnline) {
      if (canSessionSend()) {
        const promptId = action === 'polish' ? 'polish' : (action === 'audit' ? 'audit' : 'stuck');
        const reqId = 'sdk-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
        const targetTitle = b.title || '当前工作会话';
        const sdkLabels = {
          stuck: `基础模式 · 已发给「${targetTitle}」做卡壳诊断，等待结果回传…`,
          polish: `基础模式 · 已发给「${targetTitle}」改写草稿，等待结果回传…`,
          audit: `基础模式 · 已发给「${targetTitle}」看规则瘦身建议，等待结果回传…`,
        };
        const pending = {
          reqId,
          action,
          targetKey: b.targetKey,
          targetId: b.targetId || '',
          kind: b.kind || 'session',
          title: targetTitle,
          startedAt: Date.now(),
          cancelled: false,
        };
        state.suppressedPolls = state.suppressedPolls.filter((s) => !(s.action === action && s.targetKey === b.targetKey));
        state.runEpoch += 1;
        state.pendingRequest = pending;
        setBusy(true, sdkLabels[action] || sdkLabels.stuck);
        try {
          await space.session.send(promptId, draftText || undefined);
        } catch (e) {
          if (pending.cancelled) return;
          if (state.pendingRequest && state.pendingRequest.reqId === reqId) {
            state.pendingRequest = null;
            setBusy(false);
          }
          const code = e && e.code ? String(e.code) : '';
          const msgMap = IS_MOBILE ? {
            not_granted: '请在 Mira 插件设置授权「向当前会话发送提示词」，然后再试。',
            no_session: '请在工作会话旁打开土豆参谋，再试一次。',
            not_open_to_you: '当前会话没有发起分析的权限，请切到可写的工作会话。',
            needs_gesture: '请直接点击按钮发起分析。',
          } : {
            not_granted: '尚未授权「向当前会话发送提示词」权限：请在 Mira 插件页批准权限后再试，或安装本机助手使用直跑模式。',
            no_session: '当前未绑定工作会话：请在工作会话旁打开土豆参谋，或安装本机助手以支持私聊与群聊。',
            not_open_to_you: '当前会话不支持直接发送提示词（例如观察者权限）：请安装本机助手或改用可写会话。',
            needs_gesture: '请直接点击按钮发起分析。',
          };
          setError(msgMap[code] || (e && e.message) || '发送给当前工作会话失败，请稍后重试。', 'info');
        }
        return;
      }
      if (IS_MOBILE) {
        setError('请在工作会话旁打开土豆参谋，再试一次。', 'info');
        return;
      }
      if (IS_WEB_SURFACE) {
        setError('网页端已隔离桌面端本机助手以防读写其他会话，且当前未绑定工作会话：请在工作会话旁打开使用基础模式，或改用 Mira 桌面端。', 'info');
        return;
      }
      state.offlineHelpOpen = true;
      renderOfflineBar();
      setError('当前处于离线模式且未绑定工作会话：在工作会话旁打开即可开箱使用基础模式，或按上方引导安装本机助手。', 'info');
      return;
    }

    const reqBinding = {
      targetKey: b.targetKey,
      targetId: b.targetId || '',
      kind: b.kind || 'none',
      title: b.title || '',
      workdir: b.workdir || (state.activeContext && state.activeContext.workdir) || '',
      peerUid: b.peerUid || (state.activeContext && state.activeContext.peerUid) || '',
      assistantId: b.assistantId || (state.activeContext && state.activeContext.assistantId) || '',
      assistantName: b.assistantName || (state.activeContext && state.activeContext.assistantName) || '',
      agent: b.agent || (state.activeContext && state.activeContext.agent) || '',
      inheritedModel: b.inheritedModel || null,
    };
    const reqId = Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6);
    // Clear older cancellation suppressions for the same action+target when starting a fresh run.
    state.suppressedPolls = state.suppressedPolls.filter((s) => !(s.action === action && s.targetKey === reqBinding.targetKey));

    const cfg = resolveActiveModelConfig(b);
    const inh = b.inheritedModel;
    const modelTag = cfg.mode === 'follow'
      ? (inh && inh.label ? `${inh.sourceLabel} · ${inh.label}` : '自动继承模型')
      : (cfg.modelObj ? cfg.modelObj.label : '自动继承模型');
    const targetTag = b.kind !== 'none' ? `${b.kindLabel}「${b.title}」` : '当前窗口';
    const activeStrat = getActiveStrategy();
    const stratLabel = activeStrat ? activeStrat.name : DEFAULT_STRATEGY_ID;
    const labels = {
      stuck: `按「${stratLabel}」诊断 · ${targetTag} · ${modelTag}`,
      polish: `按「${stratLabel}」改写 · ${targetTag} · ${modelTag}`,
      audit: `规则瘦身建议 · ${currentAuditMeta(b).scopeShort} · ${modelTag}`,
    };

    const pending = {
      reqId,
      action,
      targetKey: reqBinding.targetKey,
      targetId: reqBinding.targetId,
      kind: reqBinding.kind,
      title: reqBinding.title,
      startedAt: Date.now(),
      cancelled: false,
      direct: true,
    };
    const activeContextLimit = getContextLimitForBinding(b);
    state.contextLimit = activeContextLimit;
    state.runEpoch += 1;
    state.pendingRequest = pending;
    setBusy(true, labels[action]);

    try {
      const useInherit = cfg.mode === 'follow' || !cfg.modelObj;
      const res = await helperCall('runAdvisor', {
        action,
        clientReqId: reqId,
        draft: draftText,
        respectEmptyDraft: Boolean(IS_WEB_SURFACE || entry.cleared || !draftText),
        expectedBinding: reqBinding,
        strictBinding: IS_WEB_SURFACE,
        agent: useInherit ? '' : cfg.modelObj.agent,
        model: useInherit ? '' : cfg.modelObj.modelId,
        effort: cfg.effort || '',
        quotaSource: cfg.quota || 'local',
        sessionHint: state.sessionInfo || null,
        includeContext,
        ...(state.helperInfo?.contextSelection ? { contextMode, contextMessageIds: messageIds } : {}),
        contextLimit: activeContextLimit,
        autoInherit: useInherit,
        strategy: activeStrat ? activeStrat.id : DEFAULT_STRATEGY_ID,
      }, 180000, { shouldStop: () => pending.cancelled });

      if (pending.cancelled) return;

      const resTargetKey = targetKeyFromResult(res, reqBinding.targetKey) || reqBinding.targetKey;
      state.lastResultId = res.id || String(Date.now());
      state.resultsByTarget.set(resTargetKey, res);

      if (state.pendingRequest && state.pendingRequest.reqId === reqId) {
        state.pendingRequest = null;
        setBusy(false);
      }

      const curB = effectiveBinding();
      if (resTargetKey === curB.targetKey) {
        state.lastResult = res;
        state.undoConflict = null;
        renderResult(res);
      } else {
        const ex = (res && res.execution) || {};
        const resTitle = ex.bindingTitle || reqBinding.title || '原会话';
        const actLabel = ACTION_LABELS[action] || '分析';
        showCrossSessionNotice(`「${resTitle}」的${actLabel}已完成 · 切回原会话查看`, resTargetKey);
      }
    } catch (e) {
      if (pending.cancelled) return;
      if (state.pendingRequest && state.pendingRequest.reqId === reqId) {
        state.pendingRequest = null;
        setBusy(false);
      }
      if (e.code === 'context_selection_changed' && effectiveBinding().targetKey === b.targetKey) {
        setCtxMenuOpen(true);
        setCtxLimitError(e.message);
      } else {
        setError(e.message || '执行失败，请稍后重试', e.code === 'timeout' ? 'info' : 'error', { showActions: true });
      }
    }
  }

  async function handleInsert(res, text) {
    if (state.writingComposer) return;
    setError('');
    const cleanText = cleanMarkdownToPlainText(text || '');
    if (!cleanText.trim()) return;
    const b = effectiveBinding();
    if (!isResultMatchedToBinding(res, b)) {
      setError('当前结果与所在会话不一致，已拦截追加以防错贴。请切回原会话后再操作。', 'info');
      return;
    }
    if (!canUseDesktopComposer()) {
      if (canUseNativeWebFill()) {
        state.writingComposer = true;
        try {
          await nativeFill(cleanText, 'append', b.targetKey);
          toast(nativeFilledLabel());
        } catch (_) {
          await copyText(cleanText);
        } finally {
          state.writingComposer = false;
        }
        return;
      }
      await copyText(cleanText);
      return;
    }
    state.writingComposer = true;
    try {
      const r = await helperCall('insertDraft', {
        text: cleanText,
        preferKind: b.kind || 'auto',
        expectedTargetId: b.targetId || '',
        expectedKind: b.kind || 'none',
        expectedTitle: b.title || '',
      }, 10000);
      toast(`已追加到${r.where || '输入框'}（未发送）`);
    } catch (e) {
      const copied = await copyText(cleanText);
      setError(
        copied.ok
          ? `未能直接追加到输入框（${e.message}），已复制到剪贴板，手动粘贴即可。`
          : `未能直接追加到输入框（${e.message}），且自动复制失败，请在上方手动复制。`,
        'info',
      );
    } finally {
      state.writingComposer = false;
    }
  }

  function getCurrentDraftTextForCompare(b) {
    const entry = getDraftEntry(b.targetKey);
    if (entry.dirty) return entry.text;
    if (typeof b.draftText === 'string' && b.draftText !== '') return b.draftText;
    return String(el.draftBox.value || '');
  }

  async function handleReplace(res, newText) {
    if (state.writingComposer) return;
    setError('');
    const nextText = cleanMarkdownToPlainText(newText || '');
    if (!nextText.trim()) {
      setError('模型未返回有效改写正文，已拦截回填以防清空原草稿。', 'info');
      return;
    }
    const b = effectiveBinding();
    if (!isResultMatchedToBinding(res, b)) {
      setError('当前结果与所在会话不一致，已拦截回填以防错贴。请切回原会话后再操作。', 'info');
      return;
    }
    if (res && res._applied) {
      toast('本次改写已回填，如需撤销请点「撤销回原稿」');
      return;
    }
    if (normText(nextText) === normText(getCurrentDraftTextForCompare(b))) {
      toast('与当前草稿一致，无需重复回填');
      return;
    }
    if (!canUseDesktopComposer()) {
      if (canUseNativeWebFill()) {
        const draftBoxBefore = el.draftBox.value;
        state.writingComposer = true;
        try {
          await nativeFill(nextText, 'replace', b.targetKey);
          const undoRec = {
            text: draftBoxBefore,
            appliedText: nextText,
            at: Date.now(),
            preferKind: b.kind !== 'none' ? b.kind : 'auto',
            targetId: b.targetId || '',
            targetKey: b.targetKey,
            bindingTitle: b.title || '',
          };
          state.undoByTarget.set(b.targetKey, undoRec);
          state.undoConflict = null;
          if (res) res._applied = true;
          await persistUndoStore();

          const entry = getDraftEntry(b.targetKey);
          entry.text = nextText;
          entry.lastLive = nextText;
          entry.dirty = false;
          entry.cleared = false;
          entry.conflict = null;
          el.draftBox.value = nextText;
          persistDraftStore();
          renderDraftDirtyTag();
          renderDraftConflictBar();
          updatePrimaryEmphasis();
          toast(nativeFilledLabel());
          if (state.lastResult) renderResult(state.lastResult);
        } catch (e) {
          if (e && e.code === 'conflict') {
            // Named again within this press, so a second press replaces what the user has now seen.
            markComposer(b.targetKey);
            setError('输入框里的字在这期间改过，没有覆盖。确认要换成新稿，请再点一次回填。', 'info');
          } else {
            await copyText(nextText);
          }
        } finally {
          state.writingComposer = false;
        }
        return;
      }
      await copyText(nextText);
      return;
    }
    const draftBoxBefore = el.draftBox.value;
    state.writingComposer = true;
    try {
      const r = await helperCall('replaceDraft', {
        text: nextText,
        isUndo: false,
        preferKind: b.kind || 'auto',
        expectedTargetId: b.targetId || '',
        expectedKind: b.kind || 'none',
        expectedTitle: b.title || '',
      }, 10000);
      // Preserve empty string baseline explicitly instead of falling through to old text.
      const baselineText = typeof r.previous === 'string' ? r.previous : draftBoxBefore;
      const undoRec = {
        text: baselineText,
        appliedText: nextText,
        at: Date.now(),
        preferKind: b.kind !== 'none' ? b.kind : 'auto',
        targetId: b.targetId || '',
        targetKey: b.targetKey,
        bindingTitle: b.title || '',
      };
      state.undoByTarget.set(b.targetKey, undoRec);
      state.undoConflict = null;
      if (res) res._applied = true;
      await persistUndoStore();

      const entry = getDraftEntry(b.targetKey);
      entry.text = nextText;
      entry.lastLive = nextText;
      entry.dirty = false;
      entry.cleared = false;
      entry.conflict = null;
      el.draftBox.value = nextText;
      persistDraftStore();
      renderDraftDirtyTag();
      renderDraftConflictBar();
      updatePrimaryEmphasis();
      toast(`已回填到${r.where || '输入框'}（未发送），随时可撤销`);
      if (state.lastResult) renderResult(state.lastResult);
    } catch (e) {
      const copied = await copyText(nextText);
      setError(
        copied.ok
          ? `回填未命中输入框（${e.message}），已复制新版到剪贴板。`
          : `回填未命中输入框（${e.message}），且自动复制失败，请在上方手动复制。`,
        'info',
      );
    } finally {
      state.writingComposer = false;
    }
  }

  async function executeUndoWrite(undo, b, force) {
    if (state.writingComposer) return;
    state.writingComposer = true;
    try {
      await helperCall('replaceDraft', {
        text: undo.text,
        isUndo: true,
        force: Boolean(force),
        preferKind: b.kind !== 'none' ? b.kind : (undo.preferKind || 'auto'),
        expectedTargetId: b.targetId || '',
        expectedKind: b.kind || 'none',
        expectedTitle: b.title || '',
        expectedCurrent: typeof undo.appliedText === 'string' ? undo.appliedText : undefined,
      }, 10000);
      const entry = getDraftEntry(b.targetKey);
      entry.text = undo.text;
      entry.lastLive = undo.text;
      entry.dirty = false;
      entry.cleared = false;
      entry.conflict = null;
      el.draftBox.value = undo.text;
      const clearedAt = Date.now();
      state.undoByTarget.delete(b.targetKey);
      state.undoClearedAtByTarget.set(b.targetKey, clearedAt);
      if (b.targetId) {
        state.undoClearedAtByTarget.set('id:' + b.targetId, clearedAt);
        for (const [k, rec] of state.undoByTarget.entries()) {
          if (rec && rec.targetId === b.targetId) state.undoByTarget.delete(k);
        }
      }
      state.undoConflict = null;
      if (state.lastResult && state.lastResult.action === 'polish') {
        state.lastResult._applied = false;
      }
      persistDraftStore();
      await persistUndoStore();
      renderDraftDirtyTag();
      renderDraftConflictBar();
      updatePrimaryEmphasis();
      toast('已撤销回原草稿（未发送）');
      if (state.lastResult) renderResult(state.lastResult);
    } catch (e) {
      if (e && e.code === 'undo_conflict') {
        state.undoConflict = {
          currentText: typeof e.currentText === 'string' ? e.currentText : el.draftBox.value,
          originalText: undo.text,
          targetKey: b.targetKey,
        };
        if (state.lastResult) renderResult(state.lastResult);
        return;
      }
      const copied = await copyText(undo.text);
      setError(
        copied.ok
          ? `撤销回填失败（${e.message}），已将原稿复制到剪贴板。`
          : `撤销回填失败（${e.message}），且自动复制失败，请在上方手动复制原稿。`,
        'info',
      );
    } finally {
      state.writingComposer = false;
    }
  }

  async function handleUndo() {
    setError('');
    const b = effectiveBinding();
    const undo = getUndoForBinding(b);
    if (!undo || typeof undo.text !== 'string') {
      toast('没有可撤销的原稿记录');
      return;
    }
    if (undo.targetId && b.targetId && undo.targetId !== b.targetId) {
      setError(`原稿属于「${undo.bindingTitle || undo.targetId}」，当前在「${b.title || b.targetId}」，已拦截以防错贴。请切回原窗口再点撤销。`, 'info');
      return;
    }
    if (!canUseDesktopComposer()) {
      if (canUseNativeWebFill()) {
        state.writingComposer = true;
        try {
          await nativeFill(undo.text, 'replace', b.targetKey);
          const entry = getDraftEntry(b.targetKey);
          entry.text = undo.text;
          entry.lastLive = undo.text;
          entry.dirty = false;
          entry.cleared = false;
          entry.conflict = null;
          el.draftBox.value = undo.text;
          const clearedAt = Date.now();
          state.undoByTarget.delete(b.targetKey);
          state.undoClearedAtByTarget.set(b.targetKey, clearedAt);
          state.undoConflict = null;
          if (state.lastResult && state.lastResult.action === 'polish') {
            state.lastResult._applied = false;
          }
          persistDraftStore();
          await persistUndoStore();
          renderDraftDirtyTag();
          renderDraftConflictBar();
          updatePrimaryEmphasis();
          toast('已撤销回原草稿（未发送）');
          if (state.lastResult) renderResult(state.lastResult);
        } catch (e) {
          const copied = await copyText(undo.text);
          if (e && e.code === 'conflict') {
            setError(copied.ok
              ? '回填后你又改过输入框，没有撤销；原稿已复制到剪贴板。'
              : '回填后你又改过输入框，没有撤销。', 'info');
          }
        } finally {
          state.writingComposer = false;
        }
        return;
      }
      await copyText(undo.text);
      return;
    }

    const entry = getDraftEntry(b.targetKey);
    let liveText = null;
    try {
      const live = await helperCall('readDraft', {
        probe: true,
        preferKind: b.kind || 'auto',
        expectedTargetId: b.targetId || '',
        expectedKind: b.kind || 'none',
        expectedTitle: b.title || '',
      }, 8000);
      if (live && live.found) {
        if (live.targetId && b.targetId && live.targetId !== b.targetId) {
          setError(`当前活跃窗口已切换为「${live.bindingTitle || live.targetId}」，与目标「${b.title || b.targetId}」不一致，已拦截撤销以防错贴。`, 'info');
          return;
        }
        if (typeof live.text === 'string') liveText = live.text;
      }
    } catch (_) { /* fall back to panel draft / helper-side conflict check */ }

    const expectedApplied = typeof undo.appliedText === 'string' ? undo.appliedText : null;
    if (expectedApplied !== null) {
      const liveMismatch = liveText !== null && normText(liveText) !== normText(expectedApplied);
      const boxMismatch = entry.dirty && normText(entry.text) !== normText(expectedApplied);
      if (liveMismatch || boxMismatch) {
        state.undoConflict = {
          currentText: boxMismatch ? entry.text : liveText,
          originalText: undo.text,
          targetKey: b.targetKey,
        };
        if (state.lastResult) renderResult(state.lastResult);
        return;
      }
    }

    await executeUndoWrite(undo, b, false);
  }

  function renderReceipt(res) {
    const ex = res.execution || {};
    const tags = ['<span class="tag tag-usage">本次使用</span>'];
    tags.push(`<span class="tag tag-accent">${ACTION_LABELS[res.action] || '参谋'}</span>`);
    if (ex.bindingKind && ex.bindingKind !== 'none' && ex.bindingTitle) {
      tags.push(`<span class="tag">${esc(KIND_LABELS[ex.bindingKind] || '')} · ${esc(ex.bindingTitle)}</span>`);
    }
    if (res.action === 'stuck' || res.action === 'polish') {
      if (ex.strategyName) {
        const stratTitle = ex.strategyFallback
          ? (ex.strategyFallbackReason || '已自动回退到内置土豆姐策略')
          : (ex.strategyPath || ex.strategyName);
        tags.push(`<span class="tag tag-strategy" title="${esc(stratTitle)}">策略 · ${esc(ex.strategyName)}${ex.strategyFallback ? '（兜底）' : ''}</span>`);
      }
      if (ex.contextRequested === false) {
        tags.push('<span class="tag">无上文</span>');
      } else if (ex.contextIncluded && ex.contextMessageCount > 0) {
        tags.push(`<span class="tag tag-green">${ex.contextMessageCount}条上文</span>`);
      } else if (ex.contextRequested !== false) {
        tags.push('<span class="tag">未取到上文</span>');
      }
    }
    const modelText = ex.modelDisplayLabel || ex.actualModel || ex.channelLabel || '';
    if (modelText) {
      const srcPrefix = ex.modelSourceLabel ? `${ex.modelSourceLabel} · ` : '';
      tags.push(`<span class="tag" title="${esc(srcPrefix + modelText)}">${wrapBreakable(modelText)}</span>`);
    }
    if (ex.elapsedMs) tags.push(`<span class="tag">${(ex.elapsedMs / 1000).toFixed(1)}s</span>`);
    if (res.guardTriggered) tags.push(`<span class="tag tag-warn">🛡 ${esc(res.guardTriggered)}</span>`);
    return `<div class="receipt-bar">${tags.join('')}</div>`;
  }

  function renderHistoryBannerHtml() {
    const show = Boolean(state.busy || state.activeErrorMsg);
    return `<div id="historyBanner" class="history-banner${show ? '' : ' hidden'}">历史结果 · 仅供参考，非本次执行输出</div>`;
  }

  function renderMismatchBannerHtml(res, b) {
    if (isResultMatchedToBinding(res, b)) return '';
    const ex = (res && res.execution) || {};
    const targetName = ex.bindingTitle || ex.bindingTargetId || '其他会话';
    return `<div class="mismatch-banner">此结果属于「${esc(targetName)}」，与当前「${esc(b.title || b.targetId || '窗口')}」不一致，已锁定写入按钮以防错贴。</div>`;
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

  function renderResult(res) {
    if (!res || typeof res !== 'object') return;
    const online = canFillComposer();
    const bCur = effectiveBinding();
    const matched = isResultMatchedToBinding(res, bCur);
    const resKey = res.id || `${res.action}-cur`;
    const offlineNotice = !state.helperOnline && !IS_MOBILE && !online
      ? '<div class="fallback-note">当前为基础模式（未连接本机助手）：请点「一键复制」手动粘贴到输入框；安装本机助手可解锁一键回填与撤销。</div>'
      : '';

    if (res.action === 'stuck') {
      const termsHtml = (res.terms || []).length
        ? `<div class="terms-list">${res.terms.map((t) => `<div class="term-item"><b>${esc(t.term)}</b>：${esc(t.plain)}</div>`).join('')}</div>`
        : '';

      const cleanedSuggestions = (res.suggestions || []).map((s) => ({
        ...s,
        text: cleanMarkdownToPlainText((s && s.text) || ''),
      }));
      const multiSug = cleanedSuggestions.length > 1;
      const sugSectionHintHtml = multiSug
        ? '<div class="sug-section-hint">备选问法（任选一条点进草稿即可，不用全发）</div>'
        : '';
      const sugsHtml = cleanedSuggestions.map((s, idx) => {
        const letter = String.fromCharCode(65 + idx);
        const label = stripLeadingSuggestionPrefix(s && s.label) || (multiSug ? '直接可发的问话' : '建议问法');
        const headHtml = multiSug
          ? `<span class="sug-option-pill">方案 ${letter}</span><span class="sug-head-title">${esc(label)}</span>`
          : `<span class="sug-head-title">${esc(label)}</span>`;
        return `
        <div class="suggestion-card">
          <div class="sug-head">${headHtml}</div>
          <pre class="sug-text">${esc(s.text)}</pre>
          ${s.why ? `<div class="sug-why">理由：${esc(s.why)}</div>` : ''}
          <div class="btn-row">
            ${online
              ? `<button class="btn btn-primary" data-insert="${idx}" type="button" ${matched ? '' : 'disabled'}>追加到草稿（不发送）</button>
                 <button class="btn" data-copy-sug="${idx}" type="button">复制</button>`
              : `<button class="btn btn-primary" data-copy-sug="${idx}" type="button">一键复制</button>`}
          </div>
        </div>
      `;
      }).join('');

      const stratTitle = (res.execution && res.execution.strategyName) || '土豆姐';
      el.resultArea.innerHTML = `
        <div class="res-card">
          ${renderHistoryBannerHtml()}
          ${renderMismatchBannerHtml(res, bCur)}
          ${renderReceipt(res)}
          <div class="diag-box">
            <strong>${esc(stratTitle)}判断：</strong>${esc(res.diagnosis)}
            ${res.missing ? `<div class="diag-missing">最缺对齐：${esc(res.missing)}</div>` : ''}
          </div>
          ${termsHtml}
          ${sugSectionHintHtml}
          ${sugsHtml}
          ${offlineNotice}
        </div>
      `;

      el.resultArea.querySelectorAll('[data-insert]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = btn && btn.dataset ? cleanedSuggestions[Number(btn.dataset.insert)] : null;
          if (item) handleInsert(res, item.text);
        });
      });
      el.resultArea.querySelectorAll('[data-copy-sug]').forEach((btn) => {
        btn.addEventListener('click', () => {
          const item = btn && btn.dataset ? cleanedSuggestions[Number(btn.dataset.copySug)] : null;
          if (item) copyText(item.text);
        });
      });
      return;
    }

    if (res.action === 'polish') {
      const stratTitle = (res.execution && res.execution.strategyName) || '土豆姐';
      const originalText = typeof res.original === 'string' ? res.original : String(el.draftBox.value || '');
      const rewrittenText = cleanMarkdownToPlainText(res.rewritten || '');
      const isEmptyRewrite = !rewrittenText.trim();
      const isAlreadyApplied = Boolean(res._applied);
      const currentCompare = getCurrentDraftTextForCompare(bCur);
      const sameAsCurrent = !isEmptyRewrite && !isAlreadyApplied && normText(rewrittenText) === normText(currentCompare);

      const undoRec = getUndoForBinding(bCur);
      const hasUndo = Boolean(undoRec && typeof undoRec.text === 'string' && matched);

      const origLen = originalText.trim().length;
      const newLen = rewrittenText.trim().length;
      const ratio = (origLen > 0 && newLen > 0) ? Math.max(origLen / newLen, newLen / origLen) : 999;
      const canSideBySide = getPanelWidth() >= 520 && origLen > 0 && newLen > 0 && ratio <= 2.5;
      const isSideBySide = canSideBySide && state.sideBySideById.has(resKey);

      const origExpanded = isSideBySide || state.originalExpandedById.has(resKey);
      const changesList = Array.isArray(res.changes) ? res.changes : [];
      const changesOpen = state.changesExpandedById.has(resKey);

      const replaceDisabled = !matched || isEmptyRewrite || isAlreadyApplied || sameAsCurrent;
      const replaceLabel = isEmptyRewrite
        ? '回填已拦截（正文为空）'
        : !matched
          ? '目标不一致已锁定'
          : isAlreadyApplied
            ? '已回填'
            : sameAsCurrent
              ? '与当前草稿一致'
              : '回填到当前会话（不发送）';

      const undoConflictHere = state.undoConflict && state.undoConflict.targetKey === bCur.targetKey
        ? state.undoConflict
        : null;

      const emptyWarnHtml = isEmptyRewrite
        ? '<div class="mismatch-banner">模型未返回有效改写正文，已拦截回填以防清空原草稿。</div>'
        : '';

      const toolbarHtml = canSideBySide
        ? `<div class="diff-toolbar"><button id="btnToggleSideBySide" class="link-btn" type="button">${isSideBySide ? '单列阅读' : '左右对比'}</button></div>`
        : '';

      const afterColHtml = `
        <div class="diff-col diff-col-after">
          <div class="diff-col-head">
            <span class="diff-label">改后（${esc(stratTitle)}版）</span>
          </div>
          <div class="diff-body">${esc(rewrittenText || '（未返回正文）')}</div>
        </div>
      `;

      const beforeColHtml = originalText
        ? `
          <div class="diff-col">
            <div class="diff-col-head">
              <span class="diff-label">改前（原草稿）</span>
              ${isSideBySide ? '' : `<button id="btnToggleOrig" class="link-btn" type="button">${origExpanded ? '收起原稿' : '展开原稿'}</button>`}
            </div>
            <div class="diff-body${origExpanded ? '' : ' diff-body-clamped'}">${esc(originalText)}</div>
          </div>
        `
        : '';

      const changesHtml = changesList.length
        ? `
          <div class="changes-box">
            <button id="btnToggleChanges" class="changes-toggle" type="button" aria-expanded="${changesOpen}">${changesOpen ? '收起改动理由' : '查看改动理由'} (${changesList.length})</button>
            <ul class="changes-list${changesOpen ? '' : ' hidden'}">${changesList.map((c) => `<li>${esc(c)}</li>`).join('')}</ul>
          </div>
        `
        : '';

      const undoConflictHtml = undoConflictHere
        ? `
          <div id="undoConflictCard" class="undo-conflict-card" role="alert">
            <div class="undo-conflict-title">当前输入框内容在回填后已被修改，已拦截覆盖：</div>
            <div class="audit-cell"><b>当前内容</b>${esc(undoConflictHere.currentText || '（空）')}</div>
            <div class="audit-cell"><b>回填前原稿</b>${esc(undoConflictHere.originalText || '（空）')}</div>
            <div class="btn-row">
              <button id="btnUndoKeepCurrent" class="btn btn-compact btn-primary" type="button">保留当前内容</button>
              <button id="btnUndoCopyOrig" class="btn btn-compact" type="button">复制原稿</button>
              <button id="btnUndoForceOrig" class="btn btn-compact btn-undo" type="button">确认覆盖为原稿</button>
            </div>
          </div>
        `
        : '';

      el.resultArea.innerHTML = `
        <div class="res-card">
          <div class="res-content">
            ${renderHistoryBannerHtml()}
            ${renderMismatchBannerHtml(res, bCur)}
            ${emptyWarnHtml}
            ${renderReceipt(res)}
            ${toolbarHtml}
            <div class="diff-stack${isSideBySide ? ' is-side-by-side' : ''}">
              ${afterColHtml}
              ${beforeColHtml}
            </div>
            ${changesHtml}
            ${res.note ? `<div class="sug-why">提醒：${esc(res.note)}</div>` : ''}
            ${undoConflictHtml}
            ${offlineNotice}
          </div>
          <div class="res-sticky-actions">
            <div class="btn-row">
              ${online
                ? `<button id="btnApplyReplace" class="btn btn-primary" type="button" ${replaceDisabled ? 'disabled' : ''}>${replaceLabel}</button>
                   <button id="btnApplyUndo" class="btn btn-undo" type="button" ${hasUndo ? '' : 'disabled'}>撤销回原稿</button>
                   <button id="btnCopyNew" class="btn" type="button" ${isEmptyRewrite ? 'disabled' : ''}>复制新版</button>`
                : `<button id="btnCopyNew" class="btn btn-primary" type="button" ${isEmptyRewrite ? 'disabled' : ''}>一键复制新版</button>`}
            </div>
          </div>
        </div>
      `;

      const bSide = $('btnToggleSideBySide');
      if (bSide) {
        bSide.addEventListener('click', () => {
          if (state.sideBySideById.has(resKey)) state.sideBySideById.delete(resKey);
          else state.sideBySideById.add(resKey);
          renderResult(res);
        });
      }
      const bOrig = $('btnToggleOrig');
      if (bOrig) {
        bOrig.addEventListener('click', () => {
          if (state.originalExpandedById.has(resKey)) state.originalExpandedById.delete(resKey);
          else state.originalExpandedById.add(resKey);
          renderResult(res);
        });
      }
      const bChg = $('btnToggleChanges');
      if (bChg) {
        bChg.addEventListener('click', () => {
          if (state.changesExpandedById.has(resKey)) state.changesExpandedById.delete(resKey);
          else state.changesExpandedById.add(resKey);
          renderResult(res);
        });
      }
      const bRep = $('btnApplyReplace');
      if (bRep) bRep.addEventListener('click', () => handleReplace(res, rewrittenText));
      const bUndo = $('btnApplyUndo');
      if (bUndo) bUndo.addEventListener('click', () => handleUndo());
      const bCopy = $('btnCopyNew');
      if (bCopy) bCopy.addEventListener('click', () => copyText(rewrittenText));

      const bKeepCur = $('btnUndoKeepCurrent');
      if (bKeepCur) {
        bKeepCur.addEventListener('click', () => {
          state.undoConflict = null;
          renderResult(res);
        });
      }
      const bCopyOrig = $('btnUndoCopyOrig');
      if (bCopyOrig && undoConflictHere) {
        bCopyOrig.addEventListener('click', () => copyText(undoConflictHere.originalText));
      }
      const bForceOrig = $('btnUndoForceOrig');
      if (bForceOrig && undoRec) {
        bForceOrig.addEventListener('click', () => executeUndoWrite(undoRec, bCur, true));
      }
      if (undoConflictHere) {
        const conflictNode = $('undoConflictCard');
        if (conflictNode && hasFn(conflictNode, 'scrollIntoView')) {
          try { conflictNode.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) { /* ignore */ }
        }
      }
      return;
    }

    const catClass = (c) => {
      if (/删/.test(c)) return 'cat-del';
      if (/检查/.test(c)) return 'cat-check';
      if (/压/.test(c)) return 'cat-short';
      return 'cat-keep';
    };
    const filesChecked = Array.isArray(res.filesChecked) ? res.filesChecked : [];
    const scopeLabel = (res.execution && res.execution.auditScopeLabel) || currentAuditMeta(bCur).scopeShort;
    const filesOpen = state.auditFilesOpenById.has(resKey);

    const filesHtml = filesChecked.length
      ? `
        <div class="audit-files-box">
          <button id="btnToggleAuditFiles" class="changes-toggle" type="button" aria-expanded="${filesOpen}">已检查文件清单 (${filesChecked.length})</button>
          <ul id="auditFilesList" class="audit-files-list${filesOpen ? '' : ' hidden'}">${filesChecked.map((f) => `<li>${wrapBreakable(f)}</li>`).join('')}</ul>
        </div>
      `
      : '';

    const rowsHtml = (res.rows || []).map((r) => `
      <div class="audit-item">
        <div class="audit-item-head">
          <span class="audit-file">${wrapBreakable(r.file)}</span>
          <span class="tag ${catClass(r.category)}">${esc(r.category)}</span>
        </div>
        <div class="audit-pair">
          <div class="audit-cell"><b>原文摘要</b>${esc(r.original)}</div>
          <div class="audit-cell"><b>建议改法</b>${esc(r.suggestion)}</div>
        </div>
        ${r.reason ? `<div class="audit-reason">理由：${esc(r.reason)}</div>` : ''}
      </div>
    `).join('');

    const rawAudit = res.unparsedText || res.markdownTable || '';

    el.resultArea.innerHTML = `
      <div class="res-card">
        ${renderHistoryBannerHtml()}
        ${renderMismatchBannerHtml(res, bCur)}
        ${renderReceipt(res)}
        <div class="readonly-banner">检查范围：${esc(scopeLabel)} · 已扫描 ${filesChecked.length} 个文件 · 零文件改动<br>以下都是可选建议，改不改由你定。规则有没有问题，以「规矩体检」为准。</div>
        ${filesHtml}
        <div class="diag-box">${esc(res.summary)}</div>
        ${rowsHtml
          ? `<div class="audit-cards">${rowsHtml}</div>`
          : (rawAudit ? `<pre class="sug-text">${esc(rawAudit)}</pre>` : '')}
        ${rowsHtml
          ? '<div class="btn-row"><button id="btnCopyTable" class="btn btn-primary" type="button">复制完整对比表 (Markdown)</button></div>'
          : ''}
      </div>
    `;
    const bFiles = $('btnToggleAuditFiles');
    if (bFiles) {
      bFiles.addEventListener('click', () => {
        if (state.auditFilesOpenById.has(resKey)) state.auditFilesOpenById.delete(resKey);
        else state.auditFilesOpenById.add(resKey);
        renderResult(res);
      });
    }
    const bTab = $('btnCopyTable');
    if (bTab) bTab.addEventListener('click', () => copyText(res.markdownTable || ''));
  }

  // Event wiring
  el.btnRefresh.addEventListener('click', () => refreshAll());
  el.app?.classList.toggle('touch-layout', TOUCH_LAYOUT);
  el.app?.classList.toggle('mobile-basic', IS_MOBILE);
  el.app?.classList.toggle('remote-surface', IS_WEB_SURFACE);
  if (TOUCH_LAYOUT) setAttr(el.btnQuickGuide, 'title', '打开使用说明');
  if (IS_WEB_SURFACE) el.draftBox.placeholder = '在这里粘贴或编辑草稿';
  if (USE_GUIDE_DRAWER) {
    el.quickGuideDrawer.classList.toggle('phone-guide', IS_MOBILE);
    el.quickGuideDrawer.appendChild(el.quickGuideCard);
    el.quickGuideCard.removeAttribute('role');
    el.quickGuideCard.removeAttribute('aria-label');
    setAttr(el.btnQuickGuide, 'aria-controls', 'quickGuideDrawer');
    setAttr(el.btnCloseQuickGuide, 'autofocus', '');
    el.quickGuideDrawer.addEventListener('cancel', (e) => {
      e.preventDefault();
      setQuickGuideOpen(false, { returnFocus: true });
    });
    el.quickGuideDrawer.addEventListener('click', (e) => {
      if (e.target === el.quickGuideDrawer) setQuickGuideOpen(false, { returnFocus: true });
    });
  }

  if (el.btnQuickGuide) {
    el.btnQuickGuide.addEventListener('click', (e) => {
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      if (state.guideOpen && state.guidePinned) {
        setQuickGuideOpen(false, { returnFocus: true });
      } else {
        setQuickGuideOpen(true, { pinned: true });
      }
    });
    el.btnQuickGuide.addEventListener('mouseenter', () => scheduleQuickGuideShow());
    el.btnQuickGuide.addEventListener('mouseleave', () => scheduleQuickGuideHide());
  }
  for (const hoverAnchor of [el.mascotWrap, el.brandName]) {
    if (!hoverAnchor) continue;
    hoverAnchor.addEventListener('mouseenter', () => scheduleQuickGuideShow());
    hoverAnchor.addEventListener('mouseleave', () => scheduleQuickGuideHide());
  }
  if (el.quickGuideCard) {
    el.quickGuideCard.addEventListener('mouseenter', () => {
      if (state.guideHideTimer !== null) {
        clearTimeout(state.guideHideTimer);
        state.guideHideTimer = null;
      }
    });
    el.quickGuideCard.addEventListener('mouseleave', () => scheduleQuickGuideHide());
  }
  if (el.btnGuideLang) {
    el.btnGuideLang.addEventListener('click', (e) => {
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      state.guideLang = state.guideLang === 'en' ? 'zh' : 'en';
      renderQuickGuideLang();
    });
  }
  if (el.btnCloseQuickGuide) {
    el.btnCloseQuickGuide.addEventListener('click', (e) => {
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      setQuickGuideOpen(false, { returnFocus: true });
    });
  }
  if (el.btnStrategyTrigger) {
    el.btnStrategyTrigger.addEventListener('click', (e) => {
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      if (state.ctxMenuOpen) setCtxMenuOpen(false);
      const willOpen = !state.strategyMenuOpen;
      setStrategyMenuOpen(willOpen, { focusActive: willOpen });
      if (willOpen && state.helperOnline) {
        helperCall('listStrategies', {}, 5000)
          .then((res) => { if (res && res.ok) applyStrategyCatalog(res); })
          .catch(() => {});
      }
    });
  }
  if (el.btnWebTargetTrigger) {
    el.btnWebTargetTrigger.addEventListener('click', (e) => {
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      setWebTargetMenuOpen(!state.webTargetMenuOpen);
    });
  }
  if (el.bindText) {
    el.bindText.addEventListener('click', (e) => {
      if (!IS_WEB_SURFACE || !state.helperOnline) return;
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      setWebTargetMenuOpen(!state.webTargetMenuOpen);
    });
  }
  for (const [kind, category] of Object.entries(TARGET_CATEGORIES)) {
    $(category.button).addEventListener('click', () => selectTargetCategory(kind));
  }
  if (el.webTargetSearch) {
    el.webTargetSearch.addEventListener('input', () => {
      state.webTargetSearch = el.webTargetSearch.value;
      renderWebTargetMenu();
    });
  }
  if (el.btnCtxLimit) {
    el.btnCtxLimit.addEventListener('click', (e) => {
      if (e && hasFn(e, 'stopPropagation')) e.stopPropagation();
      setCtxMenuOpen(!state.ctxMenuOpen);
    });
  }
  if (el.ctxLimitPresets && hasFn(el.ctxLimitPresets, 'querySelectorAll')) {
    el.ctxLimitPresets.querySelectorAll('[data-ctx-preset]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const val = Number(btn && btn.dataset && btn.dataset.ctxPreset);
        if (!Number.isFinite(val)) return;
        applyContextLimitChoice(val, { fromCustom: false });
      });
    });
  }
  $('btnCloseContext').addEventListener('click', () => setCtxMenuOpen(false, { returnFocus: true }));
  $('btnCloseStrategy').addEventListener('click', () => setStrategyMenuOpen(false, { returnFocus: true }));
  $('btnCloseTarget').addEventListener('click', () => setWebTargetMenuOpen(false, { returnFocus: true }));
  $('btnCloseModel').addEventListener('click', () => setModelDrawerOpen(false, true));
  $('btnContextRecent').addEventListener('click', () => chooseContextMode('recent'));
  $('btnContextAll').addEventListener('click', () => chooseContextMode('all'));
  $('btnContextSelected').addEventListener('click', () => chooseContextMode('selected'));
  $('btnContextDraft').addEventListener('click', () => chooseContextMode('draft'));
  $('btnReloadContext').addEventListener('click', () => loadContextMessages(effectiveBinding()));
  $('btnUseSelection').addEventListener('click', () => setCtxMenuOpen(false, { returnFocus: true }));
  for (const [buttonId, count] of [['btnSelectAllContext', MAX_CONTEXT_LIMIT], ['btnSelectRecentContext', 5], ['btnClearContext', 0]]) {
    $(buttonId).addEventListener('click', () => {
      if (state.contextChoice?.mode !== 'selected') return;
      const ids = state.contextChoice.ids;
      ids.clear();
      if (count) {
        const messages = state.contextPreview?.messages || [];
        for (const message of messages.slice(-count)) if (message.id) ids.add(message.id);
      }
      renderContextSelection();
      renderBindingBar();
    });
  }
  const submitCustomCtxLimit = () => {
    const parsed = parseContextLimitInput(el.ctxLimitInput ? el.ctxLimitInput.value : '');
    if (!parsed.ok) {
      setCtxLimitError(parsed.error);
      return;
    }
    if (el.ctxLimitInput) el.ctxLimitInput.value = String(parsed.value);
    applyContextLimitChoice(parsed.value, { fromCustom: true, clampedDir: parsed.clampDir });
  };
  if (el.btnCtxLimitApply) {
    el.btnCtxLimitApply.addEventListener('click', () => submitCustomCtxLimit());
  }
  if (el.ctxLimitInput) {
    el.ctxLimitInput.addEventListener('input', () => {
      setCtxLimitError('');
      const s = String(el.ctxLimitInput.value || '').trim();
      const num = Number(s);
      updateCtxLimitWarn(s !== '' && Number.isFinite(num) ? num : state.contextLimit);
    });
    el.ctxLimitInput.addEventListener('keydown', (e) => {
      if (e && e.key === 'Enter') {
        if (hasFn(e, 'preventDefault')) e.preventDefault();
        submitCustomCtxLimit();
      }
    });
  }
  if (el.btnOpenStrategyDirMenu) {
    el.btnOpenStrategyDirMenu.addEventListener('click', () => openStrategyDirectory());
  }
  document.addEventListener('click', (e) => {
    const path = e.composedPath?.();
    const inside = (node) => path ? path.includes(node) : node?.contains?.(e.target);
    if (TOUCH_LAYOUT && state.modelDrawerOpen && !inside(el.modelCard)) setModelDrawerOpen(false, true);
    if (state.guideOpen && !USE_GUIDE_DRAWER && !inside(el.topCard)) setQuickGuideOpen(false);
    if (state.strategyMenuOpen && !inside(el.strategyPicker)) setStrategyMenuOpen(false);
    if (state.ctxMenuOpen && !inside(el.ctxPicker)) setCtxMenuOpen(false);
    if (state.webTargetMenuOpen && !inside(el.bindTargetWrap)) setWebTargetMenuOpen(false);
  });
  document.addEventListener('keydown', (e) => {
    if (!e) return;
    if (state.guideOpen && e.key === 'Escape') {
      if (hasFn(e, 'preventDefault')) e.preventDefault();
      setQuickGuideOpen(false, { returnFocus: true });
      return;
    }
    if (state.webTargetMenuOpen && e.key === 'Escape') {
      if (hasFn(e, 'preventDefault')) e.preventDefault();
      setWebTargetMenuOpen(false, { returnFocus: true });
      return;
    }
    if (state.ctxMenuOpen && e.key === 'Escape') {
      if (hasFn(e, 'preventDefault')) e.preventDefault();
      setCtxMenuOpen(false, { returnFocus: true });
      return;
    }
    if (TOUCH_LAYOUT && state.modelDrawerOpen && e.key === 'Escape') {
      setModelDrawerOpen(false, true);
      return;
    }
    if (!state.strategyMenuOpen) return;
    if (e.key === 'Escape') {
      if (hasFn(e, 'preventDefault')) e.preventDefault();
      setStrategyMenuOpen(false, { returnFocus: true });
      return;
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End') {
      const items = getStrategyMenuItems();
      if (!items.length) return;
      if (hasFn(e, 'preventDefault')) e.preventDefault();
      const curIdx = items.indexOf(document.activeElement);
      let nextIdx = 0;
      if (e.key === 'Home') nextIdx = 0;
      else if (e.key === 'End') nextIdx = items.length - 1;
      else if (e.key === 'ArrowDown') nextIdx = curIdx < 0 ? 0 : (curIdx + 1) % items.length;
      else if (e.key === 'ArrowUp') nextIdx = curIdx < 0 ? items.length - 1 : (curIdx - 1 + items.length) % items.length;
      safeFocus(items[nextIdx]);
    }
  });

  el.btnReadDraft.addEventListener('click', () => readComposerDraft(false));
  el.btnClearDraft.addEventListener('click', () => {
    const b = effectiveBinding();
    const entry = getDraftEntry(b.targetKey);
    entry.text = '';
    entry.cleared = true;
    entry.dirty = false;
    entry.conflict = null;
    el.draftBox.value = '';
    persistDraftStore();
    renderDraftDirtyTag();
    renderDraftConflictBar();
    updatePrimaryEmphasis();
  });
  el.draftBox.addEventListener('input', () => {
    const b = effectiveBinding();
    const entry = getDraftEntry(b.targetKey);
    entry.text = el.draftBox.value;
    entry.cleared = false;
    entry.dirty = normText(entry.text) !== normText(entry.lastLive);
    if (!entry.dirty) entry.conflict = null;
    persistDraftStore();
    renderDraftDirtyTag();
    renderDraftConflictBar();
    updatePrimaryEmphasis();
  });

  if (el.btnKeepDirtyDraft) {
    el.btnKeepDirtyDraft.addEventListener('click', () => {
      const entry = getDraftEntry(effectiveBinding().targetKey);
      entry.conflict = null;
      state.conflictPreviewOpen = false;
      renderDraftConflictBar();
    });
  }
  if (el.btnToggleMainPreview) {
    el.btnToggleMainPreview.addEventListener('click', () => {
      state.conflictPreviewOpen = !state.conflictPreviewOpen;
      renderDraftConflictBar();
    });
  }
  if (el.btnUseMainDraft) {
    el.btnUseMainDraft.addEventListener('click', () => {
      const entry = getDraftEntry(effectiveBinding().targetKey);
      if (!entry.conflict || typeof entry.conflict.mainText !== 'string') return;
      const isOfflineConflict = entry.conflict.label === '离线草稿';
      entry.text = entry.conflict.mainText;
      if (isOfflineConflict) {
        entry.dirty = normText(entry.text) !== normText(entry.lastLive);
      } else {
        entry.lastLive = entry.conflict.mainText;
        entry.dirty = false;
      }
      entry.cleared = false;
      entry.conflict = null;
      state.conflictPreviewOpen = false;
      el.draftBox.value = entry.text;
      persistDraftStore();
      renderDraftDirtyTag();
      renderDraftConflictBar();
      updatePrimaryEmphasis();
      toast(isOfflineConflict ? '已采用离线草稿' : '已采用主输入框内容');
    });
  }

  el.btnStuck.addEventListener('click', () => runAction('stuck'));
  el.btnPolish.addEventListener('click', () => runAction('polish'));
  el.btnAudit.addEventListener('click', () => runAction('audit'));

  if (el.btnCancelWait) el.btnCancelWait.addEventListener('click', () => stopWaiting());
  if (el.btnRetryAction) {
    el.btnRetryAction.addEventListener('click', () => {
      if (state.lastAction) runAction(state.lastAction);
    });
  }
  if (el.btnSwitchModelFromErr) {
    el.btnSwitchModelFromErr.addEventListener('click', () => {
      state.modelDrawerOpen = true;
      state.modelMode = 'custom';
      renderModelSummaryAndDrawer();
      if (el.modelCard && hasFn(el.modelCard, 'scrollIntoView')) {
        try { el.modelCard.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_) { /* ignore */ }
      }
      if (!TOUCH_LAYOUT) safeFocus(el.modelSearchInput);
    });
  }
  if (el.btnDismissCross) {
    el.btnDismissCross.addEventListener('click', () => showCrossSessionNotice(''));
  }
  if (el.btnReconnect) el.btnReconnect.addEventListener('click', () => refreshAll());
  if (el.btnCopyInstallCmd) {
    el.btnCopyInstallCmd.addEventListener('click', () => copyText(getStoreInstallCmd()));
  }
  if (el.btnCopyUpgradeCmd) {
    el.btnCopyUpgradeCmd.addEventListener('click', () => copyText(getStoreInstallCmd()));
  }
  for (const [key, button] of [['mac', el.btnOsMac], ['win', el.btnOsWin], ['linux', el.btnOsLinux]]) {
    if (!button) continue;
    button.addEventListener('click', () => {
      state.installOs = key;
      renderOfflineBar();
    });
  }
  if (el.btnDismissVersion) {
    el.btnDismissVersion.addEventListener('click', () => {
      state.versionDismissed = (state.helperInfo && state.helperInfo.v) || '';
      renderVersionBar();
    });
  }
  if (el.btnToggleHelp) {
    el.btnToggleHelp.addEventListener('click', () => {
      state.offlineHelpOpen = !state.offlineHelpOpen;
      renderOfflineBar();
    });
  }
  if (el.btnCloseManualCopy) {
    el.btnCloseManualCopy.addEventListener('click', () => hideManualCopy());
  }

  el.ctxToggle.addEventListener('change', () => {
    state.contextChoice = null;
    state.contextPreview = null;
    state.includeContext = Boolean(el.ctxToggle.checked);
    renderBindingBar();
    savePrefs();
  });

  function setModelDrawerOpen(open, returnFocus) {
    if (open && TOUCH_LAYOUT) {
      if (state.ctxMenuOpen) setCtxMenuOpen(false);
      if (state.strategyMenuOpen) setStrategyMenuOpen(false);
      if (state.webTargetMenuOpen) setWebTargetMenuOpen(false);
      if (state.guideOpen) setQuickGuideOpen(false);
    }
    state.modelDrawerOpen = open;
    renderModelSummaryAndDrawer();
    if (open && TOUCH_LAYOUT) safeFocus($('btnCloseModel'));
    else if (returnFocus) safeFocus(el.modelSummaryBtn);
  }

  el.modelSummaryBtn.addEventListener('click', () => setModelDrawerOpen(!state.modelDrawerOpen));

  el.modelModeTabs.querySelectorAll('[data-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const next = btn && btn.dataset ? btn.dataset.mode : '';
      if (!VALID_MODES.includes(next)) return;
      state.modelMode = next;
      renderModelSummaryAndDrawer();
      savePrefs();
    });
  });

  el.btnGoCustomFromDefault.addEventListener('click', () => {
    state.modelMode = 'custom';
    renderModelSummaryAndDrawer();
    savePrefs();
  });

  el.btnPinDefault.addEventListener('click', () => {
    const b = effectiveBinding();
    const cfg = resolveActiveModelConfig(b);
    if (!cfg.modelObj) return;
    const quotaCtx = resolveQuotaContext(cfg, b);
    state.pinnedDefault = {
      key: cfg.modelObj.key,
      quota: quotaCtx.activeQuotaId || 'local',
      effort: cfg.effort || 'medium',
    };
    renderModelSummaryAndDrawer();
    savePrefs();
    toast(`已将「${cfg.modelObj.label}」设为固定模型`);
  });

  el.modelSearchInput.addEventListener('input', () => {
    state.modelSearch = el.modelSearchInput.value;
    renderModelSummaryAndDrawer();
  });

  el.effortPills.querySelectorAll('.mini-pill').forEach((btn) => {
    btn.addEventListener('click', () => {
      const mode = VALID_MODES.includes(state.modelMode) ? state.modelMode : 'default';
      setActiveEffortForMode(mode, (btn && btn.dataset && btn.dataset.eff) || 'medium');
      renderModelSummaryAndDrawer();
      savePrefs();
    });
  });

  async function init() {
    syncThemeContrast();
    await loadPrefs();
    if (IS_WEB_SURFACE) {
      loadWebSelectedTarget();
      loadWebPinnedTargetKeys();
    }
    if (refreshSdkBound()) {
      try { state.sessionInfo = await space.session.info(); } catch (_) { state.sessionInfo = null; }
    }
    await pollState(true);
    state.initialized = true;
    renderStrategyPicker();
    renderCatalog();
    renderBindingBar();
    if (!state.lastResult) renderEmptyState();
    setInterval(() => pollState(false), 450);
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        syncThemeContrast();
        pollState(true);
      }
    });
    if (hasFn(window, 'addEventListener')) {
      let lastWide = getPanelWidth() >= 520;
      window.addEventListener('resize', () => {
        const wide = getPanelWidth() >= 520;
        if (wide !== lastWide) {
          lastWide = wide;
          if (state.lastResult && state.lastResult.action === 'polish') {
            if (!wide && state.lastResult.id) state.sideBySideById.delete(state.lastResult.id);
            renderResult(state.lastResult);
          }
        }
      });
    }
    if (hasFn(window, 'matchMedia')) {
      try {
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        if (mq && hasFn(mq, 'addEventListener')) mq.addEventListener('change', syncThemeContrast);
      } catch (_) { /* ignore */ }
    }
  }

  init();
})();
