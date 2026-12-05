# 内嵌终端

面向 Amagi CodeBox 的终端用户。本篇说明应用内嵌终端（`/terminal` 页）的工作原理、平台差异、可配置项，以及终端会话从启动到退出的行为。终端是 Claude Code / Pi / OpenCode / Antigravity CLI / Codex 五种引擎在 `embedded` 启动模式下的承载界面，理解其机制有助于解释视觉抖动、历史回放、跨平台字体渲染等常见现象。

相关参考：

- 启动一个会话（包含引擎、模式、shell 选择）：[./usage.md](./usage.md)
- 后端 API 与 Wails 绑定方法签名：[../api.md](../api.md)
- 远程终端（移动端通过 WebSocket 接入同一 PTY）：[./remote-mobile.md](./remote-mobile.md)
- 安装与首次运行：[./installation.md](./installation.md)

---

## 总览

内嵌终端由三层组成：

| 层 | 实现 | 关键源码 |
|----|------|----------|
| 前端渲染 | xterm.js 6 + Fit / WebGL / Web Links addon | `frontend/src/composables/useTerminalEngine.ts` |
| 伪终端宿主 | Windows ConPTY；macOS creack/pty；其他平台为 stub | `internal/pty/service.go`（windows 构建标签）、`internal/pty/service_darwin.go`、`internal/pty/service_other_stub.go` |
| 数据通道 | Wails 事件 + base64 编码的双向流 | 后端 `EventsEmit` / 前端 `EventsOn`，前端→后端走 `App.PtyWrite` / `App.PtyResize` |

工作流（简化）：

1. 用户在 `/`（会话设置）页选定引擎、提供商、预设、工作目录与 shell，点击启动。
2. 后端对应的 `Launch*` 入口解析 provider/preset，按启动模式（`embedded`）在 PTY 服务中创建会话，返回 session ID。
3. 前端在 `/terminal` 页用 session ID 挂载 xterm 实例，订阅 `pty:data:<id>` / `pty:exit:<id>` 事件。
4. 用户键盘输入经 `PtyWrite` 写回 PTY；进程输出经事件推送到前端，渲染到 xterm。
5. 进程退出时触发 `pty:exit:<id>`，前端写入"进程已退出"提示并通知视图层。

> **绑定门控**：原始 `pty.Service` 不直接出现在 Wails 绑定列表中（`bind_list.go` 明确将其排除）。前端能调用的只有 `App` 上的门面方法（`PtyWrite` / `PtyResize` / 回调注册转发等），由 App 层统一鉴权与门控。

> 平台备注：Linux/其他非 Windows、非 macOS 平台的 PTY 后端是占位 stub（`service_other_stub.go`），所有 PTY 操作都会返回 `pty backend is not implemented on this platform yet`。Amagi CodeBox 当前官方支持平台为 Windows 10 1903+ 与 macOS（arm64）。

---

## 平台后端

### Windows：ConPTY

- 依赖：`github.com/UserExistsError/conpty`（见 `internal/pty/service.go`）。
- 会话创建：`Service.StartResolved` 调用 `conpty.Start(commandLine, opts...)`，通过 `ConPtyDimensions` / `ConPtyWorkDir` / `ConPtyEnv` 传入初始尺寸、工作目录与环境。
- 默认尺寸：未指定时为 120 列 × 40 行。
- **默认 Shell 为 WSL**：Windows 平台能力 `DefaultShellKey = "wsl"`（`internal/platform/capabilities_runtime.go`）。WSL 会话以 `wsl.exe -d <distro> --cd "<winWorkDir>" --exec bash -lic '<payload>'` 形式启动，整个 payload 作为单一 argv 传给 wsl.exe；无可用发行版时回退 pwsh/powershell/cmd（详见 `internal/pty/service.go` 的 WSL 包装注释）。
- Shell 包装（非 WSL 时）：
    - PowerShell / pwsh：以 `-NoProfile -NoLogo -NoExit -ExecutionPolicy Bypass -Command "..."` 形式启动。`-ExecutionPolicy Bypass` 是进程级参数，仅对当前会话生效，不改变系统执行策略，目的是让 npm 全局安装的 `.ps1` shim 在系统策略为 `Restricted` 的机器上也能运行。
    - cmd：以 `/K "chcp 65001 >nul && <命令>"` 形式启动，显式切到 UTF-8 代码页。
    - 直接命令（如 `claude`、`pi`）：不经过 shell 包装。
