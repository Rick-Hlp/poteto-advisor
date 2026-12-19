# Poteto Advisor

**English** | [简体中文](./README.zh-CN.md)

A right-rail prompt advisor and draft editor for Mira. It diagnoses where a conversation is stuck, rewrites rough drafts into clear requests, and runs read-only rule audits without changing files. Every write action only fills your Mira composer; you always review the text and press Enter yourself.

## What it does

When working with AI assistants in Mira, most wasted turns come from vague prompts, missing acceptance criteria, or bloated rule files. Poteto Advisor sits in Mira's right rail beside your active work session, Bot DM, or group chat and helps you tighten what you are about to send before you hit Enter.

Common use cases:

- **Unblocking a stalled conversation.** Figure out what is misaligned, pick up 2 to 4 useful domain terms in plain language, and get 1 to 2 ready-to-send follow-up questions.
- **Sharpening a rough draft.** Turn short or context-dependent notes (such as "fix that error" or "continue from earlier") into concrete prompts with a one-sentence goal, effort level, checkable acceptance items, and verification evidence.
- **Working across multiple rooms safely.** Switch between work sessions, Bot DMs, and group chats with automatic draft sync and model inheritance, while blocking accidental cross-session writes.
- **Auditing rule and memory bloat.** Run a read-only check scoped to the current project, Bot, or global active rules, and export a structured Markdown cleanup table.

| Field | Value |
|---|---|
| Mira plugin ID | `rick-hlp.poteto-advisor@mira` |
| GitHub repository | `Rick-Hlp/poteto-advisor` |
| Entry point | Mira right rail (`Poteto Advisor` / `土豆参谋`) |
| Supported surfaces | Desktop and Web (`pro.mira` API v1) |
| Declared plugin permissions | None (`permissions: []`) |
| License | MIT (methodology derived from `pstack`, Lauren Tan 2026) |

## Core features

### 1. Live window binding and draft sync

- **Automatic target detection.** When the local helper is running, the panel detects the active Mira window across Work Sessions, Bot DMs, Group Chats, General, and standalone channel windows.
- **Two-way draft controls.** Typing in the Mira main composer mirrors into the right-rail draft box automatically. Use **从主框读取** (Read from composer) to pull on demand, or **清空此处** (Clear panel draft) to clear only the panel box without touching the main composer or re-pulling the old draft on the next run.
- **Recent context toggle.** Enabled by default to include up to the last 10 non-retracted messages from the active room or session (capped at 420 characters per message and 4,500 characters total). When a room has no history, the badge switches to **暂无上文** (No context) and prevents running an empty-draft diagnosis.

### 2. Stuck diagnosis ("What should I ask next")

- Click **我现在该问什么** to analyze the current conversation context and optional draft without modifying files or executing tasks.
- Returns a plain-language diagnosis of the main blocker, 1 to 2 missing alignment points, optional domain terms with plain explanations, and 1 to 2 direct follow-up questions with rationale.
- Click **追加到草稿（不发送）** to append a suggested question to the end of your active composer without overwriting existing text or sending it, or click **复制** to copy.

### 3. Draft polish ("Rewrite this draft")

- Click **帮我改这句话** to rewrite your rough draft while preserving your original intent. When context is enabled, ambiguous references ("this", "that plan", "keep going") are resolved against the last 10 messages.
- **Stacked default and wide side-by-side compare.** Results open in a full-width vertical layout showing the rewritten prompt first and the clamped original draft below (expandable on click). When the panel is at least 520 px wide and the length ratio between original and rewritten text is within 2.5x, a **左右对比 / 单列阅读** toggle appears for side-by-side comparison. The bullet list of rewrite reasons stays collapsed under **查看改动理由** until opened.
- **Sticky replace bar and conflict-safe undo.** Click **回填到当前会话（不发送）** to replace the composer text via React-synced `setValue` (preserving multiline text and verifying by readback, with `Cmd/Ctrl+A` plus paste fallback in work sessions). Empty outputs, duplicate writes, and rapid double-clicks are blocked automatically.
- **Undo protection.** Click **撤销回原稿** to restore the exact pre-replace text (including restoring an originally empty composer). If you edited the composer after replacing, undo pauses and opens a conflict card showing both texts so you can keep your edits, copy the original, or confirm overwrite.

### 4. Dynamic read-only rule audit

The audit button label and scan scope adapt automatically to your active Mira window. Every audit is strictly read-only and never modifies a file.

