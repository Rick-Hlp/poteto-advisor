# 土豆参谋 (Poteto Advisor)

![土豆参谋 / Poteto Advisor](pro.mira/assets/cover.png)

[English](./README.md) | **简体中文**

挂在 Mira 右侧栏的提问参谋与提示词编辑器。它帮你诊断对话卡在哪、把粗糙草稿改写成结构扎实的提问，并对生效中的规则给出只读的瘦身建议。所有回填操作都只把文字放进输入框，**绝不自动发送**，最后按回车发出去的一定是你自己。

## 功能预览

在 Mira 右栏打开「应用 › 插件页面 › 土豆参谋」。在工作会话旁即可使用基础模式。需要同步桌面草稿或在网页、手机上使用增强功能时，可在 macOS、Windows 或 Linux 主机上安装可选的本机助手，并设为登录自启。

- [上手与三平台安装](pro.mira/assets/shot-1-guide.png) · 点顶栏「?」看使用说明，在「安装引导」中按系统选命令。
- [桌面、网页与手机](pro.mira/assets/shot-2-relay.png) · 主机在线时，网页与手机可通过主机中继使用增强功能。手机竖屏采用触控底部抽屉。主机离线时，手机自动退回当前工作会话，支持复制和客户端可用时的原生回填。
- [按分类选对话与上下文](pro.mira/assets/shot-3-context.png) · 在网页或手机按 Bot 私聊、群聊、工作会话或大厅切换目标，上文可选最近 N 条、全部、逐条勾选或仅草稿。
- [策略、模型与规则瘦身建议](pro.mira/assets/shot-4-tuning.png) · 热切换外置策略，选择模型、额度和思考深度。按当前对话查看项目、Bot 或公共规则，给出可选的瘦身建议。

截图使用当前面板与虚构演示数据。

## 完整使用教程（文字版）

无需看图，照下面四步即可上手（支持 macOS、Windows、Linux 与 Mira Web）。

### 第 1 步：安装、打开与固定到右侧栏

1. **安装插件**：在 Mira 内打开「设置 › 插件 › Mira 插件」，搜索 **土豆参谋**（`Poteto Advisor`）或通过 ID `rick-hlp.poteto-advisor@mira` 安装（也可从本地打包目录 `dist-plugin` 或 Git 仓库添加）。
2. **打开面板**：在 Mira 右侧栏点「应用 › 插件页面」，找到 **土豆参谋** 点击打开；若要常驻右栏，点击其旁边的 `…` 菜单选择「固定到右边栏」。
3. **随时查看内置说明**：
   - 鼠标滑到右栏固定的「土豆参谋」图标上，会显示一句话悬停简介与在线状态；
   - 打开面板后，鼠标滑入顶栏右上角 **`?` 图标** 或 **头像 /「土豆参谋」标题** 即可弹出三步说明卡（支持 `中文 / EN` 切换；点击 `?` 可固定展开，按 `Esc` 或点击卡片外收起）。

### 第 2 步：选择使用模式（零配置基础模式 vs 本机助手增强）

- **基础模式（装完直接用，macOS / Windows / Linux / Mira Web 通用）**：
  1. 先打开任意一个 **工作会话**，再在右侧打开土豆参谋（状态灯显示「基础模式」）。
  2. 把想改的草稿粘贴或打进面板的「输入框草稿」框中（卡壳诊断可直接结合当前工作会话，不必先写草稿）。
  3. 点击操作按钮后由当前工作会话执行，结果回到右侧面板卡片。Mira 0.0.941 起可点 **追加到草稿 / 回填到当前会话（不发送）** 直接放进输入框；更早的版本点 **一键复制** 粘回主输入框。最后都由你自己按回车发送。
