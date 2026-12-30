# AGENTS.md — agentbuddy（统一 Agent 工作台桌面客户端）

工程上下文入口，渐进式披露：本文件只给骨架与硬性约束；配置细节看 `README.md`，
行为契约看 `requirements.md`，实施记录看 `task.md`。

## 概述

`agentbuddy` 是 **Tauri v2 桌面外壳 + Vue 3 工作台前端**的桌面客户端（Linux / Windows / macOS）。
**自身无后端、无数据库**：它把 `http://127.0.0.1:<随机端口>` 上的相对请求环回转发到用户配置的
`agenthub` 服务端，从而复用 agenthub 的认证、A2A 编排、注册中心与任务状态机。

- 后端（别人的）：`agenthub`（Go 1.27 + PostgreSQL）。本仓库 **不 import** agenthub，只经 HTTP 对话。
- 前端：Vue 3.5 + Vite 5（**bun 1.4.4+** 运行时，弃用 npm/Node）；16 屏工作台；**13 种语言**；
  **纯黑/白/灰单色**；无 UI 组件库、无 CSS 框架，样式全部手写于单个 `web/src/style.css`。
- 桌面外壳：`desktop/src-tauri`（**Rust + Tauri v2**，出向 TLS 由 rustls + webpki-roots ≥1.0.10 校验），**不含后端、不含数据库**，用环回反向代理把
  同一份工作台对着用户指定的服务端打开；外壳自有文案同样 13 语。

## 架构（两端协作）

```
┌───────────────────────────────┐          ┌──────────────────────────────────┐
│ agentbuddy 桌面客户端           │          │ agenthub 服务端（常驻）             │
│  ── 触达 / UI 层 ──             │   SSE /  │  ── 执行 / 编排层 ──               │
│  • 窗口 / 托盘 / 系统通知        │   HTTP   │  • agent 长驻运行时（adapter）      │
│  • 语音采集与播放               │ ───────► │  • 任务推进 / HITL park-resume     │
│  • avatar / persona 渲染        │ ◄─────── │  • SSE Broker、push                │
│  • 轮询聚合（无全局事件流）      │          │  • channels / connectors / speech  │
└───────────────────────────────┘          └──────────────────────────────────┘
         │                                              │
         └── loopback proxy（axum, 127.0.0.1:0）────────┘
             └─ /__shell/notify ──► 系统通知（标题由工作台按当前语言解析）
```

外壳只认**前缀**（`/api`、`/a2a`、`/healthz`、`/.well-known`），其余路径一律 SPA 回退到 `index.html`，
因此**服务端新增 `/api/*` 端点不需要改桌面端代码**（本轮新增的 `/api/channels*`、
`/api/connectors*`、`/api/threads/{id}/audio` 全部被 `/api` 覆盖）。

## 目录

```
web/                        Vue 3 工作台（bun + vite）
  src/App.vue               全局壳：镜像 <html lang|dir>、启动 ActivityMonitor
  src/router.js             17 条路由 + 登录守卫
  src/style.css             唯一全局样式表（单色令牌 + 全站样式）
  src/lib/                  语言、copy、api、stores、monitor、notifications、voice、files-limit
  src/lib/copy/scheduler-copy.js  调度器文案（13 语，合并进 hub / errors 命名空间）
  src/views/                16 屏（SchedulesView 含调度水位 / 运行历史 / 触发流 / 策略四区块；
                            FilesView 为共享文件（上传 / 列表 / 下载 / 删除）；
                            KnowledgeView 为只读知识片段列表；
                            OrgView 为「目录 / 拓扑」两标签（拓扑面板见下文「拓扑面板」）；
                            AbilitiesView 把 MCP / Skill 绑定到 agent 并下发能力包）
  src/components/           共享组件
  tests/                    Vitest（含 style 单色守卫、copy-fallback 13 语完整性、
                            api-usage 导出引用守卫、round4 六面接线回归；
                            smoke.e2e.spec.js 用真 socket + node:http 桩跑真客户端）
  DESIGN.md                 impeccable 设计契约（单色/密度/动效的刻意选择 + 规则白名单理由）
  .impeccable/config.json   impeccable 配置（telemetry 关、designSystem 开、ignoreRules）
  fixture.html              dev-only 渲染夹具（真实类名，无后端/登录；不进 dist）
scripts/
  impeccable.sh             impeccable 门禁：源码扫描 + 可选渲染扫描 + findings 硬失败
desktop/
  scripts/                  发布期 Node 脚本（stamp / make-icon / 签名注入与校验 / latest-json）
  tests/                    Vitest：上述脚本的**进程内**用例 + cli.spec.js 的真子进程入口用例
                            + e2e-platform.spec.js（E2E 平台权威判定，纯函数、无驱动）
  vitest.config.js          仅覆盖 scripts/**，与 web 的 src 闸门互不相干
  src-tauri/src/            Rust：config / session / single / proxy / executor / tray / notify / i18n
  src-tauri/assets/         shell.html（连接页 + 关于页）
  frontend-stub/            启动占位页（tauri.conf.json 的 frontendDist）
```

## 硬性约定

### 前端（web/）

- **文案**：`src/lib/copy/*-copy.js`，13 语（`en zh zh-TW es fr de it ru ja ko pt ar hi`）。
  `use-copy.js` 的 `resolve()` 用 `{...copy.en, ...copy[lang]}` 浅合并 + **en 兜底**。
  **禁止在模板里硬编码自然语言**。
- **主题**：`:root` 为暗色基础值，`[data-theme='light']` 在文件末尾**成对**翻转同一批令牌；
  **默认主题为 light**（无存储偏好时），由 `web/index.html` 预绘制脚本与 `ThemeToggle` 设定
  `document.documentElement.dataset.theme='light'`，`agentbuddy.theme` 持久用户选择。
  新增颜色必须两处都写，禁止硬编码色值。
- **单色禁令**：UI 不得出现任何有彩色相，一律落在 `#000 ↔ #fff` 明度轴；
  `tests/style.spec.js` 自动校验（hex 三通道相等 + rgb/hsl 中性 + 色相词黑名单）。
- **窄卡片布局**：`grid-2` 卡片最窄 300px，卡片内的表单行必须能换行、输入框必须能收缩到
  固有宽度以下（`min-width: 0`），否则会顶出卡片；`tests/style.spec.js` 静态守卫
  `.connector-actions` 的这些声明（jsdom 无布局引擎，宽度只能由真浏览器量）。
- **RTL**：`ar` 下 `document.documentElement.dir = 'rtl'`，布局一律逻辑属性
  （`margin-inline` / `inset-inline`）。
- **无障碍**：触控目标 ≥44px（SVG 也不例外：拓扑节点用透明 `.topo-hit` 命中圈撑到直径 ≥60 用户单位，
  E2E 量 `getBoundingClientRect()`）；焦点环 2px + 2px offset；`prefers-reduced-motion: reduce` 下禁全部动效。
- **错误**：store 只存 `error.code`；文案经 `errors.js` + `copy/errors-copy.js` 本地化。
  新增错误码须登记三处（服务端 `httputil.Code*`、前端 `CODE_KEYS`、`errors-copy.js` 13 语）。
  `CODE_KEYS` 与服务端码表**全量对齐**（135 条 = 131 个 Go 码/JSON-RPC 消息 + 2 个中间件裸 JSON 码
  `rate_limited`/`csrf_origin_mismatch` + 2 个兼容别名 `service_unavailable`/`thread_not_found`），
  服务端新增码时补对应 copy 表（`errors-copy.js` 或 `server-errors-copy.js`）的 13 语即可，不要再让界面落到机器码。
