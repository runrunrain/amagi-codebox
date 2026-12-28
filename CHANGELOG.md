# Changelog

本项目所有值得记录的变更都会维护在此文档中。

格式遵循 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)，版本号遵循 [Semantic Versioning](https://semver.org/lang/zh-CN/)，版本章节沿用仓库现有 Git 标签。

## [1.3.169] - 2026-12-28

### Added

- 仪表盘支持指定默认启动引擎，分别保存 Claude Code、OpenCode、Codex、Pi 和 Antigravity CLI 的预设、启动模式与 Shell。保存后立即应用到会话设置。
- 系统日志新增会话启动、AI 代理、Terminal-Bench、环境检测、WSL 同步、提供商和扩展管理的操作结果与耗时。支持展开详情、筛选异常、按会话 ID 搜索及导出匹配记录，默认隐藏正常的用量同步和额度探测。

### Fixed

- 修复 WSL 代理警告导致 Node 和 CLI 版本乱码、安装状态误判及升级按钮换行的问题。仅在 Windows 侧安装的 CLI 不再被误报为 WSL 原生安装。
- 改进 Claude Code 在 Windows 上的 npm 安装检测，避免清理临时目录时误删可用安装，并完善配置写入时的路径校验。

## [1.3.168] - 2026-12-15

### Fixed

- 修复从手机远程启动或重启 WSL 中的 Pi 会话后，页面一直显示「正在连接会话网页」的问题。Windows 桌面端现在会将会话网页的端口和认证令牌一并传入 WSL。请更新 Windows 桌面端，保存工作后重新启动受影响的会话，无需重新配对手机。

## [1.3.167] - 2026-12-14

### Added

- 安卓客户端打开或回到前台时会自动检查正式版更新，也可在首页或「设置与管理」手动检查。确认更新后，应用会下载并校验 APK，再由系统提示安装。使用 1.3.166 的用户请先手动下载安装本版，无需卸载旧版。

### Fixed

- 修复 Windows 桌面端写入 Pi 或 Codex 配置后刷新目录时被拒绝访问的问题。此前从手机使用终端预设（如 Pi 的 `glm-5.4`）启动远程会话时，可能出现 `session.launch_failed`。请更新提供远程访问的 Windows 桌面端，无需重新配对。

## [1.3.166] - 2026-12-14

### Added

- 新增 Android 8.0 及以上版本的客户端。可在应用内扫码、从相册识别二维码或手动配对，保存并切换多台电脑。首次使用请在电脑「设置 → 远程控制」开启局域网访问并生成配对码。
- 安卓客户端支持查看会话网页、接管和释放控制权，也可切换到远程终端，使用手机输入法和快捷键发送指令、查找并复制输出。支持浅色、深色、跟随系统及查看会话时保持亮屏。

### Changed

- 移动端会话大厅支持搜索、按状态筛选和查看详情，可按电脑端配置启动 Claude Code、OpenCode、Codex、Pi 和 Antigravity CLI 会话，并管理会话的停止、重启和移除。
- Windows、macOS 和 Android 统一版本号并在同一 GitHub Release 发布。安卓安装包沿用 1.0.5 的签名，支持覆盖升级，并提供 SHA-256 校验文件。

### Fixed

- 修复移动网页重开会话大厅或设置页后误显示「未配对」的问题。网页会向电脑验证已有设备 Cookie。切换代理遇到网络拦截时，页面显示「待验证」，网络恢复后重新检查授权。
- 修复手机深色模式下会话网页背景与主题不一致的问题。

## [1.3.165] - 2026-12-12

### Added

- 远程启动设置与移动端 CLI 启动器全量同步：桌面端 `DashboardDefaults`、提供商/预设、路径与终端配置变更后自动刷新远程 `HostSummary` 缓存；移动端 `CliLauncher` 与服务端 `BuildPlan` 统一支持宿主机原生/全局模式保留引用（`agy/native`、`agy/native/default`、`opencode/global`），并在缺省时与桌面端默认启动项保持一致。

### Fixed

- 清理前端 `__custom__` 占位 Shell 值写入配置的问题，并修复 `AgyShell` 默认值回退逻辑。

## [1.3.164] - 2026-12-11

### Fixed

- WSL 会话的「提交/推送」面板支持发行版内 Linux 路径工作目录（`/mnt/<盘符>/…`、`/home/…`、`~/…`）：此前宿主 git.exe 无法消费该形态而一律前置拦截（「读取仓库状态失败」），现按该会话实际所在的 WSL 发行版（PTY 启动瞬间捕获的目标，不猜默认发行版）在发行版内执行 git（`wsl.exe --exec git -C`，参数逐个透传、无 shell、无 `--cd`，提交信息经 stdin 透传），git 身份/凭据/远端配置沿用发行版内配置；Windows 盘符路径与原生会话行为不变。发行版内未安装 git、发行版未注册、会话已释放、超时等失败给出可操作提示，且 git 未能在目标里跑起来的失败不再被伪装成「不是 Git 仓库」。

## [1.3.163] - 2026-12-10

### Added

- 额度页新增 Google AI Ultra（Pi 登录订阅）本地查询：读取 Pi 登录状态与本地会话记录，统计当前自然月的 Token 用量与调用轮次，不外发任何网络请求；官方未开放余量百分比时不伪造进度条，展示四模型共享月度池提示。月度耗尽（429）、账号无合资格套餐（402/403）与登录过期（7 天重连）分别有独立状态提示，未登录其他 Pi 订阅时返回「暂不支持」灰卡而不误报获取失败。

## [1.3.162] - 2026-12-10

### Added

- WSL2 NAT 或未知网络模式下，启动 WSL 会话时自动建立经 `wsl.exe` 管道转发的发行版本地回环桥接，AI 代理分流不再要求 `networkingMode=mirrored`（需发行版内已安装 python3 或 node；桥接失败时拒绝启动并提示切换网络模式或停用分流）。mirrored 模式仍直连宿主回环入口。

### Fixed

- 保存提供商配置不再静默清空 `wire_api` 等未列入重建清单的字段：API Key 清理改为「拷贝后仅清空」，格式结构未来新增字段也不会在保存时丢失；同步移除 agent CLI 侧为此临时加的 wire_api 保全逻辑。

## [1.3.161] - 2026-12-06

### Fixed

- Terminal-Bench 下载缺少缓存的任务文件时优先使用版本归档，小型任务也能减少逐文件请求，降低触发 GitHub 限流的概率。归档读取失败时回退到逐文件下载和校验。

## [1.3.160] - 2026-12-06

### Changed

- 移动端启动会话时，可单独选择工作目录、提供商、预设、模型和 Shell，并查看继承的默认模型。
- 会话网页调整模型与思考强度面板的位置和布局，并改进移动端软键盘弹出时的输入区显示。

### Fixed

- 在 WSL 中启动 Claude Code 失败时，终端显示退出码和返回 Shell 的提示。设置页增加第三方 API Key 模式的首次启动修复指引。

## [1.3.159] - 2026-12-06

### Changed

- 桌面会话网页的麦克风移到发送按钮左侧。听写只追加到当前草稿，不会自动发送。
- 搭配 amagi-pi 2.23.16，Pi 桌面网页的输入栏按「模型选择 → 麦克风 → 发送」排列，可切换当前会话的模型和思考强度。旧版插件仍可使用原来的听写入口。

## [1.3.158] - 2026-12-06

### Added

- 桌面终端支持语音听写。可在「设置 → 终端」选择转录提供商和模型，并将识别文本填入当前输入框。
- Pi 的 Amagi 配置支持手动刷新模型清单，页面可见时也会定期刷新。

### Fixed

- Pi 模型清单以已安装 Pi 的内置聊天模型为基础，并合并更新的缓存，补齐可选模型。
- 局域网配对与远程访问提示共用网卡地址筛选规则。Windows 优先选用物理以太网或 Wi-Fi 网卡，减少虚拟网卡地址导致的连接失败。

## [1.3.157] - 2026-12-06

### Added

- 会话网页扩展到 Codex、OpenCode 和 Antigravity CLI：网页直接读取本次启动的终端输出，保留各 CLI 的原生菜单、确认提示与按键。桌面终端工具栏新增「网页」切换项，Pi 会话在网页就绪后自动进入，其余 CLI 沿用原启动视图。移动端打开会话时统一进入会话网页，旧的终端与时间线链接也进入该页。
- 会话网页的输入栏可调节思考强度、切换模型。Pi 读取当前会话的模型目录（`GET/PUT /api/model-settings`，写入需持有设备控制权）；Codex、Claude Code 和 OpenCode 从运行中的 CLI 读取选项；Antigravity 使用原生菜单。
- Agent CLI 新增 `benchmark` 命令组：`start`、`stop`、`rerun`、`detail`、`overview`、`artifact`、`presets`、`install`、`update`、`sync`、`registry-proxy`、`registry-mirror`、`container-proxy`。
- Terminal-Bench 运行详情新增逐题 token、缓存用量与费用。费用优先采用 Harbor 报告值，缺失时按用量统计的价格表估算。评测计划草稿在重启后保留。
- 内置会话网页的样式、Markdown 与工具卡同步自 `amagi-pi` 的 `webui/src`（版本 `817f0db`），来源与 MIT 许可证随仓保存于 `webui-claude/src/amagi-pi/`，由 `webui-claude/scripts/sync-pi-ui.mjs` 更新。

### Changed

- 环境检测识别随 Codex 桌面端安装的 CLI（Windows 应用包与 macOS `Codex.app`/`ChatGPT.app`）。该来源不再提供安装、更新或修复命令，提示随 Codex 桌面端更新。
- Windows 上检测到 Antigravity 桌面端但缺少 `agy.exe` 时给出明确提示；`agy.exe` 识别为原生安装方式。
- Terminal-Bench 未指定评测对象时默认使用 `pi` 与 `amagi`；凭据库未就绪时拒绝启动评测；按预设协议选择 Anthropic Messages、OpenAI Responses 或 Chat Completions 格式。

### Removed

- 移动端移除终端仿真面的按键托盘与特殊按键表，由会话网页取代。

## [1.3.156] - 2026-12-05

### Added

- 桌面和移动端新增 Antigravity CLI（`agy`）会话入口，桌面环境检测识别已安装的 CLI。远程 API 通过 `/api/sessions/launch-agy` 启动会话。
- Terminal-Bench 支持选择 Claude Code、Codex、OpenCode 和 Antigravity CLI，并为所选评测工具配置模型预设。运行前检查 Docker 基础镜像，镜像拉取失败时显示排查信息。

### Removed

- 移除 Oh My Pi（`omp`）集成，包括会话启动、配置和插件管理、WSL 同步及会话日志用量导入。依赖 `/api/sessions/launch-omp` 或 `omp` 会话类型的远程客户端需更新。

## [1.3.155] - 2026-12-05

### Changed

- Terminal-Bench 运行 amagi-pi 或对照评测时，会自动识别已启用的 amagi-pi 安装，显示版本并锁定 Git 提交。支持通过目录选择器切换到其他仓库，历史复跑仍使用原运行快照。
- 侧栏将 Terminal-Bench 入口移至「环境检测」下方。

## [1.3.154] - 2026-12-05

### Added

- 桌面侧栏新增 Terminal-Bench。Windows 用户可通过 WSL2 运行评测，对照原生 Pi 与 Amagi Pi，并查看逐题结果和历史记录。

### Changed

- 更新内置模型价格表，并按新版价格重算受影响的估算费用和每日汇总。用户自定义价格保留优先级。
- Pi 启动时传递启动来源，以区分外部终端和内嵌的 PowerShell、WSL 等环境。

## [1.3.153] - 2026-11-25

### Added

- Pi 登录预设可勾选「识图」。同一登录来源和模型共享该设置；开启后 Pi 会按支持图片输入加载，关闭后恢复原有声明并保留手动修改。认证仍由 Pi 管理，登录预设不导出至委托识图模型清单。

## [1.3.152] - 2026-11-25

### Changed

- Pi 登录模型纳入 Provider Center「预设 → Pi 登录认证」，支持按登录来源筛选、新建、编辑和确认删除。退出登录后仍可维护已保存的预设；重新登录后才能用于会话。认证凭据继续由 Pi 管理。

### Fixed

- Windows 可从当前用户运行的便携版 v2rayN 自动找到数据库和自带的 sing-box，不再漏掉其他盘符上的安装。修复带盘符的 SQLite 路径无法只读打开的问题，手动指定路径仍优先。

## [1.3.151] - 2026-11-22

### Fixed

- 清理扩展批次遗留的 golangci 告警：移除未使用的 `PluginDetail.hasSubItem` 辅助方法，Pi 插件过滤器去掉重复的条目重赋值，nil-context 防御测试补 SA1012 nolint 注记说明保留意图。
- 插件更新处理器移除冗余的 as-any 断言：`InstalledPluginView` 已声明 `marketplace` 与 `pluginId` 字段，CI 的 `@typescript-eslint/no-explicit-any` 不再报错。

## [1.3.150] - 2026-11-22

### Changed

- 内嵌 Pi 会话在 Windows PowerShell 中改为 shell 初始化内联启动：实参以 `-NoProfile -NoExit -EncodedCommand`（UTF-16LE）随进程创建提交，去掉原先固定 1 秒的命令注入等待，不再被 profile 与 PSReadLine 提示符阻塞；Pi 退出后保留 shell。PowerShell 单引号转义补齐排版引号（‘ ’），中文、引号与元字符实参完整送达（本机 ConPTY 实测约 350 ms 收到完整实参）。
- WSL 共享技能根的路径翻译、链接检查与按需修复合并为单次 `wsl.exe` 调用（本机温启动实测约 150 ms，原为多次往返）；备份、原子发布与终验语义不变。
- Pi 启动时终端页与后端准备并行：先显示启动进度，仅在后端返回真实会话后才挂载对应终端；默认值落盘与 WebUI 探测不再阻塞页面。启动失败且用户仍停留在进度页时退回原页面，不虚构会话；等待期间切走会话不抢回页面。

### Added

- 系统日志新增「Pi 首次 PTY 输出（不代表 Pi 就绪）」里程碑，与「PTY 进程已启动」分开口径；WSL 共享技能根核验阶段发出 preflight 进度事件，Pi 启动进度页同步展示阶段文案。
- 新增 `docs/developer/pi-startup-performance.md`：区分「启动进度可见 / 真实终端挂载 / Pi 就绪」三条时间线，收录本机证据与 WSL 数十秒等待的归因（Pi 跨 DrvFS 加载扩展），并给出回归与采样方法。

## [1.3.149] - 2026-11-22

### Added

- OpenAI 官方端点接口协议自动适配：服务提供商指向 `api.openai.com` 且未显式设置接口协议时，Pi 会话自动走 Responses 协议——gpt-6.x 起 OpenAI 在 Chat Completions 上不允许函数工具与推理档位共存，coding agent 会话（必带工具调用）配推理预设会直接 400。显式选择 Chat Completions 仍受尊重，第三方中转站不受影响。
- Pi 启动防呆：检测「官方 OpenAI 端点 + 显式 Chat Completions + 预设开启推理档位」组合并记录告警日志，提示改为自动或 Responses。
- 提供商表单识别 OpenAI 官方端点：接口协议选 Chat Completions 时提示冲突风险，自动档说明实际走 Responses；详情页接口协议同步标注「自动（官方端点 → Responses）」。

### Fixed

- `codebox-agent provider save` 的 openai 子块兼容 `wire_api` 蛇形键名（与 models.json 存储键一致），自动化集成按存储键传参不再被静默忽略；`wireApi` 与 `wire_api` 同传时驼峰优先，非法值同样拒绝。

## [1.3.148] - 2026-11-18

### Added

- `codebox-agent` 新增 56 条命令，覆盖共用技能、共用 MCP、插件市场与插件子项、WSL 配置同步及 Pi 插件目标操作、会话目录与 Web 视图状态、Claude Code 建议配置和 AI 代理分流。内置 `amagi-codebox` skill 与命令参考同步更新。

### Changed

- 共用市场单独更新插件时，同时更新来源匹配的已部署技能，并保留启停状态。新版缺少的技能保留原版本并提示。
- Claude Code 配置检测改用可折叠列表，展开后可在未配置项和全部项目之间切换，每行显示当前值或建议值。

### Fixed

- 「关于」弹窗首次检查后重新打开会刷新版本结果，发现新版本时展示安装或下载入口。已是最新版本时可手动重新检查。

## [1.3.147] - 2026-11-18

### Added

- 共用市场支持单独更新插件。更新后的目录信息和待部署技能来自该插件的最新快照，其他插件与已部署的技能保留原版本。

### Changed

- 环境检测的 WSL 配置区改为可展开的同步概览。共享技能、Claude Code、Codex、OpenCode 和视觉同步各有入口，配置差异与资源操作按需展示。Pi 插件重放统一在扩展管理中查看和操作。

### Fixed

- WSL 配置预览中的已选条目可以取消勾选，取消全部已选项后可撤回托管导入。

## [1.3.146] - 2026-11-18

### Fixed

- 扩展管理只保留「共用技能」「共用 MCP」「共用市场」三个公共入口。共用技能只读取 `~/.agents/skills` 和 `~/.agents/skills-disabled`，同名只显示一次，不再合并各引擎的私有插件技能。
- 共用技能支持 ZIP 和文件夹导入，默认停用、不覆盖同名；共用 MCP 支持粘贴和文件导入，预览不回传文件原文，确认后登记，不自动分发。
- 共用市场不再凭技能名称认领目录。卸载先隔离再核验实际部署目录，无法确认时保留数据并提示恢复路径；旧版无凭据、自建或复制的技能不会被卸载。
- 修复 WSL 停止跟随与后台推送并发时，停跟随返回后配置仍被改写的问题。

### Notes

- `~/.amagi-codebox/shared` 旧仓库只显示路径和登记数量，不自动迁移或回收旧版已分发的文件。

## [1.3.145] - 2026-11-20

### Added

- **共用中心（公共 skill / 公共 MCP，扩展页「共用中心」子页）**：跨 CLI 共享资源的统一仓库与分发面。公共 skill 支持 zip 压缩包/文件夹导入（路径穿越、超大文件、符号链接拒绝）、启停、删除与按需分发——启用时复制分发到勾选目标 CLI（Claude/Codex/OpenCode/Pi）的 skills 目录，禁用/删除时按部署清单回收；公共 MCP 支持 JSON 粘贴/选文件导入（`{"mcpServers":{}}`/裸对象/单条三格式，导入前解析预览）、启停与目标勾选，启用时保真写入各 CLI 原生 MCP 配置（Claude `~/.claude.json`、Codex `config.toml` TOML 保真编辑、OpenCode `opencode.json`、Pi `<agentDir>/mcp.json`），写入前自动备份（保留 3 份）。域服务 `internal/sharedext`（App 门面 14 方法 + 服务绑定，与远端 1.3.144 的 sharedskills/sharedmcp/sharedmarket 三服务分层共存：前者为 CodeBox 仓库+复制分发模型，后者为 ~/.agents 目录即真相模型）。
- **聚合 skill 视图**：公共技能页同时聚合展示插件来源 skill（「插件·名」/「插件市场·名」徽章）——不可单独删除（卸载归插件/市场处），启停走插件子项开关；插件更新/卸载/启停后自动失效刷新（四引擎 OnChange 联动）。
- **插件生命周期补齐**：Codex 单插件更新（CLI 无原生 update，市场刷新+卸载重装+恢复启用状态的模拟实现，有实证探测）；Pi 包级启停（`!**` 四键全排除过滤标记，与 `pi config` TUI 语义互通可逆）与 skill 级原生启停（packages `skills[]` 过滤，算法与 TUI 对齐）；OpenCode 如实降级不造假开关。

### Fixed

- **合并修复批次（diting 审核 3 Critical/3 Major）**：TOML 写入读错误分流（不再静默清空 config.toml）；多行字符串状态机（`"""`/`'''` 内表头不再误判）；非 bare key 段名引号包裹+读回互通；分发部分失败先落盘 Deployed（禁用/删除可完整回收）；用户自建同名 skill 目录拒绝覆盖；skill 导入信封化部分成功透出。

### Notes

- **P6 融合**：本版本同时包含远端 1.3.144（共用插件市场 + 子项 stash 机制）与本线共用中心，冲突解决与语义整合见 `agent-outputs/workflow/shared-extensions-center/p6-merge-report.md`；远端子项启停重构（文件系统即真相）与共用中心聚合视图适配共存。版本统一 1.3.145。

## [1.3.144] - 2026-11-17

### Added

- **公共子页「共用插件市场」**（扩展中心第三个公共页签，与共用技能/共用 MCP 同构）：把 Claude Code 插件市场（或任意 git 市场源）以引擎中立形式纳入统一管理——浅 clone 到 `~/.agents/marketplaces/<name>`（登记状态 `~/.agents/marketplaces.json` 原子写）；支持「从 Claude Code 导入」（URL/github repo/本地 installLocation 三级源转换，保持同名）与直接添加；市场内插件 skills 可一键部署到 `~/.agents/skills` 成为共用技能（staging 原子发布、不覆盖已有目录、失败可重试），部署后联动刷新共用技能缓存。域服务 `internal/sharedmarket`（git 执行注入点），App 门面 9 个方法（`app_sharedmarket.go`，不进 Bind 列表），前端 `SharedMarketPanel` 两级分页 + api/store 全链。

### Fixed

- **插件子项（skill/command/agent/MCP）启停完全不生效，真实状态不体现**：开关原本只写 CodeBox 私有记录（~/.amagi-codebox/plugin-subitems.json），Claude Code 不读该文件——界面状态变化对 CLI 零效果，且与文件系统真相脱钩。重构为「文件系统即真相」：禁用 skill/command/agent = 把 installPath 下对应目录/文件移入 stash（~/.amagi-codebox/plugin-subitems-stash，Claude 扫描不到即真实不加载）；禁用 MCP server = 从插件 .mcp.json 移除条目存入 stash（读不到即不挂载）；启用 = 原样移回/写回。详情页子项状态以「installPath 在位 = 启用、stash 在位 = 禁用」实时合并（插件 update 重装恢复后新文件优先，孤儿 stash 下次启用时弃置，MCP 同策略不覆盖新版定义）；展示名（frontmatter name）与物理路径经 stash sidecar 元数据映射——按显示名操作始终定位真实物理文件；.mcp.json/stash 为合法 JSON null 时按空对象处理不 panic，stash 损坏时显式报错不覆盖；子项写操作与卸载/更新互斥（锁内重验安装身份，防向已卸载路径恢复孤立文件）；hooks.json 无稳定条目标识，hooks 子项如实标注不支持单独启停（行不可切、操作明确报错）。插件级启停链路实测有效（settings.json enabledPlugins 双向验证）；App 分派层在 Claude 注册表读取失败时改为显式报错（原先静默落到 Codex no-op，开关无声失效无从排查）。
- **插件全装完的市场显示「0 个可安装」、市场页「已安装」页签永远为空**：市场目录数据源原为 `claude plugin list --json --available`，该输出只含未安装插件（Claude Code 2.1.319 实测），vexel（2 插件全装）/godot（1 插件全装）必显 0；旧版 CLI bare-array 形状还混入 claude.ai 插件目录 3700+ 条虚标「全部市场」计数（截图 3956 实为 232 市场条目 + 3724 目录条目）。改为本地市场 clone 直读（`~/.claude/plugins/marketplaces/<name>/.claude-plugin/marketplace.json`，完整含已安装条目）为主，CLI 输出降级为 installCount 合并与本地不可读时的 fallback（过滤未注册市场条目；混合可用性时仅对失败市场合并）；官方市场 173/223 条 `source` 为对象导致整个 catalog 解析失败被跳过——`flexibleString` 宽容降级。连带修复：跨市场同名插件（writing-skills 同时在 amagi/vexel）isInstalled 仅按 name 互相误判 + 安装传参歧义（改按完整 `name@marketplace`）；添加市场后 5 分钟目录缓存不失效（改为全量三 load 失效重载）；市场徽章文案改「N 个插件」对齐含已安装条目的语义。

## [1.3.143] - 2026-11-17

### Added

- **WSL 目标的 Claude Code 会话 Web 平面**（claude-webui design §5.1 WSL 扩展）：此前 WSL 会话有意降级为无平面（转录写在 distro 内、宿主读不到）。现经发行版文件共享跨界读取：PTY 捕获的实际 distro（不可变）→ 身份探测（`WSLTargetIdentity`，一次 wsl.exe）取默认用户 home → `WSLToUNCPath` 翻译为 `\\wsl.localhost\<distro>\...` UNC 路径供进程内数据面 server 经 9P 读取；`CLAUDE_CONFIG_DIR` 存活值优先（Windows 盘符原样 / Linux 绝对路径 UNC 翻译 / 相对路径拒绝），tailer 的 Stat 轮询语义与 9P 天然兼容（inotify 不经 9P 传播）。桌面门控不再按目标形态分叉；remote v1 链 planner 无条件携带 sid+平面材料，executor Prepare 阶段裁决跨界根（失败仅 WARN 降级为无平面、会话照常）。设置页与设计文档口径同步更新。

### Fixed

- **WSL 启动的 pi 会话 Web 视图永不出现（探测窗口耗尽后停探，服务晚就绪无人再探）**：WSL+DrvFS 目标下 pi 扩展的 webui server 就绪耗时可达 3m42s+（2026-11-17 会话 b5415434 实测：11:35:03 启动、11:38:45 就绪，超出 3min WSL 探测窗口 42s），后端落 unavailable 后前端把该态当终态永久停探——服务真正就绪（端口仍在监听）后无人再探测，Web 视图入口永不出现。修复三面：桌面前端（`stores/session.ts`）unavailable 非终态，转 10s 低频复活探测（后端状态机本就允许 unavailable → available，一轮探测即恢复）；mobile `useSessionWebUI` 同口径（网络瞬断亦自愈）；remote v1 启动链（`launch_executor.go`）WSL 目标补齐桌面同款的 `DefaultWSLProbingWindow` 分窗口注册（原默认 45s，同族缺口）。连带根治 `internal/webui` 测试在 Windows 上因日志句柄未关导致的 TempDir 清理文件锁失败（`newTestService` 等两处轻 `t.Cleanup` 关闭日志句柄）。

### Notes

- 已验证（均本地 Windows 实跑）：`go vet ./...` 零告警、gofmt 干净；root/platform/appmeta·claude/claudewebui/webui 五包定向测试全绿（root 包全量中的失败项经 clean-HEAD worktree 基线比对确认均为跨盘路径/文件锁/WSL 环境预存族，与本版改动无关）；frontend vitest 693/693、vue-tsc 零错误；`\\\\wsl.localhost\\Ubuntu-24.04\\home\\<user>\\` 从 Windows 侧实际可列目录（9P 通路实存验证）。

## [1.3.142] - 2026-11-17

### Changed

- **WSL 启动预检融合——关键路径串行 wsl.exe 探测降为 1 次**：冷 distro 每次探测都要付一次 VM 唤醒 + 登录 shell 解析成本，启动 RPC 在 PTY 前的多次串行探测是 WSL 冷启动延迟的主因。融合后关键路径仅 1 次探测：claudecode/codex 由 5 次（两轮 RunUnits 的 ResolveTarget + Apply 复核共 4 次 + 目录定谳 1 次）、pi 由 3 次（首启另 +1 次 fd/rg）、opencode 由 3 次，降为全部 1 次（WSLLaunchPreflightProbe 单次融合身份 + 目录；fd/rg 移出关键路径异步）。
  - 新增 `platform.WSLLaunchPreflightProbe`（internal/platform/wsl_launch_probe.go，新文件）：一次 wsl.exe 调用同时取得身份三件套（uid/$HOME/machine-id，脚本逐字复用 wslIdentityScript）与工作目录定谳（buildWSLWorkDirCheck + 与 WSLResolveDirectoryContext 完全一致的 `__AMAGI_RESOLVED_DIRECTORY__` NUL 标记协议，返回 cd -P 后的绝对物理路径）；10s 预算、经 wslScriptRunnerContext 可取消执行；任一环节失败即整体失败（fail-closed 拒绝启动、不回退换目录），结果只在单次启动 RPC 作用域内显式传递、不做任何跨启动缓存。
  - 身份在单次启动 RPC 作用域内复用：`Coordinator.TargetFromIdentity`/`RunUnitsWithTarget`（internal/wslsupply/coordinator.go）与 RunUnits 同流程（Inspect → 健康门 → ReconcilePending → Plan → Apply），但入口跳过 ResolveTarget、Apply 跳过「重探身份复核」——预检身份在该次启动 RPC 作用域内视为当次真值，两轮供给闸门（shared 与 claude/codex cli-config）共享同一次身份；跨启动 generation 失效语义不变（下次启动重新预检，重装/换用户/换 Home 仍会被新预检看见），公开的 RunUnits/Apply 语义与既有测试不变（测试 stub 运行器不实现新接口即自动回退原路径）。
  - pty 预检定谳后跳过重复目录探测：`ResolvedLaunchSpec` 新增 `WSLWorkDirPreflightResolved`（internal/platform/resolver.go），prepareWSLStartupSpec（internal/pty/runtime_target_windows.go）据此直接采用预检返回的定谳路径；remote/restart 路径（launch_executor.go，preflight=nil）保持既有 RunUnits + 目录探测路径，行为完全不变。
  - fd/rg 搜索工具告警移出关键路径：pi 启动由「PTY 前串行探测 + WARN」改为会话成功启动后 `go warnWSLSearchToolsOnce` 异步执行（app_session_pty.go 两处对称；per-distro 缓存与 sync.Once 单飞语义不变，仅日志告警、不参与启动决策）。
  - 预检/供给闸门/PTY 各阶段毫秒计时日志（control_wiring.go），冷启动各段耗时可观测。

### Added

- **WSL 启动进度反馈（launch:progress 阶段事件）**：后端在预检/供给/PTY 阶段 best-effort 发射 `launch:progress`（负载 `{stage, message, appType}`，stage 为 preflight/supply/pty 稳定枚举，与前端映射键一一对应；非 Wails ctx/测试环境自动降级不发，发射路径任何失败不阻断启动主流程）。前端 `useSessionLaunch` 在 launching 期间订阅，启动按钮随阶段显示进度文案（正在唤醒 WSL 发行版…/正在准备共享配置…/正在启动终端…），启动结束（成功/失败/异常 finally）注销订阅不泄漏；非 WSL 或无事件的启动维持现状文案。进度映射与订阅生命周期补 vitest（useSessionLaunch.progress.test.ts、control_wiring_progress_test.go）。

### Notes

- 已验证（均本地 Windows 实跑）：go vet、全量编译门、两套 WSL 定向回归、frontend vitest + vue-tsc/vite 构建；独立评审一次通过。
- 已知边界：真机冷启动端到端耗时未实测（探测次数削减与各阶段毫秒计时已落日志，量化收益待真机验证）；remote/restart 路径行为不变；版本号因 master 已独立发布 1.3.140/1.3.141 顺延至 1.3.142。

## [1.3.141] - 2026-11-17

### Removed

- **后端与测试代码深扫（code-sweep 第二轮：deadcode 可达性 × unused(tests:false) 交叉，净删约 1590 行）**：
  - **测试替身移出产品编译**：`control_h123_test_helpers.go` 整文件（fakeCausalPort/recordingLifecycleHook 等 19 符号）改名 `_test.go`；resetWSL*CacheForTest 系列钩子、waitForWSLSupplyPushIdleForTest、recordCount、newServiceWithRunner、readIntent、tryAcquire、writeServerEventSync、noopSessionRawPort/noopFencer/serverMsg、sharedServiceFingerprint、boolPtr、commitFaults.add、submitFileCtx、VolatileSecurityEventSink 簇、newSecurityOptions、noopSessionOperationJournal 簇、SessionStateAdapter 整文件——凡「仅测试消费的观察口/构造口/替身」一律归位 `_test.go`（Go 同包加方法合法，调用点零改动），产品二进制不再携带测试基建。
  - **退役特性孤儿及其守护测试删除**（deadcode 判 main 不可达 + unused 判仅测试引用双确认，全平台词界复核剔除 darwin/Linux/e2e 在用 17 项）：App 补偿债查询/重试、getProviderAPIKeyForFormat、stopAllSessionsForShutdown、syncCodexConfig* 子系统 ×4、envcheck codex stale-NPM 清理子系统 ×13、claude 二进制健康自愈 ×2、NPM 候选枚举 ×3、RunEventSinkFunc、ShutdownCleanupPermit 死字段等；连带删除 28 个「博物馆测试」（测的是已从产品摘除的子系统）与 10 项孤儿测试基建。
  - **有意保留豁免（设计锚）**：productionRemoteLaunchResolver 簇（app.go fail-closed 注释明示五 planners 实现前不注入）、resolvePiLoginPreset（毗邻活的统一登录分类器）、realRunnerOnInit（init 接线快照）、procFSProcessIdentity/encodePoolEnvelope/verifySavedPool/syncFeedAndAttachCausal（Linux/darwin keychain/e2e harness 平台在用——Windows 侧扫描的平台盲区）。
  - 工具沉淀：新增 `go run` 形式的 deadcode/unused(tests:false) 交叉流程与 AST 声明级删除脚本经验，纳入 code-sweep skill 后续演进素材。

### Notes

- 已验证：go build/vet/golangci-lint（0 issues，含 --tests=false 复扫仅剩 8 项已豁免平台盲区）/gofmt 全空；受影响包与全量 Windows 测试失败集与清扫前基线逐族一致（Pairing/MigrationGate 翻转项经基线代码单跑复验为 Windows 预存文件锁/时序 flake 族）；macOS CI 全量为权威门；setTestUserHome 因唯一消费者为 windows-only 测试文件在 darwin 编译集成 lint 孤儿，已随消费者归位（GOOS=darwin lint 预扫复核干净）。

## [1.3.140] - 2026-11-17

### Fixed

- **Go 侧安全漏洞清偿（govulncheck 33 项归零）**：工具链 go1.26.0 → go1.26.11 一次清偿 31 项调用路径可达的标准库漏洞（net/http×13、crypto/tls×3、crypto/x509×3、net/url、encoding/asn1、net/textproto、os 等，修复分布在 go1.26.1~1.26.11）；`golang.org/x/net` v0.60.0 → v0.62.0 清偿 GO-2026-6866/GO-2026-6860（导入未达调用路径，预防性升级），连带 x/crypto v0.58.0、x/sys v0.49.0、x/text v0.43.0 一致性升级并同步 vendor；CI 与 release workflow 的 go-version pin 同步升至 1.26.11。npm 侧 frontend/mobile/webui-claude `npm audit` 复核均 0 漏洞。
- **pluginIcon 契约公式测试跨平台必挂**：测试用 Number 直接求幂 `31 ** i` 独立复算哈希，i≥11 时超出 `Number.MAX_SAFE_INTEGER`，浮点舍入随 V8 版本/平台漂移（CI 必挂而 Windows 本地全绿）；实现本身用逐步取模的精确写法无此问题。测试改用 BigInt 直接求幂——保留独立复算意图且全平台精确（extensions 重构合入后 CI 一直未手动跑过，故未被发现）。
- **mobile lockfile 跨平台损坏**：在 Windows 上重写 mobile 依赖使 lock 剪掉了 macOS `npm ci` 所需的 wasm32 可选绑定解析项（`npm error Missing: @emnapi/core@2.0.0-beta.2`）。`@emnapi/core`、`@emnapi/runtime` 实为跨平台 lock 解析垫片而非死依赖，frontend/mobile 均恢复为 devDeps（精确 pin 2.0.0-beta.2）并登记 knip 豁免；两子项目 `npm ci` 从零复装验证通过。

### Removed

- **全仓死代码清扫（code-sweep skill 首跑）**：
  - Go：golangci-lint 11 项清零——删除 9 个无引用死函数（`App` 门面层 4 个方法、Round8 测试缝 `stopExternalProcessesForShutdown`、`sharedAdmissionFromBinding`、测试辅助 3 个），S1021 两处变量声明与赋值合并；gofmt 全量规范化 55 个文件（中文注释全角括号前空格等纯格式微调）。复扫 `golangci-lint run ./...` 0 issues。
  - frontend：净删约 730 行——knip 摘除 142 个无引用导出；`vue-tsc --noUnusedLocals` 裁决级联删除约 117 段死声明与 73 个死 import specifier（迭代至 TS6133/6192/6196 清零）；修复 2 处 Vue 模板未用 v-for 项变量；移除无引用 devDeps（`@babel/types`、`@types/js-yaml`；`@emnapi/*` 经 CI 验证为平台解析垫片，保留见 Fixed）。
  - mobile：删除 11 段死声明 + 4 个 .vue 类型导出去 export；显式声明 audit 脚本实际依赖的 `@vue/compiler-sfc`、`@vue/compiler-dom`（修复依赖漂移）；`@emnapi/*` 垫片保留（见 Fixed）。
  - webui-claude：5 个导出 + 4 个类型导出清偿（均有文件内使用，仅去 export）。
  - 新增 knip 项目配置：`wailsjs/`（Wails 生成代码）、e2e/harness 测试基建计入口或排除，`@capacitor/android`（平台工作流依赖）忽略——后续 knip 复扫可判定干净。
  - 新增 `.agents/skills/code-sweep` 项目清扫 skill，固化「golangci-lint / govulncheck / knip 三线扫描 → P0-P3 分级 → 修复 → 回归」流程。

### Notes

- 已验证：`go build` / `go vet` / `golangci-lint`（0 issues）/ `govulncheck`（No vulnerabilities found）/ `gofmt -l` 全空，`go mod tidy` 无漂移；frontend 683 + mobile 423 + webui-claude 69 例 vitest 全过，三子项目 vue-tsc 构建绿，eslint 0 错误，knip 复扫 0 命中；Windows 全量 `go test` 失败集与清扫前基线一致（均为 TempDir 文件锁等平台性预存失败，与 1.3.138 Notes 记录的既有环境问题同类，CI 在 macOS 跑全量兜底）。

## [1.3.139] - 2026-11-17

### Added

- **会话感知的 WSL 目录选择器**：目录选择器按会话实际文件系统浏览——WSL 会话列出 distro 内目录（新增 `App.SessionListDirectories` 与 `PathsService.ListWSLDirectories` 绑定），Windows 收藏根在会话捕获的 distro 内换算（含 UNC）；换算不到的收藏显式标不可用、会话目标失效时以「会话目录不可用」失败收敛，绝不静默替换成其他家目录。pty 在进程启动瞬间捕获实际 wslDistro（不可变），校验/建进程/目录浏览全程使用同一 distro，不受并发环境刷新影响；新增 `SessionWSLTarget` 只读查询。
- **WSL Pi 任务数据本地化**：任务状态与归档默认写 WSL 本地文件系统（`${XDG_STATE_HOME:-~/.local/state}/amagi-codebox/pi` 下 `data`/`artifacts`，可经 `AMAGI_DATA_DIR`/`AMAGI_ARTIFACT_ROOT` 覆盖），减少跨盘高频读写；`auth.json`/`models.json` 等仍读 Windows agent 根，不复制凭据；目录不可建或仍在跨系统文件系统时告警并沿用原位置。
- **会话权威启动上下文只读投影**：`LaunchContextByID` 暴露会话定谳的 mode/workdir 与权威记录的 ShellRef，供只读消费方校验会话归属与模式（实际文件系统目标仍须读 PTY 捕获值，不重放请求偏好）。

### Fixed

- **WSL 启动不再静默落到错误目录**：启动前在实际发行版内校验工作目录，不存在或不可访问时直接提示并拒绝启动（覆盖 wsl.exe relay chdir 失败但 exit=0 的场景，不再悄悄换到主目录）；wsl.exe 命令行改用 `--exec` 精确传参。

## [1.3.138] - 2026-11-16

### Fixed

- **WSL 内 pi 会话 Web 视图加载不出**：WSL+DrvFS 工作区下 pi 扩展的 webui server 就绪实测 30-75s+（登录 shell + jiti 加载 200 模块落在 /mnt 慢路径），默认 45s 探测窗口在服务就绪前耗尽误判 unavailable，前端随即隐藏 Web 视图入口。embedded pi 会话在 WSL 目标（BootstrapWSL）改用 3 分钟探测窗口注册（`RegisterSessionWithWindow`），冷启动/高负载不再误判。同修两个连带误判：携正确 capability token 收到的 503（amagi 扩展先验 bearer 再回 503 infoBody，错 token 得 403）不再因 WSL pid 命名空间失配（tracker 记录的是 wsl.exe 的 Windows pid，与 WSL 内 pi 的 Linux pid 必然不等）被当不可达转注册表回退；注册表候选探测得 503（未就绪）不再 best-effort 删除注册文件——服务存活稍后即绪，删除反而丢失发现加速器。

### Notes

- 已验证：`go vet ./internal/webui/ ./` 通过；webui 包全量测试断言通过（新增 3 例：503 token 豁免 pid 失配、注册表候选 notReady 保留条目、WSL 放宽窗口差异化；本地 Windows 跑 go test 的 TempDir 清理失败为 logging 句柄锁的既有环境问题，原代码同样复现，CI 在 macOS 不受影响）；`wails build -trimpath` 通过。排查链：WSL pi 会话 webui 74s 就绪 vs 45s 窗口（当日三次会话 30s/41s/74s），env 注入/端口监听/Windows→WSL localhost 转发均实测正常。

## [1.3.137] - 2026-11-16

### Changed

- 子页切换语义、状态持久化与引擎切换重置行为不变。
- **一级列表页不显示详情、点击行进二级详情页（ZCode 式两级分页）**：各面板一级页去掉详情侧栏，改为全宽行式列表——每行完整多行展示 skill/MCP/插件描述（不截断、2px 紧凑堆叠）；点击行进入二级详情页：「← 返回列表」+ 面包屑 + 居中窄单列（max-width 720px）DetailHeader（大图标/名称/主操作）+ 描述全文 + MetaGrid。共用技能、共用 MCP、五引擎插件面板全部同构。
- **插件市场两级子页**：市场视图由「左市场源栏 + 右插件流」重构为两级——一级为市场源列表（PluginRow 行：市场名 + 来源类型徽章 内置/本地/远程 Git +「N 个可安装」计数 + 净化路径/Description；首行「全部市场」聚合入口；Codex 行尾红色删除），二级为市场内插件列表（面包屑「插件市场 › 市场名」+ 全部/未安装/已安装 状态页签（计数真实）+ 行尾搜索 + 安装量/名称排序 + 行尾安装按钮）；Codex `\\?\` 扩展长度前缀剥离、绝不裸露，重复市场源名/警告收敛不变。
- **PluginRow 新增 `trailing` 插槽**：行尾区域支持自定义尾区（`switchVisible` 开关优先、插槽兜底），市场安装按钮与启停开关行同构接入；共享组件对既有消费方完全向后兼容。

### Fixed

- **CountTabs 焦点环**：页签点击选中后不再残留 WebView 默认深色焦点描边（`:focus` 重置，键盘 `:focus-visible` 保留软强调环）。

### Notes

- 已验证：前端 lint 0 告警、全量 675 用例通过、vue-tsc + vite build 通过；`go vet ./...`、`go test ./... -run '^$'` 编译检查、`wails build -trimpath` 整链通过。extensions 套件（21 文件 / 191 用例）随两级导航语义重写。

## [1.3.136] - 2026-11-15

### Added

- **扩展中心 ZCode 式子页重构**：扩展管理页重构为左侧子页导航（分组「公共 / Agent」）+ 右侧内容区两栏布局——「公共」组含共用技能、共用 MCP 两个子页，「Agent」组含 Claude Code / OpenCode / Codex / Pi 五个子页（复用 1.3.135 的四段式面板，面板行为不变）；子页状态持久化，引擎切换重置列表态的语义保留。
- **公共·共用技能管理**：新 `internal/sharedskills` 服务 + App 门面。枚举 `~/.agents/skills` 与 `~/.agents/skills-disabled`（SKILL.md frontmatter：名称/描述/版本/作者），启停 = 两目录间移动（对所有读 `~/.agents` 的 CLI 真实生效，操作带确认、失败回滚），删除带确认；amagi-codebox 自带技能标记托管状态并与既有安装五态联动。
- **公共·共用 MCP 管理**：新 `internal/sharedmcp` 服务 + App 门面。以 `~/.agents/.mcp.json` 为登记源（stdio 与远程两形态：type/command/args/env/url/headers/description；CRUD 保真合并、原子写、0600，未知键与手写条目一律不动）；按引擎分发真实写入四处配置——Claude `~/.claude.json` 顶层 `mcpServers`（字段级 patch + 顶层键集写后校验）、Codex `config.toml` 的 `[mcp_servers.<名>]` 段（段级 Upsert/Remove）、OpenCode `opencode.json` 顶层 `mcp` 键（命名空间合并）、Pi `~/.pi/agent/mcp.json`（合并写，文件不存在则创建）；只动应用托管条目、禁用即还原，外部改动冲突提供 danger+force 接管路径；前端子页四段式：类型筛选、条目×引擎分发矩阵、敏感值脱敏展示（env/headers 值不回显明文）、新增/编辑双形态表单。
- **设置页新增「环境变量」子页**（自扩展中心迁入，功能不变）。

### Removed

- **Headroom 功能彻底移除**：`internal/headroom` 包、App 门面与全部接线、`LaunchSession` 的 useHeadroom 参数（App/remote/agentcli 全链）、remote v1 契约 useHeadroom 字段（**破坏性变更：旧版移动端 App 需同步升级到本版**）、agentcli `--headroom` 旗标（命令参考 golden 已再生成）、envcheck 第 6 工具位、CI Windows 回归过滤串、前端「其他工具」页与全部 UI 引用、mobile「使用 Headroom」开关、17 个文档中的全部提及。已启用用户的 `~/.codex/config.toml` 遗留标记块在启动时幂等清除（不再残留指向已退役代理的地址）；settings.json 遗留字段随宽容反序列化自然清除。shared-service 协调机制保留并缩编为仅 Claude 凭据共用，外部恢复路径准入改走凭据指纹绑定（指纹失败降级 fail-closed）。

### Notes

- 已验证：八步门禁全绿（frontend lint / test / build、mobile test / build、`go vet ./...`、`go test ./... -run '^$'` 编译检查、`wails build` 整链）；sharedskills 19 用例、sharedmcp 全套 fixture 单测（保真/还原/顶层键集不变/原子性/脱敏）通过；Headroom 清除后定向测试与 HEAD 基线逐名 diff 一致（无新增失败）。设计契约与交付报告归档于 `agent-outputs/{extension-center-restructure,shared-mcp}/`。
- 登记文件 `~/.agents/.mcp.json` 为跨工具共享约定，应用写入保持其余内容不动。

## [1.3.135] - 2026-11-15

### Added

- **扩展中心五引擎插件面板 ZCode 式重绘（浅色 Apple 风格）**：Claude Code / OpenCode / Codex / Pi 五引擎插件管理页统一为「诊断横幅 → 资源计数标签（计数徽章 + 搜索）→ 分组工具栏（已安装 N + 刷新 / 浏览插件市场 / 添加）→ 行式列表」四段式布局。列表行 = 图标（名称确定性生成字母+色相）+ 名称/徽章 + 单行截断描述 + iOS 风格开关；详情视图含面包屑返回、子项列表（技能/Agent/命令/Hook/MCP 逐项开关）与元信息网格（市场/版本/作用域/安装时间/提交 SHA）；MCP 资源页按所属插件分组并如实映射启用状态（不虚构连接态）；市场视图为左市场源栏 + 右插件流（安装量/作者徽章），经「浏览插件市场」进入。Codex 重复项/警告与各引擎加载失败统一收敛为可折叠诊断横幅；空态卡片提供安装/添加入口。
- **插件面板共享组件层**：新增 `frontend/src/components/extensions/ui/` 11 个纯展示组件（CountTabs / PluginIcon / PluginRow / GroupHeader / ListToolbar / EmptyStateCard / DiagnosticBanner / DetailHeader / MetaGrid / SubItemRow / ActionMenu），全部复用既有 ui/* 基础件与 tokens.css 变量；`ui/AppButton` 新增 `outline` variant（透明底 + separator 描边 + hover 浮 control 底），收敛面板内两处 scoped 描边实现。

### Fixed

- **Claude/Codex 引擎直切不载数据（沿袭缺陷）**：ExtensionsView 两分支渲染同一 PluginInstalledPanel 且无 :key，Vue 原地复用实例导致 onMounted 不再执行、直切后显示假空态须手动刷新；引擎切换改统一走 store 的 setPluginEngine（清空 activePluginId 并重置列表态）。
- **市场安装失败静默**：PluginMarketPanel 安装失败 catch 仅 console.error 无 UI 反馈，补 showError 提示，与其余引擎写操作对齐。
- **tag 徽章白字不可见**：Badge `type:'tag'` 为白字无底色，浅色背景上「N 个可安装」计数、OpenCode 资源汇总、Pi「pinned」徽章不可见；三处消费点改用 `type:'scope' + variant:'muted'`（control 底 + secondary 字）。
- **硬编码颜色与示例清理**：诊断/重复卡 `#a02620/#9a6200` 改用 `--danger-strong`/`--warning-strong`，市场卡 hover 边框改 `--controlHover`；Pi 本地路径示例去除含个人用户名的 macOS 路径；删除 pluginTypeLabel 不可达 codex 分支。

### Notes

- 已验证：`npm run lint`（master 已升 `no-explicit-any` 为 error 的严格门禁下零告警）、`npm run test` 全绿（622 用例，含本版本新增 22 个插件面板/共享组件/集成接线测试文件）、`npm run build`（vue-tsc --noEmit && vite build）通过；合并 master 后复跑全绿。
- 设计契约与交付报告归档于 `agent-outputs/plugin-ui-redesign/`；后端（Go / wails 绑定）零改动，移动端界面不在本次范围；浏览器端视觉 E2E 未执行（需 wails 运行时与真实插件数据）。

## [1.3.134] - 2026-11-14

### Fixed

- **WebUI「发送失败，请重试」（1.3.133 真机事故根因）**：`webui-claude` Composer 在组件 setup 期一次性值捕获 `props.token`，而宿主 `App.vue` 在 `onMounted`（`startSource`）才解析 `location.hash` 里的 capability token——Vue 子组件 setup 先于父组件 mounted 执行，捕获值永久定格为初始空串，`/api/input`、`/api/draft` 全部携带空 `Bearer` 被 401/403 拒绝（与 CORS/服务端/控制门无关，curl 直打均 200）。修复：`ComposerDeps.token` 与 `DraftSyncOptions.token` 改为 getter（与既有 `busy()/ended()` 取值器惯例对齐），请求时取值；草稿恢复改由 token 就绪 watch 触发（子组件 mounted 早于父赋值时不再静默丢恢复）。新增回归测试锚定「token 后就绪 → 请求带就绪后 token」。真机浏览器端到端验证通过（发送、清空、GLM 回复渲染、回复完成播报）。
- **中文/特殊字符工作目录的转录空白（消息流/标题/用量同源缺失）**：Claude Code 转录目录编码实为「仅保留 ASCII 字母数字、其余每个 rune 折叠为单个 `-`」，原实现只替换 `:\/` 三类分隔符，中文用户名路径（如 `C:\Users\毛润` → 实际 `C--Users---`）推不出目录，Web 平面消息流空白、会话标题空、用量统计缺失。修复：`internal/appmeta/claude` 统一走 `claudeDirName`（四处调用点），以本机实测样本锚定单测（`C:\Users\毛润`、`a_b.c d(e)` 等真实目录名）。

### Notes

- 真机诊断附带处理：本机 `~/.claude.json` 曾把 glm key 加入 `customApiKeyResponses.rejected`，导致 claude 本地合成「Not logged in · Please run /login」错误（`model:"<synthetic>"`、零网络请求）——该状态已清除（备份 `.bak-20261114`）。新目录首次进入 claude 的信任确认对话框仍会消费 WebUI 首条输入（与共用键盘同构，1.3.133 已记录该边界）。
- 已验证：`gofmt`、`go vet ./...`、`golangci-lint`（改动包 0 issues）、`go test ./internal/appmeta/claude/... ./internal/claudewebui/...`、CI 口径定向测试（root 双车道/平面接线 + remote 设备平面车道）、`go test -run '^$'` 全仓编译、webui-claude vitest 69/69（含新回归锚）与构建；真机浏览器复现事故 → 验证修复全链路（含转录尾随渲染历史消息）。

## [1.3.133] - 2026-11-14

### Added

- **Claude Code WebUI 视图模式**：内嵌 Claude Code 会话在 `/terminal` 获得「终端 ⇄ 网页」双平面切换（与 pi 会话同构；claude 不自动偏好，仅显式切换）。数据面 server 移入 CodeBox 进程内（`internal/claudewebui`，每会话独立回环端口 + 128bit token），结构化流来自 Claude Code 落盘的会话转录 jsonl 增量尾随——消息流/思考折叠/工具卡配对（running/failed/success）/用量四分项，输入与中断（Esc）经控制门写回 PTY、与 TUI 平面同步，草稿服务端内存暂存（sandbox iframe 无 localStorage）。
- **输入双车道**：本地 WebUI 输入走桌面车道（take-first，与 xterm 打字同语义）；远程设备经反代的输入走新增的设备平面车道（无夺权、写时校验该设备持控——否则首条输入即夺走设备自身控制权），中断同规则；远程连发不再第 2 条起 403。反代写面透传已鉴权设备身份头（`X-Amagi-Plane-Actor-Device`，覆盖式注入、剥离客户端自带值），`POST /api/interrupt` 纳入写面控制门集合。
- **远程反代与移动端入口**：remote v1 创建/重启的 claude 会话经 `--session-id` 注入锁定转录文件（消除同目录多会话串扰）后同样获得平面；移动端会话页出现「切换至 Web 平面视图」入口（claude 缺省视图仍为时间线，pi 行为不变）。
- **双 base SPA**：独立 `webui-claude` 工程（Vue3 + TS，`go:embed` 进二进制），同一份产物同时运行于桌面回环根路径与远程 `/webui/{sid}/` 子路径（vite `base:'./'` 资源相对化 + 运行时 `resolvePlaneBase` 推导 API/WS 地址 + 首屏页内错误态——三重白屏防线；构建产物含根绝对引用即测试失败）。构建链接入 wails 聚合钩子（`build:embedded-web` = mobile + claude 两产物）与 CI/release workflow（artifact 含真实 dist，防发布产物退化为占位提示页）。
- 设置新增「Claude Code Web 视图」开关（`claudeWebUIEnabled`，默认开启；只在会话启动时读取）。WSL 目标与外部终端/VSCode/Zed 会话不适用（无切换控件）。转录 jsonl 依赖为非官方冻结契约：解析行级容错（坏行/未知行类型跳过）、以真实采集样本回放为单测依据（实测字段清单见 `docs/developer/claude-webui.md` §8），schema 升级最坏表现为对应字段留空，不影响 TUI 主平面。

### Notes

- 已验证：`go vet ./...`、定向 Go 包测试（转录解析/claudewebui 服务/设置/launchplan/root 接线与双车道/remote 设备平面车道与反代透传）、`go test ./... -run '^$'` 全仓编译检查、前端与 webui-claude 的构建（vue-tsc 门禁）及 vitest、移动端 vitest 均通过；wailsjs 再生成仅 settings 服务新增两方法（Bind 清单仍 21 项）。尚未执行：桌面/移动端真机冒烟（含远程形态非白屏、停止会话后端口无残留、连发输入不夺权自锁的实机确认）与发布产物二进制抽验。
- 已知边界：Web 平面消息粒度为「API message 完成」（转录落盘粒度），长生成期间有数秒静默（busy 态动效提示）；claude TUI 处于菜单/对话框态时 WebUI 输入会触达选项（与共用一个键盘同构）；转录根解析未覆盖的自定义重定向形态表现为空转录（非错误）。

## [1.3.132] - 2026-11-11

### Changed

- **AI 代理分流界面**：重新组织为「分流规则」「连接日志」「节点与设置」三个工作区，页头集中显示运行状态和保存、应用操作。规则列表直接显示服务、域名摘要和出口，详细配置按需展开，并保留拖动及键盘排序。
- **连接日志阅读与筛选**：提供域名汇总和逐条明细切换，常用搜索与出口判断快捷筛选；高级筛选按需展开，出口不符使用文字、图标和颜色共同突出。汇总优先显示可读的节点名称，完整标识可在连接明细或悬停提示中查看。
- **使用体验**：设置和导入入口按需展开，工作区切换保留草稿与筛选；优化窄窗口布局、键盘焦点、加载及空状态，并在隐藏日志页时暂停轮询。日志统计范围仍以代理内核观测到的连接为准。

### Fixed

- 修复配置字段顺序不同时页面误报未保存更改，以及旧日志查询返回晚于新筛选时可能覆盖当前结果的问题。

## [1.3.131] - 2026-11-11

### Added

- **分流连接日志**：持久记录 CodeBox 代理内核观测到的连接，按提供商、域名和出口汇总，突出显示指定出口与实际选择不一致的记录；支持关键词、状态、提供商、出口、时间筛选及分页。未知出口、重叠域名和无法解析的记录如实提示。

### Changed

- **会话出口保护**：启用 AI 代理分流后，配置变更尚未应用、内核停止或入口不可达时阻止新会话启动；拒绝域名重叠且指定不同出口的规则，避免提供商流量误走其他规则。此保护依赖会话网络客户端遵守代理设置，不构成对任意子进程的系统级隔离。

### Fixed

- **macOS 发布包完整性**：构建后对应用包执行临时自签名并验证，避免仅有链接器签名时完整性校验失败；仍未使用 Apple Developer ID 签名或公证。
- **远程控制可靠性**：隔离切换主机时的在途连接、会话列表、配置与终端事件，避免旧主机数据或终端输入落到新主机；修复重启后终端退出状态遗漏。
- **移动端会话与 WebUI**：修复切换会话时旧 WebUI 探测覆盖新状态、慢网络下轮询堆积、操作失败信息被刷新清除，以及后台更新失败时旧会话列表缺少提示。

### Notes

- 分流日志统计的是代理内核观察到的连接及其所选出口，并非逐字节计量；无法确认绕过代理的流量或上游代理之后的公网出口。历史运行日志不会回填。
- 已验证真实 sing-box 代理路由、远程服务与浏览器交互；尚未进行手机真机或真实 Windows/WSL 环境验证。

## [1.3.130] - 2026-11-09

### Added

- **Agent CLI（codebox-agent）**：面向 AI agent 的本机命令行。桌面应用内置回环随机端口 + 一次性令牌的命令服务（`internal/agentcli`），业务命令只走运行中的应用、无离线直写；应用二进制新增隐藏 `cli` 子命令作为客户端（`internal/agentcli/client`），由 `~/.amagi-codebox/bin/codebox-agent` shim 转发调用。覆盖提供商/预设/密钥状态、设置、环境变量、工作目录、会话生命周期、用量统计、插件、环境检测与 Git 查询共 45 条命令；exec/destructive 命令需 `--yes` 双重确认（客户端预检 + 服务端强制），密钥只能经 stdin 写入、输出全脱敏，非只读命令记审计日志（不含参数值）。应用启动默认安装 shim 与 `amagi-codebox` agent 技能（`~/.agents` 默认，`~/.claude`/`~/.codex` 可选；用户清理过不再自动装回），设置新增「命令行访问」开关（`agentCLIEnabled`，默认开启）。命令参考文档 `docs/user/agent-cli.md` 由命令表生成并有防漂移测试锚定。

### Fixed（审核 R1）

- **R1-F01 并发建链穿透**：发布改为「临时名建链 + `mv -T` 原子改名 + readlink 终验」——不再直达 `ln -s "$T" "$L"`（L 已是目录符号链接时会穿透把链接写进 Windows 技能根内）；同 distro 并发在 App 层单飞串行化，后到者复用结果（幂等收敛）。
- **R1-F02 备份静默覆盖**：前像迁移改用唯一备份槽（同秒碰撞追加序号）+ `mv -n` no-clobber + 落位校验——绝不覆盖既有 `skills.pre-shared.*` 备份，让位竞争如实 `FAIL-MOVE-LOST`。
- **R1-F03 退役 pending 复活**：退役单元（`pi/*`、`shared/skill/*`）的未决 intent 对账时收口为 `retired-closed`——终结 intent（墓碑留证）但不重建在役登记、不触碰 WSL 侧旧副本；`applyIntentBaseline` 加同口径防线，GetStatus 过滤补齐 `shared/skill/*`。
- **R1-F04/F07/F08 清理与诚实性**：删除不可达的内存前像快照恢复链（`snapshotSkillPreimage`/`restoreSkillPreimage`/`prevFiles` 兜底，持久 prev 树是唯一恢复材料）；路径翻译探测失败归为 failed（与「确认宿主根不存在」的 host-missing 区分）；host-missing 在状态卡显示独立徽标「宿主根不可达」，不再与「未检查」混同。
- **R1-F05/F06 面与夹具一致性**：技能 face 只读当前 distro 的核验缓存（不串用其它 distro 结果）；e2e 交互夹具绑定同步退役面并补 `EnsureWSLSharedSkillsRoot`。
- **R1 覆盖回补**：移植原树单元原语的四个独立回归（目录链接不递归×2、凭据名链接排除、候选读取身份重验）+ 退役 pending 对账回归（含在役单元不受误伤的负例）。

### Fixed（审核 R2）

- **R2-F02 备份迁移的成功证明**：`mv -n` 让位（槽位检查后被竞争者占用）不再被误认迁移成功——落位校验改为「L 已迁离 + B 存在 + B 为目录时不得再含 skills 条目」（目录 L 迁走后 B 即该目录本体；L 被挪进竞争者目录则 `B/skills` 存在），任何不可确认迁移一律 `FAIL-MOVE-LOST` 并停止发布，不拿竞争者内容冒充本轮备份。新增真实 sh 执行的竞争回归（文件占用/目录占用/正常迁移三场景，函数覆盖 `mv` 注入确定性时序）。
- **R2-F09 等待式单飞**：同 distro 的并发核验（第二个首次启动的会话漏斗/显式检查）改为等待在途轮次真正完成并返回真实结果——不再把「正在执行」当结果返回、不借旧缓存冒充本轮结果；完成信号在结果记录之后发出。新增双启动时序回归（在途未完成时后到者不得返回；完成后结果/缓存/face 三面一致）。
- **R2 边界**：`wslTranslatePathsCore` 错误面在非 Windows 平台按平台门契约校验（空映射 + nil error，不伪造错误分支）。

### Fixed（审核 R3）

- **R3-F02 备份迁移的目的边界**：槽位被竞争者以目录符号链接占用（如指向宿主技能根）时，旧实现 `mv -n` 会把前像穿透写入目的所指目录后才报错。备份迁移改为 `mv -nT`（字面目的地 + 不覆写）：目的已被任何形态占用（文件/目录/目录符号链接）即原语拒绝、绝不解释为目录内移动——不存在穿透窗口；迁移身份由原语结果自证（成功 ⇔ L 已消失且 B 存在），不再有任何子条目名启发式。
- **R3-F10 合法子技能误判**：名为 `skills` 的合法子技能（`skills/skills/SKILL.md`）不再被 `B/skills` 存在性启发式误判为「挪进竞争者目录」——该启发式已随上项整体移除；正常迁移 BACKED-UP 且嵌套内容逐字节保留。
- **备份槽位排他**：槽名含时间戳与 PID（同进程单飞串行化、跨进程 PID 互异，同秒不碰撞），替代同秒序号寻槽循环；拒绝/不可确认迁移一律 `FAIL-MOVE-LOST` 如实报错并停止发布。
- **测试**：BSD 宿主经 `mv` 适配接缝等价模拟 GNU `-nT` 语义（命名语义函数 + 竞争注入包装链）；新增真实 sh 行为测试——文件/目录/目录链接三占槽负例（含「宿主目标目录零写入」穿透断言）、正常迁移正例、合法 skills 子技能正例（R3-F10）。
- **R4-F11 测试保真**：mv 适配接缝的「目的已占用」判定补 `-L`（lstat）——悬挂符号链接占槽时与 GNU no-clobber 语义一致（拒绝而非替换），并新增对应行为测试（悬挂链接本体不被覆盖、L 原位保留）。

### Changed

- **WSL 内共享 Windows `~/.agents/skills`（受管符号链接）**：延续 1.3.126「WSL 只提供运行环境」裁定——pi 原生按 Agent Skills 规范扫描 `$HOME/.agents/skills`，新增会话启动漏斗（WSL pi 分支，每进程每 distro 首轮核验）与状态页「检查/修复」动作（`EnsureWSLSharedSkillsRoot`），把 distro 内 `~/.agents/skills` 钉成指向 Windows 技能根（wslpath 实测翻译）的符号链接：幂等、指向别处的旧链接自愈替换、既有真实目录先备份为 `skills.pre-shared.<时间戳>` 再建链、目标经 `WSLTranslatePaths` 存在性验证（不可达如实报 host-missing 不建链）。

### Removed

- **退役 P3-S3「共享技能」同意制投影（`shared/skill/<name>` 单元）**：同一棵树不允许两套写入通道——投影副本会遮挡/被符号链接遮挡。删除 `SkillsScope` 作用域、App 动作面（`Get/Check/Preview/Apply/Keep/TakeOver` 六个 wails 方法）、统一管理的技能扫描/重扫/对账分支与前端技能面板；树单元共享原语（`planTreeUnitCore` / `submitDirUnit` / 目标树探测 / 扫描器与兼容检查）保留，继续服务 Claude/Codex 用户资源单元。
- **旧状态清单读取时剔除退役登记**：`pi/*`（1.3.126 退役后仍残留的 awaiting-consent 死条目）与 `shared/skill/*` 登记在加载时统一剔除（`pruneRetiredUnits`），状态页不再展示永久的待同意/不兼容噪音；在役单元（视觉清单/学习层/Claude/Codex）不受影响。配置状态区「共享技能」卡片改为符号链接核验状态（已指向/已备份迁移/宿主根不可达/核验失败）。

## [1.3.129] - 2026-11-09

### Fixed

- **Claude 账号身份解析兼容真实嵌套响应**：`HTTPIdentityProvider.FetchProfile` 按真实端点返回的嵌套结构（`account.uuid` / `organization.uuid` / `organization_type` / `rate_limit_tier`，与 Claude Code 同源）解析账号/组织 UUID 与席位档位，同时保留早期扁平字段（`accountUuid`/`organizationUuid`/`seatTier`）兼容；席位档位依次回退 `seat_tier` → `organization_type` → `rate_limit_tier`，缺失账号 UUID 仍返回 `IDENTITY_UNVERIFIED`。
- **发布资产回填修改日志**：release workflow 改为从 CHANGELOG.md 提取对应版本章节作为 Release body（`generate_release_notes` 对单提交直推 tag 只产出 compare 链接，导致更新界面无修改日志）；v1.3.125–v1.3.128 的 Release body 已回填。

## [1.3.128] - 2026-11-08

### Added

- **WSL 会话供给 Windows 根目录事实**：Windows 上落在 WSL 的会话新增 `AMAGI_WIN_SYSTEMROOT` / `AMAGI_WIN_PROGRAMFILES` / `AMAGI_WIN_LOCALAPPDATA` / `AMAGI_WIN_USERPROFILE`（取宿主值、仅盘符绝对路径、经 WSLENV `/p` 翻译为 `/mnt/<盘符>/…`，已有同名键不覆盖），供 amagi-pi `win_exec` 受管调用 Windows 原生程序（cmake/git/UBT 等），无需依赖 WSL PATH 带 Windows 目录，也不放开全局 interop。

## [1.3.127] - 2026-11-08

### Removed

- **清理 Pi 的 WSL 供给遗留代码（1.3.126 共享 Windows agent 根的后续）**：删除「向 WSL distro 内独立 Pi 根供给/同步配置与登录凭据」整套已失效机制——登录凭据 A2 双向同步（`launcher.SyncWSLPiLoginAuth*`）、WSL 托管 `models.json` 分发（`WriteWSLPiAgentConfig` / `BuildWSLPiManagedModelsCandidate` / `pi/managed-models` 单元）、`pi/settings` / `pi/amagi` / `pi/mcp` 三个键级投影单元及其 App 动作面（`Check/Preview/Apply/Keep/TakeOver/EnableWSLPiConfigSupply`）、启动闸门与 remote effect 的 Pi 分支、统一管理固定单元集与状态页「托管 Provider (Pi)」卡中的 Pi 行。旧状态文件中的退役 Pi 单元登记与保存源读取时直接忽略，不报错；OpenCode 附加层（`EffectWSLConfigSupply`）、Claude/Codex 用户配置导入、共享视觉清单/学习层、技能与插件 WSL 重放行为不变。前端同步移除 Pi 配置投影区块与对应 API 封装（wailsjs 生成物待下次 `wails build` 重生）。

## [1.3.126] - 2026-11-08

### Changed

- **WSL 内 Pi 默认共享 Windows agent 根（WSL 只提供运行环境）**：落在 WSL 发行版内的 Pi 会话不再使用发行版自己的 `~/.pi/agent`，而是把 `PI_CODING_AGENT_DIR` 钉到 Windows `~/.pi/agent`（经 WSLENV `/p` 由 wsl.exe 翻译为 `/mnt/<盘符>/…`），`settings.json`、`models.json`、`auth.json`、已装插件（含 amagi-pi 及其 Web UI）、技能与注册表全部与 Windows 侧同一份。桌面启动与 remote 创建/重启同源：provider 配置直接写 Windows `models.json`，不再向发行版分发托管配置、不再做登录凭据副本同步，登录会话与受管 Claude 订阅账号不再因 WSL 被拒绝。新增 `launcher.ApplyWSLSharedPiAgentRoot`（钉定 + 路径放行键，躲过 1.3.59 的盘符路径剥离）及对应回归测试。注意：Windows 侧 npm/git 插件若含原生二进制依赖，在 WSL 内无法运行；`/mnt/c` 读取较慢会拉长冷启动。

## [1.3.125] - 2026-11-08

### Fixed

- **WSL 转发 pi Web UI 端口与令牌**：环境变量白名单精确放行 `AMAGI_WEBUI_PORT` 与 `AMAGI_WEBUI_TOKEN`，不开放 `AMAGI_` 前缀避免内部标记泄漏；补充 WSLENV 转发回归测试，验证 Web UI 变量传入 WSL 且内部变量被排除。
- **发布工作流锁定 Wails 版本**：Wails CLI 改用 go.mod 锁定版本安装，修复 latest CLI 已要求 Go 1.26 而构建基线为 Go 1.25 的漂移；手动 dispatch 明确 checkout 已有标签并发布到同一标签，支持原标签重建且不移动既有标签。

## [1.3.124] - 2026-11-01

### Added

- **Windows / WSL 统一配置管理**：环境检测新增一次授权入口，支持范围内以 Windows 为配置源，WSL 继续运行 Linux 原生 CLI；接通启动补漏、保存推送、启动对账与技能/资源每 5 分钟后台重扫。保留目标身份授权、手改冻结、同名非托管内容与「保留本地」保护；部分授权失败可自动续接，活动会话结束后自动补推，停机 WSL 不被唤醒。
- **五 CLI 安装升级联动**：Claude Code、OpenCode、Codex、Pi 在应用内安装或升级时，按 WSL 模式/已有原生安装条件联动默认有效发行版；

### Fixed

- 修复资源首次扫描后不再刷新、活动会话暂停后漏补推、部分初始化失败无法自愈以及安装联动后卡片状态陈旧；补充真实后台循环、换代隔离、并发与界面交互回归。
- 清理 GitHub 跨平台发布门禁暴露的未使用辅助代码、无效赋值与测试断言，明确 Windows 句柄清理语义；修正 Windows 回归夹具的盘符路径与目标 Linux 权限模拟，保留全量 lint 规则和安全断言。
- 验证：全量 Go 测试、相关 race、go vet、Windows 交叉构建、前端构建、413 项前端单测与 24 项隔离 Vue 交互通过；独立审核问题全部关闭，增量复审 PASS。真实 Windows/WSL 安装与 CLI 消费仍待实机验证。统一管理不包含所有引擎插件、Claude/Codex 订阅登录及所有平台专属配置，支持边界见用户安装文档。

## [1.3.123] - 2026-10-29

### Added

- **Pi 登录预设输出上限**：新增可选输出 token 上限与「填入模型最大值」按钮，读取所选模型目录的 `maxTokens`，未知额度时禁用按钮；留空或 0 恢复默认。保存、编辑回填、列表显示与本机 Pi `modelOverrides.maxTokens` 生效链路完整接通，同供应商/模型的预设共享额度，清零、删除最后一个预设和切换模型时清理旧覆写。保留兄弟模型、上下文窗口与其他自定义字段；本次不向 WSL 分发输出覆写。
- 补充输出额度校验、目录最大值、配置持久化及生产回调生命周期测试；全量 Go 回归、前端 404 项测试、前端构建与隔离浏览器验证通过，独立审核已收口。

## [1.3.122] - 2026-10-29

### Added

- **Pi Agent 配置「模型选择」合并内置模型目录**：`GetPiModelCatalog` 由仅读 `models.json` 改为「内置目录 + models.json 覆盖层」合并——自定义模型按模型 ID 覆盖内置同名项并支持思考档位补丁；`models.json` 缺失或损坏时仍展示内置目录，不从认证条目猜测模型 ID。前端 `ModelSpecSelector`：`provider/` 暂存为可恢复中间态（便于切换/恢复服务商）；空目录服务商提示「暂无模型目录」并禁用模型与思考档位下拉，保留手动输入；当前模型目录未收录时保留完整模型配置，避免目录缺项导致配置丢失。补充目录合并、选择器单测与端到端配置保存 e2e。

## [1.3.121] - 2026-10-28

### Fixed

- **Phase 1 审核修复批（diting 15 findings）**：①门禁交接（F01）：mutation gate 释放 admission 前直接从 PoolStore 发布权威 ready/blocked/generation，消除「释放→缓存刷新」交接窗口；launch claim 取得后重校权威状态（失败事务代际不变也能拦）；remote create/restart 对无凭据 admission 的受影响 CLI 计划在执行边界校验 absent 仍成立（absent 旧计划→首次 capture 后不再执行）。②静止检查（F02）：归因集合改为仅含持有 SharedServiceClaudeCredentials lease 的会话，absent 时启动的 CodeBox Claude/Pi 会话不再被豁免，首次启用前必须退出。③事务一致性（F03）：短提交锁内终复核整文件/受管 revision，漂移停止写入交由 reconcile 分类；二次 harvest 同步替换 journal before/expected 同源快照。④取消录入（F04）：走 mutation/静止门并分类当前投影，原生漂移时保留 enrollment 标记 drifted → needs-reconcile，不再无条件清 journal 重开启动入口。⑤目标验证（F05）：换入前用目标当前两份 grant 现场验证身份/组织/双端配对，刷新后不可验证或已撤销拒绝写入原生。⑥恢复动作（F06）：complete-target/restore-source 消费 outcome（roll-forward-pending/needs-reconcile → blocked 非 done）并校验 expectedRevision；同目标 no-op 前先处理未结 journal（全 before 先清再 no-op）。⑦身份环境边界（F07）：remote Claude 计划与 Pi 登录计划（env 构建 + 重锚）同步剥离 CLAUDE_CODE_*/CLAUDE_CONFIG_DIR，外部终端 LaunchGuarded 新增受管身份键剥离参数（非受管零变化）。⑧前端反馈（F08）：operation 进行/失败横幅提至各状态共用区域，absent/enrolling/needs-reconcile 分支可见（vitest 接入既有 @vitejs/plugin-vue，SSR 渲染真实组件验证，无新增依赖）。⑨录入续接（F09）：池 DTO 返回持久化 enrollmentId（不含秘密），前端刷新/重启后重建向导，保存仍校验 TxnID+revision。⑩池缺失（F10）：不含秘密的「曾初始化」标记（~/.amagi-codebox/claude-accounts.pool-initialized），已建池被外部删除 → POOL_MISSING fail closed，拒绝重建空池，与从未启用区分。⑪原生项缺项（F11）：Claude Code Keychain update 缺项只返回稳定错误，禁止 Add 重建（与池首建分离权限语义）。⑫进程观察器（F12）：补齐官方 RPC 入口进程标题 pi-rpc 与 pi-coding-agent 包路径片段匹配。⑬未知字段（F13）：standby Pi grant 刷新改为字段级合并保留扩展字段。⑭乐观锁（F14）：RemoveAccount 校验 expectedRevision。⑮operation 缓存（F15）：超限淘汰只删已完成 victim，运行中项保留（requestId 幂等/在途查询不悬空）。另修正四项测试有效性（F04 反向断言、F05 刷新后身份映射、跨进程锁真实互斥断言、目录拒绝用真实目录）。

### Added

- **Pi Agent「执行中咨询」新增 Codex Work 模型与思考档位**：`advisor.codex` 新增 `reasoningEffort` 字段（low/medium/high/xhigh/max，前后端同步校验）；managed 自有咨询会话默认 gpt-6-astra 模型与 high 思考档位，指定既有聊天时不再覆盖其模型与思考档位。另 build 脚本启用 `-trimpath` 归一化编译路径以共享构建缓存。
- **Provider center「Claude 订阅账号」区（Phase 1c）**：新增 `frontend/src/api/claudeAccounts.ts`（包装 1b facade 十个绑定，1b 错误码全集 → 中文文案映射与解析）、`frontend/src/stores/claudeAccounts.ts`（池状态机 loading/absent/managed/enrolling/needs-reconcile/blocked/error、`claude-accounts:operation|event` 事件订阅 + operation 轮询兑底、operation 进行中防重、switch 同目标在途复用同一 requestId 不重发、SESSIONS_ACTIVE/EXTERNAL_SESSION_UNCERTAIN 进入等待意图并可重试）、`claudeAccountsView.ts` 纯视图模型（三态判定、双端健康文案、遮罩邮箱显隐不变量、恢复三选一引导、录入向导四步）与 `ClaudeAccountsSection.vue`（首次保存双端登录、录入向导、账号卡〔别名/遮罩邮箱/套餐/双端健康/额度占位〕、切换/更新当前登录/重命名/移除、等待会话退出自动完成、needs-reconcile inspect+complete-target/adopt-current/restore-source、自动轮换 riskAck 确认弹层）；切换代际变化后自动 loadLoginProviders() 刷新发现；macOS 以外 capability=unsupported 时全区隐藏。额度数据绑定（Phase 2）、自动引擎（Phase 3）不在本阶段。附 Vitest 29 项（错误码全集、幂等、pending、防重、别名校验等）。
- **Claude 订阅账号轮换接线（Phase 1b）**：①共享凭据 lease kind：新增 `SharedServiceClaudeCredentials` / `launchplan.SharedClaudeCredentials`（旧枚举值不动），共享协调器 launch admission 白名单扩为凭据+Headroom（卸载 drain 仍限 Headroom），指纹 = canonical 路径 + activeGeneration（不含 token）。②启动入口接入：Claude/Pi 桌面启动在认证读取/配置写入/进程副作用前取凭据 admission，进程启动前复核代际（不一致返回重新规划）；embedded 提升、外部提升、remote create/restart 的 admission 传递与代际转移补齐；WSL 目标（distro 独立根）不持 lease，受管 WSL Pi 登录 v1 明确拒绝；受管 OAuth/登录启动在最终 shell 后边界清除 CLAUDE_CODE_DEVICE_ID/CLAUDE_CODE_ACCOUNT_UUID/CLAUDE_CODE_OAUTH_TOKEN/CLAUDE_CONFIG_DIR。③MutationGate/QuiescenceChecker 生产实现（进程观察器：不可分类/不可归因/存活后代/扫描失败 → EXTERNAL_SESSION_UNCERTAIN）与 NewService 装配，启动时序：池加载 → RecoverAtStartup → 才开放受影响启动入口（needs-reconcile/未结事务期间入口关闭）。④App facade（`claude_accounts_facade.go`，raw 服务不入 Bind）：GetClaudeAccounts/录入三件套/SwitchClaudeAccount（reason 固定 manual + requestId 幂等）/GetOperation/SetRotation（riskAck + 池 revision 校验）/Reconcile（inspect 零写 + complete-target/adopt-current/restore-source）/Remove/Rename，后台 operation 有界缓存，事件只发 operationId/stage/state/generation；wailsjs 绑定已同步（下次 wails dev/build 再生即收敛）。⑤配置持久化：`AppConfig.ClaudeAccountRotation`（JSON `claude_account_rotation`）参与加载/保存/深拷贝，未知 strategy 拒绝不默默回退，导入导出不携带。前端 UI（1c）、quota（Phase 2）、自动引擎（Phase 3）不在本阶段。
- **Claude 订阅账号轮换领域包（Phase 1a）**：新增 `internal/claudeaccounts`，实现双账号池 Keychain envelope 存储（专用 service `amagi-codebox.claude-accounts`，含 revision 回读验证与跨进程 flock）、Claude Code/Pi 三处原生凭据的字段级读写适配（ReadStable、原子写、locator 唯一匹配）、capture/enrollment/harvest/swap/reconcile 事务（journal 恢复决策表：before/after/混合 roll-forward/未知 needs-reconcile）、standby grant 受控 OAuth 刷新（Pi 协议常量已核实、Claude Code 协议留 adapterVersion 门待真机验证）、双 grant 身份配对校验与自动轮换配置值对象；含 62 项隔离测试（fake Keychain + tempdir 注入，不触真实凭据），接线（lease/facade/前端）待后续阶段。

## [1.3.120] - 2026-10-24

### Added
- Pi Agent 配置新增 CodeMode 卡片：模型自行选择或适用时优先考虑，以及脚本可覆盖的输出/时限默认值。无需角色、只读或 scope 授权开关；保存沿用原配置校验和原子落盘，保留其他字段与旧配置。

## [1.3.119] - 2026-10-24

### Added
- Pi Agent 配置新增「执行中咨询」：可选 pi 内模型或本机 Codex；默认新建并自动续接自有咨询会话，另可指定已有聊天及只读检测共享连接。接通角色、Leader 开关、预算、前后端校验及保存回读；保留其他配置字段。

## [1.3.118] - 2026-10-20

### Fixed

- **OpenCode 会话启动配置校验失败**：托管模型只配置上下文窗口或最大输出 token 时，不再生成缺少必填字段的 `limit` 对象；仅在两项均有效时输出完整限制，否则交由 OpenCode 使用模型默认值，显式 `maxTokens` 选项仍保留。新版启动时会重新同步托管提供商，修正历史版本生成的不完整配置。
- 新增回归测试，覆盖上下文单独设置、输出单独设置、完整设置、均未设置及非正值边界。

## [1.3.117] - 2026-10-20

### Fixed

- **环境检测 npm 通道前缀对齐（多 node 环境下 Pi 等工具“更新多次失败”修复）**：多 node 并存（fnm + ~/.local/node 平行副本）时，npm 全局安装/更新命令可能与检测到的工具分属不同前缀——resolver controlled candidates 把 ~/.local/bin 排首位解析到平行 node 的 npm，且 npm-cli.js 的 `#!/usr/bin/env node` shebang 在增强 PATH 上被平行 node 抢先，npm 按 process.execPath 推导全局前缀后 `install -g` 落入平行前缀，检测侧版本不变导致更新复检 "version unchanged" 恒失败（实测：Pi 1.1.0→1.3.0 更新每次都装进 ~/.local/node，fnm 侧永远 1.1.0）。修复三件套：①`npmPrefixFromInstalledPath` 从检测到的工具路径推导所属 npm 全局前缀（Unix `<prefix>/lib/node_modules`、Windows `<prefix>/node_modules`，取最外层，嵌套包内 node_modules 不干扰）；②`resolveCommandNPMPathForTool` 让 OpenCode/Codex/Pi/Claude 的 npm 安装/更新命令优先使用工具所在前缀自己的 npm（Homebrew/Native 安装不受影响，仍走自更新通道）；③`installCommand.pathPrefixDirs` + `prependPATHEntries` 在执行 npm 命令时把前缀 bin 目录前置子进程 PATH，保证 shebang node 与 npm 同前缀、`npm -g` 写回同一位置。

（验证记录：GUI 模拟 PATH 端到端复现 Pi 1.1.0→1.3.0 更新成功且入口路径不变（修复前同场景恒失败）；新增单测覆盖前缀推导/前缀对齐/Homebrew 守卫/PATH 注入；envcheck 包回归除 2 个预存环境穿透失败（干净 HEAD 基线同样失败，与本修复无关）外全过；app 层 envcheck 测试全过；清理误装平行副本）

## [1.3.116] - 2026-10-18

### Added

- **环境检测与五 Agent 管理链路修复（检测/安装/卸载/依赖/PATH 全闭环）**：①PATH 修复可验证且幂等——写入 shell 配置（Windows 为用户 PATH）排除 resolver 诊断标签、规范化目录去重，成功后同步 CodeBox 当前进程并自动复检，外部终端重启要求独立说明；②OpenCode/Codex/Pi 通用异步卸载——复用 `RunEnvFixAction` 新增 `uninstall_tool` 动作（无新增 Wails 绑定），npm 包/前缀归属（shim 只认普通小文件中的 npm 执行行+完整包路径边界、64KiB 读取上限）与 Homebrew formula 映射（以已验证 prefix 提取 Cellar/opt 相对段）核实后才执行，未知来源/另一 Node 前缀/自定义安装拒绝自动删除并说明；③检测语义修正——checker npm fallback 候选存在但版本探测失败时保留 Installed/路径/错误不再改判 missing（PATH 未命中≠未安装），检测失败与版本未知分开、安装健康与确知最新分开、查询失败不等于最新。

### Fixed

- **管理操作结果语义与 UI 状态**：依赖安装失败/未确认不再伪成功；安装/卸载以实际复检终态而非受理结果或 exit=0 定谳（卸载经 Lstat 确认原入口不存在，空路径/I/O 错误/残留入口不作成功证据）；UI 顶层与问题内修复入口、正确传 Claude method、尊重 canInstall、提示类动作本地处理不提交后台；全局写忙碌防重入、变更后确定性复检；异步受理状态独立于快照观察——无 ID 卸载受理按请求时间匹配并排除容错窗内旧槽、容错预算改为连续失配窗口（长安装不消耗）、过期快照不覆盖后到新状态、组件卸载后不再重建轮询、异步横幅仅由匹配 tracker 事件发布（旧成功槽不冒充他工具终态）、快照短时失败继续轮询持续无法确认显示「状态未知」。
- **前序改动并入本版**：通用设置五引擎默认设置重构为 `useDefaultEngineSettings` composable（引擎选项补齐 Pi）；usage 定价种子按 2026-10-17 官方页核对——新增 Claude 5.5/5.1 家族（Opus/Sonnet/Haiku/Fable/Mythos）、Sonnet 5 原定 9 月涨价已取消注记、全部条目带来源标注；用量统计图表默认视图改为「用量分布（按模型）」。

（验证记录：agent-outputs/workflow/20261017-envcheck-repair/；全仓 go test/vet、envcheck+platform -race、Windows 目标交叉编译、前端 34 文件 327 测试+构建、15 场景真实组件 smoke 全部通过；diting full 首审 2 Major 红绿关闭，增量复审 PASS）

## [1.3.115] - 2026-10-17

### Added

- **WSL 供给事务闭环与全链路安全收口（G0 平台原语 + G1 供给事务 + Windows 真机验证）**：①G0 平台私有化/原子原语——EnsurePrivateFile/EnsurePrivateDir（POSIX chmod 0600/0700；Windows owner-only DACL，真机 ACL round-trip/owner 规范化/收紧保字节验证）、MoveNoReplace 文件/目录 no-replace 原子发布（分 OS 原生实现；9P UNC 冲突归类保留原始错误，单环境结论不泛化）；②G1 供给事务核心——意图日志（intent）+ 目标内私有暂存 + no-replace 发布 + 前像 CAS + 备份/补偿 + 中断自愈 reconcile（目录单元四态收敛、A2 摘要 pending 持久化、TargetCLI 作用域键、submitDirUnit move 前复验）；③敏感凭据遗留评估与撤回确认（legacy assess + managed-copy 权限探测 fail-closed，状态未确认严格拦截共享视觉清单消费）；④launcher WSL 路径模型配置构建/写入失败硬阻断启动、会话工作目录按目标形态定谳；headroom NAT 网络模式启动闸门；piplugin 两侧操作重放宿主锚点校验门禁；opencode 附加层 MCP 覆盖许可与目标发行版代际强绑定（同名重装或代际未知拒绝生效）；⑤Windows 真机实证——platform 45 用例（symlink 特权真实创建非跳过、UNC 16 写者并发 10 轮仅 1 成功且源与字节保留）、wslsupply 230 用例、真实 WSL E2E 6/6（staging 隔离/models/skills/S4 导入/目标解析，distro 内 stat 验证 700/600，无 /tmp 残留）。

### Fixed

- intent 私有位校验在 Windows 宿主恒失败（Mode().Perm() 恒 0666）→ 改走平台原语；no-replace 冲突分类死分支（生产 os.ErrExist 从未命中 publish-conflict，commit/skills_submit/coordinator 4 处统一判定，真实并发用例暴露）；Windows 盘根相对链接目标（\abs 形态）误归 non-regular-entry → 按宿主原生分隔符判定归 absolute-link；4 处测试夹具 POSIX 权限假设改为探测权威面表达（断言强度不降，无 skip）。

（验证记录：agent-outputs/workflow/wsl-goal-closure/windows-*-real-*.log；一致性修正 12 项先红后绿；发布门禁全仓 vet/test + Windows 交叉编译 + 前端构建 exit 0）

## [1.3.114] - 2026-10-17

### Added

- **P4-A 主路径体验：「WSL 壳 × Windows 主场」定位落地（证据驱动三批，含 T11/C1-C3 落点）**：产品定位澄清——CodeBox 给模型提供非 PowerShell 环境在 Windows 中工作（UE5 开发等），工程/资产/工具链在 Windows 侧。定量证据（p4-evidence.md §8，同仓库两文件系统对照）：DrvFS 上 git status 冷 37.7s/热 3.7s vs ext4 0.19s（20~200 倍）、cp 5000 小文件 17.4s、DDC 跨界 du 42s；E9 证据盲区修正（claude/codex/pi 检测实为 wslsupply 超集，采集漏包）。①A1 形态感知族——PathPicker 五形态（/、~/、~、/mnt/*）显式声明不再静默降级错位目录树（含错误态「从主目录开始」切回入口）、GitAssist 7 公共方法+3 exec 点前置拦截（不再裸撞 fatal）且错误结构化透传前端、DrvFS advisory 从 pty 单点扩到三入口共享面（去重/环形 50 条/只读查询）、形态判定提升 platform 共享（pty 薄委托）；②A2 路径值 per-key 放行门（安全面）——envvars.json 键级 allowPathValue 标记（缺省 false=默认剥离基线不变），显式标记的键盘符路径值放行转发且 WSLENV 加 /p 翻译（C:\... → /mnt/c/...），保留键三重拒绝无绕过（含手改 envvars.json 旁路），UE5 预置模板（纯前端静态清单无夹带）+ 风险确认门 UI；③A3 opencode 启动层 env 盘符值检测对称补齐（其余 CLI 已由 wslsupply 超集覆盖）。

（diting 双审：A1+A3 quick PASS_WITH_MINOR 六关注点全过；A2 full PASS_WITH_MINOR 安全基线 4/4 成立。m-1 错误态导航入口与 F-1 自带 WSLENV 无 /p 交叉半开态均 Leader 直修+测试；F-2 wailsjs 再生并入待办）

（过程摩擦治理同步：p4-friction-log.md 活档建立，A1-A6/B1-B4/C1-C5 十六条三分去向；run_bg 宿主不一致/go fmt 误触两次/构造物清点门等运维结论已沉淀）

## [1.3.113] - 2026-10-16

### Added

- **WSL 配置供给体系 S5：插件面板目标化与原生重放（P3 终批）**：①目标化操作面——pi 插件 install/update/remove 显式目标（Windows/WSL/同时），每目标独立结果（单侧失败独立显示，Windows 失败无锚点时 WSL skipped 不盲装）；npm 源带锚定版本、git 源固定 commit 在 distro 内原生重放（不复制 Windows 实体）。②登记与实体双校验——失败绝不登记已安装、复检登记+实体双面一致、单向漂移显 mismatch；未登记项 install 失败零登记残留（无幽灵行）。③冻结保护——WSL git 仓库脏时 update/版本切换一律冻结绝不 reset/clean；来源不可解析/CLI 缺失逐项冻结诊断不影响他项。④生命周期健壮性——ctx 到期/取消终止 wsl.exe（超时单次尝试无重试风暴、辅助命令超时结构化归类不误导为离线）、distro settings 损坏阻断不冒充成功、启动仅提示缺失不自动安装。wailsjs 六方法手工补齐（变量传参，待 wails CLI 再生归一强类型）。真机链路冒烟：distro 内固定版本 npm 原生安装+消费验证 3s。

（diting quick 审 FIX→修复轮 7/7：R1 ctx 不终止 wsl.exe→CommandContext+3min deadline；R2 前端整层未接线→面板挂载+目标选择器；R3 未登记项失败幽灵登记行→跳过写入+零残留断言；R4 损坏 settings 冒充 already-ok→三态区分；R5 版本切换旁路脏冻结→前置同款 dirty 检查；R6 注释矛盾如实化；R7 校验双源→删死导出单源化。增量复审 PASS_WITH_MINOR，三 Minor（Probe 展示腿三态一致/辅助腿超时丢错误码/头注释陈旧）Leader 直修）

（实施过程四遇 GLM API 500 中断：原任务+两轮 resume 均 4 调用即断，修复轮改新会话全新上下文 47 调用零中断完成——判因不可定论，上下文超限假设已被主上证伪）

## [1.3.112] - 2026-10-16

### Added

- **WSL 配置供给体系 S4：Claude/Codex 用户配置导入 + OpenCode 附加层扩展（P3 第五批，设计 §四两表）**：①Claude 适配器——.claude.json 仅 mcpServers server 级导入（复用 S2 转换器/冲突框架）、settings.json 白名单字段级偏好、CLAUDE.md/commands/agents/skills 目录单元（复用 S3）；projects/trust/onboarding/账户状态/未知键永不跨界（负面断言字节级验证）。②Codex 适配器——config.toml TOML 保真节编辑（零编辑 round-trip 字节恒等、增删改后注释/非受管节/CRLF/多行数组/点键保留；根级点键内联表明确「不支持形态」拒绝）、可移植 profiles 白名单、AGENTS.md/skills；auth/sessions/history/cache 永不跨界。③OpenCode 附加层同名冲突显式覆盖选择（默认保留本地，勾选 overrideGlobal 才写入，写入点唯一无绕过）。④附带生产缺陷修复：wsl_home.go 探测 --exec 化（单点共享接缝，修复 S1 起真机 shim/路径探测恒空）。⑤前端两区块+wailsjs 再生+spy 实参透传测试层（补齐 vue-tsc/vitest 均不覆盖的生成层）。

（diting quick 审 FIX→修复轮 4/4：F1 wailsjs 九处字面量传参改变量透传+spy 杀伤力实证；F2 TOML 自校验收敛为本轮实际写入键（冻结/保留本地键不再否决健康更新与 adopt）；F3 点键形态明确拒绝；F4 断言升级整文相等）

## [1.3.111] - 2026-10-16

### Added

- **WSL 配置供给体系 S3：共享 skills 与用户资源同步（P3 第四批，设计 §四「共享 ~/.agents」）**：宿主侧有界扫描器（深度/数量/字节上限可配，超限如实「扫描未完成」）+ 静态兼容检查（越界/循环/绝对/目录链接逐项报因且整 skill 阻断；Windows junction 的 ModeDir|ModeSymlink 组合位先判链接绝不递归；.ps1/.cmd/.bat 明确「未支持」不原样复制；凭据排除名单链接同样套用）+ 技能单元 shared/skill/<name> 接入协调器（同意门复用跨代语义、TrackedProjection 六分支含手改/删除冻结与增量整目录重写）+ 目录级私有 staging 提交原语（唯一临时名→0644 写入→rename 交换→distro chmod 批量补偿→树 hash 读回校验；失败保留前像、候选总量 8MB 双闸）+ 目录级条件撤销 + 状态页第五面与五动作 UI。真机冒烟：agent-browser 真实技能供给 distro 临时验证位，wsl.exe test 逐文件核对 + SKILL.md 读回正确。

（diting quick 审 FIX→修复轮 7/7：F1 junction 死分支三处前移+双形态测试；F2 恢复写前像保留；F3-F7 注释时序/排除名单一致性/总量封顶/预览镜像同意门/恢复写 chmod+树 hash）

## [1.3.110] - 2026-10-16

### Added

- **WSL 配置供给体系 S2：Pi 配置与 MCP 导入 + remote 计划接入（P3 第三批，设计 §三/§四/§五）**：①Pi 配置键级 TrackedProjection 三单元（settings 白名单字段/amagi.json 键集/mcp.json server 级）——冲突判定按设计冲突表逐键执行（无记录+存在=unmanaged 保留、目标=上次写入 hash 才跟随、WSL 手改即冻结、双侧同变保留 WSL、来源删除仅托管未手改才删），冻结/停跟随/预览后接管三操作面；**三单元 per-target 同意门**（首启前需明确同意，未同意只读不写，状态页「启用投影」入口，登录静默不阻断）。②形态转换器全表（纯函数，不执行命令）：npx.cmd/npm.cmd 仅目标验证过原生命令才映射、未知位置 shim/ps1/exe/未知 shell 标需手动适配不造假、args 盘符路径先匹配已部署资产否则 wslpath 验证、env 仅声明为路径的键转换、URL scheme 词首锚定不误判（https:// 等 API endpoint 放行）、%VAR%+分隔符形态点名拒绝、HTTP/远程保留 URL。③状态页逐单元详情（相对路径/归属/冻结原因/失败阶段/可执行动作，敏感项只显文件名与方向）+五动作（检查/预览/应用安全更新/保留本地/确认接管，无强制覆盖）。④remote pi API-provider 与 OpenCode WSL 计划接入 EffectWSLConfigSupply（层内容经 SecretBuffer、OPENCODE_CONFIG 晚绑定重锚、双链路同目标逐字节一致）。

（diting full 审 FIX→修复轮 5/5：F-1 冻结登记丢 Subs（跨周期测试钉住）；F-2 URL 误判盘符；F-3 同意门 Leader 裁定落地+代际缺口顺带修复；F-4 注释如实化；F-5 %VAR% 漏检）

## [1.3.109] - 2026-10-16

### Added

- **WSL 配置供给体系 S1：托管 provider 与共享小文件分发（P3 第二批，设计 §四/§五/§六）**：①前置门槛清偿（S0 审查遗留）：Compensate 持 applyMu 串行化、submitFile chmod 失败按敏感度分叉（敏感删除/普通恢复前像）、真并发唯一名钉死。②托管 provider 分发（pi/managed-models 单元，ManagedNamespace 策略）：Config/Secrets 快照构建 amagi-* 期望集 → 严格解析合并（两级损坏保护、非 amagi provider 保留、失败 provider 不误 prune、登录 contextWindow 窄字段补齐）；启动 lazy + 保存标脏异步推送（single-flight、活动会话暂停、停机 distro 不唤醒、重启补漏）；选中 provider 不可构建阻断启动（中文报错）。③共享小文件：vision-export per-target 同意门（密钥跨界明确授权、0600+私有 staging、规范化内容不变零动作、撤回未确认可见不虚报）；modality-kb schema 校验后补缺、冲突保留不反写。④OpenCode 附加层 MCP 确定性形态检查（npx.cmd 仅目标验证过原生命令才映射、Windows 专属形态丢弃不造假可用、全局同名保留本地）+ 已批准失败语义变更（选中模型不可安全落地→阻断启动，不再无 provider 静默启动）。⑤envcheck「WSL 内的 CLI」卡片下「配置状态」区（四面状态+最后检查时间 per-CLI+待推送标记）与视觉清单同意按钮（wails generate 再生绑定）。

（diting full 审 FIX→修复轮 5/5：F1 Critical providerSyncMu 死锁（锁区间 return 无 defer）结构性修复+锁可用性测试；F2 PendingSources 累计收敛清除；F3 跨代授权 hash 归零；F4 per-CLI 检查时间；F5 consented 独立态。真机 e2e 3/3 复跑 PASS）

## [1.3.108] - 2026-10-16

### Added

- **WSL 配置供给体系 S0：安全接入与目标一致性（P3 首批，设计文档 agent-outputs/workflow/wsl-session-friction/p3-config-supply-design.md 经主上审定）**：新领域包 `internal/wslsupply` 落地供给协调器骨架——TargetRef（distro+UID/Home+generation，身份拿不到按未知处理）、只读 Inspect（批量探测→Snapshot）、纯计算 Plan（不写盘不 spawn）、复核式 Apply（预期目标 hash 前置、逐项结果）、MarkDirty、脱敏 GetStatus；状态清单 `~/.amagi-codebox/wsl-config-supply.json`（schemaVersion/lastWrittenHash/冻结等，私有原子写，损坏回退未托管，敏感 hash 不出状态面）；目标内私有 staging + 唯一临时名 + 权限先收紧再 rename + 最终校验的提交原语；CAS 条件补偿（只撤销本次产生且 hash 仍匹配的写入）。

### Changed

- **A2 凭据同步桌面/远程统一执行边界（消除 shell/Go 双实现安全差异）**：remote/v1 重启链路的登录载荷 cmp/cp 同步片段退役（载荷只剩 env -u 凭据键重锚），新增 EffectWSLConfigSupply（PTY 启动前）经协调器走与桌面同一 `SyncWSLPiLoginAuth`——判定语义零变化（SHA-256+mtime 2s 容差/DistroNewer 回写/DistroTieKept/探测失败零写入/DistroHasCopy 降级/NoAuth 拒绝/chmod+清理双失败拒绝）；BuildPlan 保持纯读零副作用；Abort 不回滚凭据刷新（持久认证状态）。双链路 9 用例故障矩阵结果一致。
- **停用 WSL 首装整树播种（T1 安全债清偿）**：wslsetup ensurePiConfig（cp -r 整目录，曾带入 sessions/auth/插件实体）删除，CLI 安装成功语义不变；旧已播种副本按未托管现状识别（不迁移不清除）；AlreadyOK 不再阻止后续检查。
- App 装配接线：桌面启动链经协调器，providerSync/预设监听挂 MarkDirty 空位（S1 接真实分发）。

（diting full 审 PASS_WITH_MINOR：4 Minor 中 M3 陈旧注释已修，M1 Compensate 加锁/M2 清理策略/M4 真并发测试列为 S1 前置门槛；真机只读冒烟 PASS）

## [1.3.107] - 2026-10-16

### Added

- **WSL2 mirrored 网络模式下 AI 代理分流对 WSL 会话放行（摩擦治理批次二，主上裁定借 mirrored 一并解决回环跨界①组）**：新增 platform.WSLNetworkingMode 探测（每次直读 %USERPROFILE%\.wslconfig 的 [wsl2] networkingMode，INI 容错含 BOM/注释/大小写；不设进程级缓存——缓存会让拒绝文案「wsl --shutdown 后重试」同进程失效；空串按 NAT fail-safe）；mirrored 模式下 localhost 双向可达，aiproxy 闸门放行 WSL 会话（代理键经 WSLENV 原样跨界，ALL_PROXY/all_proxy 补入转发白名单）；NAT/未知维持拒绝但文案改为可操作指引（.wslconfig 路径 + networkingMode=mirrored + wsl --shutdown）；环境检测页新增网络模式三态信息条目（severity-only 不影响 AllOK）；前端提示与 ai-proxy-routing 契约同步更新。真机验证：本机 .wslconfig=mirrored，闸门实测 admitted。

### Changed

- **WSL 会话可用 Pi 订阅登录模型（主上裁定推翻「拒绝而非复制」旧契约）**：桌面与 remote/v1 两处 WSL 拒绝闸门解除，Pi OAuth 登录预设可启动 WSL 会话，认证目录锚定分叉——非 WSL 会话维持 canonical Windows Home 锚定，WSL 会话锚定 distro 内 ~/.pi/agent（PI_CODING_AGENT_DIR 剥离 + 载荷 env -u 重锚，R2/R3 语义保留）；启动时惰性双向凭据同步（launcher.SyncWSLPiLoginAuth）：SHA-256 内容比对 + mtime 新陈判定（2s 容差）——Windows 新→前向覆盖 distro，distro 新→回同步 Windows 侧（UNC 原子写+chmod 600，保 WSL 内轮转出的新 token 不被旧副本摧毁），秒差并列→保守取 distro 侧不动，mtime 探测失败→两侧零写入降级；remote 载荷内嵌同步片段与 Go 侧同带 2s 容差（stat 秒差 >2 才前向，歧义带不覆盖消费侧）；契约文档 pi-login-providers.md 更新为「同步凭据副本 + 新者为准」。真机 e2e：首跑 Copied（distro 陈旧副本被刷新）、二跑 Fresh（收敛幂等）。
- **Linux 形态工作目录的 WSL 会话不再启动失败（B4，已真机定谳）**：ConPTY CreateProcess 对 Linux 形态 lpCurrentDirectory（~/、/home/...、/mnt/...）一律 err=267 ERROR_DIRECTORY——按文档推荐「仓库放 ext4、工作目录填 Linux 路径」的会话必现启动失败。修复：WSL 会话且 workDir 为 Linux 形态（/、~/ 前缀含裸 ~）时不传 ConPtyWorkDir，工作目录由 wsl.exe --cd 独自承担（其本身兼容两种形态）；盘符/UNC 形态语义不变。真机 e2e：~/ workDir 真实 ConPTY 启动+echo 回读 PASS。

（批次二经 diting 两轮快审：第一轮 FIX（1 Major 双向同步方向 + 5 Minor）修复轮全落地；增量复审 PASS_WITH_MINOR，q2-1 载荷容差由 Leader 直修；证据链 agent-outputs/workflow/wsl-session-friction/）

## [1.3.106] - 2026-10-16

### Fixed

- **WSL 会话环境供给快赢四连（WSL 摩擦治理批次一，证据报告 agent-outputs/wsl-session-friction/）**：①opencode WSL 会话开箱零 provider（T4）——唯一载体 OPENCODE_CONFIG_CONTENT 不在 WSLENV 转发面；修复走路径载体：runtime provider config 写入 distro 内 ~/.config/opencode/amagi-codebox.json（CodeBox 命名空间私有文件，原子写+chmod 补偿+fail-closed，不碰用户全局配置），经转发面新增精确键 OPENCODE_CONFIG（Linux 路径值）指向它；opencode 以附加配置层加载（实测 v1.17.18：global → OPENCODE_CONFIG → project → CONTENT）。②DrvFS 慢速告警只认盘符形态（T12）——workDirMapsToDrvFS 扩展识别 /mnt/<单盘符>/* Linux 形态（排除 /mnt/wsl、/mnt/docker-desktop 等非盘符挂载），两种形态同告警。③WSL 会话不注入 LANG（T13）——对照 darwin 补丁补齐：无 LANG/LC_ALL/LC_CTYPE 时注入 LANG=en_US.UTF-8 并同步追加进 WSLENV 清单，任一存在不覆盖。④Windows 路径值环境变量剥离仅护 PI_*（B3/T6）——StripWSLHostPathPIEnv 泛化为 StripWSLHostPathEnv，覆盖全部转发面（五前缀+精确键+envvars.json 自定义键，判据与拼清单同源 platform.ShouldForwardToWSL），剥离点上移到 resolveEmbeddedLaunchSpec 单一漏斗覆盖五 CLI，CODEX_HOME=C:\... 类跨界非法值同防。

## [1.3.105] - 2026-10-15

### Fixed

- **旧版本遗留孤儿内核也能自动回收**：v1.3.104 的回收依赖 pidfile，而旧版本从不写 pidfile，升级后首次启动仍可能撞上旧孤儿占住的端口。现在改为无 pidfile 全量扫描——macOS/Linux 扫描进程表中命令行含本机 runtime 配置路径且父进程已死的内核直接回收（v2rayN 等他人内核因配置路径不同不会误伤，其他运行中实例的内核因父进程存活不会误杀）；Windows 以可执行文件名匹配加父进程已死判定回收。升级后首次启用分流即自动清理全部旧版遗留孤儿。

## [1.3.104] - 2026-10-15

### Fixed

- **重启后代理端口被孤儿内核占用**：应用被强杀/崩溃/更新替换等非正常退出时，sing-box 内核会残留并持续占用代理端口，导致之后每次重启都报“代理端口已被占用”。现在每次启动内核前会自动回收遗留孤儿——仅当进程存活、命令行确属本机 runtime（防误杀 v2rayN 等他人内核）且父进程已死时才回收，其他运行中实例的内核不受影响；Windows 侧另将内核绑入 kill-on-close Job Object，应用无论以何种方式退出都会连带终止内核，从源头杜绝孤儿。（配套 pidfile 生命周期与端到端回收测试）

## [1.3.103] - 2026-10-15

### Changed

- **服务分流规则改为小卡片与拖拽排序**：规则列表改为与提供商页一致的边框小卡片（自适应多列网格、hover 浮起），卡片头集成拖拽手柄、序号、名称、启用开关与移除入口，替代原「上移/下移」按钮。拖拽基于 Pointer Events 自绘（WKWebView 不支持 HTML5 DnD 的环境同样可用），悬停即实时让位，支持边缘自动滚动与拖拽反馈；手柄聚焦后仍可用 ↑/↓ 键盘调整顺序。排序逻辑抽为独立纯函数模块并配套单元测试。

## [1.3.102] - 2026-10-14

### Added

- **关联服务提供商分流**：AI 代理分流页可直接选择 CodeBox 已配置的 API 服务提供商，自动提取已启用协议的域名，再分别选择出口节点；关联地址自动更新，保留节点与草稿，无需重复录入域名。
- **TUN 出口绑定**：默认自动绑定网卡，也可指定物理网卡或跟随系统路由；支持独立 DNS，保持本地 API、Headroom 与回环上游可达，减少 v2rayN TUN 再次接管节点连接的问题。

### Changed

- 关联来源删除、地址失效及共用域名的冲突出口会明确提示；地址变化后提示应用更改，新建会话和应用内模型请求拒绝使用过期关联规则。
- AI 代理私有配置升级为版本 3，自动保留原有规则、节点、端口、订阅与启用偏好；启动恢复在服务提供商配置加载后执行，策略读入前阻止自动探测使用未知出口。

## [1.3.101] - 2026-10-14

### Added

- **服务分流规则可编辑扩展**：Claude、OpenAI 改为可编辑的默认规则，支持添加任意服务、修改名称和域名、选择代理节点或直连、启停、移除与调整优先顺序。每条规则可设置独立专用端口，留空时只参与统一入口的域名分流。
- **已有代理配置自动迁移**：旧版固定的两组服务配置升级为规则列表，保留已有节点、域名、端口、订阅、上游设置和启用偏好，无需重新导入。

### Changed

- 统一入口按规则顺序匹配，首个命中生效，支持子域名与通用域名分别选择出口；专用入口始终使用所属规则的出口。停用规则不占用端口，删除全部规则后沿用未匹配域名策略。
- 域名编辑保留多行输入草稿，保存时统一小写并去重；切页保留新增规则及排序，保存与应用继续分开。

## [1.3.100] - 2026-10-14

### Added

- **AI 代理分流独立页面**：只读同步本机 v2rayN 的订阅分组和节点，Claude 与 OpenAI 分别选择出口；也支持订阅链接、节点链接、Base64、Clash YAML 和 sing-box JSON 导入。使用独立 sing-box 进程，未匹配域名默认直连，可在页面管理端口、域名规则、节点、内核和运行日志。
- **接入 CodeBox 会话与模型工具**：新建的 Claude Code、Codex、Pi、OpenCode 会话自动使用统一分流入口，Pi 多模型及继承环境的子 Agent 按目标域名选择出口；新启动的 Headroom、GitAssist、多模态与额度探测使用同一路由策略。已有会话需重启后接入，WSL 宿主回环转发暂不支持。

### Changed

- 分流配置保存与应用分开，切换页面保留未保存草稿；启动失败回滚已有内核配置，正常退出清理进程并保留启用偏好。入口只监听本机，Wails 状态不返回节点凭据或订阅 URL。详见 [使用说明](docs/developer/ai-proxy-routing.md)。

## [1.3.99] - 2026-10-13

### Added

- **Pi 登录预设支持上下文窗口配置（Leader 与 amagi 子 agent 双向生效）**：登录认证模型（Pi 原生 /login 的内置 provider）此前只能配置模型与思考等级，上下文窗口固定用 Pi 内置目录值。新增：①预设表单可选填上下文窗口（tokens，留空/0 = 内置默认，Vue number input 隐式转换兼容）；②窗口是模型级共享值（pi modelOverrides 按 provider/model 寻址）：保存时任一同模型预设的新窗口全组对齐，配置展示与实际生效一致，无静默串值；③保存/删除时经 ConfigService 注入回调（SetPiLoginPresetChangeListener，app 装配注入；回调在写锁外触发且为 reconcile 语义——落盘值以 config 当前权威状态为准，乱序事件自然收敛，不依赖事件接序）把 `providers.<provider>.modelOverrides.<model>.contextWindow` 深合并进 canonical root（~/.pi/agent）的 models.json——保留用户手写 overrides（如 anthropic supportsStrictTools）与兄弟键；清除时连带剪枝空键/空 modelOverrides/空 provider（pi 对空 provider overlay 报 composition error）；④桌面启动链（LaunchPiSession 登录分支，providerSyncMu 互斥）兑底重写；⑤BuildPlan 保持纯读零副作用契约（remote/restart 路径读已落盘目标态）。两级损坏保护：JSON 语法损坏与目标路径嵌套结构类型错误均报错不覆写。写入格式与 Pi 加载闭环实测：pi-1.1.0 ModelRuntime 加载 UpsertPiLoginModelOverride 产物 contextWindow 生效（zai/glm-5.2 400000 ✓）。amagi 子 agent 经 PI_CODING_AGENT_DIR 透传读同一份 models.json 同样生效。同时确认：amagi API 预设模型（amagi-* provider）的子 agent 上下文窗口机制本已支持（models.json 模型定义 + PI_ env 透传 + 全限定 --model），实测 pi 独立进程解析 amagi-glm/glm-5.3 → 400K，无需改动。（含 diting full 审 F01-F06/I02 六项修复：Vue number input 隐式转换、模型级共享值语义、reconcile 防乱序、嵌套损坏保护、空 provider 剪枝、清除路径幂等；删除测试专用探针导出）

## [1.3.98] - 2026-10-12

### Changed

- **Provider Center 导航关系与内容呈现精修（v4）**：①CLI 导航改父子两行——二级 Pi/OpenCode underline 在上，其正下方固定缩进的「Pi 配置」等所属标签 + 三级紧凑 pill 在下，消除二三级同层分离显示的从属关系困惑（预设页仍单行，caption 紧邻格式页签）；②内容区选择性图标矩形归组（新增无状态 ConfigContentGroup）：Pi MCP 三组（Leader/默认/角色附加）与并发三组（默认/服务商/模型）、双引擎注册表每条模型记录获得明确边界；OpenCode provider/agent/mcp 记录恢复轻矩形图标头，permission/嵌套模型/variants 保持无框列表——简单记录仍用列表，不恢复整页卡片平铺；③左栏纯净化：SectionNav 条目可视层仅名称（受管/类型/生效/需修正等说明文字全部迁至右侧常显承载或保留在屏幕阅读器描述中），限高补偿 100vh−320px。Registry 提供商正文次序有意调整（连接字段→模型→其他字段）。验证：build/全量 vitest/未修改的 Pi e2e 7 用例/静态审计 8 项/八批浏览器 153 断言 0 findings 0 page error（含新增 content 批源码与保存值契约核对）；diting quick PASS 零 findings；生产白名单恰 6 文件，保存/解析/字段函数与基线逐字一致。

## [1.3.97] - 2026-10-12

### Fixed

- **Provider Center 导航层级修正（顶侧页签恢复 + 左栏收缩到编辑器内）**：v1.3.96 的统一左栏把二三级页签也收进了左侧，主上修正为——CLI 独立配置页的 Pi/OpenCode 与 Agent 配置/模型提供商/认证登录等页签保留顶侧形式，左栏只承接页内原卡片式平铺的功能项。二三级回到顶侧单行 subnav（左 underline + 右紧凑 pill + 通栏分隔线，<1024px 收紧保单行），页面级左栏机制（选择记忆/导航快照/owner 校验）删除，左栏仅在五个有分区的编辑器内部（Pi：角色模型/上下文压缩/MCP 路由/并发限制；OpenCode 全局 9 分区；注册表/认证的动态条目）；预设页恢复顶侧格式 Tab + 整宽分组列表（800 档从 356 恢复 480px）。页签文案从 configNavigation 纯导航表单一来源派生；生产 diff 仅 ProviderCenterView 一个文件，五编辑器/e2e/configNavigation 零改动，external 休眠代码待主上看图验收后单独清理。验证：build/全量 209 测试/e2e 7 用例（零 diff）/静态审计 10 项/七批浏览器 135 断言 0 page error（local 路径首次页面级验证）。实测修正：800 档右栏 348px（页面滚动条 8px 占布局）；Pi Agent 800×600 首分区 top 349px（v3 增量 50px，与设计估算一致）；OpenCode 预设窄档工具栏 3 行为既有规则。

## [1.3.96] - 2026-10-11

### Added

- **Provider Center 两页布局重设计（预设 / CLI 独立配置）**：两页统一为「左侧导航栏 + 右侧内容区」——二级引擎/格式、三级模式与编辑器内分区共用一条文字左栏（注册表提供商/认证条目为动态叶子，master-detail），右侧单分区无卡框显示，同文件切区保留草稿（visited + v-show）；800px 最小窗口下 112px 左栏 + ≥340px 右栏可用（容器查询分档 + 不支持时回退）。说明性文字全面降级：五个配置编辑器的 h2/subtitle 与逐字段 hint 段落清零，57 条原文按降级矩阵迁移——生效时机为常显标签、覆盖风险为警示横幅、结构性解释进键盘可达的 InfoTip、教学文案删除，关键语义（MCP 三态、并发清空回落、受管覆盖警告、OAuth 只读、压缩后果）零丢失。新增 ui 基件 SectionNav（roving tabindex 键盘导航）/EditorSection/EditorToolbar/InfoTip/FieldLabel 与纯静态 configNavigation 导航表；预设列表改分组列表行（整行键盘可编辑/删除）；懒加载、presetLoadKey 重挂载、engine 按需加载、保存链路与 api 层零改动。e2e 按新 DOM 契约适配（原 30 条业务断言逐条保留）并新增单显/草稿/键盘导航结构用例；设计/实现/审查/验收全链 artifact 归档于 `agent-outputs/workflow/provider-center-layout-redesign/`。

### Fixed

- **皮肤预烘焙同步回调无限递归（RangeError: Maximum call stack）**：`requestBake` 曾在同步 no-op 路径（blur=0/烘焙不可用/缓存命中）同步回调 `onDone`，而 App.vue 传入的回调是 `syncSkinDom` 本身——开启皮肤且 blur=0 或烘焙失败后必现同步递归栈溢出。修复：同步 no-op 路径不再回调（调用方已在同一同步渲染经 `currentSkinImage` 取到终态），`onDone` 仅在一次真实异步烘焙终态后触发；jsdom 回归用例覆盖三条路径与回调重入模式。
- **配置编辑器 chunk 加载失败无法恢复（Chromium 负缓存）**：失败的模块 URL 被 Chromium module map 负缓存，重试按钮仅重挂载组件、重跑 loader 也不会重新请求同一 URL。修复：重试改为整页重载恢复（module map 随文档重建，新部署 index 指向新 chunk），会话级标记防自动循环、App 启动时清除以允许下次故障再次走重载；sessionStorage 不可用时回退原重挂载重试。
- **预设列表读取错误被吞（误显空态）**：`provider` store 的 `loadPresets` 内部捕获读取错误不 rethrow，PresetList 与 OpenCodePresets 的本地 error 永不置位——OpenCode 预设读取失败时误显「默认行 + 暂无预设」而非错误态。修复：两组件在 await 后消费 `store.presetLoadError` 呈现 ErrorState 与重试入口（store 契约不变，其他调用方零影响）。
- **mobile 测试套件跨用例 app 泄漏根治（Windows CI 间歇性抖动溯源）**：WorkspacePage/SessionsPage 页面级测试的 mountWithRoute 只挂载从不卸载，每个用例泄漏一个完整存活 app（webui 5s 轮询定时器/store/WS 回调链），叠加 `vi.stubGlobal('fetch')` 的环境全局性，旧 app 持续消费后续用例的 fetch mock 并交叉干扰——Windows CI/满负载下 webplane 接管点击与 tui-session 观察态用例间歇性假失败（实测 1/2~1/8 复现，按钮在树内 5s×100 次点击 0 命中 handler）。修复：五文件统一登记 activeWrapper、afterEach 卸载；时序敏感断言改 5s waitFor 轮询（同套件既有惯例），acquire 断言改「至少一次」语义（重试形态下 exactly-once 过度指定）。验证：本地满负载 10/10 全绿（修复前同期必现抖动）。

### Security

- **依赖漏洞清偿（v1.3.94 推送时 GitHub 报 21 条 Dependabot 告警全部清零）**：Go `labstack/echo/v4` 4.13.3 → 4.15.3（连带 gommon/isatty/go-colorable，vendored 同步，high）；npm 侧 frontend/mobile `npm audit fix`（全部 semver 兼容内修复）：`@capacitor/android` critical（远程内容可经内部代理路径加载至应用源）、`@xmldom/xmldom`/`undici`/`@vue/server-renderer`/`vue`/`brace-expansion`/`source-map-js` high、`dompurify`/`@vitest`/`vitest`/`js-yaml`/`postcss-selector-parser` moderate/low，三套 lockfile audit 归零。验证：go build/vet + remote 包测试、frontend/mobile build + 单测全绿（mobile WorkspacePage.webplane 一例并发时序偶发 flake 与升级无关，隔离/复跑全过）。

### Changed

- **CI/Release workflow actions 升级至 Node 24 运行时大版本（消除 Node 20 弃用告警）**：checkout v4→v7、setup-go v5→v7、setup-node v4→v7、upload-artifact v4→v7、download-artifact v4→v8、softprops/action-gh-release v2→v3；golangci-lint-action@v9 已是最新不动。核查各版本破坏性变更：checkout v7 的 BREAKING 仅影响 fork PR + pull_request_target 场景（本仓仅 push/workflow_dispatch 触发，无波及）；upload-artifact v7 直传为可选参数（`archive: false`），默认归档行为不变；download-artifact v8 的不解压行为仅作用于直传形态；gh-release v3 为 Node 24 运行时迁移。工具链版本基线（Go 1.25.0 / Node 20.19.0，C-001）不变。

## [1.3.95] - 2026-10-11

### Added

- **Pi 统一压缩模型可视化配置**：Pi 配置页新增 `compaction.model` 卡片，区分未指定（删键）、统一模型（`provider/model[:thinking]`）和 pi 原生模型（显式 `null`）；复用服务商/模型/思考档位选择器，可复制 luban 当前模型为独立配置。说明对齐 amagi-pi 的项目优先级、Leader/JSON/RPC 共用、手动/自动/溢出压缩与下次压缩读取规则。前后端验证压缩字段，拒绝不完整配置并保留原文件，兼容未设置与空对象；完整配置导入在任何写入前共用校验并检查回滚快照，覆盖模型导出/还原及写入失败回滚；不改角色模型或 pi 认证配置。

### Fixed

- **模型选择与源码保全**：只将已知 thinking 后缀从模型 ID 拆出，保留 `ollama/qwen:32b` 等原生 ID；选择器可清除档位、手动输入，换模型时清除不支持的档位，未收录的当前模型保持可见，目录加载失败仍可编辑。Pi 页非法 JSON/非对象根停留源码模式，阻止旧可视化状态覆盖原文。回归覆盖纯函数、Go 隔离文件保存及真实 Chromium 中的 Vue 交互（测试专用存储）。

## [1.3.94] - 2026-10-08

### Added

- **Pi 登录认证（OAuth）提供商支持**：从标准 `~/.pi/agent/auth.json` 发现 Pi 原生 OAuth 登录项，Provider Center 以「登录认证 · Pi」卡片展示（刷新登录状态/退出登录），点击卡片保存预设（预设名、Pi 原生模型 ID、思考等级）；会话设置 → Pi 选择「提供商名 · 登录认证 (Pi)」+ 预设，经现有新建会话入口启动终端。命名空间隔离（R1）：登录来源 id `pi-login/<base64url(provider)>` 与登录预设 key 三段结构同公共 provider/stable key 规则不相交，字面名 `pi-login` 的普通 provider 不受影响，同字符串 key 双向互斥拒绝；登录失效/预设删除按错误关闭、绝不回退普通 API 路径，前端失效保留、必须显式改选（R4）。认证目录锚定（R2）与 Shell 启动重锚（R3）：发现/启动检查钉定 CodeBox 进程 Home 的 canonical `~/.pi/agent`（忽略 `PI_CODING_AGENT_DIR` 环境覆盖），desktop embedded/external/v1 重启全部显式设回该目录——环境变量面板自定义 `HOME`/`USERPROFILE` 无法再把 Pi 导向另一份 auth。测试：Go 临时 HOME/合成 fixture 覆盖发现、隔离、持久化、重启、参数、退出登录、WSL 拒绝、R1-R3；macOS 真实桌面入口真实 PTY + 真实 zsh startup（.zshenv 重导出 agent root 与凭据）双重对抗用例；前端 `piLaunchSelection`/`useSessionLaunch` 启动闸门用例；浏览器到 Go/PTY 可重复验收 harness（`e2e/pi-login.html` + 测试专用 Wails transport bridge，认证与 CLI 均为隔离 fixture）。契约文档 `docs/developer/pi-login-providers.md`。配套：.gitignore 排除 `Saved/` 本地运行时产物。

## [1.3.93] - 2026-10-01

### Fixed

- **pi 会话运行中「终端⇄Web」切换按钮消失（webui 误判 ended 根治）**：`internal/webui` 状态机在 available 后连续 2 次探测失败（单次 1.5s 超时，约 3s 持续不可达）即单向落 ended 并停止轮询——重负载任务（长测试/构建/大量输出）阻塞 pi 扩展进程事件循环时，/api/info 连续超时是「假失联」而非会话结束，切换按钮被误判永久隐藏（codebox 日志 2026-10-01 三次误判均精确落在任务执行窗口）。修复：ended 落定前先校验 pid 存活性——`internal/platform` 新增 `ProcessAlive(pid)`（unix `Signal(0)` / windows `OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION)+STILL_ACTIVE`，per-OS 文件）：pid 存活则保持 available、failStreak 清零、记 INFO 日志继续探测；pid 已死才落 ended（原语义保留）。`aliveFn` 测试 seam 随 `now`/`probingWindow` 既有模式；新增三用例（存活保 available / 已死落 ended / probing 窗口回归）+ ProcessAlive 真实进程正例；`go vet` + `go test ./internal/webui/ ./internal/platform/` 全绿，`GOOS=windows` 交叉编译通过。

## [1.3.92] - 2026-09-25

### Fixed

- **Pi 配置页 mcp.leader / mcp.default 白名单编辑入口不可达（实测复现）**：配置处于「不加载」（显式空数组 []）或「全部」（未设置键）时，点三态选择器「白名单」无任何反应——`switchMcpListMode` 从 all/none 切入写入空列表 `[]`，而模式高亮与编辑器渲染都派生自数据推断 `mcpListModeOf([]) = 'none'`，高亮跳回「不加载」、`v-if="mode === 'list'"` 永不成立，名单编辑器不可达（用户面对三个按钮看不到任何服务器名单输入入口，与 mcp.agents 的直接编辑体验不一致）。修复：UI 编辑态与数据推断态解耦（`mcpLeaderUiMode`/`mcpDefaultUiMode` ref，点「白名单」立即进入编辑视图，空列表中间态不跳回；JSON 重解析两条路径同步回数据态）；名单编辑器改为常显（all/none 态也直接显示，空态引导「添加服务器即切换为白名单」，输入即切白名单模式），三态选择器保留为显式模式声明；badge/hint 跟随 UI 编辑态。

## [1.3.91] - 2026-09-25

### Added

- **Docker Desktop ↔ WSL 集成健康检查与一键自愈（2026-09-25 运维复盘 §1.2 清偿）**：Docker Desktop 与用户发行版同时冷启动初始化期间，/mnt/wsl/docker-desktop 共享挂载可能被竞态挂坏——docker-desktop-user-distro 挂成 0 字节空文件（正常 23,219,968 字节），对空文件 exec → 集成无限弹窗 "unexpectedly stopped"；仅重启 GUI 不够（backend 不随 GUI 复活、坏挂载陈旧保留）。新增 internal/dockerwsl 包 + App 绑定（GetDockerWSLHealth / SelfHealDockerWSLIntegration）+ 环境检测页卡片：健康快照（挂载字节数/状态、引擎就绪与版本、docker-desktop 工具发行版、Desktop 进程计数、问题清单、自愈建议）；一键自愈固化实证序列（① 全量退出 Docker Desktop/com.docker.backend/com.docker.build 并轮询计数归零 → ② `wsl --terminate docker-desktop`（仅工具发行版，Ubuntu 与 CodeBox 会话零影响）→ ③ 全新启动 → ④ 等引擎就绪（300s 冷启动预算/5s 间隔，terminate 后重启 ≈5s）→ ⑤ 复核挂载字节数与 /usr/bin/docker 注入），同步返回分步回执与前后健康对照。真机冒烟（AMAGI_DOCKERWSL_SMOKE=1 门控）实测探针链全对（挂载 23,219,968 字节、engine 29.2.0、UTF-16 解码/CSV 计数均正确）。配套：platform 新增 WSLDistroStates（含 docker-desktop 保留发行版的 STATE，复用 wsl -l -v 单次探测与缓存）。

- **Pi 配置页适配 amagi-pi v2.8.2 `mcp.leader`（Provider Center → CLI 专属配置）**：MCP 路由卡片新增「Leader 服务器（mcp.leader）」列表编辑，与 mcp.default 同步升级为三态选择器（全部（未设置键）/ 白名单（列表）/ 不加载（显式空数组 []）），可精确区分 amagi-pi 中语义不同的「未设置 = 加载全部」与「显式空数组 = 不加载任何」；逐模式提示语与插件语义对齐（leader 装配时读一次需重启 pi 生效 / default 每次派发即时生效），卡片 badge 计数按模式计（all=0 / none=1 / list=条数）。实现抽纯函数模块 `mcpListMode.ts`（读取侧非法形态降级 list 不破坏数据；写入侧 all 删键、mcp 删空连键清理不留空壳）+ 测试 9 条。同步修正 mcp.default 空态文案错误（原「未设置默认不启用任何 MCP」与 amagi-pi 实际语义相反——未设置 = 加载全部）。
- **Pi 配置默认并发数预填 10**：可视化模式加载时若 concurrency.default 未设置则预填 10（仅 initialLoad 一次，JSON 模式编辑/模式切换不重复注入；保存落盘，用户可清空保存移除键、回落 amagi-pi 内置默认 4）；输入框占位与提示同步更新。

- **已登记远程主机管理入口（编辑/重新配对/移除）**：桌面端互联此前只在主机切换菜单提供「添加主机…」，`RemoteClientUpdateHost`/`RemoteClientRenameHost`/`RemoteClientRemoveHost` 三个绑定与 API 封装全部就位却零调用——已配对主机地址变更、换机重建、凭据丢失（登记簿 deviceId 残留但 Keychain 凭据缺失，表现为「状态灯可达却连不上」）后既无法更新配对码也无法删除重建。新增 `HostManageDialog`（主机切换菜单「管理主机…」进入）：行内编辑显示名与地址（地址变更提示重置配对态；若改的是当前连接主机先回本机避免死远程视图）、重新配对（`PairingWizardDialog` 新增 `prefill` 预填模式，`UpsertPaired` 按 hostPort/deviceID 回写原条目、显示名保留，配对完成自动连接）、移除（PG-06 危险确认，`ForgetHost` 同步清理本机 Keychain 凭据；对方 CodeBox 不受影响）。store 新增 `renameHost`/`updateHostAddress`/`removeHost` 动作与 `pairingPrefill` 状态。

## [1.3.90] - 2026-09-25

### Fixed

- **WSL 会话透传用户自定义环境变量（envvars.json）**：终端支持 WSL 后，经 WSL 启动的会话（CLI 在发行版内原生运行）读不到 CodeBox 配置的自定义环境变量（如 TAVILY_API_KEY / FIRECRAWL_API_KEY）——注入链在 Windows 侧经 `MergeWithSystem` 完成，而跨界只依赖 `appendWSLENVForwarding` 的前缀白名单（ANTHROPIC_/OPENAI_/CLAUDE_/CODEX_/PI_/代理），自定义键全部被边界拦截。修复：`ResolveRequest` 新增 `EnvForwardKeys`（app 层注入 envvars.json 键名，`EnvVarsService.Keys()` 只暴露键名不物化值），WSL 分支把清单并入 WSLENV 转发；保留键（WSLENV/PATH/PATHEXT）与缺席键不转发，Windows 侧启动路径不变。新增 wsl_test 覆盖（额外键转发/缺席键不列名/保留键拒绝/大小写归一）。

## [1.3.89] - 2026-09-24

### Added

- **移动端 Web 平面链接跳转桥（amagi:open-url）**：pi webui 嵌入态点击消息流内 http(s) 链接时上抛的跨仓冻结契约消息（`amagi:open-url`，与桌面端 1.3.87 同源），移动端此前完全缺失 message 监听——点击无任何反应。新增 `mobile/src/lib/openUrlBridge.ts`（`extractCapabilityToken`/`parseOpenUrlMessage` 守卫纯函数：type 严格匹配、capability token 与 iframe fragment 严格相等、http(s) 白名单、URL ≤2048，常量与桌面冻结值一致）+ `WebPlaneView.vue` 接线（onMounted/onBeforeUnmount 生命周期窗口监听，含 `?skin=light` 形态提取）。外链经 `window.open(url,'_blank','noopener,noreferrer')`——Capacitor 8.2.0 Android WebView 未 `setSupportMultipleWindows`/未覆写 `onCreateWindow`，`_blank` 经 `BridgeWebViewClient.shouldOverrideUrlLoading` → `launchIntent` → `Intent.ACTION_VIEW` 交系统浏览器（零新增依赖；`@capacitor/browser` 因本仓无 Android 平台工程会 reject，不采用）。测试 14+2 例正负成对（含 2048/2049 边界、卸载后监听移除）；真机落点见报告手验清单。

## [1.3.88] - 2026-09-24

### Fixed

- **远程会话列表对齐桌面端（仅活动会话 + 启动时间稳定排序）**：authority 投射层过滤已关闭会话，远程大厅仅呈现 running/stopping 状态（对齐桌面侧边栏语义）；排序由活动时间改为 startedAt 降序 + sessionId 升序 tiebreak，消除轮询活动跳变导致的列表乱序。移动端大厅 store 与用例同步对齐服务端列表语义，卡片渲染保留关闭态分支兼容旧版本宿主。
- **桌面与远程会话列表排序统一为时刻比较（谛听审核 findings 全部处置）**：桌面 `List()` 去除 RFC3339 字符串二次排序，与远程 `ListRemoteSafeSnapshots` 共用同一 comparator（时刻比较 + sessionId tiebreak）——消除跨 DST 偏移两端顺序相反与同秒并列任意序（审核 M1，已复现并回归锁定）；契约钉死 GET /sessions 排序语义为时刻比较（M2）；移动端空态文案改为「当前没有打开的会话」并同步 4 个 e2e 文件 5 处断言（M3）。session 层新增 DST 分叉/同秒并列回归测试，adapter 层补 exit/stop 双路径覆盖（I2）；谛听对抗审核报告归档 `agent-outputs/audit-remote-list-2026-09-24/`（PASS_WITH_MINOR）。

## [1.3.87] - 2026-09-22

### Added

- **Web 平面链接可点击跳转（跨仓配套 amagi-pi v2.7.4）**：pi 会话 Web 平面 iframe（sandbox 无 allow-popups）内 markdown 链接的 target=_blank 被静默阻断——新增 webui → 宿主 `amagi:open-url` 消息桥（与既有 insert-input 同构的反向通道）：WebPlaneHost 监听 message，`parseOpenUrlMessage` 纯函数守卫（token 凭证与构造 iframe URL 时严格相等 + http(s) 白名单 + 2048 长度上限），通过后经新增 App 绑定 `OpenExternalURL` 打开（Go 侧 `ValidateExternalURL` 二次白名单：仅 http/https 且带 host，纵深防御；`wailsRuntime.BrowserOpenURL` 走系统默认浏览器）。前端封装 `api/webui.openExternalURL` 经运行时注入的 window.go 绑定直调（零 wailsjs 再生成依赖，旧二进制无绑定时 reject 降级）。测试：`app_open_external_url_test.go`（正负成对 13+1 例）+ `frontend/src/__tests__/components/terminal/openUrlBridge.test.ts`（5 例：凭证/type/scheme/长度/字段类型）。

## [1.3.86] - 2026-09-22

### Added

- **额度查询拓展：OpenCode Zen Go 与 OpenRouter 家族接入**：`DetectQuotaFamily` 新增 `opencode-zen`/`openrouter` 两家族判别（host 锚定匹配，防中转/仿冒域内嵌子串误判）。Zen Go 探测 `{base}/usage` 三窗口全量映射（滚动 primary/周 secondary/月 tertiary——`QuotaWindow.Kind` 值域新增 `tertiary`，reset 时刻统一转换）；OpenRouter 主跳 `/credits` 出总额/已用/剩余（`QuotaBalance` 新增 `Used/Remaining` 指针字段表达存在性），主跳失败降级 `/key` 口径标注不硬造总额。额度卡新增第三窗口渲染槽与余额明细行，strip 摘要余额口径走 headline、降级形态拼「已用 X」；no_plan 文案通用化「该 Key 未开通对应套餐」。设计与实现报告归档 `agent-outputs/2026-09-22-quota-ext-zen-openrouter/`（含谛听 quick 复审 PASS_WITH_MINOR 与 2 项 Minor 修复记录：判别 host 锚定回归、strip 降级口径）。

## [1.3.85] - 2026-09-22

### Fixed

- **桌面与远程 Web 控制权冲突根治（对称接管）**：桌面内嵌终端输入是 take-first（每次按键部会 TakeDesktop 抢占设备持有者），且桌面持有无空闲超时/自动释放——此前在桌面终端敲任意一个键后，远程设备（终端平面与 pi Web 平面）即被永久锁死：输入 403 `control.forbidden`、acquire 409 `control.busy`，只有桌面手点「收回控制」才解锁，形成单侧死锁。修复：设备 acquire 撞上桌面持有时镜像 TakeDesktop 执行对称接管（reason takeover，旧持有者侧事件可见，在逾桌面操作被 fence，holderGeneration/controlEpoch 照常推进，stale 操作 fail-closed）——最后意图方持有，桌面下一次按键瞬时夺回、设备 acquire 随时接管，双方都无永久锁死；设备间互斥（DenyBusy）与桌面权威收回（ForceReleaseControl）/撤销/远程总开关门禁不变。契约文档端点表与变更记录同步。

## [1.3.84] - 2026-09-21

### Added

- **桌面端主动收回远程设备控制权（设置 > 远程访问 > 控制权管理）**：列出当前持有会话控制权的远程设备（会话 ID/设备名/连接中·宽限期徽标/持有起点），一键收回（二次确认）——收回链 TakeDesktop→ReleaseDesktop 保证被收回设备实时收到 takeover→released 事件且终态无人持有（可立即重新接管）；无人持有时幂等无副作用；枚举面不泄漏 token/内部指针。

### Fixed

- **移动端接管 409 冲突文案透出持有者**：「控制权冲突：另一设备刚取得控制权」在多配对身份并存（重配对产生多个身份）场景误导排障——现在优先透出权威快照持有者名（「{设备名} 正持有控制权，请先在该设备释放或稍后重试」），快照未达时回落通用文案。
- **控制权 acquire 全链可观测**：acquire 成功/冲突记 INFO 日志（请求者/持有者/持有状态）——「无人控制却 409」类争议从此日志一眼定位。

## [1.3.83] - 2026-09-20

### Fixed

- **远程 Web 会话平面输入报「invalid protocol response」（三层根治）**：远程设备在 pi 会话 Web 视图输入被写面控制门拒绝（403 control.forbidden，设备未持控制权）时，代理错误体为 v1 REST 形状（无 `v:1`），amagi-pi webui 前端误判协议违规并断开 WS（「连接中断 · 重连中」），真实错误码被完全掩盖。① 代理 iframe 数据面错误统一注入 `v:1`+`error:<code>`（新增 `writeWebUIPlaneError`/`webUIProxyEnforceAuth`，v1 REST 面零污染，安全红线保持）；② 移动端 Web 平面视图新增控制权引导条（未持控制权时显示「接管控制」按钮，显式触发，无自动抢占）；③ 鉴权镜像四分支与 ErrorHandler ACAO:null 补表驱动 parity 锁。amagi-pi 侧配套（错误信封分流+真实错误码文案映射，v2.6.5）同步发布。

## [1.3.82] - 2026-09-19

### Fixed

- **重置时刻显示不准确（大多「即将重置」）**：Codex 本地会话数据的 5h/周窗 `resets_at` 经常已过期，旧文案落「即将重置」分支误导。`formatResetCountdown` 重写为绝对时刻优先：过期 →「重置时刻已过」（诚实陈述）；未来按自然日分档「今日 HH:mm / 明日 HH:mm / 7 天内周几 HH:mm / 更远 M月d日 HH:mm」。
- **Web 视图 / strip 常显重置时间**：新增 `formatResetShort` 短形式，会话额度条常驻摘要附主窗重置时刻（「GLM · 93% 5h · 今日 22:35」）；Popover 弹层内双条重置文案同步更新。

## [1.3.81] - 2026-09-19

### Fixed

- **GLM 窗口语义错位（max 套餐实测）**：max 套餐无周额度（仅 5h 额度 + MCP 月额度），旧解析把 `TIME_LIMIT` 首条当 primary 标「5h」、其余标「周」——MCP 月额度被当 5h、5h 被当周。带凭据实证真实响应：`TIME_LIMIT + unit=5(月) + usageDetails[MCP 工具明细]` 为 MCP 月额度、`TOKENS_LIMIT + unit=3(小时) + number=5` 为 5h 主额度。重写 `glmQuotaWindows`：primary 改 `TOKENS_LIMIT` 优先（无则首条兜底）；`QuotaWindow` 新增 `label` 字段由实证枚举推导（"5h"/"月"/"MCP·月"），前端 `windowLabel`/`windowShortLabel` 优先展示；解析 `nextResetTime`（毫秒→秒）修复重置时间一直缺失。实证样本回归测试。

## [1.3.80] - 2026-09-19

### Fixed

- **TUI 额度条常显「额度获取失败」（双根因）**：① pi/codex 会话的 `SessionInfo.Provider` 存的是 AppType 字面量（如 `"pi"`），真实 provider 名在 `Preset` 字段——额度条拿 `"pi"` 探测命中后端「provider 不存在」error（该分支不落盘不留日志，现场磁盘/日志均无痕），前端写入内存后常显失败文案；新增 `sessionQuotaProvider()` 按 appType 分流解析（codex 空 preset 回落订阅固定键），五组回归测试。② xterm 由 JS 后 append（DOM 序在额度条之后），flex 列把条顶到终端左上角；`order:10` 沉底修复。

## [1.3.79] - 2026-09-19

### Fixed

- **会话额度条覆盖 TUI 平面**：v1.3.78 的额度条只挂在 Web 平面（WebPlaneHost 内），而 pi 会话默认落在 TUI 平面，主用场景启动会话后看不到按钮。组件更名 `SessionQuotaStrip` 双平面复用：TUI 实例挂 term-body 底部（仅 pi 会话，pi CLI 输入区下侧），与 Web 平面实例 v-show 互斥、同源 store；term-body 转 flex 列布局（xterm `flex:1`，非 pi 会话布局不变）；`watch(isPiSession)` 显式 refit 兜底 xterm 容器高度变化（term-body 整体尺寸不变、ResizeObserver 不触发）。

## [1.3.78] - 2026-09-19

### Fixed

- **GLM 额度解析失败（线上回归）**：真实端点 `limits[].unit` 为数字形态（zcode 侧本就按 `typeof unit=="number"` 消费），v1.3.77 的 Go `string` 声明导致整包反序列化失败（`json: cannot unmarshal number into ... limits.unit of type string`），GLM 卡片落 error 态。`Unit` 改 `flexString` 宽松类型（接受 string/number/bool/null），补三形态回归测试。

## [1.3.77] - 2026-09-19

### Added

- **额度查询与常显（GLM / DeepSeek / Codex 订阅三家族）**：后端新增额度探测——GLM Coding Plan 走 `{origin}/api/monitor/usage/quota/limit`（zcode 逆向实证，`authorization` 头直用已托管 key；TIME_LIMIT 为主窗口，`code=1001`→未配置、无套餐关键词→no_plan）；DeepSeek 走 `/user/balance`（CNY 余额）；Codex 订阅纯本地读 `~/.codex/sessions` 最新 rollout 尾部的 `rate_limits`（5h/周双窗口 + credits，不触碰 auth.json）。结果落 `models.json` `provider_quota` 字段（值域零凭据），App 暴露 `GetProviderQuotas`/`ProbeProviderQuota`/`ProbeAllProviderQuotas` 三绑定，启动 30s 延迟自动探测 + 10min 成功冷却 + in-flight 单飞。前端：`/usage` 分页化为「使用统计 | 额度查询」（原 808 行统计页完整迁移）；额度页四类卡（GLM 双域/DeepSeek/Codex 订阅/其他提供商聚合灰卡），窗口型双条阈值变色（70%/90%）、余额型 ¥ 排版、六态状态矩阵与重置倒计时；pi Web 平面会话窗口输入框下侧新增 30px 额度条（迷你摘要常驻 + 点击向上弹 340px Popover + 单飞刷新）。经 diting 合并审核：修复 GLM family 按 origin 推导（z.ai 卡不渲染）与首探「查询中」占位短路。
- 设计文档：Database/01-AI技术与工具/codebox优化/正式化改造/额度管理；审核报告：agent-outputs/2026-09-19-quota-review/。

### Fixed

- **全局 Toast 迁移至右下角**：操作提示此前固定右上角，物理遮挡页面头与卡片右上角的按钮（清理/检测等高频操作首当其冲），且与 UpdateReminder 互相叠加；迁移后动画改自底边滑入并补充列表重排平滑过渡。

## [1.3.76] - 2026-09-16

### Added

- **视觉能力标记与识图清单导出拆为两个控制项（契约 v1.5）**：`TerminalPreset` 新增三态 `vision_export` 字段——缺省/true 保持既有行为（标记 Vision/Video 即导出到 `~/.agents/amagi-media-models.json`，向后兼容）；显式 `false` 时该预设不进 amagi-media-understanding 清单，但 Vision/Video 标记继续驱动 pi 托管条目的 `input` 声明与 amagi-pi 守卫放行。预设编辑弹窗视觉能力区新增「导出到识图 / 识视频清单」开关（默认开，关闭时仅写 `vision_export: false`）。配套测试：config 导出器三态用例（nil/true 导出、显式 false 排除）+ launcher 回归用例（`vision_export=false` 不削弱能力标记）；`docs/vision-export-contract.md` 增补 v1.5 修订段，`docs/user/providers.md` / `usage.md` 同步。

## [1.3.75] - 2026-09-15

### Fixed

- **远程创建的 pi 会话无 Web 平面（恒 unknown）**：remote v1 创建/重启的 embedded pi 会话此前不走桌面 LaunchPiSession 的 webui 注入路径，`AMAGI_WEBUI_PORT/AMAGI_WEBUI_TOKEN` env 缺失、tracker 从未注册——`/session/{id}/webui` 恒 unknown，Web 平面视图无从出现。launch executor 新增 `webuiLaunchPlane` 窄接口接线（对齐桌面 T-1.5 同源）：pi 会话 Prepare 阶段分配空闲端口与 v1.0.2 capability token 并覆盖式注入 env（宿主残留 `AMAGI_WEBUI_*` 先移除再追加防重复键），启动 commit 后发布 per-session 探测 tracker；分配失败不阻断启动（扩展自选端口写注册表、探测侧回退发现）；
- **会话退出/移除的 webui tracker 清理**：run-scoped PTY 退出（remote 创建/重启会话的进程退出径）先把 tracker 落 ended 再释放该 run 代共享租约（桌面 embedded 会话各有退出 goroutine 调 Invalidate，幂等）；v1 remove GC 完成后同步 `RemoveSession` 清理 tracker（对齐桌面 RemoveSession commit 点）再释放租约。

## [1.3.74] - 2026-09-15

### Fixed

- **远程 Web 平面输入台恒 403（「连接中断，消息未发送」）**：sandbox iframe 的 opaque origin 使 Chrome 抑制 SameSite cookie，数据面请求永远带不上 device cookie——此前 capability 兜底通道主体为零，写面控制门恒拒（403），输入台永远发不出去。remote server 新增按（会话， 设备）绑定的代理铸造 plane token（`p`+30 hex，与后端 32-hex token 形状可区分、直达后端 fail-closed）：状态端点（device cookie 鉴权后）改下发 plane token，解析命中即得绑定设备主体，写面控制门据此评估真实控制权归属（持控制放行、未持/他人持有 403，语义对齐 TUI 平面「先获取控制权」）；绑定设备经活动设备库实时复核（吊销/过期 fail-closed），后端 token 轮换自动失效旧 grant，平面终态回收全部 grant，raw 后端 token 不再直接下发（只读兼容旧平面、写面仍 403）；出向 Authorization 与 WS 子协议统一换写为后端 token，后端零改动。
- **opaque iframe 读不到代理错误码**：本地生成的 401/403/503 响应在 `Origin: null` 时携带 `ACAO: null`，确保沙箱 iframe 能读到真实错误码，不再被浏览器掩盖成笼统 network_error（误导性的「连接中断」提示）；成功响应的 CORS 头仍由后端下发（不重复设置）。
- **配套测试与文档**：webui 代理 plane token 铸造/解析/轮换失效/会话回收/设备复核 fail-closed、写面控制门真实主体、ACAO:null 错误可读性等用例；remote-api-v1 契约文档同步。

## [1.3.73] - 2026-09-14

### Added

- **会话 Web 平面配色方向设置（设置→外观）**：新增 `webPlaneSkin`（`dark` 缺省深底浅字 / `light` 浅底深字）——后端 `settings.Service` 持久化（空/未知值 fail-safe 归一为 dark，零值即缺省、老 settings.json 无需迁移）；桌面端新增 Pinia `appearance` store（启动加载一次 + 并发去重）与外观设置页编辑项，`light` 时向 Web 平面 iframe URL 在 fragment 前注入 `skin=light`（webui 命中后叠加 `webui-embedded-light`：浅面板+深字，`#/t=<token>` 契约 fragment 与 token 提取不受影响），非皮肤模式宿主底随方向切换浅底，皮肤模式两方向保持透皮；URL 经 computed 跟随设置即时重载。移动端宿主固定浅色，iframe 恒注入 `skin=light`（老版本 webui 自然忽略该参数，行为不劣化）。
- **配套测试**：Go settings 归一化/持久化用例；前端 `withWebPlaneSkinParam`（fragment 前插入/合并 query/dark 原样）与 appearance store 用例；mobile WebPlaneView 浅色注入与重试/重载路径用例。

## [1.3.72] - 2026-09-14

### Fixed

- **移动端 Web 平面浅字落浅底不可读**：pi webui 嵌入模式（`#/t=` fragment 命中）body 透明 + 浅色文字 + 半透明深色面板，依赖宿主 iframe 背后的深色底；移动端此前用 `--VT-canvas`（#FAF9F5 浅奶油）导致对比度仅约 2:1。背景改用终端深墨面令牌 `--VT-surface-dark` 对齐桌面端 `.term-body` 语义；遮罩/浮层自带实底不受影响。

## [1.3.71] - 2026-09-13

### Fixed

- **移动端 Web 平面视图状态栏异常层强制展开挤占会话内容**：`StatusBar` 新增 `suppressAutoExpand` 压缩视图属性——异常层仅在胶囊行以色调提示、不自动展开明细列表（远程观察场景下控制权/历史缺口为常态，强制展开几乎恒占大量纵向空间）；Web 平面视图（iframe 自带会话状态）传入该属性，手动展开/收起不受限，非 Web 平面视图既有强制展开语义零回归。附 3 个组件测试用例。

## [1.3.70] - 2026-09-13

### Fixed

- **Web 平面「会话已结束」横条在会话恢复后永久残留**：桌面端 `WebPlaneHost` 结束态只置位无复位分支——pi 会话重启/恢复后 status 回 `running`，ended 横条仍永久残留，与 TUI 存活状态矛盾。现在 status 回 `running` 时复位结束态（置位语义保持：非 `running`/`stopping` 才进入结束态，最后画面与 badge 保留行为不变）。

## [1.3.69] - 2026-09-13

### Added

- **远程控制网页视图新增 pi 会话「Web 会话平面」**：pi webui server 仅 bind `127.0.0.1`（移动设备物理不可达）且页面基址冻结为 127.0.0.1，远程端此前只能靠终端仿真/时间线查看 pi 会话。remote server 新增顶层 `/webui/{sessionID}/...` 反向代理：出向改写 Host、剥离 Origin、覆盖式注入 `Authorization: Bearer {token}`、透传 WS upgrade（`Sec-WebSocket-Protocol`）；鉴权与 v1 一致（device cookie，SameSite=Strict），sessionID 字符白名单防路径穿越，`/api/input` 代理请求受会话控制门约束（无控制权 → 403）；capability token 仅经 URL fragment 下发（不进 query/日志），代理对未学到客户端凭证即删除。
- **remote v1 契约扩展状态端点**：`GET /api/remote/v1/session/{id}/webui` → `{state: probing|available|unavailable|ended|unknown, url?}`（available 时 `url = /webui/{sid}/#/t={token}`）；以加性扩展路由实现，冻结的 10 端点 manifest 与 fixture 不动，扩展路径走同一中央门序（Host → 空 query → method → origin → auth）。
- **mobile 端 Web 平面视图**：新增 `WebPlaneView`（iframe 沙箱、加载/错误/10s 看门狗/结束态状态机）与 `useSessionWebUI` 轮询 composable（probing 800ms → available 5s 监测、生命周期安全清理）；WorkspacePage 为 pi（isTuiCli）会话实现默认视图策略（available → Web 平面、probing → 加载态、不可用回落终端仿真），`?view=webplane` 显式指定、菜单三面切换、Web 平面内隐藏外层输入台；非 TUI 会话与既有 `?view=terminal|timeline` 语义零回归。
- **配套测试**：Go 侧代理头改写/鉴权/控制门/token 不外泄、契约校验、冻结清单锚测试；mobile 侧 api 封装、composable 生命周期、视图状态机与集成策略 4 个测试文件（46 用例）。

## [1.3.68] - 2026-09-11

### Fixed

- **Web 平面插入工作路径真机全部被拒（契约 v1→v2）**：v1 接收端误用 `event.origin === 'null'` 识别宿主，但 `event.origin` 是发送方（宿主壳 `http://wails.localhost`）origin 永远非 `'null'`，导致真机上所有插入指令被拒。宿主→webui 桥升级 v2：消息携带 capability token（从 iframe URL fragment `#/t=<token>` 提取，形状与 amagi-pi webui transport `CAPABILITY_PATTERN` 一致），接收端以「token 与自身 fragment 严格相等」校验来源，与 origin 语义解耦；token 缺失/非法时宿主侧直接不投递。

## [1.3.67] - 2026-09-11

### Added

- **Web 平面快捷菜单插入工作路径**：路径选择确认后按平面分流——Web 平面经 `WebPlaneHost.postToFrame` 以 postMessage 注入 webui 页面输入框（iframe 未就绪/加载失败时返回 `false` 静默不抛错），TUI 平面保持原 `insertTextToTerminal` 行为零变化；快捷菜单禁用条件收敛为仅会话非 `running` 时禁用，运行中的 Web 平面提示「所选路径将插入网页对话框」。宿主→webui 桥为 sandbox iframe 单向插入指令通道，安全由接收端 `webui-embedded` 嵌入态 + `event.origin === 'null'` 双重守卫兜底。

## [1.3.66] - 2026-09-10

> 远程 Web 控制界面交付批次（调研报告见 `agent-outputs/execution-plan/20260910-remote-web-control/`）。全部变更经过 diting 阶段审核（PASS_WITH_MINOR，0 Critical/0 Major）。

### Added

- 按键托盘（Esc/Tab/Ctrl+C/Ctrl+D/Ctrl+L/Enter/方向键 + Alt 前缀 ⌥W⌥T⌥R）全部过控制权过滤不扩权；控制权被占时自动降级只读横幅；断线回补缺口提示行不伪造内容；attach 历史采用 store 级「订阅即回放」原子衔接，任意时序不丢不重。其余 CLI 仍默认结构化时间线。
- **远程服务自检卡（P3-A/P3-B）**：设置→远程控制新增七项自检（运行状态/监听地址端口/端口占用/安全迁移门禁告警/宿主探测降级提示等）与负例可见反馈；配对卡在监听通配时支持手动输入或候选局域网地址（新增 `App.ListLocalLanAddresses` 绑定，私网 IPv4 优先、含接口名/掩码、VPN 网卡标注不硬滤）生成二维码；移动端访问地址一键复制。
- **远程启动自愈（P3-B）**：`Server.StartWithRetry` 有界退避重试（占用型瞬时冲突自愈）；耗尽后不翻动 enabled、固定告警并透出 enabled/lastStartError/running 漂移三元组；`GetRemoteStatus`/`GetRemoteWebUIStatus` 新增 `hostSummaryDegraded` 透出。

### Changed

- **大厅展示全部会话（裁定 A）**：去掉 running-only 过滤，已停止/已退出/不可用会话以状态徽标呈现（用户需看到已停止会话才能回看/重启/清理）；运行中计数独立统计。
- **HostSummary 探测失败降级（P2-B，不动 wire）**：`GET /api/remote/v1/host/summary` provider 失败时降级返回保守摘要（全 CLI 不可启动、`serverVersion: "unknown"`）而非 503 阻断整个 v1 读面；降级方向保持失败关闭（探测不到绝不报可启动）；配对链路仍 503 fail-closed（有测试锁死）。

### Removed

- **移动端三死页与 legacy 通道清退（P2-A）**：Dashboard/Providers/Settings（Bearer+loopback 必死页）下线重定向到引导页；TerminalPage（2576 行，依赖已断供的 legacy `/ws/terminal`）与 `mobile/src/api/`（Bearer client/旧 WS）物理删除；Settings 轻量化为 v1 契约驱动的引导页。

### Fixed

- **e2e 遗留失败全量收复（P2-C/P2-D）**：HEAD 基线 44 条遗留失败清零（最终 285 绿/0 失败/1 条件跳过）——sessions-pg02 五用例夹具迁移到两步启动器、真链组夹具对齐、a11y 双契约（44px 触控/窄视口几何）修复；KeyTray 按钮提升至 44×44 触控标准、托盘与 Composer 行改 wrap 布局，窄视口不横向溢出。
- **观察态降级用例间歇抖动**：全量并行负载下 xterm 动态 import 挂载链晚于首个 flushPromises——断言改 `vi.waitFor` 轮询（连续 4 轮 611/611 稳定）。

## [1.3.65] - 2026-09-05

### Fixed

- **思考档位下拉只显示两档（thinkingLevelMap 键 ≠ pi 支持集）**：原 `extractThinkingLevels` 只取 thinkingLevelMap 键——gpt-5.6 系列 map 只有 xhigh/minimal 两键，下拉只显示两档；而 pi 运行时语义是「标准档（off/minimal/low/medium/high）默认支持 + xhigh/max 需显式映射」（clampThinkingLevel）。抽取函数复刻 pi `getSupportedThinkingLevels` 语义（reasoning=false 仅 off；标准档缺键默认支持；xhigh/max 缺键不支持；null 显式排除；
- **契约文件 modelPatches 合并**：amagi-pi 对基础模型的档位补全（如 gpt-5.6 补 max→xhigh 别名）经 modelPatches 下发，codebox 整体替换 thinkingLevelMap 后重算档位集。

## [1.3.64] - 2026-09-05

### Fixed

- **Provider Center 下拉目录看不到 amagi-pi 前线模型（如 gpt-6-astra）**：amagi-pi 在 pi.dev 官方目录未收录时经 refreshModels 运行时注入的新模型不落盘 models-store.json，静态目录与 pi 运行时目录脱节。新增合并 amagi-pi 前线契约文件（`~/.pi/agent/amagi/data/codex-frontline.json`，生效时落盘/官方收录后退位删除）：`GetPiModelCatalog` 宽容合并（同 id 已存在则官方优先跳过；文件缺失/坏 JSON 静默）；provider 不在目录时补 builtin 条目。测试：frontline_contract_test.go（合并去重/负例）。
- **models.json 缺失时内置目录整体丢失（既有缺陷）**：`GetPiModelCatalog` 两处提前返回（文件不存在 / 无 providers 键）跳过 builtin 合并——纯 OAuth 用户（无 models.json）下拉里看不到 openai-codex 等内置 provider。改为空 providers 继续，builtin（models-store.json）与前线契约照常合并。
- 修复 `mergeFrontlineContract` range 值副本修改不回写的 Go 坑（索引取址）。

## [1.3.63] - 2026-09-03

### Added

- **终端快捷功能支持工作路径快速输入**：终端工具栏新增数据驱动的快捷功能菜单，支持目录树多选并组装工作路径文本写入终端（目录级选中可直接插入工作路径）；终端引擎新增 `insertTextToTerminal` 方法，感知 bracketed paste 模式自动包裹多行避免提前执行。
- **路径服务新增 `ListDirectories` 接口**：单层子目录只读遍历（仅目录、跳过 `.` 开头、大小写不敏感排序、上限 500 条超限截断返回 `truncated`），root 为空回退用户主目录，文件系统根的 parent 为 `null`；配套前端 api 包装层、目录选择弹窗（`PathPickerDialog`）与模型层（`pathPickerModel`）单测覆盖。
- **多款模型定价种子补全**：用量统计扩充 Claude 5 / GPT-5.4 / DeepSeek V4 / Kimi K3 等模型官方单价种子，并在启动时重算历史成本。
- **版本依赖同步**：frontend 1.3.50 → 1.3.57，同步更新 WSL 搜索工具与路径服务 Wails 绑定定义。

## [1.3.62] - 2026-08-31

### Changed

- **Pi amagi 并发限制行键支持目录下拉选择与自定义切换**：providers/models 行键从纯文本输入改为标准下拉单选（候选项 = 模型目录 ∪ 已配置 agent 模型 provider/spec ∪ 已配置并发键，去重 localeCompare 稳定排序），支持「＋ 自定义服务商/模型…」入口与「从列表选择」双模平滑切换；行键重命名、行级稳定渲染 ID 与自定义标记联动。
- **并发限制输入与保存收口逻辑抽取为纯函数模块**：新增 `frontend/src/components/provider/piConcurrency.ts`，`normalizeLimitInput` 统一归一化 `number|string|null|undefined` 输入（编辑中间态安全保留、不抛 TypeError、不删键不删行），`cleanConcurrencyConfig` 集中收口保存契约（空值剔除、正整数转换、空对象修剪、顶层 `concurrency` 删除），`buildProviderDropdownOptions`/`buildModelDropdownOptions` 构建下拉选项集合；配套新增 10 个单元测试用例，输入退格清空不再丢行失焦。

## [1.3.61] - 2026-08-31

### Added

- **Pi amagi 配置支持并发限制面板**：Pi amagi 配置新增 `concurrency` 可视化编辑与快捷补全，执行 CLI 前自动确保 agent 根目录存在；`agentProfile`/`provider`/`remote`/`wslsetup` 前端 API 与类型随绑定同步适配，配套 `useModelCatalog` 单测。
- **用量统计图表卡片合并**：用量页将趋势、模型占比、供应商占比与用量分布聚合为单卡片，支持分段控制器平滑切换；供应商对比与模型 Token 分布统一重构为环形图呈现，移除柱状图冗余依赖并优化空间占用。
- **终端会话优先网页平面**：pi 会话且 Web 插件可用时默认优先切至网页平面，支持显式切回终端后的防打扰锁定；完善组件挂载与路由激活守卫，后台或非活动会话不触发平面抢占。

### Fixed

- **多模块并发与资源生命周期加固**：envcheck 引入 `probeMu` 互斥锁保护 npm/python 运行时可用性探测缓存，消除并发检测数据竞争；修复已删除会话在 `TrackTitle` 中因空状态继续轮询导致的 goroutine 与磁盘 IO 泄漏；日趋势查询按币种独立汇总防止成本混加，模型价格 Upsert 与快照导入统一归一化 Pattern；修复 macOS PTY 尺寸读取竞态、自动更新解压后即时清理临时安装包、Codex 插件防御空白命令 panic、FrameBatcher 取消调度泄漏、跨数据块 CRLF 累加解析与 QR 扫描器卸载竞态。

## [1.3.60] - 2026-08-31

### Added

- **环境检测新增 WSL 搜索工具检测与一键安装**：环境检测体系覆盖 WSL distro 内 fd/fdfind/ripgrep 缺失场景（pi 会话在 `PI_OFFLINE=1` 注入下不会自下载搜索工具）。Windows + 可用 distro 时探测 distro 内工具状态（包级缓存，CheckAll 的 pi 共享一次探测），缺失产出 warning issue 并提供 `install_wsl_search_tools` 一键方案：root apt 安装 `fd-find ripgrep`，安装前后双重缓存失效（安装前刷新 stale 快照、安装后复检读到新状态）+ 安装后验证探测，失败结构化报错并给手动兜底命令；无可用 distro 时回落原生侧 PATH 与 agent bin 检测（winget 指引），两侧互斥、WSL 优先。前端环境检测页新增「安装搜索工具」入口与 root 确认弹窗。

## [1.3.59] - 2026-08-31

### Added

- **设置页支持开关全局设备显式代理（仅 Windows）**：新增 `App.GetSystemProxyStatus`/`App.SetSystemProxyEnabled` 与 `settings.Service.GetSystemProxyEndpoint`/`SetSystemProxyEndpoint` 绑定；`internal/platform` 新增 system proxy 写入门面（开启写 `ProxyServer`+`ProxyEnable=1` 并在 `ProxyOverride` 缺失时补默认回环绕行、关闭仅摘 `ProxyEnable=0` 保留地址、写入后广播 WinINet 刷新），端点持久化到 `settings.json`（默认 `127.0.0.1:5800`），状态卡片含 TCP+HTTP 双探测可达性提示；macOS/Linux 由 `systemProxyControlSupported` 能力门控隐藏。

### Fixed

- 交互式 PTY 会话不受影响。
- 剥离携带 Windows 盘符路径值的 `PI_*` 环境变量，避免 WSLENV 转发后在 Linux 侧成为非法路径；WSL 内 fd/ripgrep 缺失时按进程一次探测并 WARN 给出 apt 安装引导。
- **修复主应用运行时 `wails build` 不更新前端绑定**：`main.go` 的单实例互斥会把 wails 以 `-tags bindings` 构建的绑定生成进程静默 `os.Exit(0)`，导致 `frontend/wailsjs` 停滞（新绑定方法在前端 TS2305 缺失）；bindings 模式现在跳过互斥检查。

## [1.3.58] - 2026-08-30

### Added

- **WSL 会话体验护栏**：wslsetup 安装守卫升级精确整行匹配（脏 PATH 快照不再骗过守卫）并新增生效性校验（登录 shell 探测命中须前缀 `~/.npm-global/bin`，AlreadyOK 路径自动修复脏快照）；envcheck 新增混合架构预警（WSL 内 `command -v` 命中 `/mnt/*` 时提示将运行 Windows 侧 CLI，前端徽标展示）；WSL 会话 `--cd` 至 DrvFS 工作目录时记录 I/O 性能提示；用户文档新增「何时选择 Windows 原生 Shell 会话」与「工作目录选型：DrvFS 与 ext4」两节。
- **平台默认 Shell 与启动配置透传**：设置种子按平台区分（Windows=`wsl`、macOS=`zsh`，避免 macOS 持久化不可解析值）；SetDashboardDefaults 原样透传 pi 启动模式与 Shell，不再清空会话设置页选值。

### Fixed

- `CodexHomeDir` 回退优先取传入 env 的 HOME/USERPROFILE（原实现读本进程环境，Windows 上无视传入的 HOME，致回退目录错误）。

### 工程

- `.gitattributes` 行尾契约（LF 基线 + `.bat/.cmd/.ps1` CRLF + 二进制标记）：根治 Windows git（autocrlf=true）与 WSL git 对同一工作区的行尾判定分裂。

## [1.3.57] - 2026-08-26

### Added

- **Pi 会话与远程端点选择面支持 Anthropic 同步预设**：`ConfigService.ResolvePiPresetKey` 统一按 OpenAI 优先、Anthropic `harness_sync` 兜底解析预设；`LaunchPlanner` 识别 Anthropic 桶同步预设并提取参数；远程客户端启动设置（`buildRemoteLaunchSettings`）与 Meta 端点将带同步标记的预设及对应 Provider 纳入可选列表；前端会话设置页支持在 Pi 下选择此类预设。

## [1.3.56] - 2026-08-26

### Added

- **Anthropic 预设选择性同步至 CLI 独立配置**：TerminalPreset 与合并视图新增 `harness_sync` 标记；`ManagedPresetModels` 支持 Anthropic 桶按标记 opt-in 补录预设及档位模型；标记预设在请求桶后序执行收集，同名模型参数与视觉能力后序覆盖；预设弹窗在 Anthropic 格式下提供 CLI 同步开关并在列表展示标记；补齐 HarnessSync 补录、参数传递与 Pi 托管配置生成测试。

## [1.3.55] - 2026-08-24

### Fixed

- **视觉模型导出收录回归手动标记并支持跨桶去重**：视觉导出文件（`~/.agents/amagi-media-models.json`）改回仅收录显式勾选 Vision/Video 的预设，`capabilities` 与手动标记精确对齐，解耦自动推断与探测扩充；探测结论仅驱动 pi 托管条目 `input` 声明与前端探测提示，有定论后不再改写视觉导出文件；导出时引入跨桶 ID 去重（同名预设优先采用 openai 桶条目）；视觉导出契约同步演进至 v1.4。

## [1.3.54] - 2026-08-24

### Fixed

- **多模态配置推断与探测缓存完善**：Pi 模型配置（`pi_config.go`）对未命中 presetModels 的裸启/legacy 预设模型以内置知识库推断兜底多模态声明，避免被下游守卫误判为纯文本；`ModalityProbeKey` 实行双侧规范化（trim + 剥前缀 + 小写），保证写入与查询侧稳定命中同一键；补充多模态缓存双侧命中与 Pi 兜底单测，并严格冻结 `ConfigService` 注入与回写方法清单（`bind_manifest_test`）。

## [1.3.53] - 2026-08-24

### Added

- **模型多模态能力自动发现**：新增 `internal/config/modalities.go` 内置主流模型族能力知识库（`InferModelModalities`，按 model id 离线推断图片/视频理解能力，保守收录、未知族不猜测）。pi 托管模型条目对被标记或推断为多模态的模型主动声明 `input=["text","image"]`，修复下游（amagi-pi 守卫）按默认 `["text"]` 误判多模态模型不支持图片输入的问题（实战：amagi-kimi/k3 被误拦 read 图片）；媒体模型导出（`~/.agents/amagi-media-models.json`）收录规则由仅手动标记扩展为「手动标记 ∪ 自动发现」，capabilities 取并集（契约 docs/vision-export-contract.md v1.1）。预设的识图/识视频开关保留为覆盖项，前端无变更。
- **多模态能力实弹探测**：预设/服务商保存与配置加载后，对知识库未知的模型自动实弹探测（先读 `/models` 模态元数据，未决再发 1x1 PNG 最小图片请求分类响应；网络/鉴权/限流等环境故障一律未决不落缓存）。有定论结论持久化到 models.json 的 `modality_probe` 缓存并联动重导出/重同步，能力判定为「手动标记 ∪ 探测缓存 ∪ 静态知识库」三层并集（契约 v1.2）。
- **设备端知识库学习层与手动探测按钮**：探测结论按模型 id 回写 `~/.agents/amagi-modalities.json`（跨 provider 泛化、含否定结论、原子写 0600），推断时学习层实证优先于内置规则表，形成自学习闭环（契约 v1.3）；预设弹窗「视觉能力」区新增「实弹探测」按钮（Wails `ProbeModelModalityNow`），用户可主动触发并即时看到结论，探测中/成功/未决状态行内展示。

## [1.3.52] - 2026-08-23

### Added

- **更新器专用 HTTP 客户端与网络代理支持**：更新服务统一替换 `DefaultClient` 为专用 `newUpdateHTTPClient` 实例，独立管理请求超时与传输层逻辑；引入 `httpproxy` 支持网络代理环境变量解析与转发配置（`golang.org/x/net` 提升为直接依赖并同步 vendor）；补充专用 HTTP 客户端及其网络代理配置相关单元测试。

## [1.3.51] - 2026-08-22

### Added

- **OpenAI 兼容端点自定义接口协议（wire_api）**：服务商 OpenAIFormat 新增 `wire_api` 字段，可显式指定 `chat` / `responses` 协议；URL 规范化支持剥离 `/responses` 后缀。Codex 启动参数与 config.toml 托管段透传 wire_api；前端服务商添加/编辑/详情页与远程配置面板新增接口协议切换与状态展示。

### Changed

- 终端 Git 提交面板重构为锚定浮层，会话详情弹窗同步清理。
- 架构下沉：根目录存储逻辑下沉至 `internal/cleanupstore`，平台差异收敛到 `internal/platform`；移除已废弃的 amagicode 内部 CLI 类型。
- 前端建立 vitest 单测体系，规范化测试文件与产物结构，清理历史备份文件。
- 架构设计、API 参考与用户运维文档全面同步至 1.3.50 状态。

## [1.3.50] - 2026-08-22

### Added

- **终端 AI 辅助 Git 提交/推送**：终端视图新增 Git 面板——仓库状态展示、分支切换、AI 总结变更生成提交信息、提交与推送，面向会话工作区一键完成；全部 git 操作经 `exec.CommandContext("git", ...)` 参数独立传递，杜绝 shell 注入。
- AI 提交总结模型可在设置页从已有终端预设中选择（`CommitSummaryPreset`，格式 `provider/preset名`，未设置时引导前往设置页）；API key 经注入 resolver 从 Keychain 解析，gitassist 包不直接依赖 secrets 包。

## [1.3.49] - 2026-08-22

### Added

- **视觉模型标记与导出**：TerminalPreset 新增 `vision` / `video` 能力标记与 `vision_priority` 优先级（契约 `docs/vision-export-contract.md` §1），Preset 编辑对话框与列表同步展示标记入口；标记独立于 preset 所在桶，anthropic 桶与 openai 桶均可标记。
- 懒导出 `~/.agents/amagi-media-models.json`（契约 §2）：preset/provider 增删与启动配置加载后幂等全量重导出，供 amagi-media-understanding 等识图/识视频 skill 消费；API key 经注入的 resolver 从 Keychain 解析（config 包不依赖 secrets 包），文件权限 0600，导出路径可被 `AMAGI_MEDIA_MODELS_PATH` 覆盖；无标记 preset 时写空 `models: []`，区分「未配置」与「文件缺失」。

## [1.3.48] - 2026-08-22

### Added

- **桌面端互联（远程客户端角色）**：任意安装本应用的桌面机可作为操作台连接另一台正在运行的 CodeBox（宿主）——顶栏主机切换器（本机↔已登记主机，Cmd/Ctrl+Shift+H）、配对向导（探活→宿主摘要→输码→完成）、主机登记簿（凭据仅存本机 Keychain，不落盘不上传）。
- 远程会话管理：列表/启动（Claude Code、OpenCode、Codex、Pi 五类 CLI）/停止/重启/删除；远程终端（attach、输入、resize、历史回填、断线自动重连，输入幂等 exactly-once）。
- 控制权仲裁呈现：none/you/other/desktop 四态徽标与 acquire/release 操作；被宿主桌面接管时自动降级只读（横幅+输入锁+零丢失），恢复后一键取回；设备被撤销时 fail-closed 下线并引导重新配对。
- 远程配置管理（过渡接口）：远程模式下 Provider 中心与设置页读写远端；宿主侧访问令牌仅存 Keychain；密钥字段全程掩码不可展开，占位值上行自动剔除，明文密钥在本地拦截（双层防线）。
- 宿主端修复：生产装配下 v1 WebSocket 输入/resize 写入端口未接线（静默丢弃）问题修复——`appSessionRaw` 补齐 `PTYRawPort` 并委托既有 PTY 适配器，移动端 v1 终端同步受益。
- 客户端网络韧性：WS 读超时+ping/pong 半开检测、指数退避重连、诊断日志接入应用日志（不含凭据与终端字节）。
- WSL CLI 安装支持 Pi：`cliPackages` 增加 `@earendil-works/pi-coding-agent`，状态面板与前端显示名同步支持（Pi 安装进 WSL 后与 Claude Code/OpenCode/Codex 一致地探测与安装）。
- Pi 装入 WSL 时自动播种配置：首次安装后将 Windows 侧 `~/.pi/agent`（providers/auth/models 与 amagi 资产）种子到发行版内，会话历史与备份不入内；WSL 本地已有 `.pi/agent` 时不覆盖，失败仅记录日志不影响安装。

### Fixed

- WSL 内 Node 底线从 20 升至 22（22.19）：pi 的 undici 8.x 依赖需要 Node ≥22.19（`worker_threads.markAsUncloneable` 自 22.13 引入），旧逻辑安装 Node 20 会让 pi 在模块加载即崩溃；现探测原生 Node 版本，低于底线时经 NodeSource 升级到 Node 22。
- npm 用户前缀 PATH 同时写入 `~/.profile`：Ubuntu 的 `.bashrc` 对非交互登录 shell（`bash -lc`）提前返回，仅写 `.bashrc` 时 `bash -lc pi` 会解析到 `/mnt/c` 泄漏的 Windows shim；`.profile` 兜底保证登录 shell 优先解析 `~/.npm-global/bin`。
- 仓库 `.node-version` 从 20.19.0 升至 22.23.2：配合 fnm `--use-on-cd`，项目目录内的终端不再被钉在低于 pi 依赖要求的 Node 20 上。

## [1.3.47] - 2026-08-21

### Added

- Windows 终端默认切到 WSL（`wsl.exe` 作为一等 shell）：`DefaultShellKey` 默认值改为 wsl，探测已安装发行版（排除 docker-desktop），无可用发行版时回退 pwsh/cmd；CLI 在 WSL 内按裸名解析，注入密钥经 `WSLENV` 转发；构建 `wsl.exe -d <distro> --cd <win> -- bash -lic "<payload>"` 双层引号；Windows 脚本包装器（.cmd/.ps1）内联路径保留在 Windows shell 侧。
- WSL CLI 安装（`internal/wslsetup`）：探测发行版与原生 Node，`npm i -g` 托管 CLI；App 绑定 `GetWSLCLIStatus` / `InstallCLIToWSL`；前端 `WSLCLISettings` 面板挂载在环境检查页下（WSL 不可用时自动隐藏）。
- WSL 发行版架构版本（WSL1/WSL2）标注：`WSLDistroVersions` 探测 `wsl.exe -l -v`（UTF-16 解码复用、带缓存），解析 `* default` 标记、带空格发行版名与表头；探测失败返回空 map（老版本 wsl.exe 无 -v 支持）；前端在发行版名旁显示 WSL2/WSL1 徽章。
- 附带修复本次功能提交引入的 gofmt 格式问题（wslsetup 4 个文件）。

## [1.3.46] - 2026-08-21

### Added

- Provider Center 顶部新增 `AgentProfileQuickSwitch` 快捷切换挂件：可即时查看当前激活的 Agent 配置档、下拉一键切换已保存配置档、快捷快照当前 live 配置或跳转设置页。
- Provider Center 顶层导航层级重整：顶层拆分为「模型提供商」、「格式预设」与「CLI 专属配置」三个主 Tab，彻底分离跨 CLI 公共格式（Anthropic/OpenAI）与专属配置文件（OpenCode/Pi）。

### Fixed

- 皮肤模式浮层与下拉菜单实色防护：为所有下拉菜单、选项列表、浮动 Popover 与右键菜单强制注入实色纯白底色（`#FFFFFF`），彻底防止在调高透明度与面板混色时与底层背景图/内容重叠导致文字不可读。

## [1.3.45] - 2026-08-20

### Added

- Agent 配置档（v1.3.44 的 `internal/agentprofile`）补全前端界面：设置页新增「Agent 配置档」子页（`AgentProfileSettings`）——从当前配置快照为档、配置档列表（查看/应用/删除）、应用前自动备份 live 文件为 `.bak-时间戳`；侧栏设置项与路由接入。配套 `frontend/src/api/agentProfile.ts` API 封装（数据量小不引入 store）。docs/api.md 记录接口。
- 留空表示不管理该侧），快照/应用/备份逻辑同步，测试补全 YAML 路径覆盖。

## [1.3.44] - 2026-08-20

### Added

- 服务接入 Wails 绑定（AgentProfiles）并附 15 个封闭式测试（含原子写入与 0600 权限断言）。

## [1.3.43] - 2026-08-20

### Chore

- 版本维护发布（无代码变更）：同步 wails.json / package.json / 锁文件 / README 徽章 / md5 至 1.3.43。

## [1.3.42] - 2026-08-20

### Chore

- 版本维护发布（无代码变更）：同步 wails.json / package.json / 锁文件 / README 徽章 / md5 至 1.3.42。

## [1.3.41] - 2026-08-20

### Chore

- 版本维护发布（无代码变更）：同步 wails.json / package.json / 锁文件 / README 徽章 / md5 至 1.3.41。

## [1.3.40] - 2026-08-19

### Fixed

- 修复 Pi 启动时漏注统一同步写入的同 provider 其他预设模型的问题：启动写入是托管条目（`amagi-<name>`）的整体替换语义，此前 BuildPiModelsConfig/BuildAgyModelsConfig 只收集旧版 `provider.Presets` + DefaultModel，终端公共预设桶（openai 桶，pi 消费）里的同 provider 预设模型会被挤掉。重构模型注册收集：新增 `ManagedPresetModels` 统一派生（DefaultModel → 旧版 provider.Presets → 指定 terminal 桶 preset，后源覆盖前源同 id），按 model id 排序输出确定；`buildManagedModelsConfig` 改为单次把整个 models 列表交给 builder（每个模型保留各自 Parameters，替代此前 per-model 构建再 first-seen 合并）；pi 启动路径传 openai 公共预设桶的预设模型，`buildManagedModelEntries` 追加顺序为启动模型（权威）→ presetModels → 旧版 Presets → DefaultModel 兜底。裸参数继承逻辑同样先查 openai 桶 presetModels 再查旧版 Presets。

## [1.3.39] - 2026-08-19

### Fixed

- 修复 Pi 裸参数启动（default_model 直启 / 请求未带 parameters）时模型参数被剥掉的问题：v1.3.37 的多模型注册中，启动模型以零参数优先注册（同 id 去重先到先得），会把同 id 预设的 contextWindow/maxTokens/reasoning 全部剥掉——实战 glm-5.3 被裸注册后 reasoning 丢失、maxTokens 缺省回落服务端 16384，推理吃光输出预算导致 `stopReason=length` 零正文截断。修复：零值参数时回退继承同 Model 预设的 Parameters（preset 键序保证挑选确定），显式传入的参数仍优先。

## [1.3.38] - 2026-08-18

### Fixed

- 修复皮肤功能在 GPU 不可用 WebView（Windows GPU 黑名单/RDP/虚拟机常见）上拖垮终端打字回显与整体操作响应的问题：皮肤层此前对全窗背景逐帧应用 CSS `filter: blur()` + 透明根 + 全窗蒙版合成，软件光栅下每帧成本数百毫秒。新增 `skinBake` 预烘焙引擎——调参时一次性把模糊与调光烘焙进位图（`createImageBitmap` 异步解码 → 低分辨率离屏 canvas 最长边 ≤1280 上 `filter: blur()` + dim 压暗 + scale 边缘补偿 → `toDataURL`），皮肤层运行期零 filter、零逐帧混合，仅剩一张普通背景图 + 极低成本纯色层；滑块拖动 500ms 防抖重烘焙、过程中先回落原图直显不卡 UI，烘焙完成后原子换图；烘焙失败（极老 WebView 无 filter/低内存）永久回退 CSS 直显模式（行为同旧版仍正确）。blur=0 快路径零 filter。

## [1.3.37] - 2026-08-18

### Fixed

- 修复 Pi 用某预设启动时其他预设模型被整体替换丢失的问题：`BuildPiModelsConfig`/`BuildAgyModelsConfig` 此前只注册启动选中的单个模型，同 provider 其余预设的模型会被后续启动覆盖掉；改为注册整个托管模型列表——启动选中的模型排首位且参数以本次传入为准，其余预设按键序注册（各带自己的 Parameters），DefaultModel 未被覆盖时以零参数兜底，按模型 id 去重保证同 provider 多预设引用同一模型只注册一次（先注册者参数优先、输出确定，models.json/yml 幂等可比）。提取共享的 `buildManagedModelEntries`/`buildManagedModelEntry`/`appendManagedModelEntry`，pi 两端同构。

## [1.3.36] - 2026-08-18

### Fixed

- 增强系统代理环境变量注入：NO_PROXY 自动同步系统代理例外列表（macOS `ExceptionsList` / Windows `ProxyOverride`），保证系统设置里配置了直连例外的内网域名与服务在 CLI 会话中同样绕开代理，避免终端被注入代理后报 503 / ECONNRESET；
- Windows 代理探测增强：`detectSystemProxy` 支持分协议格式解析（如 `http=host:port;https=host:port`），过滤 `<local>` 控制标记，并准确提取 `ProxyOverride` 例外条目合并至 NO_PROXY。

## [1.3.35] - 2026-08-18

### Fixed

- 修复 Windows 内嵌 pi 会话 WebUI 探测始终无法采纳的问题：Windows 下内嵌 pi 走 BootstrapShellAttach（ConPTY 只起 shell，pi 命令经输入流注入），PTY pid 是 shell pid 而非 node pid，pid 等值校验在该架构下必然失配，探测被 `validateAdoption` 拒绝。修订采纳强校验为「token 即身份」：token 探测（token 非空且得到 200）时豁免 pid 校验——注入的 `AMAGI_WEBUI_TOKEN` 是壳与扩展间的共享密钥，`/api/info` 受 capability 保护（错误 token → 401/403 不可达），携正确 token 的 200 已证明服务归属；注册表回退扫描 token 相等也入围（条目 pid 是 node pid 与 tracker 的 shell pid 必然失配）。token 为空（legacy/独立终端未注入）时维持 pid 防线不变（防端口被其他进程复用）。附带修复 webui 包 gofmt 格式问题。

## [1.3.34] - 2026-08-18

### Fixed

- 修复 Windows 启动会话报 `conpty start: Failed to create console process: The directory name is invalid` 的问题：workDir 全链路此前只在空值时回退默认目录，非空值从不校验，陈旧默认目录、笔误、带引号路径会直穿到 CreateProcessW 的 lpCurrentDirectory 导致进程创建失败（ERROR_DIRECTORY 267）。新增 `launch_workdir.go` 单一校验/回退 choke point，全部 `Launch*` 入口（ClaudeCode/Codex/Pi/OpenCode）统一接入：requested 先 Clean+Abs 归一化，候选链 requested → defaultPath → 用户 Home 逐个 Stat 校验（存在且是目录），回退发生记 Warn（含原始路径/原因/回退目标），全部候选无效才报错。

### Added

- 导出为尽力而为语义——文件不存在静默跳过（不导出空骨架）、读取失败或内容非法记 Warn 跳过单个字段不阻断整体导出；导入时存在的 section 按整体替换语义写入目标设备（与 codebox 托管的 provider 配置共存），缺失 section（含旧版 v2 导出文件）自动跳过、行为不变。内容含明文凭据（pi auth token、内联 apiKey），与顶层 provider api_key 明文导出语义一致。附 292 行封闭式测试。
- 皮肤新增「前景文字加深」（`SkinSettings.TextBoost`，默认 0=不增强，0-100）：三级前景文字 token（label/secondary/tertiary）按强度向 black `color-mix`，并为设置页行标签、侧栏会话标题、导航项叠同强度淡色 text-shadow 底衬，保证任意背景图下文字可读；0 档移除变量整组声明失效回退原色（0 档=现状）。与 dim（背景蒙版）、opacity（面板本体）三者独立解耦。

## [1.3.33] - 2026-08-18

### Added

- 皮肤功能新增「内容不透明度」档位（`SkinSettings.Opacity`，默认 70，0-100 与 dim 解耦）：dim 调背景蒙版层，opacity 调内容面板（窗口/侧栏/卡片等）本体——窗口面 token 改以 `color-mix` 按 `--skin-panel-alpha` 混合 transparent，皮肤层经面板半透明透出；0 档可读性由 0.12 下限 + dim 蒙层保底。老 settings.json 无 skin 键时整体回落默认（dim=35、opacity=70）；含 skin 键但缺 opacity 子键时读入 0（合法档位不回填，前端滑块即时调整）。
- Web 平面透皮：皮肤模式下 Web 平面激活时宿主底转透明（`html[data-skin='on'] .term-body.web-active` 与 `WebPlaneHost` 宿主/iframe 透明），皮肤层经 webui 内嵌页（body 透明）一路透出；`WebPlaneHost` 加载期/错误态与 ended badge 用 `backdrop-filter` 压花保证文字对比度。
- 外观设置页新增内容不透明度滑块；`--skin-panel-alpha` CSS 变量注入与 watch 同步（App.vue）。

## [1.3.32] - 2026-08-17

### Added

- 新增本地图片皮肤（壁纸）功能：
  - 后端 `internal/skins`：皮肤图片库位于 `~/.amagi-codebox/skins/`，导入即拷贝为随机 hex id（源文件不受影响），仅接受 png/jpeg/webp（魔数校验防改后缀，≤20MB），尺寸解析 png/jpeg 用 `DecodeConfig` 只读头部（webp 记 0）；通过 Wails assetserver 自定义 Handler 以 `/skins/<file>` 只读访问（不提供目录列表）。导入（ImportSkinImage）是唯一写入口。
  - 设置层：`SkinSettings`（enabled / imageId / dim 0-100 默认 35 / blur 0-40）持久化到 settings.json，clamp 越界值、零值回落默认。
  - 前端：设置页新增「外观」子页（`AppearanceSettings`）——缩略图网格、导入（原生文件对话框）、删除、启用/关闭、调光与模糊滑杆；`skin` store 启动加载并 watch 同步 `--skin-image/--skin-dim/--skin-blur` CSS 变量与 `html[data-skin]`，保存即时生效无需刷新；`App.vue` 挂载 `.skin-layer`（cover 背景 + 可调模糊）与 `.skin-dim`（调光蒙版，保底 0.35 防过亮），窗口面 token 转半透明让背景透出，终端区域不透明不受影响。
  - 绑定与文档：`Skins` 服务接入 bind 列表与 Startup（SetContext 后才能弹原生对话框）；docs/api.md 记录新接口。

## [1.3.31] - 2026-08-17

### Fixed

- 修复 pi WebUI 在 TUI 内执行 `/resume`、`/new`、fork、reload 后失联的问题：这些操作在同进程内切换会话，sessionId 必变而 pid 不变，原粘性校验把 sessionId 变化当作身份漂移拒绝采纳。后端粘性键放宽为 pid——注册表回退扫描 pid 一致也入围，`validateAdoption` 粘性复核 sessionId 失配不构成拒绝（pid 失配仍拒绝，端口被其他 pi 进程复用的防线不变），`adoptLocked` 跟随更新 piSessionID 并记「webui 会话切换」日志。
- available 后的保活探测遇瞬时 503（会话切换/服务重建窗口的 ready=false，pid 已校验确属目标进程）不再降级——unavailable/ended 只由持续不可达（failStreak）或会话退出（Invalidate）决定。
- 前端探测轮询：available 由终态改为低频保活（800ms 探测节奏 → 3000ms），跟随会话切换导致的 url 演进；TerminalView 监听 webuiStatus.url 变化同步刷新 webUrl（老扩展端口漂移场景），URL 未变时的强制 reload 仍由 WebPlaneHost 既有机制接管。

## [1.3.30] - 2026-08-16

### Fixed

- 修复 Dropdown 下拉菜单被祖先容器裁剪的问题：菜单改为 Teleport 到 document.body + `position:fixed`（left/top/bottom/width/max-height 由 JS 内联注入），彻底脱离 AppShell 主滚动容器 `overflow:auto` / 壳层 `overflow:hidden` 的裁剪——此前列表尾部行的菜单会被裁掉。
- 下拉菜单空间自适应：视口下方空间不足（< 320px 上限）且上方更宽裕时自动向上翻转（独立 `dropdown-fade-up` 过渡方向）；maxHeight 按可用空间钳制；宽度保底 140px 并向视口内钳制。
- 滚动/缩放行为：菜单打开期间监听 scroll（capture，覆盖 AppShell 内层 overflow 容器）与 resize 实时重定位；触发器滚出视口时直接关闭菜单。
- z-index 层级：菜单 2000（高于 Dialog 1000，对话框内下拉不再被遮挡），低于 SessionDetailModal(3000)/Toast(9999)/TerminalContextMenu(10000)；外点关闭判定覆盖 teleport 后的触发器 root + 菜单元素；`prefers-reduced-motion` 下禁用过渡。

## [1.3.29] - 2026-08-16

### Chore

- 版本维护发布（无代码变更）：同步 wails.json / package.json / 锁文件 / README 徽章 / md5 至 1.3.29。

## [1.3.28] - 2026-08-16

### Docs

- 新增 AI CLI 本地 Web UI 能力调研文档（agent-outputs/webui-research.md）：梳理 OpenCode（`opencode web` / `opencode serve`，含鉴权与关键端点）、OpenAI Codex CLI（无本地 Web UI，仅有实验性 `app-server`）等 CLI 的本地 Web 平面现状，作为 webui 壳集成（v1.3.27）后续迭代的参考资料。

## [1.3.27] - 2026-08-16

### Added

- Pi 会话 WebUI 壳集成（TUI/Web 双平面）：
  - 后端 `internal/webui`：端口分配 + env 注入、探测状态机（PID/sessionId/port 强校验、注册表目录式回退 + 陈旧淘汰、ended 终态栅栏、锁外 IO）、capability token 注入与 fragment URL；新增 `WebUI` 绑定服务。
  - 前端：Segmented 切换（仅 pi + available 时显示）、`WebPlaneHost` iframe（`sandbox=allow-scripts allow-forms`）、sessionId 隔离、探测单飞轮询、迟到结果丢弃。
  - 生命周期：`RemoveSession`/批量清理/adapter 路径的 tracker 清理。
  - 测试：`internal/webui` 14 用例（`-race` 通过）+ terminal e2e a11y 断言；三态真实 E2E 全过（A-1/A-2/A-4/M2）。

## [1.3.26] - 2026-08-15

### Fixed

- Pi 插件登记匹配逻辑统一化：把 v1.3.25 在 `SwitchPackageSource` 里做的双向归一匹配（面板 local 源绝对形态 ⇄ settings 相对形态）提取为通用的 `findRegistered`/`containsSource`，并推广到全部登记型操作——`GetPackageDetails`、`RemovePackage`（未登记时不再提前报错，透传原值让 CLI 报错）、`UpdatePackage`（改用 settings 原始登记串调 CLI，消除 cwd 失配路径）。local 源在各操作间行为一致，不再只有 switch 一条路径做过归一化。

## [1.3.25] - 2026-08-15

### Fixed

- 修复 Pi 插件 local 源在 remove/switch 时报「No matching package found」的问题：pi 的包匹配 key 对 local 源输入侧按 `process.cwd()` 解析相对路径、settings 侧按 agentDir 解析，GUI 进程 cwd（通常为 /）≠ agentDir 时面板回传 settings 原样字符串必失配。三处根治：
  - `executePiCommand` 统一以 `agentDir` 作为子进程工作目录，输入侧与 settings 侧同一解析基准；
  - `inspectPackage` 对 local 源的 Source 输出归一为绝对路径（相对形态按 agentDir 解析），面板 remove/switch 回传绝对路径稳匹配；ID 保留 settings 原始字符串供精确登记定位；
  - `SwitchPackageSource` 登记匹配改为双向归一（settings 相对形态 ⇄ 面板绝对形态），切换前回写 settings 原始字符串。

## [1.3.24] - 2026-08-15

### Added

- Pi 插件新增包源切换（git ⇄ npm ⇄ 本地路径）：后端新增 `SwitchPackageSource`——旧源在 settings.json 登记后原子执行 remove（实体保留）→ install 新源，失败自动回滚重装旧源；新源已登记时拒绝操作（避免双引用并发加载冲突，2026-08-15 实战踩坑），同源直通；前端 Pi 插件面板新增源切换入口。

## [1.3.23] - 2026-08-15

### Fixed

- 修复 Pi 预设 `reasoning_effort` 静默失效的问题：`BuildPiModelsConfig`/`BuildAgyModelsConfig` 原来只在 `thinking.type == "enabled"` 时才写 `reasoning: true`，而 `reasoning_effort` 单独出现（无 thinking.type）时模型未声明 reasoning，pi 侧 `clampThinkingLevel` 会把任何 `--thinking` 值钳回 off，导致预设 `reasoning_effort=max` 长期零推理运行（实战：glm/codecode 预设）；现 `reasoning_effort` 非空同样开启 reasoning 并开放 xhigh/max 扩展思考级别，与 thinking 开关同一语义。
- 修复终端偶发跳顶：xterm 6 虚拟滚动面在 renderer 维度抖动（DPR/fit/WKWebView 滚动条重排）时内部 ScrollState 钳制可能把 scrollTop 瞬时归 0 且 `_sync` 在 ydisp 未变时不恢复位置；新增滚动跳变 guard——区分用户主动滚动（滚轮/滚动条/翻页键）与非用户意图跳顶，后者发生时若此前视口贴底则自动滚回底部。

### Added

- macOS 终端 Option+key 支持：按 Option 组合的单字符键与 Backspace 转为 ESC 前缀序列转发给 PTY，使 pi/amagi 的 ⌥W 画板、⌥T 任务、⌥R 审查等 Alt 快捷键可用（此前 xterm 默认 macOptionIsMeta 关闭，Option 键会输入特殊字符而非真实 Alt 绑定）；箭头/组合键/Cmd/Ctrl 组合不受影响。

## [1.3.22] - 2026-08-15

### Added

- 价格表新增 glm-5.3 / glm-5.1 定价条目：官方 API 计价未公布前临时沿用 GLM-5.2 费率（input 2 / output 8 / cache-read 0.2 CNY per M，注释标注「临时价」，可在价格表 UI 编辑后自动重算）；`Load` 时对历史记录按新条目重算本地估算成本（GLM-5.3 与 GLM-5.1 各一批），OpenCode 供给的 `cost_provided` 记录保持不动。

### Changed

- Provider Center 预设页层级重构：原来五项并排拆为两组——「格式预设」（Anthropic/OpenAI）与「CLI 独立配置」（OpenCode/Pi），用组标签 + 分隔线区分层级；三 CLI 配置组件改为懒加载，视图 chunk 从 213KB 降到 40KB。

## [1.3.21] - 2026-08-15

### Fixed

- 修复配置保存的并发 map 迭代/写入竞态：`ConfigService.Save` 原来在读锁内取指针、释放锁后再无锁 scrub+marshal+写盘，与并发 `SaveProvider`/`SavePreset`（写锁内改写 `s.config.Models`）之间存在窗口，可能触发「concurrent map iteration and map write」进程崩溃或 race detector 告警；现改为全程持写锁走 `saveLocked`，行为不变。
- 修复「立即同步」结果归属错误：`SyncSessionUsage` 原为 `SyncAll()` 解锁后重读 `s.syncMeta`，在解锁/重加锁窗口内已等待同一把锁的后台轮次会先执行并覆盖 meta，导致前台额外阻塞一整轮（最长 10 分钟）且读到的是后台轮次的结果；改为持锁的 `syncAllLocked` 直接返回本轮 meta。
- 修复停止会话标题回填的性能问题：桌面端 2 秒轮询 session 列表时，`List()` 对无标题的 stopped claudecode 会话每次都会把 jsonl 重扫到 EOF；新增按 (mtime, size) 指纹的负结果缓存，文件未变时跳过重扫，追加写入会令缓存失效从而仍能检测到后补标题。
- 修复 terminal_preset 桥接的跨配置代次快照：`LaunchSession`/`LaunchOpenCode` 原为 `GetProvider` + `GetPresets` 两次独立加锁，之间并发改写会拼出混合快照；新增 `SnapshotProvider` 在单次读锁内返回 provider 与 Presets 的同代深快照（Presets 非 nil 副本，可直接注入桥接条目）。
- 修复外部清理存储（external_cleanup_store）`Reserve`/`Register`/`Complete` 等路径忽略 `applyEvent` 错误的问题：事件追加成功后内存态应用失败现在会正确返回错误，不再静默吞掉。

### Changed

- 前端 API 层统一错误处理语义：全部 `frontend/src/api/*` 模块改用共享的 `callApi` 包装器（以 `[api.<module>.<fn>]` 上下文打印日志后原样 rethrow），行为与直接调用 wails 绑定一致。
- 终端 WebGL 渲染器改为动态加载：`@xterm/addon-webgl` 从主 chunk 静态依赖拆出，仅非 macOS 且探测通过时按需 import，带 in-flight 去重与 context-loss 重试，失败回退 DOM renderer（对齐 mobile 动态 xterm 栈做法）。
- 移除前端 `element-plus` 依赖及样式覆写文件（`element-overrides.css`），按现有自绘组件风格收敛。
- Headroom 共享代理明确单租户语义：启动非 headroom ClaudeCode 会话时主动拆除 :8787 代理属于已文档化的设计决策，`Stop` 失败不再被吞掉而是记录警告日志。
- CI 新增 golangci-lint 门禁（v2.12.2，与本地 pinned 一致，跑在 matrix 两条腿上覆盖平台专属文件）；前端新增 eslint（10.x + eslint-plugin-vue + typescript-eslint）与 `check:bundle` 产物校验脚本。
- 清理已无调用方的历史代码：zhipu/minimax API Key 专用存取方法、Origin 解析中的未用字段与辅助函数（`pairEndpointHostOK`/`asciiHost` 等）、`checkSharedLease` 等。

## [1.3.20] - 2026-08-14

### Fixed

- 修复从 CodeBox 启动的 Pi 终端加载缓慢甚至一直无法加载完毕的问题（网络/代理抖动时的启动期挂起）：
  - 系统代理注入的健康探测从「TCP 端口可达」升级为「TCP + HTTP 级探测」——部分代理 App 异常时端口仍接受连接但不转发流量（活端口、死代理），旧探测会把会话全部流量打进死代理，导致 pi 启动期网络操作（pi.dev 模型目录刷新、版本检查）长时间挂起；现在此类代理不再被注入，会话回退直连。
  - Pi 会话默认注入 PI_OFFLINE=1（pi 官方语义：仅禁用启动期网络操作，不影响模型推理与 amagi MCP），使内嵌会话启动不再依赖最易抖动的网络点；用户在环境变量面板显式配置 PI_OFFLINE 时尊重其值。模型目录仍可通过 `pi update` 手动刷新。
- 附带说明：MCP 工具发现速度还取决于 amagi 的 MCP 路由（mcp.json/.agents/.mcp.json 中的服务器及其所需 API Key）。CodeBox 环境变量面板注入的密钥会让这些服务器真正启动（npx stdio 冷启动约 1-6 秒/个），这是普通终端（无密钥、服务器秒失败跳过）显得"秒开"的对照原因。

## [1.3.19] - 2026-08-14

### Fixed

- 修复带提供商启动 Pi 会话（含内嵌终端）即崩溃的问题：v1.3.13 的 provider sync 重构在 LaunchPiSession 中留下了未配对的 providerSyncMu.Unlock()，对未加锁互斥量解锁触发 Go fatal error（sync: unlock of unlocked mutex），进程直接退出。补回与 Codex 对称的 Lock()。
- 修复 LaunchCodexSession 持有 providerSyncMu 从不解锁的问题（同一重构引入）：Lock 后既无 Unlock 且存在持锁提前 return，一次 Codex 启动即永久占用互斥锁，导致后续 Pi 启动与配置保存全部死锁。改为闭包 + defer，所有路径（含校验失败返回）均正确解锁。

## [1.3.18] - 2026-08-14

### Added

- 与注册表重名时自定义条目优先。
- provider 下拉新增来源标注：已认证 ✓、内置目录「（内置）」（凭据由 CLI 自身管理）、未认证注册表「（未认证）」；openai-codex 的 OAuth 状态由 auth.json 正确识别为已认证。
- 附带封闭式回归测试：内置目录合并/重名覆盖/认证状态标注（builtin_catalog_test.go ×2）。

## [1.3.17] - 2026-08-14

### Added

- Pi 引擎新增「认证登录」子标签：可视化管理 auth.json 提供商凭据——API Key 条目密文可编辑（留空移除字段），OAuth 条目只读展示登录状态（accountId / 过期时间，token 不展示且保存时原样保留），未知类型与额外字段走递归可视化编辑；支持添加 API Key 认证并一键填入注册表中未认证的提供商名。
- 模型目录（pi）新增 hasAuth 认证状态标注：Agent 配置的 provider 下拉以「✓ /（未认证）」标明凭据状态，避免选到无凭据模型。pi 的凭据来源 = auth.json 条目或 models.json 内联 apiKey；
- 后端 piconfig 新增 auth.json 读写 API（校验 + 原子写入 0600），并附带封闭式回归测试（auth_config_test.go，含目录不泄露凭据内容的断言）。

## [1.3.16] - 2026-08-14

### Changed

- 模型提供商注册表编辑器实现「可视化完全可视化」：移除全部 JSON 兜底文本框，可视化模式下所有字段均用结构化控件编辑。
- 高级字段专用可视化编辑器：thinkingLevelMap 用「输入级别 → 输出级别」行编辑器（标准级别下拉 + null 支持）；thinking 拆分为 mode 输入与 levels 列表编辑；input 用能力列表编辑；cost 用输入/输出/缓存读/缓存写四项数字编辑（全空自动移除字段）。
- 新增 VisualValueEditor 递归可视化值编辑器：按类型分发字符串/数字/布尔/字符串列表/通用数组/嵌套对象，未知字段（auth、compat 等）全程可视化编辑，类型在写回时保持；provider 级其他字段、模型级未知字段与顶层其他键均支持可视化增删改。

## [1.3.15] - 2026-08-14

### Added

- Provider Center 的 Pi 引擎标签新增三级子标签「Agent 配置 | 模型提供商」，模型提供商注册表（models.json / models.yml）接入可视化编辑。
- 新增 ProviderRegistryEditor 共享组件：每个提供商一张折叠卡片，支持 api 协议下拉（五种已知协议，未知值回退文本输入）、baseUrl、apiKey 密文编辑（留空即移除字段）、模型条目增删改（id / 显示名 / contextWindow / maxTokens / 推理开关）。
- thinkingLevelMap、thinking、cost、compat、auth 等高级字段通过 JSON 兜底编辑器修改并原样保留；顶层未知键同样保留；amagi-* 前缀提供商显示「由提供商中心同步管理」提示。

## [1.3.14] - 2026-08-14

### Added

- Pi 配置可视化：profile 分层策略选择、各 agent 角色的模型分配、MCP 路由（默认服务器 + 角色附加服务器）；模型通过 provider → model → thinking level 三级下拉关联，数据来自 models.json 注册表，避免手写 `provider/model:level` spec 出错。
- 其余配置键原样保留。

## [1.3.13] - 2026-08-14

### Added

- 远程启动器新增每次会话的工作目录、服务提供商、终端预设、模型、Shell 与 Claude Headroom 设置，并通过不含密钥的安全契约传递。

### Changed

- 终端预设改为按 Anthropic、OpenAI 协议格式共享；

### Fixed

- 修复远程会话停止或进程退出后卡片不会自动清理的问题；大厅会过滤终止状态并定时刷新。

### Removed

- 移除已失去实际用途的工作区管理功能，包括桌面端工作区面板、项目级与全局插件部署、冲突检测、工作区持久化、完整配置中的工作区快照以及对应 Wails 绑定。
- 历史完整配置中的 `portable.workspaces` 字段继续兼容读取但会被忽略；现有工作区清单和部署产物不会被应用自动删除。
- 移除 Prompt 注入代理功能，包括注入规则页、会话代理开关、代理服务、实时代理用量来源、远程契约字段、持久化与 Wails 绑定。
- 历史完整配置中的 `portable.proxy` 字段继续兼容读取但会被忽略；现有注入规则与代理 URL 历史文件不会被应用自动删除。

## [1.3.12] - 2026-08-14

### Added

- 新增遵循 Keep a Changelog 与 Semantic Versioning 的项目变更日志，并接入 README 和发布流程文档。

### Fixed

- 修复 macOS 上“导出完整配置”和“导入完整配置”按钮点击无反应的问题：改用应用内确认弹窗，不再依赖 WebKit 环境中不可靠的浏览器原生确认框。
- 修复 macOS 钥匙串加载缓慢时完整配置操作被内部锁永久阻塞的问题；完整导出会优先打开保存对话框，并在密钥尚未就绪时给出明确提示，避免生成缺失密钥的“完整”配置。
- 完整配置导入、导出操作增加执行中状态、防重复触发和可读错误提示。

## [1.3.11] - 2026-08-13

### Added

- 应用启动后自动检查新版本，并提供全局更新提醒和软件更新页入口。
- Windows 自动更新增加独立更新助手，在主进程退出后替换被锁定的可执行文件，并在失败时回滚。

### Changed

- 更新检查与下载支持瞬时网络错误、GitHub 限流和服务端错误重试。
- 平台安装包尚未上传完成时，仍会报告新版本并提供 Release 下载页。

### Fixed

- 修复未注入构建版本时，界面版本与更新服务当前版本不一致的问题。
- 修复下载响应被截断但未返回读取错误时可能应用不完整更新包的问题。
- 升级 npm 依赖以修复已知安全告警。

## [1.3.10] - 2026-08-13

### Added

- 新增完整配置导出与导入，可迁移服务提供商、密钥、预设、应用设置、路径、环境变量、工作区、代理规则、价格表和 OpenCode 全局配置。
- 完整配置导入采用整体替换语义，并在失败时尽力回滚原配置。
- 新增 Codex 配置可移植性支持。

### Changed

- 清理内置服务提供商和终端预设，新安装使用干净的初始环境。
- 完善远程会话的配置与状态闭环。

## [1.3.09] - 2026-08-10

### Changed

- 统一桌面端与远程端的真实会话模型、生命周期和控制权限。
- 增强远程会话的启动规划、进程身份校验、断线恢复与清理补偿机制。

### Fixed

- 修复远程会话状态、PTY 就绪和连续性处理中的一致性问题。

## [1.3.08] - 2026-08-09

### Fixed

- 修复 Pi 终端多行输入处理。
- 修复终端刷新时视图意外跳回顶部的问题。

## [1.3.07] - 2026-08-09

### Fixed


## [1.3.06] - 2026-08-07

### Added


## [1.3.05] - 2026-08-07

### Added


### Fixed

- 修复远程长会话连续性缓冲淘汰时可能误判故障的问题。

## [1.3.04] - 2026-08-06

### Fixed

- 修复用量仪表盘的聚合、读取和模型趋势展示问题。
- 修复 macOS PTY 与终端渲染稳定性问题。

## [1.3.03] - 2026-08-06

### Changed

- 增强终端渲染与 Provider 配置校验。

### Fixed

- 修复 OpenCode 插件更新成功后被误报为失败的问题。
- 修复 Codex、Claude 超长 JSONL 用量记录解析及历史游标迁移。

## [1.3.02] - 2026-08-06

### Added

- 完成远程控制基础、安全、会话工作区、连续性恢复和移动端体验。
- 新增远程配对、受信设备、单控制者仲裁和会话恢复能力。

## [1.3.01] - 2026-08-01

### Changed

- Pi 直接使用标准用户配置目录 `~/.pi/agent`，移除 CodeBox 隔离运行时副本。

## [1.3.00] - 2026-08-01

### Added

- 新增系统代理注入能力。

### Fixed

- 修复 Pi 兼容模式默认值。

[Unreleased]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.13...HEAD
[1.3.13]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.12...v1.3.13
[1.3.12]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.11...v1.3.12
[1.3.11]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.10...v1.3.11
[1.3.10]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.09...v1.3.10
[1.3.09]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.08...v1.3.09
[1.3.08]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.07...v1.3.08
[1.3.07]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.06...v1.3.07
[1.3.06]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.05...v1.3.06
[1.3.05]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.04...v1.3.05
[1.3.04]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.03...v1.3.04
[1.3.03]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.02...v1.3.03
[1.3.02]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.01...v1.3.02
[1.3.01]: https://github.com/runrunrain/amagi-codebox/compare/v1.3.00...v1.3.01
[1.3.00]: https://github.com/runrunrain/amagi-codebox/releases/tag/v1.3.00
