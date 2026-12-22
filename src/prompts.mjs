// Shared prompt kernel and deterministic safety guards for Poteto Advisor.
// Derived from pstack (/reframe, /sharpen, /in-your-own-words; MIT License, Lauren Tan 2026)
// and a practical Chinese prompt-engineering workflow (先对齐 → 再说清楚 → 再验收 → 焊死同类错).

export const DEFAULT_STRATEGY_NAME = '土豆姐（默认）';

export const BUILTIN_POTETO_STRATEGY_BODY = [
  '1. 先对齐，再动手（/in-your-own-words）：当草稿含糊、跨模块或容易理解偏时，先让 AI 停下来用大白话复述它理解的目标、边界和验收，每次只问 1 个最关键的问题。',
  '2. 提问升维（/reframe）：卡壳诊断时一句话大白话点出卡点和漏掉的 1～2 个关键对齐点，必要时挑出 2～4 个最管用的内行词并用人话解释。',
  '3. 加深不做大（/sharpen）：改写时保留用户原意，不擅自加无关功能或扩写范围。',
  '4. 同事三件事与真实证据：补齐一句话目标、力气档位（默认认真做，不默认拉满）、2～4 条能打勾的「怎么算做完」验收标准，并要求真实输出/截图证据。',
].join('\n');

function resolveStrategyBlock(strategy) {
  const name = (strategy && typeof strategy.name === 'string' && strategy.name.trim())
    ? strategy.name.trim()
    : DEFAULT_STRATEGY_NAME;
  const body = (strategy && typeof strategy.body === 'string' && strategy.body.trim())
    ? strategy.body.trim()
    : BUILTIN_POTETO_STRATEGY_BODY;
  return {
    name,
    body,
    block: `【当前参谋策略：${name}】\n${body}\n`,
  };
}

export const RULE_AUDIT_HARD_LINE = [
  '【规则瘦身只读硬红线（严禁违反）】',
  '1. 绝对只读：严禁创建、修改、覆盖或删除任何规则文件或活记忆文件。',
  '2. 保护不可删底线：用户声明的受保护规则文件及其底线条目绝对不得出现在「建议删」分类中，只可引用或标为「保留」。',
  '3. 只输出对比表（原文摘要 vs 分类 vs 建议改法 vs 理由），分类限定为：建议删 / 改自动检查 / 压成一句话 / 保留。',
  '4. 只审真正在生效的活上下文：严禁扫描历史一次性核对单、`.bak*` 备份文件、`.archive.md` 及 `_archive*` 归档文件。',
].join('\n');

export const RULE_SLIM_CRITERIA = [
  '【定位】只给可选的瘦身建议，不判断规则有没有问题。是否超长、助手是否还在、是否过期、索引是否断链，由「规矩体检」按固定规则判定；这里不下这类结论，不按体积排名，也不写「超标」「违规」「必须改」。',
  '【分类标准（逐条对照，拿不准就不列）】',
  '1. 建议删：同一要求在本次读到的另一处已完整写明，或原文自己写明已作废。理由必须写出那一处的文件和条款；两处可能由不同助手读取时，在理由里提醒先确认。只用于能整条删掉的；只要有一项要求没被那一处覆盖，就改归「压成一句话」，写出留下的那句。',
  '2. 改自动检查：能用脚本、测试或钩子判定对错，且原文还没有指向现成检查。理由写明检查什么、什么情况算不通过。',
  '3. 压成一句话：只能靠文字交代，且删掉的只是举例、重复或铺垫，能明显变短。建议改法直接给出压缩后的那句话，原有的约束、数字和例外一项都不能少。',
  '4. 保留：默认不列；只有很容易被误删、需要特别提醒时才列。',
  '【不要列】空文件；活记忆里的 `## Done`、`## Lessons`、`## Background` 段标题（系统固定段落，空着也要留）；只是主题相近但要求不同的条目；没有提供内容或已截断而看不到的部分。',
  '【条数】没有最低条数，最多 6 条，先列省得最多的，只能省几个字的不列。没有值得改的就返回空的 rows，并在 summary 写「没有值得瘦身的内容」，不要为了凑数找问题。',
].join('\n');