- **目录分页**：`OrgView` 一页一个服务端窗口（`?limit=25/50/100&offset=`，`limit: 0` = 全量），
  只陈述服务端回报的 `total`/`counts`/`health`，不在客户端重算；搜索走服务端 `q` 并 250ms 防抖，
  改筛选或页大小回第一页，卸载清定时器。技能册是独立的一次 `kind=skill&limit=0` 读——按页的
  混合集合里「本页没有技能」不等于「没有技能」。
- **模型资源配置**：`OrgView` 的注册卡片支持新建与编辑 `kind=model` 记录（表单规则集中在
  `lib/model-config.js` 纯函数）。`kind_config.model` 支持 `provider_mode`（`mock` /
  `openai_compatible`）、`endpoint`、`model_id`、`api_key_env` 与直填的 `api_key`；读接口只回
  `api_key_configured`，不回密钥。编辑时留空密钥表示保留已存值、切到环境变量模式会在
  `api_key_configured` 为真时带 `clear_api_key`、显式「清除已保存密钥」同样发 `clear_api_key`；
  表单提交前清洗只读派生字段与失效凭证字段。必填项（名称；`openai_compatible` 的 endpoint；
  直填模式且无已存密钥时的 api_key）在本地校验并聚焦首个缺失输入，错误文案走 13 语 copy 表；
  `invalidFieldPaths` 还镜像服务端 4096 **字节**上限（Go `len` 量 `strings.TrimSpace` 后的密钥，
  用 `TextEncoder` 计 UTF-8 字节，不是 JS 字符数；空白填充不计入），超限时 `model.api_key` 走 `resourceInvalidApiKeyLength` 13 语 copy 表；
  服务端 `credential_encryption_unavailable` / `model_provider_credential_unavailable` 经
  `server-errors-copy.js` 本地化。编辑前先 `GET /api/resources/{id}` 取完整记录，`PUT` 保留
  其余字段；同一时间只允许一个新建/编辑请求在途。
- **批量取名**：一页里引用的 `resourceId` 用一次 `POST /api/resources/batch`（≤100 id）解析成名字，
  `missing` 与整个批量失败都回落显示原 id；`TaskCard` 的 `label` 是可选入参，不传即旧行为。
- **SSE 订阅先关旧 `EventSource`**：`subscribeThreadEvents` / `subscribeTaskEvents` 在 `connect()`
  开头与 `onerror` 内各 `close()` 一次上一条 source，`close()` 也关当前 source（不是只清定时器）。
  浏览器对网络级断连本来就会自动重连，叠加显式重连时每掉线一次就多一条永不停歇的连接，
  服务端还会按断线次数重放整份历史；`DropSource` 先把自动重连停掉，重连只走本函数那条有界路径。
- **文件上限一次会话只读一次**：`filesLimit()`（`src/lib/files-limit.js`）缓存正数 `maxBytes` 并单飞，
  `FilesView.load()` 拿到列表后 `rememberFilesLimit()` 回填；`ThreadView.onAttachPicked()` 在比对前
  `maxBytes <= 0` 时仍会再问一次（选附件早于挂载读取时不能拿 0 当上限）。0 与读取失败永不缓存。
- **拓扑面板**：`OrgView` 的「拓扑」标签 `v-if` 懒挂载 `components/TopologyPanel.vue`，投影全部在
  `lib/topology.js`（纯函数：`buildTopology()` / `layout2d()` / `layout3d()` / `edgePath()`），
  3D 场景在 `lib/topology-three.js`（three 由外部注入，node 里用假 THREE 即可测）。3D 必须
  `import('three')` 按需分包，2D 不加载；`WebGLRenderer` 拒绝或场景构造抛错都回退 2D 并给出说明。
  数据 5s 单飞轮询，活跃任务订阅 `subscribeTaskEvents`（`span` 只重拉该任务、`status` 重拉任务并收敛
  订阅），已完成任务的 span 不重复拉取；卸载清定时器、关 SSE、`dispose()` 场景。因为本仓覆盖率闸门是
  四项 100%，`topology.js` / `topology-three.js` / `TopologyPanel.vue` 的每条防御分支（null 目录、
  重复绑定、未知 kind、WebGL 拒绝、3D 分块未加载即卸载）都必须有用例。
- **测试**：`cd web && bun run test`（Vitest）。**勿用裸 `bun test`**（Bun 原生 runner 不加载
  `vitest.config.js`，无 jsdom 环境）。**vitest 必须由 Node 启动**：`bun run` 只是用 bun 起
  script，`node_modules/.bin/vitest` 的 shebang 是 `#!/usr/bin/env node`；PATH 里没有 node 时
  bun 会退用自己的 runtime 跑 vitest，`vi.mock` 的自动 mock 全部失效（本地实测 424 条报
  `xxx.mockResolvedValue is not a function`，而同一份代码用 node 跑 773 条全绿）。
  **Node 需 ≥ 22.15**：jsdom 30 依赖的 undici 在 `decompress.js` 里对
  `zlib.createZstdDecompress` 直接 `.bind`，Node 20 上该符号不存在，整轮测试会以
  `Cannot read properties of undefined (reading 'bind')` 的 unhandled error 结束（0 用例被执行）。
  新增功能须补**正常 + 异常**双路径用例。
  覆盖率走 `bun run test:coverage`（v8，配置在 `vite.config.js` 的 `test.coverage`，只输出
  `text-summary` + `text`，不写报告目录），当前基线（51 个 spec、**1339** 条用例）：
  语句/行 **100%**、分支 **100%**、函数 **100%**（16846 条语句、3492 个分支、680 个函数、16846 行；
  分支数随机器与并发度不同有小幅浮动（本次实测 3492；历史基线 3349 / 3350 / 3357 / 3359 / 3368 / 3375 / 3376 / 3377 / 3378 / 3392 / 3401 / 3402 / 3403 / 3463 / 3468 / 3492），
  不写单值；门禁只钉四项 100%，数字仅作量级记录）；
  `vitest` 与 `@vitest/coverage-v8` **版本必须完全一致**（当前同为 `2.1.9`，写死不用 `^`）：
  混版本会打印 "Running mixed versions is not supported"，且覆盖率数字不可信；
  **四项须保持 100%**，回落时先看报告里的未覆盖行再补用例，`test.coverage` **没有 exclude**，
  统计范围就是整个 `src/**`（含入口 `src/main.js`，由 `tests/main-bootstrap.spec.js` 覆盖）；
  `coverage.thresholds` 已把四项钉在 100，跌破即让 `test:coverage` 失败，而不是只打印报告。
  界面上按钮 disabled 因而点不到的守卫，用 `wrapper.vm` 直接调用处理函数覆盖；
  无 `window` 的 setup 分支用 `createSSRApp` + `renderToString` 覆盖。
- **异步断言用 `vi.waitFor`，不要「一次 `flushPromises` + 断言」**：`testTimeout` 虽是 20s
  （jsdom 里整包 bootstrap 最慢，v8 插桩再翻倍），但「点了按钮 / 改了输入框，再断言某个调用或
  路由已经发生」必须等**效果**而不是等一拍——机器负载高时，单次 `flushPromises` 会在效果落地前
  放行，全量并发跑覆盖率就会出现随机红点（`updateResource` 未调用、路由仍是 `/`、POST 没出现在
  录制的 calls 里）。断言 JSON 时先 `waitFor` 到对象存在，再读 `body`，别在 `find()` 之后直接取属性。
