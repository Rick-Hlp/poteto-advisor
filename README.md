# Mira 右栏「土豆参谋 🥔」插件 (`poteto-advisor`)

项目代号：`POTETO-ADVISOR` · 中档一期 MVP（含选模型与额度来源 + 土豆姐卡通交互 UI）

## 功能概览

- **土豆姐卡通交互 UI**：常规模式（铅笔清单土豆姐）与投资风控模式（放大镜盾牌土豆姐）一键切换，大白话实时气泡提示。
- **选模型与额度来源**：
  - 默认「跟随当前会话」（走 Mira 官方 `space.session.send()`，自带当前会话上下文，助手离线也可用）；
  - 本机助手在线时，真实读取本机 Mira 可用智能体与模型（Antigravity / Codex / Claude / Grok 及可用 BYOK）以及真实额度来源（本机自有账号 `local`、Mira 平台个人额度 `cloud · personal`、空间共享额度检测 `cloud · space`、Mira 全局默认），切换后按所选模型与额度真实直跑并附回执。
- **三大核心能力**：
  1. **我现在该问什么（卡壳诊断）**：大白话点出缺口 + 内行词 + 1~2 句直接可发问话，一键「放进输入框（不发送）」。
  2. **帮我改这句话（草稿优化）**：自动读取输入框草稿，改前/改后对比展示，点击「回填替换」以 ⌘A+粘贴整段替换（不发送），原稿自动备份支持「一键撤销」。
  3. **体检规则（只读建议）**：按倒信任金字塔只读产出对比表，绝不改动任何规则文件，`/Users/rick/个人沉淀/库/规则/全局底线.md` 永久受保护不得列入建议删除。
- **离线优雅兜底**：本机助手停止后，所有按钮照常可用，回填按钮自动退化为「一键复制」并明确提示，绝不白板报错；助手恢复后自动切回在线回填模式。

## 本机安装与启停说明

### 1. 检查并打包安装插件到 Mira

```sh
cd /Users/rick/projects/space-apps/mira-poteto-advisor
npm run check
~/.mirasim/bin/mirasim-publish plugin pack . dist-plugin
~/.mirasim/bin/mirasim ui-cli --port 4970 call installPlugin --args '{"source":"/Users/rick/projects/space-apps/mira-poteto-advisor/dist-plugin"}'
```

### 2. 安装并启动本机助手（开机自启）

```sh
node /Users/rick/projects/space-apps/mira-poteto-advisor/helper/install.mjs
```

### 3. 启停与查看日志

- 临时停止助手：`launchctl bootout gui/$(id -u)/pro.poteto-advisor.helper`
- 重新启动助手：`launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/pro.poteto-advisor.helper.plist`
- 彻底卸载自启：`node /Users/rick/projects/space-apps/mira-poteto-advisor/helper/install.mjs --uninstall`
- 查看运行日志：`tail -f ~/Library/Application\ Support/poteto-advisor/helper.log`

## 许可声明

本项目采用 MIT 许可；其中 `/reframe`、`/sharpen`、`/in-your-own-words` 与倒信任金字塔规则体检方法论衍生自开源项目 `pstack`（`github.com/cursor/plugins/pstack`），保留原作者 **Lauren Tan (poteto) 2026 MIT License** 许可声明（见 [LICENSE](./LICENSE)）。
