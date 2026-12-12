# agentbuddy 发布说明

agentbuddy 是 agenthub 的 Tauri v2 桌面客户端。它把 agenthub 工作台——工作区、线程、任务、
组织、通道、连接器、计算机、调度、人像与设置——对着用户指定的服务器打开，经由环回代理
重写 `/api`、`/a2a`、`/healthz` 与 `/.well-known`。

## 一、平台总览

- **桌面客户端，而非服务端**：agentbuddy 自身无后端、无数据库。它是包着 agenthub Web 工作台的
  Tauri v2（Rust）外壳，复用 agenthub 的认证、A2A 编排、注册中心与任务状态机。
- **环回代理**：Rust axum 代理绑定 `127.0.0.1:0`，仅把前缀 `/api`、`/a2a`、`/healthz` 与
  `/.well-known` 转发到用户配置的 agenthub 服务端；其余路径一律回退到内嵌 SPA 的
  `index.html`。服务端新增 `/api/*` 端点无需改动桌面端代码。
- **13 种语言**：en / zh / zh-TW / es / fr / de / it / ru / ja / ko / pt / ar / hi；外壳自有文案
  与工作台语言集保持一致。
- **纯单色 UI**：所有界面纯灰阶（十六进制三通道相等、无色彩词），由 Vitest 样式守卫强制。

## 二、桌面外壳

- **托盘与退出**：托盘含「打开 / 设置 / 关于 / 退出」，退出真正结束进程。
- **系统通知**：经 `tauri-plugin-notification` 投递，首次运行默认开启。工作台随通知发送一条
  站内路径（`{"title","body","link"}`），点击通知正文（`tap`）会真正跳过去：外壳先把路径入队，
  点击时恢复窗口并赋值 `window.location.hash`——工作台是 hash 路由，这就是一次真实路由跳转。
  只接受站内路径（`//host`、`javascript:`、控制字符一律拒绝），值先 JSON 编码再进 `eval`，
  且一次点击只消费一次。
- **托盘未读角标**：工作台在未读数变化时经 `POST /__shell/badge` 推给外壳（fire-and-forget，
  纯 Web 构建下静默）。tooltip 在所有平台显示「N 条未读」，支持的平台再在托盘标题上显示数字
  （超过 99 显示 `99+`）；计数留在进程里，因此切换语言重建菜单后角标不会消失，归零时才清空。
  文案走 13 语 `trayUnread`，纯函数实现，无窗口也能单测。
- **自动更新**：启动后及此后每 24 小时，外壳并发探测
  `github.com/ariacompute/agentbuddy` 与 `gitee.com/ariacompute/agentbuddy`，取响应最快的一源
  ——不看 IP、不采集位置；单源失败自动切到另一源。版本按 semver 比较，再按本地操作系统与
  CPU 架构匹配对应的签名安装包。发现新版本时弹系统通知（点击进入设置页），并在设置页卡片、
  侧栏横幅与关于页同时显示状态；点「立即升级」后由 `tauri-plugin-updater` 校验 minisign
  签名、安装并重启。自动检查可关闭、某个版本可跳过；当前平台没有发布包时给手动下载入口，
  不重试风暴。
- **会话持久化**：agenthub 会话 cookie 在应用重启间持久化——按服务器 URL 保存，启动时回放进
  cookie jar——切换服务器或重启不会强制重新登录。
- **主题**：应用默认浅色主题，连接/关于页提供切换并设置持久化的 `agentbuddy.theme`。
- **版本戳**：`vX.Y.Z@commit` 版本戳（由最新 git tag 加短提交号构成）显示在登录与关于页。
- **关闭行为**：窗口关闭时读取 `background` 偏好——开启（默认）则隐藏窗口、应用驻留托盘；
  关闭则退出应用。仅托盘「退出」会强制结束。
- **单实例**：应用驻留托盘时再次启动，唤回的是**原来那张窗口**——页面、代理端口、会话都不变，
  不会再起第二份（第二个托盘图标、一张空窗口）。首个进程把 `{pid, port, token}` 写进配置目录的
  `instance.json`，并对一句环回握手作出应答；没人应答的记录即视为过期，因此崩溃与正常退出表现一致。