- **接线守卫**：`api.js` 的每个**端点导出**至少要被 `web/src/**`（除 `api.js` 自身）引用一处，
  `tests/api-usage.spec.js` 强制这条；白名单只容纳 5 个非端点 plumbing 导出
  （`BASE` / `ApiError` / `authConfig` / `isAuthError` / `request`，且须在 `api.js` 内被引用），
  端点导出零例外；新增封装却忘了接界面会直接红。
  `tests/round4.spec.js` 按「界面 → 端点」逐面钉住正常与异常双路径（知识库、资源新建、
  连接器动作、计算机卡片、调度策略/详情、@提及与解除订阅），防止「有封装无界面」回归。
- **文案键守卫**：`tests/copy-keys.spec.js` 静态扫描 `src/**` 的 `t()` 调用，按文件里
  `useCopy('ns')` 决定的命名空间断言字面量键存在且非空（当前 635 处；`const`/`let`/`var` 三种
  声明都识别，写成 `let` 不再让整份文件被静默跳过）。缺键返回 `undefined`
  在模板里渲染成空白，覆盖率与 `copy-fallback.spec.js` 都拦不住——`ApprovalCard` 的三个按钮
  就这样在 13 语下全空过了一轮。12 处非字面量调用（`t(key)`、`t(map[x])`）以
  `文件::表达式` 白名单钉住，增删都要显式改表；每个站点还必须在 `DYNAMIC_KEYS` 里声明它能产出的键，
  这些键会逐个到所属命名空间解析（`errors` 直接由 `CODE_KEYS` 的取值派生），盲区只剩「新映射条目忘了同步表」。
- **系统通知**：工作台只经 `notifyShell()` → `POST /__shell/notify` 投递（`{title, body, link}`），
  标题在发送瞬间用 `useCopy('workspace')` 解析（**不能传 copy key**），且必须 fire-and-forget
  （`Promise.resolve(...).catch()`）；外壳的 `notify_enabled` / `notify_quiet_minutes` 由
  `shell-settings.js` 读出后喂给 `decide()`，两条设置才真正生效。纯 Web 构建没有 `/__shell`，
  请求失败静默吞掉。
- **通知深链**：`link` 是站内路径（`/threads/42`），外壳在 `notify.rs` 里入队，用户点击 toast
  （`ActionPerformed::action_id() == "tap"`）时取用并 `window.location.hash = '#/…'` 导航——
  工作台是 hash 路由，这是唯一无需新增 IPC 面的跳转通道。只接受单斜杠开头、拒绝 `//host` /
  `javascript:` / 反斜杠与控制字符；一次点击只消费一次。
- **托盘未读角标**：工作台在未读数变化处经 `setTrayBadge(count)` → `POST /__shell/badge`
  （`{count}`）投递，同样 fire-and-forget。外壳把计数存在 `ProxyState.unread` 里并 clamp 到 `999`，
  再交给 `tray::set_unread`：tooltip 全平台可见、`set_title` 在支持的平台显示数字（>99 显示 `99+`）。
  **计数留在进程里**，`refresh`（语言切换重建菜单）后重新套用，否则切语言会把角标抹掉；
  文案走 `badge_text(lang, count)` 纯函数（13 语 `trayUnread`），因此无窗口可单测。0 表示全读，
  此时角标清空、tooltip 回落产品名。
- **UI 质量门禁（impeccable）**：`web` 的 `devDependencies.impeccable` 精确锁定 `4.9.1`，
  **禁止 `@latest`**（CI 用 `bun install --frozen-lockfile`，漂移会直接红）；脚本 `bun run audit`
  （源码扫 `src` + `index.html`）与 `bun run audit:live`（扫 `IMPECCABLE_URL`），统一由
  `scripts/impeccable.sh` 调用——它显式解析 JSON，任一 finding（含 advisory）即退出 1（原生退出码
  对 advisory 是 0，不能信）。判定与 Chromium 回退抽成 `desktop/scripts/impeccable-gate.mjs` 的纯函数，
  `desktop/tests/impeccable-gate.spec.js` 覆盖 findings 非空 / 非法 JSON / 非数组 / 四级回退；
  `impeccable.sh` 只负责调用。**源码扫描只跑正则规则（写法类反模式），对比度 / 字号 / 触控这类元素规则
  不在源码上执行，0 findings 是 undercount 不是合格证明**；元素规则由渲染扫描与 `tests/style.spec.js`
  的夹具类名 / WCAG 对比度单元守卫负责。渲染扫描需要 Chromium：脚本依次找 `PUPPETEER_EXECUTABLE_PATH`、
  `IMPECCABLE_BROWSER`、Playwright 缓存、系统浏览器；`AB_IMPECCABLE_STRICT=1` 时找不到浏览器直接失败
  （CI 的 `impeccable` job 即如此），否则跳过渲染段。**工作台需后端才能越过登录**，故有 dev-only
  夹具 `web/fixture.html`（用真实类名渲染按钮/卡片/消息/状态点/表单/表格，含 `?theme=dark`），
  CI 扫描工作台 + 夹具亮/暗三面，并断言 `dist/fixture.html` 不存在（夹具只在 dev，不进 rust-embed）。
  刻意设计选择写进 `web/DESIGN.md` 与 `web/.impeccable/config.json` 的 `ignoreRules`；
  **单色硬规则优先**——与 impeccable 默认规则冲突时以设计契约解释，不改色相。`--text-3` 次级文本
  明暗两套令牌均须达 WCAG AA 4.5:1（当前暗色 white 0.52 / 亮色 black 0.60），`prefers-contrast: more`
  分支更高；改动后必跑 `make web-audit`（含渲染段）确认 0 findings。

### 发布脚本（desktop/scripts/）

- **六个脚本，一个闸门**：`stamp.mjs`（版本号落到 `Cargo.toml` + `tauri.conf.json`）、
  `make-icon.mjs`（纯 Node 生成单色图标集）、`inject-updater-pubkey.mjs`（公钥写进
  `upgrade/mod.rs` 与 `tauri.conf.json` 两处）、`verify-updater-pubkey.mjs`（只读校验两处一致，
  编译前在 CI 与 release 各跑一次）、`prepare-updater-secrets.mjs`（签名密钥规范化后
  经 `GITHUB_ENV` 传递）、`latest-json.mjs`（三腿 collect → manifest → verify，产出恰好 9 个资产）。
  它们跑在三个 CI 主机与 release job 自己的文件上，**工作台测不到**，因此 `desktop/` 自成一个
  Vitest 工程：`vitest.config.js` 的 `coverage.include` 是 `scripts/**/*.mjs` 与
  `e2e/**/*.mjs`，四项   **100%** 并带 `thresholds`（跌破即失败；28 spec / **550** 用例、
  **4338** 语句、**1677** 分支、**304** 函数），`bun run test:coverage` 验，
  CI 的 `scripts` job 不需要 Rust 工具链。分支数随机器与并发度不同有小幅浮动（本次实测 1677；
  历史基线 1418 / 1419 / 1519 / 1520 / 1525 / 1526 / 1527 / 1528 / 1535 / 1579 / 1580 / 1587 / 1677），不写单值；
  门禁只钉四项 100%，不钉随机器 / 并发度漂移的单值。
  `e2e/**` 指桌面套件的**支撑代码**（stub、error contract、harness、driver、两个 launcher），
  不是 `e2e/specs`（那些是测试本身，跑在真二进制上）：它们用真 socket / 真子进程 / 注入的
  `fetch`·`spawn` 在进程内测，`e2e/vitest.config.js` 仍 `coverage.enabled = false`——那里量的
  既不是这些代码也不是应用。新增 e2e 模块照 `run.mjs`/`shoot.mjs` 的形态：导出 `main`，
  末尾一句 `await runAsExit(import.meta.url, main)`（`e2e/harness/entry.mjs`，可注入 `exit`
  与 `isMain`），`main` 刻意不接参数。注意 `make-icon` 的用例会**真的写**
  `src-tauri/icons/`（该目录 git-ignored），所以那里只能断言「这五个文件写下去了」，
  不能断言目录里恰好只有五个——`tauri icon` 留下的 android/ios/Square*Logo 也在同一目录。
