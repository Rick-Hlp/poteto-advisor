// Composer bridge for Poteto Advisor: read draft, insert (no send),
// full replace via React-synced setValue (with multiline preservation, no send), and exact undo.
// Supports Work Session ([data-composer="input"]), Bot DM, Group Chat, and General ([data-chat-composer] [role="textbox"]).
//
// Write-path precision contract (v0.6.1 fix):
//   The host's setValue/write always lands on the FIRST DOM match of whatever selector we pass.
//   Generic page-wide selectors therefore hit the wrong composer whenever several composers are
//   mounted (split panes, maximized solo views with hidden tiles, thread panels, inactive tabs).
//   So every write resolves the target through evidence chains that pin the composer to the
//   bound session/room, and REFUSES to write (never guesses) when it cannot prove exactly one.
import { stripPlaceholder as stripPh } from './context-reader.mjs';

const LIVE = ':not([inert] *):not([hidden] *):not([aria-hidden="true"] *):not([data-pane-hidden] *)';
export const CHAT_TEXTBOX_SEL = '[data-chat-composer] [role="textbox"]' + LIVE;
export const CHAT_FIELD_SEL = '[data-chat-field]' + LIVE;
export const SESSION_INPUT_SEL = '[data-composer="input"]' + LIVE;

const CHAT_COMPOSERS = [
  [CHAT_TEXTBOX_SEL, 'chat', '频道输入框'],
  [CHAT_FIELD_SEL, 'chat', '频道输入框'],
];
const SESSION_COMPOSERS = [
  [SESSION_INPUT_SEL, 'session', '会话输入框'],
];

const WINDOWS = [undefined, 'channels'];
const MAX_TEXT = 20000;

export function stripPlaceholder(raw) {
  return stripPh(raw);
}