- **代理准入**：绑定 `127.0.0.1` 只挡住网络、挡不住本机，所以端口本身不再足够。每次启动生成
  256 位 token 与一次性引导 nonce；窗口打开 `/__shell/bootstrap?nonce=…`，取得
  `ab_proxy=<token>; HttpOnly; SameSite=Strict` 后跳转到 `/`。其余路由——`/api`、`/a2a`、
  `/__shell/*` 与静态资源——都必须带这枚 Cookie（原生客户端可用 `Authorization: Bearer`），
  且 `Origin` 指向其他站点的请求在检查 Cookie 之前就被拒绝。token 从不进入 JavaScript
  （注入脚本读不到），转发上游前也会被剥掉。nonce 猜错**不会**消耗掉它：256 位无从猜起，
  而清空它等于让本机任何进程一次请求就能废掉窗口唯一的那次启动。
- **内容安全策略**：窗口打开的是普通环回源，`tauri.conf.json` 里的 CSP 到不了这些响应，
  因此策略由代理自己发：`script-src 'self'` 加每次响应一枚新 nonce——这也是首屏主题脚本
  被外置成 `web/public/theme-init.js` 的原因。服务器选定的策略原样透传：只丢逐跳头，
  上游的 `Content-Security-Policy`、`Strict-Transport-Security`、`X-Frame-Options` 全部保留。
- **凭据存储**：保存的会话 Cookie 等价于 bearer，因此按服务器 URL 存进系统凭据库——
  Windows 凭据管理器（DPAPI）、macOS 钥匙串、Linux Secret Service。没有任何凭据库响应时
  （无头机器、钥匙串已锁）回退为仅属主可读的 `session.json` 并把这件事写进日志，
  `/__shell/config` 以 `sessionBackend` 报告当前后端；已有的明文会话在首次读取时迁入并删除。
- **代理不再被上游放宽**：环回代理是进入控制台的唯一通道，因此这条通道的边界不由对端决定——
  上游 `Set-Cookie` 若名为 `ab_proxy`（或带 `__Host-` / `__Secure-` 前缀），整条丢弃，改不掉外壳
  自己的准入 Cookie；`Location` 按 **origin**（scheme + host + port）比对而非字符串前缀，
  `hub.example.com.evil.test` 这类伪装主机不再被改写到环回源上；转发路径含 `..`、`\`、`//` 或它们的
  百分号编码写法时，在抵达可能做归一化的服务端之前就以 `400 invalid_target` 拒绝；每个
  `/__shell/*` 响应与外壳自造的每个 JSON 错误都带 `Cache-Control: no-store` 与
  `X-Content-Type-Options: nosniff`。

## 三、工作台

- **Vue 3 + Vite（bun）** 工作台由外壳托管，采用左栏 + 右内容布局。
- **各屏**：原有八屏——登录、工作区、线程、任务追踪、组织、通道、连接器、设置——外加
  agent 能力屏、共享文件屏与能力下发屏，共 16 屏 / 17 条路由；线程与任务各自拥有独立的列表视图
  与详情视图；调度页则从目标列表长成了可观测的调度台。人像与知识库这两屏现在都有侧栏入口：前者
  有路由有界面、却只能手敲 URL 才能到达，后者此前根本没有界面。
- **共享文件**：新增独立页（`/files`，侧栏 `FolderOpen` 入口）。拖拽或点选上传，
  上传中显示等宽进度条与百分比，单文件上限直接取服务端返回的 `maxBytes`（发送前先挡一次超限）；
  文件表给出名称、大小、类型与上传时间，下载是普通链接直达 `/api/files/{id}/content`
  （字节不经 JS），删除走行内二次确认。没有文件与服务端关闭该功能是两种不同的空态。
  上传失败在拖拽区内给出本地化原因并可重试。
- **不留孤儿封装**：`lib/api.js` 的每个端点导出都必须被至少一处界面引用，由
  `tests/api-usage.spec.js` 强制；白名单只允许 `BASE` / `ApiError` / `authConfig` /
  `isAuthError` / `request` 这 5 个非端点 plumbing 导出（且须在 `api.js` 内被引用），端点导出零例外；
  `tests/round4.spec.js` 逐条钉住
  「界面 → 端点」的正常与异常两条路径，于是「有封装没人调」会在测试里红，而不是藏起来。
- **界面接线**：组织页可直接新建资源（`POST /api/resources`）；连接器页按需列出某个连接器
  声明的动作（`GET /api/connectors/{id}/actions`）；计算机页列出 agent 计算机卡片，删除前
  先重读再删（`GET /api/computers`、`GET/DELETE /api/computers/{id}`）；调度页展示并保存
  路由器的来源策略（`GET /api/router/policies`、`PUT /api/router/policies/{source}`），
  触发与工单可展开看正文与判定，实时帧会去抖刷新列表；线程输入框提供 `@` 候选（只从本线程
  发过言的 agent 里挑），并可停止委派（`DELETE /api/router/subscriptions/{threadId}`）。
