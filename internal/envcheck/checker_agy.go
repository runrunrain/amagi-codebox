package envcheck

import (
	"context"

	"amagi-codebox/internal/platform"
	"strings"
	"time"
)

func (s *Service) checkAgy() (*CheckStatus, error) {
	status := &CheckStatus{Tool: ToolAgy, CheckedAt: time.Now(), InstallMethod: InstallMethodUnknown}
	rr := resolveExecutable("agy")
	applyPathStateToStatus(status, rr, ToolAgy)
	if rr.executablePath == "" {
		status.Error = "未找到 agy，请通过 Google Antigravity CLI 官方安装程序安装"
		return status, nil
	}
	status.Installed = true
	status.ExecutablePath = rr.executablePath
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