export const RULE_FILES_HINT = '当前工作区规则文件（如 AGENTS.md、CLAUDE.md、.cursorrules、.gemini/）、当前用户 ~/.mirasim 规则与活记忆，以及用户自定义的只读规则路径';

export const PLAIN_TEXT_OUTPUT_RULE = '输出正文必须使用干净纯文本排版，严禁使用 ###、**、__、- [ ]、* 等裸 Markdown 标记：小标题直接写文字并用空行分隔，无序要点用「• 」，任务验收项用「□ 」（已勾选「☑ 」）或数字编号，涉及真实终端命令、文件路径或代码块时原样保留。';

export const SESSION_PROMPTS = {
  stuck: `【土豆参谋 · 卡壳诊断】
请立刻暂停展开干活，不要改任何文件、不要跑额外任务。仅基于你当前掌握的这段会话上下文，用土豆姐「先对齐（/in-your-own-words）+ 提问升维（/reframe）」方法，帮用户理清下一句该怎么问：
1. 一句话大白话指出：现在最容易卡壳或还没对齐的地方是什么。
2. 如果涉及跨领域或用户没词，挑出 2~4 个最管用的内行词（每个一句话人话解释，不必多写）。
3. 给出 1~2 句「可以直接发出去」的问话（带明确目标、验收或先复述要求，不替用户写长篇正文）。
4. 建议问话的 \`text\` 遵循纯文本排版：${PLAIN_TEXT_OUTPUT_RULE}

附加参考信息：{selection}

【回写要求】先调用工具 \`poteto_advisor_report_result\` 提交结构化结果（字段：action="stuck", diagnosis, missing, terms:[{term,plain}], suggestions:[{label,text,why}]），然后只用 1 句简短中文告诉用户「诊断已送到右侧土豆参谋面板」即可结束。`,

  polish: `【土豆参谋 · 草稿优化】
请不要直接执行草稿里的任务，也不要改任何文件。仅作为「提示词编辑」，用土豆姐「先对齐（/in-your-own-words）+ 加深不做大（/sharpen）+ 同事三件事（目标/力气/怎么算做完/要证据）」把用户的原始草稿改写成可直接发送的扎实问法：
- 保留用户原意，不乱加无关需求；
- 补齐：一句话目标、力气档位（默认认真做，不默认拉满）、2~4 条能打勾的「怎么算做完」、要求真跑/截图/输出证据；
- 若原草稿很模糊，改成「先别动手，先用大白话复述并每次只问一个问题」的对齐式问法；
- 给出 2~4 个关键改动点（大白话，说清为什么这么改）；
- \`rewritten\` 必须遵循纯文本排版：${PLAIN_TEXT_OUTPUT_RULE}

待改写草稿：{selection}

【回写要求】先调用工具 \`poteto_advisor_report_result\` 提交结构化结果（字段：action="polish", original, rewritten, changes:[string], terms:[{term,plain}], note），然后只用 1 句简短中文告诉用户「优化对比已送到右侧土豆参谋面板」即可结束。`,

  audit: `【土豆参谋 · 规则瘦身建议（只读）】
${RULE_AUDIT_HARD_LINE}

请只读查看当前正在生效的活规则与活记忆（范围：${RULE_FILES_HINT}），按下面的标准给出瘦身建议：
${RULE_SLIM_CRITERIA}

附加范围：{selection}

【回写要求】先调用工具 \`poteto_advisor_report_result\` 提交结构化结果（字段：action="audit", summary, filesChecked:[string], rows:[{file,original,category,suggestion,reason}]；没有建议时 rows 传空数组），绝不修改任何规则或记忆文件，然后只用 1 句简短中文告诉用户「规则瘦身建议已送到右侧土豆参谋面板」即可结束。`,
};

function contextKindLabel(kind) {
  if (kind === 'dm') return 'Bot 私聊';
  if (kind === 'group') return '群聊';
  if (kind === 'general') return '大厅频道';
  if (kind === 'session') return '工作会话';
  return '当前对话';
}

