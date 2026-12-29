# task.md — agentbuddy 实施记录

> 每完成一项打 `[x]` 并记录落点文件。与 `requirements.md`（契约）、`README.md`（手册）同步维护。

## M0 — 仓库骨架与工程规范

1. [x] `.gitignore`：node_modules / web/dist / src-tauri/target / .env
2. [x] `Makefile`：web-install/dev/build/test、desktop-install/dev/build/test/check、icons、stamp
3. [x] `AGENTS.md`：工程上下文入口（架构、目录、硬性约定、常用命令、开发流程）
4. [x] `requirements.md`：功能边界（F1–F9）、非功能（N1–N7）、服务端契约、机器码、验收标准
5. [x] `README.md` / `README_cn.md`
6. [x] `.github/workflows/release.yml`：三平台矩阵 deb / dmg+app / msi + 便携包 + SHA256SUMS

## M1 — web 基座（单色 + 13 语 + api）

10. [x] `web/package.json`：vue/vue-router/pinia/lucide-vue-next + vite/vitest/@vitejs/plugin-vue（版本对齐 agenthub）
11. [x] `web/vite.config.js`：proxy `/api` `/a2a` `/healthz` `/.well-known`；`test.environment='node'`
12. [x] `web/index.html`：pre-paint 主题脚本（键名 `agentbuddy.theme`）
13. [x] `web/src/style.css`：`:root` 暗色令牌 + `[data-theme='light']` 翻转 + 组件类 + reduced-motion
14. [x] `web/src/lib/languages.js`：13 语目录 + matchLang/isRTL/hreflangFor/ogLocaleFor
15. [x] `web/src/lib/use-copy.js`：STORAGE_KEY='agentbuddy.lang'；resolve/detectLang/setLang/useCopy/enumLabel
16. [x] `web/src/lib/copy/*-copy.js`：shell/workspace/thread/task/org/channel/connector/settings/errors/enums（10 × 13 语）
17. [x] `web/src/lib/errors.js` + `copy/errors-copy.js`：CODE_KEYS（含本轮新增 14 个机器码）+ 13 语
18. [x] `web/src/lib/api.js`：auth/workspace/threads/tasks/resources/channels/connectors/audio + SSE + multipart
19. [x] `web/src/lib/auth-store.js`：PERMISSIONS 词表 + signedIn/isOwner/can
20. [x] `web/src/lib/workbench-store.js`：agents/threads/tasks/approvals/channels/connectors/notifications
21. [x] `web/src/lib/monitor.js`：ActivityMonitor（轮询 + 按需 SSE，上限 6 + 退避）
22. [x] `web/src/lib/notifications.js`：decide() 纯函数（幂等/静默/合并/深链）
23. [x] `web/src/lib/voice.js`：录音状态机纯逻辑（降级）
24. [x] `web/src/lib/connector-policy.js`：策略判定纯函数
25. [x] `web/src/lib/format.js`、`use-dismiss.js`

## M2 — agenthub 增补：persona + channels

30. [x] `migrations/013_persona.sql`：`ALTER TABLE resources ADD COLUMN IF NOT EXISTS persona JSONB;`
31. [x] `migrations/014_channels.sql`：`channels` + `channel_messages`（external_ref 唯一键）
32. [x] `internal/registry/registry.go`：`Entry.Persona` + `normalizePersona`
33. [x] `internal/model/model.go`：`Resource.Persona` + `Channel` / `ChannelMessage` 模型
34. [x] `internal/store/resource_store.go`：3 处（updateColumns / fromEntry / entryFrom）
35. [x] `internal/channels/`：类型、签名校验（Slack/Teams/Telegram）、投递、Store 端口
36. [x] `internal/store/channels_store.go`：GORM 实现
37. [x] `internal/handlers/channels.go`：`/api/channels*` + public webhook
38. [x] `internal/handlers/handlers.go`：`Deps` 增 Channels；注册路由
39. [x] `internal/handlers/listen.go` + `listen_test.go`：Listeners 与 probes 同步
40. [x] `internal/store/store_test.go`：迁移清单 `want` 追加 013/014
41. [x] `internal/config/config.go`：`AGENTHUB_CHANNELS_ENABLED`
42. [x] `internal/httputil/json.go`：通道相关机器码常量
43. [x] `cmd/agenthub-server/main.go`：注入 channels 服务
44. [x] 单测：签名校验、幂等、路由覆盖、迁移顺序

## M3 — agenthub 增补：connectors + speech

50. [x] `migrations/015_thread_origin.sql`：`thread_messages.origin`
51. [x] 连接器策略持久化（MCPConfig / Metadata，jsonb 无迁移）
52. [x] `internal/adapter/speech.go`：确定性 mock STT/TTS（`TODO(real)`）
53. [x] `internal/handlers/connectors.go`：`/api/connectors*` + 动作审批网关
54. [x] 二次 park 防护：`Hub.Resume` 注入 approved 标记 → `InvokeRequest.Metadata`
55. [x] `internal/handlers/speech.go`：`POST /api/threads/{id}/audio`（multipart 16 MiB）
56. [x] `internal/store/threads_store.go`：`origin` 读写
57. [x] `internal/config/config.go`：`AGENTHUB_SPEECH_MODE` / `AGENTHUB_AUDIO_MAX_BYTES`
58. [x] Listen/probes/迁移清单同步；单测

## M4 — web 核心六屏

60. [x] `App.vue` / `router.js` / `main.js`
61. [x] 组件：Sidebar / Topbar / LanguageSwitcher / ThemeToggle / StateDot / PersonaAvatar
62. [x] `LoginView.vue`
63. [x] `WorkspaceView.vue`
64. [x] `ThreadView.vue`
65. [x] `TaskTraceView.vue`
66. [x] `OrgView.vue`
67. [x] `SettingsView.vue`

## M5 — web 通道 / 连接器 / 语音

70. [x] `ChannelsView.vue` + ChannelCard / DeliveryList
71. [x] `ConnectorsView.vue` + ConnectorCard / PolicySelect / ApprovalCard
72. [x] `VoiceRecorder.vue` / `AudioPlayer.vue`
73. [x] `ArtifactList.vue`（含音频内联播放）
74. [x] `NotificationCenter.vue` / `ConnectionBanner.vue`

## M6 — Rust 桌面外壳

80. [x] `Cargo.toml` / `build.rs` / `tauri.conf.json` / `capabilities/default.json`
81. [x] `src/lib.rs`：配置 → 托盘 → CloseRequested 隐藏 → 启动代理 → 导航
82. [x] `src/config.rs`：AppConfig（含后台运行、通知、静默期）
83. [x] `src/proxy/{mod,forward,shell,static_files}.rs`：真流式 + cookie 重写 + `/__shell/*`
84. [x] `src/tray.rs`：显示/隐藏/设置/关于/退出，13 语
85. [x] `src/notify.rs`：`tauri-plugin-notification` → `/__shell/notify`
86. [x] `src/i18n/{mod,copy}.rs`：13 语外壳文案
87. [x] `assets/shell.html`：连接页 + 关于页
88. [x] `frontend-stub/index.html`：灰阶启动占位页
89. [x] `Info.plist`：`NSMicrophoneUsageDescription`
90. [x] `assets/app-icon.png`（单色）+ `scripts/make-icon.mjs`（降级生成器）
91. [x] `scripts/stamp.mjs`

## M7 — 测试与发布

100. [x] `web/tests/`：languages / copy-fallback / enums-copy / use-copy / errors / api /
       monitor / notifications / voice / connector-policy / **style（单色守卫）**
       - 新增 `auth-store.spec.js`（Pinia getters/actions）、`workbench-store.spec.js`
         （ingestTask 通知决策、refresh*/approve/reject、getters）、`use-dismiss.spec.js`
         （自动消失计时）；扩展 `api.spec.js`（auth/workspace/threads/tasks/resources/
         speech + SSE 订阅构建器）、`use-copy.spec.js`（useCopy/useLang/label 助手/
         setLang 镜像 `<html>`）、`monitor.spec.js`（订阅同步与状态处理）。
       - 总用例 179 → **234** 全绿（`bun run test`）。
101. [x] `desktop/src-tauri` Rust 单测（proxy、config、i18n、static_files）：在 `proxy/mod.rs`
       的端到端测试新增 `clamps_quiet_minutes_to_a_sane_ceiling` 与
       `connection_test_rejects_an_empty_url`；`cargo check --tests` 通过。
       - 注：本机测试二进制因 Tauri 原生依赖的 DLL 入口缺失
         （`STATUS_ENTRYPOINT_NOT_FOUND`）无法启动，属环境问题，与测试代码无关。
102. [x] agenthub `go build` + `go vet` + `go test -race ./...`（后续里程碑各自复验，见 M11/M14/M16）
103. [x] `.github/workflows/release.yml`：三平台矩阵
104. [x] `README.md` / `README_cn.md` 收尾
105. [x] `requirements.md` / `AGENTS.md` 与实现对齐复核

## M9 — 登录页右上角语言 / 主题切换（2026-10）

- [x] `web/src/views/LoginView.vue`：新增 `.login-head`，放入 `LanguageSwitcher` 与 `ThemeToggle`（落点 F1.6）
- [x] `web/src/components/LanguageSwitcher.vue`：移除硬编码 `aria-label="Language"`，改用 `t('langLabel')`（shell 文案 13 语已齐备）
- [x] `web/src/style.css`：新增 `.login-head`（绝对定位右上角，`inset-inline-end`/`inset-block-start` 兼容 RTL）
- [x] 校验：`bun run build` 通过；`bun run test` 179 用例全绿（含 `style.spec.js` 单色守卫、`copy-fallback.spec.js` 13 语完整性）

## M8 — eMudhra / emSign 证书私钥泄露响应（2026-10）

背景：eMudhra(emSign) 8 张中间 CA 私钥极弱（P-384 私钥标量 <256），可被反推伪造任意域名证书；
Bun / Rust(webpki-roots) 等自带信任库需升级。agentbuddy 无后端、无容器，风险面集中在
bun 构建/测试运行时与桌面端（Rust/Tauri）对 agenthub 服务端的出向 TLS。

### 1. 前端 / 桌面脚本（Bun）
- `web/package.json` 与 `desktop/package.json`：新增 `engines.bun >=1.4.4`，约束 bun 运行时版本
  （Bun 1.4.4 修复其 TLS 信任库）。本仓无 Docker 镜像，bun 版本以本地/CI 运行时为准。
- 本仓无 Go / Node / Python 参与构建或运行时信任库，无需相应升级。

### 2. 桌面端（Rust / Tauri，reqwest + rustls）
- `desktop/src-tauri/Cargo.toml`：显式固定 `webpki-roots = "1.0.10"`（Rust 信任库在 1.0.10 移除
  emSign 根；桌面环回代理对 agenthub 服务端的 SSE/HTTP 出向校验依赖它）。本仓此前无 `Cargo.lock`，
  首次构建须解析到 ≥1.0.10。

### 3. 检测与验证
- 无容器 CA bundle 可扫；验证改为：`bun --version` 须 ≥1.4.4；桌面构建后
  `cargo tree -i webpki-roots`（或 `cargo update -p webpki-roots`）确认 ≥1.0.10。
- 站点证书（部署用 Let's Encrypt）不受影响，无需重签。

## MX — Login page version stamp

- [x] desktop/src-tauri/src/proxy/static_files.rs: inject window.__AGENTBUDDY_VERSION__ (X.Y.Z@<7-char commit>) into the console index.html at the closing body tag; adds app_version_stamp() and render_console_index(); unit tests for both.
- [x] web/src/views/LoginView.vue: read window.__AGENTBUDDY_VERSION__ and render it in a footer (hidden when absent, e.g. plain web dev).
- [x] web/src/style.css: .login-version style (monochrome, token-based, absolute bottom-center).
- [x] Makefile: pass AGENTBUDDY_COMMIT (derived from `git rev-parse --short=7 HEAD` in the Makefile) to desktop-build/dev/check/test so the real 7-char commit is stamped (falls back to `unknown`).
- [x] desktop/src-tauri/src/proxy/static_files.rs: `shell_page` boot `version` now uses `app_version_stamp()` (the same `vX.Y.Z@<7-char commit>`), so the About page's "版本" matches the login page; dropped the redundant Build row.
- [x] desktop/src-tauri/assets/shell.html: removed the Build row (template + JS assignment) from the About card.
- [x] desktop/src-tauri/src/proxy/mod.rs: added `about_page_version_matches_the_login_stamp` test.
- [x] desktop/src-tauri/build.rs: derive `AGENTBUDDY_COMMIT` at build time via `git rev-parse --short=7 HEAD` (emitted with `cargo:rustc-env`), honoring a CI-supplied `AGENTBUDDY_COMMIT` when present; fixes the version stamp always reading `unknown`.
- [x] desktop/src-tauri/build.rs: re-run the build script on commit changes (`cargo:rerun-if-changed` on `.git/HEAD` and the resolved ref) so the stamped commit does not go stale after a new `git commit` (cargo cached `cargo:rustc-env`, freezing `crate::COMMIT` at an old hash).
- [x] Makefile: drop the redundant/buggy `AGENTBUDDY_COMMIT=$(COMMIT)` forwarding — it only applied to `cd`, so cargo never received it; build.rs now owns the stamp.
- [x] desktop/src-tauri/src/lib.rs: document that `COMMIT` comes from `build.rs` (git or env), `unknown` only as a last resort.
- [x] desktop/src-tauri/src/proxy/static_files.rs: wrap the injected version assignment in `<script>` (the missing wrapper rendered it as literal text `window.__AGENTBUDDY_VERSION__ = ...;` on the login dialog); injection now yields `<script>window.__AGENTBUDDY_VERSION__ = "vX.Y.Z@<7-char commit>";</script>` before `</body>`.
- [x] web/src/views/LoginView.vue + web/src/style.css: show the version in the bottom-left corner of the login screen (absolute, pinned to the viewport bottom-left; moved out of the login card).

## M10 — 融合 6 标杆项目的特性扩展（F10–F16，agenthub 为服务端）

背景：参考 `agent-assistant-analysis.md`（OpenDots / openmuse / openbot / Octop / openagents / Velozity
六个项目的 Agent Assistant 特性），将可借鉴能力抽象为 agentbuddy 正式特性规格；agenthub 继续作为
唯一后端（执行/编排/通道/语音）。真实第三方对接首版为确定性 mock，标 `TODO(real)`；不新增权限码。

- [x] `requirements.md`：在 §2 与 §3 间新增 `## 2B. 融合标杆项目的扩展特性（F10–F16）`
  - F10 Agent 角色与人格（persona 角色/指令/MBTI/头像，扩展 `registry.Entry.persona`）
  - F11 Agent 计算机 / Computer Use（computers 已接真实执行环境租约；浏览器自动化由服务端提供方承担）
  - F12 Agent 间协作与共享空间（增强 F3 Threads，`origin` 015 已加列）
  - F13 目标与主动调度（复用 hub tasks + `schedules` 表，mock 调度器 `TODO(real)`）
  - F14 技能与知识库（`kind=skill` 版本/共享 + `knowledge` 表，mock RAG `TODO(real)`）
  - F15 建议与富结果（带证据卡片）
  - F16 多用户/团队与云协作（标注为 agenthub 服务端能力，客户端仅消费）
- [x] `requirements.md` §1.1：区分「现有 / 上一轮已落地 / 本轮新增」端点，本轮新增 `/api/computers*`、`/api/schedules*`
- [x] `requirements.md` §4.1：新增 `/api/computers*`、`/api/schedules*` 端点（全部 `tasks:*`/`resources:*` 权限，落 `/api` 前缀）
- [x] `requirements.md` §4.2：新增机器码 `computer_not_found`/`computer_disabled`/`schedule_not_found`/`schedule_invalid`/`knowledge_unavailable`/`skill_distill_disabled`
- [x] `requirements.md` §4.3：修正迁移口径——`013–015` 已存在；本轮新增 `017_computers.sql` / `018_schedules.sql` / `019_knowledge.sql`（编号接 agenthub 已达的 `016_wechat_login.sql` 之后）
- [x] `requirements.md` §5：新增计算机会话/调度/知识库/技能蒸馏的异常与降级行
- [x] `requirements.md` §6：验收标准新增 11–16 条（F10–F16 可测项）
- [x] `README.md`：在 Features 后新增 `## Feature Comparison`（英文对照表，含 10 维度 × 7 列）
- [x] `README_cn.md`：在 功能 后新增 `## 功能对比`（中文对照表，维度对齐英文版）
- [x] agenthub 实现侧（本轮已落地，详见 M11）：`017/018/019` 迁移、`/api/computers*`、`/api/schedules*`、`/api/knowledge` handler、机器码常量、Listen/probes/`store_test.go` want 清单同步

注意：agenthub 迁移当前最大编号为 `016_wechat_login.sql`，故新迁移从 `017` 起（原方案误用 `016`）。

## M12 — 桌面外壳安全收口（代理准入 / CSP / 凭据存储，2026-11）

背景：评估指出环回代理对同用户进程无准入控制（任何本机页面都能驱动用户的 agenthub 会话）、
CSP 与上游安全头被丢弃、会话明文落盘。三条一并收口，均不改变 `/api` / `/a2a` 转发语义。

### 1. 环回代理准入（F18）
- [x] `desktop/src-tauri/Cargo.toml`：新增 `rand = "0.8"`（std 无 CSPRNG，token/nonce 需要不可预测字节）
- [x] `desktop/src-tauri/src/proxy/auth.rs`（新）：`Auth`（32 字节 hex token + 单次 nonce + 60s TTL）、
      常量时间比较、`authorized(headers)`（Cookie 或 `Authorization: Bearer`）、`COOKIE_NAME`/`bootstrap_cookie`
- [x] `desktop/src-tauri/src/proxy/mod.rs`：`SHELL_PREFIX` 旁新增 `BOOTSTRAP_PATH`；`ProxyState.auth: Option<Arc<Auth>>`
      （无窗口的测试路由为 `None`）；`ProxyHandle.bootstrap_url`；`dispatch()` 首部两道闸——外来 `Origin` →
      `403 proxy_origin_refused`，无 token → `401 proxy_unauthorized`，仅 `BOOTSTRAP_PATH` 放行
- [x] `desktop/src-tauri/src/proxy/shell.rs`：`GET /__shell/bootstrap?nonce=` 兑换 `ab_proxy` Cookie 后 `303 → /`；
      非 GET/无效 nonce/无 nonce 分别拒绝；`query_param()` 手写解析（nonce 为 hex，无需百分号解码）
- [x] `desktop/src-tauri/src/lib.rs`：窗口导航改用 `bootstrap_url`（缺失时回退 `url`）
- [x] `desktop/src-tauri/src/proxy/forward.rs`：转发上游前剥掉等于代理 token 的 `Authorization`（token 是代理自己的秘密）
- [x] 单测：无 token 401、Cookie 通过、Bearer 通过、错 token 401、外来 Origin 403、同源 Origin 通过、
      bootstrap 为唯一免 token 入口；`shell.rs` 侧另覆盖 nonce 重放 403、未知 nonce 403、无 nonce 403、关闭准入时 404

### 2. 内容安全策略（F18）
- [x] `desktop/src-tauri/src/proxy/csp.rs`（新）：`new_nonce()`（128 位 hex）、`policy(nonce)`、
      `header(nonce)`；`script-src 'self' 'nonce-…'`，`object-src/base-uri/frame-ancestors 'none'`
- [x] `desktop/src-tauri/src/proxy/static_files.rs`：控制台首页与外壳两页都发 CSP 头；注入的版本戳脚本带 `nonce`；
      缺失的**文件**路径（含 `.`）返回 404 而不是 SPA 回退
- [x] `desktop/src-tauri/assets/shell.html`：三个内联 `<script>` 均声明 `nonce="__CSP_NONCE__"`，渲染时替换
- [x] `web/public/theme-init.js`（新）+ `web/index.html`：首屏主题脚本外置为同步 `<script src>`，页面无内联脚本
- [x] `desktop/src-tauri/src/proxy/forward.rs`：只丢逐跳头，上游 `Content-Security-Policy` / `HSTS` /
      `X-Frame-Options` 原样透传（并修正与之矛盾的旧断言）

### 3. 会话凭据存储（F18）
- [x] `desktop/src-tauri/Cargo.toml`：按平台引入 `keyring`（`windows-native` / `apple-native` /
      `sync-secret-service + crypto-rust`；刻意不用 `linux-native` 的 keyutils——重启即失效）
- [x] `desktop/src-tauri/src/session.rs`（新）：`SessionBackend` trait + `Keyring`（`probe()` 区分"NoEntry=可用"
      与"传输层不可用"）+ `File`（0600 / Windows 靠用户配置目录 ACL）+ `Memory`（单测用）；账号名 `session:<server>`
- [x] `desktop/src-tauri/src/config.rs`：`ConfigStore` 持 `Arc<dyn SessionBackend>`；`new()` 仍为文件后端（测试与回退），
      `keyring_or_file()` 为生产构造器；旧 `session.json` 首次读取时迁入凭据库并删除；`session_backend()` 暴露后端名
- [x] `desktop/src-tauri/src/lib.rs`：生产改用 `ConfigStore::keyring_or_file`
- [x] `desktop/src-tauri/src/proxy/shell.rs`：`/__shell/config` 新增 `sessionBackend`
- [x] 单测：内存后端往返/清空、空 Cookie 删文件且可重复、坏文件读作无会话、明文迁移一次性完成、写入凭据库后删除明文副本

### 4. 校验
- [x] `cargo check --all-targets` 无告警；`cargo test --no-run` 通过
      （本机测试二进制仍因 Tauri 原生依赖入口缺失无法启动，属环境问题）
- [x] `bun run build`（web）+ `bun run test` 全绿；单色守卫不受影响
- [x] **WSL2（Linux）实机跑通**：`cargo test` 153 passed / 0 failed，`cargo check --all-targets` 通过。
      `keyring` 以 `sync-secret-service + crypto-rust` 在 Linux 完成链接；该机无 D-Bus 会话与
      keyring 守护进程，`Keyring::probe` 返回不可用，实际走的是「属主可读文件」回退路径
      （真钥匙串路径无自动化用例，见下）
- 待办：Linux 构建需 `libdbus-1-dev`（Secret Service 后端），已在 README 说明

### 5. 实机验证发现并修掉的问题（nonce 一次性语义）
- [x] `proxy/auth.rs` 的 `take_nonce` 原先「无论是否匹配都清空」，注释理由是「一次猜错就结束」。
      但 nonce 是 256 位、猜测毫无意义，而清空带来一个真问题：本机任何进程只要对
      `/__shell/bootstrap?nonce=x` 发一次错误请求，就能**把窗口唯一的那次引导永久作废**——
      引导 URL 只在启动时用一次，于是控制台再也拿不到 Cookie。改为「命中才消费，未命中保持原值；
      过期的照样丢弃」，并补 `a_wrong_guess_does_not_burn_the_real_nonce` 用例
- [x] 该缺陷由 `reissuing_a_nonce_retires_the_earlier_url` 在 WSL2 上暴露（Windows 上此前无法运行
      测试二进制，因此一直是「编译通过」而非「行为正确」）

## M13 — 测试补强与覆盖率（2026-11）

目标：把最后一轮新增的安全路径与交互路径都钉进用例，并把前端分支覆盖率从 87.9% 抬起来。

### 1. 新增用例（web，462 → 515）
- [x] `tests/monitor.spec.js`：`start()` 幂等、`stop()` 后不再调度、在途 poll 落地为 no-op、
      老服务端短载荷（缺 `agents`/`tasks` 键）回落空数组、重复 `_syncSubscriptions` 不叠加流、
      迟到帧对已消失的任务不做复活、`seen` 缺失时重建
- [x] `tests/use-copy.spec.js`：语言块整体缺失、未知命名空间、未知枚举组、无 `window` 时解析初始语言
- [x] `tests/api.spec.js`：未登记错误码回显自身、音频上传被拒（413 映射为 `ApiError`）、
      空 200 读作 `null`、连接器动作省略参数、筛选全空时不拼 query
- [x] `tests/views.spec.js`：
      - SchedulesView 五条「无 code 的失败只回显 message」路径 + 两条「未登记原因」路径
      - SettingsView 语言选择 / 三个开关 / 静默期一并落盘
      - ComputersView 选中的 kind 生效、租约弹窗取消、终止弹窗取消与 `update:modelValue` 关闭
      - PersonaEditor 四个字段（称号 / MBTI / 指令 / 头像）一并提交
      - LoginView 注册全流程、两次密码不一致、注册被拒回显
- [x] `tests/views.spec.js`：`BaseDialog` stub 补 `name`，以便断言以 `update:modelValue` 关闭的路径
- [x] `tests/views.spec.js`（ChannelsView）：SMS 才出现的 destination 字段、取消不发请求、
      以 `update:modelValue` 关闭弹窗
- [x] `tests/components.spec.js`：AgentCard（tagline / health 为对象·字符串·缺失·未知值 / description 与 tag 的有无）、
      ArtifactList（`artifacts: null`、无法解析的 artifact 仍占一行、无 mime 的 bytes 用 octet-stream、
      无名文件用本地化标签）、ConnectorCard（空动作名不发请求、`parked` 文案、health 两种形态、policy 缺省 off）、
      Sidebar（无 displayName 回落邮箱、版本号有/无）、StateDot 未知状态原样打印、PersonaAvatar 纯空白名回 `?`
- [x] `tests/copy-fallback.spec.js`：`withCopy` 合并语义（extra 不能新增语言、不改原表）
- [x] `tests/use-copy-node.spec.js`（新，`@vitest-environment node`）：无 `window` 时模块初始化仍落到 `en`，
      且 `useCopy`/`setLang` 在无 DOM 环境下可用（jsdom 下 `window` 恒存在，这条分支只能在 node 环境真正跑到）

### 2. 顺带修掉的问题
- [x] `src/views/LoginView.vue`：`submit()` 增加 `canSubmit` 守卫。此前注册页两次密码不一致时，
      按钮虽为 disabled，但在输入框内回车仍会提交到服务端（表单 submit 不受按钮 disabled 约束）

### 3. 桌面端用例
- [x] `src/proxy/auth.rs`：token 长度与字符集、过期 nonce（TTL 到期即拒且照样消费）、
      长度不符即拒、非 Bearer 的 `Authorization` 回落 Cookie、空 Bearer、无 `ab_proxy` 的 Cookie、
      Cookie 值内含 `=` 仍原样取出
- [x] `src/proxy/shell.rs`：重发 nonce 使旧 URL 失效、非 GET 不得消耗 nonce（后续仍可兑换）、
      nonce 夹在其它 query 参数中仍能取到

### 4. 结果
- [x] web：语句/行 99.98%、**分支 87.93% → 91.88%**、**函数 92.55% → 97.99%**（515 用例全绿）
  - `src/components` 分支 84.31% → 92.95%；`src/lib/copy` 分支 66.66% → **100%**；
    `src/views` 函数 81.25% → 96.09%
  - 剩余缺口集中在视图模板里的 `|| ''` 兜底与未打开的分支（ComputersView 命令表单、SchedulesView 的
    水位渲染分支等），均已确认是「无数据/无权限」的兜底，不是未测行为
- [x] desktop：`cargo check --all-targets` 与 `cargo test --no-run` 通过；`cargo test --lib` 本机仍因
      `STATUS_ENTRYPOINT_NOT_FOUND`（0xc0000139）无法启动，纯逻辑用例以 CI 为准

## M11 — F10–F16 实现落地（agenthub 后端 + agentbuddy 前端脚手架）

本轮把 M10 的契约真正落到代码：agenthub 新增数据层/服务层，agentbuddy 新增 API 调用、错误码与 13 语文案、最小可运行 UI。`go test ./internal/...` 通过；`bun run test`（247 用例）全绿；`bun run build` 通过。

### agenthub（服务端契约 + mock 适配器）
- [x] `migrations/017_computers.sql` / `018_schedules.sql` / `019_knowledge.sql`：幂等建表，`IF NOT EXISTS`；编号接 `016` 之后。

## M12 — 测试覆盖提升（组件 / 视图层，2026-11）

背景：原 `web/tests/` 仅覆盖 `src/lib/*` 纯函数层（257 用例），21 个 `.vue` 组件与 13 个 `.vue`
视图零覆盖。本轮补齐组件 / 视图的渲染与交互测试，总用例 **257 → 318** 全绿，
`bun run build` 通过。

### 1. 测试基建
- [x] `web/package.json`：新增 devDeps `@vue/test-utils`、`jsdom`（组件 / 视图挂载需要）。
- [x] `web/vite.config.js`：`test.setupFiles = ['tests/setup.js']`（node 环境 lib 测试无感；jsdom 组件测试用文件头 `// @vitest-environment jsdom` 单开）。
- [x] `web/tests/setup.js`：jsdom 下补足可用的 `window.localStorage`（i18n 引导 `use-copy.js` 在导入时读 `agentbuddy.lang`），对 node 环境以 `typeof window` 守卫为空操作。
- [x] `web/tests/helpers/vue-utils.js`：`mountWith()` 统一装配 Pinia + memory router + `attachTo: body`，组件 / 视图测试共享。
- [x] 组件 / 视图 spec 以 `vi.mock('../src/lib/api.js')` 自动 mock，断网且确定性；`beforeEach` 给列表 / 读取类 API 预置空响应，避免 onMounted 刷新抛 `data.x`。

### 2. 新增用例
- [x] `web/tests/components.spec.js`：21 个组件全覆盖（BrandMark / PersonaAvatar / SuggestionCard /
  StateDot / AudioPlayer / ArtifactList / DeliveryList / AgentCard / TaskCard / ThemeToggle /
  LanguageSwitcher / PolicySelect / VoiceRecorder / ConnectionBanner / NotificationCenter /
  ApprovalCard / ChannelCard / ConnectorCard / Sidebar / Topbar）。含正常 + 异常路径：
  主题切换写 `document.documentElement.dataset.theme` 与 `localStorage`；语言切换触发
  `setLang`；策略确认拒绝不发射 change；离线下线横幅与重登录；通知中心清空 / 深链跳转；
  ApprovalCard 审批 / 驳回；ChannelCard 开关（API）、ConnectorCard 执行动作（API）等。
- [x] `web/tests/views.spec.js`：13 个视图全覆盖（Workspace / TaskList / TaskTrace / ThreadList /
  Thread / Channels / Connectors / Org / Computers / Schedules / Settings / PersonaEditor /
  Login）。含挂载渲染 + 关键交互：Workspace 审批卡随 `tasks` 派生；TaskTrace 取消经 API；
  ThreadList 新建线程（Teleport 对话框）；Settings 主题经 `/__shell/config` POST；
  PersonaEditor / Schedules 保存 / 列表经 API 等。

### 3. 测试过程中发现并修复的缺陷
- [x] `web/src/components/ApprovalCard.vue`：`approve()` / `reject()` 在 `<script setup>` 内引用裸
  属性 `task`（`ReferenceError`）；改为 `props.task.id`（真实浏览器中点击审批同样崩溃）。
- [x] `web/src/components/AgentCard.vue`：用 `useCopy('enums').t('health')` 取枚举标签，但
  `enumsCopy` 为二级结构（`{group:{en:{...}}}`），`COPIES` 未注册 `enums`，导致 `t('health')`
  为 `undefined` 并在渲染时崩溃；改为 `enumLabel('health', value)`。
- [x] `web/src/views/PersonaEditor.vue`：`load()` 把整个 `{resources:[...]}` 响应赋给
  `agents.value` 而未取 `.resources`，列表永远为空、表单 / 保存永不渲染；改为
  `(await listResources('agent')).resources || []`。
- [x] `web/src/views/SchedulesView.vue`：`load()` 同样未从 `{schedules:[...]}` 中取
  `.schedules`，调度列表渲染出空行；改为 `(await listSchedules()).schedules || []`。

## M13 — 桌面端 Rust 测试覆盖补齐（2026-11）

背景：`desktop/src-tauri/src` 已有 `i18n` / `config` / `proxy/{mod,forward,static_files}` 的
inline 测试，但 `notify.rs`、`proxy/shell.rs`、`proxy/static_files.rs` 的若干分支与
`render_shell_page` 无覆盖。本机测试二进制因 Tauri 原生依赖 DLL 入口缺失
（`STATUS_ENTRYPOINT_NOT_FOUND`，见 M7 注）无法启动，**新增用例仅编译校验、CI 中运行**。

### 1. 新增用例（全部 `app: None` headless 形态，不依赖 Tauri 运行时）
- [x] `desktop/src-tauri/src/notify.rs`：`handle()` 四分支全测 —— 非法 JSON（`invalid_json` /
  400）、缺 title/body 或空白（`missing_fields`）、`notify_enabled=false`（`disabled`）、
  无 `app` 句柄（`no_app`）。（`show()` 成功分支需真实 `AppHandle`，headless 不可测，已在
  注释中说明。）
- [x] `desktop/src-tauri/src/proxy/shell.rs`：`handle()` 路由 —— 未知 shell 路由返回 404 /
  `not_found`；`/__shell/hide` 在 `app: None` 下不崩溃、返回 `ok:true`；`GET /__shell/config`
  回显默认 `background` / `notifyEnabled` / `notifyQuietMinutes` / `insecure`。
- [x] `desktop/src-tauri/src/proxy/static_files.rs`：抽出 `render_shell_page()`（与既有
  `render_console_index()` 同构，便于脱离 `axum::body::Body` 单测），新增用例断言注入的
  `window.__SHELL__` 启动对象含 `version` / `languages` / `dirs` / `page`。

### 2. 覆盖增量
- 桌面端 Rust 单测约 **41 → 49**（新增 8 例，含正常 + 异常路径）。
- `cargo test --no-run` 通过（编译校验）；运行须在 CI（本机 Tauri 二进制无法启动）。
- 未覆盖：`tray.rs`（需 `tauri::test` 集成套件且依赖原生窗口）、`lib.rs` / `main.rs`
  （Tauri 生命周期），属环境限制，非遗漏。

注：其余组件 / 视图交互（如 ConnectorsView 审批区、OrgView 图表）仅消费 `workbench`/`listResources`
的 `.resources`，未踩中同类响应解包缺陷。
- [x] `internal/model/{computers,schedules,knowledge}.go`：GORM 模型。
- [x] `internal/computers` / `internal/schedules` / `internal/knowledge`：领域类型 + `Store` 端口（依赖倒置，镜像 channels 模式）。
- [x] `internal/store/{computers,schedules,knowledge}_store.go`：GORM 双模实现，`NewComputersStore` 等；`store_test.go` 的 `want` 追加 017/018/019。
- [x] `internal/httputil/json.go`：新增 6 个 `Code*`（computer/schedule/knowledge/skill）；`writeDomainErr` 映射状态（404/403/400/503）。
- [x] `internal/handlers/computers.go` / `schedules.go` / `knowledge.go`：mock 适配器（浏览器/Shell/屏幕占位、内存 ticker 调度、确定性 RAG 片段），真实能力标 `TODO(real)`；复用 `resources:*` / `tasks:*` 权限，无新权限码。
- [x] `internal/handlers/handlers.go`：`Deps` 增 `Computers/Schedules/Knowledge`，注册 9 条 `/api` 路由。
- [x] `internal/handlers/listen.go` `Listeners()` + `listen_test.go` `probes`：双向同步 9 个端点（`TestListenersCoverRoutes` 兜底）。
- [x] `cmd/agenthub-server/main.go`：注入三个新 store 到 `Deps`。

### agentbuddy（前端脚手架）
- [x] `web/src/lib/api.js`：新增 `list/create/getComputers`、`list/create/update/deleteSchedules`、`listKnowledge`、`createResource/updateResource`。
- [x] `web/src/lib/errors.js` `CODE_KEYS`：登记 6 新码；`errors-copy.js` 13 语补译。
- [x] `web/src/lib/copy/hub-copy.js`：新增（Computers/Schedules/Persona/Suggestions/Knowledge 文案，13 语）；`use-copy.js` 注册 `hub`；`tests/copy-fallback.spec.js` 加入 `hub` 命名空间（130 用例全绿）。
- [x] 视图：`ComputersView.vue`（三类型 mock）、`SchedulesView.vue`（目标/周期任务 + 新建/启停/删除）、`PersonaEditor.vue`（F10 角色/指令/MBTI/头像，写 `POST/PUT /api/resources` 的 `persona`）；组件 `SuggestionCard.vue`（F15 带证据卡）。
- [x] `router.js`：新增 `/computers` `/schedules` `/persona` 路由；`Sidebar.vue`：新增 Computers / Schedules 导航项。
- [x] `ThreadView.vue`：消息流标记 `agent:` 来源（F12）、侧栏渲染 `SuggestionCard`（F15）。

### 约束核对
- 不新增权限码；新端点全落 `/api` 前缀（桌面环回代理自动覆盖，无需改桌面端）。
- 单色 + 13 语 + RTL + 无障碍：`style.spec.js` 与 `copy-fallback.spec.js` 均通过。
- F16 仅标注为 agenthub 服务端能力（JWT/实例互联），客户端未新增账号/联邦逻辑。
- 深层能力（RAG / 真实调度 / 真实计算机控制）一律 mock + `TODO(real)`，未引入子进程/网络依赖。

## M12 — 会话跨重启持久化（bug fix，2026-10）

背景：登录后完全退出应用再启动仍进入登录页、需重新登录。根因：环回代理把会话保存在自身内存的
`reqwest::Jar`（forward.rs 在转发前丢弃 WebView 的 `cookie` 头，因 WebView 源是随机 `127.0.0.1` 端口，
而 cookie 属于服务端域名），`Jar` 随进程退出销毁；下次启动 `Jar` 为空 → 上游 401 → 前端 `whoami` 失败 →
登录页。随机端口与 WebView cookie 持久化并非关键（真正携带会话的是代理的 `Jar`）。

- [x] `desktop/src-tauri/src/config.rs`：`ConfigStore` 新增 `save_session` / `load_session_cookie`，落 `session.json`（与 `config.json` 同目录，`restrict_to_owner` 限权，按 `server` 归属，防跨服务端重放）
- [x] `desktop/src-tauri/src/proxy/mod.rs`：`ProxyState` 增加 `jar` 字段；新增 `seed_jar_from_store`；`start_inner` 启动时为已配置服务端还原落盘会话
- [x] `desktop/src-tauri/src/proxy/forward.rs`：`build_response` 检测到上游 `Set-Cookie` 时调用 `persist_session`——把 `Jar` 当前会话异步写盘；登出/过期（`Jar` 中无 cookie）时清跌落盘副本
- [x] `desktop/src-tauri/src/proxy/shell.rs`：`save_config` 切换 `server_url` 时清掉旧服务端会话，并还原新服务端已存会话
- [x] `desktop/src-tauri/src/proxy/mod.rs`：新增集成测试 `resumes_the_session_after_a_restart`（两个共享同一 store 的代理实例验证会话跨「重启」存活）
- [x] `cargo check --all-targets` 通过（无 warning/error）

