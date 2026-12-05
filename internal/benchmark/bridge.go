// Package benchmark runs the bundled Terminal-Bench controller in the user's WSL distribution.
package benchmark

import (
	"amagi-codebox/internal/platform"
	"bytes"
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"runtime"
	"strings"
	"time"
)

//go:embed controller.py
var controller string

//go:embed amagi_agent.py
var adapter string

//go:embed live_usage.py
var liveUsage string

type Plan struct {
	Replay       string            `json:"replay"`
	ID           string            `json:"id"`
	Mode         string            `json:"mode"`
	Revision     string            `json:"revision"`
	AgentPresets map[string]string `json:"agentPresets,omitempty"`
	Agents       []string          `json:"agents"`
	Tasks        []string          `json:"tasks"`
	Attempts     int               `json:"attempts"`
	Parallel     int               `json:"parallel"`
	Preset       string            `json:"preset"`
	Source       string            `json:"source"`
	Commit       string            `json:"commit"`
}
type Connection struct {
	Peers    map[string]*Connection `json:"peers,omitempty"`
	Model    string                 `json:"model"`
	Endpoint string                 `json:"endpoint"`
	Key      string                 `json:"key"`
	Format   string                 `json:"format"`
	Effort   string                 `json:"effort"`
}

// Call transfers the controller, request and ephemeral credentials over stdin.
// The WSL command line is constant and contains neither secrets nor user input.
func Call(action string, request any, connection *Connection) (string, error) {
	if runtime.GOOS != "windows" {
		return "", errors.New("Terminal-Bench 需要 Windows WSL2")
	}
	message := map[string]any{"controller": controller, "adapter": adapter, "action": action, "request": request, "connection": connection}
	if action == "start" {
		message["liveUsage"] = liveUsage
	}
	input, err := json.Marshal(message)
	if err != nil {
		return "", err
	}
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Minute)
	defer cancel()
	var stdout, stderr bytes.Buffer
	cmd, err := platform.NewProcessRunner().Start(platform.CommandSpec{
		Path: "wsl.exe", Args: []string{"--exec", "python3", "-c", "import json,sys; msg=json.load(sys.stdin); exec(compile(msg['controller'],'controller.py','exec'))"},
		Policy: platform.DefaultProcessPolicy(), Stdin: bytes.NewReader(input), Stdout: &stdout, Stderr: &stderr,
	})
	if err != nil {
		return "", err
	}
	stop := context.AfterFunc(ctx, func() { _ = cmd.Process.Kill() })
	defer stop()
	if err = cmd.Wait(); err != nil {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		detail := strings.TrimSpace(stderr.String())
		if detail == "" {
			detail = err.Error()
		}
		if connection != nil {
			for _, peer := range connection.Peers {
				if peer.Key != "" {
					detail = strings.ReplaceAll(detail, peer.Key, "[redacted]")
				}
			}
		}
		if connection != nil && connection.Key != "" {
			detail = strings.ReplaceAll(detail, connection.Key, "[redacted]")
		}
		return "", fmt.Errorf("Terminal-Bench: %s", detail)
	}
	if !json.Valid(stdout.Bytes()) {
		return "", errors.New("WSL 返回了无效的评测数据")
	}
	return stdout.String(), nil
}