- **公钥跨文件契约必须编译前断言**：`UPDATER_PUBKEY` 同时落在 `src/upgrade/mod.rs` 的常量与
  `tauri.conf.json` 的 `plugins.updater.pubkey`，`verify-updater-pubkey.mjs` 是唯一比较点。
  它只读两个文件：CI 的 desktop / e2e 两个编译 job 在 cargo 之前要求两处**都为空**（密钥不得
  入库）；release 在注入之后、`tauri build` 之前按 `steps.updater.outputs.pubkey` 要求两处
  非空同钥（合法 minisign box）或仍为空。失败 `::error::` + 退出码 1，消息不回显密钥。
  M25–M28 的「只写一处」回归由这条闸门拦住，勿把校验内联进工作流。
- **验证留痕**：Rust 侧以 CI 的 Linux job 实跑为准；`task.md` 的 M43 记录真实 run/job 直链、
  提交与稳定入口，`ci.yml` 的 cargo / E2E summary 自带 run URL、attempt、commit 与 job 名。
  不抄写看不到的测试行数，链接与 artifact 就是证据。
- **harness 按进程组收场并自检 4445**：`spawnProcess` 在 POSIX 默认 `detached`（子进程自成组长），
  `stopProcess` 先打 `-pid` 再退化到直接子进程，宽限期后的 `SIGKILL` 同样打整组——`xvfb-run` 拉起的
  Xvfb、`tauri-driver` 与 WebKitWebDriver 都在同一组里，只杀脚本会让它们存活并占住 4445。
  teardown 用 `releasePort(4445, { reap })` 显式确认端口已释放，结果写 `run.json` 的
  `nativeDriverPortReleased`；仍被占用只告警，不让清场失败掩盖用例结果。
- **桌面 E2E 只有 Linux 权威**：`desktop/e2e` 的 16 个桌面 spec 都写 `describe.skipIf(info.skipped)`，
  于是「preflight 失败 → 全跳过」与「全绿」在退出码上无从区分。规则是：Linux（WebKitGTK + xvfb）
  跑出的结果是**权威**；其他平台默认跳过并给出 `E2E_ALLOW_BEST_EFFORT=1` 的开启方式，显式开启后
  `run.json` 记 `authoritative: false`（advisory）；CI 的 e2e job 带 `E2E_REQUIRE_DESKTOP=1`，
  跳过即 setup 失败。三条判定都在 `harness/config.mjs` 的纯函数里（`desktopPlatformDecision` /
  `preflight` / `requireDesktopOrThrow`），由 `desktop/tests/e2e-platform.spec.js` 钉住——
  不要让这段逻辑只活在 orchestrator 的分支里。
  `specs/cross-repo-contract.spec.js` 是唯一在 stub 与真 agenthub 上跑同一份断言的 spec
  （`E2E_BACKEND=live E2E_CONTRACT_ONLY=1`，无需 WebDriver/二进制），错误码表在
  `e2e/contract/error-contract.mjs`，资源 `q` 搜索契约在 `e2e/contract/resource-search-contract.mjs`；
  CI 的 `contract-live` job 用 matrix 跑两条腿：`main`（**未发布主干，不是发布版**）与 `published`（最新已发布标签），
  各自检出对应 `ariacompute/agenthub` 版本并跑同一组，跨仓库状态码/机器码/搜索漂移在 CI 就红，
  而不是等人工对照。
- **stub 加路由必须同时加探针**：`e2e/contract/route-probes.mjs` 里每条路由至少一个探针
  （方法 + 具体路径 + 断言的状态/信封；同一路由可再加负例探针，如旧 `{ answer }` 续答必须 400），
  `desktop/tests/e2e-route-probes.spec.js` 在无 socket 的情况下比对 `routeKeys()`：漏探针、探针指不到
  任何路由、或表序把某条路由遮蔽掉（`route()` 是首个命中，`/api/sandboxes/stats` 也符合 `{id}`）
  都直接红；`specs/stub-contract.spec.js` 再把 88 条探针逐条打到真 socket 上，每条前
  `POST /__e2e/reset`，条数由 `desktop/tests/e2e-route-probes.spec.js` 钉死。stub 能发出的机器码必须都在
  `web/src/lib/errors.js` 的 `CODE_KEYS` 里（`desktop/tests/e2e-contract.spec.js` 静态校验），
  否则界面会掉到机器拼写，而旅程断言「本地化文案」其实断的是拼写。
- **stub 要说服务端的字段**：span 只发 `label` / `resourceId` / `startAt` / `durationMs` / `status`
  （`hub/trace.go`，没有 `name`），轨迹视图按 `label || name` 渲染、把 `ok` / `error` 映射成
  `completed` / `failed`、其余原样交给样式表；`GET /api/resources` 也要按端点语义支持
  `q` / `kind` / `limit` / `offset` 并回 `{resources,total,counts,health}`（`limit: 0` = 全量，
  `counts` / `health` 与 kind 过滤无关；`q` 匹配 `id` / `name` / `display_name` / `description` /
  `endpoint` / `tags`，与已发布 agenthub v1.28.0 的 `matches()` 一致；`capabilities` 只展示、
  不参与搜索）。`GET /api/channels`、
  `GET /api/channels/{id}/deliveries` 与 `GET /api/schedules` 回裸数组，与 agenthub v1.27.0 一致；
  `/healthz` 回 21 个键（含 `buildNote` / `protocolVersion` / `env` / `mode` / `resources` /
  `health` / `tasks` / `methods` / `legacyMethods` / `pushEnabled` 以及运行时新鲜度）。
  通道写入走与服务端相同的六字段解码器（`kind` / `name` / `enabled` / `config` /
  `signingKeyEnv` / `threadId`）：未知字段、类型不对或畸形 JSON 一律 400 `bad_request`；
  省略 `enabled` 按 Go 零值存 `false`。fixtures 与端点的偏差会让旅程在假数据上通过，
  而真实服务端一接就空白——traces 的 `name` 与通道整条摊平回传就是这样空过一轮的。
