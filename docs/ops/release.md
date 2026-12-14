# 打包发布

Windows、macOS 和 Android 使用同一个发布标签。Release 流程在三端都通过构建和校验后，向同一个 GitHub Release 上传以下文件。下表中的 `<tag>` 包含前缀 `v`。

| 平台 | 产物 | 校验 |
| --- | --- | --- |
| Windows x64 | `amagi-codebox-<tag>-windows-amd64.zip` | 压缩包包含 `amagi-codebox.exe` |
| macOS Apple Silicon | `amagi-codebox-<tag>-darwin-arm64.zip` | arm64 架构检查、临时签名和 codesign 校验 |
| Android | `amagi-codebox-<tag>-android.apk` | 包名、版本、签名证书和 zipalign 校验 |
| Android 校验文件 | `amagi-codebox-<tag>-android.apk.sha256` | 发布前重新核对 APK 的 SHA-256 |

桌面包内嵌手机网页及会话网页。macOS 包尚未使用 Developer ID 签名或公证。Android 通过 GitHub Release 分发通用 APK。

## 本地构建

在仓库根目录执行。桌面构建使用 Go、Wails CLI 和 Node.js。Android 构建还需要 JDK 21、Android SDK Platform 35、Build Tools 35.0.0 和原签名文件。请设置 `JAVA_HOME` 与 `ANDROID_HOME`。推荐使用 Node.js 22 和 npm 10。

| 命令 | 输出 |
| --- | --- |
| `npm run build:release` | 当前平台的桌面应用写入 `build/bin/`，签名 APK 和校验文件写入 `release/android/` |
| `npm run build:release -- --desktop-only` | 只生成包含两套网页资源的桌面应用 |
| `npm run build:android` | 只生成签名 APK 和校验文件 |
| `npm run build` | 构建网页和桌面前端资源 |

`./build.sh` 和 `build.bat` 也调用统一入口，均接受 `--desktop-only`。Windows 批处理保留复制桌面程序到项目根目录和用户目录的行为。直接使用 `npm run build:release` 不复制这些程序。Wails 的构建钩子负责安装手机网页和会话网页依赖。需要调试 Android 时可参阅[移动端指南](../../mobile/README.md)。

## 签名凭据

请离线备份 `~/.android/amagi-codebox/release.p12` 与 `release.password`。发布包使用别名 `codebox`，签名证书与首版 APK 相同。不可将这两个文件、密码或 Base64 编码写入仓库、日志、制品或发布说明。

GitHub Actions 使用仓库级 Secret `ANDROID_KEYSTORE_BASE64` 和 `ANDROID_KEYSTORE_PASSWORD`。初次配置或恢复时，在存有原签名文件的可信电脑上通过已登录的 GitHub CLI 执行以下命令。第二条会向 `runrunrain/amagi-codebox` 写入并覆盖这两项 Secret。

```sh
node scripts/configure-android-signing.mjs --check
node scripts/configure-android-signing.mjs --upload
```

脚本先核验证书指纹，再通过标准输入把值传给 GitHub CLI。签名任务使用独立的临时 runner，不拉取项目源码。签名失败或指纹不匹配会阻止发布。若原签名文件丢失，请从受控备份恢复，避免影响现有用户覆盖升级。

## 发布步骤

1. 在仓库根目录执行 `npm run version:sync -- X.Y.Z`，再运行 `npm run version:check`。同步范围见[版本号管理](versioning.md)。
2. 更新 `CHANGELOG.md` 对应的 `## [X.Y.Z]` 章节，审查差异并按仓库流程合并到主分支。
3. 可在 GitHub Actions 的 Release 页面选择目标分支，勾选 `verify_only` 并留空 `tag`。此模式构建和签名三端，检查待发布文件，跳过创建或修改 Release。请仅对受信任的发布代码运行。
4. 在目标提交创建 `vX.Y.Z` 标签并推送，例如 `git push origin vX.Y.Z`。发布流程自动运行。无需另行上传 APK。
5. 核对 Release 中的四个附件。Android 用上一版覆盖安装，检查设置页版本及已有配对。桌面端核对版本、提交号及内嵌网页。

## 重新构建与排错

- 需要重建已有标签时，在 Release 工作流填写已有的 `vX.Y.Z`。勾选 `verify_only` 可先演练。实际发布会更新对应 Release 的同名附件。统一流程只支持已包含安卓工程和版本脚本的标签。
- 上游构建、签名或制品检查失败时不会进入上传步骤。若上传过程中断，请检查附件是否齐全，修复后重跑该标签。
- 没有签名文件的开发机可以构建调试版或传入 `--desktop-only`。缺少密钥时，发布流程不会自动生成替代签名。
- 如遇 `mobile/dist` 或 `internal/claudewebui/dist` 缺失，请检查 Wails 的 `preBuildHooks`，或手动执行 `npm run build:embedded-web`。

相关说明见 [CI/CD 流程](ci-cd.md)和[本地开发](../developer/build-dev.md)。
