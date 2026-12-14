# 版本号管理

面向需要升级 Amagi CodeBox 版本号或排查「为什么关于对话框显示 dev」的开发者与发布者。内容基于 `main.go`、`app.go`（`GetAppInfo`/`resolveAppVersion`/`readWailsProductVersion`，约 4777 行起）、`build.sh`、`build.bat`、`wails.json`、各处 `package.json` 与 `.github/workflows/release.yml` 核实。

相关文档：
- 打包与发布流程见 `./release.md`。
- CI/CD 流水线见 `./ci-cd.md`。
- 本地构建细节见 `../developer/build-dev.md`。

## 版本变量定义

`main.go`（约 20 行起）定义四个包级变量：

```go
// 版本信息：默认 dev/unknown，由构建脚本通过 -ldflags "-X main.Version=..." 注入。
var (
    Version   = "dev"
    BuildTime = "unknown"
    GitCommit = "unknown"
    GoVersion = "unknown"
)
```

四个变量的角色：
- `Version`：用户可见的版本号，如 `1.3.50` 或 `v1.3.50`。来源链见下文。
- `BuildTime`：构建时刻，UTC ISO 8601（如 `2026-08-01T08:30:00Z`）。
- `GitCommit`：构建对应的 `git rev-parse --short HEAD` 短哈希。
- `GoVersion`：构建用的 Go 工具链版本（`go version` 第三字段或 `go env GOVERSION`，形如 `go1.26.0`）。

未注入时（`go run`、未带 ldflags 的 `go build`），四者保持默认。`GetAppInfo` 会在运行时为 `Version` 与 `GoVersion` 做回退（见下文「运行时回退」）。

## 版本来源链（构建期）

本地构建读取 wails.json 中的 info.productVersion。推送版本标签后，Release 以标签去掉 v 前缀作为版本，在每个 runner 中执行版本同步。构建不修改远端仓库。桌面端和安卓端共用同一产品版本。

scripts/build-release.mjs 通过 Wails 的 ldflags 写入产品版本、短提交号、UTC 构建时间和 Go 版本。移动网页与 APK 的设置页在 Vite 构建时读取相同的产品版本。Gradle 的 versionName 也从 wails.json 读取。

## 运行时回退（GetAppInfo）

`app.go` 的 `GetAppInfo()` 在运行时拼装版本信息返回给前端（关于对话框等）。版本号与 Go 版本都有运行时回退，确保即便 ldflags 未注入也能给出合理值。

### resolveAppVersion 逻辑（app.go，约 4777 行）

优先级：
1. ldflags 注入的 `main.Version`（去除 `v` 前缀），且非空、非 `dev`。
2. `wails.json` 的 `info.productVersion`（去除 `v` 前缀），由 `readWailsProductVersion` 读取。
3. 字符串 `dev`。

注意「注入但值是 `dev`」也会触发回退：仅靠 `main.Version = "dev"` 的默认值无法区分「未注入」与「显式注入 dev」，所以一律回退到 `wails.json`。

### readWailsProductVersion 查找路径（app.go，约 4791 行）

依次查找 `wails.json` 的位置：
1. 可执行文件所在目录（`filepath.Dir(os.Executable())`）。
2. 当前工作目录（`os.Getwd()`）。

任一位置读到且 `info.productVersion` 非空即返回。开发模式下 `wails.json` 位于源码根目录，运行时 cwd 通常落在那里；安装模式下 `wails.json` 不一定随二进制分发，回退将失败、最终显示 `dev`。

### GoVersion 的运行时回退

`GetAppInfo` 中：若 `GoVersion` 为空或 `unknown`，用 `runtime.Version()`（权威编译器版本）。其余字段（`BuildTime`/`GitCommit`）不做回退，未注入即显示 `unknown`。

## 同步版本号

在仓库根目录运行以下命令。把 X.Y.Z 换成新版本。

```sh
npm run version:sync -- X.Y.Z
npm run version:check
node --test scripts/version.test.mjs
```

同步脚本修改 wails.json、根目录及 frontend 和 mobile 的 package.json 与 package-lock.json，以及 README 版本徽章。webui-claude 组件仍独立管理自身包版本。若已手动修改 wails.json，运行不带版本参数的同步命令即可。检查命令只读，任何不一致均返回非零状态。

Android 的 versionCode 沿用主版本 × 1000000 + 次版本 × 1000 + 修订版本。次版本和修订版本均为 0 到 999，结果必须在 1 到 2100000000 之间。例如 1.3.165 对应 1003165。预发布后缀和构建元数据会保留在版本名中，不计入升级编号。需要分发更新包时请递增数字版本。

合并版本变更后推送对应的 vX.Y.Z 标签，详见[发布步骤](release.md)。

## 排查：为什么显示 dev 或旧版本

- **关于对话框显示 `dev`**：`main.Version` 未被注入且 `readWailsProductVersion` 找不到 `wails.json`。检查：
  - 是否走了 `wails build` 而非带 `-ldflags` 的脚本？
  - 二进制所在目录或 cwd 是否有 `wails.json`？
  - `wails.json` 的 `info.productVersion` 是否非空？
- **关于对话框显示 `unknown` 的 commit/buildTime**：仅当构建未注入对应变量时发生（`go build` 直出、老版本 Release 构建）。当前 `build.sh`/`build.bat` 与 `release.yml` 均注入全部 4 个变量，正常路径不应出现。
- **关于对话框显示旧版本号**：`wails.json` 的 `productVersion` 没改、或 git tag 未更新。`resolveAppVersion` 优先用注入值，注入失败时才看 `wails.json`。
- **Release 版本异常** 请核对目标标签和工作流的 version 步骤输出。重新构建旧标签使用该标签对应的代码。