## M14 — 调度器落地（F13 由 mock 转为真实，2026-11）

背景：F13 此前是 `mock 调度器 TODO(real)`。本轮 agenthub 新建 `internal/router`（Router 层判定 +
Worker 层执行，双层调度），agentbuddy 把 `/schedules` 从「列表 + 启停」扩展成可观测的调度台。
详见 agenthub `task.md` 的 M6。

### 1. 接口与错误码
- [x] `web/src/lib/api.js`：新增 `runSchedule`、`routerStats`、`listRouterTriggers`、`getRouterTrigger`、`listRouterTickets`、`getRouterTicket`、`cancelRouterTicket`、`handbackRouterTrigger`、`dropRouterSubscription`、`listRouterPolicies`、`saveRouterPolicy`、`kickRouterPass` + `subscribeRouterEvents`（SSE，`?since=` 回放）。
- [x] `web/src/lib/errors.js` `CODE_KEYS` + `copy/scheduler-copy.js`：登记 7 个调度器码（ticket/trigger/thread 未找到、工单已结束、交回耗尽、规则非法、未配置执行者），13 语齐备。

### 2. 视图（`SchedulesView.vue`）
- [x] 「调度水位条」：待判定 / 运行中 / 待人工 / 本批数量 + 上次节拍时间，等宽数字、细分隔线，无彩色进度条。
- [x] 「运行历史」时间线：时间、判定结果徽标、派发任务链接（`/tasks/:id`）、取消 / 交回操作。
- [x] 「最近触发流」列表：时间、来源、摘要截断、判定徽标、工单状态。
- [x] 「立即运行」（`202 Trigger`）与「推进一拍」（`202 kicked`）为主/次按钮对，44px 触控目标。
- [x] 空态一行灰字 + 虚线框；加载骨架行；错误只显示本地化文案；调度器关闭时显示「调度器已关闭」灰字而非 503 报错。
- [x] 单色守卫：六种判定徽标（accept / attach / ignored / filtered / unavailable / routed）全用边框 + 灰度填充 + 文字标签；`style.spec.js` 通过。

### 3. 验证
- [x] `web/tests/api.spec.js`：14 条 router 端点路径与错误映射（正常 + 异常）。
- [x] `web/tests/views.spec.js`：SchedulesView 三区块挂载、空态、调度器关闭态。
- [x] `bun run test`（325 用例）与 `bun run build` 全绿。

注：本机测试二进制仍因 Tauri 原生依赖 DLL 入口缺失（`STATUS_ENTRYPOINT_NOT_FOUND`）无法启动（与 M7 同款
环境问题，与本次测试代码无关），故测试仅编译验证通过、逻辑对齐既有会话测试。

## M15 — 测试覆盖率补齐（web + desktop，2026-11）

背景：上一轮 M14 之后前端 95.5% 语句覆盖但分支只有 77%、函数 75%，`App.vue`/`router.js` 完全没跑，
`BaseDialog`、`ChannelsView`、`ComputersView`、`VoiceRecorder` 的交互路径全靠人工验证；桌面壳的
`tray.rs` 与 `i18n/copy.rs` 零用例。本轮把「没测到的行为」补齐，不追求数字，只补用户能看到的分支。

### 1. 度量前置
- [x] `vite.config.js`：`test.coverage`（v8，`text-summary` + `text`），`package.json` 增 `test:coverage`，
  `Makefile` 增 `web-coverage`。

### 2. 新增 web 用例
- [x] `tests/app.spec.js`（5）：未登录渲染裸路由且不启轮询；登录后挂载外壳并启动 `ActivityMonitor`（含
  `visible()` 探针）；轮询报会话过期时重查身份——会话仍在则只清标记，真过期则登出并退回登录页，
  从未登录时视为空操作。
- [x] `tests/router.spec.js`（6）：匿名访问带 `?next=` 跳登录、登录后可进屏、已登录访问 `/login` 回工作台、
  未知路径归位 `/`、登出后不再重查会话、内存中已有身份时跳过 `whoami`。
- [x] `tests/base-dialog.spec.js`（7）：打开/关闭渲染、`role`/`aria-modal`/`aria-label`、无 footer 插槽时不渲染页脚、
  关闭按钮与遮罩（`.self`）与 Escape 三条关闭路径、Tab 首尾环绕与中途放行（stub `offsetParent`）、
  打开时聚焦首个控件并在关闭后归还焦点、卸载后不再响应 Escape。
- [x] `tests/voice-recorder.spec.js`（5）：点一次开始、再点停止、上传走组件收到的 `threadId`、
  麦克风错误显示本地化拒绝文案并随状态恢复清除、不支持时不出按钮只出说明、卸载时 `reset()`。
- [x] `views.spec.js` 扩充（+25）：TaskListView 四档筛选与空态；OrgView 预算汇总与加载失败仍保住页面框架；
  PersonaEditor 切换智能体重载表单、保存被拒/加载失败/无智能体三态；SchedulesView 目标新建、启停、删除、
  取消被拒、工单状态与不可读时间的占位、倒计时每秒跳动且卸载后不再计时；ChannelsView 新建（含表单到
  请求体的映射）、删除、投递重试、已送达不给重试、被拒时展示本地化原因；ComputersView 列表解包、
  新建会话、失败提示与按钮恢复可用、空态；LoginView 半填禁用、成功跳转、被拒留在原页、版本号页脚。
- [x] `format.spec.js` / `languages.spec.js` / `api.spec.js` / `monitor.spec.js` 补边界：不可用 locale 的
  dash 回退、TB 级字节封顶、hreflang/OG 映射与未映射透传、`subscribeRouterEvents` 的 `since` 与错误回调、
  线程流失效、任务离开执行态后关闭订阅、每小时清理过期簿记。

### 3. 写用例时发现并修掉的问题
- [x] `ComputersView.vue`：`computers.value = await listComputers()` 把信封当成数组，页面永远渲染不出卡片
  （M12 修过同类问题），改为解包 `data.computers`。
- [x] `ChannelsView.vue`：错误横幅直接渲染机器码（违反「只存 code、文案走 errors.js」），改走 `errorMessage()`；
  删除与重试没有 `try/catch`，失败即未处理拒绝，现各自回写内联错误。
- [x] `DeliveryList.vue` / `ChannelCard.vue` / `ChannelsView.vue`：`deliveryRetry` 文案与重试接口早已存在，
  但按钮从未接线（`retry()` 是死代码），补上 `retry` 事件链，已送达的回执不显示按钮。

### 4. desktop 用例
- [x] `src/tray.rs`：把菜单项到路径的映射抽成纯函数 `path_for()`，新增 3 条用例（各菜单项各就各位、
  退出与未知 id 不导航、托盘 id 稳定）。
- [x] `src/i18n/copy.rs`：新增 5 条用例——13 语与 EN 键集/顺序完全一致且无空值（避免 en 兜底掩盖漏译）、
  未知语言回落 EN、各语言块互不共享（防止 match 分支被合并）、键唯一且无空白、
  语言代码与 `web/src/lib/languages.js` 逐条对齐（`include_str!` 编译期钉住）。
- [x] `src/i18n/mod.rs`：大小写/下划线 locale 归一化（`ZH-TW`/`zh_CN`/`zh_HK`/`PT-BR`）、
  `block_for()` 覆盖全部键且非空。
- [x] `src/config.rs`：语言回落与区域匹配、`UrlError` 文案、会话按服务器隔离（跨服务器不串号、
  二次登录覆盖而非追加）、登出删文件且可重复调用、损坏的会话文件读作未登录。
- [x] `cargo test --no-run` 编译通过（本机无法运行，见下注）。

### 5. 结果
- [x] web：`bun run test` 393 用例（原 327）全绿；`bun run test:coverage` 语句/行 98.99%、分支 84.11%、函数 85.47%
  （原 95.54% / 77.08% / 74.91%）。
- [x] `bun run build` 通过（401.20 kB）。
- [x] 文档：README/README_cn 测试命令补 `test:coverage`；AGENTS 记录覆盖率基线与桌面测试的环境限制；
  requirements 补 F6.2 的回执重试与错误展示。

注：desktop 测试在本机仍无法执行（`STATUS_ENTRYPOINT_NOT_FOUND`，与 M7/M14 同款环境问题），
本轮只做编译校验；新增用例全部是纯逻辑（不含 `AppHandle`），CI 上可直接运行。
`i18n` 键集一致性另用一次性脚本按同一断言离线复算过（13 块 × 30 键、13 语代码全部命中）。

## M16 — 执行环境沙盒落地（F17，2026-11）

背景：agenthub 新建 `internal/sandbox`（执行控制面，大脑与双手解耦），并交付 `/api/sandboxes*`。
agentbuddy 把「计算机」屏从三张空卡片升级为**执行环境控制台**，并可选地把自己变成一台**执行节点**。
范式沿用 M14 的调度器控制台：五指标水位条、状态胶囊、灰度徽标、hairline 分隔线。

### 1. 接口与错误码
- [x] `web/src/lib/api.js`：`listSandboxes`、`getSandbox`、`sandboxStats`、`execSandbox`、`renewSandbox`、
  `terminateSandbox`、`listSandboxProviders`、`refreshSandboxProviders`、`listSandboxNodes`、
  `deleteComputer` + `subscribeSandboxEvents`（SSE，`?since=` 回放）。
- [x] `web/src/lib/copy/sandbox-copy.js`：独立表，`sandboxCopy` 并入 `hub`、`sandboxErrorCopy` 并入
  `errors`；`withCopy` 折叠，13 语一次写齐。
- [x] `errors.js` `CODE_KEYS`：8 个码（`sandbox_disabled/unsupported/unknown_provider/policy_denied/
  timeout/node_offline/lease_lost/limit_reached`）。

### 2. 执行环境控制台（`ComputersView.vue` 重写）
- [x] 页头：标题 + 节点胶囊（实心=在线/空心=离线）+ 刷新；未接线时胶囊显示「沙盒已关闭」。
- [x] 节点状态条：在线/离线/未启用、最后心跳相对时间、节点 id，右侧「前往设置」链接。
- [x] 五指标水位条：活跃租约 / 待执行 / 在线节点 / 最近执行 / 上次清扫，等宽数字。
- [x] 类型目录：按隔离层横向可滚动分组，每项显示名称、隔离强度、可用性徽标；不可用项写出原因（虚线框，保持可读）。
- [x] 租约卡片：类型 + 状态胶囊 + 租约 id + 归属/作用域/后端/倒计时/执行次数；44px 三操作（试跑/续租/终止）。
- [x] 审计抽屉：侧滑、租约 id、表格（命令/退出码/耗时/时间/`dry_run`）、失败行左缘 2px 实心竖条；
  抽屉内可试跑并就地显示回执（`stdout || stderr || 无输出`）。
- [x] 状态块：加载行、空态说明 + 申请入口、错误本地化文案 + 重试；`feature_unavailable` 整屏「沙盒已关闭」。
- [x] 键盘/无障碍：卡片 `role=button` + Enter/Space 打开抽屉、Esc 关闭（`BaseDialog`）、44px 触控目标。

### 3. 设置页执行节点区块（`SettingsView.vue`）
- [x] 开关默认关；开启前 `window.confirm` 展示风险说明，拒绝则把勾选回滚（Vue 不会重渲染未变化的绑定值）。
- [x] 工作根目录、命令白名单（逐行）、并发上限、节点 id（只读）、可选 API key（不回显，输入即覆盖）。
- [x] 保存走 `/__shell/executor`，失败按 `code` 映射 13 语原因（`root_unusable` / `command_not_allowed` /
  `server_not_configured` / …），未知码原样显示而不是吞掉。

### 4. 桌面端执行节点（Rust）
- [x] `executor/mod.rs`：状态机 enroll → poll → execute → report；启停、并发上限、退出钩子。
- [x] `executor/policy.rs`：精确命令白名单（禁 shell）、根目录约束、环境变量白名单、超时、输出上限。
- [x] `executor/spawn.rs`：直接 exec（不经 shell）、超时杀进程组、截断、退出码与耗时。
- [x] `executor/jobs.rs`：长轮询领取、结果回传、失败退避与背压。
- [x] `config.rs` / `lib.rs`：`executor_enabled`（默认 false）/ root / allowlist / max_concurrency / node_id / api_key。
- [x] `proxy/shell.rs`：`GET|POST /__shell/executor`（状态、开关、根目录、白名单、节点 id、最近心跳）；
  失败响应同时带 `code` 与 `reason`，让工作台的 `ApiError` 拿到机器码。

### 5. 测试
- [x] `web/tests/views.spec.js`：ComputersView 22 条（水位/目录/空态/未接线/终止确认/试跑与拒绝/申请与拒绝、
  续租成功与失败、刷新成功与失败、键盘开合抽屉、倒计时与临期加粗、过期读作已过期、节点三种状态与心跳
  相对时间、回执截断与空输出、审计表格与失败行、终止当前租约关闭抽屉、读取失败横幅重试、未知隔离层与
  状态原样回退、事件burst 合并为一次刷新并在卸载时关闭流）、设置页执行节点 7 条（确认、拒绝回滚、拒绝
  原因、在线状态、关闭不确认、四字段保存与 key 不回显、最近拒绝原因本地化）。
- [x] `web/tests/api.spec.js`：sandbox 十个端点的路径/方法/请求体，以及 `subscribeSandboxEvents` 的
  `?since=` 回放、事件名、错误回调与 `close()`；另有首次连接不带 query 的用例。
- [x] 覆盖率补测（M16 收尾，本轮新增 42 条）：空白载荷与「无 code 失败」两条路径覆盖四视图的 `?.`/`||`
  回退；`ComputersView` 审计读取失败与终止被拒；`SchedulesView` 撤销交回/推进节拍被拒、天数倒计时、
  未知工单状态原样回退、目标列表读取失败；`TaskTraceView` 读取失败、实时 status/artifact 帧、resume 续接；
  `ThreadView` 提及按钮与去重后的流帧；`ThreadListView` 创建后跳转；`TaskTraceView`/`ThreadView` 的 SSE
  错误与处理器缺省；`ChannelsView` 重试被拒；`components.spec.js` 审批拒绝、连接器策略保存与非法 JSON、
  工件 bytes/无 uri 与「都缺」、音频缺载荷、通知空态、录音组件取麦；`voice.spec.js` 不支持/被拒/空 chunk
  与 reset；`monitor.spec.js` 缺省可见性探针与三个流处理器；`workbench-store.spec.js` 三类刷新失败与单条
  投递读取失败；`use-copy.spec.js` 无 navigator 回落。
- [x] `bun run test` 462 用例（原 420）全绿；`bun run test:coverage` 语句/行 99.98%、分支 87.93%、
  函数 92.55%（补测前 99.06% / 84.69% / 85.95%）；唯一未覆盖语句是 `notifications.js:57` 的
  不可达分支（静默窗口 30s < 幂等窗口 1h，前置判断已先返回）；`bun run build` 通过。
- [x] `executor/tests.rs` 新增 2 条（`unix_seconds` 为墙钟秒、停机可中断长等待），Rust 侧共 120 条。
- [x] `cargo check --all-targets` + `cargo test --no-run` 通过（本机仍无法运行测试二进制：0xc0000139
  `STATUS_ENTRYPOINT_NOT_FOUND`，补齐 x64 `WebView2Loader.dll` 后仍复现，属宿主限制，同 M7/M14/M15）。

## M17 — 特性评估第 6 节缺口补齐（2026-11-02）

背景：《agenthub + agentbuddy 特性完整度评估》点名若干「已写进规格但没做到」的地方。本轮只补这些缺口，
不新增路由、权限码或依赖。

### 1. 登录与人格（F1.3 / F10.2）
- [x] `web/src/views/LoginView.vue`：OAuth 提供方按钮的 `window.open` 移进 `<script setup>` 的
  `openProvider(url)`。模板内联调用在编译后拿不到作用域，点击即抛异常；现改为一次函数调用。
- [x] `web/src/views/PersonaEditor.vue`：补「角色（role）」输入框并纳入保存载荷，修正 `title` 字段标签，
  保存仍整体走 `PUT /api/resources/{id}`。
- [x] `web/src/lib/copy/hub-copy.js`：新增 `personaRole`、`personaTitleLabel`（13 语）。
- [x] 服务端 `registry.Persona` 扩展 `role/instruction/mbti/avatar_ref` 并加 `normalizePersona`
  （trim、长度截断、MBTI 仅 16 型），因此界面上的 `role` 真正落库而不再被覆盖为空。

### 2. 系统通知投递（F5.4）
- [x] `web/src/lib/shell-settings.js`（新）：读 `/__shell/config` 的 `notifyEnabled` /
  `notifyQuietMinutes`，换算成 `decide()` 需要的 `{enabled, quietUntil, quietMinutes, inShell}`；
  带 TTL、`force`、`apply`、`reset`；非外壳环境返回宽容默认值。
- [x] `web/src/lib/api.js`：新增 `notifyShell({title, body, link})` → `POST /__shell/notify`；
  `request()` 读 `globalThis.__AGENTBUDDY_BASE__`（默认为空，保持相对 URL 语义），供冒烟用例打到真桩。
- [x] `web/src/lib/workbench-store.js`：`ingestTask` 把外壳通知设置喂给 `decide()`；命中时
  `announce()` 在发送瞬间用当前语言解析标题（不是 copy key），并以
  `Promise.resolve(...).catch()` + `try/catch` 包裹 fire-and-forget 调用，外壳同步抛错也不会击穿轮询。
- [x] `web/src/App.vue`：登录后加载一次外壳通知设置并在设置变更时 `apply`。
- [x] 用例：`workbench-store.spec.js` 三路径（发系统通知 / 静默期不发 / 被拒也不抛错）、
  `shell-settings.spec.js`（有/无 `/__shell`、TTL、静默期锚点）、`views.spec.js`（OAuth 点击、role 往返）。

### 3. 桌面密钥与文件权限（F18）
- [x] `desktop/src-tauri/src/session.rs`：`write_private_file()` 用
  `OpenOptionsExt::mode(0o600)` **创建即私有**（不再「先写后改权限」），写后仍 `restrict_to_owner`
  以收紧旧版本留下的宽权限文件；Windows 走 `icacls <path> /inheritance:r /grant:r <user>:F`
  （argv 直调，失败只 `eprintln` 一次）。
- [x] `SessionBackend` 增加 `stores_secrets()` / `load_secret()` / `save_secret()`：`Keyring` 用
  `secret:<name>` 账户，`Memory` 供测试，`File` 明确答「不能存」（默认实现报错）。
- [x] `desktop/src-tauri/src/config.rs`：`save()` 把非空 `executor_api_key` 存进凭据库并把**写盘副本**
  置空（内存里的配置不动，节点照常可用）；`load()` 在字段为空时回填；旧版本留在 `config.json` 的
  明文 key 在下次保存时迁移并清空。凭据库不可用时保留 owner-only 文件，行为与今天一致。
- [x] 用例：会话文件 0600（新建 + 旧宽文件被收紧，`cfg(unix)`）、密钥往返、旧明文迁移、文件后端保留密钥。

### 4. 超时清场（F17.7）
- [x] `desktop/src-tauri/src/executor/procgroup_unix.rs`（新）：`extern "C" kill` + `terminate_group`
  （TERM）/ `kill_group`（KILL），`pgid <= 1` 一律拒绝；`procgroup_windows.rs`（新）如实返回 `false`。
- [x] `executor/spawn.rs`：超时改为 `terminate_tree()`——对整组 TERM → 250ms 宽限 → KILL → `wait()`
  收尸；组信号被拒时降级为直接子进程 `start_kill`，绝不向自身组发信号。头注释与 `process_group(0)`
  的说明同步更新。
- [x] 用例：`sh -c 'sleep 30 & …'` 拉起孙进程后整组终止，断言孙进程不残留、直接子进程被回收；
  守卫用例（0/1/负数）断言不会误伤自身。

### 5. 跨进程冒烟
- [x] `web/tests/smoke.e2e.spec.js`（新，`@vitest-environment node`）：`node:http` 真桩 + 真 socket，
  跑通 `refreshAll()`（五个端点）→ `POST /__shell/notify`（标题已本地化、link 正确）、401 透传为
  `authExpired`、连接被拒判为 `offline` 且 `isAuthError` 为假。
- [x] `desktop/src-tauri/src/proxy/mod.rs`：`spawn_gated_proxy()` + `a_whole_shell_session_over_real_sockets`
  ——真 `TcpListener` 上游 + 真 `axum::serve` 代理 + 真 `reqwest`：无 token 401 → bootstrap nonce →
  Cookie → `/api` 转发（上游 `Set-Cookie` 被重写）→ `/__shell/notify` 回机器码 → 外来 Origin 403；
  每步带 5s 超时。
- [x] `Makefile`：新增 `web-smoke` / `desktop-smoke` / `smoke`。

### 6. 校验
- [x] `cd web && bun run test`：24 文件 541 用例全绿（含新增冒烟与新通知用例）。
- [x] `cd desktop/src-tauri && cargo check --all-targets` 通过（无告警）。
- [ ] `cargo test` 本机仍因宿主缺失 Tauri 入口无法启动（0xc0000139 `STATUS_ENTRYPOINT_NOT_FOUND`），
  进程组用例仅 unix 编译，需在 CI 上执行。

## M18 — CI `cargo test` 编译失败修正（bug fix，2026-11-02）

背景：GitHub Actions 的桌面 job（ubuntu / windows 各一次）在 `cargo test` 编译期就挂了，
共 6 处 `E0599: no associated function or constant named 'get' found for struct 'Console'`
（`proxy/static_files.rs:43`、`:55` 及三处用例），外加一条
`rust-embed ... folder '.../web/dist' does not exist`。两种情况其实是同一个根因。

### 1. 根因：`build.rs` 丢了「保证 `web/dist` 存在」这一步
- 首次 v2 外壳落地时 `build.rs` 里有 `create_dir_all("../../web/dist")`；`3dca838`
  （把提交号从 git 读出来）重写该文件时把这段弄丢，只剩注释里的承诺。
- `web/dist/` 是构建产物且被 gitignore，于是**任何没有先跑 `make web-build` 的构树**（CI
  的干净检出就是）都会让 `#[derive(RustEmbed)]` 直接失败；derive 失败后宏不再产出
  `Assets`/`Embed` 实现，`Console::get(...)` 才跟着报 `E0599`——不是 trait 没引入，
  也不缺 `use`。
- 修复：`build.rs` 新增 `ensure_console_dir()`，在 `tauri_build::build()` 之前保证目录存在；
  建不出来时用 `cargo:warning=` 打出路径，避免下次只看到宏指向的死路。
  目录**有意留空**而不是塞占位页：空目录下 `Console::get("index.html")` 为 `None`，
  外壳走既有的 `console_missing`（503）分支，如实说「工作台没构建」，不会把占位页当成
  真的工作台服务出去；依赖真实产物的两处用例也保持原有的「缺产物就跳过」语义。

### 2. 校验
- [x] 复现：把 `web/dist` 整个移走后 `touch build.rs && cargo check --all-targets`，
      编译通过（空目录被 build.rs 重建，rust-embed 不再报错），6 处 `E0599` 全部消失。
- [x] 恢复真实产物后 `cargo check --all-targets` 仍通过、无告警。
- [ ] 本机无 Tauri 运行入口，`cargo test` 的实际执行仍需 CI（与 M17 第 6 节同一限制）。
- [ ] CI 侧另外注意：空 `web/dist` 下 `static_files` 的两条用例会自行跳过，
      CI 只验证「能编译」；要验证 SPA 回退与版本注入需要先 `make web-build`（本轮不改 CI）。

## M19 — 第四轮完整度报告 §8 收口（2026-11-02）

背景：第四轮完整度报告指出「封装有了、界面没接」这一类缺陷——`api.js` 里 12 个导出
没有任何界面引用，`/persona` 有路由却无入口，通知的 `link` 在壳里解析完就丢。共同点
是**只测「渲染出正确答案」的用例不会红**，所以本轮同时补接线与守卫。

### 1. N1 静默窗口以「现在」为锚

- 症状：`notifySettingsFrom()` 用**首次读取时刻** `startedAt` 当锚点，于是「再静默 30 分钟」
  在页面开了两小时后算出负数，`quietUntil` 落在过去，静默窗口实际上不生效。
- 修复：删掉 `startedAt`，改为 `quietUntil = minutes > 0 ? now + minutes*60*1000 : 0`；
  `loadShellNotifySettings()` 与 `applyShellNotifySettings()` 都以调用时刻为锚。
- 用例：T0 读 30 分钟 → `quietUntil === T0 + 30min`；T0+2h 保存 → 窗口从 T0+2h 起算且剩余为正。

### 2. N2 通知深链真正驱动导航

- 症状：`NotifyPayload.link` 标着 `#[allow(dead_code)]`，点击 toast 只会把窗口叫到前台。
- 修复（`desktop/src-tauri/src/notify.rs`）：
  - `remember_link` / `take_link` / `hash_expr` 三个纯函数（可 headless 单测）。只接受单斜杠
    开头的站内路径；`//host`、`javascript:`、反斜杠、控制字符与 U+2028/2029 一律拒绝。
  - `install(&AppHandle)` 注册 `on_action`：`action_id() == "tap"` 时取用路径、`unminimize`
    + `show` + `set_focus` + `window.eval(hash_expr(..))`；`lib.rs` 在 setup 里调用一次。
  - 路径用 `serde_json` 编码成 JS 字符串字面量，不拼接原文；一次点击只消费一次，
    toast 发射失败时清空槽位，避免下一次点击跳到上一条的地址。
- 语义：工作台是 `createWebHashHistory()`，所以 `window.location.hash = '#/threads/42'`
  就是一次真实路由跳转，不需要新增 IPC 面。

### 3. N3 侧栏补齐 persona 与 knowledge

- `Sidebar.vue` 增 `/persona`、`/knowledge` 两个入口（`hub`/`ops` 命名空间文案，13 语）；
  `Topbar.vue` 的标题映射补 `persona` / `knowledge`（此前落到默认标题）。

### 4. N4 `api.js` 导出引用守卫

- 新增 `web/tests/api-usage.spec.js`：扫 `web/src/**`（排除 `lib/api.js`），对 `api.js`
  每个具名导出断言至少被一处引用；白名单只容纳 5 个非端点 plumbing 导出
  （`BASE` / `ApiError` / `authConfig` / `isAuthError` / `request`，且须在 `api.js` 内被引用），
  **端点导出零例外**，失败信息直接列出无人使用的导出。这条守卫是「有封装无界面」的根治手段。

### 5. D7 六面接线（每面都补齐 13 语文案）

| 面 | 落点 | 接线 |
| --- | --- | --- |
| 知识库 | `views/KnowledgeView.vue`（新）+ `/knowledge` 路由 | `listKnowledge(agentId?)`，agent 过滤、空态、错误态、`feature_unavailable` 说「已关闭」 |
| 资源新建 | `OrgView.vue` 表单 | `createResource(body)` → 成功后重读 `listResources()`，失败保留输入并显示原因 |
| 连接器动作 | `ConnectorsView.vue` 折叠区 | `getConnectorActions(id)`，一次展开一次请求，错误不伪装成空列表 |
| 计算机卡片 | `ComputersView.vue` 卡片区 | `listComputers()`；删除前 `getComputer(id)` 复核，再 `deleteComputer(id)` 并重读列表 |
| 调度策略/详情 | `SchedulesView.vue` | `listRouterPolicies` + `saveRouterPolicy(source, patch)`；触发/工单行按需 `getRouterTrigger` / `getRouterTicket`，再点折叠 |
| 调度实时流 | `SchedulesView.vue` | `subscribeRouterEvents(0, …)`，800ms 去抖合并成一次 `loadRouter()`，卸载关闭 |
| @提及 | `ThreadView.vue` | 从已发言的 agent 里按前缀挑候选，↑↓/Enter/Esc，插入 `@name ` |
| 解除订阅 | `ThreadView.vue` | `dropRouterSubscription(id)`；`not_found` / `feature_unavailable` 视为已完成 |

### 6. CI：编译前先产出 `web/dist`

`.github/workflows/ci.yml` 的 desktop job 在 `cargo` 之前加 `bun install --frozen-lockfile
&& bun run build`（Windows runner 无 `make`）。此前 `proxy/static_files.rs` 与 `proxy/mod.rs`
里两条静态文件用例一直走「未构建则跳过」分支：绿，但没有证明 SPA 回退与版本注入。

### 7. 校验

- [x] `cd web && bun run build` 通过。
- [x] `cd web && bun run test`：**28 个 spec / 663 条用例**全绿（含新增 `view-edges.spec.js` 48 条、
      `round4.spec.js` 27 条、`api-usage.spec.js`）。
- [x] `bun run test:coverage`：语句/行 **100%**、分支 **98.29%**、函数 **99.74%**
      （9777 条语句 / 1586 个分支）。抬升来自 §8b 那一批「未被走过的分支」。
- [x] 桌面：`cargo check --all-targets` 通过（含新增用例的编译校验）。
- [ ] `cargo test` 本机仍不可执行（M17 §6、M18 §2 同一限制：Windows 缺 Tauri 原生测试入口，
      测试二进制以 `0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND` 退出，补 `WebView2Loader.dll`
      到 PATH 与 `deps/` 均无效）；通知深链与执行节点身份的用例已写好，交由 CI / WSL2 收口。
- [ ] 桌面通知点击的端到端验证（真弹出 → 真点击 → 真跳转）需要图形环境，未在本机执行。

### 8b. 覆盖率补测（未被走过的分支）

只加用例、不改行为；唯一的生产代码改动是 `OrgView` 删掉一条不可能为假的 `|| []`。

- `view-edges.spec.js`（48 条）：按「响应形状 / 取消与关闭 / 失败无机器码 / 二次点击」四类
  覆盖此前只有正常路径的分支——知识库的 `{chunks:[]}` 与裸数组、连接器展开只取一次、
  组织页每个字段都提交一次、计算机卡片三种状态与删除确认的取消、调度页无 cron/无 lastStatus
  的行、已过期的倒计时、未知工单状态、触发详情无正文、抽屉关闭、SSE 帧去抖与卸载清定时器、
  线程 `@` 候选取自没有显示名的作者、委派后刷新任务列表、退订失败展示原因、
  Settings 在 `/__shell` 不可用时的本地镜像回退（含非 JSON）、执行节点拒绝原因的三种形态。
- `api.spec.js`：`getShellConfig` / `notifyShell` 两个此前无人调用的封装，以及「服务端没给码」
  时 `ApiError` 不渲染成 `undefined`。
- `workbench-store.spec.js` / `notifications.spec.js`：列表答复缺键时保持空数组、
  未知文案键回落到原始键、`notifySettings` 缺失时仍能判定；`decide` 收到空事件或 NaN 时钟、
  `markSeen`/`pruneSeen` 收到 undefined。
- 桌面 `executor/tests.rs`：`generate_node_id` 的形状与唯一性、`node_name` 不为空且无空白、
  `unix_seconds` 落在合理区间、`note()` 的成败两态（失败记错误、成功清错误并推进心跳）。

仍未覆盖且确认为**不可能走到**的防御分支（保留代码，不写假用例）：
`ComputersView` 的 `if (!card) return` / `if (!lease) return` 类前置守卫（对应按钮在无选中时
不可点）、同一文件里 `runTrial` / `create` 的「已在跑」臂（按钮此时 disabled）、
`SchedulesView` 空表单提交与 `selected ? … : []` 空选择臂（历史区只在有选中时渲染）、
`PersonaEditor` 的 `|| null`（选中的 id 必来自列表）与 `saving` 臂（保存中按钮 disabled）、
`BaseDialog` 无焦点元素（面板自身永远渲染关闭按钮）、浏览器环境判定（jsdom 里 `typeof window`
恒为真，node 环境的 `use-copy` 实例不计入同一份覆盖率）、`OrgView` 空名提交（按钮 disabled）。
这些占 27 条分支，即 **98.29% → 100%** 的差值。

### 8. 残余

- `channels` / `threads` 的投递明细与 webhook 循环仍无行级隔离（owner 作用域在服务端
  handler 层已收口，数据库第二道闸只覆盖 schedules / channels / computers 三张有
  `owner_id` 的表），详见 agenthub 仓 `task.md`。
- 连接器动作只是「声明能力」，不产生调用历史；真正的调用记录仍在任务 trace 里。

## M20 — 第五轮完整度收口：托盘角标 / 共享文件 / 审批队列 / 文档基线（2026-11-03）

对照《agenthub-agentbuddy 完整度评估》第 7 节 client 侧建议 1/2/3/4/5。

### 1. 托盘未读角标（建议 1）

- 外壳：`POST /__shell/badge`（`{count}`，缺字段 400 `invalid_count`、坏 JSON 400 `invalid_json`、
  超 `999` clamp 到 `999`），走 `dispatch` 既有的 Cookie/Origin 准入；计数存
  `ProxyState.unread: Arc<Mutex<u32>>`（`ProxyState` 仍可 `Clone`）。
- `tray::set_unread(app, lang, count)`：tooltip 全平台、`set_title` 在不支持的平台静默失败；
  0 清空角标并把 tooltip 回落产品名；>99 显示 `99+`。计数在进程里，`build`/`refresh` 都会重新套用，
  所以切语言不会把角标抹掉。
- 文案 `trayUnread` 13 语进 `i18n/copy.rs`（EN 为键序基准），`badge_text` / `title_for` 是纯函数，
  三个新用例覆盖 0 / 99+ / 每语言一断言。
- 前端：`api.js` 增 `setTrayBadge`；`workbench-store` 在 `ingestTask`、`markAllRead`、
  `clearNotifications` 三处 fire-and-forget 推送，纯 Web 构建的拒绝被吞掉。

### 2. 共享文件屏（建议 2）

- `views/FilesView.vue` + `/files` 路由 + 侧栏 `FolderOpen` 入口（15 屏 / 16 路由）。
- 上传用 `XMLHttpRequest`（只有它给上传进度），其余走既有 fetch 封装；下载是
  `<a :href="fileContentUrl(id)" download>`，字节不经 JS。
- 状态三分：加载中 / 空列表 / 服务端 `files_disabled`。上限提示取服务端 `maxBytes`，
  发送前先挡一次超限；删除走行内二次确认，失败保留该行。
- `copy/files-copy.js` 13 语（17 键）+ 8 个新错误码文案（`filesErrorCopy`，在 `errors-copy.js` 合并）。
- 样式追加进唯一的 `style.css`：拖拽区、进度条、文件表与 ≤900px 的卡片化降级，全部复用既有
  令牌，未新增颜色。

### 3. 连接器审批队列界面（建议 3）

- `ConnectorsView.vue` 的审批区从「只读 id 列表」改为真实队列：连接器名、等宽动作名、
  参数摘要（悬浮全文）、时间、计数徽标、刷新；批准（实心）/ 拒绝（描边）。
- 决策后重新拉取队列并刷新任务列表；失败保留该行并显示本地化原因，不做乐观删除。
- 修掉 `runConnectorAction` 的报文错位（服务端读 `action`，前端曾发 `name`）。

### 4. 文档与可验证性（建议 4/5）

- `requirements.md`：F5.5 拆为「角标（已实现）」与「F5.6 toast 深链（已实现）」，断线重放顺延为
  F5.8；新增 F19「共享文件与连接器审批队列」七条。
- `AGENTS.md`：屏数 14→15、路由 15→16、spec 28→30、用例 663→713、覆盖率基线改为
  语句/行 100% / 分支 98.52% / 函数 99.76%（10492 语句、1693 分支），并补 `/__shell/badge` 说明。
- `releasenotes.md`：同一组数字与 Rust 用例说明对齐；新增 `make desktop-test-report`。
- CI：desktop job 在 Linux 上 `tee desktop-test.log` → 摘要写进 `GITHUB_STEP_SUMMARY` →
  上传 `desktop-test-log` 产物；Windows 仍是 `cargo test --no-run` 编译校验。

### 5. 校验与残余

- `cd web && bun run test`：**30 个 spec / 713 用例**全绿；`bun run test:coverage`：
  语句与行 100%、分支 98.52%、函数 99.76%；`bun run build` 通过。
- 补测的守卫面（本轮新增 16 条）：无机器码失败的回退文案（文件列表/上传/删除、审批队列读与决策）、
  行缺 mime/createdAt/connectorName 时的 `—`、无法解析的体积按 0 字节、`files`/`maxBytes` 缺失的
  空态、提交空名称、审批参数为 `undefined` 时不留 `{}`、`login`/`register` 在后续 `whoami`
  失败时仍可用的语义、无 `MediaRecorder` 时的 setup、无可见控件时 Tab 不被吞、无 `document` 时主题
  切换不写存储。
- Rust：新增 `proxy/static_files.rs` 的 5 条（真实 `app_version_stamp()` 形状、客户端路由带**每响应
  nonce** 的 CSP、缺文件 404 而非 SPA 回退、`assets/` 长期缓存 vs `no-cache`、about 页 boot 名），
  并把原来「复制一份格式化字符串再断言」的假用例改成调用真实函数。`cargo test --no-run` 通过
  （180 条用例编译成功）；本机执行仍因测试二进制缺入口点（`STATUS_ENTRYPOINT_NOT_FOUND`）无法运行，
  Linux CI 负责实跑。
- Rust：本机 `cargo` 无法执行（工具链所在卷被判定为不可信挂载，`ApplicationFailedException`），
  因此 `badge`/`tray`/`shell` 的 Rust 改动只经代码审读，实际编译由 CI 的 Linux job 把关。

## M21 — 删除语义对齐：服务端 404 由客户端吃下（2026-11-03）

agenthub 把 `DELETE /api/schedules/{id}` 与 `DELETE /api/channels/{id}` 从「删不到也回 204」改成
「读不到就 404」（见其 `task.md` M17：判定来自 `RowsAffected`，不是先读一次）。服务端不再用状态码
替客户端保证幂等，于是这一半由客户端接住。

### 1. 两个视图

- `SchedulesView.remove`：`schedule_not_found` → 清掉选中、`load()` 重拉、不报错；其余错误照旧走
  `errorMessage(e.code) || e.message`。
- `ChannelsView.remove`：`channel_not_found` → `workbench.refreshChannels()`、不报错；其余错误照旧
  落 `listError`。
- 结果：掉包重试与「另一台设备已经删掉」都不再在前端变成一个拒绝，行也确实从列表里消失。

### 2. 用例

- `tests/views.spec.js` 两条反向用例改写：原先断言「显示 `channel_not_found` / `schedule_not_found`
  文案」，改为「重拉列表且不显示错误文案」（原用例名 `reports a rejected delete…`）。
- 未改 `lib/api.js`：删除封装与错误码映射此前就有，本次只改视图的判定分支。

### 3. 校验