- 路径回退：若配置的 PowerShell 7 路径不存在，按 `C:\Program Files\PowerShell\7\pwsh.exe` → `%ProgramFiles%\PowerShell\7\pwsh.exe` 顺序查找；仍未找到则回退到 `powershell.exe`。

### macOS：creack/pty

- 依赖：`github.com/creack/pty`（见 `internal/pty/service_darwin.go`）。
- 会话创建：`exec.Command` 构造子进程，`creackpty.StartWithAttrs` 启动并附加 PTY；通过 `syscall.SysProcAttr{Setsid: true, Setctty: true}` 建立新的会话与控制终端。
- 默认尺寸：未指定时同样为 120 × 40。默认 Shell 为 `zsh`（`DefaultShellKey`）。
- Shell 包装：bash/zsh 使用 `-ilc`（交互式登录 shell），其他 shell（fish/sh 等）使用 `-lc`；启动命令作为参数内联传入。
- 环境补全：若环境变量中未设置，自动补入 `TERM=xterm-256color`、`COLORTERM=truecolor`、`LANG=en_US.UTF-8`。LANG 补入是为了避免从 Finder 等启动时 LANG 未设置导致 CLI 工具输出乱码。

### 其他平台：未实现

`service_other_stub.go` 在 `!windows && !darwin` 构建标签下编译，所有方法返回错误。Amagi CodeBox 不官方支持这些平台。

---

## 何时选择 Windows 原生 Shell 会话

Windows 上内嵌会话默认在 WSL 中启动，但有一类任务天然属于 Windows 本身：管理用户级 / 系统级配置、注册表、Windows 服务与 PowerShell 生态。这类任务应该改选 Windows 原生 Shell（PowerShell / cmd）会话，而不是让 WSL 里的 bash 去隔层互操作。

**建议选 Windows 原生 Shell 的典型任务：**

- 编辑 PowerShell `$PROFILE`、设置执行策略、管理 PowerShell 模块（`Install-Module` / `pwsh` 配置）；
- 改注册表（`reg` / `regedit`）、Windows 服务（`sc` / `Get-Service`）、计划任务、防火墙规则；
- 用 `winget` / `choco` 安装 Windows 软件，或改系统级 / 用户级 PATH（系统属性 → 环境变量）；
- 调试 Windows 专属工具链（IIS、MSVC、WSL 本身 `wsl --update` 等）。

**为什么不建议在 WSL bash 里做这些：** WSL interop 虽然能调用 `powershell.exe` / `reg.exe`，但会叠加一层摩擦——

| 摩擦点 | 表现 |
|--------|------|
| `.exe` 语义叠加 | 在 bash 里必须写全 `powershell.exe`、`reg.exe`；PowerShell 的参数 quoting 经过 bash → CreateProcess 两层解析，复杂命令容易出错 |
| 路径割裂 | 同一文件在两侧有两个名字（`C:\Users\x` vs `/mnt/c/Users/x`）；部分 Windows 工具不认 `/mnt/*` 路径，部分 Linux 工具不认盘符 |
| stdin / 管道语义 | 交互式 Windows 工具经 interop 驱动时 stdin/控制台行为不一致（进度条、密码提示、颜色输出可能异常） |
| 启动开销 | 每次互操作调用都要跨 Windows ↔ Linux 边界，脚本里循环调用 Windows 工具时明显变慢 |

**怎么切换：** 会话设置页（`/`）的「终端 Shell」选择器里选 PowerShell / cmd，或填自定义 shell 路径；选择按引擎独立持久化（`dashboard.claudeShell` 等字段，见上文「Shell 选择」）。默认值仍是 WSL——只有当任务目标是 Windows 本身时才需要手动切换。