- **stub 的模型凭据只有写语义**：`kind_config.model` 写入时接受 `api_key` 明文 / `clear_api_key` /
  `api_key_env`，但 `GET` / `POST` / `PUT` 的响应一律剥掉 `api_key`、`clear_api_key`、`api_key_configured`，
  只按已存密钥回派生标志 `api_key_configured: true`；空 key 保留已存值，`clear_api_key` 或非空
  `api_key_env` 清除已存值；非空 `api_key` 与 `clear_api_key`/`api_key_env` 同现、非
  `openai_compatible` 模式带直填 key、或 key（trim 后）超过 4096 **字节**（UTF-8，Go `len`，不是
  JS 字符数）时回 400 `invalid_kind_config`（`ERROR_CONTRACT.invalidKindConfig`）且不改动已存密钥。
  空 `name`（trim 后）按服务端 `upsert` 次序在模型规则之前回 400 `invalid_entry`
  （`ERROR_CONTRACT.invalidEntry`），客户端 13 语 `invalidEntry` 文案在 E2E 中可达。describe 级规则也镜像 `validateModel`：
  `timeout_ms` / `max_tokens` 为负、`targets[].name` 为空、`targets[].weight` 为负一律 400，
  `model_id` 按 descriptor → entry.version → entry.name 回退解析；实例级 provider mode 来自
  `E2E_MODEL_PROVIDER_MODE`（优先）或 `AGENTHUB_MODEL_ROUTER_MODE`（均只接受
  `mock` / `openai_compatible`，其余回 `mock`），条目自身 `provider_mode` 优先、留空才用实例默认值，
  `/__e2e/reset` 会复原。`stub-contract` / `cross-repo-contract`
  与 `desktop/tests/e2e-stub-http.spec.js` 钉住这些语义。
- **写请求必须过「客户端 ↔ 服务端结构体」守卫**：agenthub 用 `httputil.Decode`
  （`DisallowUnknownFields`）解码 JSON 写请求，`web/tests/client-payload-contract.spec.js`
  拿 `desktop/e2e/contract/client-payload-contract.mjs` 里的 v1.28.0 字段集核对 api.js 每个 JSON
  写载荷；两个方向都钉死——每个契约条目有用例，且 api.js 里每个带 body 的写调用都命中
  `writeContractKey`（新增未登记的写包装器会直接让 CI 红）。已发布 v1.15.0/v1.16.0 的续答发
  `{ answer }` 被 400 静默吞掉，就是少了这条链。
  stub 的续答解码器与 `route-probes.mjs` 同时钉住正确信封 `{ message: { role, parts } }` 与
  旧 `{ answer }` 的 400 拒绝；`TaskTraceView.vue` 的 `catch` 保留已填回答与附件并显示本地化原因。
  **发版顺序是实质要求**：桩复刻的文件分片解析（`internal/handlers/attachments.go`、
  `hasFilePart`）只随 agenthub v1.29.0 发布；对着已发布 v1.28.0 时附件只进 history
  不进 agent、纯附件还会被替换成 `"approved"`；必须先发对端再发客户端，
  CI 的 `contract-live` 用 `main` 与最新已发布标签两条腿把差别显性化。
  客户端 `lib/server-version.js` 读 `/healthz` 的 `version`（`RESUME_ATTACHMENTS_MIN_VERSION = '1.29.0'`），
  对低版本服务端显示 13 语 `resumeAttachmentsUnsupported` 提示并拒绝发送带附件的续答（纯文本续答仍可用），
  dev / stub 等无法解析的版本号 fail open，不误伤 E2E。
- **截图必须拍「证明了是自己那一屏」的屏**：`specs/screenshots.spec.js` 在每次落快门前断言两件事——
  顶栏标题等于该路由在侧栏里的文案（`driver/selectors.mjs` 的 `NAV` 表，13 语同源），详情页
  （`/threads/:id`、`/tasks/:id`）必须出现自己的正文（`.thread`、`.task-page .timeline`）而不是
  「找不到」那条分支。**详情页 id 只能从服务端读**，读不到就抛错记失败，绝不用 `|| 'task-2'` 这类
  兜底——四轮「图册里是错误页」的病因正是它，症状修好、病因不修的写法不要再用；
  `desktop/tests/e2e-spec-hygiene.spec.js` 静态拦 `|| 'task-…'` 形态。另外图册**不承诺逐字节一致**
  （抗锯齿相位、字体渲染），只承诺内容与产品一致。
- **测试不得留下全局状态**：任何 spec / 用例结束时必须复原它改过的东西——文件与目录、语言与主题、
  配置与环境变量、stub fixtures、WebView 路由与滚动位置、真实服务端写入的行。stub 用
  `POST /__e2e/reset` / `afterEach` 清理，live 用唯一 id 并在 `afterAll` 删除，失败路径也要清。
  这是跨仓库硬约定：agenthub M28（自家测试污染审计链锚点）与 agentbuddy M48（截图 spec 留在
  中文、整个 suite 共用一个 WebView）是同一类问题，排查成本极高；agenthub 的 AGENTS.md 同步记录。
- **进程内可测是脚本的形态要求**：每个脚本导出纯函数 + 一个 `main()`，末尾只有一句
  `runAsEntry(import.meta.url, main)`（`scripts/lib/entry.mjs`）。
  目录 / 根路径 / 环境变量 / argv 一律走 `main` 的**默认参数**注入
  （`stamp(tauriDir, argv)`、`writeIconSet({iconsDir, assetsDir})`、
  `injectUpdaterPubkey({root, pubkey, signing, output})`、`prepareUpdaterSecrets({...})`），
  失败**抛异常**由 `main` 转成 `::error::` + 退出码 1。
  `main` 刻意**不接参数**：若 `runAsEntry` 传 argv，脚本里就多出一个只有子进程才走得到的
  箭头函数体，闸门又得靠 ignore。新增脚本照此写。
- **入口判定自己也是被测代码**：`isMain(url, argv1)` 与 `runAsEntry(url, main, {exit})` 都在
  `scripts/lib/entry.mjs`，`tests/entry.spec.js` 直接注入 `exit` 桩读回退出码、覆盖
  「导入（什么都不做）/ 是入口（跑 main 并写退出码）」两条路径；`tests/cli.spec.js` 再 spawn
  真脚本钉住 argv 解析与进程退出码。**禁止 `coverage.exclude` 与 `/* v8 ignore */`**（验收 #36）。
- **图标编码器必须是真 PNG**：`deflateStored` 的块头是 `BFINAL`(bit0) | `BTYPE=00`，
  写成 `last << 7` 会产出「非最后块 + adler32」的残流，任何 inflater 都报
  "unexpected end of file"——容器看着是 PNG，IDAT 永远解不出来。`tests/make-icon.spec.js`
  用 `node:zlib` 的 `inflateSync` 解整幅并逐行校验 filter 字节，回归会直接红。

### 桌面外壳（desktop/）

- **环回代理**：`TcpListener::bind("127.0.0.1:0")`；axum `Router::new().fallback(dispatch)`；
  转发前缀 `/api` `/a2a` `/healthz` `/.well-known`。
- **SSE 必须真流式**：`reqwest` 字节流 → `Body::from_stream`；强制 `accept-encoding: identity`；
  **禁止整体超时**（仅 `CONNECT_TIMEOUT = 10s`）。
- **Cookie 重写**：丢 `Secure` / `Domain` / 原 `Path`，`SameSite=None` → `Lax`，补 `; Path=/`；
  保留 `HttpOnly`。上游 `Set-Cookie` 若名为 `ab_proxy`（大小写不敏感）或以 `__Host-` / `__Secure-`
  为前缀、或压根没有名字，**整条丢弃**（`rewrite_set_cookie` 返回 `None`）：准入 Cookie 不归上游写，
  而那两个前缀是对「`Secure` + 主机绑定」的承诺，环回明文源兑现不了。