- **会话与能力补全**（F11.4 / F12.2 / F12.3 / F14.4 / F15.2）：计算机卡片带一个明确标注
  「仅界面状态」的接管开关，不调用任何端点；线程输入框的回形针把文件上传到共享文件库，并把
  `[[asset:id:name]]` 标记随消息正文保存，会话内渲染为下载链接——服务端尚无 `thread_assets`
  表，但附件因此能跨刷新与重连保留；`origin=browser` 的消息渲染成动作卡（动作 / URL / 状态）；
  建议可编辑、接受（作为普通消息发出）或驳回；人像编辑器新增 `knowledge_ref`，服务端在委派给
  该 agent 时把绑定的知识片段前置进本次运行的 prompt。回复行现在也拿到 persona，`avatar_ref`
  头像因此在会话里真正显示（P3-7）。
- **目录分页**：组织页一次只读一个服务端窗口（`GET /api/resources?limit=25|50|100&offset=`，
  `limit=0` 为全量），范围按服务端回报的总数写成「1–25 / 共 137」，而不是数当前这一屏有几行。
  类型页签读服务端在 kind 过滤**之前**算好的 `counts`，因此选中某一类不会把其他类读成 0；
  健康条读 `health`。搜索是服务端 `q` 加 250ms 防抖（一次按键不等于一次请求），改筛选或页大小
  回第一页，卸载时丢掉待发的那次；技能手册单独整份读取（`kind=skill&limit=0`）——按页的混合
  集合里「本页没有技能」不等于「没有技能」。
- **目录拓扑**：组织页的第二个标签把资源与任务的关系画成两种视图——手写 SVG 平面图与
  three.js（WebGL）立体图，WebGL 被拒时给出文字回退。`three` 在独立分块里按需加载，只看
  2D 的人不会下载它；挂载令牌让「加载途中 3D→2D→3D」丢弃过期的场景，而不是留下一个渲染器
  和一条 60fps 动画循环。流向边由真实任务 span 驱动（`GET /api/tasks/{id}/spans`）；
  `skipped` 与 `input-required` 两种 hop 状态有自己的虚线与图例，不再和正常 hop 长得一样。
  每个节点带一个透明 `.topo-hit` 命中圈，半径按 SVG 实际绘制比例换算（22 CSS px，
  且不低于原先的 30 用户单位），因此窄窗口或缩放后仍是 44px 触控目标，不会再缩到 36.3px；
  E2E 也是点图本身打开详情。整份目录改成约每分钟重读一次，不再跟着 5s 轮询走；页面隐藏时
  整个轮询暂停，任务仍保持 5s 节奏，而单条任务的轨迹只读一次（运行中的任务由事件流推送新
  span），另有约每分钟一次的重读，作为事件流断掉时的兜底。图例改用真正的 `<line>`
  复刻边的 stroke-dasharray，不再用边框样式去近似它画不出来的比例。
- **知识库分页**：`GET /api/knowledge` 改读 agenthub 的分页信封
  `{chunks,total,limit,offset}`（最新优先，同秒按 id 破平），知识库页一次只取一窗，
  带每页条数与「1–10 / 共 137」的范围，而不再整份拉回、把本页长度当总数；页面从不发
  `limit: 0`。桩也回同一种信封，并且对服务端会拒的非法窗口（`limit=abc`、`offset=-1`、
  `limit=500`）同样回 `400 bad_request`，不再夹成一个 200。
- **任务里的 agent 显示名字**：任务卡此前直接印 `resourceId`。任务列表现在把本页能看到的 id
  去重后**一次**批量问服务端（`POST /api/resources/batch`，上限 100）；查不到的 id 与整次批量
  失败都回落到显示 id，取名失败不会让列表变空。
- **审批卡的按钮终于有字**：工作台的审批卡向 `task` 文案表要 `approvalApprove` /
  `approvalReject` / `approvalView`，而这三个键只存在于 `workspace` 表。缺键解析成 `undefined`，
  于是正文正常、三个按钮在 13 种语言下全是空白。现在改读 `workspace` 命名空间，并新增
  `tests/copy-keys.spec.js`：静态扫描 `src/**` 里每一处字面量 `t('键')`，按该文件自己的
  `useCopy('ns')` 断言键存在——这正是当初能拦住这类缺陷的守卫；非字面量调用以精确白名单钉住。