> 反方向的选型（工作目录放 `/mnt/*` 还是 WSL 内 ext4）见 [./usage.md](./usage.md) 的「工作目录选型：DrvFS(/mnt/*) 与 ext4(~/)」一节：那决定的是 I/O 性能，本节决定的是“你在管理哪个操作系统”。

---

## 前端渲染

xterm.js 6 是终端渲染核心。挂载逻辑在 `useTerminalEngine.ts` 的 `mountTerm` 中，所有渲染选项在创建 `Terminal` 实例时一次性确定。

### 默认渲染参数

```typescript
new Terminal({
  cursorBlink: true,
  fontSize: 14,
  scrollback,             // 来自 settings.json 的 terminal.scrollback，默认 100000
  fontFamily: "'SF Mono','JetBrains Mono','Cascadia Code','Consolas','Courier New',monospace",
  macOptionClickForcesSelection: true,
  theme: buildXtermTheme(),
  allowProposedApi: true,
  // Windows 额外配置：
  //   windowsPty: { backend: 'conpty', buildNumber: 19041 }
})
```

> 字体目前在前端硬编码，没有暴露到设置页或 `settings.json`。修改字体需要自行构建。

### 主题

`buildXtermTheme()` 返回固定的暗色主题，颜色取自应用设计 token：背景 `#1B1B1F`，前景 `#E6E6E6`，光标 `#5EA6FF`，外加 16 色 ANSI 调色板（完整定义见 `useTerminalEngine.ts` 的 `buildXtermTheme` 函数）。

### 渲染器选择策略

xterm.js 默认使用 DOM 渲染。Amagi CodeBox 按平台选择经过兼容性验证的渲染器：

| 平台 | 加载的 addon | 原因 |
|------|--------------|------|
| macOS（WKWebView） | xterm 6 内置 DOM 渲染器 | WebGL 在 WKWebView 中会损坏 scrollback 纹理图集；已发布的 CanvasAddon 仅声明兼容 xterm 5（beta peer range），不能加载到本项目的 xterm 6 |
| Windows / Linux | `@xterm/addon-webgl`（WebglAddon，需通过 WebGL 探测） | WebGL 是这些平台上最快的渲染器 |
| 任意加载失败 | xterm 内置 DOM 渲染器 | 失败时 fail-open，保证终端可用 |

WebGL addon 还实现了上下文丢失重连：`onContextLoss` 触发后 500ms 重新加载渲染器并强制 fit。

### Link 识别

xterm 加载两类链接 provider：

1. **WebLinksAddon**：识别 HTTP/HTTPS URL，点击时调用 `BrowserOpenURL(uri)` 用系统浏览器打开。
2. **自定义文件路径 LinkProvider**：识别带路径分隔符的文件路径（含可选行号 `:42` 或 `:10:5`），如 `src/main.ts:42`、`./lib/util.go`、`C:\path\to\file.go:100`。点击调用 `OpenFileInEditor(filePath, lineNum)` 在编辑器中打开。纯文件名（无分隔符）和 URL 不会被当作文件路径匹配。

### 历史回放

每个 PTY 会话在后端维护 1 MB 的环形输出缓冲区（`maxOutputHistorySize = 1024 * 1024`）。

- **作用**：移动端或桌面端后加入的观察者连接到运行中的会话时，可重放最近输出，避免"只看到会话尾部"。
- **trim 算法**：`trimHistoryToFrontier` 在截断时避免从多字节 UTF-8 字符中间或 ANSI 转义序列中间开始，防止回放乱码。
- **run + seq 去重**：每段输出都附带运行身份 `runToken/runVersion` 和本轮单调递增的 `emitSeq`。前端只在同一轮运行内用 seq 水位线去重；同一会话重启后接受新运行从 1 开始的 seq，并丢弃迟到的旧运行事件。
- **分块写入**：1 MB 历史按 64 KB 分块。下一块只会在上一块 `term.write(..., callback)` 的 callback（代表解析完成）后入队，并通过 `setTimeout(0)` 让出主线程。
- **回放屏障**：快照请求期间收到的实时输出和退出提示先缓存，历史解析完成后再按顺序写入；回放过程中不销毁或替换 renderer。

---

## 会话网页

内嵌会话的网页就绪后，桌面终端工具栏提供「网页」切换项，手机端进入会话时直接显示网页。网页的配色、面板和输入区沿用 `amagi-pi` 的嵌入风格。

| Harness | 网页中的交互 |
| --- | --- |
| Pi | 插件提供原生消息流、工具卡与已启用的扩展功能。 |
| Claude Code | 查看转录、思考过程和工具结果，在输入区发送消息或中断生成。 |
| Codex | 保留原生终端和审批菜单，支持斜杠命令、方向键和回车。 |
| OpenCode | 保留全屏界面和选择器，可用 Ctrl+P 打开默认命令面板。 |
| Antigravity（agy） | 保留原生提示和确认界面，可发送文本、方向键、Esc、回车和 Ctrl+C。 |

## 用户输入与剪贴板

### 键盘

| 快捷键 | 行为 |
|--------|------|
| 普通按键 | 直接发送到 PTY（经 `PtyWrite`） |
| `Shift+Enter`（Pi） | 发送 CSI-u `ESC [ 13 ; 2 u`，保留 Shift 修饰键并在输入框内插入换行 |
| `Ctrl+C`（有选区） | 复制选区到剪贴板，不发送 SIGINT |
| `Ctrl+C`（无选区） | 转发 SIGINT 到 PTY |
| `Ctrl+V` | 阻止默认；粘贴走 xterm textarea 的 paste 事件钩子（见下） |
| `Ctrl+Shift+C` | 强制复制选区 |
| `Ctrl+Shift+V` | 强制粘贴 |
| `Ctrl+Shift+A` | 全选 |
| `Backspace` / `Delete`（有选区） | 等长退格清除选区，避免删除字符数不匹配 |

### 粘贴

粘贴走单一入口：xterm 的 `<textarea>` 上注册了捕获阶段的 `paste` 监听器，阻止 xterm 内置 onData 路径，避免双写。

- 短文本（≤ 1024 字节）：`PtyWrite(sessionID, base64)`。
- 长文本（> 1024 字节）：`PtyWriteLarge(sessionID, base64)`，后端按 1 KB 分块写入，块之间 sleep 10 ms，避免 ConPTY 输入缓冲区溢出导致截断。
- 图片粘贴（如 Windows 截图工具）：
    - 桌面：检测到剪贴板是图片时调用 `SaveClipboardImage(base64)`，把图片保存为本地文件，把文件路径写入 PTY（供支持图片的 CLI 使用）。
    - 移动端 / 不支持 `clipboard.read()`：静默跳过。

### 剪贴板写入的三级降级

1. Wails 原生 `ClipboardSetText`（走 Windows API，不依赖 WebView 权限/焦点）。
2. WebView 异步 `navigator.clipboard.writeText`。
3. 同步 `document.execCommand('copy')`（已废弃，兜底）。

> 这种降级是必须的：WebView2 在焦点落到 xterm 渲染表面、或用户激活上下文丢失时，`navigator.clipboard.writeText` 会抛 `NotAllowedError` 静默失败。

### Shift + 拖动强制选择

OpenCode 等 TUI 启用 SGR/1006 鼠标报告后，xterm 会把鼠标事件转发给 PTY，禁用自身的选区层。

- macOS：依赖 xterm 内置的 `macOptionClickForcesSelection: true`，Option + 拖动强制选择。
- Windows / Linux：`useTerminalEngine.ts` 的 `attachForcedSelection` 在容器上注册捕获阶段的 `mousedown`，按住 Shift 拖动时阻止事件传到 xterm，通过纯 DOM 几何 + `term.select()` 合成选区。组件卸载时若拖动仍在进行，会显式清理 window 级 mousemove/mouseup 监听。

---

## 可配置项

### 终端预设（TerminalPreset）

`TerminalPreset`（`internal/config/types.go`）是按 API 协议格式组织的公共预设，独立于 Provider。它只承载模型与参数（以及视觉能力标记），不含 shell 或字体。字段详见 [./providers.md](./providers.md#terminalpreset可复用的格式预设含视觉能力标记)。

### Shell 选择

Shell 在会话设置页 `/`（`SessionSettingsView`）选定，存储于 `settings.json` 的 `dashboard` 对象（`internal/settings/service.go`）：

| 引擎 | settings.json 字段 |
|------|---------------------|
| Claude Code | `dashboard.claudeShell` |
| OpenCode | `dashboard.openCodeShell` |
| Codex | `dashboard.codexShell` |
| Pi | `dashboard.piShell` |
| Antigravity CLI | `dashboard.agyShell` |
| 通用（legacy） | `dashboard.shell` |

默认值由平台能力 `DefaultShellKey` 决定：Windows 为 `wsl`（无可用 WSL 发行版时回退 pwsh/powershell/cmd），macOS 为 `zsh`。

可选 shell 由 `internal/platform` 的 shell catalog 枚举，并合并用户自定义的 `settings.json` 中 `shellPaths` 条目（每项含 `path` 与 `label`）。新增 / 删除自定义 shell 通过"设置 → Shell"页完成，不直接编辑文件。

### 终端设置

`TerminalSettings`（`internal/settings/service.go`）目前只有一个字段：

| 字段 | 取值范围 | 默认值 |
|------|----------|--------|
| `scrollback` | 1000 ~ 10 000 000 | 100000 |

修改路径："设置 → 终端设置"（`frontend/src/views/settings/TerminalSettings.vue`）。保存后需重新打开终端窗口才生效（已挂载的 xterm 实例不会动态调整 scrollback）。

---

## 后端回调注册

后端 `pty.Service` 暴露三组回调注册接口，供远程 WebSocket 桥接复用同一份 PTY 输出。三个方法签名相同：`(sessionID string, id string, cb ...)`，其中 `id` 是同一 session 下多连接的区分键。

| 方法 | 触发时机 | 回调签名 |
|------|----------|----------|
| `RegisterOutputCallback(sessionID, id, cb)` | 每次 PTY 输出 | `func(data []byte)` |
| `RegisterExitCallback(sessionID, id, cb)` | 进程退出 | `func(exitCode uint32)` |
| `RegisterResizeCallback(sessionID, id, cb)` | 尺寸变化 | `func(cols, rows int)` |

配套的注销方法：`UnregisterOutputCallback` / `UnregisterExitCallback` / `UnregisterResizeCallback`。`App` 在 `app.go` 中以同名方法把这些接口转发给 `Pty` 服务。

原子附加辅助方法：

```go
func (s *Service) AttachSessionObserver(sessionID, id string,
    outputCB func(data []byte),
    resizeCB func(cols, rows int),
) (history []byte, cols, rows int, err error)

func (s *Service) DetachSessionObserver(sessionID, id string)
```

`AttachSessionObserver` 在同一组锁内完成"历史快照 + 注册 live 回调"，避免 history 与 live 之间丢帧。该 API 主要服务于远程 WebSocket，普通桌面用户不会直接接触。

---

## 数据协议

### 后端 → 前端（Wails 事件）

| 事件名 | Payload | 说明 |
|--------|---------|------|
| `pty:data:<sessionID>` | `{ "r": "<runToken>", "v": "<runVersion>", "s": <seq>, "d": "<base64>" }` | PTY 输出；`s` 只在同一个 `r/v` 运行内单调递增 |
| `pty:exit:<sessionID>` | `{ "r": "<runToken>", "v": "<runVersion>", "exitCode": <int> }` | 当前运行的进程退出 |

> 历史兼容：前端解析 `pty:data` 时同时接受裸字符串（不带 seq 的旧协议），此时 seq 视为 0，不参与去重。

### 前端 → 后端

| 方法 | 参数 | 用途 |
|------|------|------|
| `PtyWrite(sessionID, base64)` | session ID + base64 数据 | 普通输入（≤ 1 KB） |
| `PtyWriteLarge(sessionID, base64)` | 同上 | 长文本粘贴（> 1 KB 自动走此路径） |
| `PtyResize(sessionID, cols, rows)` | session ID + 列/行 | 通知后端调整 PTY 尺寸 |

这三个是 `App` 门面上的方法（原始 `pty.Service` 不直接绑定前端）。Wails 自动生成 `frontend/wailsjs/go/main/App.ts` 中的类型化包装；前端 `src/api/` 层进一步封装。`frontend/wailsjs/` 为自动生成内容，**不要手工编辑**。

---

## 尺寸调整与多 Tab

### Fit

`@xterm/addon-fit` 的 `FitAddon` 负责根据容器尺寸计算合适的列/行：

- `fitTerminal(sessionId, force)` 是统一入口。
- 维度未变时跳过 `fit()`，避免触发不必要的屏幕缓冲区重绘。
- `fit()` 前记录 xterm 逻辑缓冲区的 `viewportY/baseY`；用户上翻时恢复原逻辑行，原本位于底部时重新 `scrollToBottom()`。

### Resize

- 尺寸变化通过 `PtyResize` 同步到后端 PTY（Windows 调 `ConPty.Resize`，macOS 调 `creackpty.Setsize`）。
- 后端收到新尺寸后，遍历所有 `RegisterResizeCallback` 注册的回调（供远程 observer 同步 dimensions 帧）。
- macOS 路径会拒绝 `cols <= 0` 或 `rows <= 0`。

### 多 Tab 并发

Amagi CodeBox 支持同时运行多个会话（多 Tab）。每个会话在后端独立持有 `PtySession`，前端以 session ID 为 key 维护独立的 `TerminalInstance`（xterm 实例 + addon + 监听器 + 状态）。切换 Tab 时：

- 已访问的会话保持 xterm 与事件监听器挂载，只隐藏非当前终端；隐藏期间仍持续解析实时输出。
- `/terminal` 路由由 Vue `KeepAlive` 缓存。切到 Provider Center 等页面再回来时不会销毁 buffer，也不会再次回放可能已经截断的 ANSI 历史，只做 fit + 完整重绘；通过 xterm 逻辑缓冲区的 `viewportY/baseY` 恢复阅读位置，原本跟随最新输出时继续保持在底部。
- 历史快照只用于某个会话在当前前端生命周期内的首次挂载。
- 进程退出会触发 `pty:exit`，但 xterm 实例继续保留退出提示，用户仍可查看末尾输出。

---

## 进程退出与会话清理

- 进程退出时，后端 `waitLoop` 发出 `pty:exit:<sessionID>`，并调用所有 `RegisterExitCallback` 注册的回调。
- 前端在 xterm 中追加黄色提示：`[amagi-codebox] 进程已退出 (exit code: N)`。
- `Service.Close(sessionID)`：
    - Windows：取消读取 goroutine 上下文，关闭 ConPTY，等待 readLoop 退出。
    - macOS：先 `SIGTERM`，2 秒后仍未退出则 `SIGKILL`，再关闭 ptmx。
- `Service.CloseAll()` 在应用退出时统一清理所有会话。

---

## 已知限制与注意事项

- 字体硬编码：当前没有 UI 修改入口；如需自定义字体需修改源码（`useTerminalEngine.ts`）。
- macOS 使用 DOM renderer：WKWebView 下不启用 WebGL；CanvasAddon 当前只兼容 xterm 5，也不加载。
- Linux/其他平台未实现 PTY 后端：所有 PTY 操作返回 `pty backend is not implemented on this platform yet`。
- 长粘贴有节流：> 1 KB 的粘贴会被切成 1 KB 块、块间 10 ms 延迟，超大粘贴的体验是渐进式的。
- 历史缓冲上限固定为 1 MB：会话输出极长时，更早的内容会被裁剪到安全边界（不切断多字节 UTF-8 或 ANSI 转义）。

> 待核实：Windows 与 macOS 之外平台是否在路线图上提供 PTY 后端；字体设置是否计划暴露到 UI。