- **重定向按源比对**：`Location` 只在 **origin**（scheme+host+port）与配置的服务端一致时才改写到
  `self_url`，并原样保留 path / query / fragment（OAuth 回调的 `code`、`state` 靠这条）；
  `https://hub.example.com.evil.test/x` 之类「前缀相同但不是同一个源」一律不动。
- **转发路径先过脏路径闸**：`..`、`\`、`//` 以及 `%2e` / `%2f` / `%5c` / `%00` 任一出现即以
  `400 invalid_target` 拒绝（`path_is_unsafe`），不让归一化发生在「三层之外」——否则
  `/api/../admin` 会走出挂载前缀，抵达本不该被这个代理指到的端点。查询串不参与判断。
- **外壳自己的响应不可缓存、不可嗅探**：`/__shell/*` 的每个响应（`handle()` 统一加 `harden()`）
  与代理自造的每个 JSON 机器码（`upstream_json`）都带 `Cache-Control: no-store` 与
  `X-Content-Type-Options: nosniff`；代理输出的 HTML 与内嵌资源同样带 `nosniff`
  （`static_files.rs`）。上游响应的缓存头与安全头一律原样透传，不由外壳代改。
- **窗口在 Rust 里建**（`lib.rs` 的 `main_window`），`tauri.conf.json` 的 `app.windows` 故意为空：
  只有 `WebviewWindowBuilder::on_new_window` 能接管新窗口请求，而 Tauri 默认 `Deny`——
  工作台与外壳页里的 `window.open` / `<a target="_blank">`（「手动下载」就是它）点下去
  **毫无反应**。现在 handler 把 `http(s)` 交给系统默认浏览器（`external.rs`：Windows 走
  `ShellExecuteW`，macOS `open`，Linux `xdg-open`），其余 scheme 与 authority 里带凭据的地址
  一律不出去，WebView 仍然拿不到新窗口；尺寸 / 最小尺寸 / 居中 / `visible(false)` 与原配置一致。
- **关闭行为**：`CloseRequested` 时读取 `config.background`——为 `true`（默认）则
  `api.prevent_close()` + `window.hide()`（保留在托盘运行）；为 `false` 则放行关闭，
  应用随之退出（外壳无其他窗口）。**仅托盘「退出」恒走 `app.exit(0)`**。
  该偏好由 `/__shell/config` 落盘，连接页与工作台「设置」页均可改。
- **单实例（`src-tauri/src/single.rs`）**：窗口被 `hide()` 之后再次双击图标，必须**唤回那一份**
  而不是起第二份（第二个环回代理、第二个托盘图标、一张忘了页面的空窗口）。实现零新依赖、零平台 API：
  首个进程 `TcpListener::bind("127.0.0.1:0")` 后把 `{pid, port, token}` 以 `create_new`（原子，
  两个同时启动的进程只有一个能建成功）写进 `app_config_dir/instance.json`；再次启动读该文件、
  带 token 发一句 `agentbuddy/1 show <token>`，收到 `ok` 即 `AlreadyRunning` → `exit(0)`，
  配置/托盘/代理一概不碰；首个进程的监听线程收到合规请求就 `unminimize` + `show` + `set_focus`。
  **记录不在退出时删除**：「没人应答的记录就是过期的」，崩溃与正常退出用同一条判定，
  代价只是下次启动多一次被拒的连接。握手只接受形如三段、协议名与 token 全等的请求
  （行读取上限 256 字节、超时 1s），本地随便一个程序弹不出窗口。
  认领失败（配置目录不可写、连续三次争用）**不阻止启动**，只退化为「可能开出第二张窗口」。
  `single.rs` 的用例只跑真 socket 与临时目录，不依赖 `AppHandle`。
- **内嵌前端为 `../../web/dist`**：`build.rs` 保证目录存在（`rust-embed` 目录缺失会编译失败）。
- **外壳文案 13 语**：`src-tauri/src/i18n/copy.rs`，语言代码集必须与 `web/src/lib/languages.js` 一致。
- **托盘菜单语言跟随应用**：Rust 无法读取浏览器 `localStorage`，故工作台在 `setLang` 时把
  `agentbuddy.lang` 经 `/__shell/config` 推送到外壳 `config.lang`，托盘据此重建（`tray::refresh`）；
  连接页 `connect()` 同样会同步。即托盘语言 = 应用的 `agentbuddy.lang`，而非外壳独立设置。
- **代理准入（三件套，缺一不可）**：每次启动生成 256 位 token 与**一次性 nonce**；窗口经
  `GET /__shell/bootstrap?nonce=…` 兑换 `HttpOnly; SameSite=Strict; Path=/` 的 `ab_proxy` Cookie 后
  `303 → /`。除 bootstrap 外**所有**路径（含 `/api`、`/a2a`、`/__shell/*` 与静态资源）都必须带该
  Cookie（原生客户端可用 `Authorization: Bearer`）；`Origin` 与 `self_url` 不符者**先于鉴权**以
  `403 proxy_origin_refused` 拒绝。token 只在代理内存与 Cookie 里，绝不进 JS、绝不转发上游。
- **每响应 CSP nonce**：代理输出的每个 HTML 都带 `Content-Security-Policy`，
  `script-src 'self' 'nonce-<每响应随机>'`（**不含** `unsafe-inline`）；注入的内联脚本必须声明该 nonce。
  转发上游时只丢逐跳头，上游 CSP / HSTS / X-Frame-Options 原样透传。
- **凭据只进凭据库**：agenthub 会话与执行节点 API key 一律存操作系统凭据库
  （`session.rs` 的 `Keyring`，密钥用 `secret:<name>` 账户），`config.json` 里该字段留空、`load()` 回填；
  无凭据库时才回退到文件，且文件**创建即 `0600`**（`write_private_file`，不「先写后改」），
  Windows 用 `icacls /inheritance:r /grant:r <user>:F` 显式收紧。日志只记「已迁移/回退」，
  绝不打印密钥、Cookie 或 URL 里的 userinfo。
- **子进程不弹控制台（`console.rs`）**：外壳是 GUI 进程，自身没有控制台，Windows 会给它启动的
  每个控制台程序**新开一个窗口**——`icacls` 因此在每次设置保存（含切 light/dark 主题）时闪一个黑框。
  现象只在 release 出现：`main.rs` 的 `windows_subsystem = "windows"` 仅非 debug 生效，`tauri dev`
  的控制台会被子进程继承。
  `console::hide()` / `hide_async()` 统一加 `CREATE_NO_WINDOW`（`std` 与 `tokio` 的 `Command` 各一份，
  非 Windows 为空操作），**执行节点任务同样走它**；输出只经 `Stdio::piped` 回传，控制台从不参与。
  `console.rs` 的用例读源码守卫这条：`session.rs` / `executor/spawn.rs` 每个 `Command::new(` 附近
  400 字符内必须有 `console::hide`，新增一处 spawn 忘了加会在 CI 直接红。