- `cd web && bun run test`：**30 个 spec / 713 用例**全绿，基线不变（换了两条用例而非加用例，
  因此 `AGENTS.md` / `releasenotes` 的 713 与覆盖率数字无需改动）；`bun run build` 通过。
- 桌面外壳未受影响：这两处调用只发生在网页视图。

## M22 — 删除语义补齐：计算机与文件跟上（2026-11-03）

M21 只覆盖了本轮改过状态码的两个端点，但 `DELETE /api/computers/{id}`（先 `Get`，为空即 404
`computer_not_found`）与 `DELETE /api/files/{id}`（`service.Delete` 里 `Get` 不过即 `ErrNotFound`，
404 `file_not_found`）一直是同一语义——删不到就 404。于是「另一台设备已经删掉」在计算机与文件两屏
仍然会变成一句拒绝，而列表里那一行其实已经不在了。

### 1. 两个视图

- `ComputersView.confirmDeleteCard`：`computer_not_found` → 清掉 `pendingDeleteCard`、`loadComputers()`
  重拉、不写 `computersError`；其余错误照旧 `errorMessage(e.code) || e.message`。
- `FilesView.confirmDelete`：`file_not_found` → 清掉 `pendingDelete`、`load()` 重拉、不写 `error`；
  其余错误保留「行不动、原因就地」的原有行为。
- 结果：四屏（通道 / 调度 / 计算机 / 文件）对「删不到」的判定一致，判据仍是那一个机器码，未改
  `lib/api.js`。

### 2. 用例（713 → 716）

- `tests/files.spec.js`：`keeps the row when the delete is refused` 拆成两条——`file_not_found`
  归入「已消失」并断言重拉 + 行消失 + 无文案；`file_store_error` 断言行留下且显示本地化原因。
- `tests/round4.spec.js`：新增 `treats a computer the server cannot see as already gone`
  （`listComputers` 两次返回不同答案，断言重拉、卡片消失、无 `computer_not_found` 文案）。
- `tests/views.spec.js`：`ChannelsView` 补 `reports a delete refused for any other reason`
  （`forbidden` → 不重拉、显示文案、行还在）；`SchedulesView` 的已消失用例改为先选中该行，
  于是「清掉选中」这条分支也有人走——M21 换掉两条用例时，`ChannelsView` 的兜底分支因此掉出覆盖
  （语句 99.98%），本轮补回。

### 3. 校验

- `cd web && bun run test`：**30 个 spec / 716 用例**全绿。
- `cd web && bun run test:coverage`：语句/行 **100%**、分支 **98.52%**、函数 **99.76%**
  （10524 条语句、1698 个分支），回到 M21 之前的比例。
- `cd web && bun run build` 通过；`AGENTS.md`、`requirements.md`（4.2 新增「删除的幂等语义」）、
  两份 `releasenotes` 的 716 与覆盖率数字已同步。
- 桌面外壳未受影响：改动只落在网页视图与测试。

## M23 — 自动更新：双源选优 / 定时检查 / 平台匹配（2026-11-05）

原需求三点：按网络自动选 GitHub 或 Gitee、定时查 release 并在本地较旧时提示、
按本地操作系统挑 release 类型。澄清后定下：选源只看**可达性 + 延迟**（不采集位置）、
发现新版后由用户确认再**自动验签安装并重启**（保留手动下载）、Gitee 已有同名 release、
启动即查 + 每 24h 一次且可关自动检查 / 跳过版本。

### 1. 新增 Rust 模块 `src/upgrade/`

- `source.rs`：两源并发探测（`tokio::join!`，连接/整体超时 5s/6s）；Gitee 没有稳定的
  `latest/download` 别名，先经公开 release API 解出 `tag_name`（`valid_tag()` 只放行
  `[A-Za-z0-9._-]`）再拼 `releases/download/{tag}/latest.json`。`fastest()` 取延迟最低者、
  平局按声明顺序 GitHub 优先；`ordered_endpoints()` 给出「胜出 → 回落」供插件顺序 failover，
  两源全失败仍留 GitHub 静态清单。主机白名单 + HTTPS + 无 userinfo，重定向后的最终 URL 复查，
  清单资产还要求与来源同源（`matches_host`），杜绝「查 GitHub 却从别处下载」。
- `manifest.rs`：`ReleaseManifest` / `PlatformAsset` 解析（256 KiB 上限、版本必须可 semver）、
  `is_newer()` 用 `semver::Version` 剥 `v` 前缀且本地不可解析时**不**自动升级、
  `platform_key()` 把 `std::env::consts::OS|ARCH` 映射到 Tauri 平台键，
  `select_platform()` 缺键返回 `unsupported_platform`、签名空或 URL 越界返回 `manifest_invalid`。
- `mod.rs`：`UpgradeCode`（13 个机器码，serde 与 `as_str()` 有测试钉住一致）、
  `UpgradeState`（camelCase）、`decide()` / `apply()` 把结果折成状态的纯函数（失败时清掉旧版本
  详情）、`due()`（24h 到期、时钟回拨视为到期）、`should_announce()`（每版本一次、跳过不提醒）；
  `Upgrader` 负责启动延时 8s 首检 + `interval_at` 每 24h、`AtomicBool` 单飞、配置门控、
  持久化 `upgrade_last_checked`、后台通知，以及 `install()` 把探测得到的端点注入
  `UpdaterBuilder::endpoints()` 后 `check()` + `download_and_install()`，Windows 由插件退出、
  其余平台 `app.restart()`。

### 2. 接线

- `Cargo.toml` 加 `tauri-plugin-updater = "2"`（默认 rustls，与代理一致）与 `semver = "1"`；
  `lib.rs` 注册模块并以 `Builder::new().pubkey(upgrade::UPDATER_PUBKEY).build()` 挂插件，
  **公钥常量是运行时唯一真相**，`tauri.conf.json` 的 `plugins.updater.pubkey` 留空（M28 更正：
  仅源码里留空，release 构建时必须一并注入，否则 `tauri build` 报
  `Missing comment in public key`）；`capabilities/default.json` 不动——网页视图拿不到任何
  updater 命令。
- `config.rs` 三个 `#[serde(default)]` 字段；`proxy/mod.rs` 的 `ProxyState` 加
  `Option<Arc<Upgrader>>`，仅真实窗口才构造并启动定时器（无窗口路由器保持静默）；
  `proxy/shell.rs` 加三条 `/__shell/upgrade*` 路由、config 读写两个升级偏好，
  跳过版本字符串用 `valid_tag()` 过滤；4 处测试里的 `ProxyState` 字面量同步补 `upgrade: None`。
- `notify.rs` 抽 `upgrade_notice()` 纯函数（13 语 + `{v}` 替换可无窗口单测），
  `notify_upgrade()` 复用 `remember_link("/settings")` 与既有 `tap` → hash 跳转。
- 外壳文案放新表 `i18n/upgrade.rs`（13 语 × 13 key），`i18n::lookup()` 同时查 `copy` 与
  `upgrade` 两张表、`block_for()` chain 两份键，于是关于页的 `t(key)` 与英文回落语义不变；
  `shell.html` 关于卡片加状态行、来源、检查/升级/下载三个按钮。

### 3. 前端与发布

- `api.js` 三个新封装；`copy/upgrade-copy.js`（13 语 × 18 key）经 `withCopy()` 折进
  `settings` 命名空间，`copy-fallback.spec.js` 把它作为独立命名空间审计；
  `SettingsView.vue` 加更新卡片（版本/来源/检查时间/更新说明/进度/机器码错误、
  检查 / 升级 / 跳过 / 手动下载、自动检查开关），`Sidebar.vue` 加 `available` 时的单色横幅，
  `style.css` 末尾只加令牌化样式与 reduced-motion 关闭规则。
- `release.yml` 仅在 `TAURI_SIGNING_PRIVATE_KEY` 存在时才打开 `createUpdaterArtifacts`
  （本地构建零影响）、Linux 追加 `appimage`；`desktop/scripts/latest-json.mjs` 的
  `collect` 保留 Tauri 原始产物文件名（插件据此推断包类型）并内嵌签名，
  `manifest` 产出各自指向本源的 `latest.json` / `latest-gitee.json`；
  发布 job 追加 Gitee 镜像清单检查（失败不阻断）。

### 4. 用例与校验

- Rust：三个模块共 30 余条 inline 纯逻辑用例 + headless 路由用例（404 / 状态读取 /
  config 往返 / 非法跳过版本）。
- web：新增 `tests/upgrade.spec.js`（20 条，用真 `api.js` + stub fetch 钉住三条路由、
  各机器码文案、失败与无外壳路径、13 语折叠），用例 716 → 748、spec 30 → 31，
  覆盖率语句/行 **100%**、分支 **97.97%**、函数 **99.76%**（10981 语句、1774 分支）。
- `cargo check --all-targets` 通过；`bun run test` / `bun run test:coverage` 全绿。
  **本机 Windows 的 Rust 测试二进制仍因 Tauri 原生依赖入口缺失无法启动**
  （`STATUS_ENTRYPOINT_NOT_FOUND`），`cargo test --lib` 只完成编译，纯逻辑用例留给 CI（Linux）实跑。
- `latest-json.mjs collect|manifest` 用临时样本验证过双源 URL；`release.yml` 经 YAML 解析校验。
- 待外部配置（M25 起改为 secret 注入）：生成 minisign 密钥对，公钥写 secret `UPDATER_PUBKEY`
  （release 构建时由 `desktop/scripts/inject-updater-pubkey.mjs` 写入
  `src/upgrade/mod.rs` 的常量，源码恒为空），私钥/口令写 secrets
  `TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`；
  Gitee 镜像上传同样的 6 个下载并把 `latest-gitee.json` 重命名为 `latest.json`；签名已内嵌
  清单，不上传任何 `.sig` 或独立更新包。未完成时客户端自动降级为手动下载。

## M24 — 覆盖率收口：四项 100%（2026-11-05）

用户要求把 v8 覆盖率补到 100%。起点是 M23 的 31 spec / 748 用例（语句与行 100%、
分支 97.97%、函数 99.76%）。先用 `--coverage.reporter=json` 把每个未覆盖分支的
`branchMap.locations` 映射回源码片段，共定位 **36 个分支 + 1 个函数**，分三类处理。

### 1. 补测试（22 条用例，748 → 770）

- **disabled 按钮背后的守卫**：`tests/view-edges.spec.js` 新增
  `guards behind disabled controls` 组。这些按钮在会命中守卫的状态下本身就是
  disabled，`trigger('click')` 到不了处理函数，因此用 `wrapper.vm` 直接调用
  `<script setup>` 内部函数（已验证可访问）：ComputersView 的 4 个提前 return、
  单飞 `create()`、无机器码的 `refresh()` 失败；OrgView 空名提交；PersonaEditor
  未知选中 / 空 id 保存；SchedulesView 空目标 / 无选中历史 / 未知 ticket 状态
  / `v-model` 回写；ThreadView 无 `@` 令牌的 mention 列表与重复订阅时关闭旧流。
- **升级卡片防御臂**：`tests/upgrade.spec.js` 新增 `upgrade defensive arms` 组，
  覆盖空 URL 白名单、未知机器码、无版本号、并发检查/安装、空响应体、无 code 的
  错误、跳过无版本、config 写入被拒——全部仍走真 `api.js` + stub fetch。
- **三元 / setup 的不可达 arm**：`base-dialog.spec.js` spy
  `Element.prototype.querySelector` 制造「无可聚焦控件」以覆盖 `el || panel.value`；
  `components.spec.js` 补一次 light→dark 切换；`use-copy-node.spec.js` 用
  `vi.resetModules()` + 假 window 重新求值模块，覆盖 bootstrap 三元的两个 arm；
  `voice-recorder.spec.js` 用 `createSSRApp` + `renderToString` 在无 window 环境执行
  setup（jsdom 挂载需要 `window.ShadowRoot`，无法直接 stub）；`auth-store.spec.js`
  补 `permissions` getter 的数组分支。
- 顺带修正一处**假阳性**：`SchedulesView` 的 `enabled` 初始为 `false`，
  原有 `setValue(false)` 是 no-op；改为先 `true` 再 `false`，让 v-model handler 真跑。

### 2. 两处死代码清理（不改对外行为）

- `VoiceRecorder.vue`：`v-else` 里的 `recorder.state === 'recording' ? Square : Mic`
  恒为 `Mic`（recording 时走上面的 wave `v-if`），删除三元与 `Square` 导入，
  改为静态 `<Mic v-else />`。
- `auth-store.js`：login / register 在 try 与 catch 中都 `return`，使 `finally`
  之后的函数尾路径永远不可达（v8 记为 2 个分支）。改为单一出口：结果先赋给
  `result`，`finally` 之后统一 `return result`，返回契约与全部断言不变。

### 3. 结果与基线

- `bun run test`：**31 spec / 770 用例**全绿；`bun run build` 通过；lint 无新增告警。
- `bun run test:coverage`：语句 **100%**（10989）、行 **100%**（10956）、
  分支 **100%**（1804）、函数 **100%**（433）。**没有 exclude、没有 ignore 注释**。
- 同步更新 `AGENTS.md`（新增两条覆盖手法与「四项须保持 100%」硬约束）、
  `requirements.md`（第 36 条验收）、三份 `releasenotes` 的基线数字与
  「剩余缺口」表述；M23 的用例数由笔误 749 校正为 748。
- 桌面 Rust 侧不在本次范围（本机 Windows 测试二进制仍无法启动，纯逻辑用例留 CI 实跑）。

## M25 — 验签公钥改由 secret 注入（2026-11-06）

用户要求公钥不再手工写进源码，改用仓库 secret `UPDATER_PUBKEY`，在 release 编译时写入
`desktop/src-tauri/src/upgrade/mod.rs`。

- 新增 `desktop/scripts/inject-updater-pubkey.mjs`：读 `UPDATER_PUBKEY`（去空白后校验为
  单行 base64）与 `TAURI_SIGNING_PRIVATE_KEY`；前者精确替换 `mod.rs` 里的
  `pub const UPDATER_PUBKEY: &str = "…";`，后者才打开 `tauri.conf.json` 的
  `bundle.createUpdaterArtifacts`。经 `GITHUB_OUTPUT` 输出 `pubkey` / `enabled`，
  缺任一 secret 时给 notice/warning 而非让发布失败。源码常量恒为空，公钥不进仓库，
  本地构建不受影响。
- `release.yml`：把原 "Enable signed updater artifacts" 的内联 `node -e` 换成
  "Configure updater signing" step，注入两个 secret 并调用上述脚本；`id: updater`
  与 `enabled` 输出不变，Linux 追加 `appimage` 的逻辑不受影响。构建步骤仍单独把
  `TAURI_SIGNING_PRIVATE_KEY` / `_PASSWORD` 传给 `tauri build`。
- 文档同步：`AGENTS.md`（注入流程与硬约定）、`README.md` / `README_cn.md`
  （`gh secret set UPDATER_PUBKEY` 操作步骤）、`requirements.md` §7.3/§7.4、
  M23 的待外部配置条目、三份 `releasenotes`。
- 验证：`release.yml` 经 YAML 解析校验；注入脚本离线自测 6 个场景全绿——双 secret、
  幂等重注入、仅公钥、仅私钥、两者皆无、非法 `.pub` 文本必须失败且不动文件、
  带空白的合法公钥。

## M26 — 修 CI 的 unreachable 警告与签名私钥格式（2026-11-06）

Linux release 报两处：`src/upgrade/mod.rs:425` unreachable expression 警告，以及打包末尾
`failed to decode base64 key: Invalid padding` 直接失败。

### 1. `app.restart()` 是发散函数

Tauri v2 的 `AppHandle::restart()` 返回 `!`。原写法
`#[cfg(not(windows))] let result: Result<…> = app.restart(); … result` 让 Linux 上的
`result` 恒不可达。改为 `if cfg!(windows) { Ok(snapshot) } else { app.restart() }`：
`!` 直接协变为函数返回类型，后面再无语句；用 `cfg!` 而非 `#[cfg]` 还让两个分支在本机
Windows 编译期都被检查（CI 报的恰是非 Windows 分支）。
`cargo check --all-targets` 已无 warning。

### 2. 私钥 secret 必须是整个 `.key` 文件的 base64

查 tauri-cli `crates/tauri-cli/src/helpers/updater_signature.rs`：`secret_key()` 先对
`TAURI_SIGNING_PRIVATE_KEY` 整体 `STANDARD.decode()`，再把解码文本交给
`SecretKeyBox::from_string()`。因此该变量应放**整个 `.key` 文件的 base64**，明文两行文件、
路径或「只贴第二行」都会失败（用户遇到的是 `Invalid padding`）。

- 新增 `desktop/scripts/prepare-updater-secrets.mjs`：兼容明文文件（自动 base64 编码，
  保留 `untrusted comment` 头与末尾换行）、校验已是 base64 的值解码后确为 minisign 私钥、
  去掉口令里的 CR/LF；把规范化值与口令经 `GITHUB_ENV` 交给构建步骤并 `::add-mask::`。
  格式不对时在构建前 `::error::` 给出 `base64 -w0 … | gh secret set …` 命令，不再等
  4 分钟打包才失败。
- `release.yml` 的 Configure step 依次跑两个脚本；**删除 Build desktop app step 的同名
  step env**（step env 会覆盖 GITHUB_ENV 里的规范化值），改由 GITHUB_ENV 提供。
- 文档（README 中英 / AGENTS / release.yml 头注释）改成
  `base64 -w0 ~/.tauri/agentbuddy.key | gh secret set TAURI_SIGNING_PRIVATE_KEY`。

### 3. 验证

- `cargo check --all-targets` 通过、无 warning；`release.yml` 经 YAML 解析，确认
  Configure step 三个 secret、Build step 无同名 env。
- 新脚本离线 6 场景：明文→base64、已编码直传、路径必须失败且不导出、错误内容 base64
  必须失败、无密钥、CRLF 明文；连同口令清理与 `::add-mask::` 全绿。

## M27 — 复查实际密钥文件，纠正 M26 的私钥格式结论（2026-11-06）

只读复查 WSL2 `/home/lemonjia/.tauri/agentbuddy.key` 与 `.key.pub`（仅结构/权限，未输出
密钥内容）：

- 私钥 348 字节、`0600`；公钥 152 字节、`0644`；两者都是**单行 base64**、无 CRLF、
  无尾随换行；解码后各为两行 minisign 文本（`untrusted comment: … secret/public key`
  + base64 行）。
- 即 `tauri signer generate -w` 写出的文件本身已是 base64。**M26 里「secret 必须是整个
  `.key` 文件的 base64，用 `base64 -w0` 生成」是错误结论**，那样会二次编码。
- 正确值：`TAURI_SIGNING_PRIVATE_KEY` = `.key` 内容，`UPDATER_PUBKEY` = `.key.pub` 内容，
  都直接 `gh secret set NAME < file`（文件无尾随换行，避开网页粘贴带入的空格）。
  用户 CI 的 `Invalid padding` 更可能来自粘贴时的尾随空白或填错文件。

修正：`prepare-updater-secrets.mjs` 的 hint 改回 `gh secret set … < file`，校验加严为
「解码后必须是 comment 含 `secret key` 且第二行为 base64」，据此拒绝公钥 / 二次编码 /
截断值；明文分支同样要求 secret key 头。README 中英、AGENTS.md、release.yml 头注释
全部改为「直接用文件内容，不要再 base64」。离线自测覆盖单行 base64 私钥、明文两行、
公钥误填、二次编码、路径、无密钥、尾随空白与口令 CRLF。

## M28 — 公钥只注入常量、漏掉 tauri.conf.json（2026-11-06）

M27 修好私钥格式后，bundle 阶段又报
`failed to decode pubkey: failed to convert updater pubkey: Missing comment in public key`。

### 1. 根因

本机 `@tauri-apps/cli-win32-x64-msvc` 二进制里可提取到
`failed to decode base64 pubkey` / `failed to load updater pubkey` /
`failed to convert updater pubkey` / `Remember to set plugins > updater > pubkey` /
`The updater secret key … does not match the public key from plugins > updater > pubkey`。
tauri-cli `crates/tauri-cli/src/helpers/updater_signature.rs` 的 `pub_key()`：

```rust
let decoded_publick = decode_key(public_key).context("failed to decode base64 pubkey")?;
let pk_box = PublicKeyBox::from_string(&decoded_publick).context("failed to load updater pubkey")?;
let pk = pk_box.into_public_key().context("failed to convert updater pubkey")?;
```

`createUpdaterArtifacts = true` 时 CLI 读的是 **`tauri.conf.json` 的
`plugins.updater.pubkey`**：先 base64 解码成两行 minisign public key box 再解析，并与签名
私钥配对校验；它完全看不到运行时 `Builder::pubkey()` 注入的 Rust 常量。M25/M27 只把 secret
写进 `src/upgrade/mod.rs`，config 一直是 `""`：解码得空文本 →
`PublicKeyBox::from_string("")` → `Missing comment in public key`。所以即使私钥与公钥 secret
都填对，构建仍必挂。`tauri-plugin-updater::verify_signature()` 同样先 `base64_to_string()`
再 `PublicKey::decode()`，两个消费者要的正好是同一个值，无需转换。

### 2. 修正

- `inject-updater-pubkey.mjs` 把同一个 `UPDATER_PUBKEY` **同时**写入 `mod.rs` 常量与
  `tauri.conf.json` 的 `plugins.updater.pubkey`（两处在源码里仍恒为空）；有签名私钥却无
  公钥时直接 `::error::` fail，不再拖到打包阶段；`createUpdaterArtifacts` 仍只在签名时打开。
- 公钥格式前置校验：单行 base64，解码后必须是两行 public key box（首行
  `untrusted comment: … public key`、不含 `secret key`，第二行解码为 42 字节），据此拒绝
  裸 `RW…` 公钥行、明文两行文本、私钥、路径、二次编码值。
- 文档同步：`release.yml` 头注释、`mod.rs` / `lib.rs` 常量注释、README 中英、两份
  releasenotes、`requirements.md`；`AGENTS.md` 删掉「`plugins.updater.pubkey` 留空」
  这条错误约定、补上两处注入与格式约束；M23 历史条目加 M28 纠错指引。

### 3. 验证

- 离线自测在临时目录复刻 `desktop/src-tauri` 结构，40 条断言全绿：双 secret（两处注入、
  版本号/endpoints 保留、`createUpdaterArtifacts` 打开）、尾随空白、仅公钥、仅私钥失败且
  不改文件、裸公钥行 / 明文两行 / 二次编码 / 私钥 / 路径 / 乱码均失败、缺
  `plugins.updater` 失败、无 secret 时两处保持源码空值。
- `release.yml` 经 YAML 解析；`cargo check --all-targets` 通过、无 warning。

## M29 — 收敛 release assets（对照 v1.3.0 线上实际产物）

> 本轮之后，M23～M28 历史条目中关于 `createUpdaterArtifacts`、Linux
> `appimage`、「签名更新包 + `.sig`」的描述都是**当时的实现记录**，已被本节取代；
> 按实施记录惯例保留不改写。

### 1. 问题

v1.3.0 的 GitHub release 实际挂了 **18 个 assets**，并非文档口径的 6 个：
6 个用户下载、6 个多余更新包/签名（`agentbuddy.app.tar.gz(±.sig)`、
`agentbuddy_1.3.0_amd64.AppImage(±.sig)` 82MB、
`agentbuddy_1.3.0_x64_en-US.msi(±.sig)` 与用户版 msi **字节完全相同**）、
3 个 `updater-*.json` 中间文件、`latest.json`、`latest-gitee.json`、`SHA256SUMS`。
根因是 `release.yml` 的 `files: release-assets/*` 把 `collect` 的中间产物也一起发布，
且 `createUpdaterArtifacts` 让打包器额外生成了一套更新包。

### 2. 收敛

- `.github/workflows/release.yml`：删除签名时给 Linux 追加 `appimage` 的分支；
  三个 Package 步骤在签名开启时用 `bun run tauri signer sign --app-version V`
  直接给自己的 2 个下载签名；`collect` 输出到独立 `meta/` 并上传成
  `agentbuddy-meta-*` artifact，发布目录只收 `agentbuddy-assets-*`；
  `SHA256SUMS` 只对 `agentbuddy-*` 求和；新增 `verify` 步骤；
  `files:` 改 9 条显式白名单 + `fail_on_unmatched_files: true`；
  Gitee 镜像 checklist 改为「上传 6 个下载 + 重命名后的清单，无需 `.sig`」。
- `desktop/scripts/latest-json.mjs`：改为 `collect|manifest|verify` 三子命令。
  `collect` 归一化 `.sig`（兼容 base64 与明文 minisign box）后删除临时文件，
  按平台挑出可安装资产写入内部 meta；`manifest` 汇总出 `platforms`（3 键，指向
  deb / macOS app tarball / msi）与新增 `signatures`（6 项）；`verify` 断言恰好
  9 个文件、两份清单同源同版本、`SHA256SUMS` 只覆盖 6 个下载。
  `platforms` 的选型依据 `tauri-plugin-updater 2.14.1`：Windows 便携 zip 内是裸 exe
  会被当 NSIS，Linux Deb bundle type 走 `dpkg -i`，macOS 固定解包根为 `.app` 的 gz tar。
- `desktop/scripts/inject-updater-pubkey.mjs`：不再写 `bundle.createUpdaterArtifacts`，
  保留公钥双处注入与 `enabled`（现仅门禁显式签名）；
  `prepare-updater-secrets.mjs` 头注释说明两个 env 同时供 `tauri signer sign` 使用。
- `desktop/src-tauri/tauri.conf.json`：`bundle.targets` 去掉 `appimage`。
- Rust 生产逻辑零改动；`manifest.rs` 加一条用例钉住旧客户端忽略新增 `signatures` 字段。
- 文档同步：`README.md` / `README_cn.md`、`releasenotes.md` / `releasenotes_cn.md`、
  `requirements.md`（N7 / 验收 10、34 / 7.3 发布形态）、`AGENTS.md`（发布产物条目）、
  以及 `release.yml` 与两个 mjs 的头注释。

### 3. 验证

- 本地用一次性 minisign 密钥端到端跑通 `bun run tauri signer sign --app-version V`：
  `<asset>.sig` 落在下载旁边、内容为 base64(minisign box)、trusted comment 绑定版本，
  `collect` 正确归一化并删除临时 `.sig`；临时密钥与样本已清理。
- 新增 `web/tests/release-assets.spec.js`：以真实子进程跑 `collect|manifest|verify`
  的离线黑盒用例 15 条，覆盖正常 9 资产 / 三平台同源 URL / 6 项签名 / 无密钥降级，
  以及未知平台、部分签名、孤立 `.sig`、非法签名字节、路径穿越、重复平台、
  版本绑定不符、非法 semver、多余/缺失文件、残缺平台集、跨源 URL、篡改签名等异常路径。
- `release.yml` 经 Bun 内置 YAML 解析；三个 mjs 经 `node --check`；
  桌面端 `cargo test --no-run` 编译校验（本机 Windows 测试二进制仍因 Tauri 原生依赖
  `STATUS_ENTRYPOINT_NOT_FOUND` 无法启动，纯逻辑用例留 CI/Linux 实跑）；
  web 全量 32 spec / 785 用例通过，`test:coverage` 语句/行/分支/函数四项均 **100%**
  （新 spec 不 import `web/src`，不影响基线）。

## M30 — 安全加固：代理的归属边界与执行节点的逃逸面（2026-11-08）

对 Rust 外壳做一次定向审计，只看「一个恶意上游、一个手滑的设置会多拿到什么」。结论是六处，
全部在 `desktop/src-tauri` 内闭合，`agenthub` 与 `web/` 零改动。

### 1. 六处问题

1. **上游可以写外壳自己的 Cookie。** `rewrite_set_cookie` 只改属性、不看名字，因此一份
   `Set-Cookie: ab_proxy=…; Path=/` 会覆盖准入 Cookie（窗口随即被自己的代理拒之门外），
   而 `__Host-` / `__Secure-` 前缀被原样转发成一个浏览器必定拒绝、且不解释的 Cookie。
2. **`Location` 按字符串前缀判源。** `https://hub.example.com.evil.test/x` 与前缀
   `https://hub.example.com` 匹配，于是「别人的主机」被改写到环回源上；端口或 scheme 不同
   也一样误判。
3. **转发路径没有脏路径闸。** `req.uri().path()` 不归一化，`/api/../admin` 会带着 `..` 交给
   上游（或它前面的反向代理）去归一化，等于借用这个代理走出自己只该覆盖的前缀。
4. **外壳自己的响应既没禁缓存也没禁嗅探。** `/__shell/config` 会答「服务端地址、是否忽略证书、
   执行节点是否开启」；代理自造的 JSON 错误也没有 `nosniff`。
5. **白名单只拦 shell，不拦启动器。** `env`、`xargs`、`timeout`、`setsid`、`sudo`、`ssh`、
   `docker`、`make` 这类「运行别人」的程序一旦进白名单，等于把白名单整个作废
   （`env sh -c '…'`）；`.exe` 与大小写写法还是另一条绕过路径。
6. **根目录可以是文件系统根。** `Policy::new` 接受 `/`（或 `C:\`），此时「在根目录内」等于
   「整台机器」，而白名单条目还允许空白/控制字符。

### 2. 收口

- `proxy/forward.rs`
  - `rewrite_set_cookie` 改返回 `Option<String>`：名为 `ab_proxy`（大小写不敏感）、
    以 `__Host-` / `__Secure-` 为前缀、或无名者返回 `None`，`build_response` 直接跳过该条
    （既不转发，也不进 jar，因此也不会被持久化）。
  - `rewrite_location` 改为 **origin** 比对（`url::Url::origin()`：scheme + host + port），
    同源才改写，并保留 path / query / fragment；相对或不可解析的 `Location` 原样交给浏览器。
  - `upstream_json` 统一补 `Cache-Control: no-store` 与 `X-Content-Type-Options: nosniff`。
- `proxy/mod.rs`：新增 `path_is_unsafe`，`..` / `\` / `//` / `%2e` / `%2f` / `%5c` / `%00`
  任一命中即在 `dispatch` 里以 `400 invalid_target` 拒绝（复用既有机器码，不新增词条），
  归一化不再外包给上游。
- `proxy/shell.rs`：`handle()` 拆成 `route()` + `harden()`，**每个** `/__shell/*` 响应
  （含 404、外壳页面、bootstrap 的 303）统一带 `no-store` + `nosniff`，新增路由不会漏。
