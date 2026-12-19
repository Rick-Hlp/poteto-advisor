// Composer bridge for Poteto Advisor: read draft, insert (no send),
// full replace via React-synced setValue (with multiline preservation, no send), and exact undo.
// Supports Work Session ([data-composer="input"]), Bot DM, Group Chat, and General ([data-chat-composer] [role="textbox"]).
import { stripPlaceholder as stripPh } from './context-reader.mjs';

const LIVE = ':not([inert] *):not([hidden] *):not([aria-hidden="true"] *)';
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

export function orderedComposersFor(preferKind) {
  if (preferKind === 'dm' || preferKind === 'group' || preferKind === 'general' || preferKind === 'chat') {
    return [...CHAT_COMPOSERS, ...SESSION_COMPOSERS];
  }
  if (preferKind === 'session') {
    return [...SESSION_COMPOSERS, ...CHAT_COMPOSERS];
  }
  return [...CHAT_COMPOSERS, ...SESSION_COMPOSERS];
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

  async function findField(preferKind, expectedBinding = null) {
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
    const ordered = orderedComposersFor(resolvedKind);
    const hasBindingConstraint = Boolean(expId || (expKind && expKind !== 'none'));
    const winList = activeCtx && activeCtx.kind && activeCtx.kind !== 'none'
      ? (activeCtx.window === 'channels' ? ['channels'] : [undefined])
      : (hasBindingConstraint ? [undefined] : WINDOWS);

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
      throw Object.assign(new Error('没找到可见的输入框，请先在 Mira 中打开一个工作会话、Bot 私聊或群聊。'), { code: 'no_composer' });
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
      return { ok: false, error: (sv && sv.error) || 'setValue 写入失败', current: '' };
    }
    const check = await host.interact({ action: 'read', selector: f.sel }, f.target);
    const current = stripPlaceholder(check && check.text);
    const verified = normText(current) === normText(value);
    return { ok: verified, current, rawSetText: sv.text, error: verified ? '' : '写入后回读校验不一致' };
  }

  async function insertAtCaret({ text, preferKind, expectedTargetId, expectedKind, expectedTitle }) {
    if (typeof text !== 'string' || !text.trim() || text.length > MAX_TEXT) {
      throw Object.assign(new Error('插入内容为空或超出长度限制'), { code: 'invalid' });
    }
    const f = await findField(preferKind, { expectedTargetId, expectedKind, expectedTitle });
    if (!f) throw Object.assign(new Error('没找到可见的输入框'), { code: 'no_composer' });
    const before = stripPlaceholder(f.raw);
    const toAppend = before && !/\s$/.test(before) ? '\n' + text : text;
    const combined = before ? before + toAppend : text;
    const probeSlice = normText(text).slice(0, 24);

    let method = 'setValue';
    let res = await writeViaSetValue(f, combined);
    let after = res.current;

    if (!res.ok && f.mode === 'session') {
      method = 'paste-fallback';
      await host.interact({ action: 'click', selector: f.sel }, f.target).catch(() => {});
      await host.interact({ action: 'paste', selector: f.sel, value: toAppend }, f.target);
      const check = await host.interact({ action: 'read', selector: f.sel }, f.target);
      after = stripPlaceholder(check && check.text);
      const okPaste = (!probeSlice || normText(after).includes(probeSlice))
        && (!before || normText(after).includes(normText(before).slice(0, 24)));
      if (!okPaste) {
        throw Object.assign(new Error('写入后回读校验未通过，请改用「一键复制」手动粘贴'), { code: 'verify_failed' });
      }
    } else if (!res.ok) {
      throw Object.assign(new Error(res.error || '放进输入框失败，请改用「一键复制」手动粘贴'), { code: 'verify_failed' });
    }

    await host.interact({ action: 'click', selector: f.sel }, f.target).catch(() => {});

    const where = f.bindingTitle ? `${f.kind} · ${f.bindingTitle}` : `${f.window} · ${f.kind}`;
    log(`放进输入框（${where}，${method}，+${text.length}字，未发送）`);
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
      throw Object.assign(new Error('替换内容不合法或超长'), { code: 'invalid' });
    }
    const f = await findField(preferKind, { expectedTargetId, expectedKind, expectedTitle });
    if (!f) throw Object.assign(new Error('没找到可见的输入框'), { code: 'no_composer' });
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

    if (!res.ok && f.mode === 'session') {
      method = 'cmdA+paste-fallback';
      const isMac = process.platform === 'darwin';
      const selAll = await host.interact(
        { action: 'press', selector: f.sel, key: 'a', ...(isMac ? { meta: true } : { ctrl: true }) },
        f.target,
      );
      if (text === '') {
        if (selAll && selAll.ok) {
          await host.interact({ action: 'press', selector: f.sel, key: 'Backspace' }, f.target);
        }
      } else if (selAll && selAll.ok) {
        await host.interact({ action: 'paste', selector: f.sel, value: text }, f.target);
      }
      const check = await host.interact({ action: 'read', selector: f.sel }, f.target);
      current = stripPlaceholder(check && check.text);
      if (normText(current) !== normText(text)) {
        throw Object.assign(new Error('回填后校验与目标不一致，请改用复制手动粘贴'), { code: 'verify_failed' });
      }
    } else if (!res.ok) {
      throw Object.assign(new Error(res.error || '回填替换失败，请改用复制手动粘贴'), { code: 'verify_failed' });
    }

    await host.interact({ action: 'click', selector: f.sel }, f.target).catch(() => {});

    const where = f.bindingTitle ? `${f.kind} · ${f.bindingTitle}` : `${f.window} · ${f.kind}`;
    log(`${isUndo ? '一键撤销回填' : '整段替换草稿'}（${where}，${method}，${text.length}字，未发送）`);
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
