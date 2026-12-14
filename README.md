<div align="center">

# Amagi CodeBox

版本变更记录见 [CHANGELOG.md](./CHANGELOG.md)。

**管理 Claude Code / OpenCode / Codex / Pi / Antigravity CLI 多服务提供商配置的跨平台桌面应用**

[![Version](https://img.shields.io/badge/version-1.3.168-blue)](https://github.com/runrunrain/amagi-codebox)
[![License](https://img.shields.io/badge/license-MIT-green)](LICENSE)
[![Go](https://img.shields.io/badge/Go-1.26.0-00ADD8?logo=go)](https://go.dev)
[![Vue](https://img.shields.io/badge/Vue-3-4FC08D?logo=vue.js)](https://vuejs.org)
[![Wails](https://img.shields.io/badge/Wails-v2.13.0-4342ea?logo=data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAxMjguOSAxMjguOSI+PGNpcmNsZSBjeD0iNjQuNSIgY3k9IjY0LjUiIHI9IjY0LjUiIGZpbGw9IiM0MzQyZWEiLz48cGF0aCBkPSJNNjQuNSAzMmMxNy43IDAgMzIgMTQuMyAzMiA0NHMtMTQuMyA0NC0zMiA0NC0zMi0xNC4zLTMyLTQ0IDE0LjMtNDQgMzItNDR6IiBmaWxsPSIjZmZmIi8+PC9zdmc+)](https://wails.io)

[快速开始](#快速开始) | [核心架构](#核心架构) | [远程控制](#远程控制) | [文档](#文档) | [贡献](#贡献)

</div>

---

## 功能特性

- **跨平台支持**：Windows 10/11 和 macOS 原生支持
- **多应用管理**：Claude Code、OpenCode、Codex、Pi、Antigravity CLI 五种应用统一管理
- **多服务提供商**：Anthropic、OpenAI、GLM、MiniMax、Kimi 等，支持自定义添加
- **AI 代理分流**：独立页面只读同步 v2rayN 节点，按服务编辑、添加与排序域名规则，分别选择代理节点或直连，CodeBox 新会话自动接入（[使用说明](docs/developer/ai-proxy-routing.md)）
- **预设配置管理**：每个提供商支持多套预设，可配置模型、温度、思考模式等
- **视觉/视频模型标记与导出**：终端预设可标记 vision / video 能力与优先级，并导出 `~/.agents/amagi-media-models.json` 供 `amagi-media-understanding` 等 Agent skill 消费（契约见 [docs/vision-export-contract.md](docs/vision-export-contract.md)）
- **API 密钥安全存储**：Windows DPAPI / macOS Keychain 加密存储
- **四引擎插件管理**：管理 Claude Code、OpenCode、Codex、Pi 插件，支持安装/卸载/更新；扩展中心另含「共用技能」子页，管理 `~/.agents/skills` 下的共用技能
- **内嵌终端**：xterm.js + ConPTY/macOS PTY，多 Tab 并发运行
- **AI 辅助 Git（GitAssist）**：对会话工作区做状态查询、分支切换、AI 总结变更生成提交信息并提交/推送
- **用量统计（Usage）**：本地 SQLite 记录各会话 token 用量与费用（`usage.db`），支持自定义定价
- **Agent Profiles**：预定义 Agent 环境档案（`agent-profiles.json`），一键应用到会话
- **皮肤（Skins）**：本地图片皮肤库与 `/skins/` 只读资源服务
- **远程控制**：HTTP API + WebSocket 终端桥接，支持移动端控制；同时支持作为 Remote Client 反向连接其他 CodeBox 实例
- **Agent CLI**：面向 AI agent 的本机命令行 `codebox-agent`（回环令牌服务 + shim + agent 技能），见下方 [Agent CLI](#agent-clicodebox-agent) 与 [用户文档](docs/user/agent-cli.md)
- **自动更新**：GitHub Releases 检测，支持 Windows 和 macOS 一键下载安装
- **环境检测与一键修复**：CLI 工具安装状态检测、问题诊断、一键修复（修复 PATH、安装工具、安装 Node.js）；Windows 下支持 WSL 发行版内 CLI 安装辅助
- **CLI 子命令与开发入口**：主程序内置 `amagi-codebox cli` 子命令，另提供薄入口 `cmd/codebox-agent/`（供开发/CI 调试，与 `codebox-agent` shim 共用命令表）
- **单实例保护**：使用操作系统机制防止多实例运行
- **系统托盘驻留**：最小化到托盘，右键菜单退出

---

## 快速开始

### 下载安装

从 [GitHub Releases](https://github.com/runrunrain/amagi-codebox/releases) 下载对应平台的发行包。

- **Windows**：解压后运行 `amagi-codebox.exe`
- **Android** 下载同一版本的 `amagi-codebox-v<版本>-android.apk`，在手机上打开安装。详见[配对指南](mobile/README.md)。
- **macOS**：解压后拖入「应用程序」，首次运行若被 Gatekeeper 拦截，前往「系统设置 > 隐私与安全性」点击「仍要打开」

应用启动后在 `~/.amagi-codebox/` 生成配置目录，单实例保护会阻止重复启动，关闭窗口可驻留系统托盘。

### 运行环境

| 用途 | 要求 |
|------|------|
| 运行（Windows） | Windows 10 1903+ |
| 运行（macOS） | macOS 10.15+ |
| 自行构建 | Go 1.25+、Node.js 20+、Wails CLI v2 |

### 构建命令

```bash
# 安装 Wails CLI（首次）
go install github.com/wailsapp/wails/v2/cmd/wails@latest

wails dev     # 开发模式（热重载）
wails build   # 生产构建，产物在 build/bin/
```

`npm run build:release`、`./build.sh` 和 `build.bat` 默认同时构建当前平台的桌面应用与签名 APK。构建 APK 需要 JDK、Android SDK 和原签名文件。只构建桌面端可用 `npm run build:release -- --desktop-only`，其中仍内嵌手机网页。

用 `npm run version:sync -- <版本>` 同步版本号。推送对应的 `v` 标签后，Windows、macOS 和 Android 由同一个 [Release 流程](docs/ops/release.md) 发布。

---

## 核心架构

Amagi CodeBox 基于 **Wails v2**：Go 后端与 Vue 3 + TypeScript 前端编译为**单一二进制**，前端产物由 `//go:embed` 嵌入。

**绑定主干**：`main.go` 通过 Wails `Bind` 把 `App` 枢纽与 14 个服务 struct（共 15 个绑定，清单见 `bind_list.go` 的 `buildWailsBindList`）暴露给前端：Config、Paths、Settings、Plugins、CodexPlugins、OpenCodePlugins、PiPlugins、PiConfig、AgentProfiles、Usage、WebUI、Skins、GitAssist。raw `pty.Service` 以及收口后的 `secrets.SecretsService`、`envcheck.Service`、`logging.Service`、`updater.Service`、`opencodeconfig.Service` 被有意排除在绑定之外，前端只能经 `App` 上的门控/窄门面方法（如 `PtyWrite`/`PtyResize`、`HasProviderAPIKey`/`GetProviderAPIKey`、`GetLogs` 等、`CheckForUpdate`/`DownloadAndApplyUpdate`、`RunEnvCheck`/`GetEnvCheckSnapshot` 等、`GetOpenCodeConfig*`/`SaveOpenCodeConfig`）触达。`app.go` 是中央枢纽，持有所有服务指针并负责会话编排、环境检测、远程控制等跨服务协调（远程层内部桥接经未导出的 `remoteAppAdapter` 提供 `remote.AppInterface`）。每个被绑定 struct 的导出方法会被 Wails 自动生成为 TypeScript 绑定（`frontend/wailsjs/go/`），前端经 `frontend/src/api/*.ts` 包装层与 Pinia store 调用。

**后端服务包**：`internal/` 下 42 个顶层包（含子包共 55 个 Go 包）遵循「一个 `Service`/`ConfigService` struct + `New...()` 构造函数 + 导出方法」范式，包括 `config`（提供商/预设）、`secrets`（密钥存储）、`session`（会话管理）、`launcher`/`launchplan`（各 CLI 启动与配置写入）、`pty`（伪终端）、`plugin`/`opencodeplugin`/`codexplugin`/`piplugin`（四引擎插件系统）、`sharedskills`（`~/.agents` 共用技能）、`sharedmcp`（`~/.agents/.mcp.json` 共用 MCP 登记与四引擎分发）、`remote` + `remote/contract`（远程控制与 v1 契约）、`remoteclient`（作为客户端连接其他实例）、`gitassist`（AI 辅助 Git）、`usage`（用量统计）、`agentprofile`（Agent 档案）、`skins`（皮肤）、`webui`（pi Web UI 壳集成）、`wslsetup`（WSL 安装辅助）、`envcheck`（环境检测与修复）、`updater`（自动更新）等。

**会话启动**：`AppType` 决定启动入口。Pi 使用 `LaunchPiSession`，Antigravity CLI 使用 `LaunchAgySession`。

**跨平台**：平台差异通过 Go `//go:build` 约束在编译期分流（如 secrets 在 Windows 用 DPAPI、macOS 用 Keychain、Linux 为不支持），启动时由 `platform.CurrentCapabilities()` 一次性解析能力集合，运行期只读。

**移动端**支持安装 [Android 客户端](mobile/README.md)，也可通过浏览器访问桌面端内嵌的移动网页。两者共用 Vue 界面和 v1 设备配对协议。APK 由 `mobile/android/` 单独构建。

> 更深入的架构、调用链与各平台实现差异见 [架构文档](docs/developer/architecture.md) 与 [前后端桥接](docs/developer/frontend-backend.md)。

---

## 项目结构

```
amagi-codebox/
├── main.go                  # Wails 启动、版本注入、资源嵌入
├── bind_list.go             # Wails Bind 冻结边界（15 个绑定）
├── app.go                   # 应用枢纽：绑定 + 会话/环境/远程编排
├── cmd/codebox-agent/       # Agent CLI 独立薄入口（开发/CI 调试，与 amagi-codebox cli 共用实现）
├── internal/                # 后端服务模块（42 个顶层包，见上）
├── frontend/                # Vue 3 + TypeScript 前端
│   └── src/api/             # 包装 Wails 绑定的类型化 API 层
├── mobile/                  # Android 客户端和移动网页
├── e2e/                     # Playwright 端到端与性能测试
├── docs/                    # 项目文档（按受众分层）
├── build.sh / build.bat     # 跨平台一键构建脚本
└── wails.json               # Wails 构建配置与产品版本
```

---

## 配置

配置目录：`~/.amagi-codebox/`

| 文件 | 说明 |
|------|------|
| `models.json` | 提供商与预设（含 `terminal_presets`，终端预设可携带 vision/video 标记） |
| `secrets.enc` | 加密的 API 密钥（Windows DPAPI / macOS Keychain 保护） |
| `settings.json` | 应用设置（远程端口、皮肤、GitAssist 提交模型预设等） |
| `paths.json` | 自定义路径（默认工作目录、CLI 路径等） |
| `envvars.json` | 自定义环境变量 |
| `agent-profiles.json` | Agent 环境档案 |
| `devices.json` | 远程控制 v1 配对设备快照 |
| `bin/codebox-agent`、`run/endpoint.json`、`agent-cli-install.json` | Agent CLI 的 shim、运行端点发现文件（合令牌，0600）与安装偏好 |
| `usage.db` | 用量统计 SQLite 数据库 |
| `usage-pricing.json` | 用量计费定价配置 |
| `skins/`、`logs/` | 皮肤图片库与运行日志目录 |

**提供商与预设模型**：每个 Provider 支持多套 Preset，Preset 携带 `Parameters`（模型、温度、max_tokens）、`ThinkingConfig`（思考模式）、`ContextWindowConfig`（上下文窗口）等。新安装使用干净初始环境，不预置服务提供商或终端预设，均由用户自定义添加或从完整配置导入。

> 字段定义与完整结构见 [提供商与预设配置](docs/user/providers.md)。

---

## Agent CLI（codebox-agent）

Amagi CodeBox 内置一套面向 AI agent 的本机命令行 `codebox-agent`：agent（或脚本）通过它查询与操作**运行中的桌面应用**——提供商/预设/密钥状态、设置、环境变量、工作目录、会话生命周期（launch/send/output/stop）、用量统计、插件等。要点：

- **无离线直写**：业务命令只走运行中的应用（回环随机端口 + 一次性令牌，`~/.amagi-codebox/run/endpoint.json` 发布端点）；应用未运行或访问被关闭时命令返回退出码 3，避免与应用互相覆盖丢更新。
- **自动安装**：应用启动默认安装 `~/.amagi-codebox/bin/codebox-agent` shim 与 `~/.agents/skills/amagi-codebox` agent 技能（claude/codex 目标可选；用户清理过不再自动装回）。
- **安全模型**：输出全脱敏（无明文密钥）、密钥只能经 stdin 写入、exec/destructive 命令需 `--yes` 确认、非只读命令记审计日志（不含参数值）。

> 完整说明（启用/路径/退出码/安全模型/故障排查）与由命令表生成的命令参考见 [docs/user/agent-cli.md](docs/user/agent-cli.md)。

---

## 远程控制

电脑和手机接入同一可信网络后，在电脑「设置 → 远程控制」开启服务、允许局域网连接并生成配对二维码。在 Android 客户端内扫码，核对电脑地址并确认。默认端口为 8680。默认 HTTP 连接为明文，请勿将端口直接暴露到公网。

移动端通过 `/api/remote/v1/pairing/complete` 以一次性配对码换取设备 Cookie，随后通过 `/api/remote/v1` 和 `/ws/v1` 管理与控制会话。下表列出仅限电脑本机的旧版兼容接口。

| 方法 | 路径 | 说明 |
|------|------|------|
| `GET` | `/api/info` | 服务信息 |
| `GET` | `/api/sessions` | 会话列表 |
| `GET` | `/api/sessions/launch-meta` | 启动元数据 |
| `POST` | `/api/sessions/launch` | 启动 Claude Code 会话 |
| `POST` | `/api/sessions/launch-codex` | 启动 Codex 会话 |
| `POST` | `/api/sessions/launch-opencode` | 启动 OpenCode 会话 |
| `POST` | `/api/sessions/launch-pi` | 启动 Pi 会话 |
| `POST` | `/api/sessions/launch-agy` | 启动 Antigravity CLI 会话 |
| `POST` | `/api/sessions/clear-stopped` | 清理已停止会话 |
| `DELETE` | `/api/sessions/{id}` | 停止会话 |
| `DELETE` | `/api/sessions/{id}/remove` | 移除会话 |
| `GET` / `PUT` | `/api/providers`、`/api/providers/{name}` | 提供商读写 |
| `GET` | `/api/providers-by-type/{type}` | 按应用类型列出提供商 |
| `POST` | `/api/config/save` | 保存完整配置 |
| `GET` / `PUT` | `/api/settings` | 应用设置读写 |
| `GET` | `/api/logs`、`/api/paths`、`/api/secrets/diagnostics` | 日志、路径、密钥诊断 |
| `WebSocket` | `/ws/terminal/{sessionID}` | 终端桥接 |

> 完整端点、鉴权流程（Token / launch grant / 本地 cookie）与移动端连接见 [远程控制与移动端](docs/user/remote-mobile.md)。

### Remote API v1 契约端点

> 上方 `/api/*` 与 `/ws/terminal/*` 是 legacy 远程 API（Bearer Token 鉴权）。下方是 v1 契约 API（device Cookie 鉴权），二者是独立的两套接口；v1 的 M1–M3 阶段（配对、会话生命周期、控制仲裁、input ACK）已在生产路由注册（`internal/remote/routes_v1.go`、`internal/remote/session_routes_v1.go`、`/ws/v1`）。

**权威来源**：`docs/developer/remote-api-v1-contract.md`（规范文档）与 `mobile/src/lib/contract/testdata/v1-wire-fixtures.json` 的 `manifest`（机器可读单一真相源，Go/TS 双端共享）。下表由该 manifest 生成式整理；变更须同改 manifest + 契约文档 + 双端类型骨架（`internal/remote/contract/`、`mobile/src/lib/contract/`）+ 双端测试（同一 diff），禁止手抄路径字面量。

REST v1（`BASE = /api/remote/v1`，除 `pairing/complete` 外均需 device Cookie）：

| # | 方法 | 路径 | 成功 | 阶段 |
|---|------|------|------|------|
| 1 | POST | `/pairing/complete` | 201 | M1 |
| 2 | GET | `/host/summary` | 200 | M1 |
| 3 | GET | `/sessions` | 200 | M2 |
| 4 | GET | `/sessions/{id}` | 200 | M2 |
| 5 | POST | `/sessions` | 201 | M2 |
| 6 | POST | `/sessions/{id}/stop` | 200 | M2 + control |
| 7 | POST | `/sessions/{id}/restart` | 200 | M2 + control |
| 8 | DELETE | `/sessions/{id}` | 204 | M2 + control |
| 9 | POST | `/sessions/{id}/control/acquire` | 200 | M3 |
| 10 | POST | `/sessions/{id}/control/release` | 200 | M3 |

WebSocket v1：唯一 URL `ws[s]://<host>/ws/v1`（URL 不带 token/session/credential，浏览器自动携带 device Cookie）。客户端帧 5 类：`attach` / `input` / `resize` / `backfill` / `ping`；服务端事件 8 类：`session.attached` / `output` / `backfill.result` / `session.state` / `control.state` / `auth.revoked` / `error` / `input.ack`。

附录（CG 增补）：

- **CG-01**：`auth.revoked` 事件 `reason` 为闭枚举（v1 已知仅 `device_revoked`），事件后关闭码 **1008**；客户端按事件**类型**撤销而非按 reason 值，未知/缺失 reason → fail-closed（force-unauthorized）。
- **CG-03**：`input.ack` 为加性第 8 类服务端事件，确认 canonical `MessageID`（`msg-v1-` + 32 位小写 hex）已被 per-session ledger 提交；`session.attached` 经可选 `inputAckMode`（唯一规范值 `session-window-v1`）协商该能力，缺省/未知值即只读。

错误码 12 个：`net.unreachable` / `service.down` / `auth.unpaired` / `auth.window_expired` / `auth.revoked` / `session.not_found` / `session.launch_failed` / `control.busy` / `control.forbidden` / `history.gap` / `rate.limited` / `bad_request`。

---

## 文档

完整文档位于 [`docs/`](docs/README.md)，按受众分层：

- **[用户文档](docs/user/)** — 安装、界面使用、提供商配置、终端、插件、远程控制、常见问题
- **[开发者文档](docs/developer/)** — 架构、前后端桥接、跨平台机制、构建开发、测试、API 参考
- **[运维文档](docs/ops/)** — 打包发布、版本管理、CI/CD
- **[API 参考](docs/api.md)** — Wails 绑定的后端 API 全量方法清单
- **[安全策略](docs/security.md)** — 数据加密与传输安全
- **[CLAUDE.md](CLAUDE.md)** — 面向 AI 助手的项目导览

---

## 贡献

欢迎提交 Issue 和 Pull Request。

1. Fork 本仓库
2. 创建功能分支 (`git checkout -b feature/your-feature`)
3. 提交变更 (`git commit -m 'Add your feature'`)
4. 推送到分支 (`git push origin feature/your-feature`)
5. 创建 Pull Request

---

## 许可证

MIT License - 详见 [LICENSE](LICENSE) 文件