- `proxy/static_files.rs`：代理输出的 HTML（`index.html`、外壳页）与内嵌资源都带 `nosniff`。
- `executor/policy.rs`
  - 新增 `LAUNCHERS` 拒绝名单（`env` / `sudo` / `doas` / `su` / `xargs` / `timeout` / `setsid` /
    `nohup` / `nice` / `stdbuf` / `chroot` / `unshare` / `nsenter` / `script` / `watch` /
    `flock` / `ssh` / `sshpass` / `docker` / `podman` / `nerdctl` / `buildah` / `make` /
    `cmake` / `ninja` / `gdb` / `expect`）。
  - `SHELLS` 改为**词干**表，新增 `is_forbidden_name`（忽略大小写与一个 `.exe` 后缀），
    `Policy::new` 与**每次** `authorize` 都过这道判定——旧配置或手改 `config.json` 不放行。
  - 白名单条目含空白或控制字符一律拒绝；根目录 canonicalize 后 `parent().is_none()`
    （即 `/`、`C:\`）以 `root_unusable` 拒绝。
- 文档：`AGENTS.md`（桌面外壳：Cookie 归属 / 重定向按源 / 脏路径闸 / 响应头；执行节点拒绝名单）、
  `requirements.md`（F17.10、F17.11、F18.8～F18.11 与验收 37～41）。

### 3. 验证

- 新增桌面端用例 15 条，另扩写 1 条：`forward.rs` 里 Cookie 归属 3 条 + 重定向按源 3 条（含
  `hub.example.com.evil.test` / `@evil.test` / 端口 / scheme 四种伪装）+ OAuth 参数保留；
  `mod.rs` 里真实路径放行 1 条 + 脏路径 1 条 + `dispatch` 层 400 实测 1 条；`shell.rs` 里
  「每个响应都禁缓存禁嗅探」1 条；`static_files.rs` 里 `nosniff` 1 条；`policy.rs` 里启动器 2 条
  （构造拒绝 / 已存储仍拒）+ `.exe` 与大小写 1 条 + 文件系统根 1 条；白名单拒绝用例扩到
  含 `..\`、控制字符与空白。既有 「`session=abc; HttpOnly; SameSite=Lax; Path=/`」
  端到端断言仍通过，说明普通会话 Cookie 的重写没有被这次收口改坏。
- `web/` 零改动：没有新增错误码（脏路径复用 `invalid_target`，执行节点复用
  `command_not_allowed` / `root_unusable`），13 语文案与 `api-usage.spec.js` 白名单不受影响。
- 桌面端编译校验仍走 `cargo test --no-run`（本机 Windows 测试二进制同样因 Tauri 原生依赖
  无法启动，纯逻辑用例留 CI/Linux 实跑）。

## M31 — 覆盖率闸门收口：入口文件也计入（2026-11-08）

`web/src/main.js` 一直被 `vite.config.js` 的 `test.coverage.exclude` 挡在闸门外，报告里的
「100%」其实是「除入口之外的 `src` 100%」。这一轮把入口拉回闸门内，并删掉唯一的 exclude。

### 1. 问题

- `main.js` 里两处 `typeof window !== 'undefined' ? … : …` 是**测试便利**留下的守卫：该文件只由
  `index.html` 以 `<script type="module">` 加载，浏览器里恒有 `window`，两条 else 分支没有任何
  执行路径，分支覆盖永远到不了 100%——于是干脆被 exclude 掉，闸门因此不再覆盖「应用是否真能起来」。
- 这与 `AGENTS.md` 里「禁止用 exclude 绕过」的约定直接冲突：数字是绿的，但绿得没有意义。

### 2. 收口

- `src/main.js`：删掉两处 `typeof window` 守卫，直接
  `setLang(detectLang(window.location.search, window.localStorage))`；文件因此没有分支，
  可以被真实导入并跑到 100%。
- `vite.config.js`：移除 `test.coverage.exclude` 整条，`include` 仍是 `src/**/*.{js,vue}`。
- 新增 `tests/main-bootstrap.spec.js`（`@vitest-environment jsdom`）：`vi.resetModules()` + 再导入
  跑**真入口**，`fetch` 本地桩只回答 `/__shell/config`、`/api/auth/me`（401 `unauthenticated`）
  与 `/api/auth/config`。

### 3. 验证

- 3 条用例：`?lang=ar` → `<html lang=ar dir=rtl>`、`agentbuddy.lang` 落盘、语言推给
  `/__shell/config`、匿名访客被路由守卫送到 `/login`（登录表单真的渲染，不是空 `router-view`
  占位）；无 query 时用 storage 里的 `ja`；两者都没有时按 `navigator.language`；
  `?lang=xx` 这类未知码被 `detectLang` 丢弃后回落浏览器语言，不会半本地化启动。
- `bun run test:coverage`：33 spec / 788 用例全绿，语句/行/分支/函数四项 **100%**
  （11008 语句、1808 分支、433 函数），`main.js` 单独一行也是 100%，且配置里已无 exclude。
- `bun run build` 仍通过；`AGENTS.md` 的基线数字同步更新。

## M32 — 发布脚本纳入覆盖率闸门；图标编码器修真（2026-11-08）

`desktop/scripts/` 的五个脚本跑在三个 CI 主机与 release job 自己的文件上（版本戳、图标、
签名密钥、`latest.json`），但只有 `latest-json.mjs` 有用例，而且是 `web/tests` 里的黑盒
子进程跑法——v8 看不到它们，等于零覆盖率。本轮把它们拉进一个可测量的闸门。

### 1. 问题

1. **四个脚本零测试**：`stamp.mjs` / `make-icon.mjs` / `inject-updater-pubkey.mjs` /
   `prepare-updater-secrets.mjs` 写错一个字段、公钥少写一处、密钥没规范化，都要等到
   release 才暴露；而它们各自把目录写死在 `import.meta.url` 旁，测试也无从下手。
2. **图标编码器产出的是坏 PNG**：`deflateStored` 把 BFINAL 写在 bit 7（`last << 7`），
   zlib 流因此是「非最后块 + adler32 尾巴」，`inflateSync` 直接报
   `unexpected end of file`。容器看着是 PNG，IDAT 永远解不出来；受版本管理的
   `desktop/assets/app-icon.png` 也是同一份坏字节。
3. **web 的 vitest 混版本**：`vitest@2.1.9` + `@vitest/coverage-v8@2.1.8`，每次跑都打印
   "Running mixed versions is not supported"，数字不可信。
4. **`latest-json.mjs` 用法错误返回 0**：`run()` 走 `fail()` 只设 `exitCode`，`main` 却
   返回 0；`verify` 缺参数时进程退出码仍是 0。
5. **两处恒不可达的判定**：`assertSafeName` 的 `path.basename(name) !== name`（`SAFE_NAME`
   已排除 `/`、`\`）、`verifyManifest` 的「signature for unpublished asset」（前一条集合
   比较已经保证了名字集合相同）。它们永远为假，分支覆盖永远到不了 100%。

### 2. 收口

- **`desktop/` 自成一个 Vitest 工程**：`desktop/vitest.config.js` 的
  `coverage.include` 就是 `scripts/**/*.mjs`，与 `web/` 的 `src/**` 闸门互不相干；
  `desktop/package.json` 增加 `test` / `test:coverage`，`vitest` 与 `@vitest/coverage-v8`
  都锁 **2.1.9**（web 同步锁同版本）。
- **脚本改成可导入**（沿用 `latest-json.mjs` 已有的形态）：
  - 导出纯函数 + 一个**无参** `main()`，`process.argv` / `process.env` / `process.cwd()`
    一律走默认参数，测试可注入 `(tauriDir, argv)`、`{iconsDir, assetsDir}`、
    `{root, pubkey, signing, output}`、`{rawKey, rawPassword, envFile, output}`；
  - 失败**抛异常**，由 `main` 统一转成 `::error::` + 返回 1（CLI 再落到 `process.exitCode`）；
  - 末尾统一一句 `runAsEntry(import.meta.url, main)`。
- **新增 `scripts/lib/entry.mjs`**：`isMain(url, argv1)` + `runAsEntry(url, main, {exit})`。
  入口判定从「只有子进程能走到的三行」变成普通函数，`tests/entry.spec.js` 直接注入
  `exit` 桩读回退出码，两条分支（导入 / 是入口）都真实覆盖——**不用 `exclude`，也不用
  `/* v8 ignore */`**（验收 #36 明令禁止）。`main` 刻意不接参数：`runAsEntry` 若传 argv，
  每个脚本里就多出一个只有子进程才走得到的箭头函数体。
- **`make-icon.mjs` 修真**：stored block 头改为 `out.push(last)`（`BFINAL`(bit0) |
  `BTYPE=00`），并用修好的编码器重新生成 `desktop/assets/app-icon.png`（1024×1024，
  IDAT 可 inflate）。`writeIconSet({iconsDir, assetsDir})` 让测试渲染到临时目录。
- **`latest-json.mjs` 收尾**：`run()` 的用法错误改为 `throw`（此前 `main` 会返回 0）；
  平台表收敛为 `UPDATER_ASSET` 单一来源（`isPlatform()` 查它的键，删掉平行的 `PLATFORMS`
  集合与 `no updater asset rule` 死分支）；删掉上面第 5 条的两处恒假判定，并在注释里
  说明为什么原来那条比较已经足够；新增 `main(argv)` 包装与 `run` 导出。
- **用例搬迁**：`web/tests/release-assets.spec.js`（338 行黑盒子进程）升级为
  `desktop/tests/latest-json.spec.js`，改为**进程内**调用 `collect` / `manifest` / `verify`，
  场景不减（9 个资产、双镜像、未签名发布、版本绑定、重复签名、脏 URL、篡改签名、
  畸形 SHA256SUMS、缺失 `platforms`/`signatures` 等），并补齐到分支 100%。
  CLI 入口另由 `desktop/tests/cli.spec.js` 用真子进程钉住 argv / 退出码。
- **接线**：`Makefile` 新增 `desktop-scripts-test` / `desktop-scripts-coverage`，
  `make test` 串上；CI 新增 `scripts` job（ubuntu、bun、无需 Rust）。
- **文档**：`AGENTS.md`（新「发布脚本」小节 + 基线数字 + 命令）、`requirements.md`
  （N8 / N9 与验收 42 / 43）、`README.md` / `README_cn.md`（测试命令）。

### 3. 验证

- `cd desktop && bun run test:coverage`：**7 spec / 103 用例全绿**，语句/行/分支/函数
  **四项 100%**（862 语句、267 分支、50 函数），`scripts/lib/entry.mjs` 也在闸门内；
  配置里没有 `coverage.exclude`，脚本里没有 `/* v8 ignore */`。
- `cd web && bun run test:coverage`：**32 spec / 773 用例全绿**，四项 **100%**
  （10491 语句、1808 分支、433 函数），混版本告警消失。
- 图标回归：`tests/make-icon.spec.js` 用 `node:zlib` 的 `inflateSync` 解开 32 / 128 / 1024
  三档，逐行校验 filter 字节为 0，并校验每个块的 CRC 等于 `crc32(type+data)`；
  `desktop/assets/app-icon.png` 解出 4195328 字节，正好等于 `(1024*4+1)*1024`。
- `tests/cli.spec.js`：`stamp` / `latest-json` 缺参数 → 退出码 1 + `usage:`；两个签名脚本
  空环境 → `::notice::` + 退出码 0；非法密钥 → `::error::` + 退出码 1。

## M33 — 单实例：驻留托盘时再次启动唤回原窗口（2026-11-08）

`background` 默认开启，关窗只是 `hide()`，进程连同环回代理、SSE、会话一起留在托盘里。
此时再双击一次图标，Windows / Linux 会起**第二个进程**：第二个代理绑第二个随机端口、第二枚托盘图标、
一张停在连接页或空白的窗口——用户看到的是「应用被重启了」，而事实上桌面外壳没有单实例保护。

### 1. 问题

1. **重复进程**：`run()` 无条件构建新窗口、新代理、新托盘；`app_config_dir` 里的 `config.json` 被两个进程
   交替写，会话 Cookie 也被两边抢。
2. **不可判定的「已经退出了吗」**：靠「退出时删标记文件」判定会漏掉崩溃、任务管理器结束、断电，
   漏一次就永久多开。必需一条不依赖清理动作的判定。
3. **新依赖不可用**：`tauri-plugin-single-instance` 不在本机 crate 缓存里，加它要动 `Cargo.lock` 与三平台构建，
   而这件事实在不需要平台 API。

### 2. 收口

- **新增 `src-tauri/src/single.rs`**（零新依赖，只用 `std::net` / `std::fs` / 已有的 `rand` + `serde`）：
  - `claim(dir)`：首个进程 `TcpListener::bind("127.0.0.1:0")`（端口由内核挑），把
    `{pid, port, token}` 以 `OpenOptions::create_new`（**原子**，两个同时启动的进程只有一个能建成功）
    写进 `app_config_dir/instance.json`（unix 上 `mode(0o600)`）；再次启动读该文件、带 token 发一句
    `agentbuddy/1 show <token>`，收到 `ok` → `Claim::AlreadyRunning`。
  - `Instance::serve(raise)`：监听线程逐条处理握手，只有「三段、协议名与 token 全等」的请求才唤回窗口；
    行读取上限 256 字节、连接/读写超时 1s，本地随便一个程序弹不出窗口。`accept` 出错时歇 `150ms`，
    不让持续错误变成忙循环。
  - **记录不在退出时删除**：「没人应答的记录就是过期的」——崩溃、正常退出、任务管理器结束用同一条判定，
    代价只是下次启动多一次被拒的连接。空文件 / 非 JSON / `token` 为空或 `port` 为 0 的记录同样按过期处理
    （否则一次写到一半的崩溃会永久关掉单实例保护）。
  - **认领失败不阻止启动**：配置目录不可写、或连续三次争用失败时，退化为 `Instance::detached()`
    （无监听），只可能开出第二张窗口，绝不启动失败。
- **接线 `src/lib.rs`**：`setup()` 的**最前面**（配置、密钥库、托盘、代理之前）调用 `claim`——
  `AlreadyRunning` 直接 `std::process::exit(0)`，第二份不碰任何东西、不显示任何窗口；
  `Primary` 则 `serve` 一个只做 `unminimize` + `show` + `set_focus` 的闭包。
  因为发生在代理启动之前，被唤回的窗口保留原端口、原 Cookie、原页面。
- **无 UI 改动**：`background=false` 时关窗本来就退出进程，再启动自然是新实例，同一套逻辑不需要分支；
  托盘「退出」仍走 `app.exit(0)`（记录留在盘上，下次启动按过期接管）。

### 3. 验证

- `cd desktop/src-tauri && cargo check --all-targets`：通过，零告警。
- `single.rs` 新增 7 条用例（真 socket + 临时目录，不依赖 `AppHandle`）：
  `a_second_launch_raises_the_copy_that_is_already_running`（二次认领 → `AlreadyRunning`，
  首个进程被唤回**恰好一次**，记录未被改写）、`a_record_left_by_a_dead_process_is_taken_over`
  （端口无人监听 → 接管，pid 更新、token 换新）、`a_record_that_cannot_be_used_is_replaced`
  （空文件 / 非 JSON / 空 token 三态）、`only_a_holder_of_the_token_can_raise_the_window`
  （错 token / 缺 token / HTTP 请求 / 空行一律 `no` 且不唤回）、`a_request_names_the_protocol_the_action_and_the_token`
  （10 条畸形行的纯函数表，含 CRLF 与大小写）、`an_unusable_record_reads_as_no_record`、
  `a_directory_that_cannot_be_written_still_starts_the_app`（降级为无监听，`serve` 不 panic）。
- 本机（Windows）Tauri 测试二进制仍因 `STATUS_ENTRYPOINT_NOT_FOUND` 起不来（见 AGENTS.md），
  故把 `single.rs` 原样复制进一个临时 crate（只留 `serde` / `serde_json` / `rand`）跑了一遍：
  **7 条全绿**（1.03s），确认握手、接管与降级路径在真实 socket 上成立；CI 的 Linux job 跑同一份文件。

## M34 — 变更配置时闪现控制台窗口（bug fix，2026-11-08）

切换 light / dark 主题会闪一个黑色命令行窗口：切主题 = 保存设置，保存设置 = 收紧文件权限，
收紧权限 = 起 `icacls`。外壳是 GUI 子系统程序，自身没有控制台，Windows 于是给这个控制台程序
**新开一个控制台窗口**——它随 `icacls` 退出而消失，看起来就是「改个主题弹了一下命令窗口」。

### 1. 根因

- `ConfigStore::save()` → `session::write_private_file()` → `restrict_to_owner()`。后者的 Windows 实现
  用 `std::process::Command::new("icacls")` 收紧 ACL，只重定向了 stdio（`Stdio::null()`），
  **没有给 `CreateProcess` 任何「不要窗口」的标志**；stdio 重定向并不影响控制台的创建。
- 同一缺陷也埋在 `executor/spawn.rs`：执行节点的每条任务都把输出接进管道，却同样会让
  控制台程序弹窗——只是默认关闭、且要服务端下发任务才看得到，所以先被发现的是切主题。
- **只在打包版出现**：`main.rs` 的 `windows_subsystem = "windows"` 只在非 debug 生效；debug 构建
  仍带控制台，子进程会继承它，所以 `tauri dev` 看不到这个窗口。
- 因此修复点不在「主题」，而在「GUI 进程启动子进程」这一层。

### 2. 收口

- **新增 `src-tauri/src/console.rs`**（零新依赖）：`CREATE_NO_WINDOW = 0x0800_0000` 直接写出，
  不为一个标志引入 `windows-sys`；`hide(&mut std::process::Command)` 与
  `hide_async(&mut tokio::process::Command)` 各设一次 `creation_flags`（`std` 与 `tokio` 是两套
  `Command` 类型），非 Windows 为空操作，调用点因此没有 `cfg`。
- **接线两处**：`session.rs` 的 `icacls`（**只加标志**，参数、`Stdio::null()`、退出码日志与
  `eprintln` 行为一律不变），`executor/spawn.rs` 的 `Command::new(request.command.trim())`。
  输出本就只走 `Stdio::piped`，控制台从不参与，隐藏窗口不影响任何回执。
- **源码守卫**（`console.rs` 的用例）：`include_str!` 读 `session.rs` / `executor/spawn.rs`，
  每个 `Command::new(` 之后 400 字符内必须出现 `console::hide`。这类缺陷没有可断言的运行时痕迹
  （标志不对外暴露，闪窗只在有桌面的机器上肉眼可见），读源码是唯一能进 CI 的证明；
  另有一条用例钉住常量值，防止被误写成相邻的 `EXTENDED_STARTUPINFO_PRESENT`（0x0000_0800）。

### 3. 验证

- `cd desktop/src-tauri && cargo check --all-targets`：通过，零告警（含 `#[cfg(test)]` 目标）。
- 本机（Windows）Tauri 测试二进制同样起不来，故把 `console.rs` 连同两个被检查的源文件原样复制
  进一个临时 crate（只留 `tokio`/`process`）实跑：**2 条全绿**，确认常量值与源码守卫都成立；
  CI 的 Linux job 跑同一份文件（`hide` 在那里是空操作，守卫照样读文本）。
- 待实机复核（本地无桌面会话，未跑起打包后的窗口）：Windows 上切 light / dark 主题与执行节点
  跑一条命令时都不再出现控制台窗口，且 `config.json` 的 ACL 仍被收紧（`icacls` 的调用、参数与
  退出码分支均未改动，本项只是「窗口不再存在」）。

## M35 — Threads 单选 / 多选删除（2026-11-09）

列表此前只有「新建」：会话一旦建错或聊完，界面上没有任何删除入口。本轮补 F3.6，
只动 `web/`，外壳零改动（`/api` 前缀代理本就覆盖新增的 DELETE）。

### 1. 收口

- `api.js`：新增 `deleteThread(id)` → `DELETE /api/threads/{id}`（204 空体走 `del` 的
  「无 body 即 null」分支）；`api-usage.spec.js` 由 store 的引用接住，端点导出仍零例外。
- `workbench-store.js`：`deleteThreads(ids)` 用 `Promise.allSettled` 逐 id 删除、**只重拉一次**列表，
  返回首个真实拒绝码；`not_found` / `thread_not_found` 视为「已经没了」，一个 id 的
  404 不牵连同批其它 id（与 F19 文件的幂等语义一致）。裸状态码（`404` / `405` / `403` / `503`）
  翻译成 `not_found` / `method_not_allowed` / `forbidden` / `feature_unavailable` 再本地化；
  其中裸 `404` 是 mux 的「没有这条路由」，**不**当作已删除，避免点了删除却静默无事发生。
- `ThreadListView.vue`：每卡复选框 + 单卡删除按钮 + 全选 / 清除 / 计数，二次确认复用 `BaseDialog`；
  单数用既有 `deleteConfirm`，复数用带 `{count}` 的新文案。选中集是 `selectedIds` computed
  （与服务端最新列表求交），成功后按刷新结果裁剪、失败时保留未删掉的行以便重试；
  `deleting` 挡住重复提交，拒绝码走 `errors.js` 本地化后显示在页内 banner。
- `copy/thread-copy.js`：13 语各补 7 键（`deleteTitle` / `deleteSelected` /
  `deleteSelectedConfirm` / `selectAll` / `selectThread` / `selectedCount` / `clearSelection`）；
  取消 / 关闭 / 删除按钮复用 `shell-copy.js` 的既有键，不新增机器码。
- `style.css`：复选框 / 工具栏 / 选中态只用已有令牌，label 撑到 44px 触控目标，
  焦点环 2px + 2px offset，RTL 用 `inline-size` / `margin-inline-start`，无新增色值。

### 2. 服务端契约

删除是服务端动作，客户端不做乐观删除也不伪造本地状态：`DELETE /api/threads/{id}` 需 `tasks:write`，
成功 204、不存在或非本人 404 `not_found`（消息历史随外键级联）。契约已写入 `requirements.md` §4.1；
`agenthub` 已同步实现该端点（见其 `requirements.md` §13 / `task.md` M20），无数据库实例时回
503 `feature_unavailable`，客户端按裸状态码翻译后本地化显示。

### 3. 验证

- 新增 `tests/thread-delete.spec.js`（17 条）：单选 / 全选 / 取消 / 对话框自身 v-model 关闭 /
  标题缺省 / 空列表 / 后台刷新后选中集收敛 / 单个与批量删除 / 拒绝与 404 / 端点缺失 /
  重复提交防护 / 13 语键与中文渲染。`api.spec.js` 补 204 + 403，`workbench-store.spec.js` 补批量的
  全成功 / 三种已删除 / 首个拒绝 / 裸状态码 / message 与缺省码回退 / 空选集。
- `bun run test`：**34 spec / 803 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（11314 语句、1876 分支、448 函数），配置无 exclude、无 `v8 ignore`。
- `bun run build` 通过（只有既有的 chunk 体积提示）。

## M36 — Threads 详情页返回列表（F3.7，2026-11-09）

详情页此前没有页内返回出口：从通知深链 `/threads/42` 直达时，只能靠侧栏的 Threads 入口绕回。
本轮只动 `web/`，不改 API、外壳与桌面文案。

### 1. 收口

- `ThreadView.vue`：把内容包进 `.thread-page`，顶部恒显示 `<RouterLink to="/threads">`，
  标签取 `t('backToThreads')`，左箭头 `aria-hidden`；会话内容仍受 `v-if="thread"` 保护，
  因此加载中 / 读取失败 / 深链直达时都能返回。用站内链接而非 `history.back()`，目标确定，
  不依赖外部浏览历史。
- `copy/thread-copy.js`：13 语各补 `backToThreads`，`copy-fallback.spec.js` 自动守卫每语已译
  且不等于英文。
- `style.css`：`.thread-page` 撑满内容区，`.thread` 由固定 `height` 改为 `flex: 1`；
  返回链接复用 `.btn`、44px 触控目标、2px + 2px 焦点环，`ar` 下图标用 `scaleX(-1)` 翻转，
  无新增色值。

### 2. 用例与验证

- `tests/thread-delete.spec.js` 增 2 条：从 `/threads/1` 点返回到 `/threads`，13 语逐个切换时
  链接文案均本地化且 `ar` 下 `<html dir=rtl>`，中文下显示「返回会话」；`getThread` 未返回时
  `.thread` 不渲染而链接仍可点。语言切换用例放在该 spec 的统一 `unmount` 流程里，避免
  `views.spec.js` 里历史挂载的组件在 `document.body.innerHTML` 清空后被语言 ref 触发更新。
- `bun run test`：**34 spec / 805 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（11333 语句、1880 分支、448 函数、11298 行），配置无 exclude、无 `v8 ignore`。
- `bun run build` 通过（只有既有的 chunk 体积提示）。
- 文档同步：`README.md` / `README_cn.md`、`requirements.md`（F3.7 / 验收 46）、
  `AGENTS.md`（测试基线）。

## M37 — Threads 发送后即时回显（2026-11-10）

`POST /api/threads/{id}/messages` 已落库，但打开中的会话页要退出重进才看得到刚发的消息。
根因是 `GET /api/threads/{id}/events` 只在建连时回放一次历史、随后只跟随该快照里的任务：
新发的人类消息不会作为帧推送，而客户端把 POST 回执里的 `message` 丢掉了。

### 1. 收口

- `ThreadView.vue`：抽出 `appendMessage()`（按 `ID` 去重）供 SSE 两类帧与 POST 回执共用；
  `send()` 成功后先把回执消息上屏、清空草稿，再重连 SSE，让新回放把这次发送连带产生的
  任务纳入订阅范围，回放重复帧也不会出现两行。发送被拒时保留草稿、页内显示原因
  （`ApiError.message` 已由 `errors.js` 本地化），`sending` 由 `finally` 复位。
- 不改 API / 外壳 / 服务端：agenthub 的 POST 本就返回 `message`，环回代理按 `/api` 前缀覆盖。

### 2. 用例与验证

- `tests/view-edges.spec.js` 增 4 条：回执即时上屏且重连后回放不重复、空响应不炸、
  发送被拒保留草稿并显示原因、无 `message` 的异常对象也回落为文本。
- `bun run test`：**34 spec / 809 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（11354 语句、1886 分支、447 函数、11319 行），配置无 exclude、无 `v8 ignore`。
- `bun run build` 通过（只有既有的 chunk 体积提示）。
- 文档同步：`AGENTS.md`（测试基线）。

## M38 — Connectors 卡片 Actions 表单宽度溢出（bug fix，2026-11-10）

Connectors 页每张卡片里的 Action / Arguments / Run 挤在一条不换行的 `.row` 里，两个 `<input>`
又没写 `type`，因此匹配不到 `style.css` 的 `input[type='text']` 规则：各自保持浏览器固有宽度
（约 177px）且无法收缩。`grid-2` 卡片内容区只有 290–390px，实测行右边缘最多超出卡片
**102px**，Run 按钮同时被压到 22px。只动 `web/`，不改 API / 文案 / 外壳。

### 1. 收口

- `ConnectorCard.vue`：Actions 行由 `.row` 换成专用 `.connector-actions`，两个输入框补
  `type="text"`，走设计系统的边框 / 高度 / `width: 100%`；13 语文案与错误码均不改。
- `style.css`：`.connector-actions` 用 `flex-wrap: wrap`，输入框 `flex: 1 1 110px` +
  `min-width: 0` 允许收缩，按钮 `flex: none` 不被挤扁；空间不足时 Run 落到第二行，
  用逻辑属性 `margin-inline-start: auto` 对齐行尾、`ar` 下自动镜像。只用已有令牌，
  无新增色值。
- 宽卡片仍是单行紧凑布局；窄卡片换行后两个输入框各约 140px，按钮保持完整宽度。

### 2. 用例与验证

- `tests/style.spec.js` 增 2 条布局守卫：钉住 `flex-wrap` / `min-width: 0` / `flex: none`
  与组件里的 `.connector-actions`、`type="text"`；jsdom 无布局引擎，只守 CSS 契约。
- Chromium 真机实测 420 / 500 / 700 / 900 / 1100 / 1400px 六档宽度，另测 `ar` RTL 与德语
  `Ausführen` / 俄语 `Выполнить` 长按钮：修复前溢出 2–102px，修复后各档溢出均为 0
  且 `scrollWidth === clientWidth`。
- `bun run test`：**34 spec / 811 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（11354 语句、1887 分支、447 函数、11319 行），配置无 exclude、无 `v8 ignore`。
- `bun run build` 通过（只有既有的 chunk 体积提示）。
- 文档同步：`AGENTS.md`（测试基线 + 窄卡片布局约束）。

## M39 — Threads 详情页清理全部消息（2026-11-10）

会话页需要「清理对话框所有消息」且 **13 语全量文案**。客户端单独清本地列表会在重进时复活，
而 M36 的 `DELETE /api/threads/{id}` 会连线程一起删掉，因此两个仓库一起收口：
agentbuddy F3.8 ↔ agenthub `requirements.md` §14 / `task.md` M21。

### 1. 服务端（agenthub）

- 新增 `DELETE /api/threads/{id}/messages`（`tasks:write`）：`threads.Store.ClearMessages`
  先校验归属再按 owner 删除 `thread_messages`，线程 / 参与者 / 任务保留，成功 204 空体；
  他人 / 不存在 → 404 `not_found`，空会话重复清空仍 204。不改迁移 / 错误码 / 权限码。
- `Listeners()`、路由存活探针、`docs-content.js`（143 条、collaboration 25 条）、
  `docs-copy.js` 13 语 `epThreadClear`、两份生成 md 同步；Go 用例覆盖 204 / 404 /
  存储故障 / 无存储 / 幂等，另有 `DATABASE_URL` 门控的 GORM 用例。

### 2. 客户端（agentbuddy）

- `api.js` 新增 `clearThreadMessages(id)`；`workbench-store.js` 新增同名 action，把
  旧服务端 405 等裸状态码归一化为 `method_not_allowed` 等机器码，经 `errors.js` 本地化。
- `ThreadView.vue`：仅当有消息时显示「清空消息」，`BaseDialog` 二次确认；成功后清空本地
  行、显示会话空态并**重建 SSE**（旧流仍跟随删除前快照里的任务，会把消息灌回来）；失败
  保留全部消息并在弹窗内显示本地化原因；`clearing` 防重复提交、取消 / 关闭不发请求。
- `thread-copy.js` 13 语新增 `clearMessages` / `clearMessagesTitle` /
  `clearMessagesConfirm` / `messagesEmpty`；空态从误用的 `listEmpty` 换成 `messagesEmpty`。
  `style.css` 为 `.thread-clear` 补 44px 触控目标与焦点环，不新增色值。

### 3. 用例与验证

- `tests/api.spec.js`：封装 204 / 拒绝双路径；`workbench-store.spec.js`：action 成功 /
  裸状态码归一化 / 异常回落；`thread-delete.spec.js`：清空成功 + SSE 重建、取消 / X 关闭、
  服务端拒绝保留消息并本地化、飞行中防重复、13 语键齐全且中文渲染。
- `bun run test`：**34 spec / 835 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 /
  函数 **四项 100%**（11524 语句、1920 分支、455 函数、11489 行）；`bun run build` 通过。
- `go build ./...` / `go vet ./...` / `go test ./...` 全绿；agenthub `cd web && bun run test`
  460 用例全绿、`bun run build` 通过；`tests/docs_endpoints_test.go` 双向差集无漂移。
- 文档同步：`requirements.md`（F3.8 / §4.1 / 验收 47）、`task.md`、
  `AGENTS.md`（测试基线）、中英 README。

## M40 — 人格页「只读展示 + 编辑模式」（2026-11-10）

原 `PersonaEditor.vue` 一进页面就是可编辑表单：输入框里是原始值，操作员看不出这个 agent
**当前存了什么**，也容易在只想查看时改坏记录。改为两态：

### 1. 视图（`PersonaEditor.vue`）

- 默认**只读**：`READ_FIELDS` 一张表驱动六行（显示名称 / 头衔 / 角色 / MBTI / 指令 / 头像引用），
  与编辑表单同序、同标签；空值渲染 `—` 并挂 `.is-empty` 置灰（字段不隐藏，缺值本身是信息）。
  顶部只留一个按钮「编辑」，保存成功后的「已保存」提示也在此态显示。
- 「编辑」进入编辑态：原表单原样保留（含 MBTI 下拉、头像 `ref://` 输入），底部补「取消」：
  取消丢弃草稿、按当前记录重新载入并回到只读；`saving` 期间「取消」禁用，避免与飞行中的保存抢状态。
- 保存成功后自动回到只读并回显服务端规范化后的值；切换 agent 退出编辑态（草稿属于某一个 agent）。
- agent 选择器两种状态都在，属于导航而非人格字段。

### 2. 文案与样式

- `hub-copy.js` 13 语新增 `personaEdit` / `personaCancel`（`copy-fallback.spec.js` 逐语校验，
  不得与英文相同）。
- `style.css` 新增 `.persona-value`（13px / `line-height: 1.5` / `white-space: pre-wrap` 保留指令
  换行 / `overflow-wrap: anywhere` 防长头像引用顶出卡片）与 `.persona-value.is-empty`，
  只用既有令牌，不新增色值（单色守卫照过）。

### 3. 用例与验证

- `tests/views.spec.js`：新增「只读展示六行 + 单一 Edit 按钮 + 七条本地化标签」「空值占位条数」
  「取消丢弃草稿且不发 PUT」三条；原有 10 条字段 / 保存用例改为先点「编辑」，保存类断言改为
  保存后回到只读并回显存储值。
- `tests/view-edges.spec.js`：无选中时进入编辑态，「保存」保持 disabled；`cancelEdit` 无记录可
  重载也不抛错。
- `bun run test`：**34 spec / 856 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（11769 语句、2006 分支、466 函数、11734 行）。

## M41 — Threads 复选框只在「全选」后出现（2026-11-10）

列表此前每张卡片常驻一个复选框：什么都没选时，一屏卡片上仍挂满空框，既像「已可选」又
看不出选择模式是否开启。本轮收口 F3.6 的入口语义，只动 `web/`，API 与外壳零改动。

### 1. 视图（`ThreadListView.vue`）

- 新增 `selectMode`：默认 `false`，卡片上的 `.thread-check-label` 用 `v-if="selectMode"` 渲染，
  **未进入选择模式时列表里没有任何复选框**。
- 母框（`.thread-checkall input`）绑定 `:checked="selectMode"` + `:indeterminate="selectMode && !allSelected"`：
  勾上即把 `selected` 填成最新列表全部 id（每卡同时显示且均为选中态），取消即清空并退出模式；
  模式内逐卡取消时批次收窄，母框转为 indeterminate，方便「全选后排除几个再删」。
- `clearSelection()` 与「删除后选中集为空」两处一并关闭 `selectMode`，避免留下一排没人认领的空框。

### 2. 用例与验证

- `tests/thread-delete.spec.js`：默认态断言改为 `.thread-check` 数量为 0 且 `.thread-check-label`
  不存在，勾「全选」后为 3 且全选中、母框非 indeterminate；新增「先全选再逐卡取消」一条钉住
  批次收窄、母框 indeterminate、取消全选后复选框整体消失；其余用例改为先勾「全选」再取消
  不需要的卡片（批量删除仍走 `Promise.allSettled` 并发，重复提交用例改为按 3 个飞行中请求校验）。
- `bun run test`：**34 spec / 857 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（11778 语句、2009 分支、466 函数、11743 行）。

## M42 — Tasks 页清理全部 + 任务详情返回列表（2026-11-10）

F4.5 / F4.6。第一版「清理」只能在本机隐藏（agenthub 当时没有任何删除任务的通道，重启即复原），
随后按需求补齐了服务端契约（agenthub `requirements.md` §15 / `task.md` M22：
`DELETE /api/tasks` 删已结束记录、保留在途并回 `{deleted, kept}`），因此这里改成**真实删除**，
上一版的 `clearedTasks` / `visibleTasks` / localStorage 影子状态整套**删除**。

### 1. API 与 Store

- `lib/api.js`：新增 `clearTasks = () => del('/api/tasks')`（一次请求删集合，不是逐个删）。
- `lib/workbench-store.js`：`clearTasks()` 改成 async —— 调服务端 → **重读 `refreshTasks()`** →
  返回 `{deleted, kept}`；失败返回 `{code}`，其中 `405` 归一为 `feature_unavailable`
  （旧 agenthub 没这条路由，界面说「未开启」而不是打印 405），其余透传机器码。
  列表永远来自重读结果，不自认已空。
- 上一版的 `clearedTasks` 状态、`visibleTasks` getter、存储读写守卫与 200 条封顶全部移除：
  `TaskListView` / `WorkspaceView` 回到读原始 `tasks`。

### 2. 视图

- `TaskListView.vue`：页头在 `tasks.length > 0` 时给出 `.task-clear`（无任务时不渲染，空态仍是既有
  `listEmpty` / `listEmptyNote`）；`BaseDialog` 二次确认（`clearAllTitle` / `clearAllBody`），
  确认后 `clearing` 守卫 + 按钮 disabled 保证一次确认一个请求；成功才关弹窗、复位筛选到「全部」，
  失败则在弹窗内 `.banner-error` 显示本地化原因（同一弹窗即重试入口）；
  `kept > 0` 时页头 `.banner` 说明「{count} 个任务仍在进行，记录已保留」。
- `TaskTraceView.vue`：根节点换成 `.task-page`，顶部 `RouterLink to="/tasks"`（`.task-back`，
  `ArrowLeft` + `backToTasks`）**在加载中 / 加载失败 / 深链直达时都在**；不用 `history.back()`。
- `style.css`：新增 `.task-page` / `.task-back` / `.task-back-icon` / `.task-back:focus-visible` /
  `[dir='rtl'] .task-back-icon`（箭头翻转）/ `.task-clear`（44px 触控目标），只用既有令牌。
- `copy/task-copy.js`：13 语 `backToTasks` / `clearAll` / `clearAllTitle` / `clearAllBody` /
  `clearAllKept`（后四条按服务端语义重写）。

### 3. 用例与验证

- `tests/task-clear.spec.js`（12 条）：空列表不渲染入口；确认后发**一次** DELETE、按重读结果显示
  空态并隐藏入口；`{deleted:1,kept:1}` 时保留在途任务并显示「1 still running」横幅；
  取消 / X 关闭不发请求；`forbidden` 时弹窗不关、显示本地化原因、再点一次可成功（重试）；
  在途重复点击只调用一次（disabled 按钮的守卫用 `wrapper.vm.confirmClear()` 覆盖）；
  筛选态清理后复位；返回链接 13 语 + 加载中 / 加载失败可见性与跳转；中文渲染。
- `tests/workbench-store.spec.js`：`clearTasks` 五条（委托 + 重读、空响应计数归零、
  405 → `feature_unavailable`、机器码透传、无 code → `internal_error`）。
- `tests/api.spec.js`：`clearTasks` 打到 `/api/tasks` 且方法为 DELETE。
- `bun run test`：**35 spec / 887 用例全绿**；`bun run test:coverage`：语句 / 行 / 分支 / 函数
  **四项 100%**（12039 语句、2074 分支、475 函数、12004 行）；`bun run build` 通过。

## M43 — CI 验证留痕与公钥跨文件契约断言（2026-11-16）

第七轮评估 §8.3 / §9 的两条 agentbuddy 建议。只动「发布期脚本 + 工作流 + 实施记录」，
不改 `web/**`、Rust 源码与发布产物口径。

### 1. 「已验证」改为可追溯的 CI 证据

本机 `cargo` 仍无法运行（工具链所在卷被判定为不可信挂载），Rust 侧的编译与测试只能由 CI 的
Linux job 实跑。从本节起，实施记录直接给出可点击的运行与 job 直链，而不是「已验证」三个字：

| 证据 | 链接 | 结论 |
|---|---|---|
| ci #72（main） | https://github.com/ariacompute/agentbuddy/actions/runs/43601754081 | success |
| 提交 | `7187b5ed38b47c373d3e3c4a8194c68380ec38e6`（`docs(readme): update README files`） | — |
| desktop — cargo test（ubuntu-22.04） | https://github.com/ariacompute/agentbuddy/actions/runs/43601754081/job/132467790954 | 步骤 9 `Cargo test (Linux, with log)`、11 `Publish the desktop test summary`、12 `Upload the desktop test log` 全 success |
| desktop — cargo test（windows-latest） | https://github.com/ariacompute/agentbuddy/actions/runs/43601754081/job/132467790909 | 步骤 10 `Cargo test (Windows, compile only)` success（该平台无法启动原生测试入口，只编译） |
| desktop — user-journey E2E | https://github.com/ariacompute/agentbuddy/actions/runs/43601754081/job/132467790968 | 步骤 10 build / 11 isolation 单测 / 12 `Run the user journeys` / 13 `Publish the E2E summary` 全 success |
| desktop scripts — vitest | https://github.com/ariacompute/agentbuddy/actions/runs/43601754081/job/132467790976 | 步骤 5/6 success |
| web — vitest | https://github.com/ariacompute/agentbuddy/actions/runs/43601754081/job/132467790804 | 步骤 5/6 success |
| 稳定入口 | https://github.com/ariacompute/agentbuddy/actions/workflows/ci.yml | 之后每个提交的运行都在这里 |

- **不抄写 `running N tests` 的具体行数**：公开 API 不暴露 step summary 正文，可核对的结论是
  run/job 的 `success`、具体步骤名，以及 `desktop-test-log` artifact 与 run 页面上的 summary；
  要数字时点进 job 的 summary 或下载日志。
- 佐证运行（同为 success）：ci #71
  https://github.com/ariacompute/agentbuddy/actions/runs/43600592521（`7209b8b`）、ci #70
  https://github.com/ariacompute/agentbuddy/actions/runs/43599831790（`6a3880b`）、release v1.7.1
  https://github.com/ariacompute/agentbuddy/actions/runs/43600740060。
- `ci.yml` 的两处 summary 此后自带溯源字段：`### cargo test (Linux)` 与 `### desktop E2E`
  先写本次 run URL（含 attempt）、commit SHA 与 job 名，再贴原有的 `running N tests` /
  `test result:` 行与 `run.json` 内容；E2E 摘要仍是 `if: always()`，失败运行也留痕。
- 本机限制不变：第 552–553、810–811、996 行等历史条目里「本机无法运行测试二进制、留给 CI 实跑」
  是当时的记录，不因本节改写；本节只补充「CI 跑过什么、在哪里可查」。

### 2. 公钥跨文件契约的编译前断言

M25–M28 连修四次，根因是公钥要同时写进 `src/upgrade/mod.rs` 的 `UPDATER_PUBKEY` 常量与
`tauri.conf.json` 的 `plugins.updater.pubkey`，漏一处要到打包数分钟后才报
`Missing comment in public key`。M28 的教训（历史条目按惯例不改写）从本轮起由 CI 断言守住：

- 新增 `desktop/scripts/verify-updater-pubkey.mjs`：复用 `inject-updater-pubkey.mjs` 的
  `MOD_RS` / `CONF` / `DECL` / `isPublicKeyBox`（注入器补导出 `DECL`，读取时用第三个捕获组），
  导出 `readPubkeys({root})` / `verifyUpdaterPubkey({root, expectKey})` / `main(env, root)`，
  末尾只有一句 `runAsEntry(import.meta.url, main)`；失败 `::error::` + 退出码 1，
  错误消息只说明「哪个文件、哪种不一致」，不回显密钥。
- 校验项：常量声明存在、`plugins.updater.pubkey` 存在且 JSON 可解析、去首尾空白后**严格相等**、
  非空时必须是合法 minisign public key box、与期望模式相符。
- 三种期望模式：`ci.yml` 的 desktop 与 e2e 两个编译 job 未设 `EXPECT_UPDATER_PUBKEY`，
  要求**两处都为空**（密钥不得入库）；`release.yml` 在 `Configure updater signing` 之后、
  `Build desktop app` 之前调用同一脚本，`EXPECT_UPDATER_PUBKEY` 取
  `steps.updater.outputs.pubkey`——为 `true` 时要求两处非空、相同且格式合法，为 `false`
  （未配置密钥的无签名发布）时要求两处仍为空。
- 用例：`desktop/tests/verify-updater-pubkey.spec.js` 覆盖全空、同钥、单处被改（两个方向）、
  两处非空但不同、缺声明、缺 `plugins.updater`、坏 JSON、非字符串取值、非法公钥盒、
  期望模式不符、`main` 的 0/1 与默认 env/root、`GITHUB_STEP_SUMMARY` 有无；
  `cli.spec.js` 追加真子进程用例（仓库根退出 0、临时目录不一致退出 1 且 stderr 含 `::error::`）。

### 3. 验证

- `cd desktop && bun run test`：**9 spec / 133 用例全绿**；`bun run test:coverage`：
  语句 / 分支 / 函数 / 行 **四项 100%**（1015 语句、306 分支、56 函数、1015 行）。
- 仓库根 `node desktop/scripts/verify-updater-pubkey.mjs`：退出 0，打印
  `::notice::updater pubkey contract holds (both files empty; no key in the source tree)`。
- 本机宿主提示：Windows 工作区以 CRLF 检出脚本时，Vite 5.4.21 的 SSR 转换会把 `#!` 留在
  import 之后，带 shebang 的 4 个 spec 会误报 `SyntaxError: Invalid or unexpected token`；
  把工作区脚本规范为 LF 后全绿（`core.autocrlf=true` 下 git 不产生内容 diff），与本次逻辑无关，
  CI 的 Linux 检出本就是 LF。
- YAML 结构经手工核对：断言 step 在 `ci.yml` 两个编译 job 的编译步骤之前、
  `release.yml` 注入之后且 `tauri build` 之前。

## M44 — 目录分页与批量读取（跟进 agenthub `92af548`，2026-11-16）

agenthub 让 `GET /api/resources` 支持 `limit`（0..200，0=全量）/ `offset` 并回报 `total`，
`counts` / `health` 改成与 kind 过滤无关的全目录统计；同时新增
`POST /api/resources/batch`（≤100 id，按请求顺序去重）。客户端此前一次取全量目录、任务卡直接
印 `resourceId`，本轮把这两条通道接到界面上，**API 与外壳零改动**（`/api` 前缀本来就覆盖）。

### 1. API 封装

- `lib/api.js`：`listResources(kind, options)` 增 `q` / `namespace` / `status` / `limit` / `offset`。
  `limit: 0` **显式发送**（服务端语义是「全量」，是值不是省略）；`offset: 0` 省略（那就是默认值）。
- 新增 `batchGetResources(ids)` → `POST /api/resources/batch`。包装仍是薄壳：不本地过滤、不自行
  去重（服务端去重并保持请求顺序），空数组必然 400，由调用方守卫而不是在这里猜。

### 2. 目录屏（`OrgView.vue`）

- **一页一个窗口**：`pageSize` 25/50/100 + `pageIndex`，请求带 `limit`/`offset`；`applyPage()` 用
  服务端 `total`，老服务端不回 `total` 时回落为当页长度（那时当页就是全量）。
- **翻页条只说服务端说过的话**：范围按 `total` 与已回行数算（「1–25 of 137」），首/末页按钮
  disabled，两个处理函数自身也带守卫（点不到的守卫分支用 `wrapper.vm` 直接调用覆盖）。
- **kind 页签用 `counts`**：服务端在 kind 过滤之前算好，切到某一类时其他页签不会读成 0；
  **健康汇总条用 `health`**，同样是可见集合上的全量统计。
- **搜索走服务端 `q`**，250ms 防抖（一次按键不等于一次请求）；改筛选或页大小回第一页，
  卸载时清掉待发定时器，避免离开后再打一次。
- **技能册独立读**：`listResources('skill', { limit: 0 })`。目录是按页的混合集合，某一页没有技能
  不等于没有技能；本地再按 `kind` 过滤一次，老服务端忽略 `kind=` 时也不会把别的条目摆进技能栏。
- 建资源后重读「当前页 + 技能册」，列表永远来自服务端。

### 3. Tasks 列表批量解析

- `TaskListView` 把可见行的 `resourceId` 去重后**一次**批量读；服务端上限 100，超出部分保留原
  id。`missing`（不存在与不可见同一处理）与整个批量失败都回落显示 id，列表不因取名失败而崩。
- `TaskCard` 新增可选 `label`，未传入时行为与之前完全一致（工作台、会话侧栏里的卡片不受影响）。

### 4. 文案与样式

- `copy/org-copy.js` 新增 9 键 × 13 语：`kindAll` / `kindLabel` / `searchPlaceholder` /
  `healthSummary` / `paginationLabel` / `pagePrev` / `pageNext` / `pageSize` /
  `pageRange`（`{from}`–`{to}`–`{total}` 占位）。
- `style.css` 新增 `.org-search` / `.pager` / `.pager-range` / `.pager-size`：只用既有令牌
  （单色守卫照过），逻辑属性 + 44px 触控目标，窄卡片下换行不顶出。

### 5. 用例与验证

- `tests/api.spec.js`：分页参数编码（`q` 里空格编码、`limit: 0` 保留、`offset: 0` 省略）、
  批量 POST 的路径与 body。
- `tests/views.spec.js`：首屏窗口与「1–25 of 137」、前后翻页、首/末页守卫、kind 页签回第一页、
  页大小重置到第一页、搜索防抖（到时前不下发、300ms 后只下发一次）、卸载丢弃待发搜索、
  技能册独立读（含无 `capabilities` 的手册）、技能读失败不影响目录；Tasks 列表批量解析
  （去重、缺失回落原 id、100 上限、批量失败回落）。
- `tests/components.spec.js`：`TaskCard` 的 `label` 覆盖 `resourceId`。
- `tests/round4.spec.js`：建资源后的读取次数 2 → 4（页 + 技能册各一次），并钉住最后一次是
  `('skill', { limit: 0 })`。
- `cd web && bun run test`：**36 spec / 935 用例全绿**；`bun run test:coverage`：
  语句 / 分支 / 函数 / 行 **四项 100%**（12529 语句、2189 分支、487 函数、12494 行）。
- `cd desktop` 未改动：9 spec / 133 用例、四项 100%（1015 语句、306 分支、56 函数）不变。

## M45 — E2E 权威口径与任务列表取名兜底（第八轮评估 §9 第 2、3 条，2026-11-16）

第八轮评估点出两件事：桌面 E2E 的 13 个 spec 里只有 1 个能不靠 WebKitGTK/tauri-driver 真跑，
Windows 路线又是「best effort」，于是「绿」到底证明了什么取决于谁在跑；以及 `TaskListView` 的批量
取名失败时只回落成裸 id，跨页 id 连提示都没有。本轮只动 `desktop/e2e` 的判定与工作台的一个屏。

### 1. 桌面 E2E：Linux 权威，且 CI 不许静默跳过

- **判定抽成纯函数**（`harness/config.mjs`）：`desktopPlatformDecision(platform, env)` 给出
  `{allowed, authoritative, reason}`——Linux 恒授权且权威；其他平台默认 `allowed=false` 并给出
  `E2E_ALLOW_BEST_EFFORT=1` 的开启方式，显式开启后 `authoritative=false`（advisory）。
  `readE2eConfig(env, platform)` 把三个字段（`platform` / `authoritative` / `bestEffortAllowed`）
  连同 `requireDesktop`（`E2E_REQUIRE_DESKTOP`）一起交给后续步骤；平台参数默认 `process.platform`，
  测试可注入。`preflight` 在非权威且未开启时新增一条失败检查 `authoritative platform`，
  于是现有的「跳过并打印原因」路径自然生效。
- **跳过即失败**：`requireDesktopOrThrow(cfg, skipped, reason)` 在 `E2E_REQUIRE_DESKTOP=1` 且本次
  preflight 失败时抛错；orchestrator 在写完备忘（`run.json` 的 `status: skipped-desktop`）后调用它，
  于是 CI 的失败信息既有原因也有出口。`run.json` / `session.json` 现在都带
  `platform` / `authoritative` / `requireDesktop`。
- **CI**：`ci.yml` 的 e2e job 增加 `E2E_REQUIRE_DESKTOP: "1"`，注释与 summary 都写明「Linux 是权威
  结果，跳过即失败」。
- **顺手修掉一个真缺陷（`e2e/run.mjs`）**：Vitest 2.1.9 把 globalSetup 抛出的错误记为 *unhandled
  error* 而不是失败用例（`state.getUnhandledErrors()` 实测返回 `[]`），`run.mjs` 于是按
  「0 个失败用例」退出 **0**——上面那道闸门本来会被它吞掉。现在三项都算失败：失败用例数、
  unhandled error 数、以及「session 里 `requireDesktop` 为真而 `skipped` 也为真」。
- `desktop/e2e/README.md` 新增「Which platform's result counts」小节，环境变量表补
  `E2E_ALLOW_BEST_EFFORT` / `E2E_REQUIRE_DESKTOP`，验收标准改成 5 条（Linux 权威、Windows 需显式
  开启、CI 禁止静默跳过）；`AGENTS.md` 增一条硬性约定（判定必须在纯函数里，不得只活在
  orchestrator 的分支里）。

### 2. 任务列表：一次重试 + 13 语提示

- `TaskListView.vue`：`resolveNames()` 拆出 `lookupNames()`，失败后**立即再问一次**（不指数退避：
  最常见的失败是外壳与 agenthub 重连时的瞬时错误，重发一次就够）；两次都失败才把 `names` 清空并
  置 `namesStale`。`missing` 的 id 不重试——那是服务端的确定回答，再问只会得到同一个答案。
- 模板在筛选行下新增一行 `data-test="names-stale"` 的浅色提示 + 重试按钮（复用 13 语齐全的
  `shell.actionRetry`），点击再调 `resolveNames()`；成功即清标记。
- `copy/task-copy.js` 新增 `namesUnavailable` × 13 语（每语都不同，`copy-fallback.spec.js` 照过）。

### 3. 验证（本机 Windows，Node 起 Vitest）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **36 spec / 936 用例全绿** |
| `cd web && bun run test:coverage` | 语句 / 分支 / 函数 / 行 **四项 100%**（12566 语句、2194 分支、488 函数、12531 行） |
| `cd desktop && bun run test` | **10 spec / 145 用例全绿**（+1 spec / +12 用例） |
| `cd desktop && bun run test:coverage` | 四项 100%（1015 语句、306 分支、56 函数）——`scripts/**` 闸门未被新文件影响 |
| `cd desktop && node e2e/run.mjs`（默认） | 退出 **0**：1 spec / 9 用例真跑，13 个套件 skipped，原因写明「Windows 是 best-effort，设 `E2E_ALLOW_BEST_EFFORT=1`」 |
| `E2E_REQUIRE_DESKTOP=1 node e2e/run.mjs` | 退出 **1**，错误信息带完整 preflight 原因（闸门实测有效） |

- 新增用例：`desktop/tests/e2e-platform.spec.js`（12 条：Linux 权威、Windows 默认拒绝与开启、
  `E2E_REQUIRE_DESKTOP` 解析、`requireDesktopOrThrow` 的三条路径、preflight 的平台检查在
  三种配置下的出现与消失）；`web/tests/views.spec.js` 由 1 条「失败保留 id」拆成 2 条
  （重试成功 → 显示名字且无提示；两次失败 → 保留 id + 提示 + 手动重试后恢复）。
- 未验证：真 Linux 上的权威结果（本机无 `webkit2gtk-driver`/xvfb），本轮只钉住判定与退出码；
  CI 的 e2e job 实跑结果不在本机可见范围。

## M46 — 能力下发屏（F20，2026-11-26）

第 16 屏：把注册中心里的 MCP 服务与 Skill 手册绑定到某个智能体，并把服务端解析出的能力包作为一条
任务下发。取数口径与目录屏一致（`listResources(kind, { limit: 0 })`，列全部可见条目），写操作再受
`resources:write` 约束；桌面外壳与 agenthub 均零改动（全部落在既有 `/api` 前缀内）。

### 1. API 封装与合并规则

- `lib/api.js` 新增三个封装：`getResource(id)`、`getResourceDistribution(id)`、
  `pushResourceDistribution(id)`（POST 无 body）。
- `lib/bindings.js`（纯函数，不依赖 Vue）：`normalizeRefs`（去空/去重/保序）、`toggleRef`、
  `unresolvedRefs`、`bindingsOf`、`bindingsDiffer`、`withBindings`。
- **保存必须「先读再改」**：agenthub 的 `PUT /api/resources/{id}` 是整体替换，所以屏幕上先
  `GET` 完整 Entry，`withBindings` 只改 `kind_config.agent.mcp/skills`，其余字段（`persona` /
  `visibility` / `namespace` / `metadata` / `health` / `kind_config.agent` 的 card_url、
  credential_env、egress_allowlist 等）原样回传，不新增未知键（服务端 `DisallowUnknownFields`）。
- **`status` 回填**：空状态会被服务端解析成命名空间默认值（非自动审批即 `pending`），因此合并时取
  `entry.status || 'approved'`，避免把已批准的智能体打回待审。
- 空数组是「删除键」而不是写 `[]`——`kind_config` 按 union 序列化，「没有绑定」就是字段不存在。

### 2. 视图与接线

- `views/AbilitiesView.vue`：左列可搜索智能体（名称/健康圆点/已绑定数徽标/选中边条，本地过滤），
  右列三区块（绑定编辑 + 未解析 chip、能力包预览、下发结果）。
- 候选 MCP/Skill 各一次 `limit=0` 全量拉取并在屏幕内缓存；切换智能体只发
  `getResource` + `getResourceDistribution`。迟到的旧响应按 `selectedId` 丢弃。
- 已选但候选里没有的 id 保留在草稿里并渲染为虚线「未解析」chip，只能显式移除；下发不因
  `unresolved` / `missing` 禁用（服务端允许空包下发＝告知智能体能力已撤销）。
- 保存成功后以服务端返回值替换本地行与草稿，并**重新拉取** distribution。
- **「清空」的可用性改为草稿是否非空**（`hasDraft`），不再挂在 `dirty` 上：刚打开的记录没有改动，
  但操作者仍需要一键撤销全部能力；`saving` 与 `writeAllowed` 照旧参与禁用。
- 路由 `/abilities`（名字 `abilities`）+ 侧栏 `PackageCheck` 入口（`/org` 之后）；`navAbilities` 13 语。

### 3. 文案与样式

- `copy/abilities-copy.js` 13 语（含新增 `agentsNoMatch`：搜索无匹配不再与「没有智能体」共用文案）；
  `use-copy.js` 注册 `abilities` 命名空间，`copy-fallback.spec.js` 的 `NAMESPACES` 同步。
- 空态区分：加载失败 / 没有任何智能体（含登记提示）/ 搜索无匹配 / 没有候选 / 包为空 / 未选智能体。
- `style.css` 新增双列（左 300–320px、右自适应）、窄屏纵向堆叠、绑定列表滚动、未解析 chip 虚线、
  `pkg-fields` 标签值两列；只用既有单色令牌，逻辑属性 + `min-width: 0`。

### 4. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test`（Node 26 起 Vitest） | **38 spec / 1005 用例全绿**（+1 spec，能力屏 37 条） |
| `cd web && bun run test:coverage` | 语句 / 分支 / 函数 / 行 **四项 100%**（13069 语句、2361 分支、513 函数、13069 行） |
| `cd web && bun run build` | 通过，产出 `dist/index.html`（612 kB js / 37.7 kB css） |

- 新增用例：`tests/bindings.spec.js`（合并/去重/未解析边界）、`tests/abilities.spec.js`
  （目录取数、包预览、保存回传完整 Entry、未解析保留与移除、清空、403/503/无码回落、
  迟到响应丢弃、写权限禁用、直接调用守卫、保存/下发去重）；`api.spec.js` 三个封装、
  `copy-fallback.spec.js` 命名空间、`router.spec.js` 守卫、`components.spec.js` 侧栏计数同步。
- 真实服务端走通（本机 `127.0.0.1:3500` 的 agenthub）：`demo-agent` 绑定 `demo-mcp` + `demo-skill` →
  `PUT` 回 200 且 `status` 仍为 `approved`（未被打回 `pending`）→ `distribution` 解析出 1 个 MCP
  （`streamable-http` + `auth_schemes`）与 1 个 Skill（无触发词/工具，走可选字段分支）→ `POST distribution`
  返回 `task-e17e3b04202ef7e9`（`completed`，mock provider，`mcp=1 skills=1`）且 `GET /api/tasks/{id}` 为 200
  → 清空绑定后包重新为空、记录已恢复原状。
- 未验证：`screenshots/{en,zh}/08_Abilities.png` 需在有 `E2E_SERVER_URL` 的机器上跑
  `node desktop/e2e/shoot.mjs` 重新生成（`screenshots.spec.js` 的 ROUTES 已在 Organisation 之后
  插入 `/abilities`；M48 已补齐这两张图并按下标重排）。
- 观察到一次偶发：全量并发跑覆盖率时 `files.spec.js` 的拖拽上传用例偶发未触发（单独重跑 20 条
  全绿，随后全量重跑亦全绿），与本轮改动无关。

## M47 — 两端覆盖率闸门除抖（2026-11-26）

上一轮的「偶发」不是个例：带 `--coverage` 全量并跑时，随机有一两个用例红，且每次位置不同
（`thread-delete` 的卡片路由、`upgrade` 的两条 POST、`abilities` 的保存、`round4` 的知识库筛选、
`files` 的拖拽上传、`main-bootstrap` 的整包启动）。本轮只改测试与闸门配置，不动业务代码。

### 1. 定位

- 同一份代码**串行**（`--no-file-parallelism`）跑 1005 条全绿；不带覆盖率并跑连跑 3 轮也全绿；
  带覆盖率并跑在机器负载高时（`tests` 阶段从 42s 涨到 78s，`load average` 12+）才出现。
- 其中一次是明确的 **`Test timed out in 5000ms`**（`main-bootstrap` 要真启动整个应用）；
  其余是「动作的效果还没落地就断言」：`updateResource` 没被调用、路由仍是 `/`、录制的 `calls`
  里没有 POST、`uploadFile` 没触发。
- 结论：**默认 5s 预算 + 单次 `flushPromises`** 这两件事在插桩与高负载下都不成立，不是业务缺陷。

### 2. 改动

- `web/vite.config.js`：`testTimeout` / `hookTimeout` 20s，并注明原因（jsdom 整包 bootstrap 最慢，
  v8 插桩再翻倍）。
- `tests/main-bootstrap.spec.js`：`vi.waitFor` 显式 5s 预算（默认 1s 在插桩下不够）。
- 六处「点一下 + `flushPromises` + 断言效果」改为 `vi.waitFor(...)`（等效果，不等一拍）：
  `thread-delete`（路由）、`upgrade`（手动检查 / 自动检查开关 / 安装）、`round4`（知识库筛选）、
  `files`（拖拽上传）、`abilities`（保存调用）。JSON 断言先 `waitFor` 到对象存在再读 `body`。
- `desktop/tests/make-icon.spec.js`：**真缺陷在用例本身**。该用例调用 `main()` 把五个文件写进
  真实的 `src-tauri/icons/`，然后断言目录恰好 5 项；但 `tauri icon` 会在同一目录留下
  `android/`、`ios/`、`Square*Logo` 等 19 项，于是任何跑过 `bun run icons` 的机器上必红。
  现在改为断言五个文件都在（`arrayContaining`），并新增一条：「不属于自己的文件不得被动」——
  预置 `icon.png` / `Square44x44Logo.png` 后写入，二者内容原样保留。
- `AGENTS.md`：desktop 闸门计数改成实测值；新增两条约定（异步断言用 `vi.waitFor`；
  `make-icon` 用例只能断言「写下了什么」）；`desktop/` 依赖用 `bun install --frozen-lockfile` 装齐。

### 3. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && node node_modules/vitest/vitest.mjs run --coverage`（连跑 5 轮，最后两轮为改后） | **38 spec / 1005 用例全绿**，四项 **100%**（13069 语句、2361 分支、513 函数、13069 行），0 超时 |
| `cd desktop && node node_modules/vitest/vitest.mjs run --coverage` | **10 spec / 146 用例全绿**，四项 **100%**（965 语句、306 分支、56 函数、965 行） |
| 不带覆盖率并跑 3 轮 / 串行 1 轮 | 均 1005 条全绿（作为对照组） |

- 仍需注意：这台机器的 `load average` 会因外部任务飙到 12+，覆盖率全量约 20s；超时抬到 20s 后
  再没有出现「负载导致的红」。真正慢的用例（`main-bootstrap`）不值得再拆——它跑的是入口本身。

## M48 — 能力屏的桌面 E2E 与截图（2026-11-26）

M46 给截图 spec 追加了 `/abilities`，但 stub 没有 `GET /api/resources/{id}` 与 `/distribution`
两条路由，能力屏在桌面 journey 里其实一进就是错误态。本轮把 stub、契约与 journey 补齐，并真的
跑通了整套桌面 E2E（Linux 权威）。

### 1. stub 与契约

- `stub/fixtures.mjs`：`resource-1` 带上 `status: 'approved'` 与
  `kind_config.agent = {mcp:['connector-1'], skills:['resource-2'], card_url}`；mcp 条目补
  `transport` / `url` / `auth_schemes` / `tool_allowlist`，skill 补 `triggers` / `steps`——正是
  能力包要渲染的那些字段。任务工厂导出为 `makeTask`，路由要造任务时复用。
- `stub/routes.mjs`：新增 `GET /api/resources/{id}`、`GET /api/resources/{id}/distribution`
  （按绑定 id 逐个按「当初绑定的 kind」查找，查不到的进 `unresolved`，不静默丢弃）、
  `POST /api/resources/{id}/distribution`（非 agent 409、未知 404，成功则插一条
  `completed` 任务并回 `{id}`）。
- `PUT /api/resources/{id}` 从 `Object.assign` 改成**整体替换**，与 agenthub 一致：请求体没写的
  字段就是没了——这正是 `withBindings` 必须回填 `status` 的原因，契约用例把它钉死
  （省略 `status` 后服务端不会有 `approved`）。
- `stub-contract.spec.js`：新增两条用例（能力包解析 + 下发任务、PUT 整体替换语义），
  「16 屏挂载端点」标题同步。

### 2. journey

- `driver/selectors.mjs`：`COPIES` 增加 `abilities`，`ERROR_KEYS` 增加 `resource_not_found`，
  `NAV` 增加 `/abilities`。
- 新增 `specs/abilities.spec.js`（7 条）：列表与提示、能力包预览（1 MCP + 1 Skill、两个复选框
  都勾上）、解绑后保存（断言 PUT + 包重新拉取、只剩一张卡）、清空后保存（包为空、两个都是未勾）、
  下发并点开任务（链接里的 task id 与 `/tasks/{id}` 路由、任务页能读回）、503
  `feature_unavailable` 的下发失败、以及「绑定但解析不到」的虚线 chip 可见且可移除。
- **踩到的坑**：能力屏是缓存的——`navigateHash('/abilities')` 在已经停在该路由时不会产生
  `hashchange`，组件不重挂也不重读，于是上一个用例缓存的绑定把新种下的 `mcp_gone` 盖住了
  （截图里只剩 `connector-1`）。`open()` 改成先 `remount()`（离开再回来），与 README 里
  multi-view 的约定一致。
- **另一个坑**：`screenshots.spec.js` 拍完 zh 就结束，语言是持久化的、整个 suite 共用一个
  WebView，于是排在后面的 `workbench.spec.js` 全中文、按英文文案找元素全部超时。补 `afterAll`
  把语言复位到 `en`；截图标题改成 `${ROUTES.length}` 派生，避免与路由数漂移。

### 3. 验证

| 项 | 结果 |
| --- | --- |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | 11 条契约全绿（新增 2 条） |
| `node node_modules/vitest/vitest.mjs run --config e2e/vitest.config.js abilities` | 7 条能力屏 journey 全绿 |
| `node e2e/run.mjs`（stub 后端，真 `AgentBuddy` + `WebKitWebDriver`） | **15 spec / 126 用例全绿**，107s |
| `cargo build --features e2e-isolation` | 2m27s，产出 `target/debug/AgentBuddy`（首次构建） |

- 截图：本轮用真桌面客户端拍出能力屏的图（README 里那行链接至此才算指得着）。其余 30 张在本机
  重拍后与原图仅有渲染差异，已 `git checkout` 还原，避免把 30 个二进制文件的无意义 diff 混进来。
- 编号：能力屏最终落在**侧栏顺序**上的第 8 位，因此两张新图是 `08_Abilities.png` /
  `08_能力下发.png`，其后的通道…设置整体后移一位（09…16）。`screenshots.spec.js` 的 `ROUTES`
  也把 `/abilities` 挪到 `/org` 之后——文件名前缀由 `ROUTES` 下标派生，所以下一次拍摄会自然
  产出同一套编号；`README.md` / `README_cn.md` 的表格与 `desktop/e2e/README.md` 的路由顺序说明
  同步改过。
- 环境记录：本机 `DISPLAY=:0` 可直接跑，无需 `xvfb-run`；`tauri-driver` 与 `WebKitWebDriver` 已装。

## M49 — 第十二轮完整度收口（2026-11-26）

落实 `agentbuddy-completeness-round12.md` 的 §9 建议 1–5 与跨仓库建议 6。本轮不新增界面，
只把「覆盖率」「stub 契约」「真实 agenthub E2E」「测试隔离」从口头约定变成可失败的闸门。

### 1. 覆盖率真闸门

- `web/vite.config.js` 与 `desktop/vitest.config.js` 的 `test.coverage` 增加
  `thresholds: { statements: 100, branches: 100, functions: 100, lines: 100 }`。
  两处注释同步改成「配置里已钉住」，不再只靠口头声明；统计范围（web `src/**`、
  desktop `scripts/**/*.mjs`）与 exclude 策略不变。
- `AGENTS.md` 的 web / desktop 覆盖率口径补上 thresholds，并用实测值校正
  （web 分支 2360、desktop 149 用例）。

### 2. stub 与真实 agenthub 的错误契约

- 新增 `desktop/e2e/contract/error-contract.mjs`：`invalidKind` = 400 `invalid_kind`、
  `notFound` = 404 `not_found`，带 why 说明。
- `stub/routes.mjs` 的 distribution GET/POST 改为先查 id：不存在 → `not_found`；
  存在但非 agent → `invalid_kind`；成功分支不变。GET 侧不再把两种拒绝混成
  `404 resource_not_found`，POST 侧不再回 `409 bad_request`。
- `stub-contract.spec.js` 的 409 断言改成 400 `invalid_kind`，并同时断言 GET/POST 与
  未知 id 的 404 `not_found`、机器码。
- `driver/selectors.mjs` 的 `ERROR_KEYS` 补 `invalid_kind`，与 `web/src/lib/errors.js` 对齐。

### 3. 可执行的跨仓库对照清单

- 新增 `specs/cross-repo-contract.spec.js`（2 条）：不依赖 WebView，用
  `info.serverUrl` + `readE2eConfig().credentials` 直接 HTTP 登录；创建一条唯一 id 的
  skill，断言非 agent 的 GET/POST distribution 为 400 `invalid_kind`、未知 id 为
  404 `not_found`；stub 模式用 `/__e2e/reset` 复原 fixtures，live 模式
  `DELETE /api/resources/{id}` 删除自己的行。
- `harness/config.mjs`：`preflight` 在 `skipWebdriver`（即 `E2E_CONTRACT_ONLY=1`）时只检查
  server URL；live 再检查凭据与 `/healthz`，不再要求桌面二进制 / tauri-driver / 平台门禁。
  `orchestrator.mjs` 的跳过文案同步为 “contract specs only”。
- `desktop/tests/e2e-contract.spec.js` 新增静态守卫：stub 路由与两个契约 spec 必须引用
  `error-contract.mjs` 的 `invalidKind` / `notFound`；`desktop/tests/e2e-platform.spec.js`
  新增 2 条 contract-only preflight 用例（stub 不查桌面依赖；live 仍查凭据与可达性）。
- `desktop/e2e/README.md`：16 specs / 128 cases；`E2E_CONTRACT_ONLY` 语义、Case matrix、
  dual-mode、验收第 1/6 条同步；`README.md` / `README_cn.md` 补 `make e2e-contract-live`。

### 4. 真 agenthub 的 CI 契约 job

- `.github/workflows/ci.yml` 新增 `contract-live`：postgres:16 service；checkout
  `ariacompute/agenthub@main` 到 `agenthub/`；Go 1.27 构建 `cmd/agenthub-server`；
  bootstrap admin 与 `E2E_LIVE_EMAIL/PASSWORD` 同一组测试凭据；后台启动并轮询
  `/healthz`；`desktop` 下 `bun install --frozen-lockfile` 后以
  `E2E_BACKEND=live E2E_SERVER_URL=http://127.0.0.1:3500 E2E_CONTRACT_ONLY=1` 跑契约；
  始终发布 `run.json` 摘要、上传 artifacts、停止服务。
- `Makefile` 增加 `e2e-contract-live`，本地可用同一组环境变量复现，无需 WebDriver。

### 5. Rust 负向测试

- `upgrade/mod.rs`：新增 `install_refuses_before_downloading_without_a_key_or_a_window`，
  驱动 `install()` 在无公钥 / 无窗口时返回 `NotConfigured`，证明未验签不会开始下载。
- `upgrade/source.rs`：新增 2 条用 `PROBE_TIMEOUT` 作为失败镜像 `elapsed_ms` 的用例——
  超时镜像不参与 `fastest`、另一镜像仍胜出且 GitHub 静态 fallback 保留；两侧都超时则
  `fastest` 为 `None`、只剩静态 fallback。
- `single.rs`：新增 2 条——篡改 `instance.json` 的 token 后 `ask_to_show` 必须为 false 且
  raise 计数为 0；记录指向只回 `no` 的外来监听器时 `claim` 必须接管并发布自己的新记录。
  manifest 层已有的空签名 / 跨镜像 / 非 HTTPS 用例继续作为签名来源不匹配的负向覆盖。

### 6. 跨仓库测试隔离约定

- `AGENTS.md`（agentbuddy）与 `agenthub/AGENTS.md` 同时新增硬性约定：任何测试结束时必须
  复原文件 / 语言 / 主题 / 配置 / fixtures / WebView 路由 / 真实数据库行；stub 用 reset、
  live 用唯一 id + `afterAll` 删除；`t.Setenv` 自动复原、手写 `os.Setenv` 不会。两处都引用
  M28（审计链锚点污染）与 M48（截图 spec 留在中文）作为同类问题来源。

### 7. 验证

| 项 | 结果 |
| --- | --- |
| `web`：`node node_modules/vitest/vitest.mjs run --coverage` | **38 spec / 1005 用例全绿**，四项 **100%**（13069 语句、2360 分支、513 函数、13069 行），thresholds 通过 |
| `desktop`：`node node_modules/vitest/vitest.mjs run --coverage` | **10 spec / 149 用例全绿**，四项 **100%**（965 语句、306 分支、56 函数、965 行），thresholds 通过 |
| `make e2e-contract` | **16 spec / 128 用例中 13 条契约全绿**（stub-contract 11 + cross-repo 2），其余 115 条按 `E2E_CONTRACT_ONLY` 跳过 |
| live：本机 agenthub `127.0.0.1:3500` + `E2E_CONTRACT_ONLY=1` | **2 条跨仓库契约全绿**（stub-contract 与桌面 journey 按 live 规则跳过）；临时 skill 已删除 |
| `cargo test`（desktop/src-tauri） | **258 条全绿**，含新增 5 条负向用例 |
| CI YAML | 新增 `contract-live` job；文件头 jobs 说明同步为 5 个 |
| 文档 | `README.md` / `README_cn.md` / `requirements.md` / `desktop/e2e/README.md` / `AGENTS.md` 计数、错误码与验收条目已同步 |

- 本机 live 验证使用 `agenthub/.env` 的 bootstrap admin（未打印），写操作只有一条唯一 id 的
  skill，spec 的 `afterAll` 已删除；符合本轮新增的测试隔离约定。

## M50 — 错误码表全量同步与 duplicate 契约（2026-11-30）

跟进 agenthub `844bd39` 之后的线上码表，把客户端的错误码从「当初按接口描出来的表」改成
「服务端实际会发的码」。本轮不新增界面，改动集中在两张表、一条跨仓库契约与文档。

### 1. 漏 / 错 / 多

- 实测 agenthub：**124** 个 `httputil.Code` 常量或 `httputil.Code("…")` 字面量 + **3** 个只出现在
  `internal/a2a/jsonrpc.go` 的 `Msg*`（`invalid_request` / `parse_error` / `unsupported_operation`）
  = **127**；另有 **2** 个只在中间件里以裸 JSON 写出（`internal/middleware/ratelimit.go` 的
  `rate_limited`、`csrf.go` 的 `csrf_origin_mismatch`），正则扫常量时抓不到。
- 客户端原有 74 条：**漏 63、错 1、多 7**。
  - **错**：`resource_exists` —— 服务端 `internal/registry/registry.go:122` 的真名是
    `resource_already_exists`（HTTP 400，`writeDomainErr` 的 400 分支）。一直没人发现，是因为
    `errorMessage()` 对未登记的码**原样返回机器码**，界面只是显示得难看，没有任何断言会红。
  - **多**：`database_down` / `invalid_endpoint` / `registration_closed` / `resource_not_discoverable` /
    `threads_unavailable` 在 agenthub 的 238 个提交里 `git log -S` 都搜不到，且在 `web/src` 零引用，
    已删；`service_unavailable`（6 个测试文件里「后端不可用」的夹具）与 `thread_not_found`
    （`workbench-store.js` 的批量删除读作「已经没了」）保留为兼容别名，并在码表里注明服务端不发。

### 2. 补齐与结构

- 新增 63 条按界面上会遇到的场景分六组：账号与治理 19（含 `session_expired`、`account_locked`，
  `isAuthError` 早就认这两个码，表里却没有）、备份与恢复 16、目录与注册表 12、派发与 A2A 9
  （`no_resource_available` / `invalid_flow` / `a2a_remote_error` / `a2a_insufficient_scope` …）、
  适配器与连接器 6（`model_provider_malformed` / `model_provider_unauthorized` …）、执行环境 1
  （`sandbox_not_found`）。
- 62 条新文案键落在 `web/src/lib/copy/server-errors-copy.js`（13 语，一行一语，键序与分组一致），
  由 `withCopy` 折进 `errors`；`resource_already_exists` 复用既有 `resourceExists` 文案。
  `errors-copy.js` 的折叠从三层嵌套改成
  `[base, scheduler, sandbox, files, server].reduce(withCopy)`，避免第五层括号。
- 结果：`CODE_KEYS` **131** 条 = 127 服务端码 + 2 裸 JSON 中间件码 + 2 兼容别名，`errorsCopy.en`
  131 键，13 语键集完全一致。

### 3. 一条可执行的漂移守卫

- `desktop/e2e/contract/error-contract.mjs` 增 `duplicate` = 400 `resource_already_exists`；
  stub 的 `POST /api/resources` 对已存在 id 返回它。`desktop/tests/e2e-contract.spec.js` 的静态
  守卫把 `duplicate` 加进「表—stub—两份契约必须共同引用」的键集。
- `stub-contract.spec.js` 与 `cross-repo-contract.spec.js` 各加一条：stub 上 15 条，live 模式同一份
  断言（真 agenthub 已实测为 400 `resource_already_exists`）。
- 顺带修正 stub 的一处失真：`POST /api/resources` 以前忽略客户端给的 `id`，而 agenthub 会用
  （`registry.Create` 先按 id 查重）；现在 stub 也保留该 id，重复拒绝才有意义。
- 其余 62 个码没有逐条契约：能构造出来的拒绝只有 distribution 与重复创建两条，硬凑会变成自欺；
  码表本身由 `tests/errors.spec.js`（表↔文案）与 `tests/copy-fallback.spec.js`（13 语键集、
  非英语不得等于英语）守。

### 4. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **38 spec / 1005 用例全绿** |
| `cd web && bun run test:coverage` | 四项 **100%**，thresholds 通过 |
| `cd web && bun run build` | 成功（`dist` 655KB JS / 37.7KB CSS，仅体积提示） |
| `cd desktop && bun run test` | **10 spec / 149 用例全绿**（含 `e2e-contract.spec.js` 的 duplicate 键） |
| `make e2e-contract` | **15 条契约全绿**（stub-contract 12 + cross-repo 3），其余 115 条按 `E2E_CONTRACT_ONLY` 跳过 |
| live：干净库 `agentbuddy_contract` + `./bin/agenthub-server`（:3500） | **3 条跨仓库契约全绿**，含新的 duplicate 断言；库与进程已清理 |

- live 那轮用的 bootstrap admin 由 `AGENTHUB_BOOTSTRAP_ADMIN_*` 在空库上创建，口令只在本机命令里，
  未写进仓库；跑完 `pkill -x agenthub-server` + `DROP DATABASE agentbuddy_contract`，`pg_database`
  复查无 `agentbuddy%` 残留。
- 未改 `agent/`（Aria）：dsh 沙盒是 agent↔宿主边界，与客户端码表无关；也未改 Rust 外壳的
  `proxy_*` 码（`requirements.md` §4.2 已明确它们不进错误码表）。


## M51 — 桌面 E2E 支撑代码纳入 100% 覆盖门（2026-11-30）

`web/src` 与 `desktop/scripts` 两道门早已是四项 100%，但**桌面套件赖以运行的那一半**从没被统计过：
`desktop/e2e` 的 stub、error contract、harness、driver 共 2344 条语句，纳入 v8 后只有 **7.63%**。
本轮把它们按「进程内可测」收进 `desktop/vitest.config.js` 的门里，并顺手修了三处真问题。

### 1. 门怎么加

- `desktop/vitest.config.js` 的 `coverage.include` 从 `scripts/**/*.mjs` 扩到
  `['scripts/**/*.mjs', 'e2e/**/*.mjs']`，thresholds 仍钉四项 100。`e2e/specs/*.spec.js` 是测试
  本身，不入统计；`e2e/vitest.config.js` 保持 `coverage.enabled = false`——它驱动真二进制，在那里
  量既不是这些代码也不是应用。
- 新增 14 个 spec（`desktop/tests/e2e-*.spec.js`）：stub 状态/故障表/SSE、stub HTTP 全路由、
  WebDriver 客户端、selectors、helpers、session、lifecycle、report、config（补齐 preflight 与
  `readE2eConfig` 的默认分支）、Windows 分支（注入 `spawn` 与 `process.platform`）、context、
  proxy-client、orchestrator（globalSetup/teardown 全分支）、两个 launcher。
- 用真实 socket、真实短命子进程与真文件系统；只有测试环境拿不到的才注入：`fetch`（WebDriver、
  proxy 直连）、`spawn`/`spawnSync`（Windows taskkill、pkill）、`process.platform`。

### 2. 为可测性做的重构（行为不变）

- `stub/server.mjs` 抽出 `handle(state, req, res)` 并导出：空 `req.url`、延时期间客户端断开、
  响应已结束后抛错这三条分支用一个假 req/res 就能走到。
- 删掉三处由生产者保证、永远走不到的兜底（raw/JSON 分支里的 `status || 200`、
  `headers || {}`、`json === undefined ? {}`），以及 `waitForHttp` 之外一处多余的 `driver?.log`。
- `e2e/run.mjs` / `e2e/shoot.mjs` 改成「导出 `runE2E` / `runShoot` + 末尾
  `await runAsExit(import.meta.url, main)`」，`runAsExit` 在新的 `e2e/harness/entry.mjs` 里，
  注入 `exit` 与 `isMain` 后可测；`main` 不接参数，避免出现只有子进程才走到的箭头函数。
- 修 `lifecycle.mjs` 的 `instanceHandshake`：超时只 reject 不销毁 socket，会让调用方的
  `server.close()` 永远等一个不会结束的连接。现在先 `destroy()` 再 reject。

### 3. 验证

| 项 | 结果 |
| --- | --- |
| `cd desktop && bun run test` | **24 spec / 482 用例全绿**（新增 333 条） |
| `cd desktop && bun run test:coverage` | 四项 **100%**（3342 语句、1272 分支、254 函数），thresholds 通过 |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | **2 文件 / 15 用例全绿**，退出码 0（入口重构后仍可跑） |
| `cd web && bun run test:coverage` | 未改动，四项仍 100% |

### 4. Rust 侧（未达 100%，如实记录）

`cargo llvm-cov` 基线：**258 个测试通过，行覆盖 86.02%**（6093 行中欠 852 行）。缺口集中在
运行期胶水而非纯逻辑：`lib.rs` 的 `run()`/`main_window`（107 段）、`tray.rs`（132）、
`upgrade/mod.rs`（245，含 AppHandle 与网络）、`session.rs`（92，OS 凭据库）、`proxy/forward.rs`
（76）、`proxy/shell.rs`（75）。要推到 100% 必须先做两件事：给 `tauri` 加 `test` feature 并用
mock 运行时驱动 setup/菜单，以及把 `keyring` 与 updater 的网络收进可注入的 trait——这是独立
一轮的改造，不在本轮半途改动内核。本轮未提交任何 Rust 变更。

## M52 — stub 路由逐条探针与机器码闸门（2026-11-30）

stub 有 79 条路由，但没有任何一条断言保证「每条路由都有人打过」：契约 spec 只覆盖挂载时用到的
那批端点，其余（沙箱续租/释放、调度改删跑、工单取消/交回、通道删除/webhook、文件删除……）只靠
旅程里偶然的点击，某个端点悄悄退化成 404 也没人发现。本轮把「stub 对外承诺的路由」变成一张
可枚举、可逐条执行的表。

### 1. 一条路由一个探针

- 新增 `desktop/e2e/contract/route-probes.mjs`：79 条路由各一条探针，写方法、具体路径，以及
  该屏真正读取的状态与信封（`expect.keys` / `array` / `null`）；4 条 SSE 路由标 `stream`，
  2 条上传路由用 `form` 描述 multipart 字段。
- `probesByRoute(routeKeys)` 用 stub 自己的正则解析，按 `route()` 的**首个命中**语义匹配：漏探针
  记 `missing`，探针指不到任何路由记 `stale`。路由表顺序是有语义的（`GET /api/sandboxes/stats`
  也符合 `GET /api/sandboxes/{id}`），所以顺序被改坏会体现为 `missing` 而不是「碰巧还绿」。
- `specs/stub-contract.spec.js` 新增一条用例，把 79 条探针逐条打到真 socket，每条前
  `POST /__e2e/reset`，因此删除类探针不会污染后续。
- `desktop/tests/e2e-route-probes.spec.js`（无 socket）钉住三件事：真表与真路由一一对应、
  漏/悬空/方法不符/遮蔽各自的报告、每条探针都带断言。

### 2. 机器码不得越过码表

新增静态用例（`desktop/tests/e2e-contract.spec.js`）：把 `stub/routes.mjs` 的 `code('…')`、
`stub/scenarios.mjs` 的故障码与 `ERROR_CONTRACT` 的码全部取出，要求都在
`web/src/lib/errors.js` 的 `CODE_KEYS` 里。否则界面会掉到机器拼写，而旅程里断言「本地化文案」
实际断的是拼写——那是把 bug 写进断言。当前 21 个 stub 码 + 故障码全部命中（码表 131 条）。

### 3. 验证

| 项 | 结果 |
| --- | --- |
| `cd desktop && bun run test:coverage` | **25 spec / 488 用例全绿**，四项 **100%**（3476 语句、1282 分支、255 函数） |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | **2 文件 / 16 用例全绿**，退出码 0（新增的探针用例 589ms） |

未改动 `src-tauri` 与 `web/`；`AGENTS.md`、`desktop/e2e/README.md` 同步了数字与「加路由必须加探针」。

## M53 — Rust 覆盖率：先补真实转发路径，确认 100% 的结构性边界（2026-11-30）

接 M51 §4 的 Rust 基线（`cargo llvm-cov`：258 用例、行 85.97%）。本轮不碰 `src-tauri` 的运行期
装配，先把**能确定的纯逻辑与转发路径**补齐，并用实测确认「行覆盖 100%」在这套代码里到底卡在哪。

### 1. 补进去的测试

- `proxy/forward.rs` 新增 `mod forwarding`（11 条）：真 socket + axum 上游，跑完整的
  `forward()`——请求头剥离（Cookie / Origin / Referer / loopback Host、代理 token 不转发）、
  `identity` 编码、POST body 流式转发、`Set-Cookie` 改写与 `ab_proxy` 丢弃、`Location` 的
  origin 比对改写、非 UTF-8 头值跳过、不可达上游的机器码与 `no-store`/`nosniff`、
  32 MiB body 上限、TLS 豁免走第二个 client、 Cookie/Session 迁移的两个分支。
- `classify()` 拆出纯函数 `classify_reason(chain, is_timeout, is_connect)`：四种失败原因
  都能不依赖真 TLS 失败来判定；`classify()` 只剩取错链的一层包装。
- `config.rs` 增加可注入的失败 backend，覆盖 `ConfigError` 的三种显示、session 从文件迁移到
  credential store 的成功/失败、关闭执行节点时清除已存密钥、以及存储拒绝写密钥时把 key 留在
  owner-only 的 `config.json` 里。
- `proxy/auth.rs`：非 Bearer 头与二进制 Cookie 不得鉴权、`Auth::default()` 是新的实例、
  「同形状错 token」改为逐位取反（去掉测试里自己那条不可达的早退分支）。
- `console.rs` / `proxy/csp.rs` / `upgrade/manifest.rs`：非 Windows 的 no-op、不可构造的 CSP
  头值 fail-closed、`arm → armv7` 平台键。
- 第二轮补 `proxy/shell.rs`：一次性保存全部配置字段并核对裁剪/钳制、两条设置路由都拒绝
  不可用 policy、配置文件写不下去时报 `not_saved`、连接探测区分空地址 / 非法地址 / 拒连 /
  401（有应答即地址正确）。`proxy/mod.rs`：`ProxyError` 的两种显示与 jar 回放跳过空 cookie 段。

### 2. 实测结果与边界

| 项 | 结果 |
| --- | --- |
| `cd desktop/src-tauri && cargo test` | **285 用例全绿**（+27），无编译警告 |
| `cargo llvm-cov --summary-only` | 行 **88.55%**（6620 中欠 758，原 85.97%）；forward.rs 84.35% → **98.34%**，shell.rs 94.98% → 97.78%，config.rs 93.50% → 97.19%，console/csp/manifest 100% |

「行 100%」目前过不去的原因是结构性的，不是少写几条用例：

- `forward.rs` 剩 10 行：`invalid_target` / `unsupported_method` 在 hyper+reqwest 的同一套
  token 语法下不可达；`builder()` / `headers_mut()` / `header()` / `to_str()` 的失败兜底由生产者
  保证不可达；另有 3 行是测试里常驻 `tokio::spawn` 的收尾——**llvm-cov 把 `#[cfg(test)]` 代码
  也算进分母**。
- `static_files.rs` 的缺口是 `if !built() { skip; return; }` 的跳过分支与 `#[derive(RustEmbed)]`
  生成行。`session.rs` 的 Keyring 实现必须碰真 OS 凭据库才能执行；`tray.rs` / `lib.rs` 需要
  Tauri mock runtime 且 tray icon 仍要真桌面；`upgrade/mod.rs` 还要 updater 插件和网络。
- 若要硬推 100%，只能删防御分支、给 keyring/updater 加 trait、把 setup 从 `run()` 里抽出来并
  用 mock runtime 驱动，再为测试脚手架本身消除分支——这是数轮独立改造，且会把 GUI 装配层
  为了覆盖率改形。

### 3. 决策：采用 (B) 行阈值棘轮

已选 B：Rust 不追行 100%，改为 `cargo llvm-cov --summary-only --fail-under-lines 88` 的**闸门**
（当前 88.55%，留 0.55 点余量；没有 exclude / ignore，跌破即退出码 1）。阈值钉在 measured
baseline 之下而不是 90，是因为剩下 758 行几乎全是 tray / app setup / updater / keyring 与
派生代码，达到 90 就要先做那几轮生产结构改造——那恰恰是 B 要避免的。

- `Makefile` 新增 `desktop-coverage`（依赖 `icons` 与 `web-build`，保证测到的就是 CI 的构建形态）。
- CI desktop job 的 Linux 分支在 `cargo test` 之后装 `cargo-llvm-cov` 并跑同一条命令；
  `desktop-coverage.log` 的 `TOTAL` 行进 step summary，日志进 artifact。Windows 分支仍只编译。
- `AGENTS.md` / `README.md` 同步命令与口径；web / scripts / e2e 三道 v8 门继续四项 100%。

验证：`make desktop-coverage` 退出码 0（`TOTAL` 行 88.55%）；把阈值临时改成 99 后同一命令退出码 1
（确认是闸门而不是打印报告）；`ci.yml` 经 yaml 解析，desktop job 13 步新增的 coverage 步骤在
`cargo test` 之后、Windows 分支仍只编译。

棘轮规则：**只上调不下调**。补进新的可测路径后把 88 往上抬，而不是让不可达分支把阈值拉低。

## M54 — 连接探测不再受宿主环境代理影响（bug fix，2026-11-30）

Ubuntu 22.04 的 `cargo test` 里 `the_connection_probe_accepts_any_http_answer_from_healthz`
偶发拿到 `ok:false` / `unexpected`：用例起的是本地 TCP 桩，但 `reqwest` 默认读取宿主进程的
`HTTP(S)_PROXY` / `ALL_PROXY`。runner 上若没有可用的 `NO_PROXY`，探测与回环请求会被送去那台
代理，地址正确也被误判成传输失败。本机用
`env -u NO_PROXY -u no_proxy HTTP_PROXY=http://127.0.0.1:9 ...` 能稳定复现同一断言。

### 1. 生产客户端直连配置的服务端

- `proxy/shell.rs` 的 `test_connection` 显式 `.no_proxy()`：用户填的地址就是探测目标，
  401 等任意 HTTP 回答仍照旧视为可达。
- `proxy/forward.rs` 的 `build_client` 与 `executor/mod.rs` 的 `http_client` 同样加
  `.no_proxy()`，让探测、环回转发、执行节点轮询走同一条路径。
- `proxy/mod.rs` 新增源码守卫 `upstream_clients_ignore_environment_proxies`，三个生产客户端
  任何一个漏掉 `.no_proxy()` 都会在 Rust 测试里红。

### 2. 测试客户端也不吃宿主代理

- `proxy/mod.rs` 的测试统一走 `loopback_client()` / 基于它的 `get()`，`executor/jobs.rs` 的
  `client()` 也改成 `.no_proxy()` 的 client。这样整包套件在带代理、无 `NO_PROXY` 的 runner 上
  依然测的是自己的回环 socket，而不是宿主的代理配置。

### 3. 验证

| 项 | 结果 |
| --- | --- |
| 复现命令（修复前） | 目标用例 `ok` 为 `false`，与 CI 报告一致 |
| 同一命令（修复后） | 目标用例通过 |
| `cd desktop/src-tauri && cargo test` | **286 用例全绿**（新增 1 条源码守卫） |
| 显式设置 `HTTP(S)_PROXY` / `ALL_PROXY` 且清掉 `NO_PROXY` 后 `cargo test` | **286 用例全绿** |
| `cargo llvm-cov --summary-only --fail-under-lines 88` | 退出码 0，行 **88.59%**（6651 中欠 759） |

`README.md` / `README_cn.md`（连接能力与直连口径）、`requirements.md`（F1.2）、`AGENTS.md`（覆盖率实测值）同步更新。

## M55 — healthz 用例的 TCP 桩不再用 RST 盖掉响应（bug fix，2026-11-30）

M54 上线后 CI（run 46351197358，`d83815a`）仍是同一条断言失败，行号 1186 已对应带
`.no_proxy()` 的代码，证明残留原因不是宿主代理。`reqwest` 只有在**完整收到 HTTP 响应**
时才返回 `ok:true`；桩若带着未读的请求字节直接丢 socket，Linux 会发 RST，RST 可能抢在
401 之前到达客户端，于是 `send()` 报传输错误、`forward::classify` 给出 `unexpected`。
本机把桩改成「只连接、不回响应就关闭」后，探测结果正是 CI 里的
`{"ok":false,"reason":"unexpected"}`，与报错逐字一致。

### 1. 修正桩的关闭时序

- `proxy/shell.rs` 测试模块新增 `serve_healthz_once`：先逐字节读到 `\r\n\r\n`（与
  `proxy/mod.rs` 的 SSE 桩一致），再写 401 + `Content-Length: 0` + `Connection: close`，
  最后 `shutdown()` 写半边，不再留下未读请求。
- `the_connection_probe_accepts_any_http_answer_from_healthz` 改用该桩，并在断言里带上
  真实 JSON，后续若再失败能直接看到 `reason`。生产侧的 `test_connection` 语义不变。

### 2. 验证

| 项 | 结果 |
| --- | --- |
| 桩不回响应直接关闭（复现机制） | 探测输出 `{"code":"unexpected","ok":false,"reason":"unexpected"}` |
| `cd desktop/src-tauri && cargo test` | **286 用例全绿** |
| 显式设置 `HTTP(S)_PROXY` / `ALL_PROXY` 且清掉 `NO_PROXY` 后 `cargo test` | **286 用例全绿** |
| `cargo llvm-cov --summary-only --fail-under-lines 88` | 退出码 0，行 **88.60%**（6664 中欠 760） |

本机（WSL2 内核 6.18）没能靠调度把 RST 竞态压出来；修复依据是这个确定的失败签名、
桩的关闭时序，以及同一 crate 里 SSE 桩「先读请求再回响应」的既有写法。`AGENTS.md`
补了这条桩约束并同步覆盖率实测值。

## M56 — 完整度评估 §8 的 1–14 项修复

依据 `agentbuddy-completeness-assessment-v1.md` 的「8. 建议的修复优先级」逐条收口；
第 11 项的「等」按确认范围只做 P1-3 / P2-4 / P2-6，§3.1 的另外 5 个缺失功能本轮不做。

### 1. 改动

- **P1-1**：`PersonaAvatar` 改读规格字段 `avatar_ref`，`components.spec.js` / `bindings.spec.js`
  的 fixture 同步，并补「只有 `avatarUrl` 时不渲染图片」的负向用例。
- **P1-4**：`Upgrader::install()` 与 `check_now()` 共用 `busy` 的 `compare_exchange` + `BusyGuard`，
  抢不到返回 `UpgradeCode::Busy`；路由层沿用机器码映射，新增 inline 用例钉住 Busy 与 guard 释放。
- **P1-2**：`persist_session()` 写凭据库前用新增的 `persisted_cookies()` 过滤 `ab_proxy` /
  `__Host-` / `__Secure-` / 无名条目，响应侧的 `rewrite_set_cookie()` 行为不变。
- **P2-11 / P2-12**：`requirements.md` 的 e2e 条数改 16，`releasenotes*.md` 的
  10/146 → 25/488、180 → 286（后随本轮实测改 290）、15/126 → 16/131；最终计数再按实测回写。
- **P1-5**：`decide()` 仍是纯函数；`workbench-store.ingestTask()` 维护最近 60s 的公告时间戳
  并传入 `settings.recent`，摘要用例改走这一生产调用点，纯函数边界单独保留。
- **P1-6**：`voice.js` 拒绝路径翻转 `supported`，`VoiceRecorder` 在 `Unavailable + {ok:false}`
  时隐藏按钮并显示 `voiceDenied`；测试改驱动真实状态。
- **P2-1**：`LoginView` 成功后读 `route.query.next`，只接受单 `/` 开头、无 `//`、反斜杠与控制字符的站内路径。
- **P2-9**：保留 5 个 plumbing 白名单，改为在 `requirements.md` / `AGENTS.md` / release notes /
  `task.md` 写明「端点导出零例外」；守卫代码不动。
- **P2-10**：实测 `lib.rs` 已在插件初始化调用 `.pubkey(upgrade::UPDATER_PUBKEY)`，
  `install()` 的 `app.updater_builder()` 继承该 config；补源码守卫并纠正文档机制描述，不改运行时。
- **P2-13**：`ops` / `files` 纳入 `copy-fallback.spec.js`，补译 21 条与英文逐字相同的文案。
- **P1-3 / P2-4 / P2-6**：`AbilitiesView.save()` 在 PUT 前重读 Entry 且切换选中时放弃保存；
  `subscribeTaskEvents()` 逐帧推进 `seq`、掉线后按最后 seq 有界重连，`subscribeThreadEvents()`
  支持 `since`，`monitor` 把 `lastSeq` 留在任务对象上；`OrgView` 空页显示 `0–0 of {total}`。
- **P3-1**：Origin 回归用例去掉 Cookie，钉住「外来 Origin + 无 token → 403 `proxy_origin_refused`」。
- **§2.1**：4 条 chmod 用例改为 ENOTDIR 构造（目录位置放普通文件）与 `fs.rmSync` spy；
  `report.mjs` 的 `artifactPath()` 移入 try，保持「reporting never throws」。
- **§2.2**：Linux 下 `alive()` 改读 `/proc/<pid>/stat` 状态字段，`Z` / `X` 判为已消失；
  macOS 仍用 `kill(pid, 0)`，并补纯函数用例。

### 2. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **38 spec / 1046 用例全绿** |
| `cd web && bun run test:coverage` | 四项 **100%**（13258 语句、2410 分支、517 函数、13258 行） |
| `cd desktop && bun run test` | **25 spec / 488 用例全绿** |
| `cd desktop && bun run test:coverage` | 四项 **100%**（3478 语句、1282 分支、255 函数、3478 行） |
| `cd desktop/src-tauri && cargo test` | **290 用例全绿**（含 4 条本轮新增） |
| `cargo llvm-cov --summary-only --fail-under-lines 88` | 退出码 0，行 **88.74%** |
| `make e2e-contract` | 16 条契约全绿 |
| `make smoke` | 代理 / api.js / 通知链路真 socket + 真 axum 回归通过 |

本机 PID 1 是 systemd，会回收孤儿进程，因此 §2.2 的僵尸场景无法在本地复现；
用例的 stat 解析已用固定文本覆盖，`/proc` 路径的判据在代码与用例中均已钉住。

## M57 — §3.1 剩余 5 个缺失功能 + P3-7

在 M56 收口评估 §8 的 1–14 之后，补完 §3.1「完全缺失」里剩下的 5 条（F11.4 / F12.2 /
F12.3 / F14.4 / F15.2）与会话页未传 `:persona` 的 P3-7。服务端只增加 `Persona.knowledge_ref`
与委派时的知识注入，其余全部落在现有契约上，不新增 `/api` 路由、不新增权限码、不新增迁移。

### 1. 改动

- **F11.4 接管开关**：`ComputersView` 每张卡片增加「接管 / 释放」；激活时显示
  `computerTakeoverOn` 与 `computerTakeoverHint`（“UI only — the hub has no takeover channel
  yet”）。状态是视图内的 `Set`，不调用任何端点；新增 2 个 hub 文案键 × 13 语。
- **F12.2 会话内共享文件**：`ThreadView` 输入区加回形针与隐藏 file input，`uploadFile()`
  成功后以 `[[asset:<id>:<uri-encoded name>]]` 标记随 `postThreadMessage()` 持久化；
  `lib/thread-message.js` 解析标记，会话内渲染为 `/api/files/{id}/content` 下载链接。
  标记随消息落 `thread_messages.body`（agenthub 暂无 `thread_assets` 表），因此刷新、
  重连与换设备都能看到；空 2xx、上传失败、发消息失败三条异常路径分别本地化。
- **F12.3 浏览器动作消息**：`origin=browser`（或结构化 `BrowserAction`）渲染为动作卡，
  显示动作 / URL / 状态；非 JSON 正文回落为原文，JSON 缺少动作时同样回落，空正文显示 `—`。
- **F14.4 persona 知识绑定**：`PersonaEditor` 增加 `knowledge_ref` 读 / 写 / 保存；
  agenthub `registry.Persona` 增加同名字段（`omitempty`，normalize 时 trim/cap，整体为空归 nil），
  `handlePostThreadMessage` 在委派前按被提及 agent 的 `knowledge_ref` 读取 `knowledge` 片段，
  前置到**本次运行**的 prompt；会话里存的消息保持原文。语料不可读 / 为空时静默跳过，发送照常。
- **F15.2 建议可操作**：`SuggestionCard` 增加接受 / 编辑 / 驳回与 busy/accepted 态；接受把
  可编辑正文作为普通消息发出，编辑在卡内完成，驳回仅本次访问隐藏（服务端无驳回端点）。
  新增 10 个 thread 文案键 × 13 语。
- **P3-7 / F10.4**：会话消息把 `personaFor(msg)` 的**嵌套 persona**（而非 registry entry）
  传给 `PersonaAvatar`，`avatar_ref` 头像在会话中真正渲染。

### 2. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **39 spec / 1090 用例全绿**（新增 `thread-message.spec.js` 及组件/视图用例） |
| `cd web && bun run test:coverage` | 四项 **100%**（13680 语句、2532 分支、542 函数、13680 行） |
| `cd agenthub && go build ./...` | 通过 |
| `cd agenthub && go vet ./internal/handlers/ ./internal/registry/` | 通过 |
| `cd agenthub && go test ./internal/...` | 全部包通过（registry / handlers 含新增 knowledge_ref 与注入用例） |

桌面外壳与发布脚本未改动，M56 的 cargo / scripts / e2e 结果仍然适用。

## M58 — 完整度评估 v2「优先修复建议」1–6（2026-11-30）

v2 报告（评估对象 `58c2416`）的 6 条优先建议逐条落地。其中两条的判断与报告措辞不同，均以代码为准：
「线程侧 SSE 重放」在现有 agenthub 上不可实现（`handleThreadEventStream` 不读 `since`、
`threads.Message` 无 `Seq`），故改做退避重连 + 游标前向兼容并改正 F5.8 表述；「`/__shell/config`
字段级合并」外壳本来就是逐字段合并，真正的乱序覆盖在客户端（设置页每次提交全量快照），故改为
客户端写入串行化，并用 Rust 用例钉住外壳的合并语义。

### 1. 改动

- **N1（P1）审批卡文案**：`ApprovalCard` 的三个按钮改读 `useCopy('workspace')`（`approvalApprove` /
  `approvalReject` / `approvalView` 只在该表里），`approvalBody` 仍走 `task`。新增
  `web/tests/copy-keys.spec.js`：按文件里 `useCopy('ns')` 声明建立别名→命名空间映射，断言
  539 处字面量 `t('键')` 在所属命名空间的英文表里存在且非空；12 处非字面量调用以
  `文件::表达式` 精确白名单钉住。修复前该守卫正好报出三处缺口。
- **N10 六条 flaky E2E**：`connect.spec` 的无效地址/不可达改 `waitForSelectorText` 与文本轮询
  （不再在 tone 与文案之间读）、notify 读回前先等 `notifyEnabled===false`、语言用例去掉与导航
  抢时序的 `location.reload()`；`connectors.spec` 展开动作后等请求计数到位；`settings-i18n-theme.spec`
  改用 `section[data-settings='notify']`（`SettingsView` 相应加 `data-settings` 标记）。
- **N10 设置写入竞态**：`SettingsView.save()` 改为 promise 链排队——快照在控件变化时取好、按调用
  顺序落地，两次快速操作不会再让旧快照覆盖新值；`shell.rs` 补
  `a_partial_config_post_leaves_every_other_field_alone` 钉住逐字段合并。
- **N2 线程流**：`subscribeThreadEvents` 照 `subscribeTaskEvents` 重写（帧内 `seq`/`Seq` 游标、
  掉线 1s 后最多重连 3 次、`close()` 清定时器、两种入参形态都接受）；`ThreadView` 维护
  `threadSeq` 并在每次重新订阅时传入。服务端不发编号时游标恒为 0、行为与之前一致。
- **N4 stub 批量取名**：`POST /api/resources/batch`（按请求顺序去重、上限 100、未知 id 进
  `missing`）+ 一条路由探针 + in-process 四条断言（命中/缺失/空体/截断）。
- **N3 会话附件上限**：`ThreadView` 挂载时读 `listFiles().maxBytes`，`onAttachPicked` 在
  `uploadFile` 之前比对，超限只给本地化 `file_too_large`，一个字节都不发。
- **新特性 e2e（8 条）**：`fixtures` 增加一条 `origin=browser` 消息、一条带 `Suggestion` 的消息、
  以及 `agent-1` 的 `avatar_ref`；`threads.spec` 补动作卡 / 附件重载 / 头像 / 建议接受·编辑·驳回，
  `computers-schedules.spec` 补接管（并断言零写请求），`persona-knowledge-files.spec` 补
  `knowledge_ref` 保存后读回。
- **顺手修掉的门禁随机红**：`files.spec` 的两条上传失败断言改用 `vi.waitFor`（等效果而非一拍）；
  `e2e-stub-http.spec` 的消息条数改成相对计数。
- 文档：`requirements.md` 的 F5.8 表述与 F19.4 双路径、四条特性行标注桌面旅程；`AGENTS.md`
  加「文案键守卫」并把 web/desktop 的用例与语句数更新；`releasenotes(=_cn)` 补 fix 段落。

### 2. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **40 spec / 1102 用例全绿** |
| `cd web && bun run test:coverage` | 四项 **100%**（13754 语句、2561 分支、546 函数、13754 行） |
| `cd desktop && bun run test` | **25 spec / 490 用例全绿** |
| `cd desktop && bun run test:coverage` | 四项 **100%**（3517 语句、1292 分支、255 函数、3517 行） |
| `cd desktop/src-tauri && cargo test` | **291 用例全绿**（含新增的 config 字段级合并用例） |
| `E2E_CONTRACT_ONLY=1 bun run test:e2e` | 16 条契约全绿（stub 13 条含 80 条路由探针 + cross-repo 3 条） |
| `make e2e`（Linux 权威路径，连续 3 次） | 每次 **16 spec / 139 用例全绿**（`run.json` 记 `platform: linux`，未出现 `authoritative platform` 失败项） |

对比：v2 报告记录完整 E2E 七次运行六次红、131 条用例；本轮 139 条用例连续三次全绿。

## M59 — 完整度评估 v3「8. 建议」1/2/3/4/6/9（2026-11-30）

v3 报告（评估对象 `5ef78ad`）的 §8 共 9 条建议，本轮做 1/2/3/4/6/9：第 5 条（Windows 清场执行证据）
与第 8 条（CI 连跑三次）不在范围内；**第 7 条（formatter 门禁）按用户要求取消**，不引入 Prettier。
报告里两条 P3 版式问题（`SettingsView.vue` / `threads.spec.js` 的合并行）因此保持原样。

### 1. 改动

- **P1-1 SSE 重连泄漏**：`subscribeThreadEvents` / `subscribeTaskEvents` 各加 `dropSource()`：
  `connect()` 开头与 `onerror` 第一句都关掉上一条 `EventSource`，`close()` 也走它。浏览器对网络级
  断连会自动重连，此前显式重连叠加自动重连 → 每掉线一次多一条永不停歇的连接，服务端按连接数
  重放整份历史。`web/tests/api.spec.js` 新增两条：连续三次掉线后只有一条 source 开着、`close()`
  后全部关闭；另有一条「`close()` 抛错也不影响」覆盖防御分支。
- **P2-1/P2-2/P2-4 三条 E2E 竞态**：`thread-browser-action` 改 `waitForSelectorText(…, 'click')`
  （WebDriver 的元素文本首帧返回空串）；`thread-attach` 的 `location.reload()` 之后先等
  `#/threads/thread-1` 与 `.composer` 再找下载链接；`knowledge-filter` 计数前等 `article.card`
  （`open()` 的 `.card` 会被侧栏 `section.card` 与 loading 态 `.empty` 提前满足）。
- **P2-3 harness 进程泄漏**：`spawnProcess` 在 POSIX 默认 `detached`（子进程自成组长）；
  `stopProcess` 先打 `-pid`、失败再退化到直接子进程，宽限期后的 `SIGKILL` 同样打整组；
  `lifecycle.mjs` 新增并导出 `portIsFree` / `releasePort`，`orchestrator.mjs` 删掉本地实现，
  teardown 在 `stopAllProcesses()` 之后用 `releasePort(4445, { reap: killStaleDrivers })` 自检，
  结果写 `events.jsonl`（`teardown-port`）与 `run.json`（`nativeDriverPortReleased`），仍被占用只告警。
  `E2E_DRIVER_URL` 存在（driver 由外部管理）时不检查。
- **P2-5 文档漂移**：`desktop/e2e/README.md` 两处 `131` → `139`，并把清场段落改成「组杀 + 端口自检」。
- **P3-2 copy-keys 守卫**：别名正则接受 `const` / `let` / `var`（`let { t } = useCopy(...)` 不再让整份
  文件被静默跳过）；新增 `DYNAMIC_KEYS` 表，12 个非字面量站点逐一声明它能产出的键并到所属命名空间
  解析，`lib/errors.js` 的键由 `CODE_KEYS` 的取值派生；再加一条「表与站点一一对应」与一条正则自测。
- **P3-3/P3-4 附件上限**：新增 `web/src/lib/files-limit.js`（正数缓存 + 单飞 + `resetFilesLimit`，
  0 与失败永不缓存）；`FilesView.load()` 读到列表后回填，`ThreadView` 改由 `filesLimit()` 取上限，
  并在 `onAttachPicked()` 里 `maxBytes <= 0` 时再确认一次——选附件早于挂载读取不再按 0 放行。
  新 `web/tests/files-limit.spec.js` 覆盖缓存命中、单飞、失败不缓存、无上限字段与 reset；
  `views.spec.js` 补「挂载读取失败后选文件仍被本地拦下」，两个 spec 的 `beforeEach` 加 `resetFilesLimit()`。
- 文档：`AGENTS.md`（用例/覆盖率基线、SSE 先关旧 source、文件上限缓存、harness 组杀与 4445 自检、
  文案键守卫覆盖 `let/var` 与动态键）、`requirements.md`（F5.8 / F19.4）、`releasenotes(.md/_cn.md)`。

### 2. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **41 spec / 1115 用例全绿** |
| `cd web && bun run test:coverage` | 四项 **100%**（13820 语句、2581 分支、551 函数、13820 行） |
| `cd web && bun run build` | 通过（产出 `dist/`） |
| `cd desktop && bun run test` | **25 spec / 498 用例全绿** |
| `cd desktop && bun run test:coverage` | 四项 **100%**（3580 语句、1312 分支、258 函数、3580 行） |
| `E2E_CONTRACT_ONLY=1 bun run test:e2e` | 16 条契约全绿（139 条中其余 123 条按设计跳过） |
| `E2E_REQUIRE_DESKTOP=1 bun run test:e2e`（Linux，连续 2 次） | 两次 **16 spec / 139 用例全绿**；每轮结束 `pgrep` 无 `WebKitWebDriver` / `tauri-driver` / 应用残留，4445 可绑定，`run.json` 记 `nativeDriverPortReleased: true` |

注：Rust 侧本轮未改动；为跑完整 E2E 执行了 `cargo build --features e2e-isolation`（17.5s，增量）。
本机残留的那个 `Xvfb :100` 起始于 11:37（本轮之前的外部运行），不是本轮 harness 留下的。

## M60 — 组织页「拓扑」标签：2D SVG + three.js 3D（2026-12-08）

### 1. 目标与边界

`/org` 原本只有目录（分页表格）与技能、预算。本轮在**同一屏**加「目录 / 拓扑」两个标签，把
「任务真正触达的资产」画成图：2D 手写 SVG 与 3D three.js / WebGL 共用同一份投影。

- **不新增第 17 屏**：路由、侧栏计数、截图编号、16 屏文案都不动；拓扑是 `OrgView` 的第二个标签，
  `v-if` 懒挂载（离开即卸载，轮询与 SSE 一起停）。
- 后端不改：`GET /api/resources?limit=0`、`GET /api/tasks`、`GET /api/tasks/{id}/spans`、
  `GET /api/tasks/{id}/events` 已够用；唯一新增的客户端封装是 `getTaskSpans(id)`。

### 2. 投影（纯函数）

`web/src/lib/topology.js`（与 agenthub 控制台同构）

- `buildTopology({ resources, tasks, spansByTask, scope, windowSize, maxTasks, maxNodes })`
  - **in-use**：任务自身或其 span 提到的资源成为节点；被用到的 agent 再拉入它绑定的 mcp / skill
    （反向不展开，避免把无关 agent 拖进来）
  - **flow 边**：同一任务按 `startAt` 排序后的相邻 span；控制 span（`resourceId` 为空）跳过
  - 同 `from → to` 合并：flow 优先于 bind、状态取两端 span 中较差者、时间取最新
  - 目录里已不存在的 id 不造节点；`MAX_TASKS = 50`、`MAX_NODES = 120`
- `pickTaskWindow()`（`status.timestamp` 降序 + id 破平）、`layout2d()`（六列固定泳道）、
  `layout3d()`（六簇圆环）、`edgePath()`（二次贝塞尔）、`themeColors()`（暗/亮单色调色板）

`web/src/lib/topology-three.js`：`createTopologyScene(THREE, …)`，three 由调用方注入（node 测试用
假 THREE）；`WebGLRenderer` 拒绝即返回 `null`。球体承载资源、曲边承载关系、flow 边上的 `Points`
承载数据流，全部单色。

### 3. 接线

- `components/TopologyPanel.vue`：工具栏三组（平面 / 立体、使用中 / 全部资产、最近 10 / 全部任务）、
  2D SVG（可 Tab / Enter 打开）、3D canvas（拖拽与方向键旋转、`projectNodes()` 点击拾取、重置视角、
  回退说明）、资源列表与详情卡、空态与截断提示
- 数据：5s 单飞轮询；已完成任务的 span 不重复拉取；活跃任务订阅 `subscribeTaskEvents`
  （`status` 重拉任务并收敛订阅，`span` 只重拉该任务）；卸载清定时器、关 SSE、`dispose()` 场景；
  `MutationObserver` 跟 `<html data-theme>` 重建配色
- `views/OrgView.vue`：目录内容包进 `v-if`，拓扑面板懒挂载；目录分页 / 搜索 / 技能 / 预算逻辑不变
- `lib/api.js`：新增 `getTaskSpans(id)`；`lib/copy/topology-copy.js`（29 键 × 13 语）、
  `org-copy` 加 `tabCatalog` / `tabTopology` / `tabGroup`（13 语）
- `style.css`：`--grade-custom`（暗 `#2e2e2e` / 亮 `#a8a8a8`）、`.kind-mark[data-kind='custom']`
  与 `.topo-*`；3D `import('three')` 单独分包

### 4. 桌面 stub

- `desktop/e2e/stub/routes.mjs`：`GET /api/tasks/{id}/spans` → `{ spans }`（缺失任务 404 `task_not_found`），
  注册在 `GET /api/tasks/{id}` **之前**
- `desktop/e2e/contract/route-probes.mjs`：新增一条探针（表序与路由一致，避免 `{id}` 抢先命中）
- `desktop/e2e/specs/org-channels.spec.js`：新增拓扑旅程（切标签 → 六列 → 节点 → 详情 → 切回目录）

### 5. 验证

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **44 文件 / 1181 用例全绿** |
| `cd web && bun run test:coverage` | 语句 / 分支 / 函数 / 行 **四项 100%**（含 `topology.js`、`topology-three.js`、`TopologyPanel.vue`） |
| `cd web && bun run build` | 通过；`three` 独立 chunk 753 kB（gzip 193 kB），2D 不加载 |
| `cd desktop && bun run test` | 25 文件 / 498 用例全绿（含新的 route-probe 与 stub 路由用例） |

注：那一轮只跑了 `bun run test`，`bun run test:coverage` 其实红在 **99.91%**——`e2e/**` 也在
desktop 的统计范围里，而 spans 桩路由只有探针与真 socket 契约（`e2e/vitest.config.js` 不计覆盖）。
缺口与补齐见 M61。

未跑：Playwright / 桌面 E2E 需要 Linux + WebKitGTK + 真实二进制；`screenshots/*/07_Organisation.png`
仍是旧目录页，需在有运行实例时重跑截图脚本。Rust 侧无改动。

- 未提交、未推送。（实际以 `acd3840 feat(org): draw the task topology in 2D and three.js 3D` 入库。）

## M61 — 覆盖率闸门复核：desktop 99.91% 回归修掉，基线数字校准（2026-12-11）

### 1. 要求

「完善测试用例，覆盖率提升至 100%」：复核 `web/` 与 `desktop/` 两道 v8 闸门（`thresholds` 四项
100，无 exclude、无 ignore），并同步文档里过期的基线。

### 2. 发现

M60 把 `GET /api/tasks/{id}/spans` 加进桌面 stub，只在 `contract/route-probes.mjs` 补了探针；
真正打到它的 `specs/stub-contract.spec.js` 跑在 `e2e/vitest.config.js` 下，那里
`coverage.enabled = false`。而 `desktop/vitest.config.js` 的统计范围含 `e2e/**/*.mjs`，于是
`cd desktop && bun run test:coverage` 红在闸门上：

```
ERROR: Coverage for lines (99.91%) does not meet global threshold (100%)
ERROR: Coverage for statements (99.91%) does not meet global threshold (100%)
 routes.mjs | 99.43 | 100 | 100 | 99.43 | 194-196
```

194–196 就是新增的 spans 处理：`find` → `{ spans: row.spans ?? [] }` / 404 `task_not_found`。

### 3. 修复

`desktop/tests/e2e-stub-http.spec.js` 的 `tasks` 组新增一条用例（走真 socket），三条路径都断：
有 span 的任务回两条 span 名字、删掉 span 的任务回 `{ spans: [] }`（`?? []` 那支）、未知任务
404 `task_not_found`。

### 4. 校验

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test:coverage` | 44 spec / **1181** 用例；语句 / 分支 / 函数 / 行四项 **100%**（15386 / 3027 / 620 / 15386），exit 0 |
| `cd desktop && bun run test:coverage` | 25 spec / **499** 用例；四项 **100%**（3585 / 1317 / 258），exit 0（修前 99.91%） |
| `cd web && bun run build` | 通过；`three.module` 仍是独立 chunk（753 kB / gzip 193 kB） |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | 16 passed / 124 skipped（16 spec / **140** 用例），81 条探针逐条打到 stub socket |

`AGENTS.md` 基线同步：web 41 spec / 1115 用例 → 44 / 1181，语句 13820 → 15386、分支 2581 → 3027、
函数 551 → 620；desktop 498 → 499 用例、3580 → 3585 语句、1312 → 1317 分支、258 函数不变；
路由探针 79 → 81（`routeKeys()` 亦为 81）。`desktop/e2e/README.md` 的 139 → **140** 用例按上面
那次契约跑的数落定，`org-channels` 行补上拓扑标签。

### 5. Rust 侧为什么不追 100%

`cd desktop/src-tauri && cargo llvm-cov --summary-only` 实测 **行 88.78%**（6747 行里 757 行未覆盖），
闸门仍是 `--fail-under-lines 88`。未覆盖集中在只能带着 GUI / OS 面才能执行的装配层：

| 文件 | 行覆盖 | 未覆盖的形态 |
| --- | --- | --- |
| `lib.rs` | 0.00% | `main_window`、插件注册与 app setup（需 `AppHandle`） |
| `main.rs` | 0.00% | 入口三行 |
| `tray.rs` | 45.24% | 真实 `TrayIcon` / 菜单构建 |
| `upgrade/mod.rs` | 59.91% | updater 插件、安装与重启 |
| `session.rs` | 72.81% | 系统凭据库读写 |
| `upgrade/source.rs` | 76.79% | 直连 GitHub / Gitee 的网络探测 |
| `external.rs` | 77.36% | 拉起系统浏览器（`xdg-open` / `open` / `ShellExecuteW`） |
| `notify.rs` | 79.56% | 系统通知投递与 AppHandle 回调 |

这些分支在 headless CI 上跑不到，仓库约定又是「没有 exclude、没有 ignore、只上调不下调」，
所以本轮既不降阈值，也不为数字把 GUI 调用改写成假实现——真要往上推，得先把这些模块拆成
可注入的纯逻辑（另立一轮）。

- 已提交：`cd07804 test(coverage): cover the spans stub route and put the gate back at 100%`。


## M62 — 桌面 E2E 加深：拓扑标签、跨仓库 span 契约、目录搜索（2026-12-11）

### 1. 要求

「更新 agentbuddy，完善 e2e 测试」：在 Linux 权威环境跑真二进制，把组织页最新的拓扑标签与目录搜索补进旅程，
并让 stub 的字段与 agenthub 对齐。

### 2. 首跑发现的三个真问题

- **拓扑旅程从未真跑过**（M60 只跑了单测）：真二进制上 `.topo-stage` 卡片先出现、SVG 后到，断言在列数上直接红；
  且 stub 的任务 span 只有 `name`、没有 `resourceId`，in-use 图本来就是空的——等多久也等不到节点。
- **轨迹页读 `span.name`，而 `hub/trace.go` 只发 `label`**：接真服务端时「步骤名」整列为空；stub 一直发 `name`
  把这条掩盖了。`status` 也只把 `ok` 映射成 completed、其余一律 failed，`input-required` / `skipped`
  被画成失败。
- **stub 的 `GET /api/resources` 只按 `kind` 过滤**，不认 `q` / `limit` / `offset`，也不回
  `total` / `counts` / `health`：目录分页与搜索在桌面套件里没有任何旅程，stub 与端点的差异无人发现。

### 3. 改动

- `web/src/views/TaskTraceView.vue`：`span.label || span.name`；`ok` → `completed`、`error` → `failed`，
  其余状态原样交给样式表。`web/tests/views.spec.js` 补一条六行用例（label、旧 name、四种 status、空行）。
- `desktop/e2e/stub/fixtures.mjs`：span 换成服务端形状（`id/taskId/resourceId/kind/label/startAt/endAt/durationMs/status`，
  失败任务最后一步 `error`）；目录加一个未使用、未绑定的 skill `resource-3`，让 in-use 与全量有差。
- `desktop/e2e/stub/routes.mjs`：`GET /api/resources` 支持 `q`（名字 / 显示名 / 能力，大小写不敏感）、
  `kind`、`limit`、`offset`，回 `{resources,total,counts,health}`；`limit: 0` 仍是全量，
  `counts` / `health` 与 kind 过滤无关。
- `desktop/e2e/specs/org-channels.spec.js`
  - `openTopology()`：remount → 切标签 → 等 `.topo-svg`，不再等先画出来的 stage 卡片
  - 结构旅程：六列、in-use 三节点、列表与图同投影、一条 flow + 一条 bind、失败任务把 `error` 带到共享 hop
  - 详情旅程：点列表行选中（WebKit 拒绝点 SVG `<g>`）→ 图里 `.topo-node.selected` 同名、六条 facts；
    离开标签后 `.topo-stage` 真正卸载
  - 范围 / 3D 旅程：`[data-group=scope]` 按组定位（"Catalogue" 同时是第一个标签的名字）、全量 > in-use、
    3D 画布或回退说明二者皆可、切回 2D 节点数不变
  - 新增目录搜索旅程：输入 `refund` → 请求带 `q=refund`、范围 `1–1 of 1`、只剩 Refund skill；
    用退格清空（空字符串是无效的 send-keys 载荷，driver 的 clear 又不发 input）→ `1–4 of 4`
- `desktop/e2e/specs/tasks.spec.js`：轨迹旅程断言两条 span label 与首行 `completed`
  （WebKit 的 element-text 对这些行返回空，改读页面文本）。
- `desktop/e2e/specs/abilities.spec.js`：候选行 2 → 3，并断言未绑定的第三行未勾选。
- `desktop/e2e/driver/selectors.mjs`：注册 `topology` 文案命名空间。
- `desktop/tests/e2e-stub-http.spec.js`：spans 形状、资源窗口 / 搜索 / counts / health、
  整记录 PUT 掉字段后的稳定回答。

### 4. 校验

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test:coverage` | 44 spec / **1182** 用例，四项 **100%**（15396 / 3038 / 622） |
| `cd desktop && bun run test:coverage` | 25 spec / **499** 用例，四项 **100%**（3635 / 1342 / 261） |
| `make e2e`（Linux + WebKitGTK + xvfb，真二进制） | **16 spec / 143 用例全绿**，exit 0（首跑 5 红） |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | 16 passed / 127 skipped（81 条探针） |

文档：`AGENTS.md` 同步基线并新增「stub 要说服务端的字段」约定；`desktop/e2e/README.md`
16 spec / 140 → 143 用例，`tasks` 与 `org-channels` 两行矩阵补上新覆盖。

截图：`make e2e` 顺带重跑了 `screenshots/{en,zh}`（26 张有变化）——06 现在显示 span label，
07 显示「目录 / 拓扑」标签、kind 计数与 `1–4 of 4` 分页条、health 汇总；M60 记的「07 仍是旧目录页」这条就此清掉。

- 已提交：`57c7338 test(e2e): pin the server's span shape and deepen the topology journey`。


## M63 — v5 评估：拓扑三项缺陷、E2E 等待、文档基线、Windows 清场（2026-12-11）

### 1. 要求

按 `agentbuddy-completeness-assessment-v5.md` §4 修复 P2-1 / P2-2 / P2-3 / P3-1 / P3-2 / P3-3 / P3-4 / P3-6；
P3-5（重跑截图）不在本轮范围。

### 2. 修复

- **P2-1 目录搜索语义对齐**：stub 的 `q` 只匹配 `id / name / description / endpoint / tags`
  （与 `registry.go` 的 `matches()` 一致），`display_name` / `capabilities` 只展示不搜索；
  fixtures 给 `resource-1` 补 description、`resource-2` 补 tags；`api.js` 注释与 13 语
  `searchPlaceholder` 改成真实字段；`e2e-stub-http.spec.js` 用逐字段命中 / 不命中矩阵钉住。
- **P2-2 3D 场景泄漏**：新增 `web/src/lib/three-loader.js` 作为 `import('three')` 的测试缝；
  `mountScene()` 发挂载令牌，`await` 之后复查 `disposed` / `mode` / 画布 / 令牌，过期挂载直接丢弃；
  2D 切换与卸载都递增令牌。用例覆盖切换、卸载、异常三种过期路径，断言只构造一个 `WebGLRenderer`。
- **P2-3 E2E「先读后等」**：`connect.spec.js` 4 处改 `waitForSelectorText` 并断言返回值；
  `connectors.spec.js` 的 `runParked` 改 `waitForText`；另有 26 处 `expect(await pageText(wd))`
  在点击 / 请求之后立即读取的断言改为等待文案。新增 `desktop/tests/e2e-spec-hygiene.spec.js`
  静态禁止 `wd.text(await waitForElement(`。
- **P3-1 SVG 44px 命中面**：`drawnNodes` 增加 `hitR: Math.max(r + 12, 30)`，每个节点首个子元素是
  `.topo-hit` 透明圆（`pointer-events: all`）；E2E 量四个角的命中矩形 ≥43px 并改为点击命中圈开详情。
- **P3-2 目录轮询降频**：`CATALOGUE_EVERY = 12`，5s 仍刷任务与活跃 span，整份目录约 60s 一次；
  `document.hidden` 时整个轮询暂停。
- **P3-3 非失败状态可见**：`enums-copy` 的 `spanStatus` 补 `skipped`（13 语）；
  `.topo-edge.skipped` / `.topo-edge.input-required` 与对应 swatch 补线型，图例增到 5 项。
- **P3-6 Windows 真执行**：`ci.yml` 的 `windows-latest` 矩阵改跑 `cargo test`；`spawn.rs` 新增
  `#[cfg(windows)]` 超时清场用例（`ping -n 6` + 50ms 超时，断言 `error=timeout` / `exit_code=124` /
  `duration_ms < 3000`），`start_kill` 兜底从此有执行证据。
- **门禁稳定性（顺手）**：`e2e-harness-lifecycle.spec.js` 的「只留最后 40 个 chunk」原本假设
  「一行输出 = 一个 `data` 事件」，全量并发时 pipe 合并会让断言随机红。现在把上限抽成
  `keepLogTail()`，用例用合成 chunk 钉住 40 上限与丢弃顺序，真实子进程只断言「≤40 且尾部在」。

### 3. 校验

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test:coverage` | 44 spec / **1192** 用例，四项 **100%**（15435 / 3051 / 623；并行跑分支总数会在 3051–3053 浮动，基线取无并行那次） |
| `cd desktop && bun run test:coverage` | 26 spec / **500** 用例，四项 **100%**（3648 / 1343 / 262） |
| `cd web && bun run build` | 通过；主包 705.50 kB（gzip 266.86）、three 分块 753.47 kB、CSS 42.00 kB |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | 16 passed / 127 skipped（16 spec / 143 用例，81 条探针） |
| `cargo test` / `cargo check --all-targets` | 本机未执行：缺 `dbus-1` / `webkit2gtk-4.1` / `gtk+-3.0` 等系统包，`sudo` 需口令；Windows 目标 check 停在 `ring` 的 `lib.exe` 权限错误。执行证据交由 CI 两个矩阵。 |
| 真机桌面 E2E | 本机未执行（同上）；P2-3 的改动由静态卫生守卫与契约模式兜底，权威验证待 CI/有依赖的环境。 |

文档：`AGENTS.md` 的 web / desktop 覆盖率基线与 Windows 措辞更新；`task.md` M62 的分支数
3037 / 1341 校正为 3038 / 1342，M60 的 `topology-copy` 键数 30 → 29；
`releasenotes*.md` 补 v1.9.0 拓扑条目并刷新计数。

- 已提交：`28c380b fix(org): make catalogue search and topology match the real server`（截图更新在 `dc8d619 docs(screenshots)`）。

## M64 — 修 CI `cargo test`（windows-latest）0xc0000139（bug fix，2026-12-11）

### 1. 现象

`ci.yml` 的 desktop 矩阵 Linux 绿、windows-latest 红，编译成功但一条用例都没跑：

```
Running unittests src\lib.rs (target\debug\build\AgentBuddy\...\out\agentbuddy_desktop_lib-...exe)
error: test failed, to rerun pass `--lib`
Caused by:
  process didn't exit successfully: ... (exit code: 0xc0000139, STATUS_ENTRYPOINT_NOT_FOUND)
```

### 2. 根因

Windows 依据可执行文件内嵌的应用清单决定加载 ComCtl32 v6 还是 v5，而 Tauri 要用的
`TaskDialogIndirect` 只在 v6 里导出。`tauri-build` 2.7 用 `cargo:rustc-link-arg-bins` 嵌清单，
**只作用于 `[[bin]]`**；lib 单元测试的 target kind 仍是 lib，既拿不到 bins 的清单，也不被
`rustc-link-arg-tests` 覆盖（后者只给 `tests/` 下的集成测试）。于是测试 exe 在加载期就被
Windows 杀掉，进程还没跑到 harness（tauri-apps/tauri#13419，源自 PR #4383）。

连带后果：AGENTS.md 里「Windows 侧真跑 `procgroup_windows` / `start_kill`」一直是转述上游
行为，实际一个用例都没执行过；M63 新增的 `#[cfg(windows)]` 超时清场用例同样没跑过。

### 3. 修复

- `desktop/src-tauri/windows-app-manifest.xml`：新增，`tauri-build` 2.7.4
  `src/windows-app-manifest.xml` 的**逐字节**副本（392 B），清单从此由本仓自己管。
- `desktop/src-tauri/build.rs`：新增 `run_tauri_build()` 与 `windows_msvc()`。Windows/MSVC
  **target** 上先用 `WindowsAttributes::new_without_app_manifest()` 关掉 tauri-build 那份
  bins-only 清单（不关会撞 `CVT1100 duplicate resource: MANIFEST`），再用
  `cargo:rustc-link-arg=/MANIFEST:EMBED` + `/MANIFESTINPUT:<file>` 把它链进**所有**链接目标：
  app 二进制、cdylib、测试 exe。是否 Windows 读 `CARGO_CFG_TARGET_OS` / `CARGO_CFG_TARGET_ENV`
  而不是 `cfg!(windows)`——build script 按 host 编译，交叉编译会判错；GNU 目标完全沿用原路径。
- `.github/workflows/ci.yml`：Windows 测试步骤补注释，写明它靠 build.rs 的清单才起得来，
  免得后人把它当成「Windows 跑不了」再退回编译校验。

### 4. 校验

| 项 | 结果 |
| --- | --- |
| `rustfmt --edition 2021 --check desktop/src-tauri/build.rs` | 通过 |
| `windows-app-manifest.xml` 与 tauri-build 2.7.4 原件 | `md5sum` 一致（392 B，含结尾换行） |
| `cargo test` / `cargo check --all-targets` | 本机未执行：缺 `webkit2gtk-4.1` / `gtk+-3.0` / `dbus-1` 等系统包，`sudo` 需口令；执行证据交 CI 的 windows-latest 矩阵 |
| Linux 行为 | `windows_msvc()` 为假，build.rs 仍走 `tauri_build::build()`，清单与链接参数不生效 |

上游修法：`tauri-build` 2.8.0（2026-11-28，#16320）改用 `compile_for_everything`，自动把资源
链进所有 target。本仓退役该 workaround 的条件是 build-dependency 升到 2.8——它会带
`tauri-utils` 2.11 与 MSRV 1.92，而 `tauri` 2.12.5 仍要求 `~2.10.2`，需要与 tauri 一起评估；
届时删掉 `windows-app-manifest.xml` 与 build.rs 里的分支即可。

文档：`AGENTS.md` 的「测试」两处措辞改为「Windows 真跑 + 起得来的原因」；
`ci.yml` 的 Windows 步骤加注释。

- 已提交：`3b7c25e fix(ci): give the Windows test exe the manifest it needs to start`。

## M65 — 修 CI `cargo test`（windows-latest）的定时断言（bug fix，2026-12-11）

### 1. 现象

M64 让 Windows 的测试 exe 起得来之后，同一 job 红在一条执行节点用例上（Linux 一直绿）：

```
---- executor::tests::an_unreachable_server_is_reported_and_the_loop_keeps_retrying stdout ----

thread 'executor::tests::an_unreachable_server_is_reported_and_the_loop_keeps_retrying' (3540)
panicked at src\executor\tests.rs:177:5:
the failure must be visible:
```

`assert!` 的文案把 `status.last_error` 打印出来，冒号后面是空串——循环跑着，却「看不到」失败。

### 2. 根因

用例在 `apply()` 之后固定睡 300ms，再读 `last_error` 要求它 `starts_with("unreachable")`，前提是
「睡够了，第一次 enroll 一定已经失败并被记下」。这只在「拒绝一条 loopback 连接快于 300ms」的宿主上成立：
Linux 立即回 `ECONNREFUSED`，Windows runner 上要久得多（同一循环的上界是
`proxy::CONNECT_TIMEOUT = 10s` 与 enroll 的 20s 请求超时）。睡醒时失败还没落地，读到的是
`apply()` 刚清空的空串，断言看起来就像「循环把错误吞了」。同类问题在 web 侧有明文规矩
（用 `vi.waitFor` 等效果），Rust 侧原来只是靠睡。

### 3. 修复

`desktop/src-tauri/src/executor/tests.rs`：把「睡固定时长再看一眼」换成**有界轮询等效果**——每
20ms 读一次 `status()`，最长 15s（覆盖 `CONNECT_TIMEOUT` 这条最坏路径），条件满足即退。断言与
失败文案不变；另加一条 `running` 仍为真的断言，把用例名字里的「keeps retrying」也钉住：一次
enroll 失败不该把循环停掉。

### 4. 校验

| 项 | 结果 |
| --- | --- |
| `rustfmt --edition 2021 --emit stdout desktop/src-tauri/src/executor/tests.rs` | 解析通过（exit 0） |
| `cargo test` | 本机未执行：缺 `webkit2gtk-4.1` / `gtk+-3.0` 等系统包（同 M64）；执行证据交 CI 的 Linux 与 windows-latest 两个矩阵 |
| 逻辑 | Linux 上拒绝连接仍在毫秒级落地，轮询第一轮即退出，用例时长与改动前相同 |

文档：`AGENTS.md` 的 Rust 测试段补「异步用例等效果，不等固定时长」。

- 已提交：`2808e33 fix(ci): wait for the executor failure instead of sleeping on it`。

## M66 — knowledge 桩改分页信封，跟上 agenthub 的破坏性变更（桩修复，2026-12-12）

### 1. 要求

agenthub 在本轮把 `GET /api/knowledge` 从裸数组改成 `{chunks,total,limit,offset}`（服务端在 SQL 里
分页，`total` 是过滤后全量，排序 `created_at DESC, id DESC`，`limit 0` = 整表）。桌面 stub 必须回
同一种形状，否则控制台在桩上练的分页/总数逻辑和真实服务端不是一回事。

### 2. 修复

`desktop/e2e/stub/routes.mjs`：knowledge 列表回 `{chunks,total,limit,offset}`，按
`createdAt DESC, id DESC` 排序，`limit 0` 回整表、offset 越界回空页；`fixtures.mjs` 的
`EMPTY_SHAPES` 同步；契约探针断言四个键；`tests/e2e-stub-http.spec.js` 补「最新优先」与「同秒按
id 破平」两条用例。`web/src/views/KnowledgeView.vue` 早已是 `Array.isArray(data) ? data :
data?.chunks || []`，两种形状都吃。

### 3. 校验

`cd desktop && bun run test`：26 spec / **501** 用例全绿；`E2E_CONTRACT_ONLY=1` 契约模式 16 passed /
127 skipped。

- 已提交：`da9c349 test(e2e): page the knowledge stub like agenthub's envelope`。

## M67 — 完整度评估 v7「4. 本轮发现」P3-1…P3-6 收口（功能补全 + 文档校准，2026-12-12）

### 1. 要求

按 v7 评估 §4 的六条发现修复：桩的非法窗口校验（P3-1）、控制台用上服务端分页（P3-2）、文档基线
（P3-3）、README 轮询措辞（P3-4）、里程碑与发布说明（P3-5），以及 v6 遗留九项（P3-6）。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| P3-1 | `desktop/e2e/stub/routes.mjs` 新增 `pageWindow()`，与 agenthub `internal/handlers/api.go:174` 同形：非整数 / 负数 / `limit > 200` → `400 {code:'bad_request'}`；`/api/knowledge` 与 `/api/resources` 共用。用例覆盖 6 种非法窗口、上限 200 与显式 0 两种合法窗口。 |
| P3-2 | `web/src/lib/api.js` 的 `listKnowledge(agentId, {limit, offset})`；`KnowledgeView.vue` 改用服务端窗口，读信封里的 `total`，加每页 10/25/50 与「1–10 / 共 N」翻页条，换 agent 或页大小回第一页。裸数组的旧服务端仍按整份当一页处理。 |
| P3-3 | `AGENTS.md` 与 `releasenotes.md` / `releasenotes_cn.md` 的基线改成实测：web 44 spec / **1198** 用例、15560 / 3082 / 629；desktop 26 spec / **503** 用例、3682 / 1362 / 263。分支数并行跑时会浮动，基线仍取 `--no-file-parallelism`。 |
| P3-4 | `README.md` / `README_cn.md` 的拓扑描述改成「任务与 spans 每 5s、整份目录约每分钟」。 |
| P3-5 | 本条 M67 与 M66，加 §3 的 knowledge 分页与拓扑条目进 `releasenotes.md` / `releasenotes_cn.md`。 |
| v6 P2-1 | `cdec6c8` 已把 `.topo-hit` 画成节点的指针目标（dot/halo `pointer-events: none`）；jsdom 用例覆盖命中圈几何，真 WebView 的 `topology.spec.js` 本轮也跑过并通过（点编号与实现都来自真实布局）。 |
| v6 P2-2 | `settings-i18n-theme.spec.js`：`openSettings()` 等控件回显 shell 配置后才操作；通知开关点完先轮询 `checked === false` 再填静默分钟；语言/主题写配置改成轮询 `proxy.config()`，不再读即时快照。 |
| v6 P3-1 | **已重拍**：WSL 上原本每次都卡在 WebKitWebDriver 的 New Session（120s 后 `setup-failed`），差异在环境：shell 里导出着 `HTTP(S)_PROXY=127.0.0.1:7897`，tauri-driver 回连 driver 也走代理，于是 `tcp connect error … Connection refused (os error 111)`。把 `HTTP_PROXY` / `HTTPS_PROXY` / `ALL_PROXY` / `NO_PROXY`（含小写）从环境里去掉后 `make e2e` 直接全绿，`screenshots.spec.js` 顺手把 16 屏 × 中英共 32 张全部按真实数据重拍：05/06 现在是有业务数据的任务卡片与带 Trace span 的任务详情，07 是当前目录页。 |
| v6 P3-2 | stub 的 `q` 逐字段匹配（id / name / description / endpoint / tags），不再把字段拼起来，「planner breaks」这类跨字段短语不再误命中。 |
| v6 P3-3 | `.topo-hit` 半径按 SVG 实际绘制比例换算（`22 / viewScale`，下限 30 用户单位），窄窗口/缩放下仍是 44 CSS px；`onResize` 与每次重绘后重新测量。 |
| v6 P3-4 | traces 不再每 5s 每任务扇出：已缓存的轨迹直接复用（运行中的任务由事件流推送），只有约每分钟一次兜底重读。 |
| v6 P3-5 | 图例改用 `<line>` + 与边相同的 `stroke-dasharray`（5 5 / 2 6 / 1 5 / 4 3），不再用 border 的 solid/dashed/dotted 近似。 |
| v6 P3-6 | `e2e-spec-hygiene.spec.js` 的扫描覆盖三种写法（内联、跨行、变量绑定、`.then`），并当场抓出 `abilities.spec.js` 的 `wd.text(chip)` 真隐患，改成 `waitForSelectorText`。 |
| v6 P3-7 | `task.md` M61–M65 的「未提交」改成实际入库的 commit。 |

### 3. 校验

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test:coverage -- --no-file-parallelism` | 44 spec / **1198** 用例；四项 **100%**（15560 / 3082 / 629 / 15560），exit 0（Node 22 跑，Node 20 会被 jsdom→undici 的 zstd 缺符号打断） |
| `cd desktop && bun run test:coverage` | 26 spec / **503** 用例；四项 **100%**（3682 / 1362 / 263 / 3682），exit 0 |
| `cd web && bun run build` | 通过；主包 707.74 kB（gzip 267.44，知识库翻页带来的增量）、three 分块 753.47 kB、CSS 41.97 kB |
| `E2E_CONTRACT_ONLY=1 vitest run --config e2e/vitest.config.js` | **16 passed / 127 skipped**（stub 契约 + 跨仓库契约全绿） |
| 桌面 E2E（真 WebView） | **16 spec / 143 用例全绿**，连跑两次（169.4s / 183.7s），`run.json` 记 `status: finished`、`nativeDriverPortReleased: true`。前提是把 proxy 变量从环境里摘掉：`env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy -u ALL_PROXY -u all_proxy -u NO_PROXY -u no_proxy make e2e`（带着代理时 tauri-driver 连不上自己的 driver，只会在 `events.jsonl` 留 `setup-failed`）。本次真跑了 v6 P2-1 的命中圈与 v6 P3-3 的缩放换算 |
| 截图重拍 | `screenshots.spec.js` 单跑 30.7s / 31.7s 两次重拍 16 屏 × 中英 **32 张**，两次产物逐字节一致。**v9 复核：这条不成立**——两轮只有 2–3/32 相同，差异来自任务卡 `Updated` chip 的实时年龄（`46136m 24s` → `46138m 45s`）与抗锯齿相位；M70 P3-2 已把该 chip 改成绝对时间戳。重拍时补 `LIBGL_ALWAYS_SOFTWARE=1`：这台 WSL 没有可用 `/dev/dri`，走加速合成时圆角按钮被画成「矩形 + 对角接缝」（Refresh、语言下拉、选中的导航项上都有淡淡的 X，输入框四角有方缺口），改用软件 GL 后干净。反例：`WEBKIT_DISABLE_COMPOSITING_MODE=1` 每张慢十倍，撞 60s 用例超时；把 `LIBGL_ALWAYS_SOFTWARE=1` 带到整轮 `make e2e` 上则 WebView 在 connect.spec 处崩掉（`invalid session id … session deleted because of page crash or hang`），44 条连坐失败，所以软件 GL 只用于截图单跑。三条环境坑写进了 `desktop/e2e/README.md` 的故障排查 |
| `cargo test` | 289 passed / 2 failed；失败两条是 `unreachable` vs `timeout` 的环境差异（本机 WSL 把不可达目标路由成超时），Rust 侧本轮零改动 |

- 已提交：`b319627 fix(chore): close the v7 assessment's six findings and the v6 leftovers`（代码、
  测试与文档）。截图 `screenshots/{en,zh}/*.png` 共 32 张在本轮由 `screenshots.spec.js` 重拍，
  已提交：`87608f2 chore(screenshots): recapture the 32 screens and record the E2E run`。

## M68 — 截图图册按真实数据重拍，三条环境坑写进文档（补记，2026-12-13，`87608f2`）

### 1. 要求

v6 P3-1 遗留四轮：图册 05 是空列表、06 是「该任务不存在」错误页、07 是旧占位符。要求按真实数据重拍
16 屏 × 中英共 32 张。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| 32 张图 | `screenshots.spec.js` 在 WSL 上跑通并重拍：05 是 4 张有内容的任务卡（Working / Waiting for you / Done / Failed），06 是带 `submitted→working→completed→input-required` 状态轨与 Trace span 的任务详情，07 是当前目录页且搜索框已是新版文案。 |
| 环境坑一 | 无 GPU 主机截屏要加 `LIBGL_ALWAYS_SOFTWARE=1`，否则 WebKitGTK 加速合成把圆角画成「矩形 + 对角接缝」。 |
| 环境坑二 | 该变量**不能**带到整轮 `make e2e`：WebView 会在 `connect.spec` 崩掉，44 条连坐失败。软件 GL 只用于截图单跑。 |
| 环境坑三 | shell 里导出 `HTTP(S)_PROXY` / `ALL_PROXY` 会让 tauri-driver 回连自己的 driver 也走代理（`tcp connect error … Connection refused` → `setup-failed`）；WSL 下 New Session 120s 超时的真凶就是这个。 |

### 3. 校验（v9 评估 §2 实测，补记时的权威证据）

- 32 张图逐张审阅：05 / 06 / 07 三张与产品一致，中英双语均正确本地化；像素统计 ink% 1.29–3.16，无空白页。
- 桌面 E2E ×3：**143/143 全绿**（138.82s / 134.40s / 137.18s）。
- **产物不逐字节一致**：三轮对比只有 3/32、2/32 相同。差异来自任务卡的相对年龄 chip（`46136m 24s`
  → `46138m 45s`）与抗锯齿相位差，**图册在原理上不可复现**（M70 的 P3-1/P3-2 已修掉年龄这一项）。

## M69 — 客户端错误码表镜像 agenthub 的 knowledge 码（补记，2026-12-13，`c4e90ea`）

### 1. 要求

agenthub `4f74505` 新增 `knowledge_not_found` / `knowledge_invalid` 两个机器码，客户端必须能本地化。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| 码表 | `web/src/lib/errors.js` 的 `CODE_KEYS` 131 → **133**，补 `knowledgeNotFound` / `knowledgeInvalid`。 |
| 13 语 | `web/src/lib/copy/errors-copy.js` 13 个语言块各补两条（中文「知识片段不存在」/「知识片段不合法」）。 |
| 断言 | `web/tests/errors.spec.js` 加两条码表 ↔ 文案断言；`AGENTS.md` 的码表基线改成 133。 |

### 3. 校验（v9 评估 §5 的跨仓镜像审计）

- 从 agenthub `origin/main` 源码抽出线上错误码 131 条，与客户端 133 条求差：共享 131，客户端多出的正好是
  文档写明的两个兼容别名 `service_unavailable` / `thread_not_found`，**服务端有而客户端无法本地化的码 = 0**。
- web 覆盖率仍四项 100%（本轮语句数因这两个码 +2）。

## M70 — 完整度评估 v9「4. 本轮发现」P2-1 / P3-1…P3-8 收口 + 截图 spec 根因（2026-12-13）

### 1. 要求

按 v9 评估 §4 修复 P2-1（顶栏标题回落）与 P3-1…P3-8，并修掉「沿用未闭合」里截图 spec 的**根因**：
`firstId(res,'tasks') || 'task-2'` 兜底 + 「不做任何断言、失败只记日志跳过」——症状（坏图）已在
`87608f2` 修好，但换一台没有任务的服务器重拍，图册会再次出现错误页。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| P2-1 | `web/src/components/Topbar.vue` 标题映射补 `abilities: t('navAbilities')` 与 `files: to('navFiles')`（两个文案键早就在 `shell` / `ops` 表里）。`web/tests/router.spec.js` 新增「顶栏标题 == 侧栏文案」用例：遍历**真路由表**的 15 个名字逐个导航断言，并断言路由表本身与期望表一致——以后新增一屏忘了加标题会直接红。 |
| P3-1 | `web/src/lib/format.js` 的 `formatDuration` 补 `h`/`d` 档（`2h 30m` / `30d 19h`）。任务卡的年龄 chip 不再用它（见 P3-2），但组织页的预算时长仍是这个格式器，24h 预算不再显示成 `1440m 0s`。 |
| P3-2 | `web/src/components/TaskCard.vue` 的 `Updated` 改成**直接渲染状态时间戳**（`formatTime`，按当前语言格式化）。旧写法 `Date.now() - timestamp` 每次绘制都读一次时钟：同一份 fixture 两轮跑出 `46136m 24s` / `46138m 45s`，图册在原理上不可复现。改完 `05_Tasks` / `06_Task` 的内容只取决于桩数据（钉死 `2026-11-11T09:00:00Z`）。`task.md` M67/M68 里「两次产物逐字节一致」的记账同时改成如实描述。 |
| P3-3 | `AGENTS.md` 的 web 覆盖率基线改成实测：**15599** 语句 / **3087** 分支（并行 3086–3087）/ **629** 函数 / 15599 行、44 spec / **1204** 用例。 |
| P3-4 | desktop 分支基线改成区间 **1362–1363**，并写明「同一条命令连测 6 次得 1×1362 / 5×1363，与 `--no-file-parallelism` 无关」。 |
| P3-5 | `web/src/components/TopologyPanel.vue` 的 `watch(mode)` 在切回 `2d` 时 `await nextTick()` 后补一次 `measureViewScale()`：3D 期间 SVG 被 `v-else-if` 卸载，那段时间的测量只会记下 1，`watch(layout)` 又不响应 mode 切换，命中半径于是退回 30 用户单位。用例 `re-measures the flat drawing when it comes back from 3D` 用 0.5 缩放钉住 r=44。 |
| P3-6 | `task.md` M67 结尾的「截图…已暂存但未提交」改成「已提交：`87608f2`」。 |
| P3-7 | 补记 M68（截图重拍 + 三条环境坑）与 M69（knowledge 码表镜像），并写进 `releasenotes.md` / `releasenotes_cn.md`；本条 M70 同样入账。 |
| P3-8 | 三处硬编码英文可访问名换成文案表：`ChannelsView.vue` → `ts('actionDelete')`、`NotificationCenter.vue` → `ts('actionClose')`、`ThemeToggle.vue` → `t('themeLabel')`。`desktop/e2e/driver/helpers.mjs` 的 `toggleTheme()` 原本写死 `aria-label="Theme"`，在法语界面下必然超时——改成按当前 `<html lang>` 解析（这正是本轮 E2E 抓出的真实回归）。 |
| 截图根因 | `desktop/e2e/specs/screenshots.spec.js`：① 详情页 id **只从服务端读**，读不到就抛错记失败，不再有 `\|\| 'task-2'`；② 每张图落下前断言顶栏标题等于该路由的侧栏文案（复用 `driver/selectors.mjs` 的 `NAV` 表，中英两语 16 屏全覆盖）；③ `/threads/:id` 必须出现 `.thread`、`/tasks/:id` 必须出现 `.task-page .timeline`，即「不是那条『找不到』分支」；④ 失败摘要带上 `step()` 的错误原文。`desktop/tests/e2e-spec-hygiene.spec.js` 新增静态守卫：spec 里出现 `\|\| 'task-…'` 这类自造 id 直接红。 |

### 3. 校验（本机实跑）

| 项 | 结果 |
| --- | --- |
| `cd web && vitest run` | 44 spec / **1204** 用例全绿 |
| `vitest run --coverage --no-file-parallelism` | exit 0；四项 **100%**（15599 / 3087 / 629 / 15599） |
| `vitest run --coverage`（并行） | exit 0；分支 **3086**，其余不变——区间写法有据 |
| `cd web && bun run build` | 通过；主包 709.43 kB（gzip 267.85）、three 分块 753.47 kB |
| `cd desktop && vitest run --coverage` | 26 spec / **503** 用例；四项 **100%**（3684 / 1362 / 263 / 3684） |
| `cargo build --features e2e-isolation` | 通过（20.21s，Rust 侧本轮零改动） |
| **桌面 E2E（Linux 权威）** | **16 spec / 144 用例全绿**，149.83s；`run.json` 记 `status: finished`、`nativeDriverPortReleased: true`。新增的 `keeps the 44px hit target when the drawing comes back from 3D` 通过（把舞台收窄到 520px → 改 scope → 回 2D，命中圈仍 ≥44px）；`screenshots.spec.js` 的 16 屏 × 中英标题/正文断言全绿 |
| E2E 卫生 | 跑完 4445 端口已释放、无 WebKitWebDriver / tauri-driver / Xvfb / AgentBuddy 残留；`screenshots/` 已 `git checkout --` 还原（本轮 E2E 会重拍，见下条） |

- **图册需在下一次发版重拍**：本轮改动让 `05_Tasks` / `06_Task` 的 `Updated` 变成绝对时间、
  `08_Abilities` / `14_Files` 的顶栏变成正确页名，已提交的 32 张图仍是旧内容。重拍必须在
  `LIBGL_ALWAYS_SOFTWARE=1` 下单独跑（否则圆角出「矩形 + 对角接缝」，本轮验证性重拍里就能看到），
  且顺序是**先打标签再重拍**，让左下角版本戳跟上。
- 未闭合（沿用）：F17.7 Windows 清场路径零执行。

## M71 — 完整度评估 v11「4. 本轮发现」全项收口（2026-12-14）

### 1. 要求

按 v11 评估 §4 修复 P2-1、P2-2、新增 P3-1…P3-3，并闭合「沿用未闭合」里的 P3-4、P3-5；
F17.7（Windows 清场路径零执行）仍沿用，不在本轮范围。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| P2-1 | `SkillManualPanel.vue` 的「无手册」判定改成 `e?.status === 404 \|\| e?.code === 'not_found'`：`api.js` 的 `ApiError` 本来就把 HTTP 状态带在 `.status` 上，代理的裸文本 / 无 `code` 的 JSON 404 从此不再把「404」印到界面。`errors.js` 再把纯数字码视为「不是机器码」返回空串，让调用方走自己的兜底文案。补 404 无信封组件用例、`errorMessage('404')` 用例、`ApiError.status` 用例。`api.js` 的 JSDoc、`releasenotes.md` / `releasenotes_cn.md` 那段「老服务端也算 404」改成与 `staticOrIndex` 一致的说法：老服务端回 200 + index.html，面板看到的是「手册为空」。 |
| P2-2 | `computers-schedules.spec.js` 在 `.catalog-rail` 存在之后，再用 `waitFor` 轮询 `.catalog-card` 数量 > 0 与 `.lease-card` 数量 == 1 才断言——等卡片铺开这个效果，不再等导轨存在就读数。 |
| P3-1 | 按评估给的发布顺序重拍 32 张图：`web/dist` 重建 → `cargo build --features e2e-isolation` 重新嵌入 → `LIBGL_ALWAYS_SOFTWARE=1` 单跑 `screenshots.spec.js`。已逐张核对 `en/08_Abilities.png` 顶栏是「Abilities」、`en/05_Tasks.png` 任务卡是 `Nov 11, 2026, 5:00 PM`，不再与发布代码矛盾。28 张 PNG 内容变化、4 张逐字节相同。左下角版本戳仍是构建时的 `v1.11.0 4cc3589`；正式发版若改标签需先更新版本戳再重建。 |
| P3-2 | `task.md` 补 M71，把技能手册功能与本轮七项修复一起入账。 |
| P3-3 | `AGENTS.md` 的覆盖率基线改成区间：web 分支 3127–3128（本轮并行 / 串行实测均 3128）、desktop 分支 1370–1371（本机 1370）；用例数同步到 web 1236 / desktop 507，并写明门禁只钉四项 100%，不再钉会漂移的单值。 |
| P3-4 | `format.js` 先把毫秒取整到整秒再分档，不再对每一档的余数单独取整；86 个畸形串（`1m 60s` / `1h 60m` / `1d 24h`）消失。边界用例钉住 59_999ms → `1m 0s`、3_599_500ms → `1h 0m`、86_399_500ms → `1d 0h`。 |
| P3-5 | `screenshots.spec.js` 的 `titleOf` 查不到 NAV 直接抛错，`waitForScreen` 无条件断言顶栏标题（去掉 `if (title)` 守卫）；`e2e-spec-hygiene.spec.js` 加静态守卫，防止把静默跳过再写回来。 |

### 3. 校验（本机实跑）

| 项 | 结果 |
| --- | --- |
| `cd web && vitest run`（Node 22.24） | **45 spec / 1236 用例全绿** |
| `vitest run --coverage --no-file-parallelism` / 并行 | exit 0；四项 **100%**（15825 / 3128 / 631 / 15825），两次分支数一致 |
| `cd web && vite build` | 通过；主 JS 714.16 kB（gzip 269.44）、CSS 42.30 kB、three 753.47 kB |
| `cd desktop && vitest run --coverage` | **26 spec / 507 用例全绿**；四项 **100%**（3715 / 1370 / 263 / 3715） |
| `cargo build --features e2e-isolation` | 通过（14.34s，Rust 侧零改动，仅重嵌 `web/dist`） |
| 时长审计 | 0…200,000,000ms 每 137ms 取样，`1m 60s` / `60m` / `24h` 形态 **0 个** |
| `screenshots.spec.js` 单跑 | 1 spec / 1 case 全绿（32.25s），32 张图重拍；`08_Abilities` 顶栏与 `05_Tasks` 时间戳已人工核对 |
| 桌面 E2E ×3（真 WebView，临时截图目录） | **146/146 ✅、146/146 ✅、140/146 ❌**。第 3 轮 6 条红全在 `tasks.spec.js`：清任务对话框关闭超时后同一批点击连坐超时；`computers-overview`（P2-2 那条）三轮都绿。单独连跑 `tasks` spec **8/8 ×2** 全绿，属满负载下的另一处时序噪音，不是本次改动引入，也未闭合。 |
| E2E 卫生 | 三轮结束 `nativeDriverPortReleased: true`、4445 已释放；临时截图写到 `/tmp/ab-e2e-shots`，仓库 `screenshots/` 保持本轮重拍的 32 张。 |

- 提交 / 标签：本轮只落工作树改动，尚未提交或打标签；按评估的发布清单，需先提交 32 张图与代码，再打下一个标签。

## M72 — 模型资源配置与模型凭据错误码（2026-12-15）

### 1. 要求

1. 镜像 agenthub 新增的两个模型凭据错误码 `credential_encryption_unavailable` /
   `model_provider_credential_unavailable`：补 `CODE_KEYS`、13 语文案与文档计数。
2. agentbuddy 也能配置模型资源：在「组织」页的注册卡片新建与编辑 `kind=model` 记录
   （模式 / endpoint / model id / 环境变量名或直填 API 密钥），含本地必填校验与密钥保留/清除语义。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| 错误码 | `web/src/lib/errors.js` 的 `CODE_KEYS` 133 → **135**，登记 `credentialEncryptionUnavailable` / `modelProviderCredentialUnavailable`。 |
| 13 语文案 | `web/src/lib/copy/server-errors-copy.js` 13 个语言块各补两条模型凭据错误文案；`copy-fallback.spec.js` 校验非英语不等于英文回落。 |
| 表单规则 | 新增 `web/src/lib/model-config.js` 纯函数：provider/auth 模式枚举、必填项推导、API 密钥设置/清除、切换认证模式、提交前清洗（省略只读 `api_key_configured`、丢弃非当前认证模式字段、空白密钥不发送、无意义 `clear_api_key: false` 丢弃）与 `kind_config.model` 组装。 |
| 模型表单 | `web/src/views/OrgView.vue`：`kind=model` 时展示模型区块（`provider_mode`：`mock` / `openai_compatible`；兼容模式可填 `model_id`、认证方式 `env` / `direct`、环境变量名或密码型 API 密钥），编辑模式读 `GET /api/resources/{id}` 回显完整记录、保存走 `PUT` 并保留其余字段；名称/兼容模式 endpoint/直填模式无已存密钥时的 api_key 必填，缺失时不发请求、聚焦首个缺失输入并显示 13 语内联与汇总文案；提交按钮不再因名称为空而禁用，由校验统一拦截。模型行提供「编辑」按钮，同屏只允许一个新建/编辑请求在途。 |
| 密钥语义 | 编辑时直填密钥留空保留已存密钥；切到环境变量模式且已存密钥时带 `clear_api_key: true`；「清除已保存密钥」显式带 `clear_api_key: true` 并提示保存后生效；重新输入密钥取消待清除标记。 |
| 文案 / 枚举 | `web/src/lib/copy/ops-copy.js` 13 语新增 15 个资源表单键；`web/src/lib/copy/enums-copy.js` 新增 `providerMode` 枚举分组（13 语）；`web/src/style.css` 补必填星号、sr-only、内联错误、无效边框与汇总提示（中性令牌、逻辑属性）。 |
| 文档 | `AGENTS.md` 码表计数 133 → **135**（129 → 131 个 Go 码/JSON-RPC 消息），补模型资源配置说明，web 基线更新为 47 spec / 1253 用例；`requirements.md` 新增 F9.7、资源 POST/PUT 端点行、两个机器码与码表对齐 135 计数、验收第 53 条；`README.md` / `README_cn.md` 补组织页模型资源配置说明。 |
| 用例 | 新增 `web/tests/model-config.spec.js`（纯函数规则）与 `web/tests/org-model.spec.js`（OrgView 新建/编辑、必填校验与焦点、密钥保留/清除/切换、旧记录与裸记录、取消、加载失败、并发守卫、同模式切换与缺失焦点目标）。 |

### 3. 校验（本机实跑）

| 项 | 结果 |
| --- | --- |
| `cd web && vitest run`（Node 22.24） | **47 spec / 1253 用例全绿** |
| `bun run test:coverage` | exit 0；四项 **100%**（16221 语句 / 3291 分支 / 658 函数 / 16221 行） |
| `cd web && bun run build` | 通过；主 JS 734.19 kB（gzip 276.38）、CSS 42.84 kB、three 753.47 kB |
| 13 语键集 | `copy-fallback.spec.js` / `copy-keys.spec.js` / `enums-copy.spec.js` 全绿；新增 `providerMode` 分组在 13 语齐备且不回落英文 |
| 样式守卫 | `tests/style.spec.js` 随全量套件通过（单色、逻辑属性、触控目标） |

## M73 — 模型资源与凭据契约的单测 / E2E 补全（2026-12-15）

### 1. 要求

1. 补齐模型凭据错误码与模型资源表单的单元测试（web）。
2. 完善桌面 E2E 与 stub / 跨仓库契约：模型凭据写语义、组织页模型资源创建/编辑/清除、本地化凭据失败。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| web 单测 | `web/tests/errors.spec.js` 新增两个模型凭据错误码可本地化断言；`web/tests/org-model.spec.js` 新增保存失败保留编辑草稿并显示本地化 `credential_encryption_unavailable` 用例。 |
| stub 凭据语义 | `desktop/e2e/stub/state.mjs` 新增 `modelKeys`（`resetState` 一并清空）；`desktop/e2e/stub/routes.mjs` 新增 `presentResource` / `applyModelCredential`：支持 `api_key` 写入、留空保留、替换、切换环境变量清除与显式 `clear_api_key`，响应与持久化剥离密钥/写控制字段，只按已存密钥派生 `api_key_configured`；矛盾组合（`api_key` 与 `clear_api_key`/`api_key_env` 同现）、非 `openai_compatible` 模式带直填 key、超长 key 回 400 `invalid_kind_config` 且不改动已存密钥。`desktop/e2e/contract/error-contract.mjs` 新增 `invalidKindConfig`；`desktop/e2e/driver/selectors.mjs` 的 `ERROR_KEYS` 增补 `invalid_kind_config`、`credential_encryption_unavailable`、`model_provider_credential_unavailable`。 |
| desktop 单测 | `desktop/tests/e2e-stub-http.spec.js` 覆盖非模型配置原样存储、模型凭据写入/派生/保留/替换/切环境变量/显式清除、拒绝非法组合且保留已存密钥；`e2e-stub-core.spec.js` 覆盖 `modelKeys` 初始化与重置、`ERROR_CONTRACT.invalidKindConfig`；`e2e-contract.spec.js` 契约键检查加入 `invalidKindConfig`。 |
| 契约 E2E | `desktop/e2e/specs/stub-contract.spec.js` 新增两条：写密钥剥离且仅回 `api_key_configured`（并验证保留与清除）；矛盾凭据回 `invalid_kind_config`。`cross-repo-contract.spec.js` 新增一条：矛盾模型凭据在 stub 与真实 agenthub 上均回 `invalid_kind_config`。 |
| 桌面旅程 | `desktop/e2e/specs/org-channels.spec.js` 新增两条真实旅程：模型资源创建（缺失必填项时不发 POST、显示内联与汇总文案并聚焦 `resource-name`）→ 直填密钥创建（列表无明文）→ 编辑保留密钥 → 显式清除；以及注入 503 `credential_encryption_unavailable` 后显示本地化文案并在 `finally` 复原场景。`openOrg()` 改为 `remount`，避免同一 hash 下上一条草稿泄漏。 |
| 文档 | `AGENTS.md` 同步 web 基线（47 spec / 1255 用例、3292–3293 分支）与 desktop 基线（26 spec / 509 用例、3780 语句 / 1397 分支 / 265 函数），并记录 stub 模型凭据写语义；`desktop/e2e/README.md` 更新为 16 specs / 151 cases、契约 20 cases（16 + 4）与 Case matrix；`requirements.md` 第 52、53 条同步模型契约与 E2E 覆盖。 |

### 3. 校验（本机实跑）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test:coverage` | **47 spec / 1255 用例全绿**；四项 **100%**（16221 语句 / 3292–3293 分支 / 658 函数 / 16221 行；两次分支实测 3292 与 3293） |
| `cd desktop && bun run test:coverage` | **26 spec / 509 用例全绿**；四项 **100%**（3780 / 1397 / 265 / 3780） |
| `make e2e-contract` | **20 passed / 131 skipped**（`stub-contract` 16 + `cross-repo-contract` 4） |
| `make e2e`（去除 `HTTP(S)_PROXY` 等代理变量） | **16 spec / 151 用例全绿**（168.26s）；新增两条模型旅程与两条契约用例通过，`run.json` 记 `status: finished`、`nativeDriverPortReleased: true` |
| 截图 | 整轮 `make e2e` 的 `screenshots.spec.js` 会重拍 32 张；按仓库惯例已 `git checkout -- screenshots` 还原，不纳入本轮改动 |

## M74 — 完整度评估 v13「4. 本轮发现」修复（2026-12-15）

### 1. 要求

按 v13 评估修复 P3-1…P3-4，并闭合 v12 遗留的 P3-1（8 处无兜底的 `errorMessage()` 调用点）
与 P3-2（`requirements.md` 端点表的「或旧服务端」口径）。v12 P3-3（图册版本戳重拍）未在本轮范围，
`v1.12.0` 的图册仍需随下一发布 commit 重拍。F17.7 沿用未闭合。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| P3-1 | `web/src/lib/model-config.js` 新增 `setModelProviderMode` / `effectiveProviderMode`：切出 `openai_compatible` 时删除已输入的 `api_key`，`buildModelKindConfig` 对非 `openai_compatible` 也兜底剥离 `api_key`；`OrgView.vue` 的 `setModelField('provider_mode', …)` 改走 `setModelProviderMode`。新增切回 `mock` 清掉载荷密钥的纯函数与组件用例。 |
| P3-2 | `model-config.js` 新增 `isHTTPURL`、`ENV_NAME_RE`、`invalidFieldPaths`，镜像服务端 `validateModel` 的三条硬规则（`provider_mode` 白名单、`openai_compatible` 的 endpoint 非空且为 http(s) URL、`api_key_env` 合法环境变量名）；`OrgView.vue` 增加 `invalidFields` / `hasInvalidFields`，`fieldErrors` 改返回本地化文案，非必填非法项不发请求、聚焦首个非法输入（`#resource-provider-mode` / `#resource-endpoint` / `#resource-api-key-env`）并挂 `aria-invalid` / `aria-describedby` 与内联错误。`ops-copy.js` 13 语新增 `resourceInvalidSummary` / `resourceInvalidEndpoint` / `resourceInvalidProviderMode` / `resourceInvalidApiKeyEnv`。 |
| P3-3 | `desktop/e2e/stub/routes.mjs` 新增 `modelText` / `modelProviderMode` / `isHTTPURL` / `invalidModelConfig` / `validateModelCredential`，在 POST/PUT 任何变更前按 `validateModel` 拒绝：未知 `provider_mode`、`openai_compatible` 缺 endpoint 或非 http(s)（endpoint 先取 `kind_config.model.endpoint` 再取 entry `endpoint`）、非法 `api_key_env`、`api_key` 与 `clear_api_key` / `api_key_env` 互斥、超过 4096 字节、非 `openai_compatible` 携带 `api_key`，统一回 400 `invalid_kind_config`；`desktop/tests/e2e-stub-http.spec.js` 补合法 http + entry endpoint 与七类非法描述符用例；`stub-contract.spec.js` 与 `cross-repo-contract.spec.js` 各新增一条非法模型描述符契约（stub 与真 agenthub 同断言）。 |
| P3-4 | `tasks.spec.js` 清空任务用例先等效果（stub 的 kept 横幅、DELETE 与重新 GET）再等对话框消失，改用 `waitForGone(..., info.timeoutMs)`（30s 而非默认 10s）；`tasks.spec.js` 取消清空与 `threads.spec.js` 两处取消对话框关闭同样改用 `waitForGone(..., info.timeoutMs)`，避免满负载下的 read-after-effect 超时。 |
| v12 P3-1 | 8 处 `errorMessage(code)` 调用补 `\|\| errorMessage('internal_error')` 兜底：`ChannelsView.vue:97/150`、`LoginView.vue:102`、`TaskListView.vue:121`、`ThreadListView.vue:113/144`、`ThreadView.vue:437`、`DeliveryList.vue:34`；并为每处补数字码/空文案拒绝的兜底渲染用例（`views.spec.js` / `thread-delete.spec.js` / `task-clear.spec.js` / `components.spec.js`）。 |
| v12 P3-2 | `requirements.md:313` 端点表由「无手册或旧服务端 404 `not_found`」删成「无手册 404 `not_found`」。 |
| 文档 | `AGENTS.md` 同步 web 基线（47 spec / **1268** 用例、16296 语句 / 3349 分支 / 662 函数）与 desktop 基线（26 spec / **510** 用例、3822 语句 / 1418 分支 / 270 函数）；`desktop/e2e/README.md` 更新为 16 specs / **153** cases、契约 **22** cases（17 + 5）与 Case matrix；`requirements.md` F9.7、验收第 52/53 条同步本地校验/描述符契约。 |

### 3. 校验（本机实跑）

| 项 | 结果 |
| --- | --- |
| `cd web && vitest run`（Node 22.24） | **47 spec / 1268 用例全绿** |
| `vitest run --coverage`（并行 / `--no-file-parallelism`） | exit 0；四项 **100%**（16296 语句 / 3349 分支 / 662 函数 / 16296 行；两次分支均 3349） |
| `cd web && vite build` | 通过 |
| `cd desktop && vitest run --coverage` | **26 spec / 510 用例全绿**；四项 **100%**（3822 语句 / 1418 分支 / 270 函数 / 3822 行） |
| `E2E_CONTRACT_ONLY=1 node e2e/run.mjs` | **22 passed / 131 skipped**（16 spec / 153 cases；`stub-contract` 17 + `cross-repo-contract` 5） |
| `make e2e`（去除 `HTTP(S)_PROXY` 等代理变量） | **16 spec / 153 用例全绿**（172.46s）；`run.json` 记 `status: finished`、`platform: linux`、`nativeDriverPortReleased: true`；跑完已 `git checkout -- screenshots` 还原重拍的 32 张图 |
| live 跨仓库契约 | 未执行（本机未启动真 agenthub；`cross-repo-contract` 的新断言已在 stub 模式跑绿，CI `contract-live` 沿用同一组用例） |

## M75 — 采用 impeccable 建立 UI 质量门禁 + 对比度缺陷修复（2026-12-18）

### 1. 要求

用 impeccable（`4.9.1`）为工作台建立持续 UI 质量门禁（源码 + 渲染扫描，CI STRICT），并用它真实审查 UI、修复发现的问题。源码扫描基线为 0 findings；渲染扫描须覆盖登录页与 dev-only 夹具页的亮/暗两主题。

### 2. 改动

| 项 | 改动 |
| --- | --- |
| 依赖与脚本 | `web/package.json` 精确锁定 `devDependencies.impeccable: "4.9.1"`（禁 `@latest`），新增 `audit`（源码扫 `src` + `index.html`）与 `audit:live`（扫 `IMPECCABLE_URL`）脚本；`web/bun.lock` 锁定 impeccable 与各平台 `@impeccable/cli-*`。 |
| 门禁脚本 | 新建 `scripts/impeccable.sh`（由 loop 范本改造）：`find_chromium` 依次找 `PUPPETEER_EXECUTABLE_PATH` / `IMPECCABLE_BROWSER` / Playwright 缓存 / 系统浏览器；`check_findings` 显式解析 JSON，任一 finding（含 advisory）退出 1；`AB_IMPECCABLE_STRICT=1` 时找不到浏览器硬失败；源码扫描 + 逐 URL 渲染扫描。 |
| 设计契约 | 新建 `web/DESIGN.md`（单色/密度/中性 glow/绑定真实状态 pulse/44px 触控/13 语 RTL 的意图说明与白名单表）、`web/.impeccable/config.json`（telemetry 关、designSystem 开、ignoreRules 初始为空）。 |
| 渲染夹具 | 新建 `web/fixture.html`：dev-only，用真实类名渲染按钮/卡片/消息/状态点/表单/表格，`?theme=dark` 切暗色；放 web 根目录（非 public/），dev 可访问、不进 `dist/`；夹具自带标题 rhythm 样式避免误报。 |
| UI 缺陷修复 | 渲染扫描发现 `--text-3` 次级文本明暗两套均 4.2–4.3:1（低于 WCAG AA 4.5:1）：暗色 `rgba(255,255,255,0.44)` → `0.52`、亮色 `rgba(0,0,0,0.52)` → `0.60`（≈5.5–5.7:1），仍在中性与明度轴上；`prefers-contrast: more`（0.66/0.68）本就更高，不变。修复记入 `DESIGN.md` Changelog。 |
| Makefile / CI | `Makefile` 加 `web-audit`（`URL="..."` 可传渲染目标）；`.github/workflows/ci.yml` 新增独立 `impeccable` job：frozen 安装 → 源码扫描 → setup-chrome → 起 dev server → 渲染扫描工作台 + 夹具亮/暗（`AB_IMPECCABLE_STRICT=1`、`IMPECCABLE_BROWSER`）→ build 后断言 `dist/fixture.html` 不存在。 |
| 文档 | `requirements.md` 加 N11；`README.md` / `README_cn.md` 的 Test 章节加 UI 门禁小节；`AGENTS.md` 前端硬约定、目录树、常用命令同步。 |

### 3. 校验（本机实跑）

| 项 | 改动前 | 改动后 |
| --- | --- | --- |
| 源码扫描（impeccable 4.9.1） | 0 findings | 0 findings |
| 渲染扫描 `/`（登录页） | 1 finding（`div.divider` 低对比度） | 0 findings |
| 渲染扫描 `/fixture.html`（亮） | 7 findings（2 低对比度 + 5 heading-rhythm） | 0 findings |
| 渲染扫描 `/fixture.html?theme=dark` | 低对比度 | 0 findings |
| `make web-audit` | — | 通过（`[]`，退出码 0） |
| `cd web && bun run build` | — | 通过；`dist/fixture.html` 不存在 |
| `cd web && bun run test`（Node 22.24） | — | 47 spec / 1268 用例全绿 |
| `cd web && bun run test:coverage`（Node 22.24） | — | exit 0，四项 100%（16296 语句 / 3349 分支 / 662 函数 / 16296 行） |

> 本机 Node 20.19 跑测试会触发 jsdom 30 / undici 的 `createZstdDecompress` 环境错误（AGENTS.md 已记载，需 Node ≥22.15）；以上测试/覆盖率以 Node 22.24.0 为准。CI 的 impeccable job 未在本机 GitHub Actions 实跑，CI 配置以 YAML 解析校验 + 与本机同命令实跑为依据。

## M76 — 侧边栏同步显示 agent / dsh 运行时版本（2026-12-21）

### 1. 要求

参考 agenthub 最新运行时版本能力，在 agentbuddy 侧边栏左下角同步显示：与桌面应用版本同一行追加 `/healthz` 的 `agentVersion` / `dshVersion`（`agent X · dsh Y`）；字段缺失时隐藏对应片段。仅消费 agenthub `/healthz`，不在客户端轮询 agent-cloud，也不改 Rust 环回代理。

### 2. 改动

| 项 | 改动 |
| --- | --- |
| 侧边栏 | `web/src/components/Sidebar.vue` 挂载时并行读取 `getUpgrade()` 与 `checkHealth()`；保存 `agentVersion` / `dshVersion`，`componentVersions` 拼接 `agent … · dsh …`，`versionLabel` 与桌面版本同一行用 ` · ` 连接；缺失字段省略，`/healthz` 失败静默保留原版本行。`web/src/style.css` 给 `.sidebar-version` 加单行省略与 `title` 完整文本。 |
| 单测 | `web/tests/components.spec.js` 新增 4 条：双字段追加、仅单字段/缺失隐藏、无桌面版本戳仍显示运行时版本、`/healthz` 失败且无版本戳时隐藏整行。 |
| 桌面桩与契约 | `desktop/e2e/stub/fixtures.mjs` 的 `healthz` 补 `agentVersion` / `dshVersion`；`desktop/e2e/contract/route-probes.mjs` 与 `desktop/e2e/specs/stub-contract.spec.js` 断言新键；`desktop/tests/e2e-stub-http.spec.js` 校验桩返回新字段；`desktop/e2e/specs/settings-i18n-theme.spec.js` 在设置页旅程中校验侧边栏显示（stub 与 live 分支）。 |
| 文档 | `requirements.md` F2.3 补侧边栏运行时版本与缺失隐藏语义；`README.md` / `README_cn.md` 功能列表同步并完成双语逐项对齐（标题层级、表格、代码块、行内代码顺序、强调标记与数字写法）；`desktop/e2e/README.md` 的 `settings-i18n-theme` 覆盖说明更新；`AGENTS.md` 同步 web 用例与覆盖率量级基线。 |

### 3. 校验（本机实跑，Node 22.24.0）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | 47 spec / 1279 用例全绿 |
| `cd web && bun run test:coverage` | exit 0；四项 100%（16329 语句 / 3368 分支 / 665 函数 / 16329 行） |
| `cd web && bun run build` | 通过 |
| `cd desktop && bun run test:coverage` | 全绿；`e2e/**` 与 `scripts/**` 四项 100% |
| `cd desktop && E2E_CONTRACT_ONLY=1 bun run test:e2e` | 2 spec 通过 / 14 跳过；24 用例通过（`stub-contract` 18 + `cross-repo-contract` 6）、132 跳过 |
| `make e2e`（去除代理环境变量） | 16 spec / 156 用例全绿（188.21s）；完整桌面旅程通过；重拍的 32 张截图已 `git checkout -- screenshots` 还原 |

> 本机默认 Node 为 20.19.5；以上提交测试与覆盖率均显式用 Node 22.24.0 运行，避开 jsdom 30 / undici 的 `createZstdDecompress` 环境错误。本轮仅改前端、测试与文档，无 Rust 源码改动。

## M77 — 补齐单元测试与桌面 E2E 覆盖（2026-12-21）

### 1. 要求

不改产品代码，仅针对现有 F1–F20 行为扩充单元测试与桌面 E2E 覆盖（含契约探测与错误路径），补齐调度运行历史在确定性 stub 中的支撑行为。

### 2. 改动

| 项 | 改动 |
| --- | --- |
| web 单测 | `web/tests/api.spec.js` 补 `subscribeRouterEvents` / `subscribeSandboxEvents` 无业务 handler 时的帧与错误不抛出分支；`web/tests/round4.spec.js` 补 KnowledgeView 错误横幅重试重新加载、ThreadView 退订 `feature_unavailable` / `ticket_not_found` 视为已完成且控件消失、OrgView skill 读取失败不影响其它列与错误 kind 行过滤用例。 |
| stub 与单测 | `desktop/e2e/stub/routes.mjs` 的 `POST /api/schedules/{id}/run` 对存在的目标创建关联 `sourceId` 的触发器与 `running` ticket（空 goal 回落空 body，未知 id 不建行），使运行历史 / 取消 / 交还可在 stub E2E 中到达；`desktop/tests/e2e-stub-http.spec.js` 断言关联字段、空 goal、未知 id 容忍及生成 ticket 的交还 / 取消。 |
| 桌面 E2E | `threads.spec.js` 补停止委派成功、404 `not_found` 当作已完成、500 保留控件；`connectors.spec.js` 补拒绝停放动作并清空队列且不误调 approve；`computers-schedules.spec.js` 补触发器详情展开/折叠与请求计数、立即运行 → 运行历史 → ticket 详情 → 取消、交还置为等待、策略 PUT 后回读；`org-channels.spec.js` 补技能手册原地打开、缓存复用、缺失手册提示；`persona-knowledge-files.spec.js` 补知识读取错误横幅重试；`settings-i18n-theme.spec.js` 补拒绝执行节点风险确认不发保存请求。 |
| 文档 | `desktop/e2e/README.md` 更新 16 specs / **165** cases、契约 **24** cases 与各 spec 覆盖说明；`AGENTS.md` 同步 web（47 spec / **1286** 用例、16329 语句 / 3375 分支 / 665 函数）与 desktop（27 spec / **532** 用例、4052 语句 / 1527 分支 / 291 函数）基线；`requirements.md` 验收第 52 条同步契约 24 条（`stub-contract` 18 + `cross-repo-contract` 6）。 |

### 3. 校验（本机实跑，Node 22.24.0）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **47 spec / 1286 用例全绿** |
| `cd web && bun run test:coverage` | exit 0；四项 **100%**（16329 语句 / 3375 分支 / 665 函数 / 16329 行） |
| `cd desktop && bun run test` | **27 spec / 532 用例全绿** |
| `cd desktop && bun run test:coverage` | exit 0；`e2e/**` 与 `scripts/**` 四项 **100%**（4052 语句 / 1527 分支 / 291 函数 / 4052 行） |
| `cd desktop && E2E_CONTRACT_ONLY=1 bun run test:e2e` | 2 spec 通过 / 14 跳过；**24 用例通过**（`stub-contract` 18 + `cross-repo-contract` 6）、141 跳过（165 用例） |
| `cd desktop && bun run test:e2e`（去除代理环境变量） | **16 spec / 165 用例全绿**（191.90s）；`run.json` 记 `status: finished`、`platform: linux`；重拍的截图已 `git checkout -- screenshots` 还原 |

> 首次完整桌面 E2E 在 `connect.spec.js` 不可达探测后的 afterEach 处遇到 WebDriver 偶发超时并导致会话失效；单独复跑 `connect.spec.js` 与完整复跑均通过。本轮仅改测试、stub 支撑与文档，无产品源码改动。

## M78 — 完整度评估 v18「4. 本轮发现」修复（2026-12-21）

### 1. 要求

按 v18 评估修复 P3-3（侧边栏 `/healthz` 加低频轮询）、P3-4（Go `TrimSpace` 与 JS `trim()` 空白集差异）、P3-5（`AGENTS.md` 分支基线仍写单值）。P3-1 / P3-2 / P3-6 不在本轮范围。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| P3-3 | `web/src/components/Sidebar.vue`：运行时版本在挂载时读取后，每 5 分钟（`RUNTIME_VERSION_POLL_MS`）轮询一次 `/healthz`，`onBeforeUnmount` 清理定时器；注释改为说明低频刷新而非「下次导航」语义。`web/tests/components.spec.js` 新增假定时器用例：挂载后 5 分钟内不重复请求、到点刷新版本串、卸载后不再请求。 |
| P3-4 | `web/src/lib/model-config.js` 与 `desktop/e2e/stub/routes.mjs` 改用 Go `strings.TrimSpace` 的空白集（含 U+0085、不含 U+FEFF）；客户端发送前裁剪直填 `api_key`，本地 4096 字节上限与桩校验按裁剪后的键计算。`web/tests/model-config.spec.js`、`desktop/tests/e2e-stub-http.spec.js`、`desktop/e2e/specs/cross-repo-contract.spec.js` 补 U+FEFF / U+0085 载荷（含跨仓库契约接受前导 U+0085 的 4096 字节键，并清理创建行）。 |
| P3-5 | `AGENTS.md` 的 web 分支基线改为区间 `3377–3378`，desktop 改为区间 `1526–1527`，并更新确定性数字（web 1287 用例 / 16342 语句 / 665 函数；desktop 532 用例 / 4056 语句 / 291 函数）。 |
| 文档 | `requirements.md` F2.3 补低频刷新语义，验收第 52 条契约改为 25 条（`stub-contract` 18 + `cross-repo-contract` 7），第 53 条补 Go 空白集裁剪；`desktop/e2e/README.md` 更新 16 specs / 166 cases、契约 25 cases；`web/tests/components.spec.js` 与 `desktop/e2e/README.md` 同步计数。 |

### 3. 校验（本机实跑，Node 22.24.0）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test:coverage`（并行 / 串行） | **47 spec / 1287 用例全绿**；四项 **100%**（16342 语句 / 3377–3378 分支 / 665 函数 / 16342 行） |
| `cd desktop && bun run test:coverage`（并行 / 串行） | **27 spec / 532 用例全绿**；四项 **100%**（4056 语句 / 1526–1527 分支 / 291 函数 / 4056 行） |
| `cd desktop && E2E_CONTRACT_ONLY=1 bun run test:e2e` | **25 passed / 141 skipped（166）**（`stub-contract` 18 + `cross-repo-contract` 7） |
| `cd web && bun run build` | 通过（主 JS 741.54 kB，gzip 278.95 kB） |

## M79 — 修复流水线 live agenthub 契约的直填密钥用例（2026-12-21）

### 1. 要求

修复 CI `contract-live` 中 `cross-repo-contract` 的直填模型密钥用例返回
`503 credential_encryption_unavailable`、期望 `200/201` 导致流水线失败的问题。

### 2. 改动

| 项 | 改动 |
| --- | --- |
| CI | `.github/workflows/ci.yml` 的 `contract-live` job 为启动的 agenthub 补 `AGENTHUB_ENCRYPTION_KEY`（固定 ≥32 字节 e2e 密钥），让直填密钥走到加密落库而不是 503。 |
| 文档 | `desktop/e2e/README.md` 说明 live 契约中的直填密钥用例要求服务端配置 `AGENTHUB_ENCRYPTION_KEY`，并同步 `cross-repo-contract` 的覆盖说明；`requirements.md` 验收第 52 条同步。 |

### 3. 校验（本机实跑）

| 项 | 结果 |
| --- | --- |
| 复现（无 `AGENTHUB_ENCRYPTION_KEY` 的隔离 agenthub） | `cross-repo-contract` **1 failed / 6 passed**，失败为直填密钥返回 `503 credential_encryption_unavailable`，与流水线报错一致 |
| 修复环境（同服务端设置 `AGENTHUB_ENCRYPTION_KEY=e2e-test-encryption-key-at-least-32-bytes`） | `E2E_BACKEND=live E2E_CONTRACT_ONLY=1` 下 `cross-repo-contract` **7 passed** |
| `.github/workflows/ci.yml` | YAML 解析通过 |

## M80 — 完整度评估 v20「4. 本轮发现」修复（2026-12-21）

### 1. 要求

按 v20 评估 §4.2 修复 P3-1（通道新建省略 `enabled`）、P3-2（桩未复刻严格解码器与裸数组信封）、P3-3（侧边栏运行时版本文案硬编码英文）、P3-4（`AGENTS.md` 覆盖率基线过期）、P3-5（文档零更新）。P3-6 发版与 P3-7 图册版本戳不在本轮范围。

### 2. 修复

| 项 | 改动 |
| --- | --- |
| P3-1 | `web/src/views/ChannelsView.vue` 新建载荷补 `enabled: true`（Go `bool` 零值为 `false`，省略会使新通道拒绝 webhook）。开关仍只发 `kind` / `name` / `enabled` / `config` / `signingKeyEnv` / `threadId`；`destination` / `participants` 仍走 `config`。`SchedulesView` 继续同时接受裸数组与 `{schedules}`。`web/tests/views.spec.js` 断言新建带 `enabled: true`。 |
| P3-2 | `desktop/e2e/stub/routes.mjs` 的通道写入按 agenthub `channelRequest` 六字段解码，未知字段 / 类型错误 / 畸形 JSON 回 400 `bad_request`；省略 `enabled` 按零值存 `false`；PUT 合并语义对齐服务端。`GET /api/channels`、deliveries、`GET /api/schedules` 回裸数组。`fixtures.mjs` 的 `/healthz` 补齐 21 键，通道行改用 `config`。`route-probes.mjs` 同步信封与键集。`desktop/tests/e2e-stub-http.spec.js` 覆盖严格解码、合并与裸数组。 |
| P3-3 | `Sidebar.vue` 的运行时标签、`stale` / `mixed` 与 tooltip「更新于」走 `shell-copy.js` 五枚 13 语键；`updatedAt` 经 `formatTime(value, lang)` 格式化。`components.spec.js` 覆盖中文与非法时间戳；`copy-keys.spec.js` 钉住五处 `t()`；`settings-i18n-theme.spec.js` 改为按当前语言解析 copy 键。 |
| P3-4 | `AGENTS.md` 更新 web（47 spec / **1295** 用例、16457 语句、3402–3403 分支、665 函数）与 desktop（27 spec / **535** 用例、4137 语句、1579–1580 分支、294 函数）基线，并把 copy-keys 字面量计数改为 627、探针数改为 82。 |
| P3-5 | `README.md` / `README_cn.md` 补运行时版本本地化与通道/调度契约；`requirements.md` 更新 F2.3、F6.2、F13.6 与接口表，并新增验收第 54 条；`desktop/e2e/README.md` 更新 16 specs / **167** cases，记录 live 模式需要可发送的 `demo-agent` 以及「先上传再删除」文件旅程。 |

### 3. 校验（本机实跑，Node 22.24.0）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **47 spec / 1295 用例全绿** |
| `cd web && bun run test:coverage`（并行 / 串行） | 四项 **100%**（16457 语句 / 3402–3403 分支 / 665 函数 / 16457 行） |
| `cd web && bun run build` | 通过（主 JS 743.76 kB，gzip 279.67 kB；CSS 42.91 kB；three 753.47 kB） |
| `cd desktop && bun run test` | **27 spec / 535 用例全绿** |
| `cd desktop && bun run test:coverage`（并行 / 串行） | 四项 **100%**（4137 语句 / 1579–1580 分支 / 294 函数 / 4137 行） |
| `cd desktop && E2E_CONTRACT_ONLY=1 bun run test:e2e` | **25 passed / 142 skipped（167）**（`stub-contract` 18 + `cross-repo-contract` 7） |
| `cd desktop && bun run test:e2e`（去除代理环境变量） | **16 spec / 167 用例全绿**（191.83s）；`run.json` 记 `status: finished`、`platform: linux`；重拍的截图已 `git checkout -- screenshots` 还原 |

## M81 — 同步 agenthub 文件附件能力：任务续答支持文件附件（2026-12-29）

### 1. 要求

参考 agenthub 最近一次「演练场支持文件附件」变更（任务续答接受 `type=file` 分段，来源分内联 base64 与共享文件 URI，拒绝码统一为 `file_too_large` / `file_unsupported` / `file_not_found` / `files_disabled` / `payload_too_large` 等），同步更新 agentbuddy：任务续答请求体改为 agenthub 的 `TaskResumeParams` 形状并支持携带文件附件；桌面 E2E 桩严格解码续答请求并按服务端语义解析附件；补齐 web / desktop 单测、桌面 E2E 与文档。agentbuddy 无演练场页面，因此不新增 `/a2a` 发送面；会话消息附件（F12.2 `[[asset:…]]` 标记）保持原样。

### 2. 改动

| 项 | 改动 |
| --- | --- |
| 续答 API | `web/src/lib/api.js` 的 `resumeTask(id, text, parts)` 改为发送 `{ message: { role: 'user', parts } }`（空文本且无附件时 `parts` 为空数组），并在发送前按 64 KiB 请求体上限预检，超限本地抛 `payload_too_large` / 413 不发请求 |
| 附件纯函数 | 新增 `web/src/lib/attachments.js`：拾取项构造与顺序追加、内联项批量上传为共享文件 URI 项、上传前按 `filesLimit()` 的 `maxBytes` 预检（超限 `file_too_large` 且保留项）、上传失败保留项并记录错误码、分块 base64、`attachmentPart()`（`type=file`，URI / 内联两种）与保序去空的 `buildAttachmentParts()` |
| 选择器组件 | 新增 `web/src/components/AttachmentPicker.vue`：13 语选择 / 上传 / 上传中 / 提示 / 列表 / 已上传标记 / 移除；上传中禁用拾取、上传、移除；错误经 `errors.js` 本地化；`defineExpose(getAttachments, clear, uploadAll)`；`web/src/style.css` 追加附件样式（单色令牌、逻辑属性、触控目标 ≥44px） |
| 任务详情 | `web/src/views/TaskTraceView.vue` 审批卡片接入 `AttachmentPicker`：提交时把附件转为 file 分段、成功清空回答与附件、失败显示本地化 `resumeError` 且保留已填回答与附件 |
| 文案 | `web/src/lib/copy/files-copy.js` 13 语新增 7 个附件键（`attachmentPick` / `attachmentUpload` / `attachmentUploading` / `attachmentHint` / `attachmentLabel` / `attachmentUploaded` / `attachmentRemove`），并把 `fileUnsupported` 文案对齐 agenthub 语义（「不支持该文件类型」） |
| web 单测 | `web/tests/api.spec.js` 断言新请求体、空批准、文件分段与 64 KiB 本地拒绝；新增 `web/tests/attachments.spec.js` 覆盖纯函数与组件正常 / 失败 / 禁用 / 重入 / 超限 / 清理路径；`web/tests/views.spec.js` 覆盖内联附件续答、共享文件上传后以 URI 续答、拒绝保留回答与附件及无机器码回落 |
| 桌面桩 | `desktop/e2e/stub/routes.mjs` 的 `POST /api/tasks/{id}/resume` 按 agenthub `TaskResumeParams` 严格解码（未知字段 / 类型错误 / 畸形 JSON → 400 `bad_request`，超 64 KiB → 413 `payload_too_large`）；内联 base64 校验（标准 / 无填充、去空白，非法 → 415 `file_unsupported`）；`uri` 仅接受 `file_<id>` 与 `/api/files/{id}[/content]`（否则 415），未知共享文件 404 `file_not_found`；保留 `task_not_found` / `task_not_resumable` |
| 契约与桌面 E2E | `desktop/e2e/contract/route-probes.mjs` 续答探针改发真实载荷；`desktop/tests/e2e-stub-http.spec.js` 补严格解码、空 / 纯文本续答、内联与 URI 附件、415 / 404 / 413 与任务状态拒绝；`desktop/e2e/specs/tasks.spec.js` 保留纯文本续答并新增共享文件附件续答旅程 |
| 文档 | `README.md` / `README_cn.md` 功能列表同步续答附件语义（双语逐项对齐）；`requirements.md` 扩写 F4.3 并新增验收第 55 条；`desktop/e2e/README.md` 更新 16 specs / **168** cases 与 `tasks` 覆盖说明；`AGENTS.md` 同步 web（48 spec / **1322** 用例、16789 语句、3463 分支、678 函数、copy-keys 635 处）与 desktop（27 spec / **541** 用例、4235 语句、1657 分支、300 函数）基线 |

### 3. 校验（本机实跑，Node 22.24.0）

| 项 | 结果 |
| --- | --- |
| `cd web && bun run test` | **48 spec / 1322 用例全绿** |
| `cd web && bun run test:coverage` | exit 0；四项 **100%**（16789 语句 / 3463 分支 / 678 函数 / 16789 行） |
| `cd web && bun run build` | 通过（主 JS 752.11 kB，gzip 282.52 kB；CSS 43.59 kB；three 753.47 kB） |
| `cd web && bun run audit` | 0 findings（`[]`） |
| `cd desktop && bun run test` | **27 spec / 541 用例全绿** |
| `cd desktop && bun run test:coverage` | **27 spec / 541 用例全绿**；四项 **100%**（4235 语句 / 1657 分支 / 300 函数 / 4235 行） |
| `cd desktop && E2E_CONTRACT_ONLY=1 bun run test:e2e` | **25 passed / 143 skipped（168）**（`stub-contract` 18 + `cross-repo-contract` 7） |
| `cd desktop && bun run test:e2e`（去除代理环境变量，重建 `e2e-isolation` 调试二进制） | **16 spec / 168 用例全绿**（175.46s）；新增附件续答旅程通过；重拍的截图已 `git checkout -- screenshots` 还原 |
