# CI/CD 流程

[版本管理](versioning.md)及[打包发布](release.md)介绍维护者的操作步骤。工作流文件位于 `.github/workflows/`。

## 手动 CI

`ci.yml` 仅响应 `workflow_dispatch`，使用只读仓库权限。普通分支推送不会自动运行 CI。

- `frontend-mobile` 在 Windows 执行桌面前端的安装、静态检查、构建、测试，构建和测试移动网页与会话网页，并检查移动端对比度。三个 dist 目录以 `embedded-web-assets` 上传。
- `go-quality` 下载网页资源，在 Windows 和 macOS 使用 Go 1.26.11 执行 vet、golangci-lint 和平台测试。完整 Go 测试在 macOS 运行。Windows 执行编译检查及工作流列出的专项回归。
- `android` 独立调用 `android.yml`。它校验版本同步、运行版本和移动端测试、构建无签名 APK 并运行 Android Lint。手动 CI 无需签名凭据。

## Release

`release.yml` 接受 `v*` 标签推送和手动触发。各平台在独立的工作目录中构建，使用同一提交和同一版本号。

1. `version` 校验目标，解析提交、版本及 Android 升级编号，并提取 CHANGELOG。指定标签时，构建在临时副本中同步版本。手动演练可勾选 `verify_only` 并留空标签，使用所选分支的当前版本。
2. `desktop` 在 Windows x64 和 macOS arm64 并行调用统一构建脚本的 `--desktop-only` 模式，Wails 钩子负责构建内嵌网页。Windows 用 7z 打包，macOS 校验架构、签名并用 ditto 打包。
3. `build-android` 复用 `android.yml`。Linux runner 安装 Node 22、JDK 21 和 Android SDK 35。Gradle 在 `-Punsigned` 模式下构建，检查 APK 的包名、版本和对齐后上传短期中间制品。
4. `sign-android` 在独立 runner 下载无签名 APK。签名步骤通过 Actions Secrets 读取凭据，签名后核对证书、包名、版本及对齐并生成校验文件。此任务不检出项目或执行项目脚本。
5. `publish` 等待桌面和安卓任务全部成功，仅下载 `release-*` 制品。检查两个 zip、发布说明和 APK 校验值后才上传附件。演练跳过上传 Release 的步骤。只有该任务获得仓库内容写权限。

## 排错

先查看最早失败的步骤。若 Android 构建失败，请检查 SDK、版本脚本和依赖锁文件。签名失败时，按[发布指南](release.md)检查原证书及两项 Secret。不要把密钥、密码或编码后的值输出到 Actions 日志。桌面端 GitHub 更新器按平台 ZIP 文件名选取附件，新增的 APK 和校验文件不参与桌面更新。
