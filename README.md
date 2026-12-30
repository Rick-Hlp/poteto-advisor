# Poteto Advisor

![Poteto Advisor / 土豆参谋](pro.mira/assets/cover.png)

**English** | [简体中文](./README.zh-CN.md)

A right-rail prompt advisor and draft editor for Mira. It diagnoses where a conversation is stuck, rewrites rough drafts into clear requests, and offers optional, read-only rule trimming suggestions. Every write action only fills your Mira composer; you always review the text and press Enter yourself.

## Feature preview

Open Poteto Advisor from Right Rail › Apps › Plugin Pages. Basic mode works beside any Work Session. The optional desktop helper can start at login on macOS, Windows, and Linux and powers enhanced mode on desktop, web, and phone.

- [Getting started and setup](pro.mira/assets/shot-1-guide.png) · Open the ? guide and choose your OS in the installation help.
- [Desktop, web, and phone](pro.mira/assets/shot-2-relay.png) · Web and phone can relay through the online host. Phone uses touch-friendly bottom drawers and falls back to the current Work Session when the host goes offline, with copy and native fill where available.
- [Conversations and context](pro.mira/assets/shot-3-context.png) · On web or phone, browse bot DMs, groups, Work Sessions, or the lobby. Choose recent N, all, individual messages, or draft only.
- [Strategies, models, and rule trimming](pro.mira/assets/shot-4-tuning.png) · Switch external strategies, model, quota, and reasoning depth. Review categorized suggestions for active project, bot, or shared rules.

Screenshots show the current panel with synthetic demo data.

## Complete Text Usage Guide

You can get started from text alone without relying on screenshots (works on macOS, Windows, Linux, and Mira Web).

### Step 1: Install, open, and pin to the right rail

1. **Install the plugin.** In Mira, open **Settings > Plugins > Mira Plugins**, search for **Poteto Advisor** (`土豆参谋`) or install by plugin ID `rick-hlp.poteto-advisor@mira` (you can also add a packed local folder `dist-plugin` or Git repository).
2. **Open the panel.** Open **Apps > Plugin Pages** on Mira's right rail and click **Poteto Advisor** (`土豆参谋`). To keep it always within reach, click `…` beside the entry and choose **Pin to right rail**.
3. **Read built-in hover tips anytime.**
   - Hover the pinned right-rail icon for a one-line summary and live status.
   - Inside the panel, hover the top-right **`?` icon** or the **mascot / title** to open the compact 3-step quick guide (includes a `中文 / EN` toggle; click `?` to pin it open, press `Esc` or click outside to close).

### Step 2: Pick a mode (zero-setup Basic vs optional Local Helper)

- **Basic mode (works immediately, macOS / Windows / Linux / Mira Web):**
  1. Open any **Work Session**, then open Poteto Advisor beside it (status badge shows **基础模式** / Basic).
  2. Paste or type your draft into the panel draft box (**输入框草稿**); for stuck diagnosis you can run directly against the active session.
  3. Click an action to run via the active session. On Mira 0.0.941 or later, click **追加到草稿 / 回填到当前会话（不发送）** to put the text into your composer; on earlier versions click **一键复制** (One-click copy) and paste. Either way you press Enter yourself.
