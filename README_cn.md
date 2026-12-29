<div align="center">
<a name="readme-top"></a>

# agentbuddy

**触达每个智能体的桌面工作台**

把任意 agenthub 服务端填进来：你能问的智能体、你跟进的会话、<br/>
以及等着你处理的任务，都在同一个原生窗口里。

[English](./README.md) · **简体中文** · [发布页][releases] · [Gitee 镜像][gitee] · [图示][diagrams] · [Issue][issues]

[![][badge-release]][releases] [![][badge-ci]][ci] [![][badge-license]][license]
<br/>
[![][badge-platform]][releases] [![][badge-tauri]][tauri] [![][badge-stars]][stars] [![][badge-forks]][forks]
</div>

<details>
<summary><kbd>Table of contents</kbd></summary>

#### TOC

**上手**

- [✨ 功能](#-功能)
- [📸 截图](#-截图)
- [🗺 图示](#-图示)

**构建与发布**

- [⌨️ 开发](#-开发)
- [🧪 测试](#-测试)
- [📦 发布](#-发布)
  - [✍️ 签名更新（一次性配置）](#-签名更新一次性配置)

**运行与托管**

- [🖥 执行环境](#-执行环境)
  - [🔌 作为执行节点（可选，默认关闭）](#-作为执行节点可选默认关闭)

**对比与治理**

- [⚖️ 对比](#-对比)
- [📝 许可证](#-许可证)
- [🤝 工程约定](#-工程约定)

</details>

面向 [agenthub](https://github.com/ariacompute/agenthub)（A2A 互连平台）的桌面客户端。

## ✨ 功能

- 按 URL 连接任意 agenthub 服务端。会话保存在 HttpOnly Cookie 中，由环回代理复用，
  工作台始终以同源方式通信。连接探测与回源转发都直连该地址，不继承宿主进程的
  `HTTP(S)_PROXY` 环境变量。
- Agent、会话线程（单选 / 多选删除并二次确认、每个会话详情页到列表的本地化返回链接、二次确认后
  清空全部消息并保留线程与任务，13 语全量文案）、
  任务追踪、审批（HITL 挂起/恢复，续答可携带文件附件——内联 base64（受 64 KiB 续答上限约束），
  或先上传到共享文件再按 URI 引用；每种拒绝都以当前语言提示，且不清空已输入的回答与附件）、
  通道（Slack / Teams / Telegram / SMS webhook）、
  连接器（按策略放行的动作）、能力下发（把 MCP 服务与 Skill 手册绑定到智能体，预览解析出的
  能力包并作为一条任务下发），以及语音（录音 → 转写 → 委派）。
- 「组织」页有「目录 / 拓扑」两个标签：目录保持服务端分页，**拓扑**把任务真正触达的资产画成图——
  2D 手写 SVG 与 3D three.js / WebGL（3D 按需分包），在此基础上还叠加任务流、agent 绑定、
  任务与其追踪每 5s 轮询、整份目录约每分钟刷新，以及任务事件实时推送。目录的注册卡片还可
  新建与编辑 `kind=model` 模型资源：模拟或 OpenAI 兼容模式、endpoint 与 model id，认证可选
  API 密钥环境变量名或只写不回的直填 API 密钥（编辑时密钥输入留空会保留已存密钥，也可显式
  清除或切到环境变量模式一并清除）。提交前校验必填项与服务端的描述符规则（已知
  `provider_mode`、http(s) `endpoint`（`openai_compatible` 模式必填）、合法环境变量名），
  切离 `openai_compatible` 时丢弃已输入的直填密钥；两个模型凭据错误码
  `credential_encryption_unavailable` / `model_provider_credential_unavailable`
  均有 13 语文案。
- 自动更新：并发探测 GitHub 与 Gitee，取可用且最快的一源，失败自动切到另一源；启动即查、
  此后每天一次，按本地操作系统与 CPU 架构匹配签名安装包，一键验签升级后重启。设置里可关闭
  自动检查，也可跳过某个版本。
- 侧边栏左下角显示桌面应用版本，并在所连 agenthub 经 `/healthz` 返回运行时缓存时，把智能体与
  DSH 运行时版本追加在同一行。标签与新鲜度标记（`stale` / `mixed`）跟随当前语言；缓存过期或
  各实例版本不一致会标出来，而不是当作一份新鲜答案。提示框给出这些版本的最近刷新时间，并按
  当前语言格式化。缺失的字段直接省略，不显示占位符。
- 通道写入只发送 agenthub 解码的字段（`kind`、`name`、`enabled`、`config`、`signingKeyEnv`、
  `threadId`）。新建通道默认启用。调度列表同时接受真服的裸数组与带包装的信封。

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 📸 截图

工作台首页 —— 你可达的每个智能体、它们正在做的事、以及等待你处理的事项：

![agentbuddy 工作台](screenshots/zh/02_工作台.png)

<details>
<summary><kbd>全部 16 个界面 · English / 简体中文</kbd></summary>

| # | 界面 | English | 简体中文 |
| --- | --- | --- | --- |
| 01 | 登录 | [PNG](screenshots/en/01_Login.png) | [PNG](screenshots/zh/01_登录.png) |
| 02 | 工作台 | [PNG](screenshots/en/02_Workbench.png) | [PNG](screenshots/zh/02_工作台.png) |
| 03 | 会话 | [PNG](screenshots/en/03_Threads.png) | [PNG](screenshots/zh/03_会话.png) |
| 04 | 会话详情 | [PNG](screenshots/en/04_Thread.png) | [PNG](screenshots/zh/04_会话详情.png) |
| 05 | 任务 | [PNG](screenshots/en/05_Tasks.png) | [PNG](screenshots/zh/05_任务.png) |
| 06 | 任务详情 | [PNG](screenshots/en/06_Task.png) | [PNG](screenshots/zh/06_任务详情.png) |
| 07 | 组织 | [PNG](screenshots/en/07_Organisation.png) | [PNG](screenshots/zh/07_组织.png) |
| 08 | 能力下发 | [PNG](screenshots/en/08_Abilities.png) | [PNG](screenshots/zh/08_能力下发.png) |
| 09 | 通道 | [PNG](screenshots/en/09_Channels.png) | [PNG](screenshots/zh/09_通道.png) |
| 10 | 连接器 | [PNG](screenshots/en/10_Connectors.png) | [PNG](screenshots/zh/10_连接器.png) |
| 11 | 计算机 | [PNG](screenshots/en/11_Computers.png) | [PNG](screenshots/zh/11_计算机.png) |
| 12 | 目标调度 | [PNG](screenshots/en/12_Schedules.png) | [PNG](screenshots/zh/12_目标调度.png) |
| 13 | 知识库 | [PNG](screenshots/en/13_Knowledge.png) | [PNG](screenshots/zh/13_知识库.png) |
| 14 | 文件 | [PNG](screenshots/en/14_Files.png) | [PNG](screenshots/zh/14_文件.png) |
| 15 | 人格 | [PNG](screenshots/en/15_Persona.png) | [PNG](screenshots/zh/15_人格.png) |
| 16 | 设置 | [PNG](screenshots/en/16_Settings.png) | [PNG](screenshots/zh/16_设置.png) |

</details>

截图由 `desktop/e2e/shoot.mjs` 生成。

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 🗺 图示

四张可交互图分别说明运行时架构、一次 A2A 委派、任务状态机与两端资源授权。
每张都是单文件 HTML，可在线打开；也可以 clone 仓库后直接打开 `docs/diagrams/` 里的文件，无需服务端。

| 图示 | 可交互 | 静态预览 |
| --- | --- | --- |
| 运行时架构 | [打开](https://ariacompute.github.io/agentbuddy/diagrams/agenthub-agentbuddy.architecture.html) | [PNG](diagrams/agenthub-agentbuddy.architecture.png) |
| 一次 A2A 委派（`message/send` → `tasks/resume`） | [打开](https://ariacompute.github.io/agentbuddy/diagrams/agenthub-agentbuddy.sequence.html) | [PNG](diagrams/agenthub-agentbuddy.sequence.png) |
| 任务状态机 | [打开](https://ariacompute.github.io/agentbuddy/diagrams/agenthub-agentbuddy.lifecycle.html) | [PNG](diagrams/agenthub-agentbuddy.lifecycle.png) |
| 资源授权 | [打开](https://ariacompute.github.io/agentbuddy/diagrams/agenthub-agentbuddy.grants.html) | [PNG](diagrams/agenthub-agentbuddy.grants.png) |

![中文版运行时架构图](diagrams/agenthub-agentbuddy.architecture.png)

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## ⌨️ 开发

前置依赖：[bun](https://bun.sh) 1.4+ 与 Rust 工具链（edition 2021）。

```bash
make web-dev      # vite 开发服务器（:5173），/api 代理到 localhost:3500
make desktop-dev  # 用刚构建好的控制台启动外壳
make build        # 控制台 + 当前平台的安装包
```

也可完全用 bun 逐步构建（不依赖 `make`）。Tauri 图标由
`desktop/assets/app-icon.png` 派生，位于 `desktop/src-tauri/icons/`
（该目录已被 git 忽略，属构建产物，见 `.gitignore`），因此需先运行
`bun run icons`，再执行 `tauri build` / `tauri dev`：

```bash
cd web && bun install && bun run build  # 构建 web/dist，编译期嵌入二进制
cd desktop && bun install
bun run icons                           # 从 assets/app-icon.png 派生 Tauri 图标
bun run build                           # 针对当前平台执行 tauri build
# bun run dev                           # 开发模式同样需先运行 bun run icons
```

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 🧪 测试

```bash
make test                            # 前端 Vitest + 发布脚本 Vitest + 桌面 cargo 测试，全程离线
cd web && bun run test               # Vitest：i18n 完整性、单色守卫、lib 单测
cd web && bun run test:coverage      # 同一批用例 + v8 覆盖率报告
cd desktop && bun run test           # 发布脚本：图标、版本戳、签名、latest.json
cd desktop && bun run test:coverage  # 同一批用例 + v8 覆盖率报告（scripts/）
cd desktop/src-tauri && cargo test   # proxy / config / i18n 单测
make desktop-coverage                # Rust 行覆盖率 ≥88%（无排除项）
make smoke                           # 两条跨进程冒烟（见下）
```

### UI 质量门禁（Impeccable）

```bash
make web-audit                              # 仅源码扫描（web/src + index.html），无需浏览器
make web-audit URL="http://localhost:5173"  # 追加工作台渲染扫描
bash scripts/impeccable.sh URL1 URL2        # 多页面渲染扫描（URL 以空格分隔）
```

[Impeccable](https://impeccable.style)（`impeccable@4.9.1`，精确锁定）检测 UI 反模式与
WCAG AA 对比度。**源码扫描**是静态的，**只跑正则规则**（写法类反模式）；对比度 / 字号 / 触控等元素规则需要解析页面，不在源码扫描里跑——源码 0 findings 是 undercount，不是合格证明，元素规则由渲染扫描与 `web/tests/style.spec.js` 的单元守卫负责；判定逻辑（`findings.length > 0` 即失败、Chromium 四级回退）抽在 `desktop/scripts/impeccable-gate.mjs`，由 `desktop/tests/impeccable-gate.spec.js` 覆盖。**渲染扫描**驱动 Chromium（从 Playwright 缓存自动发现，
或用 `IMPECCABLE_BROWSER` / `PUPPETEER_EXECUTABLE_PATH` 指定）扫运行中页面。工作台需要后端才能
越过登录页，因此提供一个 dev-only 夹具页 `/fixture.html`，用真实类名渲染设计系统表面（按钮、卡片、
消息、状态点、表单、表格），无需后端或登录即可确定性地测对比度 / 字号 / 触控目标；连同它的
`?theme=dark` 变体一起扫描。`web/DESIGN.md` 是设计契约——刻意单色选择记在那里与
`web/.impeccable/config.json` 的 `ignoreRules`，而非改色相。任一 finding（含 advisory）即让门禁失败；
CI 以 `AB_IMPECCABLE_STRICT=1` 运行，找不到浏览器不会静默跳过，并断言夹具不进 `dist/`。

`make smoke` 跑那两条真正走 socket 的用例，且只连 `127.0.0.1`，不出机器：

- `make web-smoke`——真 API 客户端 + Pinia store 对 `node:http` 桩：`refreshAll()` 打到每个端点、
  系统通知 POST 带本地化标题到达、401 记为 `authExpired`、连接被关闭记为 `offline`（绝不误判为会话过期）。
- `make desktop-smoke`——真上游 `TcpListener` + 真 `axum::serve` 代理 + 真 `reqwest` 客户端：
  无 token → 401，bootstrap nonce → Cookie，`/api` 转发且上游 `Set-Cookie` 被重写，
  `/__shell/notify` 回机器码，外来 `Origin` → 403。

### 桌面应用级端到端测试

`desktop/e2e` 用 `tauri-driver` + 平台 WebDriver 驱动**真实桌面客户端**，只通过
界面上的元素、点击、输入和可见结果来断言：首次连接页、登录、16 屏工作台、13 语 /
明暗 / RTL、通知与托盘角标、单实例唤回、更新检查，以及环回代理的准入与回源。
默认使用本地确定性 `node:http` 模拟服务端；设置 `E2E_BACKEND=live` 即让同一套用例
改打真实 agenthub：

```bash
make e2e-contract  # stub 契约 + 跨仓库契约，无需 Rust 工具链 / WebDriver
make e2e  # 构建 debug 桌面端 + 全量用户旅程（stub 模式）
E2E_SERVER_URL=http://127.0.0.1:3500 \
E2E_LIVE_EMAIL=... E2E_LIVE_PASSWORD=... make e2e-contract-live  # 只跑真实 agenthub 的错误契约，无需 WebDriver
E2E_SERVER_URL=http://127.0.0.1:3500 \
E2E_LIVE_EMAIL=... E2E_LIVE_PASSWORD=... make e2e-live  # 真实 agenthub 全量旅程
```

前置条件、环境变量与产物说明见 `desktop/e2e/README.md`。

如需对真实桌面客户端批量生成截图（16 屏 × 英文 / 中文），见 `desktop/e2e/README.md`
中的[截图生成](desktop/e2e/README.md#screenshot-generation-live-mode-only)。

#### Windows 本机：从 skipped 到全量

`↓` 是 preflight 跳过，不是失败。编排器会把主因与每条失败的前置项打到终端，
完整清单写入 `desktop/e2e/artifacts/run.json`。Windows 上通常按下面顺序缺三项：

- `desktop binary`——`cd desktop && bun run test:e2e` 只跑用例，不装驱动也不构建
  桌面端。改用 `make e2e`，它会按 `icons` → `web/dist` → `e2e-isolation` debug
  二进制的顺序构建。
- `tauri-driver`——`make e2e` 现在通过 `e2e-tools` 幂等按需安装；也可单独
  `make e2e-tools`。
- `msedgedriver`——平台驱动不由任何 make target 安装。

最后一项需要与本机 WebView2 Runtime 版本一致的 Edge WebDriver（版本见
`Microsoft Edge` → 关于，或读取 `pv` 值，所在注册表键为
`HKLM\SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}`）。
以运行时 `157.0.4341.46` 为例：

```bash
curl -LO https://msedgedriver.microsoft.com/157.0.4341.46/edgedriver_win64.zip
unzip edgedriver_win64.zip -d ~/tools  # 得到 msedgedriver.exe
# 下载页：https://developer.microsoft.com/en-us/microsoft-edge/tools/webdriver
# 完整构建目录：https://msedgedriver.microsoft.com/catalog/index.html
export E2E_NATIVE_DRIVER='C:/Users/USERNAME/tools/msedgedriver.exe'
make e2e
```

必须显式设置 `E2E_NATIVE_DRIVER`：preflight 也认可 PATH 上的裸 `msedgedriver`，
但只有这个变量会让编排器把 `--native-driver <path>` 传给 tauri-driver。路径用
Windows 风格正斜杠，避免 MSYS2 为 Windows 进程转换 `/c/...` 路径。4444 端口
被占用时设 `E2E_DRIVER_URL`。大版本不匹配不会被 preflight 拦下，会话会在启动时
报错。

即使主机跑不了桌面客户端，纯契约用例仍会真实执行。Windows 上的
WebView2 + msedgedriver 属于 best effort，权威全量仍以 Linux CI 为准。

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 📦 发布

通过 [`.github/workflows/release.yml`](.github/workflows/release.yml) 构建并发布安装包。
每次 release 恰好 9 个 assets：下表 6 个下载，加 `latest.json`、`latest-gitee.json`
与 `SHA256SUMS`。发布页上不再有独立更新包、`.sig` 与 `updater-*.json`。

| 平台          | 便携版                  | 安装包          |
| ------------- | ----------------------- | ---------------- |
| Linux x86_64  | `linux-x86_64.tar.gz`   | `amd64.deb`     |
| macOS aarch64 | `macos-aarch64.tar.gz`  | `aarch64.dmg`   |
| Windows x86_64| `windows-x86_64.zip`    | `x64.msi`       |

### ✍️ 签名更新（一次性配置）

```bash
cd desktop
bun install
mkdir -p ~/.tauri
bunx tauri signer generate -w ~/.tauri/agentbuddy.key
```

按提示输入口令，CLI 会打印公钥，并生成 `~/.tauri/agentbuddy.key`（私钥）与
`~/.tauri/agentbuddy.key.pub`。只有 Rust 工具链时也可 `cargo install tauri-cli --version '^2' --locked`
后用 `cargo tauri signer generate -w ~/.tauri/agentbuddy.key`。

三个值都放仓库 secrets。两个密钥文件本身就是单行 base64，直接取文件内容即可：

```bash
gh secret set UPDATER_PUBKEY < ~/.tauri/agentbuddy.key.pub
gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/agentbuddy.key
gh secret set TAURI_SIGNING_PRIVATE_KEY_PASSWORD
```

发布 job 会把公钥**同时**写进 `src/upgrade/mod.rs` 与 `tauri.conf.json`，随后先运行
`desktop/scripts/verify-updater-pubkey.mjs`，再执行 `tauri build`；两处不一致（或公钥无法验签）会直接中止构建，而不是
等到打包数分钟后才报错。CI 在每次编译前跑同一检查，并要求 git 里两处始终为空。

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 🖥 执行环境

**「计算机」**屏是执行环境控制台的视图：按隔离层分组的后端目录（容器 / 用户态内核 / microVM /
进程沙盒 / 平台层 / 远端节点 / off）、每一项的可用性与不可用原因、五指标水位条、带倒计时的租约卡片，
以及可试跑命令的审计抽屉。全部数据来自 agenthub——桌面端不探测运行时，也不自行判断哪种后端安全。
每张卡片还带一个**接管**开关（F11.4）：界面明确标注「仅界面状态」，不调用任何端点，因为服务端尚未提供接管通道。

### 🔌 作为执行节点（可选，默认关闭）

设置 → **执行节点** 允许这台机器为服务端执行命令，限制由桌面端在本地强制：

- **不经 shell**——argv 直接执行，只接受白名单里精确匹配的命令名；
- **一个根目录**——配置的绝对路径之外不可读取、写入或执行；
- **有界**——unix 下超时终止整棵进程组（TERM → 250ms 宽限 → KILL，孙进程无法留下）、
  输出截断、并发数受限；Windows 没有进程组语义，退回只杀直接子进程并如实说明，不假装已清场；
- **可撤销**——关掉开关立即停止，服务端随即显示离线。

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## ⚖️ 对比

| 能力 | agentbuddy | OpenDots | openmuse | openbot | Octop | openagents | Velozity |
|---|---|---|---|---|---|---|---|
| 形态 | Tauri v2 桌面 + Vue 3 工作台 | Web+移动模板 | RN/Expo/Web 应用 | Electron 桌面 | 自托管单进程 | Agent 协作 OS | 云端 AI Office（SaaS） |
| 后端 | agenthub（可自托管）| CopilotKit runtime | CopilotKit runtime | 本地 Agent CLI | Octop Harness | Network SDK（可自托管） | 闭源云端 |
| 多 Agent | 角色经 `persona`（F10） | 专用 Dots | 单一个人 Agent | 多个持久 Agent | 专家团队 + AgentTeams | 任意 Agent 同一工作区 | 用户自建 AI 劳动力 |
| 计算机使用 | 租约沙盒：docker（默认）、gVisor、Kata、bubblewrap、托管运行时或登记的节点（F17） | OpenBot 容器 | Playwright 浏览器 | Computer Use（cua） | Browser AI+ / 远程桌面 | 共享浏览器 | 未公开 |
| 人机协同 | HITL 挂起/恢复（F4） | Approve & save/run | 发送前审查 | 全权限（预览期） | 工具审批 + PII 脱敏 | @提及 / 自主认领 | 人类 + Agent 协作 |
| 调度 | 触发路由器：cron / 会话 / 渠道 / 手动 → 规则 → 批量语义判定 → 工单 → 执行者（F13） | 后台回合 | 目标与监控 | Webhook 例程 | 自然语言 Cron | 频道认领 | 智能排程 |
| 技能 / 知识库 | `kind=skill` + mock RAG + persona 知识绑定（F14） | 自动学习 | — | 本地技能 | Company Brain | — | Company Brain |
| 通道 | Slack / Teams / Telegram / SMS（F6） | Slack | Gmail / Calendar | 桌面 / 移动 | IM 全渠道 | 工作区线程 | 聊天 + 语音舱 |
| 语音 | 录音 → 转写 → 委派（F8） | WebRTC 通话 | — | 移动端 WebRTC | — | — | 语音 / 视频舱 |
| 执行隔离 | 服务端租约；本桌面也可作为节点（BYOM） | — | — | — | — | — | — |
| 自托管 | 是（桌面 + agenthub） | Docker | Docker / Render | 本地 / 服务器 | 单进程 | 自托管网络 | 否（SaaS） |

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 📝 许可证

MIT.

<div align="right">

[![][back-to-top]](#readme-top)

</div>

## 🤝 工程约定

本仓库遵循 Harness Engineering：

- [`AGENTS.md`](AGENTS.md)：Agent 工程上下文入口与目录索引
- [`requirements.md`](requirements.md)：需求规格（功能边界 / 异常 / 验收，人审后编码）
- [`task.md`](task.md)：实施清单

<div align="right">

[![][back-to-top]](#readme-top)

</div>

---

<div align="center">

Copyright © 2026 [ariacompute][org]. <br/>
This project is [MIT](./LICENSE) licensed.

</div>

<!-- LINK GROUP -->

[org]: https://github.com/ariacompute
[releases]: https://github.com/ariacompute/agentbuddy/releases
[issues]: https://github.com/ariacompute/agentbuddy/issues
[ci]: https://github.com/ariacompute/agentbuddy/actions/workflows/ci.yml
[stars]: https://github.com/ariacompute/agentbuddy/stargazers
[forks]: https://github.com/ariacompute/agentbuddy/network/members
[license]: ./LICENSE
[gitee]: https://gitee.com/ariacompute/agentbuddy
[tauri]: https://tauri.app
[diagrams]: https://ariacompute.github.io/agentbuddy/diagrams/agenthub-agentbuddy.architecture.html
[badge-platform]: https://img.shields.io/badge/platform-Linux%20%7C%20macOS%20%7C%20Windows-151515?labelColor=black&style=flat-square
[badge-tauri]: https://img.shields.io/badge/Tauri-v2-151515?labelColor=black&style=flat-square&logo=tauri
[badge-release]: https://img.shields.io/github/v/release/ariacompute/agentbuddy?labelColor=black&style=flat-square
[badge-ci]: https://img.shields.io/github/actions/workflow/status/ariacompute/agentbuddy/ci.yml?labelColor=black&style=flat-square
[badge-license]: https://img.shields.io/github/license/ariacompute/agentbuddy?labelColor=black&style=flat-square
[badge-stars]: https://img.shields.io/github/stars/ariacompute/agentbuddy?labelColor=black&style=flat-square
[badge-forks]: https://img.shields.io/github/forks/ariacompute/agentbuddy?labelColor=black&style=flat-square
[back-to-top]: https://img.shields.io/badge/-BACK_TO_TOP-151515?style=flat-square