- **执行节点（BYOM）**：`src-tauri/src/executor/` 让本机可选地成为 agenthub 的执行节点，**默认关闭**，
  开启必须先经 `window.confirm` 确认。安全边界全部落在 `policy.rs` / `spawn.rs` / `procgroup_*.rs`：
  命令按**精确名**白名单匹配、**绝不拼 shell**（argv 直 exec）、
  工作根目录必须绝对路径（且**不能是文件系统根** `/` 或 `C:\`——那不是边界）且只能在其内读写执行、
  环境变量按白名单直传、输出截断、并发有上限。
  **拒绝名单**覆盖 shell（`sh` / `bash` / `cmd` / `powershell` / `wsl` / …）与**启动器**
  （`env` / `sudo` / `xargs` / `timeout` / `setsid` / `chroot` / `ssh` / `docker` / `make` / `gdb` / …）：
  允许 `env` 不是允许 `env`，是允许 `env sh -c …`。两者在 `Policy::new` 与**每次** `authorize`
  都拦（旧配置或手改 `config.json` 进来的条目不给怀疑的余地），`.exe` 后缀与大小写不影响判定；
  超时由 `terminate_tree()` 收场——unix 下 `process_group(0)` 使子进程成为组长，
  对 `-pgid` 先 TERM、250ms 宽限后 KILL、再 `wait()` 收尸，**孙进程不残留**；`pgid <= 1` 或信号被拒
  时降级为直接子进程 `start_kill`。Windows 无进程组语义，如实退回直接子进程终止（不伪装已支持）。
  状态与开关只经 `GET|POST /__shell/executor` 暴露，**网页视图不获得任何文件系统或命令执行权限**；
  拒绝原因是机器码（`root_unusable` / `command_not_allowed` / …），由工作台 13 语本地化。
- **测试**：脚本走 `cd desktop && bun run test`（Vitest，无需 Rust 工具链，CI 的 `scripts` job）；
  Rust 走 `cd desktop/src-tauri && cargo test`，CI 的 **Linux 与 windows-latest 两个矩阵都实跑**
  （Windows 侧因此真正执行 `procgroup_windows.rs` 与 `start_kill` 兜底，另有 `#[cfg(windows)]`
  的超时清场用例）。Windows 的测试二进制能起来靠 `build.rs`：应用清单（激活 ComCtl32 v6，
  Tauri 需要的 `TaskDialogIndirect` 只在 v6 里）由 tauri-build 2.7 **只**嵌进 `[[bin]]`，
  lib 单测 exe 因此缺清单，Windows 在加载期就以 `0xc0000139 STATUS_ENTRYPOINT_NOT_FOUND`
  退出、一条用例都跑不到（tauri-apps/tauri#13419）。现在 `build.rs` 在 Windows/MSVC 目标上
  关掉 tauri-build 的清单，改用 `cargo:rustc-link-arg` 把 `desktop/src-tauri/windows-app-manifest.xml`
  （tauri-build 2.7.4 默认清单的逐字节副本）链进**所有**链接目标；tauri-build 2.8 起上游自己
  这么做（#16320），届时文件与 build.rs 里的分支可一并删除。本机 Windows 若缺 MSVC 工具链，
  退回 `cargo check --all-targets` / `cargo test --no-run` 做编译校验，并在结论里如实标注未执行。
  纯逻辑用例（i18n 表、托盘映射、会话存取、执行节点的白名单/根目录/超时/截断、通知深链的入队/取用/转义）
  不依赖 AppHandle，在 CI 上一跑即知。`i18n/copy.rs` 用 `include_str!` 读 `web/src/lib/languages.js` 钉住 13 语代码集，
  改语言清单会在此处报错。
  **异步用例等效果，不等固定时长**：断言依赖网络或调度落地时（如 `executor/tests.rs` 的
  `unreachable` 用例）用有界轮询读状态，`tokio::time::sleep` 只作退避间隔。固定 300ms 在
  Windows runner 上等不到失败落地，断言就把「还没发生」读成「没发生」——与 web 侧「用
  `vi.waitFor` 等效果」是同一条规矩。
  **CI 跑 `cargo test` 前必须先 `make icons`**：`tauri::generate_context!` 在编译期读 `icons/`，
  而该目录被 gitignore，缺了连 `cargo check` 都过不去（`make desktop-test` / `make desktop-check`
  已依赖 `icons`，裸 `cargo test` 不会代劳）。
  **CI 还要先构建 `web/dist`**：`rust-embed` 在编译期把它嵌进二进制，缺了 `proxy/static_files.rs`
  里依赖 `index.html` / `theme-init.js` 的那几条用例（版本戳、客户端路由回落与**每响应** CSP nonce、
  缺文件 404、`assets/` 长缓存）会走「未构建则跳过」分支——绿，但什么也没证明。
  **Rust 覆盖率只钉行阈值 88%**（`make desktop-coverage` / CI desktop job 的
  `cargo llvm-cov --summary-only --fail-under-lines 88`，当前实测 88.74%）：没有 exclude、没有
  `ignore`，失败就是退出码 1。这是 GUI 装配层（tray / app setup / updater / OS 凭据库）无法
  headless 执行下的诚实棘轮，补上来后**只上调不下调**；web / scripts / e2e 三道 v8 门仍是四项 100%。
  **连接探测的 raw TCP 桩必须先读完请求头再回状态码、再 `shutdown()` 写半边**：带着未读请求
  直接丢 socket 会让 Linux 发 RST，可能盖掉 401，让探测误报 `ok:false/unexpected`（Ubuntu 22.04
  实测）；`proxy/shell.rs` 的 `serve_healthz_once` 是范本。
  本机若 `cargo` 报 `untrusted mount point`（`~/.cargo/bin` 的 shim 起不来），直接调
  `%USERPROFILE%\.rustup\toolchains\stable-x86_64-pc-windows-msvc\bin\cargo.exe`（并把该目录
  加到 `PATH` 以找到 `rustc`）即可完成 `cargo check --all-targets` 的编译校验——执行仍交给
  CI 的 windows-latest。
  `.github/workflows/ci.yml` 的 desktop job 因此在 cargo 之前跑一次 `bun install --frozen-lockfile
  && bun run build`（Windows runner 无 `make`，所以写的是两条原生命令）。

### 服务端（agenthub，改动需谨慎）

- 迁移幂等，新增走新文件（`013` 起）；`store_test.go` 的 `want` 切片钉住文件名清单，必须同步。
- 新路由必须同时登记 `handlers/listen.go` 的 `Listeners()` 与 `listen_test.go` 的 `probes`。
- 不新增权限码：通道 / 连接器 / 语音复用 `tasks:read` / `tasks:write` / `resources:*`。

## 自动更新（upgrade）

- **选源**：`src/upgrade/source.rs` 并发探测 GitHub / Gitee 两源的 `latest.json`（Gitee 先经公开
  release API 解出 tag），取可用且延迟最低者，失败自动落到另一源；**不采集位置、不读 IP、
  不依赖定位服务**。胜出 + 回落端点经 `UpdaterBuilder::endpoints()` 注入插件，插件顺序 failover。
- **检查与匹配**：启动延时 8s 首检，之后每 24h（`due()`，时钟回拨视为到期）、`AtomicBool` 单飞；
  版本用 `semver::Version` 比 `crate::VERSION`；`platform_key(OS, ARCH)` 映射到 Tauri 平台键。
  发布矩阵当前只有 `linux-x86_64` / `darwin-aarch64` / `windows-x86_64`，其余平台返回
  `unsupported_platform` 并给手动下载入口，不反复重试。