- **增强模式（装可选本机助手，macOS / Windows / Linux 桌面端登录自启）**：
  1. 装好本机助手后（详见下方 [安装本机助手](#2-可选安装或升级本机助手解锁桌面增强能力)），状态灯变绿显示「在线」。
  2. 自动绑定当前活跃的 **工作会话、Bot 私聊、群聊、大厅频道与独立频道窗口**；你在主输入框打字会自动同步到右栏草稿框。
  3. 诊断结果可点 **追加到草稿（不发送）**，改写结果可点 **回填到当前会话（不发送）** 直接替换主输入框，并支持 **撤销回原稿**。

### 第 3 步：四个日常场景怎么用

1. **场景 A · 卡壳了不知道下一句怎么问（点「我现在该问什么」）**
   - 按需要选择带入的上文。助手在线时，可用最近 N 条（默认 10，支持 1～50）、全部、逐条勾选或仅草稿。
   - 点击 **我现在该问什么**。面板会给出一句话卡点判断、最缺对齐的 1～2 个点、关键内行词人话解释，以及可直接发出去的备选问法（多条时标为「方案 A / 方案 B」，任选一条点进草稿即可，不用全发）。
   - 点 **追加到草稿（不发送）** 接在主输入框末尾（本机助手在线，或 Mira 0.0.941 起的基础模式）；更早的版本在基础模式下点 **一键复制** 手动粘贴。
2. **场景 B · 写了粗糙草稿想改扎实（点「帮我改这句话」）**
   - 在主输入框或面板草稿框写下你的想法（如「刚才那个继续修，把报错解决」）。需要只清面板框不动主框时点 **清空此处**；想主动同步主框点 **从主框读取**。
   - 点击 **帮我改这句话**。默认整宽单列上方先看「改后」纯文本（无裸 Markdown 符号），下方折叠展示「改前（原草稿）」；右栏宽 `≥ 520 px` 且长度比 `≤ 2.5` 倍时自动出现 **左右对比 / 单列阅读** 切换；改动理由收在 **查看改动理由** 内。
   - 满意后点底部吸底栏 **回填到当前会话（不发送）** 替换主输入框，核对后自己按回车发送；后悔了点 **撤销回原稿**（若回填后你又改过输入框，系统会自动拦截并弹出冲突对比卡，绝不盲盖）。
3. **场景 C · 规则文件越写越胖想瘦身（点底部「规则瘦身建议 · 只读」）**
   - 按钮标题与扫描范围会自动跟随当前窗口切换：工作会话显示 `本项目规则瘦身建议`，非 Mira Bot 私聊显示 `该 Bot 规则瘦身建议`，Mira Bot 私聊 / 群聊 / 大厅显示 `公共规则瘦身建议`。
   - 点击按钮后严格只读扫描生效中的活规则与活记忆（自动跳过 `.bak*` 备份、归档与一次性核对单），给出 0～6 条可选建议，按四类呈现（`建议删`、`改自动检查`、`压成一句话`、`保留`）及可展开的 **已检查文件清单**。
   - 点 **复制完整对比表 (Markdown)** 留档或发给协作人。全程零文件修改，且受保护规则文件在代码层永不被归入「建议删」。
4. **场景 D · 切换外置 `.md` 策略与参谋模型（本机助手模式）**
   - 在「下次使用」卡片点击 **策略：土豆姐（默认）** 下拉切换 `.md` 策略；点 **打开策略目录** 增改 `.md` 文件后无需重启，下次点击操作按钮即热生效。
   - 点击模型汇总行右侧 **切换** 展开抽屉，可在 **固定模型**（跨会话保存）、**跟随当前**（自动继承当前窗口模型并将极深推理收敛至标准档提速）和 **临时选择**（支持跨全目录全局搜索、额度来源与思考深度切换，可一键「设为固定模型」）之间切换。

### 第 4 步：两档模式能力对照

| 能力 | 基础模式（零配置 · 桌面端 / Web 端） | 增强模式（可选本机助手 · 桌面端） |
|---|---|---|
| 商店安装后立即可用 | 是（在任意工作会话旁打开即用） | 是（对智能体说「帮我装土豆参谋本机助手」或运行一行命令） |
| 卡壳诊断 / 草稿改写 / 规则瘦身建议 | 是（走 Mira 原生当前会话通道） | 是（独立后台直跑，不打断当前会话） |
| 手动贴草稿与一键复制（含手动复制兜底） | 是 | 是 |
| 实时抓主输入框 | 否，草稿需手动贴进面板 | 是 |
| 一键回填与防覆盖撤销 | Mira 0.0.941 起支持（Mira 原生回填，不读取输入框内容）；更早的版本需手动复制粘贴 | 是（React 同步 `setValue` + 写后回读校验） |
| Bot 私聊、群聊、大厅与独立频道窗口 | 仅支持工作会话 | 是（自动识别切换 + 跨会话防错写） |
| 上下文条数按会话定制（1～50 条） | 跟随当前工作会话 | 是（最近 `1/2/5/10/20/50` 或手输 `1～50`、全部、自选、仅草稿） |
| 抽屉切模型（固定/跟随/临时）、额度与思考深度 | 跟随当前工作会话模型 | 是（全目录全局搜索 + 额度来源切换） |
| 外置 `.md` 策略热切换 | 使用内置默认策略 | 是（默认 `~/.mirasim/poteto-advisor/strategies`） |
| 规则瘦身建议与自定义受保护规则 | 由当前会话只读检查 | 是（自动扫描工作区 / Bot / `~/.mirasim` 规则） |
| 平台支持 | Mira Desktop（macOS / Windows / Linux）、Mira Web（含手机竖屏触屏） | macOS LaunchAgent、Windows 启动目录 VBS、Linux systemd 用户服务或 XDG Autostart |

### 网页端与手机端使用说明

- **默认隔离桌面焦点与草稿**：受浏览器沙盒限制，Mira Web 端不会自动跟随桌面端当前窗口或同步桌面端草稿，状态灯显示「网页在线」（本机助手已连）或「网页基础」（无助手、工作会话零配置即用）。
- **按分类选对话**：在「选对话」里切换 Bot 私聊、群聊、工作会话或大厅，并搜索当前分类。手机把快捷项收在「最近」里，宽屏网页仍可从顶栏快捷胶囊切换。点 `☆` 可在「最近」置顶。
- **只改草稿可不选房间**：不需要带入历史上下文时，直接把草稿贴进「输入框草稿」点「帮我改这句话」即可，后端严格不回退读取桌面端房间。
- **原生网页回填不自动发送**：在 Mira Web 端点击回填 / 追加会调用网页原生 `fillComposer` 写入当前浏览器输入框，全程绝不触碰桌面端输入框、绝不自动发送。

| 项目 | 说明 |
|---|---|
| Mira 插件 ID | `rick-hlp.poteto-advisor@mira` |
| 版本 | `0.7.7` |
| GitHub 仓库 | `Rick-Hlp/poteto-advisor` |
| 入口位置 | Mira 右侧栏（`土豆参谋` / `Poteto Advisor`） |
| 支持端 | Desktop（macOS / Windows / Linux：基础模式 + 本机助手自启）与 Web（网页在线复用本机助手 + 工作会话零配置基础模式） |
| 声明权限 | `session:read`、`session:prompt`（用于零配置基础模式） |
| 开源协议 | MIT（方法论衍生自 `pstack`，Lauren Tan 2026） |

## 核心功能与安全护栏详解

### 1. 实时窗口绑定、草稿冲突保护与上下文条数控制

- **跨会话隔离与手改草稿保护。** 每次请求锁定发起时的窗口快照，等待期间切到其他会话不会串台，完成后在顶部弹提醒条切回查看；在面板手改过的草稿标为 **已手改** 并持久保存，即使主框同时变化也先弹冲突条由你三选一（保留手改稿 / 查看主框内容 / 采用主框内容），绝不静默覆盖。
- **按会话独立记忆的上下文条数。** 顶栏默认「最近 10 条」（单条截断 420 字），可按当前会话独立设为 `1～50` 条（超出 20 条会提示耗时与额度上升）；也可选「全部」（最多最近 50 条）、「逐条勾选」或「仅草稿」。消息列表仅在打开逐条勾选时读取，支持全选、清空和快选最近 5 条。已勾选的消息若被撤回或移出最近 50 条，需重新确认后运行。
- **停止等待即真中止。** 本机助手直跑经 Mira WebSocket 协议下发与跟踪，点击「停止等待」会直接向宿主发送 `stop` 帧中止后台生成，并按 `clientReqId` 忽略迟到结果。

### 2. 精确落点写入与防错贴护栏

- **绝不盲写首个输入框。** 每次写入主输入框均校验当前活跃窗口与目标会话/房间一致（`target_mismatch`），工作会话按分屏 `mountKey` / 可见回合证据链定位，聊天室精确匹配主楼并拒绝在打开话题回复面板时盲猜（`thread_ambiguous`）。无法证明唯一落点时自动拒绝写入并退回剪贴板复制。
- **纯文本排版清洗。** 改写正文与建议问话在提示词层和输出层双重去除 `###`、`**`、`- [ ]` 等裸 Markdown 标记，转换为干净纯文本（保留真实命令、路径与代码块），直接发到聊天或会话框不乱码。
- **真实复制兜底。** 自动复制失败时自动弹出已全选的只读手动复制框（macOS 提示 `Cmd+C`，Windows 和 Linux 提示 `Ctrl+C`）。触屏上可长按只读文字手动选取和复制。

### 3. 规则瘦身建议

- **和「规矩体检」的分工。** 规矩体检按固定规则判定有没有问题（超长、失效助手、过期、断链）；这里只给可选的瘦身建议，不判超长、不排体积，没有值得改的就返回 0 条。

- **工作会话（`本项目规则瘦身建议`）。** 扫描当前工作区 `AGENTS.md`、`CLAUDE.md`、`GEMINI.md`、`.cursorrules`、`.windsurfrules`、`.github/copilot-instructions.md`、`.gemini/AGENTS.md`、`.gemini/rules/*.md`、`.cursor/rules/*.md|*.mdc`、可选项目规则包、用户全局规则及自定义/受保护规则文件。
- **非 Mira Bot 私聊（`该 Bot 规则瘦身建议`）。** 扫描 `~/.mirasim/chat/assistants.json` 中该 Bot 的 `job` 与 `rules` 常驻设定、该 Bot 活记忆（`~/.mirasim/chat/assistant-memory/<botId>.md`）、用户全局规则及受保护文件。
- **Mira Bot 私聊、群聊、大厅或未绑定（`公共规则瘦身建议`）。** 扫描 `~/.mirasim` 公共规则、`matrix.md` 活记忆、用户全局 AI 规则与自定义规则。
- **噪音过滤与代码级受保护护栏。** 自动跳过 `.bak*`、`.archive.md`、`_archive*` 和日期核对单；`protectedFiles` 在 `src/prompts.mjs` 与 `pro.mira/functions.js` 双重代码层拦截，绝不归入「建议删」。

## 安装与本机助手启停

### 1. 在 Mira 中安装插件

- **通过 Mira 插件商店安装。** 在商店搜索 **土豆参谋**（`Poteto Advisor`），或通过插件 ID `rick-hlp.poteto-advisor@mira` 安装。装好后在工作会话旁打开即可零配置使用基础模式（桌面端与 Web 端均可用）。
- **从源码本地校验并打包安装。**

```sh
git clone https://github.com/Rick-Hlp/poteto-advisor.git
cd poteto-advisor
npm run check
npm test
~/.mirasim/bin/mirasim-publish plugin pack . dist-plugin
~/.mirasim/bin/mirasim ui-cli call installPlugin --args "{\"source\":\"$PWD/dist-plugin\"}"
```

### 2. 可选：安装或升级本机助手（解锁桌面增强能力）

本机助手是仅连接本机 `127.0.0.1` Mira WebSocket 的轻量后台进程，全部源码位于插件 `helper/` 目录。安装脚本可以复用 Mira 内置 Node，Linux 也可使用 Node.js 22+。

**方式 A · 让 Mira 智能体代装（推荐，macOS / Windows / Linux 通用）：**

直接对 Mira 里的智能体说「**帮我装土豆参谋本机助手**」，插件自带技能 `skills/poteto-advisor/SKILL.md` 会按你的系统自动安装、启动并检查日志。

**方式 B · 商店用户手动一行安装 / 升级（自动开机自启）：**

- **macOS 终端（LaunchAgent 开机自启）：**

```sh
H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1) && [ -n "$H" ] && ELECTRON_RUN_AS_NODE=1 /Applications/Mira.app/Contents/MacOS/Mira "$H"
```

- **Windows PowerShell（写入「启动」目录无黑窗 VBS 自启，自动停旧进程防双实例，不残留环境变量）：**

```powershell
$h=(Get-ChildItem "$env:USERPROFILE\.mirasim\plugins\cache" -Recurse -Filter install.mjs -ErrorAction SilentlyContinue | Where-Object { $_.FullName -like '*poteto-advisor*\helper\install.mjs' } | Sort-Object LastWriteTime | Select-Object -Last 1).FullName; if ($h) { try { $env:ELECTRON_RUN_AS_NODE='1'; & "$env:LOCALAPPDATA\Programs\Mira\Mira.exe" $h | Out-Host } finally { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue } }
```

- **Linux 终端（systemd 用户服务或 XDG Autostart）：**

```sh
H=$(find ~/.mirasim/plugins/cache -path '*poteto-advisor*/helper/install.mjs' 2>/dev/null | sort -V | tail -n 1)
[ -n "$H" ] && if command -v node >/dev/null; then node "$H"; else ELECTRON_RUN_AS_NODE=1 mira "$H"; fi
```

  安装器会检查 Node 22+ 和 WebSocket 支持。使用自定义 Mira 可执行文件或 AppImage 时，把路径赋给 `MIRA_BIN`，运行 `ELECTRON_RUN_AS_NODE=1 POTETO_ADVISOR_MIRA_BIN="$MIRA_BIN" "$MIRA_BIN" "$H"`。有 systemd 用户管理器时启用用户服务，其余桌面会话使用 XDG 登录自启。数据目录默认为 `~/.local/share/poteto-advisor`，也可随 `XDG_DATA_HOME` 调整。打开 Mira 后检查 `helper.log` 是否出现「已连上 Mira」和「服务的插件」。启动错误写入 `startup.log`。可用 `systemctl --user status pro.poteto-advisor.helper.service` 查看 systemd 服务。

- **卸载登录自启（保留配置和策略）**：在对应系统的命令中，把 `--uninstall` 加在安装脚本路径后。

**方式 C · 源码用户安装与管理：**

```sh
# macOS / Windows / Linux 安装或升级并开启登录自启
npm run helper:install

# 卸载开机自启并停止后台助手（保留数据与策略目录）
npm run helper:uninstall

# 前台运行（本地调试）
npm run helper

# macOS 临时停止 / 重启 LaunchAgent
launchctl bootout gui/$(id -u)/pro.poteto-advisor.helper
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/pro.poteto-advisor.helper.plist

# 查看实时运行日志
# macOS:
tail -f ~/Library/Application\ Support/poteto-advisor/helper.log
# Windows PowerShell:
Get-Content "$env:APPDATA\poteto-advisor\helper.log" -Wait
# Linux:
tail -f "${XDG_DATA_HOME:-$HOME/.local/share}/poteto-advisor/helper.log"
```

### 3. 自定义配置（`config.json` 与环境变量）

无需修改仓库源码，即可在助手数据目录新建 `config.json`（macOS：`~/Library/Application Support/poteto-advisor/config.json`；Windows：`%APPDATA%\poteto-advisor\config.json`；Linux：`~/.local/share/poteto-advisor/config.json`）：

```json
{
  "strategyDir": "~/my-advisor-strategies",
  "preferredStrategyOrder": ["土豆姐（默认）", "自定义策略"],
  "extraAuditPaths": ["~/rules/team-guide.md"],
  "protectedFiles": ["~/rules/non-negotiables.md"],
  "projectRulePacksDir": "~/rules/project-packs"
}
```

也支持通过环境变量覆盖或叠加：

- `POTETO_ADVISOR_DATA`：覆盖本机助手数据、配置与日志目录。
- `POTETO_ADVISOR_STRATEGY_DIR`：覆盖外置 `.md` 策略目录（默认 `~/.mirasim/poteto-advisor/strategies`）。
- `POTETO_ADVISOR_EXTRA_AUDIT_PATHS`：额外纳入瘦身建议的规则文件或目录（多个路径可用逗号或系统路径分隔符分隔）。
- `POTETO_ADVISOR_PROTECTED_FILES`：永久受保护的规则文件列表，代码级护栏禁止将其归入「建议删」。
- `POTETO_ADVISOR_PROJECT_RULE_PACKS_DIR`：可选的按项目名匹配的规则子目录根路径。
- `MIRASIM_HOME`：覆盖默认的 `~/.mirasim` 目录。

## 常见问题（FAQ）

1. **装完商店插件后顶部显示「基础模式」或「未连接」，是安装失败了吗？**
   不是。Mira 插件默认运行在安全沙盒里，不会私自启动本机后台进程。在任意工作会话旁打开即可直接用基础模式（分析 + 一键复制）；需要自动抓框、一键回填或私聊/群聊支持时，再按需安装可选本机助手即可。
2. **Windows 上需要单独装 Node.js 吗？会有黑框闪出来吗？**
   不需要。商店一键 PowerShell 命令直接复用 `%LOCALAPPDATA%\Programs\Mira\Mira.exe` 内置 Node，并往 Windows 启动目录写入带 UTF-16LE BOM 的无窗口脚本 `poteto-advisor-helper.vbs`（支持中文用户名路径），开机静默常驻，不弹黑窗。
3. **升级插件后顶部提示「本机助手版本落后」怎么办？**
   直接点提示条里的 **复制升级命令**，粘到终端（macOS）或 PowerShell（Windows）回车即可，或对 Mira 智能体说「帮我升级土豆参谋本机助手」。升级会自动停掉旧版助手进程再启动新版，不留双实例。
4. **为什么点击回填时偶尔会被拦截并提示目标不一致或话题面板打开？**
   这是防错贴护栏：当检测到你切换了会话、有分屏同屏歧义或当前聊天打开了话题回复面板时，插件宁可拒绝写入并自动把新版复制到剪贴板，也绝不往错误输入框里乱贴。
5. **如何新增自己的提问风格策略？**
   点「下次使用」里的策略下拉 → **打开策略目录**，把任意 `.md` 策略文件放进去（或直接编辑已有模板），无需重启助手，下次点击按钮即刻生效。
6. **在桌面端之外，Mira Web 和手机端能用吗？**
   在手机浏览器里，从 Mira Web 已开放的工作会话插件入口打开面板。点「?」会打开底部说明抽屉。使用共享插件存储的手机入口可通过在线主机切换对话、策略、模型、额度及思考深度，并后台直跑或查看规则瘦身建议。逐条勾选在底部抽屉里。主机离线时自动回到当前工作会话，可复制或在支持时原生回填。上下文选择需要同版本主机助手。

## 本地验证与目录说明

在任意干净环境下运行结构门禁与隔离单元测试：

```sh
# macOS / Linux
npm run check
HOME=$(mktemp -d) XDG_DATA_HOME= POTETO_ADVISOR_DATA= npm test

# Windows PowerShell
npm run check
$tmp = Join-Path $env:TEMP ("poteto-test-" + [guid]::NewGuid().ToString("N")); New-Item -ItemType Directory -Force -Path "$tmp\AppData\Roaming", "$tmp\AppData\Local" | Out-Null; $old = @{ U = $env:USERPROFILE; A = $env:APPDATA; L = $env:LOCALAPPDATA; P = $env:POTETO_ADVISOR_DATA }; try { $env:POTETO_ADVISOR_DATA = $null; $env:USERPROFILE = $tmp; $env:APPDATA = "$tmp\AppData\Roaming"; $env:LOCALAPPDATA = "$tmp\AppData\Local"; node test/unit.test.mjs } finally { $env:USERPROFILE = $old.U; $env:APPDATA = $old.A; $env:LOCALAPPDATA = $old.L; $env:POTETO_ADVISOR_DATA = $old.P }
```

仓库目录结构：

- `plugin.json`：Mira Agent Plugins 1.0 插件清单（`extensions["pro.mira"]`、双语简介、16:9 封面与 3 张双语图注轮播截图、右侧栏应用与 `report_result` 工具定义）。
- `pro.mira/ui/`：右侧栏页面（`panel.html`、`panel.js`、`panel.css`、独立图片 `mascot.png`）与 `pro.mira/assets/`（图标、16:9 封面图与 3 张商店说明截图）。
- `pro.mira/functions.js`：沙盒插件函数（`reportResult`、`pull`、`put`、`sync`、`take`）。
- `skills/poteto-advisor/SKILL.md`：随包附带的跨平台（macOS / Windows / Linux）上手问答与本机助手代装技能。
- `src/prompts.mjs`：公共提示词内核、内置兜底策略与代码级安全护栏。
- `strategies/`：随包附带的通用 `.md` 种子策略模板（`土豆姐（默认）.md`、`简洁工程风.md`）。
- `helper/`：本机助手主循环与单实例 PID 管理（`advisor-helper.mjs`）、用户配置解析（`config.mjs`）、Mira WebSocket 通道（`host.mjs`）、活跃窗口与模型继承读取（`context-reader.mjs`）、受保护输入框桥接（`composer.mjs`）、规则采集（`audit-context.mjs`）、外置策略热加载（`strategy-loader.mjs`）、WS 模型直跑调度（`model-runner.mjs`）及 macOS/Windows/Linux 登录自启安装脚本（`install.mjs`）。
- `scripts/` 与 `test/`：结构与防泄露验证门禁（`scripts/check.mjs`）、清单同步脚本（`scripts/sync-manifest.mjs`）与隔离单元测试套件（`test/unit.test.mjs`）。

## 开源协议与署名

本项目采用 MIT 开源协议，完整条款见 [LICENSE](./LICENSE)。

其中 `/reframe`、`/sharpen`、`/in-your-own-words` 以及倒信任金字塔规则体检方法论衍生自开源项目 `pstack`（`github.com/cursor/plugins/pstack`），完整保留原作者 **Lauren Tan (poteto) 2026 MIT License** 许可声明。
