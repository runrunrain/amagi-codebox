package launcher

// wsl_supply_core_regression_test.go — wsl-goal-closure 供给内核修复的
// launcher 侧正式回归（SA-06 目标侧私有 staging / SA-07 失败不删混合配置 /
// 零写入路径权限复核）。全部经注入接缝与合成字节运行，不触达真实 WSL、
// 不读取真实凭据；真机取证脚本见 agent-outputs/workflow/wsl-goal-closure/。
// Pi 的 WSL 侧写入/凭据同步已随 1.3.126「共享 Windows agent 根」退役；本文件

import (
	"context"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// 零写入路径（字节一致）权限被改宽 → 重收紧 600；无法收紧 → 报错
// （SA-06：无变化路径不得绕过权限检查；steer#4）。
func TestWriteWSLOpenCodeAgentConfigZeroWriteRetightensLooseMode(t *testing.T) {
	ft := installFakeWSLTarget(t)
	agentDir := ft.uncPath("/home/wslu/.config/opencode")
	if err := os.MkdirAll(agentDir, 0o700); err != nil {
		t.Fatal(err)
	}
	cfg := map[string]any{"model": "openai/gpt-5"}
	if _, err := WriteWSLOpenCodeAgentConfig("Ubuntu", cfg); err != nil {
		t.Fatal(err)
	}
	// 第一次写入后，最终文件在 fake modes 中无记录（chmod 落在 staging tmp 上）；
	// 显式把最终路径置为 644 模拟「已存在但被改宽」。
	ft.modes["/home/wslu/.config/opencode/amagi-codebox.json"] = "644"
	before, _ := os.ReadFile(filepath.Join(agentDir, "amagi-codebox.json"))
	chmods := len(ft.chmodCalls)
	if _, err := WriteWSLOpenCodeAgentConfig("Ubuntu", cfg); err != nil {
		t.Fatalf("zero-write with loose mode must retighten and succeed: %v", err)
	}
	if len(ft.chmodCalls) != chmods+1 {
		t.Fatalf("loose mode must trigger one retighten chmod, %d -> %d", chmods, len(ft.chmodCalls))
	}
	if mode := ft.modes["/home/wslu/.config/opencode/amagi-codebox.json"]; mode != "600" {
		t.Fatalf("final mode must be 600 after retighten, got %q", mode)
	}
	after, _ := os.ReadFile(filepath.Join(agentDir, "amagi-codebox.json"))
	if string(before) != string(after) {
		t.Fatal("zero-write must not rewrite bytes")
	}

	// 重收紧失败（chmod 报错但仅限该路径）→ 必须报错而不是静默放行。
	origChmod := wslChmodFn
	wslChmodFn = func(_ context.Context, _, mode string, paths ...string) error {
		for _, p := range paths {
			if p == "/home/wslu/.config/opencode/amagi-codebox.json" && mode == "600" {
				return os.ErrPermission
			}
		}
		return nil
	}
	t.Cleanup(func() { wslChmodFn = origChmod })
	ft.modes["/home/wslu/.config/opencode/amagi-codebox.json"] = "644"
	if _, err := WriteWSLOpenCodeAgentConfig("Ubuntu", cfg); err == nil {
		t.Fatal("un-re-tightenable loose secret file must fail (steer#4: repair or block)")
	}
}

// 敏感提交序列：chmod 600 落在 staging 内文件上（rename 之前）——最终目录
// 即使 0755（如 ~/.agents、.config 层级由其它工具建立），秘密字节也从未以
// 宽权限可见（SA-06 的泄漏窗口闭合证明，fixture 级）。
func TestWriteWSLAgentFileStagedTightensBeforeRename(t *testing.T) {
	ft := installFakeWSLTarget(t)
	cfg := map[string]any{"model": "openai/gpt-5"}
	if _, err := WriteWSLOpenCodeAgentConfig("Ubuntu", cfg); err != nil {
		t.Fatal(err)
	}
	staged600 := ""
	for _, c := range ft.chmodCalls {
		if strings.HasPrefix(c, "600 /home/wslu/.config/opencode/.amagi-staging/") {
			staged600 = c
		}
	}
	if staged600 == "" {
		t.Fatalf("chmod 600 must target the staged file before rename, calls=%v", ft.chmodCalls)
	}
	// 最终文件（.config 层级在真实场景常为 0755）携带收紧后的 0600 宿主位。
	if info, statErr := os.Stat(ft.uncPath("/home/wslu/.config/opencode/amagi-codebox.json")); statErr != nil || info.Mode().Perm() != 0o600 {
		t.Fatalf("final file must be 0600, got %v err=%v", info.Mode().Perm(), statErr)
	}
	// 序列化内容可回读（幂等字节）。
	b, _ := os.ReadFile(ft.uncPath("/home/wslu/.config/opencode/amagi-codebox.json"))
	var got map[string]any
	if json.Unmarshal(b, &got) != nil || got["model"] != "openai/gpt-5" {
		t.Fatalf("content roundtrip failed: %s", b)
	}
}
