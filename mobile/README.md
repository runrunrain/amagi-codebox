# Amagi CodeBox 安卓客户端

用手机查看电脑上的编程会话、接管输入、启动或管理任务。电脑负责运行 CLI，远程使用时请保持电脑唤醒并运行 CodeBox。Android 客户端支持 Android 8.0 及以上，建议先更新 Android System WebView。

## 安装与配对

1. 从 GitHub Release 下载 `amagi-codebox-v<版本>-android.apk`，或打开本地 `release/android/` 下的对应安装包，按手机提示完成安装。可用 `Get-FileHash .\release\android\*.apk -Algorithm SHA256` 与同名的 `.apk.sha256` 比较。
2. 手机和电脑接入同一可信网络。在电脑打开「设置 → 远程控制」，开启远程服务，确认允许局域网访问。选择手机能访问的电脑地址，生成一次性配对二维码。
3. 打开 App，点「扫码连接」，允许使用相机。核对地址和端口，可填写电脑别名和便于识别的手机名称，然后确认连接。
4. 不方便扫码时，可选「从相册识别」载入二维码截图。也可点「手动输入」，粘贴完整配对链接，或填写电脑地址和 26 位一次性配对码。只填局域网 IP 时默认使用 HTTP 和端口 8680。
5. 配对成功后进入「会话大厅」。下次从「我的电脑」选择已保存的电脑即可重连。系统相机打开配对链接会在浏览器中完成配对，浏览器的授权与 App 分开。

**只连接自己的电脑。** 默认 HTTP 会明文传输会话内容、设备凭据和输入。请在可信局域网或受保护的私有网络中使用，避免将远程控制端口直接开放到公网。配对二维码和链接包含短时凭据，请勿转发。

## 更新客户端

从 1.3.167 起，正式版在启动或返回前台时访问 GitHub Releases 检查更新。检查成功后 12 小时内不再自动检查，失败后半小时可自动重试。无需连接电脑，也可随时点击首页「检查更新」或「设置与管理 → 检查客户端更新」。

发现新版本后可查看更新说明，选择稍后提醒或下载并安装。客户端会校验 APK 大小、SHA-256、包名、版本和签名。首次安装更新时，按系统提示允许此来源安装应用，再返回确认安装。若手机无法连接 GitHub，可手动下载正式版 APK 覆盖安装。1.3.166 用户首次升级也需手动安装，请勿卸载旧版，以免丢失本机配对记录。

## 在手机上工作

- **启动会话**　选择 Claude Code、OpenCode、Codex、Pi 或 Antigravity CLI。按电脑提供的选项选择工作目录、预设、服务商、模型和 Shell。可用引擎与选项取决于电脑端安装和配置。
- **查找和管理**　按文字或状态筛选会话。卡片菜单中可以查看详情、停止、重启或移除会话。操作直接作用于电脑，执行前请核对会话名和目录。
- **查看和输入**　点开会话即可查看输出。点「接管控制」获得写入权限后再发送输入。多台设备可同时查看，只有控制者可以写入。结束输入时可主动释放控制权。离开页面不会停止进程。
- **使用终端**　会话网页不可用时，可改用远程终端。输入区支持手机输入法和快捷键，包括方向键、Esc、Tab、回车和 Ctrl C。终端支持调节字号、查找与复制输出。Ctrl C 会向电脑进程发送中断。
- **管理连接**　在设置页测试连接、查看设备和版本信息、切换浅色或深色模式、选择查看会话时保持亮屏。返回「我的电脑」可切换到其他电脑。
- **取消授权**　在手机上忘记电脑会清除对应的连接记录和设备 Cookie。请在电脑「设置 → 远程控制 → 可信设备」撤销不再使用或丢失的手机，立即终止它的活动连接并释放控制权。

服务商密钥、桌面配置、使用量管理和设备撤销由电脑端管理。详见[远程控制与移动端](../docs/user/remote-mobile.md)。

## 常见问题

| 现象 | 处理方法 |
| --- | --- |
| 手机无法连接 | 查看电脑的远程服务自检。请使用电脑实际的局域网 IP 和监听端口。回环地址和 `0.0.0.0` 不能作为手机连接地址。检查两端网络、访客 Wi-Fi 隔离和防火墙设置。 |
| 配对码过期或已使用 | 在电脑上重新创建配对窗口。若误用浏览器完成配对，请给 App 生成新码。 |
| 电脑修改了端口或协议 | 在「我的电脑」先忘记原连接，再按新地址配对。Cookie 按主机名共享，此限制可避免把原授权交给同一电脑上的其他服务。 |
| 会话只能看，无法输入 | 确认会话在运行、网络已连接，并取得控制权。若上一次提交未得到确认，请先核对输出再决定是否重发。 |
| 无法启动或界面为空 | 更新系统 WebView 和 Chrome，完全退出 App 后重新打开。 |

## 从源码构建

Windows 上使用 Node.js 22、npm 10 或以上、JDK 21、Android SDK Platform 35 和 Build Tools 35.0.0。配置 `JAVA_HOME`、`ANDROID_HOME`。命令在仓库根目录执行。

```powershell
npm run build:android
```

脚本调用 Gradle Wrapper，构建 Android 专用前端、打包、签名，检查签名证书、对齐、包名和版本，然后将通用 APK 及 SHA-256 文件写到 `release/android/`。依赖已安装并缓存时，Windows 也可运行 `.\mobile\scripts\android-release.ps1 -Offline`。桌面端和 APK 共用 `wails.json` 的产品版本。详见[统一发布流程](../docs/ops/release.md)。

**请私下备份原签名目录。** 发布构建使用 `~/.android/amagi-codebox/` 下的 `release.p12` 和 `release.password`。缺少原密钥时发布构建会终止，避免破坏已安装用户的升级路径。开发者可以使用调试版。不要将签名目录加入源码或分发包。

调试版包名以 `.debug` 结尾，可和发布版并存。也可用 Android Studio 打开 `mobile/android`。

```powershell
Push-Location mobile/android
.\gradlew.bat :app:assembleDebug :app:lintRelease
Pop-Location
npm --prefix mobile test
npm --prefix mobile run build
npm --prefix mobile run check:bundle
```

Android 原生项目把 `dist-android` 打进 APK，浏览器版本则输出到供 Go 嵌入的 `dist`。Gradle 自动执行 `npm run build:android`，请勿对这个项目执行 `cap sync`。浏览器版不打包 Android 专用的 xterm 终端。

原生入口位于 `android/app/src/main/java/com/amagi/codebox/`。启动页及应用脚本来自 APK。连接后，WebView 在选定电脑的同源路径上加载内置界面，使用 v1 设备 Cookie、REST 和 WebSocket。一次性配对码经内存消息通道传递。相机仅用于本地扫码，选图通过系统文件选择器完成。会话网页由电脑提供，运行在受限框架内。