- **设置页的写入不会互相超车**：设置页每个控件都提交整块偏好，两次快速操作若乱序到达，后到的
  旧快照会覆盖先到的新值（先关后台再填静默分钟，后台会被改回去）。现在写入串成队列：快照在
  控件变化的那一刻取好，按调用顺序落地。外壳侧本来就是逐字段合并，`cargo test` 新增用例把这条
  性质钉住，连接页那种只带一个键的补丁（`{lang}`、`{notify_enabled}`）不会再重置其余字段。
- **线程流自己负责重连**：`subscribeThreadEvents` 不再依赖浏览器的隐式重试，掉线后按 1 秒间隔
  最多重连 3 次，并从帧里维护 `seq` 游标——今天它是空转的（agenthub 每次连接都全量重放线程
  历史，且消息没有 `seq`，所以正文靠消息 id 合并保持幂等）。服务端将来给线程帧编号，查询串
  立刻生效，客户端不必再改。
- **上传只有一把尺子**：会话输入区的回形针现在读服务端返回的 `maxBytes`（与共享文件屏同一次
  读取），超限在发出第一个字节之前就拒掉，而不是整份传完再被拒。
- **删除即消失**：服务端对「删不到的行」回 404 而不是 204，因此另一台机器上删掉的目标、通道、
  计算机或文件回来时会带 `schedule_not_found` / `channel_not_found` / `computer_not_found` /
  `file_not_found`；调度、通道、计算机与文件四屏都把它当作「已经没了」并重拉列表，而不是对一行
  已经不存在的记录弹一句拒绝。其余失败仍按本地化文案就地显示，行不消失。
- **多语言与主题**：语言切换（13 语）与明/暗主题、人像头像及通知中心。

## 四、通道、连接器与语音

- **通道**：把 Slack / Teams / Telegram / SMS 绑定到线程；查看投递记录、配置签名密钥
  （仅环境变量名）。未送达的回执带「重试」（`POST /api/channels/{id}/deliveries/{did}/retry`），
  已送达的不给重试入口；通道错误一律显示本地化文案，不再打印机器码。
- **连接器**：列出 `kind=mcp` 资源，设置 `off / ask_first / allowed` 策略并触发动作；
  `ask_first` 会把动作真正挂起，并在连接器页形成可操作的**审批队列**——每条显示连接器名、
  等宽动作名、参数摘要（悬浮看全文）与请求时间，「批准」即让服务端真跑一次、「拒绝」即终止。
  决策后重新拉取队列而不是本地猜测；失败的行保留并就地给出原因（已决定、已不存在）。
  修掉了「动作名两边字段不一致」的报文错位（服务端读 `action`）。
- **语音**：录制语音片段，以 multipart 上传至 `POST /api/threads/{id}/audio`，并回放
  agent 的 TTS 回复。

## 五、Agent 能力视图

对应 agenthub 的 F10–F16，工作台新增覆盖 agent 能力面的视图。其中调度已接上 agenthub 的真实
触发路由器，其余仍为确定性脚手架（深层能力在服务端标 `TODO(real)`）：

- **执行环境**：计算机屏升级为 agenthub 沙盒控制台的控制台——按隔离层分组的后端目录（每项都给出
  是否可用**以及不可用的原因**）、五指标水位条（活跃租约 / 待执行任务 / 在线节点 / 最近执行 /
  上次清扫）、带到期倒计时的租约卡片，以及可试跑命令的审计抽屉。终止租约前二次确认；服务端未
  接线该能力时页面直接说明「沙盒已关闭」及开启方式，而不是画一条看起来健康的 0。
- **调度台**：读取 agenthub 的触发路由器，而不再是 mock 计时器——顶部「水位条」（待判定 /
  运行中 / 待人工 / 本批数量 / 已跑节拍）、该目标的运行历史时间线（可点进真实任务追踪）、
  以及最近触发流并对每一行标注判定结果（`GET /api/router/stats`、`/triggers`、`/tickets`）。
  「立即运行」触发一次目标（`POST /api/schedules/{id}/run`），「推进一拍」请求一轮调度
  （`POST /api/router/passes`），在飞的运行可取消或交回。服务端关闭调度器时页面直接说明，
  而不是显示一排看起来健康的 0。
- **目标**：创建、编辑与删除主动目标——目标 / cron 表达式 / 是否启用
  （`GET/POST/PUT/DELETE /api/schedules`），cron 表达式在保存时校验。
