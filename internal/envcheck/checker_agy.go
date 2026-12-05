package envcheck

import (
	"context"
	"fmt"
	"os"
	"strings"
	"time"

	"amagi-codebox/internal/platform"
)

func (s *Service) checkAgy() (*CheckStatus, error) {
	status := &CheckStatus{Tool: ToolAgy, CheckedAt: time.Now(), InstallMethod: InstallMethodUnknown}
	rr := resolveExecutable("agy")
	applyPathStateToStatus(status, rr, ToolAgy)
	if rr.executablePath == "" {
		status.Error = "未找到 agy，请通过 Google Antigravity CLI 官方安装程序安装"
		if isWindows() {
			if dirs := platform.WindowsAntigravityDesktopDirs(os.Environ()); len(dirs) > 0 {
				status.Error = fmt.Sprintf("已检测到 Antigravity 桌面端（%s）。未找到终端 CLI agy.exe，请通过官方安装程序安装。", strings.Join(dirs, "、"))
			}
		}
		return status, nil
	}
	status.Installed = true
	status.ExecutablePath = rr.executablePath
	if isWindows() && strings.HasSuffix(strings.ToLower(rr.executablePath), ".exe") {
		status.InstallMethod = InstallMethodNative
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	result, err := s.processRunner.Run(ctx, platform.CommandSpec{Path: rr.executablePath, Args: []string{"--version"}, Policy: platform.DefaultProcessPolicy()})
	if err != nil {
		status.Error = err.Error()
		return status, err
	}
	status.Version = parsePiVersion(strings.TrimSpace(resultText(result)))
	return status, nil
}
