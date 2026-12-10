//go:build !windows

package aiproxy

import (
	"context"
	"errors"
)

func spawnWSLBridgeProcess(_ context.Context, _ string) (*bridgeProcess, error) {
	return nil, errors.New("WSL 代理桥接仅支持 Windows 平台")
}