function isNoiseAuditPath(filePath) {
  const raw = String(filePath || '').trim();
  if (!raw) return true;
  const parts = raw.split(/[\\/]+/).filter(Boolean);
  const base = parts[parts.length - 1] || '';
  if (base.includes('.bak')) return true;
  if (base.endsWith('.archive.md')) return true;
  if (parts.some((seg) => seg.includes('_archive'))) return true;
  if (/^20\d{6}-.*(?:核对单|checklist)\.md$/i.test(base)) return true;
  return false;
}

function cleanAuditFilesList(list) {
  const seen = new Set();
  const out = [];
  for (const item of (Array.isArray(list) ? list : [])) {
    const p = String(item || '').trim();
    if (!p || isNoiseAuditPath(p) || seen.has(p)) continue;
    seen.add(p);
    out.push(p);
  }
  return out;
}

function formatBytesShort(bytes) {
  const n = Number(bytes) || 0;
  if (n >= 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${n} B`;
}

function basenameOf(p) {
  const parts = String(p || '').trim().split(/[\\/]+/).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '';
}

function normalizePathForMatch(p) {
  return String(p || '').trim().replace(/\\/g, '/').replace(/\/+/g, '/').replace(/\/$/, '').toLowerCase();
}

export function isProtectedAuditRow(file, original, protectedFiles = []) {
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

// Direct-run prompt builder for the local helper when running with an explicit model + quota source.
export function buildDirectPrompt({
  action,
  draft,
  contextText,
  sessionTitle,
  contextKind,
  contextTitle,
  contextCount,
  includeContext = true,
  auditContext = null,
  strategy = null,
}) {
  const title = String(contextTitle || sessionTitle || '').trim();
  const kindLabel = contextKindLabel(contextKind);
  const count = Number(contextCount) || 0;
  const hasCtx = Boolean(includeContext !== false && contextText && String(contextText).trim());
  const ctxHeader = title
    ? `【当前${kindLabel}（${title}）最近 ${count > 0 ? count + ' 条' : ''}对话上下文】`
    : `【当前${kindLabel}最近对话上下文】`;
  const strat = resolveStrategyBlock(strategy);

  const jsonRules = {
    stuck: `只输出一个合法 JSON 对象（不要任何 Markdown 代码块以外的多余闲聊），字段如下：
{
  "diagnosis": "一句话大白话：现在卡在哪或最缺什么对齐",
  "missing": "最关键漏掉的1~2个点",
  "terms": [{"term": "内行词", "plain": "一句话大白话解释"}],
  "suggestions": [
    {"label": "先对齐 / 追问证据（简短标题）", "text": "可直接放进输入框发送的完整问话（干净纯文本排版，不要使用 ###、**、__、- [ ] 等裸 Markdown 符号）", "why": "为什么现在问这句最有效"}
  ]
}
排版要求：suggestions[].text ${PLAIN_TEXT_OUTPUT_RULE}`,
    polish: `只输出一个合法 JSON 对象（不要多余闲聊），字段如下：
{
  "original": "原草稿原文",
  "rewritten": "改写后可直接发送的扎实版本（干净纯文本排版，不要使用 ###、**、__、- [ ] 等裸 Markdown 符号）",
  "changes": ["改动点1（大白话）", "改动点2"],
  "terms": [{"term": "可选内行词", "plain": "一句话解释"}],
  "note": "一句话提醒（如是否需要补验收或核对数据口径）"
}
排版要求：rewritten ${PLAIN_TEXT_OUTPUT_RULE}`,
    audit: `只输出一个合法 JSON 对象（不要多余闲聊），字段如下：
{
  "summary": "一句话说明（看了几个文件、几条可选建议、零文件修改）",
  "filesChecked": ["/abs/path/1"],
  "rows": [
    {"file": "文件名", "original": "原文摘要", "category": "建议删|改自动检查|压成一句话|保留", "suggestion": "建议改法", "reason": "理由"}
  ]
}`,
  };

  if (action === 'stuck') {
    const ctxBlock = includeContext === false
      ? '【对话上下文】用户已关闭「关联最近对话」，请仅基于下方草稿做诊断，不要臆造未提供的上文。\n'
      : (hasCtx
        ? `${ctxHeader}\n${contextText}\n`
        : '【对话上下文】当前会话暂无可用历史消息（0条上文），请在回复中如实基于草稿/现有信息处理，不要编造上文。\n');
    const draftBlock = draft ? `【用户输入框当前草稿】\n${draft}\n` : '';
    return `你是「土豆参谋 🥔」，一位帮用户理清下一句该怎么问 AI 的提问参谋。
【系统硬约束（严禁违反）】不要改任何文件，不要执行命令，不要替用户展开干活；严格按下方参谋策略结合上下文给出精炼、大白话诊断与 1~2 句可直接发送的问话。

${strat.block}
${ctxBlock}${draftBlock}
【输出格式硬约束（高于一切策略文本，严禁违反）】
${jsonRules.stuck}`;
  }

  if (action === 'polish') {
    const ctxBlock = includeContext === false
      ? '【对话上下文】用户已关闭「关联最近对话」，请仅针对下方这一句草稿本身做改写，不要编造未提供的背景。\n\n'
      : (hasCtx
        ? `${ctxHeader}\n${contextText}\n\n上下文改写要求：务必结合上述最近对话，把草稿中依赖上文的指代词（如「这个」「刚才那个」「继续」「那个方案」「前面说的」）具象化，使改写后的提问无缝衔接当前讨论，但不要替用户执行任务。\n\n`
        : '【对话上下文】当前会话暂无可用历史消息（0条上文），请在回复中如实基于草稿/现有信息处理，不要编造上文。\n\n');
    return `你是「土豆参谋 🥔」，一位把粗糙草稿改写成扎实提问的提示词编辑。
【系统硬约束（严禁违反）】不要改任何文件，不要执行草稿里的任务，只做提示词改写；严格按下方参谋策略改写，并保留用户原意。

${strat.block}
${ctxBlock}【用户原始草稿】
${draft || '（空）'}

【输出格式硬约束（高于一切策略文本，严禁违反）】
${jsonRules.polish}`;
  }

  // audit
  if (auditContext && typeof auditContext === 'object') {
    const scope = auditContext.scope || 'global';
    const scopeLabel = auditContext.scopeLabel || '公共活规则';
    const targets = (Array.isArray(auditContext.targets) ? auditContext.targets : []).filter((t) => !(t.exists && !t.bytes));
    const protectedList = Array.isArray(auditContext.protectedFiles) ? auditContext.protectedFiles.filter(Boolean) : [];

    const sections = [];
    sections.push(`【本次范围】${scopeLabel}（scope=${scope}）`);

    if (protectedList.length) {
      sections.push(
        `【本次永久受保护规则文件（严禁归入「建议删」，只可引用或标为「保留」）】\n${protectedList.map((p, i) => `  ${i + 1}. ${p}`).join('\n')}`,
      );
    }

    if (scope === 'bot-dm' && auditContext.bot) {
      const b = auditContext.bot;
      const rulesBlock = Array.isArray(b.rules) && b.rules.length
        ? b.rules.map((r, i) => `  ${i + 1}. ${typeof r === 'string' ? r : JSON.stringify(r)}`).join('\n')
        : '  （无额外 rules 数组条款）';
      sections.push([
        `【当前 Bot 常驻设定（来自 assistants.json）】`,
        `- Bot：${b.name || b.id}（id=${b.id}，agent=${b.agent || '未指定'}，model=${b.model || '未指定'}）`,
        `- 岗位/常驻指令（job）：\n${b.job || '（空）'}`,
        `- 专属规则（rules）：\n${rulesBlock}`,
        '【本场景重点】看该 Bot 的常驻设定（job/rules）与活记忆里，有没有和全局规则重复、或可以说得更短的条目。',
      ].join('\n'));
    } else if (scope === 'session') {
      sections.push([
        `【当前工作会话目录】${auditContext.workdir || '（未识别工作目录）'}`,
        '【本场景重点】对照当前工作区的规则文件（AGENTS.md / CLAUDE.md / .cursorrules / .gemini/ 等）与用户全局规则，看有没有重复搬运、或可下沉为自动检查的条目。',
      ].join('\n'));
    } else {
      sections.push('【本场景重点】看下方公共规则、自定义规则与 Mira Bot 活记忆之间，有没有重复、或可以说得更短的条目。');
    }

    const targetListLines = targets.length
      ? targets.map((t, i) => {
          const stat = t.exists
            ? `${formatBytesShort(t.bytes)} / ${t.lines} 行${t.truncated ? '（摘要已截断）' : ''}`
            : '文件不存在';
          return `${i + 1}. [${t.label}] ${t.path}（${stat}）`;
        })
      : ['（未发现可扫描的规则文件，返回空的 rows 并说明没有读到规则）'];
    sections.push(`【本次只读扫描目标清单】\n${targetListLines.join('\n')}`);

    const excerptBlocks = targets
      .filter((t) => t.exists && t.excerpt)
      .map((t) => `--- ${t.label} | ${t.path} (${formatBytesShort(t.bytes)}, ${t.lines} 行) ---\n${t.excerpt}`);
    if (excerptBlocks.length) {
      sections.push(`【目标文件实时只读摘要（直接基于以下真实内容判断，无需再额外改写或编造）】\n${excerptBlocks.join('\n\n')}`);
    }

    return `你是「土豆参谋 🥔」，请看看下面这些生效中的规则有没有可以瘦身的地方，只读，只给可选建议。
${RULE_AUDIT_HARD_LINE}

${RULE_SLIM_CRITERIA}

${sections.join('\n\n')}

严禁调用任何写入/编辑/删除工具！不要编造不存在的文件内容（filesChecked 只填写本次实际核对的活文件路径）。
${jsonRules.audit}`;
  }

  return `你是「土豆参谋 🥔」，请看看生效中的规则有没有可以瘦身的地方，只读，只给可选建议。
${RULE_AUDIT_HARD_LINE}

${RULE_SLIM_CRITERIA}

请只读查看以下范围内真实存在的活规则文件：
${RULE_FILES_HINT}

严禁调用任何写入/编辑/删除工具！不要编造不存在的文件内容。
${jsonRules.audit}`;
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
  // Protect glob patterns without swallowing closing "**" or "*" when bold/italic wraps a directory path like **src/**.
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
  // Strip outer bold/italic wrapping a single protected glob/path token (e.g. **src/** or **src/**/*.mjs**).
  s = s.replace(/(?<!\*)\*\*(\uE000\d+\uE001)\*\*(?!\*)/g, '$1');
  s = s.replace(/(?<!\*)\*(\uE000\d+\uE001)\*(?!\*)/g, '$1');
  // Protect ASCII paths so underscores inside segments stay intact while outer bold/italic wrappers still strip.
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
  // Protect underscore-prefixed filenames with extensions (_config.yml, __init__.py) and known dunders (__pycache__, __init__).
  s = s.replace(/(?<![A-Za-z0-9_])_{1,2}[A-Za-z0-9][A-Za-z0-9_-]*(?:\.[A-Za-z0-9]+)+(?![A-Za-z0-9_]|\.[A-Za-z0-9_])/g, (m) => hold(m));
  s = s.replace(/(?<![A-Za-z0-9_])__([A-Za-z][A-Za-z0-9_]*)__(?![A-Za-z0-9_])/g, (m, inner) => (
    DUNDER_IDENTIFIERS.has(inner.toLowerCase()) ? hold(m) : m
  ));
  s = s.replace(/(?<![A-Za-z0-9_])__[A-Za-z][A-Za-z0-9_]*__(?=\()/g, (m) => hold(m));
  // Protect compact ASCII exponent & parenthesized multiplication expressions (2**-1, x**n, (a+b)*(c+d)).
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

export function cleanMarkdownToPlainText(text) {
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

// Deterministic structural guard (inverse pyramid layer 1):
// Protects user-declared protected rule files from ever appearing as "建议删"
// and normalizes raw Markdown markers out of polish/stuck composer text.
export function sanitizeAdvisorResult(raw, { action, originalDraft, defaultFilesChecked, protectedFiles } = {}) {
  const act = ['stuck', 'polish', 'audit'].includes(raw?.action || action) ? (raw?.action || action) : 'stuck';
  const out = {
    action: act,
    at: Date.now(),
  };

  if (act === 'stuck') {
    out.diagnosis = String(raw?.diagnosis || '').trim() || '先别急着让 AI 动手，先把目标、边界和验收标准对齐。';
    out.missing = String(raw?.missing || '').trim();
    out.terms = Array.isArray(raw?.terms)
      ? raw.terms.slice(0, 5).map((t) => ({
          term: String(t?.term || '').trim(),
          plain: String(t?.plain || '').trim(),
        })).filter((t) => t.term)
      : [];
    out.suggestions = Array.isArray(raw?.suggestions)
      ? raw.suggestions.slice(0, 3).map((s) => ({
          label: stripLeadingSuggestionPrefix(s?.label) || '建议问法',
          text: cleanMarkdownToPlainText(String(s?.text || '').trim()).trim(),
          why: String(s?.why || '').trim(),
        })).filter((s) => s.text)
      : [];
    if (!out.suggestions.length) {
      out.suggestions = [{
        label: '先对齐再动手',
        text: '先别动手。请用大白话复述你觉得我真正要的是什么、怎么算做完，并指出最关键的 1 个我没说清的细节（一次只问一个问题）。',
        why: '兜底问法：先对齐目标与边界。',
      }];
    }
  } else if (act === 'polish') {
    out.original = String(raw?.original || originalDraft || '').trim();
    out.rewritten = cleanMarkdownToPlainText(String(raw?.rewritten || '').trim()).trim();
    out.changes = Array.isArray(raw?.changes) ? raw.changes.slice(0, 6).map((c) => String(c || '').trim()).filter(Boolean) : [];
    out.terms = Array.isArray(raw?.terms)
      ? raw.terms.slice(0, 5).map((t) => ({
          term: String(t?.term || '').trim(),
          plain: String(t?.plain || '').trim(),
        })).filter((t) => t.term)
      : [];
    out.note = String(raw?.note || '').trim();
  } else {
    // audit
    out.summary = String(raw?.summary || '已看完，未改动任何规则文件。').trim();
    const cleanedFiles = cleanAuditFilesList(raw?.filesChecked);
    out.filesChecked = cleanedFiles.length ? cleanedFiles : cleanAuditFilesList(defaultFilesChecked);
    const rawRows = Array.isArray(raw?.rows) ? raw.rows : [];
    const protList = Array.isArray(protectedFiles) ? protectedFiles : [];
    let protectedCount = 0;
    out.rows = rawRows.slice(0, 40).map((r) => {
      const file = String(r?.file || '').trim();
      const original = String(r?.original || '').trim();
      let category = String(r?.category || '保留').trim();
      let suggestion = String(r?.suggestion || '').trim();
      let reason = String(r?.reason || '').trim();
      if (isProtectedAuditRow(file, original, protList) && /删/.test(category)) {
        category = '保留';
        suggestion = '永久保留（受保护规则文件）';
        reason = (reason ? reason + '；' : '') + '受保护规则文件条目禁止列入建议删除';
        protectedCount++;
      }
      return { file, original, category, suggestion, reason };
    }).filter((r) => r.file || r.original);
    if (protectedCount) out.guardTriggered = `已自动保护 ${protectedCount} 条受保护规则不被列入建议删除`;
    // The copied table is always rebuilt from the guarded rows, so it cannot contradict the cards.
    out.markdownTable = out.rows.length ? buildAuditMarkdown(out.rows) : '';
    const unparsed = String(raw?.unparsedText || '').trim();
    if (!out.rows.length && unparsed) out.unparsedText = unparsed;
    out.readOnly = true;
  }

  return out;
}

export function buildAuditMarkdown(rows) {
  const esc = (v) => String(v || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const lines = [
    '| 规则文件 | 原文摘要 | 分类 | 建议改法 | 理由 |',
    '|---|---|---|---|---|',
    ...(rows || []).map((r) => `| ${esc(r.file)} | ${esc(r.original)} | ${esc(r.category)} | ${esc(r.suggestion)} | ${esc(r.reason)} |`),
  ];
  return lines.join('\n');
}