export function normText(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

// CSS string literal escaping for use inside attribute selectors.
export function cssAttr(value) {
  return String(value == null ? '' : value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

export function orderedComposersFor(preferKind) {
  if (preferKind === 'dm' || preferKind === 'group' || preferKind === 'general' || preferKind === 'chat') {
    return [...CHAT_COMPOSERS, ...SESSION_COMPOSERS];
  }
  if (preferKind === 'session') {
    return [...SESSION_COMPOSERS, ...CHAT_COMPOSERS];
  }
  return [...CHAT_COMPOSERS, ...SESSION_COMPOSERS];
}

// --- Precise selector builders (evidence-pinned to a specific session/room) ---

// Composer inside the tile whose VISIBLE content shows turns of session `key`.
export function sessionComposerByTurnSel(sessionKey) {
  const k = cssAttr(sessionKey);
  return `[data-tile-key]:has([data-turn-session="${k}"]${LIVE}) [data-composer="input"]${LIVE}`;
}

// Composer inside the specific tile identified by its mountKey (the nav-active tile).
export function sessionComposerByMountSel(mountKey) {
  return `[data-tile-key="${cssAttr(mountKey)}"] [data-composer="input"]${LIVE}`;
}

// Every visible session composer in the window.
export function sessionComposerAnyVisibleSel() {
  return `[data-tile-key] [data-composer="input"]${LIVE}`;
}

// The main-floor composer of exactly this room (thread composers carry `room#seq`, excluded by exact match).
export function chatComposerExactSel(roomId) {
  return `[data-chat-composer="${cssAttr(roomId)}"] [role="textbox"]${LIVE}`;
}

// Any thread composer of this room (open thread panels).
export function chatComposerThreadSel(roomId) {
  return `[data-chat-composer^="${cssAttr(roomId)}#"] [role="textbox"]${LIVE}`;
}

export function verifyExpectedBinding(activeCtx, expectedTargetId, expectedKind, expectedTitle) {
  const expId = typeof expectedTargetId === 'string' ? expectedTargetId.trim() : '';
  const expKind = typeof expectedKind === 'string' ? expectedKind.trim() : '';
  const expTitle = typeof expectedTitle === 'string' ? expectedTitle.trim() : '';
  const actualTargetId = (activeCtx && activeCtx.targetId) || '';
  const actualTitle = (activeCtx && activeCtx.title) || '';
  const actualKind = (activeCtx && activeCtx.kind) || 'none';

  const makeMismatch = () => Object.assign(
    new Error(`当前活跃窗口为「${actualTitle || actualTargetId || '其他窗口'}」，与目标「${expTitle || expId || expKind}」不一致，已拦截写入以防错贴。`),
    {
      code: 'target_mismatch',
      details: {
        expectedTargetId: expId,
        expectedTitle: expTitle,
        actualTargetId,
        actualTitle,
      },
    },
  );

  if (expId) {
    const idMatch = Boolean(activeCtx && activeCtx.targetId === expId);
    const kindMatch = !expKind || expKind === 'none' || Boolean(activeCtx && activeCtx.kind === expKind);
    if (!idMatch || !kindMatch) throw makeMismatch();
    return;
  }

  if (expKind && expKind !== 'none') {
    if (!activeCtx || actualKind === 'none' || actualKind !== expKind) {
      throw makeMismatch();
    }
    if (expTitle && actualTitle && actualTitle !== expTitle) {
      throw makeMismatch();
    }
  }
}

function refuseError(code, message, details) {
  return Object.assign(new Error(message), { code, ...(details ? { details } : {}) });
}

export function createComposer(host, log, contextReader = null) {
  let chain = Promise.resolve();
  const enqueue = (fn) => {
    const run = chain.then(fn);
    chain = run.catch(() => {});
    return run;
  };

  async function resolvePreference(preferKind) {
    let activeCtx = null;
    if (contextReader && typeof contextReader.detectActiveContext === 'function') {
      activeCtx = await contextReader.detectActiveContext(null).catch(() => null);
      if (activeCtx && activeCtx.kind && activeCtx.kind !== 'none') {
        return { preferKind: activeCtx.kind, activeCtx };
      }
    }
    if (preferKind && preferKind !== 'auto' && preferKind !== 'none') {
      return { preferKind, activeCtx: activeCtx || null };
    }
    return { preferKind: 'chat', activeCtx: activeCtx || null };
  }

  async function probe(sel, target) {
    const r = await host.interact({ action: 'read', selector: sel }, target).catch(() => null);
    if (r && r.ok) return { ok: true, matched: typeof r.matched === 'number' ? r.matched : 1, text: String(r.text || ''), window: r.window || target || 'main' };
    return { ok: false, matched: 0, text: '', window: target || 'main' };
  }

  // Resolve the ONE composer element the write is allowed to land on.
  // Never guesses: any doubt → throw with a precise reason so the panel falls back to clipboard.
  async function resolveWriteTarget(preferKind, expectedBinding) {
    const { preferKind: resolvedKind, activeCtx } = await resolvePreference(preferKind);
    const expId = expectedBinding && typeof expectedBinding.expectedTargetId === 'string'
      ? expectedBinding.expectedTargetId.trim()
      : '';
    const expKind = expectedBinding && typeof expectedBinding.expectedKind === 'string'
      ? expectedBinding.expectedKind.trim()
      : '';
    if (expId || (expKind && expKind !== 'none')) {
      verifyExpectedBinding(activeCtx, expId, expKind, expectedBinding.expectedTitle);
    }
    const target = activeCtx && activeCtx.window === 'channels' ? 'channels' : undefined;
    const windowName = target || 'main';
    const kindLabel = resolvedKind === 'dm'
      ? '私聊输入框'
      : resolvedKind === 'group'
        ? '群聊输入框'
        : resolvedKind === 'general'
          ? '大厅输入框'
          : resolvedKind === 'session'
            ? '会话输入框'
            : '频道输入框';

    const finish = (sel, how, probeRes) => ({
      sel,
      mode: resolvedKind === 'session' ? 'session' : 'chat',
      kind: kindLabel,
      bindingKind: resolvedKind,
      bindingTitle: (activeCtx && activeCtx.title) || '',
      targetId: (activeCtx && activeCtx.targetId) || '',
      target,
      window: (probeRes && probeRes.window) || windowName,
      raw: probeRes ? probeRes.text : '',
      how,
    });

    const boundId = expId || (activeCtx && activeCtx.targetId) || '';

    // ---- Session composers ----
    if (resolvedKind === 'session') {
      if (activeCtx && activeCtx.targetGuessed) {
        throw refuseError(
          'target_unverifiable',
          `当前聚焦的不是已打开的会话（可能是新建会话页），系统只能猜测目标是「${(activeCtx && activeCtx.title) || boundId}」，已拒绝写入以防错贴。请点进目标会话或手动粘贴。`,
        );
      }
      if (!boundId) {
        throw refuseError(
          'target_unverifiable',
          '当前会话缺少身份标识，无法确认输入框归属，已拒绝写入以防错贴。请点进目标会话或手动粘贴。',
        );
      }
      // Chain 1: the nav-active tile — only when nav itself confirms its active session IS the target
      // (a mountKey alone proves nothing: a focused new-session/welcome tile has one too).
      const mountKey = (activeCtx && activeCtx.mountKey) || '';
      let mountProbedHidden = false;
      if (mountKey && activeCtx && activeCtx.navActiveSessionKey && activeCtx.navActiveSessionKey === boundId) {
        const sel = sessionComposerByMountSel(mountKey);
        const p = await probe(sel, target);
        if (p.ok && p.matched === 1) return finish(sel, 'mount-tile', p);
        if (p.matched > 1) {
          throw refuseError(
            'ambiguous_composer',
            `当前会话「${(activeCtx && activeCtx.title) || boundId}」的输入框无法唯一定位（同屏多个匹配），已拒绝写入以防错贴。请手动粘贴。`,
            { matched: p.matched, chain: 'mount-tile' },
          );
        }
        // matched === 0 while nav says this tile hosts the target session means the tile exists
        // but is pushed out of view (data-pane-hidden, e.g. maximized solo view).
        mountProbedHidden = true;
      }
      // Chain 2: visible turn evidence pinning the tile to this exact session.
      if (boundId) {
        const sel = sessionComposerByTurnSel(boundId);
        const p = await probe(sel, target);
        if (p.ok && p.matched === 1) return finish(sel, 'turn-evidence', p);
        if (p.matched > 1) {
          throw refuseError(
            'ambiguous_composer',
            `会话「${(activeCtx && activeCtx.title) || boundId}」在多个分屏中同时可见，无法确定写哪一块，已拒绝写入。请只保留一个分屏或手动粘贴。`,
            { matched: p.matched, chain: 'turn-evidence' },
          );
        }
      }
      // Chain 3: exactly one visible session composer overall AND the nav-active session is the target.
      // Only safe when nothing suggests the target's own tile is hidden: if the nav-active tile was
      // probed hidden, or the target HAS visible turn history elsewhere ruled out, the sole visible
      // composer would belong to a DIFFERENT session — writing there is precisely the mis-paste we refuse.
      if (!mountProbedHidden && activeCtx && activeCtx.navActiveSessionKey && activeCtx.navActiveSessionKey === boundId) {
        const sel = sessionComposerAnyVisibleSel();
        const p = await probe(sel, target);
        if (p.ok && p.matched === 1) return finish(sel, 'sole-visible', p);
        if (p.matched > 1) {
          throw refuseError(
            'ambiguous_composer',
            `同屏有 ${p.matched} 个会话输入框且无法与「${(activeCtx && activeCtx.title) || boundId}」精确对号，已拒绝写入以防错贴。请点开目标会话或手动粘贴。`,
            { matched: p.matched, chain: 'sole-visible' },
          );
        }
      }
      throw refuseError(
        'target_unverifiable',
        `无法确认当前输入框属于会话「${(activeCtx && activeCtx.title) || boundId}」（可能该会话无历史记录或不在可见分屏中），已拒绝写入以防错贴。请点进目标会话或手动粘贴。`,
      );
    }

    // ---- Chat composers (dm / group / general) ----
    if (resolvedKind === 'dm' || resolvedKind === 'group' || resolvedKind === 'general' || resolvedKind === 'chat') {
      const roomId = boundId;
      if (roomId) {
        // Guard: an open thread panel of this room makes the target ambiguous — never guess.
        const threads = await probe(chatComposerThreadSel(roomId), target);
        if (threads.matched > 0) {
          throw refuseError(
            'thread_ambiguous',
            `检测到「${(activeCtx && activeCtx.title) || roomId}」有打开的话题回复面板，无法确认应写入主楼还是话题，已拒绝写入以防错贴。请关闭话题面板或手动粘贴。`,
            { threadCount: threads.matched },
          );
        }
        const sel = chatComposerExactSel(roomId);
        const p = await probe(sel, target);
        if (p.ok && p.matched === 1) return finish(sel, 'exact-room', p);
        if (p.matched > 1) {
          throw refuseError(
            'ambiguous_composer',
            `房间「${(activeCtx && activeCtx.title) || roomId}」的输入框出现多个匹配，无法确定目标，已拒绝写入以防错贴。请手动粘贴。`,
            { matched: p.matched, chain: 'exact-room' },
          );
        }
        throw refuseError(
          'target_unverifiable',
          `未找到房间「${(activeCtx && activeCtx.title) || roomId}」的主输入框，无法确认写入落点，已拒绝写入以防错贴。请切换回目标聊天或手动粘贴。`,
        );
      }
      throw refuseError(
        'target_unverifiable',
        '当前聊天缺少房间标识，无法确认输入框归属，已拒绝写入以防错贴。请切换回目标聊天或手动粘贴。',
      );
    }

    throw refuseError('no_composer', '没找到可见的输入框，请先在 Mira 中打开一个工作会话、Bot 私聊或群聊。');
  }

  // Generic probe-based resolution for read-only paths where no binding is known.
  async function findField(preferKind, expectedBinding = null) {
    const hasBindingConstraint = Boolean(
      expectedBinding
      && ((typeof expectedBinding.expectedTargetId === 'string' && expectedBinding.expectedTargetId.trim())
        || (typeof expectedBinding.expectedKind === 'string' && expectedBinding.expectedKind.trim() && expectedBinding.expectedKind.trim() !== 'none')),
    );
    if (hasBindingConstraint) {
      // Writes and bound reads go through the precise resolver — never the generic first-match path.
      return resolveWriteTarget(preferKind, expectedBinding);
    }

    const { preferKind: resolvedKind, activeCtx } = await resolvePreference(preferKind);
    const ordered = orderedComposersFor(resolvedKind);
    const winList = activeCtx && activeCtx.kind && activeCtx.kind !== 'none'
      ? (activeCtx.window === 'channels' ? ['channels'] : [undefined])
      : WINDOWS;

    for (const target of winList) {
      let firstOk = null;
      for (const [sel, mode, fallbackLabel] of ordered) {
        const r = await host.interact({ action: 'read', selector: sel }, target);
        if (!r || !r.ok) continue;
        let kindLabel = fallbackLabel;
        if (mode === 'chat') {
          if (resolvedKind === 'dm') kindLabel = '私聊输入框';
          else if (resolvedKind === 'group') kindLabel = '群聊输入框';
          else if (resolvedKind === 'general') kindLabel = '大厅输入框';
        }
        const entry = {
          sel,
          mode,
          kind: kindLabel,
          bindingKind: resolvedKind,
          bindingTitle: (activeCtx && activeCtx.title) || '',
          targetId: (activeCtx && activeCtx.targetId) || '',
          target,
          window: r.window || target || 'main',
          raw: String(r.text || ''),
          how: 'generic',
        };
        if (stripPlaceholder(entry.raw)) return entry;
        if (!firstOk) firstOk = entry;
      }
      if (firstOk) return firstOk;
    }
    return null;
  }

  async function readDraft({ probe = false, preferKind, expectedTargetId, expectedKind, expectedTitle } = {}) {
    const expected = (expectedTargetId || (expectedKind && expectedKind !== 'none'))
      ? { expectedTargetId, expectedKind, expectedTitle }
      : null;
    const f = await findField(preferKind, expected);
    if (!f) {
      if (probe) return { ok: true, found: false, text: '', where: '' };
      throw refuseError('no_composer', '没找到可见的输入框，请先在 Mira 中打开一个工作会话、Bot 私聊或群聊。');
    }
    const text = stripPlaceholder(f.raw);
    const shortKind = f.bindingKind === 'dm' ? '私聊' : f.bindingKind === 'group' ? '群聊' : f.bindingKind === 'general' ? '大厅' : '会话';
    const where = f.bindingTitle ? `${shortKind} · ${f.bindingTitle}` : `${f.window} · ${f.kind}`;
    return {
      ok: true,
      found: true,
      text,
      where,
      mode: f.mode,
      bindingKind: f.bindingKind,
      bindingTitle: f.bindingTitle,
      targetId: f.targetId,
      selector: f.sel,
      placeholderOnly: !text,
    };
  }

  async function writeViaSetValue(f, value) {
    const sv = await host.interact({ action: 'setValue', selector: f.sel, value }, f.target);
    if (!sv || !sv.ok) {
      return { ok: false, error: (sv && sv.error) || 'setValue 写入失败', current: '', matched: sv && sv.matched };
    }
    if (typeof sv.matched === 'number' && sv.matched !== 1) {
      return { ok: false, error: `写入目标不唯一（matched=${sv.matched}），已中止以防错贴`, current: '', matched: sv.matched };
    }
    const check = await host.interact({ action: 'read', selector: f.sel }, f.target);
    const current = stripPlaceholder(check && check.text);
    const verified = normText(current) === normText(value);
    return { ok: verified, current, rawSetText: sv.text, matched: sv.matched, error: verified ? '' : '写入后回读校验不一致' };
  }

  async function insertAtCaret({ text, preferKind, expectedTargetId, expectedKind, expectedTitle }) {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
      throw refuseError('invalid', '插入内容为空或超出长度限制');
    }
    const f = await resolveWriteTarget(preferKind, { expectedTargetId, expectedKind, expectedTitle });
    if (!f) throw refuseError('no_composer', '没找到可见的输入框');
    const before = stripPlaceholder(f.raw);
    const toAppend = before && !/\s$/.test(before) ? '\n' + text : text;
    const combined = before ? before + toAppend : text;
    const probeSlice = normText(text).slice(0, 24);

    let method = 'setValue';
    let res = await writeViaSetValue(f, combined);
    let after = res.current;

    if (!res.ok && typeof res.matched === 'number' && res.matched !== 1) {
      throw refuseError(
        'ambiguous_composer',
        res.error || `写入目标不唯一（matched=${res.matched}），已拒绝写入以防错贴。请手动粘贴。`,
        { matched: res.matched },
      );
    }

    if (!res.ok && f.mode === 'session') {
      method = 'paste-fallback';
      await host.interact({ action: 'click', selector: f.sel }, f.target).catch(() => {});
      await host.interact({ action: 'paste', selector: f.sel, value: toAppend }, f.target);
      const check = await host.interact({ action: 'read', selector: f.sel }, f.target);
      after = stripPlaceholder(check && check.text);
      const okPaste = (!probeSlice || normText(after).includes(probeSlice))
        && (!before || normText(after).includes(normText(before).slice(0, 24)));
      if (!okPaste) {
        throw refuseError('verify_failed', '写入后回读校验未通过，请改用「一键复制」手动粘贴');
      }
    } else if (!res.ok) {
      throw refuseError('verify_failed', res.error || '放进输入框失败，请改用「一键复制」手动粘贴');
    }

    await host.interact({ action: 'click', selector: f.sel }, f.target).catch(() => {});

    const where = f.bindingTitle ? `${f.kind} · ${f.bindingTitle}` : `${f.window} · ${f.kind}`;
    log(`放进输入框（${where}，${method}，定位证据=${f.how || 'generic'}，matched=1，+${text.length}字，未发送）`);
    return {
      ok: true,
      method,
      sent: false,
      where,
      mode: f.mode,
      before,
      after,
      targetId: f.targetId,
      bindingKind: f.bindingKind,
      bindingTitle: f.bindingTitle,
    };
  }

  async function replaceDraft({
    text,
    isUndo = false,
    force = false,
    preferKind,
    expectedTargetId,
    expectedKind,
    expectedTitle,
    expectedCurrent,
  }) {
    if (typeof text !== 'string' || text.length > MAX_TEXT) {
      throw refuseError('invalid', '替换内容不合法或超长');
    }
    const f = await resolveWriteTarget(preferKind, { expectedTargetId, expectedKind, expectedTitle });
    if (!f) throw refuseError('no_composer', '没找到可见的输入框');
    const previous = stripPlaceholder(f.raw);
    if (isUndo && !force && typeof expectedCurrent === 'string' && normText(previous) !== normText(expectedCurrent)) {
      throw Object.assign(new Error('当前输入框内容已被修改，直接撤销会覆盖新增文字。'), {
        code: 'undo_conflict',
        details: { currentText: previous, expectedCurrent },
      });
    }

    let method = 'setValue';
    let res = await writeViaSetValue(f, text);
    let current = res.current;

    if (!res.ok && typeof res.matched === 'number' && res.matched !== 1) {
      throw refuseError(
        'ambiguous_composer',
        res.error || `写入目标不唯一（matched=${res.matched}），已拒绝写入以防错贴。请手动粘贴。`,
        { matched: res.matched },
      );
    }

    if (!res.ok && f.mode === 'session') {
      method = 'selectAll+paste-fallback';
      const isMac = process.platform === 'darwin';
      const selAll = await host.interact(
        { action: 'key', selector: f.sel, key: 'a', ...(isMac ? { meta: true } : { ctrl: true }) },
        f.target,
      );
      if (text === '') {
        if (selAll && selAll.ok) {
          await host.interact({ action: 'key', selector: f.sel, key: 'Backspace' }, f.target);
        }
      } else if (selAll && selAll.ok) {
        await host.interact({ action: 'paste', selector: f.sel, value: text }, f.target);
      }
      const check = await host.interact({ action: 'read', selector: f.sel }, f.target);
      current = stripPlaceholder(check && check.text);
      if (normText(current) !== normText(text)) {
        throw refuseError('verify_failed', '回填后校验与目标不一致，请改用复制手动粘贴');
      }
    } else if (!res.ok) {
      throw refuseError('verify_failed', res.error || '回填替换失败，请改用复制手动粘贴');
    }

    await host.interact({ action: 'click', selector: f.sel }, f.target).catch(() => {});

    const where = f.bindingTitle ? `${f.kind} · ${f.bindingTitle}` : `${f.window} · ${f.kind}`;
    log(`${isUndo ? '一键撤销回填' : '整段替换草稿'}（${where}，${method}，定位证据=${f.how || 'generic'}，matched=1，${text.length}字，未发送）`);
    return {
      ok: true,
      method,
      sent: false,
      where,
      mode: f.mode,
      previous,
      current,
      targetId: f.targetId,
      bindingKind: f.bindingKind,
      bindingTitle: f.bindingTitle,
    };
  }

  return {
    readDraft: (args) => enqueue(() => readDraft(args)),
    insertAtCaret: (args) => enqueue(() => insertAtCaret(args)),
    replaceDraft: (args) => enqueue(() => replaceDraft(args)),
  };
}