- **安装**：`tauri-plugin-updater` 只负责验签、下载、平台化安装与重启。**同一个公钥必须到两处**：
  运行时验签在 `src/lib.rs` 的插件初始化处通过 `.pubkey(upgrade::UPDATER_PUBKEY)` 接线；
  `upgrade::UPDATER_PUBKEY` 常量本身声明在 `src/upgrade/mod.rs`，`install()` 经
  `app.updater_builder()` 继承该插件配置（不在 `install()` 里再写一次 `.pubkey()`）；
  `tauri.conf.json` 的 `plugins.updater.pubkey` 供 `tauri build` 校验签名私钥是否配对。
  CLI 的 `pub_key()` 对该值 `base64 解码 → UTF-8 → PublicKeyBox::from_string`，留空或只填裸
  `RW…` 公钥行会报 `failed to convert updater pubkey: Missing comment in public key`；即便运行时
  常量已注入也照样失败。**两处在源码里都恒为空、公钥不进仓库**：release 构建前
  `desktop/scripts/inject-updater-pubkey.mjs` 读 secret `UPDATER_PUBKEY` 同时写入两处，本地构建
  无 secret 时不改文件。**未配置公钥时「立即升级」返回 `not_configured`，绝不安装未验签的包**。
  生成：在 `desktop/` 下先 `bun install`，再
  `bunx tauri signer generate -w ~/.tauri/agentbuddy.key`（`tauri` 只是本地 devDependency，
  没有全局命令；Rust 侧可用 `cargo tauri signer generate`）；两个密钥 secret 与口令必须一起配，
  缺 `UPDATER_PUBKEY` 时脚本直接 fail，不再让打包拖到几分钟后才报错。
- **密钥格式**：`~/.tauri/agentbuddy.key`（私钥）与 `.key.pub`（公钥）本身就是
  **单行 base64**（解码后才是两行 minisign 文本），secret 直接取文件内容：
  `gh secret set TAURI_SIGNING_PRIVATE_KEY < ~/.tauri/agentbuddy.key`、
  `gh secret set UPDATER_PUBKEY < ~/.tauri/agentbuddy.key.pub`；**不要再 `base64 -w0`
  二次编码**。公钥解码后必须是完整的两行 public key box（首行
  `untrusted comment: … public key`，第二行解码为 42 字节），`inject-updater-pubkey.mjs` 会在
  写文件前这样校验；私钥由 tauri-cli 解码一次后交给 `SecretKeyBox::from_string`，网页粘贴带入的
  尾随空格/换行足以造成 `Invalid padding`。`prepare-updater-secrets.mjs` 兼容明文两行文件、
  拒绝路径 / 公钥 / 二次编码值、去掉口令 CR/LF，规范化后经 `GITHUB_ENV` 交给构建步骤
  （故 build step 不再设同名 step env）。
- **发布产物**：每次 release 恰好 9 个 assets —— 6 个下载（Linux deb + 便携 tar.gz、
  macOS dmg + app 便携 tar.gz、Windows msi + 便携 zip）、`latest.json`、
  `latest-gitee.json`、`SHA256SUMS`。`bundle.createUpdaterArtifacts` **恒不开启**，
  Linux 也不再追加 `appimage`，因此不存在额外更新包、重复 msi、82MB AppImage、
  `.sig` 或 `updater-*.json`。`TAURI_SIGNING_PRIVATE_KEY` 存在时，各 leg 用
  `tauri signer sign --app-version V` 直接签自己的 2 个下载；
  `desktop/scripts/latest-json.mjs collect` 归一化签名、删除临时 `.sig`、把元数据写进
  独立 `meta/` artifact，`manifest` 产出 `latest.json`（GitHub URL）与
  `latest-gitee.json`（Gitee URL）：`platforms` 指向可安装资产（deb / macOS tar.gz / msi），
  新增 `signatures` 覆盖全部 6 个下载（旧客户端忽略未知字段）；`verify` 断言恰好 9 个文件。
  **Gitee 镜像把后者重命名为 `latest.json`，并上传同样的 6 个下载**，不再上传 `.sig`；
  清单里的 URL 只能指向自己那一源，绝不跨源混用。缺签名密钥时 9 个文件照常发布，
  只是 `platforms`/`signatures` 为空，客户端走手动下载。
- **桥、文案与通知**：`GET /__shell/upgrade`、`POST /__shell/upgrade/check`、
  `POST /__shell/upgrade/install` 继承 `ab_proxy` Cookie 与 Origin 准入，**不给 WebView 任何
  updater 权限**；状态一律机器码 `UpgradeCode`，web 走 `copy/upgrade-copy.js`（`withCopy` 折进
  `settings`），外壳走 `i18n/upgrade.rs`，两端 13 语各有测试钉住键集。偏好
  `upgrade_auto_check` / `upgrade_skipped_version` / `upgrade_last_checked` 复用 `/__shell/config`。
  后台发现新版本经 `notify::notify_upgrade()` 发通知，标题按 `config.lang` 在发送瞬间解析，
  深链 `/settings` 复用 `tap` → `window.location.hash`；每版本只发一次，跳过版本不再提醒。
- **测试**：选源 / semver / 平台映射 / 24h 到期 / 跳过 / 失败回落均为不依赖 `AppHandle` 的
  inline tests；`web/tests/upgrade.spec.js` 用真 `api.js` + stub fetch 覆盖正常与异常双路径。
  CI 的 Linux 与 windows-latest 都实跑 `cargo test`（Windows 侧含执行节点超时清场用例；测试二进制
  能启动靠 `build.rs` 把应用清单链进所有 target，见「执行节点」一节的说明）；
  本机 Windows 若缺 MSVC 工具链，只用 `cargo check --all-targets` / `cargo test --no-run`
  做编译校验，并如实标注「未执行」。

## 常用命令

```bash
make web-install      # bun install
make web-dev          # vite dev（:5173，代理 /api 到 localhost:3500）
make web-build        # 产出 web/dist（外壳内嵌它）
make web-test         # vitest
make web-coverage     # vitest + v8 覆盖率（src/**）
make web-audit        # impeccable UI 门禁：源码扫描 + 可选渲染扫描（URL="..." 传入）
make desktop-scripts-test      # 发布脚本 vitest（desktop/tests）
make desktop-scripts-coverage  # 同上 + v8 覆盖率（scripts/**）
make desktop-install  # @tauri-apps/cli
make desktop-dev      # web-build + tauri dev
make desktop-build    # web-build + tauri build（宿主平台安装包）
make desktop-test     # cargo test
make desktop-test-report # 同上 + desktop-test.log 与可粘贴摘要（与 CI 的 step summary 同形）
make desktop-coverage # cargo llvm-cov + 行覆盖 >=88% 闸门（需 cargo-llvm-cov）
make desktop-check    # cargo check --all-targets
make web-smoke        # 真 socket + node:http 桩（store 与 api.js）
make desktop-smoke    # 真上游 + 真 axum 代理（bootstrap → 转发 → 通知）
make smoke            # 上面两条
make icons            # 从 assets/app-icon.png 派生全部尺寸
make stamp VERSION=x  # 同步版本号到 Cargo.toml / tauri.conf.json
make test             # web-test + desktop-scripts-test + desktop-test
make clean
```

## 开发流程（硬性要求）

1. **Plan 模式产出 `requirements.md`**（功能边界 / API / 表结构 / 异常 / 验收标准），
   人工审核通过后再创建 `task.md` 分步实施。
2. **实现与单元测试同步**：新增功能必须补单测，覆盖正常与异常路径。
3. **合入前校验全绿**：前端 `bun run build` + `bun run test`；桌面 `cargo check` + `cargo test`；
   agenthub `go build` + `go vet` + `go test -race ./...`；涉及代理 / api.js / 通知链路时加跑 `make smoke`。
4. 改动行为时同步三件套：`README.md`、`requirements.md`、`task.md`；只改代码不改文档视为未完成。
5. 渐进式披露：本文件保持精简，领域细节写在各自子目录或代码注释中。
