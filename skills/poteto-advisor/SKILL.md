---
name: poteto-advisor
description: Use when the user asks about Poteto Advisor (土豆参谋) on Mira's right rail — how to use it, installing or upgrading its optional local helper on macOS, Windows, or Linux (e.g. 「帮我装土豆参谋本机助手」 / "install the Poteto Advisor helper"), customizing .md strategies, or troubleshooting helper connection.
---

# 土豆参谋 (Poteto Advisor)

A Mira right-rail prompt advisor and draft editor (`rick-hlp.poteto-advisor@mira`). Every write action only fills the Mira composer and never sends automatically.

## How to use it

1. Open **土豆参谋** (`Poteto Advisor`) from Mira's right rail (**应用 › 插件页面**; pin it to the right rail via `…`).
2. Hover the top-bar **`?` icon** or the **title/mascot** anytime to view the compact 3-step guide card (click `?` to pin it open; press `Esc` to close). On a phone touchscreen, tap `?` for a bottom drawer and tap outside or use its close button.
3. Three core actions:
   - **我现在该问什么** (Stuck diagnosis): identifies the blocker from recent context, explains 2–4 key domain terms in plain words, and proposes 1–2 direct follow-up questions.
   - **帮我改这句话** (Draft polish): rewrites a rough draft while keeping user intent, shows before/after comparison, and supports one-click replace + conflict-safe undo.
   - **规则瘦身建议** (Rule trimming suggestions): reads active workspace, Bot, or global `~/.mirasim` rule files strictly read-only and offers optional suggestions in four categories. An empty result is normal. Whether rules are broken, over their limit, or stale is decided by the separate Rules Checkup plugin (规矩体检).

Two modes:
- **Basic mode (zero setup, Desktop, Web & phone-sized touch panels):** works immediately beside any Work Session using Mira's native session channel and one-click copy or native fill where available. Touch and hold to select text if clipboard access is blocked.
- **Enhanced mode (optional local helper, macOS, Windows & Linux):** unlocks live composer mirroring, one-click replace and undo, Bot DMs and group chats, model/quota routing, hot-reloaded `.md` strategies, and dynamic rule discovery.

## Installing or upgrading the local helper

Why the helper exists: Mira plugin pages run inside a sandbox and cannot read or write the host composer or local `.md` strategy files directly. The helper is a small local process that connects only to Mira's local loopback WebSocket (`127.0.0.1`) using `~/.mirasim/run/local-<port>.token`, and its full source lives inside the plugin's `helper/` directory.

When the user asks to install or upgrade the local helper (for example 「帮我装土豆参谋本机助手」):

1. Briefly explain in one sentence what the helper does and that it sets up login auto-start (macOS LaunchAgent / Windows Startup script / Linux systemd user service or XDG Autostart), then proceed unless the user objects.
2. Locate the newest installed plugin copy under `~/.mirasim/plugins/cache/` and run `helper/install.mjs` with Mira's bundled Node runtime or Node.js 22+:
   - **macOS (Terminal):**
     ```sh
     H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1) && [ -n "$H" ] && ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$H"
     ```
   - **Windows (PowerShell):**
     ```powershell
     $h=(Get-ChildItem "$env:USERPROFILE\.mirasim\plugins\cache" -Recurse -Filter install.mjs -ErrorAction SilentlyContinue | Where-Object { $_.FullName -like '*poteto-advisor*\helper\install.mjs' } | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; if ($h) { try { $env:ELECTRON_RUN_AS_NODE='1'; & "$env:LOCALAPPDATA\Programs\Mira\Mira.exe" $h | Out-Host } finally { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue } }
     ```
   - **Linux (Terminal):**
     ```sh
     H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1)
     [ -n "$H" ] && if command -v node >/dev/null; then node "$H"; else ELECTRON_RUN_AS_NODE=1 mira "$H"; fi
     ```
     For a custom Mira binary or AppImage, set `MIRA_BIN` to its path. Run `ELECTRON_RUN_AS_NODE=1 POTETO_ADVISOR_MIRA_BIN="$MIRA_BIN" "$MIRA_BIN" "$H"`. The installer checks Node 22+ and WebSocket support.
   - If Mira is installed at a custom location, any Node 22+ runtime also works: `node <plugin-copy>/helper/install.mjs`.
3. Verify the helper is running: check the tail of `helper.log` in the data directory for `已连上 Mira` and `服务的插件：` (macOS: `~/Library/Application Support/poteto-advisor/helper.log`; Windows: `%APPDATA%\poteto-advisor\helper.log`; Linux: `${XDG_DATA_HOME:-$HOME/.local/share}/poteto-advisor/helper.log`), then tell the user to click **重新连接** in the Poteto Advisor panel if it has not turned green yet.
   On Linux, use `systemctl --user status pro.poteto-advisor.helper.service` for the systemd backend, and check `startup.log` beside `helper.log` for launch errors.
4. To uninstall login auto-start (keeps user config and strategies): run the same command with `--uninstall` appended after `install.mjs`.

## Configuration and strategies

- Data & log directory:
  - macOS: `~/Library/Application Support/poteto-advisor`
  - Windows: `%APPDATA%\poteto-advisor`
  - Linux: `~/.local/share/poteto-advisor`
- Optional user config: `<dataDir>/config.json` (`strategyDir`, `preferredStrategyOrder`, `extraAuditPaths`, `protectedFiles`, `projectRulePacksDir`).
- External `.md` strategy directory (hot-reloaded on every run, no restart needed): default `~/.mirasim/poteto-advisor/strategies`.
- Never edit or delete the user's rule files during a rule audit; audits are strictly read-only.