- **Work Session (`体检本项目规则`).** Scans the project's `AGENTS.md`, matching project rule packs under `~/个人沉淀/库/规则/项目规则包/`, global `AGENTS.md`, and `全局底线.md`.
- **Bot DM excluding Mira Bot (`体检该 Bot 规则`).** Scans that Bot's `job` and `rules` in `~/.mirasim/chat/assistants.json`, its live memory file under `~/.mirasim/chat/assistant-memory/<botId>.md`, global `AGENTS.md`, and `全局底线.md`.
- **Mira Bot DM, Group Chat, General, or unbound (`体检公共规则`).** Scans global active rule files (global `AGENTS.md`, `全局底线.md`, routing table, and Mira Bot live memory `matrix.md`) and reports the top 5 largest live Bot memory files as trim candidates.

Audit safeguards and output:

- **Noise exclusion.** Automatically ignores `.bak*` backups, `.archive.md` files, `_archive*` folders, and dated one-off checklists (`YYYYMMDD-*核对单.md`).
- **Four-category cleanup table.** Classifies each finding into `建议删` (remove), `改自动检查` (turn into an automated check), `压成一句话` (compress to one line), or `保留` (keep), paired with a collapsible **已检查文件清单** (scanned files list) and one-click Markdown table copy.
- **Hard baseline guard.** Code-level guards in both `src/prompts.mjs` and `pro.mira/functions.js` prevent any rule from `全局底线.md` from being classified for deletion.

### 5. External strategies, model routing, and safety guards

- **Hot-reloaded external `.md` strategies.** The helper watches `~/个人沉淀/库/参谋策略` and lists `.md` strategy files live (pinning `土豆姐（默认）` and `Rick方案` first, and ignoring hidden files, `README.md`, `.bak*`, and `.archive.md`). Edits and new files apply on the next click without restarting. The strategy menu supports keyboard navigation and **打开策略目录** (Open strategy folder). Missing, empty, or unreadable files fall back to the built-in default strategy while system constraints and JSON output schemas remain locked in code.
- **Three model modes with global search.**
  - **固定模型 (Pinned default).** Saved across sessions. Starts with a balanced flagship recommendation from your installed agents and can be updated anytime from the Custom tab via **设为固定模型**.
  - **跟随当前 (Follow active).** Inherits the active Work Session model, the active Bot DM model, or Mira Bot's model in group chats and channels, capping very heavy inherited reasoning levels (`max`, `ultra`, `xhigh`) to `medium` for faster turnaround.
  - **临时选择 (Custom).** Filter by Recommended, All, or individual installed agents (Antigravity, Codex, Claude Code, Grok Build, and valid BYOK profiles). Typing in the search box runs a **global search across the entire catalog** regardless of the active filter tab and displays a match-count hint.
- **Quota source, effort, and execution receipts.** Detects live local quota sources (local account / BYOK, Mira personal platform credit, space shared credit, or Mira global default; BYOK models lock to local). Supports reasoning effort toggles (`low`, `medium`, `high`) when offered by the model. Every result shows a receipt bar (action, bound target, strategy, context count, actual model, and elapsed time), live timer with **停止等待** (cancels stale late arrivals by request ID), quick **重试 / 换模型** buttons on error, and automatic renaming and archiving of background direct-run helper sessions.
- **Cross-session write isolation.** Each run snapshots its originating target (`kind`, `targetId`, `title`). Switching rooms mid-run keeps the late result out of the new room and displays a banner pointing back to the original room. All insert, replace, and undo writes verify the active target on both panel and helper sides (`target_mismatch`).
- **Manual draft conflict protection.** Editing the panel draft marks it **已手改** (Manually edited) and persists it across polls, room switches, and reconnects. If the main composer changes meanwhile, a conflict bar lets you keep your manual draft, preview the main composer, or adopt the main composer text. Drafts written while offline carry over safely when the helper reconnects.
- **Offline degradation and truthful copy fallback.** When the local helper is offline, the panel preserves local drafts, offers reconnect and startup instructions, and switches all write actions to **一键复制** (Copy). If clipboard APIs fail inside a restricted sandbox, a read-only manual copy textarea opens pre-selected instead of falsely claiming success. Light and dark contrast adapts automatically to the Mira host theme.

## Typical workflow

1. Open **Poteto Advisor / 土豆参谋** in Mira's right rail. The top bar binds to your active Work Session, Bot DM, or Group Chat.
2. Check the bound target and the **带10条上文** (recent context) toggle. Optionally pick a `.md` strategy or switch model mode (Pinned / Follow / Custom) in the **下次使用** card.
3. Type in Mira's main composer to sync automatically, or edit directly in the panel's draft box.
4. Click **我现在该问什么** when stuck, **帮我改这句话** to polish a draft, or the dynamic rule audit button for a read-only rule check.
5. Inspect the execution receipt and compare the rewritten prompt against the original (switch to side-by-side on wide panels, or expand rewrite reasons and scanned files as needed). Click **追加到草稿（不发送）** or **回填到当前会话（不发送）**.
6. If you want your previous wording back, click **撤销回原稿** (resolving any post-replace edits through the conflict card). When satisfied, press Enter in Mira yourself to send.

