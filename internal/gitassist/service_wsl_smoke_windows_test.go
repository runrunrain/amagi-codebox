//go:build windows

package gitassist

import (
	"fmt"
	"os/exec"
	"strings"
	"testing"
	"time"

	"amagi-codebox/internal/platform"
)

// TestGitAssistWSLRealMachineSmoke is a real-machine L2 smoke that drives the
// PRODUCTION process seam (real wsl.exe + the distro's own git) against a
// throw-away repository inside the default distro: status / branches / switch /
// commit (message via stdin through wsl.exe) / upstream-less push refusal, plus
// the "distro not registered" transcription. It is skipped when no usable WSL
// distro is installed so it never fails on CI; the offline contract lives in
// service_wsl_test.go.
func TestGitAssistWSLRealMachineSmoke(t *testing.T) {
	distro := platform.DefaultWSLDistro(nil)
	if distro == "" {
		t.Skip("no usable WSL distro on this machine; skipping real-machine smoke")
	}
	root := fmt.Sprintf("/tmp/amagi-gitassist-smoke-%d", time.Now().UnixNano())

	// runInDistro 是夹具专用：distro 内 sh -c 脚本（生产链路不经 shell，仅测试夹具）。
	runInDistro := func(script string) string {
		t.Helper()
		cmd := exec.Command("wsl.exe", "-d", distro, "--exec", "sh", "-c", script)
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("fixture script failed: %v\nscript: %s\noutput:\n%s", err, script, out)
		}
		return string(out)
	}
	defer runInDistro("rm -rf " + root)

	runInDistro("mkdir -p " + root + " && cd " + root + " && git init -q -b main" +
		" && git config user.email smoke@example.com && git config user.name Smoke" +
		" && git commit -q --allow-empty -m init && git checkout -q -b feature")

	svc := New(nil, nil, nil)
	svc.wslTarget = func(id string) (bool, string, error) {
		if id != "s1" {
			return false, "", nil
		}
		return true, distro, nil
	}

	// 无会话上下文：仍是结构化前置拦截（Windows 侧 git 不触达 Linux 形态目录）。
	if _, err := svc.RepoInfo("", root); err == nil || !strings.Contains(err.Error(), linuxStyleWorkDirMarker) {
		t.Fatalf("RepoInfo without session must keep the structured pre-check error, got %v", err)
	}

	info, err := svc.RepoInfo("s1", root)
	if err != nil {
		t.Fatalf("RepoInfo inside distro: %v", err)
	}
	if !info.IsGitRepo || info.Branch != "feature" || info.Staged+info.Unstaged+info.Untracked != 0 {
		t.Fatalf("RepoInfo = %+v, want clean repo on feature", info)
	}

	branches, err := svc.ListBranches("s1", root)
	if err != nil {
		t.Fatalf("ListBranches: %v", err)
	}
	names := map[string]bool{}
	for _, b := range branches {
		names[b.Name] = true
		if b.Name == "feature" && !b.Current {
			t.Errorf("feature must be current, got %+v", branches)
		}
	}
	if !names["feature"] || !names["main"] {
		t.Fatalf("branches = %+v, want feature + main", branches)
	}

	// 提交：工作区文件由 distro 内写入，提交信息经 stdin → wsl.exe → distro 内 git。
	runInDistro("printf 'hello\\n' > " + root + "/f.txt")
	const msg = "feat(smoke): 中文提交信息\n\n- key: 值"
	if err := svc.CommitAll("s1", root, msg); err != nil {
		t.Fatalf("CommitAll inside distro: %v", err)
	}
	if got := runInDistro("cd " + root + " && git log -1 --pretty=format:%B"); !strings.Contains(got, "feat(smoke): 中文提交信息") || !strings.Contains(got, "- key: 值") {
		t.Fatalf("committed message not found in distro log, got:\n%s", got)
	}
	if got := runInDistro("cd " + root + " && git status --porcelain"); strings.TrimSpace(got) != "" {
		t.Fatalf("worktree must be clean after CommitAll, got %q", got)
	}

	// 切换分支 + 状态刷新。
	if err := svc.SwitchBranch("s1", root, "main"); err != nil {
		t.Fatalf("SwitchBranch inside distro: %v", err)
	}
	info, err = svc.RepoInfo("s1", root)
	if err != nil || info.Branch != "main" {
		t.Fatalf("RepoInfo after switch = %+v, err=%v, want main", info, err)
	}

	// 推送：无远端 → distro 内 git 的原始失败说明透出（前缀「推送失败」）。
	if _, err := svc.Push("s1", root); err == nil || !strings.HasPrefix(err.Error(), "推送失败") {
		t.Fatalf("Push without a remote must surface the distro-side git failure, got %v", err)
	}

	// 发行版未注册：wsl.exe 的 UTF-16 诊断转译为可操作文案。
	svc.wslTarget = func(string) (bool, string, error) { return true, "amagi-no-such-distro", nil }
	if _, err := svc.RepoInfo("s1", root); err == nil || !strings.Contains(err.Error(), "不可用") {
		t.Fatalf("unregistered distro must map to the actionable unavailable message, got %v", err)
	}
}