- **Enhanced mode (optional local helper, macOS, Windows & Linux login auto-start):**
  1. Install the optional helper once (see [Install or upgrade the local helper](#2-optional-install-or-upgrade-the-local-helper-desktop-enhanced-mode) below); the status badge turns green (**在线** / Online).
  2. Automatically tracks your active **Work Session, Bot DM, Group Chat, General room, and standalone channel window**, mirroring whatever you type in the main composer.
  3. Click **追加到草稿（不发送）** (Append without sending) for stuck suggestions, or **回填到当前会话（不发送）** (Replace without sending) for rewrites, with one-click **撤销回原稿** (Undo).

### Step 3: Four everyday workflows

1. **Workflow A — Stuck and unsure what to ask next ("我现在该问什么")**
   - With the helper online, choose the context for the current conversation: recent N messages (10 by default, adjustable from 1 to 50), all messages, individually selected messages, or draft only.
   - Click **我现在该问什么**. The panel returns a plain-language blocker diagnosis, 1–2 missing alignment points, plain explanations of key domain terms, and ready-to-send option cards (labeled `方案 A` / `方案 B` when multiple options exist — pick just one, no need to send all).
   - Click **追加到草稿（不发送）** (helper online, or basic mode on Mira 0.0.941 or later) to append to the main composer, or **一键复制** (basic mode on earlier versions) to copy.
2. **Workflow B — Sharpening a rough draft ("帮我改这句话")**
   - Type or paste your rough draft (for example, "keep fixing that error from earlier"). Use **清空此处** to clear only the panel box without touching the main composer, or **从主框读取** to pull the main composer on demand.
   - Click **帮我改这句话**. Results open in a full-width stacked view with clean plain-text output (no raw Markdown symbols) above the clamped original draft. At `≥ 520 px` panel width (within a `2.5x` length ratio), a **左右对比 / 单列阅读** side-by-side toggle appears; rewrite rationale stays collapsed under **查看改动理由**.
   - Click the sticky **回填到当前会话（不发送）** button to replace your composer text, review it, and press Enter yourself. Click **撤销回原稿** to restore the exact prior text (if you edited the composer after replacing, a conflict card lets you keep your edits, copy the original, or confirm overwrite).
3. **Workflow C — Trimming bloated rule files ("规则瘦身建议 · 只读")**
   - The button label and scan scope adapt automatically: Work Session (`本项目规则瘦身建议`), Bot DM excluding Mira Bot (`该 Bot 规则瘦身建议`), or Mira Bot DM / Group / General (`公共规则瘦身建议`).
   - Click to run a strictly read-only scan of live rule and memory files (excluding `.bak*` backups, archives, and dated checklists). The scan returns up to six optional suggestions, and can return zero when nothing is worth changing. Suggestions use four categories (`建议删` remove, `改自动检查` automate, `压成一句话` compress, `保留` keep) alongside an expandable **已检查文件清单** (scanned files list).
   - Click **复制完整对比表 (Markdown)** to save or share the table. Zero files are ever modified, and configured protected files are blocked in code from deletion.
4. **Workflow D — Switching external `.md` strategies and models (helper mode)**
   - Click the strategy selector (**策略：土豆姐（默认）**) in the config card to switch external `.md` strategies, or click **打开策略目录** to edit/add `.md` files with instant hot-reload on the next click.
   - Click **切换** to expand the model drawer and choose between **固定模型** (Pinned default), **跟随当前** (Follow active window model, capping `max`/`ultra`/`xhigh` effort to `medium` for speed), or **临时选择** (Custom with global search across all models, quota source switcher, reasoning effort pills, and one-click **设为固定模型**).

### Step 4: Two tiers compared

| Capability | Basic mode (zero setup, Desktop & Web) | Enhanced mode (optional local helper, Desktop) |
|---|---|---|
| Works immediately after market install | Yes (open beside any Work Session) | Yes (ask an agent via bundled skill or run one line) |
| Stuck diagnosis, draft polish, rule trimming suggestions | Yes (via Mira native session channel) | Yes (direct run with any installed agent/model) |
| Manual draft box & truthful one-click copy | Yes | Yes |
| Live composer mirroring | No, paste your draft into the panel | Yes |
| One-click replace & conflict-safe undo | Mira 0.0.941 or later (native fill, never reads your composer); copy and paste on earlier versions | Yes (React-synced `setValue` + conflict-safe undo) |
| Bot DMs, Group Chats, General, channel windows | Work Sessions only | Yes (automatic window binding + cross-session guards) |
| Per-session context depth picker (1–50 messages) | Follows active Work Session | Yes (recent `1/2/5/10/20/50` or custom `1–50`, all, selected messages, or draft only) |
| Model / quota / effort drawer & global search | Uses active session model | Yes (Pinned / Follow / Custom + quota sources) |
| Hot-reloaded external `.md` strategies | Built-in default strategy | Yes (`~/.mirasim/poteto-advisor/strategies` + custom dir) |
| Dynamic workspace / Bot / global rule collector | Session agent reads local rules | Yes (auto-discovers rules + custom protected files) |
| Supported OS / surface | Mira Desktop (macOS / Windows / Linux) & Mira Web, including phone-sized touch | macOS LaunchAgent, Windows Startup VBS, Linux systemd user service or XDG Autostart |

### Using on Mira Web and phone

- **Isolated from Desktop focus & drafts:** Due to browser sandboxing, Mira Web never follows your Desktop window focus or mirrors Desktop drafts. The status pill shows **网页在线** (Web Online when the local helper is running) or **网页基础** (Web Basic, zero-config beside any Work Session).
- **Browse conversations by type:** Open the selector (**选对话**) to browse and search DMs, groups, Work Sessions or the lobby. On phones, quick picks are in **最近** (Recent). Wide Web panels also show quick chips at the top. Use `☆` to pin a conversation in Recent.
- **Draft-only without picking a room:** If you only want to rewrite text without conversation history, paste directly into the draft box and run polish—the backend strictly avoids falling back to any Desktop room.
- **Native Web fill without sending:** Replace/append actions on Web use Mira's native `fillComposer` to write into the active browser composer without touching Desktop or auto-sending.

| Field | Value |
|---|---|
| Mira plugin ID | `rick-hlp.poteto-advisor@mira` |
| Version | `0.7.7` |
| GitHub repository | `Rick-Hlp/poteto-advisor` |
| Entry point | Mira right rail (`Poteto Advisor` / `土豆参谋`) |
| Supported surfaces | Desktop (macOS / Windows / Linux: Basic + auto-start Local Helper) and Web (Web Online via local helper + Work Session Basic mode) |
| Declared plugin permissions | `session:read`, `session:prompt` (for zero-config Basic mode) |
| License | MIT (methodology derived from `pstack`, Lauren Tan 2026) |

## Core Features & Safety Guards

### 1. Live binding, draft conflict protection, and context depth

- **Cross-session isolation & manual draft guard.** Every request snapshots its originating window so late results never bleed into another room after switching. Manual edits in the panel draft box are marked **已手改** and persisted; if the main composer also changes, a conflict bar lets you keep your manual draft, preview the main draft, or adopt it.
- **Per-session context limit (1–50).** Defaults to the last 10 non-retracted messages (420 chars per item), customizable from `1` to `50` per session (warns above 20 for higher latency/quota). Empty rooms show **暂无上文** and block empty-draft diagnosis.
- **True mid-run abort.** Direct helper runs speak Mira's WebSocket protocol directly; clicking **停止等待** sends a real `stop` frame to interrupt host-side generation and ignores late frames by `clientReqId`.

### 2. Precision composer writes & plain-text sanitization

- **Zero blind writes.** Every composer write verifies the active window matches the bound target (`target_mismatch`), pins Work Session tiles by `mountKey` or visible turn evidence, matches chat rooms by exact room ID, and refuses writes when a thread panel is open (`thread_ambiguous`). Any ambiguity falls back cleanly to clipboard copy.
- **Clean plain-text output.** Both prompts and output sanitizers strip raw Markdown syntax (`###`, `**`, `- [ ]`) into clean plain text while preserving real shell commands, file paths, and fenced code blocks.
- **Truthful copy fallback.** When clipboard access is blocked, an auto-selected read-only manual copy box opens (`Cmd+C` on macOS, `Ctrl+C` on Windows and Linux). On touchscreens, touch and hold to select text in the read-only box.

### 3. Rule trimming suggestions

- **How it differs from Rules Checkup (规矩体检).** Rules Checkup decides by fixed rules whether something is wrong (over limit, missing assistants, expired lines, broken links). This feature only offers optional trimming suggestions: it does not judge length or rank files by size, and returns zero rows when nothing is worth changing.

- **Work Session (`本项目规则瘦身建议`).** Auto-discovers `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `.cursorrules`, `.windsurfrules`, `.github/copilot-instructions.md`, `.gemini/AGENTS.md`, `.gemini/rules/*.md`, `.cursor/rules/*.md|*.mdc`, optional project rule packs, user global rules, and configured extra/protected files.
- **Bot DM excluding Mira Bot (`该 Bot 规则瘦身建议`).** Scans that Bot's `job` and `rules` in `~/.mirasim/chat/assistants.json`, its live memory under `~/.mirasim/chat/assistant-memory/<botId>.md`, user global rules, and protected files.
- **Mira Bot DM, Group Chat, General, or unbound (`公共规则瘦身建议`).** Scans `~/.mirasim` rules, `matrix.md`, user global AI rules, and configured extra/protected files.
- **Noise exclusion & code-level protection.** Ignores `.bak*`, `.archive.md`, `_archive*`, and dated checklists; `protectedFiles` are guarded in both `src/prompts.mjs` and `pro.mira/functions.js` so they can never be classified for deletion.

## Installation and Local Helper

### 1. Install the plugin in Mira

- **From the Mira plugin market.** Search for **Poteto Advisor** (`土豆参谋`) or install by plugin ID: `rick-hlp.poteto-advisor@mira`. Basic mode works immediately beside any Work Session (Desktop and Web).
- **From source (verify, pack, and install locally).**

```sh
git clone https://github.com/Rick-Hlp/poteto-advisor.git
cd poteto-advisor
npm run check
npm test
~/.mirasim/bin/mirasim-publish plugin pack . dist-plugin
~/.mirasim/bin/mirasim ui-cli call installPlugin --args "{\"source\":\"$PWD/dist-plugin\"}"
```

### 2. Optional: install or upgrade the local helper (Desktop enhanced mode)

The local helper is a small loopback-only process talking exclusively to Mira's local `127.0.0.1` WebSocket; its complete source lives in `helper/`. The installer can reuse Mira's bundled Node runtime. Linux also accepts Node.js 22+.

**Option A: Ask a Mira agent (recommended, macOS / Windows / Linux):**

Tell any agent in Mira **"install the Poteto Advisor local helper"** (or 「帮我装土豆参谋本机助手」). The bundled skill (`skills/poteto-advisor/SKILL.md`) installs, starts, and verifies the helper for your OS.

**Option B: Market users one-line install / upgrade (login auto-start):**

- **macOS Terminal (LaunchAgent):**

```sh
H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1) && [ -n "$H" ] && ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$H"
```

- **Windows PowerShell (silent Startup VBS, stops prior instance before upgrading, leaves no env var behind):**

```powershell
$h=(Get-ChildItem "$env:USERPROFILE\.mirasim\plugins\cache" -Recurse -Filter install.mjs -ErrorAction SilentlyContinue | Where-Object { $_.FullName -like '*poteto-advisor*\helper\install.mjs' } | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; if ($h) { try { $env:ELECTRON_RUN_AS_NODE='1'; & "$env:LOCALAPPDATA\Programs\Mira\Mira.exe" $h | Out-Host } finally { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue } }
```

- **Linux Terminal (systemd user service or XDG Autostart):**

```sh
H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1)
[ -n "$H" ] && if command -v node >/dev/null; then node "$H"; else ELECTRON_RUN_AS_NODE=1 mira "$H"; fi
```

  The script checks the runtime for Node 22+ and WebSocket support. For a custom Mira binary or AppImage, use `ELECTRON_RUN_AS_NODE=1 POTETO_ADVISOR_MIRA_BIN="$MIRA_BIN" "$MIRA_BIN" "$H"`, where `MIRA_BIN` is the executable path. Linux uses a systemd user service when available and XDG Autostart on other desktop sessions. Data and logs go to `~/.local/share/poteto-advisor` (or `$XDG_DATA_HOME/poteto-advisor`). Open Mira and check `helper.log` for `已连上 Mira` and `服务的插件`. Launch errors go to `startup.log`. To inspect the systemd service, run `systemctl --user status pro.poteto-advisor.helper.service`.

- **Uninstall login auto-start (keeps config and strategies):** append `--uninstall` after the installer path in the command for your OS.

**Option C: Installed from source:**

```sh
# macOS / Windows / Linux install or upgrade with login auto-start
npm run helper:install

# Uninstall login item & stop helper (keeps data and strategies)
npm run helper:uninstall

# Foreground run for debugging
npm run helper

# Temporarily stop / restart LaunchAgent (macOS)
launchctl bootout gui/$(id -u)/pro.poteto-advisor.helper
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/pro.poteto-advisor.helper.plist

# Follow helper logs
# macOS:
tail -f ~/Library/Application\ Support/poteto-advisor/helper.log
# Windows PowerShell:
Get-Content "$env:APPDATA\poteto-advisor\helper.log" -Wait
# Linux:
tail -f "${XDG_DATA_HOME:-$HOME/.local/share}/poteto-advisor/helper.log"
```

### 3. Optional configuration (`config.json` and environment variables)

Create `<dataDir>/config.json` without editing plugin source code (macOS: `~/Library/Application Support/poteto-advisor/config.json`; Windows: `%APPDATA%\poteto-advisor\config.json`; Linux: `~/.local/share/poteto-advisor/config.json`):

```json
{
  "strategyDir": "~/my-advisor-strategies",
  "preferredStrategyOrder": ["土豆姐（默认）", "MyCustomStrategy"],
  "extraAuditPaths": ["~/rules/team-guide.md"],
  "protectedFiles": ["~/rules/non-negotiables.md"],
  "projectRulePacksDir": "~/rules/project-packs"
}
```

Equivalent environment variables (override or merge with `config.json`):

- `POTETO_ADVISOR_DATA`: overrides helper data, config, and log directory.
- `POTETO_ADVISOR_STRATEGY_DIR`: overrides the `.md` strategy directory (default `~/.mirasim/poteto-advisor/strategies`).
- `POTETO_ADVISOR_EXTRA_AUDIT_PATHS`: comma- or path-delimiter-separated extra read-only rule files or folders.
- `POTETO_ADVISOR_PROTECTED_FILES`: comma- or path-delimiter-separated rule files permanently protected from `建议删`.
- `POTETO_ADVISOR_PROJECT_RULE_PACKS_DIR`: optional directory holding per-project rule subfolders.
- `MIRASIM_HOME`: overrides the default `~/.mirasim` directory.

## FAQ & Troubleshooting

1. **Why does the header say "基础模式" (Basic) or "未连接" (Offline) right after installing from the market?**
   That is expected. Mira runs plugins in a sandbox and never auto-starts local background processes. Open Poteto Advisor beside any Work Session to use Basic mode immediately, or install the optional local helper once to unlock live composer sync and Bot/group chat support.
2. **Do Windows users need to install Node.js separately? Will a black CMD window pop up?**
   No. The PowerShell one-liner reuses `%LOCALAPPDATA%\Programs\Mira\Mira.exe` directly and creates a UTF-16LE BOM Startup script (`poteto-advisor-helper.vbs`, safe for non-ASCII usernames) that launches silently in the background with no console window.
3. **What should I do when the panel shows an outdated helper version banner after upgrading the plugin?**
   Click **复制升级命令** (Copy upgrade command) and paste it into Terminal (macOS) or PowerShell (Windows), or ask an agent in Mira to upgrade the Poteto Advisor helper. Upgrading verifies and stops the previous helper process before starting the new one.
4. **Why did replace/append refuse to write and copy to the clipboard instead?**
   As a mis-paste safeguard, the helper refuses to guess whenever you switched rooms, multiple split-pane composers are ambiguous, or a thread reply panel is open in the same chat. Switch back or close the thread panel to write directly, or paste the copied text manually.
5. **How do I add custom prompting strategies?**
   Open the strategy dropdown under **下次使用** and click **打开策略目录**. Drop or edit any `.md` file inside; changes apply automatically on the next click with no restart.
6. **Does it work on Mira Web or mobile?**
   On a phone-sized touchscreen, open the panel where Mira Web exposes the session plugin page. Tap **?** for the bottom guide drawer. A phone surface sharing plugin storage with the online host can switch conversations, strategies, models, quotas and thinking effort, and run independent analysis or review rule trimming suggestions. The context drawer supports recent N, all (up to the latest 50), individual messages, and draft only. Exact selection requires an updated host helper. When the host goes offline, the panel uses the current Work Session with copy or native fill where available.

## Verification and Project Layout

Run structural checks and isolated unit tests (works in any clean environment):

```sh
# macOS / Linux
npm run check
HOME=$(mktemp -d) XDG_DATA_HOME= POTETO_ADVISOR_DATA= npm test

# Windows PowerShell
npm run check
$tmp = Join-Path $env:TEMP ("poteto-test-" + [guid]::NewGuid().ToString("N")); New-Item -ItemType Directory -Force -Path "$tmp\AppData\Roaming", "$tmp\AppData\Local" | Out-Null; $old = @{ U = $env:USERPROFILE; A = $env:APPDATA; L = $env:LOCALAPPDATA; P = $env:POTETO_ADVISOR_DATA }; try { $env:POTETO_ADVISOR_DATA = $null; $env:USERPROFILE = $tmp; $env:APPDATA = "$tmp\AppData\Roaming"; $env:LOCALAPPDATA = "$tmp\AppData\Local"; node test/unit.test.mjs } finally { $env:USERPROFILE = $old.U; $env:APPDATA = $old.A; $env:LOCALAPPDATA = $old.L; $env:POTETO_ADVISOR_DATA = $old.P }
```

Repository structure:

- `plugin.json`: Mira Agent Plugins 1.0 manifest (`extensions["pro.mira"]`, bilingual descriptions, five captioned bilingual images, including the 16:9 cover, session-scoped right-rail app with 3 native prompts and `report_result` tool).
- `pro.mira/ui/`: Right-rail panel (`panel.html`, `panel.js`, `panel.css`, standalone `mascot.png`) and `pro.mira/assets/` (icon and five marketplace images, including the 16:9 cover).
- `pro.mira/functions.js`: Sandboxed plugin functions (`reportResult`, `pull`, `put`, `sync`, `take`).
- `skills/poteto-advisor/SKILL.md`: Bundled cross-platform (macOS / Windows / Linux) usage guide and local helper installation skill.
- `src/prompts.mjs`: Shared prompt kernel, built-in fallback strategy, and deterministic safety guards.
- `strategies/`: Bundled universal `.md` seed strategy templates (`土豆姐（默认）.md`, `简洁工程风.md`).
- `helper/`: Local helper daemon with single-instance PID management (`advisor-helper.mjs`), user config resolver (`config.mjs`), Mira WS bridge (`host.mjs`), live context reader (`context-reader.mjs`), guarded composer bridge (`composer.mjs`), dynamic audit collector (`audit-context.mjs`), strategy hot-loader (`strategy-loader.mjs`), WS model runner (`model-runner.mjs`), and macOS/Windows/Linux login installer (`install.mjs`).
- `scripts/` and `test/`: Verification gate (`scripts/check.mjs`), manifest generator (`scripts/sync-manifest.mjs`), and isolated unit test suite (`test/unit.test.mjs`).

## License and Attribution

This project is licensed under the MIT License. See [LICENSE](./LICENSE) for the full text.

Portions of the prompting methodology and Chinese adaptations (`/reframe`, `/sharpen`, `/in-your-own-words`, and the inverse-pyramid rule-cleanup workflow) are derived from `pstack` (`github.com/cursor/plugins/pstack`), preserving the original **Lauren Tan (poteto) 2026 MIT License** notice.