## Installation and local helper

### 1. Install the plugin in Mira

- **From the Mira plugin market.** Search for **Poteto Advisor** (`土豆参谋`) or install by plugin ID: `rick-hlp.poteto-advisor@mira`.
- **From source (verify, pack, and install locally).**

```sh
git clone https://github.com/Rick-Hlp/poteto-advisor.git
cd poteto-advisor
npm run check
npm test
~/.mirasim/bin/mirasim-publish plugin pack . dist-plugin
~/.mirasim/bin/mirasim ui-cli call installPlugin --args "{\"source\":\"$PWD/dist-plugin\"}"
```

For local live development inside Mira, you can also run `~/.mirasim/bin/mirasim-publish plugin dev .`.

### 2. Start and manage the local helper

Mira plugin panels run inside an isolated sandbox. Running the local helper connects to your local Mira host over WebSocket and enables live composer syncing, one-click replace and undo, model and quota discovery, hot-reloaded external strategies, and dynamic rule-file collection. Without the helper, the panel remains usable in local draft and copy-fallback mode.

**macOS LaunchAgent (recommended, reuses Mira's bundled Node runtime):**

```sh
# Install and start on login
npm run helper:install

# Temporarily stop the helper
launchctl bootout gui/$(id -u)/pro.poteto-advisor.helper

# Start the helper again
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/pro.poteto-advisor.helper.plist

# Remove the LaunchAgent
npm run helper:uninstall

# Follow helper logs
tail -f ~/Library/Application\ Support/poteto-advisor/helper.log
```

**Foreground run (or non-macOS):**

```sh
npm run helper
```

Optional environment variables: `POTETO_ADVISOR_DATA` overrides the helper data and log directory, and `MIRASIM_HOME` overrides the default `~/.mirasim` directory.

### 3. Custom strategy directory

By default, the helper scans `.md` files in `~/个人沉淀/库/参谋策略`. Click **打开策略目录** at the bottom of the strategy menu to create and open this folder. Add or edit any `.md` file with your own prompting guidelines; changes apply immediately on the next run without restarting the helper. If the folder does not exist or has no valid `.md` files, the plugin falls back to the built-in default strategy.

## Verification and project layout

Run the repository checks and unit tests:

```sh
npm run check
npm test
```

- `npm run check` runs `node --check` across all 15 JS/MJS files, verifies version alignment across `package.json`, `plugin.json`, and `helper/advisor-helper.mjs`, validates manifest guards and icon limits, and runs `mirasim-publish plugin check` when installed.
- `npm test` runs all 51 unit and behavioral tests covering prompt guards, room/session binding, model inheritance, dynamic rule audit scoping, external strategy hot-reload, cross-session write blocking, draft conflict handling, and undo protection.

Repository structure:

- `plugin.json`: Mira Agent Plugins 1.0 manifest (`extensions["pro.mira"]`, right-rail app and `report_result` tool schema).
- `pro.mira/ui/`: Self-contained right-rail panel (`panel.html`, `panel.js`, `panel.css`, inline `avatars.js`) and plugin assets (`pro.mira/assets/`).
- `pro.mira/functions.js`: Sandboxed plugin functions (`reportResult`, `pull`, `put`, `sync`, `take`).
- `src/prompts.mjs`: Shared prompt kernel, built-in fallback strategy, and deterministic safety guards.
- `helper/`: Local helper daemon (`advisor-helper.mjs`), Mira WS bridge (`host.mjs`), live context and model-inheritance reader (`context-reader.mjs`), guarded composer bridge (`composer.mjs`), dynamic audit collector (`audit-context.mjs`), strategy hot-loader (`strategy-loader.mjs`), model runner (`model-runner.mjs`), and LaunchAgent installer (`install.mjs`).
- `scripts/` and `test/`: Verification gate (`scripts/check.mjs`), manifest generator (`scripts/sync-manifest.mjs`), and unit test suite (`test/unit.test.mjs`).

## License and attribution

This project is licensed under the MIT License. See [LICENSE](./LICENSE) for the full text.

Portions of the prompting methodology and Chinese adaptations (`/reframe`, `/sharpen`, `/in-your-own-words`, and the inverse-pyramid rule-cleanup workflow) are derived from `pstack` (`github.com/cursor/plugins/pstack`), preserving the original **Lauren Tan (poteto) 2026 MIT License** notice.