- **人像编辑器**：编辑 agent 的人像档案——角色、指令、MBTI、头像与标题——并通过资源
  更新端点持久化到 agenthub。
- **能力下发**：把 MCP 服务与 Skill 手册绑定到某个智能体，再把 agenthub 据此解析出的能力包
  作为一条任务下发。左列是可搜索的智能体列表（健康圆点、已绑定数、选中行左侧边条），右列编辑
  两组绑定并预览结果——每个 MCP 条目给出传输方式、地址或命令、工具白名单、所需环境变量名与认证
  方式，每个手册给出触发词、步骤、工具与截断过的说明书。保存是**整体** `PUT`（先
  `GET /api/resources/{id}`，只改 `kind_config.agent.mcp/skills`，其余字段原样回传），保存后
  重新拉取能力包，因为包由绑定派生。`status` 显式回填：留空会被服务端解析成命名空间默认值，
  把已批准的智能体打回待审。已绑定但当前看不到的 id 保留在草稿里，渲染成虚线的「未解析」chip，
  只能由操作者显式移除——「你看不到」不能变成「它从没绑过」。「清空」在刚打开的记录上也可用
  （撤销全部能力本身就是那次编辑）；下发（`POST /api/resources/{id}/distribution`）故意允许空包，
  因为空包正是告诉智能体「能力已被撤销」的方式。返回的是任务编号，并直接给出跳转 `/tasks/{id}`
  的链接；拒绝保留机器码（`forbidden`、`feature_unavailable`、「不是智能体」）并本地化显示。
  没有 `resources:write` 时，保存、清空、勾选与下发全部禁用并说明原因。

## 六、执行节点（BYOM）

设置页新增**执行节点**区块，默认关闭。开启前必须先确认，因为这会让服务端以你的身份在这台机器上
执行命令。它**不做**什么与它做什么同样重要：

- **没有 shell**——参数直接 exec；只接受白名单里的精确命令名，`sh` / `bash` / `cmd` 在构造上即被拒绝，
  **启动器**同样被拒（`env`、`sudo`、`xargs`、`timeout`、`setsid`、`chroot`、`ssh`、`docker`、`make`、
  `gdb` …）：允许 `env` 等于允许 `env sh -c '…'`。判定忽略大小写与一个 `.exe` 后缀，且在**每个任务**
  上重新执行，旧版本写下的白名单不给怀疑的余地；
- **单一根目录**——工作根目录必须是绝对路径，且不能是文件系统根（`/`、`C:\`）——那只意味着「整台机器」；
  目录之外的读写与执行一律不可能；
- **有界**——超时会杀掉整个进程组，输出截断，并发有上限；
- **可见**——节点 id、最近心跳与最近一次拒绝原因都显示在区块里，且由外壳返回的机器码本地化而来。

节点跑在 Rust 进程内。网页视图只能通过 `/__shell/executor` 读取它的状态，因此即使控制台页面被
攻破，也拿不到文件系统或命令执行权限。

## 七、鉴权与离线韧性

- 工作台区分会话过期与服务器宕机，从而提示重新登录而非误报离线，并在退出登录后返回登录页。
- **静默期从「你设定的那一刻」起算。** 原来的锚点是首次读取设置的时间，于是开了两小时的页面
  选「静默 30 分钟」会算出已经过去的窗口，静默根本不生效。现在读取与保存都以当前时刻为锚。

## 八、跨平台构建与发布

- 6 个下载：`deb` + 便携 tarball（Linux）、`dmg` + 便携 tarball（macOS aarch64）、
  `msi` + 便携 zip（Windows）；加 `latest.json`、`latest-gitee.json`、`SHA256SUMS`
  共恰好 9 个 assets。
- 配置仓库 secrets `UPDATER_PUBKEY` 与 `TAURI_SIGNING_PRIVATE_KEY` 后，release 把公钥注入
  `desktop/src-tauri/src/upgrade/mod.rs`（运行时验签）与 `tauri.conf.json` 的
  `plugins.updater.pubkey`，并用 `tauri signer sign --app-version V` **直接给 6 个下载签名**。
  base64 签名内嵌在 `latest.json`（GitHub 资产 URL）与 `latest-gitee.json`（Gitee 资产 URL）：
  `platforms` 指向各平台可安装的那个资产，`signatures` 覆盖全部 6 个。不再发布独立更新包、
  `.sig` 或 `updater-*.json`，且从不打开 `bundle.createUpdaterArtifacts`——因此不会产出
  AppImage 与重复 msi。Gitee 镜像上传同样 6 个下载，并把 `latest-gitee.json` 重命名为
  `latest.json`；每份清单只指向自己那一源。发布前的 `verify` 步骤会拒绝任何不等于这 9 个
  文件的集合。未配置密钥时同样发布这 9 个文件，但 `platforms`/`signatures` 为空，
  客户端自动降级为手动下载。
- **生成的图标其实不是能解码的 PNG。** 图标编码器把 `BFINAL` 写进了 stored block 头的
  bit 7（应为 bit 0），于是它产出的每个文件——三档 PNG 以及包着 PNG 的 ICO / ICNS——都是
  「容器合法、IDAT 谁也解不出来」的坏图（inflater 报 `unexpected end of file`）。现在头部是
  `BFINAL | BTYPE=00`，受版本管理的 `assets/app-icon.png` 已按修好的编码器重新生成；
  用例会对每一档真实 inflate、逐行校验 filter 字节并重算每个块的 CRC。
- **缺参数的 `verify` 不再「成功」。** `latest-json.mjs` 的用法错误原来返回退出码 0
  （设了 `process.exitCode` 却仍 `return 0`），release 里少传一个参数的步骤会被算作通过；
  现在抛错并以退出码 1 结束。
- **发布脚本本身也进了测试。** `desktop/scripts/` 下五个脚本（版本戳、图标编码、公钥注入、
  签名密钥规范化、`latest.json` 组装）跑在三个 CI 主机与 release job 自己的文件上，但此前
  只有 `latest-json.mjs` 有测试，还是覆盖率工具看不见的子进程跑法。现在它们有独立的
  Vitest 工程（`desktop/vitest.config.js`）与一个不需要 Rust 工具链的 CI job，
  `scripts/**` 的语句、行、分支、函数四项 **100%**，没有任何文件被排除。
- 两个包里的 `vitest` 与 `@vitest/coverage-v8` 版本对齐到 `2.1.9`（混版本会打印
  "Running mixed versions is not supported"，百分比随之失去意义）。
- Linux 上从源码构建还需 `libdbus-1-dev` 与 `pkg-config`：会话存在 Secret Service 里，
  经 D-Bus 访问。Windows 与 macOS 无额外依赖——凭据管理器与钥匙串是系统自带的。

## 九、测试

- Vitest 覆盖 i18n 完整性、单色守卫、连接器策略、轮询监控、通知、语音、登录守卫与外壳根组件、
  模态框与录音组件、API 客户端（每个端点包装各一条用例，路由挪了会在这里红而不是在某一屏上），
  并为每一屏补齐用例（筛选、预算、人像切换、目标新建/启停/删除及每条失败路径、调度水位与
  倒计时、通道新建/删除/重试与仅 SMS 出现的 destination 字段、执行环境控制台与租约操作、
  登录与注册、逐屏的「界面→端点」正常与异常双路径、`lib/api.js` 的导出引用守卫，
  以及专门覆盖「正常路径走不到的分支」的一组用例，外加共享文件页与连接器审批队列，
  以及最后一轮补的边角：无机器码的失败、缺 MIME / 缺连接器名的行、没有参数的审批，
  外加更新卡片的三条外壳路由、每种状态机器码与「无外壳」路径；最后再补一轮
  「按钮 disabled 时点不到的守卫」——直接调用处理函数覆盖提前返回、空响应体与未知机器码，
  并用服务端渲染覆盖无 `window` 的 setup 分支；本轮再加目录的一页窗口与范围文案、翻页两端、
  搜索防抖（定时器到点前不下发、到点后只下发一次）与卸载时丢弃待发搜索、技能册的独立整份读
  及其单独失败的路径，以及批量读取的去重、缺失回落、100 上限与失败回落）；能力下发另有两组
  用例——合并规则（整体回传、只改两个数组、`status` 回填、未解析 id 不被丢弃）与屏幕本身
  （目录取数、只含 Skill 与「只有一个 id」两种包形状、保存携带完整 Entry、前一智能体的迟到响应
  被丢弃、刚打开的记录也能清空、403/503 与无机器码的回落，以及直接调用处理函数覆盖全部写入
  守卫）。**共 44 个 spec、1198 条用例**，全程离线。
- **每一处字面量文案键都按它自己的命名空间校验**：`tests/copy-keys.spec.js` 遍历
  `src/**`，按每个文件声明的 `useCopy('ns')`，断言每一处字面量 `t('键')` 在该表里解析成
  非空英文串（当前 539 处）。`const` / `let` / `var` 三种声明都识别，写 `let` 不会再让整份文件
  被静默跳过。12 处非字面量调用（`t(key)`、`t(map[x])`）是精确白名单，并且每处都要声明它能产出的键：
  这些键会到同一批表里逐个解析（`lib/errors.js` 由 `CODE_KEYS` 的取值派生，不手抄），
  映射背后的缺句因此也拦得住。审批卡三个空白按钮踩的就是这条守卫。
- **重连不再泄漏流**：`subscribeThreadEvents` / `subscribeTaskEvents` 会在处理错误的那个
  `EventSource` 上先 `close()`（每次显式重连之前也先关掉上一条）。浏览器本身就会对网络级断连
  自动重连，叠加显式重连时每掉线一次就多一条永不停歇的连接，服务端还会按断线次数重放整份历史。
  回归用例把数量钉住：连续掉线三次后只有一条 source 处于打开状态，`close()` 之后全部关闭。
- **附件上限一次运行只读一次**：`/files` 本来就持有列表，因此把 `maxBytes` 记进
  `lib/files-limit.js`；会话页复用该值，不再为一个标量重拉整份列表。0 与读取失败永不缓存，
  选中附件时若仍没有上限会再确认一次，挂载读取未落地就选文件的路径不会再发出服务端必拒的附件。
- `bun run test:coverage`（v8，对应 `make web-coverage`）报告：语句、行、分支、函数四项
  均 **100%**（15560 条语句、3082 个分支、629 个函数、15560 行）。没有未覆盖的防御分支，
  也没有从报告里排除任何文件。
- **拓扑标签两端都测**：jsdom 用例钉住 2D 投影、挂载令牌的三条过期路径（切换标签、卸载、
  import 失败）、命中圈几何、目录的慢节奏与页面隐藏暂停，以及四种边状态与五项图例；
  E2E 旅程逐个数 `.topo-hit` 的 `getBoundingClientRect()` 并点它打开详情卡。
- **断言等的是效果，不是「一拍」。** 点击之后只等一次 `flushPromises` 就是一场竞态：机器一忙，
  点击背后的 promise 链会在断言之后才落地。`testTimeout` / `hookTimeout` 抬到 20s（jsdom 里
  整包 bootstrap 是最慢的用例，v8 插桩再翻倍），凡是「操作完再断言请求 / 路由 / 状态」的地方
  一律用 `vi.waitFor` 等效果。于是「带插桩跑一轮随机红一两条」变成了连跑五轮全绿。
- `cd desktop && bun run test`（或 `test:coverage`）让发布脚本不再只是「相信它」：**26 个 spec、503 条用例**
  覆盖图标编码器、版本戳、三个签名脚本（注入 / 校验 / 密钥规整）、`latest.json` 组装
  （collect / manifest / verify，连每条拒绝路径都算上）、入口判定助手，以及一条 E2E spec
  卫生扫描——语句、行、分支、函数四项 **100%**（3682 / 3682 / 1362 / 263），同样没有排除项。
  它不需要 Rust 工具链，CI 单列一个 job 跑。图标用例现在只断言「这五个文件写下去了」以及「不属于它的文件不被动」，
  而不是「目录里恰好五个文件」——`tauri icon` 会在同一目录留下 android/、ios/ 与
  Square*Logo 一套。
- 脚本改成可导入而非只能在 shell 里跑：导出纯函数 + 无参 `main()`，目录、根路径、环境变量与
  argv 一律经默认参数注入，失败转成 `::error::` 与退出码 1；入口判定收在
  `scripts/lib/entry.mjs`，「我是不是那个被启动的进程」因此是套件能直接调用的普通函数——
  这也是闸门不用 `exclude`、不用 `/* v8 ignore */` 就能到 100% 的原因。`cli.spec.js`
  仍用真子进程跑脚本，钉住 argv 解析与进程退出码。
- `cargo test` 覆盖代理（准入控制、nonce 握手、Cookie 重写、流式转发、来源闸、角标端点）、
  配置（语言回落、按服务器隔离的会话存储、明文迁移）、i18n（13 语键集与英文顺序完全一致、
  语言代码编译期对齐 `web/src/lib/languages.js`）与托盘映射；本轮另加升级模块的纯逻辑用例
  （双源择优、semver 比较、平台映射、24h 到期、跳过版本、失败回落）与无窗口路由用例，
  以及此前的托盘角标
  （0 条、`99+`、每种语言各一断言）与 5 条静态文件服务用例（真实 `app_version_stamp()` 形状，
  而非复制一份格式串；客户端路由回落到 shell 且 CSP **每响应**一个新 nonce；缺文件是 404 而不是
  SPA 回落；`assets/` 长期缓存 vs 其余 `no-cache`；about 页的 boot `page`）。CI 的 Linux 与
  windows-latest 两个矩阵都实跑 `cargo test`（Windows 侧另有一条超时清场用例，用 `ping -n 6`
  证明 `start_kill` 兜底会按时收场）；本机 Windows 若测试二进制起不来，只做编译校验并如实
  标注未执行。CI 把 Linux 那次的输出写进 `GITHUB_STEP_SUMMARY` 并上传 `desktop-test.log`，
  本机可用 `make desktop-test-report` 生成同样的摘要。
- **桌面 E2E 驱动的是真客户端**：`desktop/e2e` 经 `tauri-driver` 与 `WebKitWebDriver` 启动调试
  二进制，读可见文案、点元素，并一律经请求日志断言而**不**去读 store——**16 个 spec、143 条用例**，
  Linux 为权威平台，其余主机把自己记为参考。背后的 stub 覆盖各屏会调的每个端点，包括本轮为能力
  下发新增的三个（单条记录、解析出的能力包、回任务编号的下发），`PUT` 与 agenthub 一样**整体
  替换**记录，因此契约用例能证明「省略 `status` 就真的没有 `status`」。其中 16 条完全不需要
  Rust 工具链，CI 先跑这一档。这里还暴露并修掉两个隔离问题：导航到界面**已经停留**的 hash 不会
  产生 `hashchange`，新 journey 因此先 `remount()` 再断言（否则上一用例缓存的记录会盖住新数据）；
  截图任务结束时把唯一共用的 WebView 留在中文，导致紧随其后的文件按英文文案找元素、全部超时
  ——现在它会在 `afterAll` 里复位英文。截图为 16 条路由 × 中英两种语言，共 32 张。
- **这些旅程本来是 flaky 的，问题在「等」上**：过去连续七次完整 Linux 运行里有六次失败，每次失败的
  集合还不同——在「tone 已翻转」与「文案可读」之间读了一次状态、和触发请求的点击同一拍去数请求、
  在 POST 落地前读回偏好、用「第一个含数字输入框的 section」定位通知卡。四处都改成等**效果**，
  通知卡改用 `data-settings` 标记而不是位置 XPath；此后连续三次完整运行 143/143 全绿。本轮新增的
  8 条旅程覆盖 5 项 §3.1 特性与会话头像：接管只改界面（用 `/api/computers` 写请求计数证明）、
  回形针上传的附件重载后仍可下载、`origin=browser` 渲染成动作卡、建议的接受 / 编辑 / 驳回各一条、
  头像取嵌套 persona 的 `avatar_ref`、保存的 `knowledge_ref` 从资源里读回。stub 也补上了
  `POST /api/resources/batch` 与对应探针，任务列表的取名路径因此进入契约测试，而不是永远走失败回落。
  同族的另外三处竞态也一并修掉：WebKit 在首帧结算前会返回空串的元素文本读取、`location.reload()`
  之后紧接着导航落进半启动文档、以及 `open()` 被侧栏自己的 `section.card` 提前满足的知识库计数——
  现在分别等元素文本、等 reload 后的路由与 composer、等 `article.card`。本轮把同一条规则铺满全
  套件：`connect.spec.js` 的 4 处 `wd.text(await waitForElement(…))`（阿拉伯语标签读成空串）、
  `connectors.spec.js` 请求落地后立刻读文案、以及 26 处「点完就读」都改成 `waitForSelectorText` /
  `waitForText` 等文案本身；`desktop/tests/e2e-spec-hygiene.spec.js` 会拦下任何重新引入
  「先读后等」的 spec。
- **harness 按进程组收场**：`xvfb-run` 包着 `tauri-driver`，后者再拉起应用与 `WebKitWebDriver`；
  只杀 `xvfb-run` 脚本会把 `Xvfb` 与原生 driver 留在后台，而残留的 `WebKitWebDriver` 占住写死的
  4445，使之后每条 orchestrator 用例都等到超时。现在 POSIX 上的子进程默认 `detached`（自成组长），
  先整组 `SIGTERM`、宽限期后整组 `SIGKILL`，teardown 再**问端口**是否已释放（未释放则按镜像名再清一次），
  结果写进 `run.json` 的 `nativeDriverPortReleased`。E2E 文档的用例数也重新对齐：16 个 spec / 143 条用例。
