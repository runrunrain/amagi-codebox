package main

import (
	"bytes"
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"amagi-codebox/internal/appmeta/claude"
	"amagi-codebox/internal/claudewebui"
	"amagi-codebox/internal/platform"
	"amagi-codebox/internal/pty"
	"amagi-codebox/internal/remote/contract"
	"amagi-codebox/internal/session"
	"amagi-codebox/internal/webui"
)

// Exercise the host, control gate and real ConPTY together. cmd expands the
// environment variable, so seeing its value proves the command was executed.
func TestTerminalWebPlaneConPTYRoundTrip(t *testing.T) {
	app := newTestApp(t)
	tracker, _ := wireClaudeWebPlane(t, app)
	control := wireTestControl(t, app)
	dir := t.TempDir()
	sess := app.Sessions.Create(session.AppTypeCodex, "", "", "", session.ModeEmbedded, dir)
	_, permit, _, err := control.BeginDesktopRun(t.Context(), contract.SessionID(sess.ID))
	if err != nil {
		t.Fatal(err)
	}
	pid, err := app.Pty.StartResolved(sess.ID, platform.ResolvedLaunchSpec{
		AppType: string(sess.AppType), WorkDir: dir, PTYCols: 80, PTYRows: 24,
		BootstrapMode: platform.BootstrapDirectCommand,
		CLI:           platform.ResolvedCLI{Path: os.Getenv("ComSpec"), Args: []string{"/d", "/q"}},
		Env:           platform.ResolvedEnv{Variables: append(os.Environ(), "CODEBOX_PLANE_RESULT=web-plane-round-trip")},
	})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = app.Pty.Close(sess.ID) })
	if err := control.ActivateDesktopRun(t.Context(), permit); err != nil {
		t.Fatal(err)
	}
	app.Sessions.SetPID(sess.ID, pid)
	app.startTerminalWebPlane(sess.ID, sess.AppType, pid)
	t.Cleanup(func() { app.stopClaudeWebPlane(sess.ID) })
	claudePlaneWaitFor(t, "terminal plane available", func() bool {
		return tracker.ProbeWebUI(sess.ID).State == webui.StateAvailable
	})
	port, token := tracker.SessionEndpoint(sess.ID)
	snap, err := app.Sessions.LifecycleSnapshotByID(sess.ID)
	if err != nil {
		t.Fatal(err)
	}
	app.stopWebPlaneForRun(sess.ID, snap.Revisions.Run-1)
	if kept, _ := tracker.SessionEndpoint(sess.ID); kept != port {
		t.Fatal("stale exit removed the current run's web tracker")
	}
	req, err := http.NewRequestWithContext(t.Context(), http.MethodPost, fmt.Sprintf("http://127.0.0.1:%d/api/input", port),
		strings.NewReader(`{"text":"echo %CODEBOX_PLANE_RESULT%","submit":true}`))
	if err != nil {
		t.Fatal(err)
	}
	req.Header.Set("Authorization", "Bearer "+token)
	req.Header.Set("Content-Type", "application/json")
	resp, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("terminal input returned %s", resp.Status)
	}
	claudePlaneWaitFor(t, "command result through web endpoint", func() bool {
		var frame pty.OutputWindow
		return claudePlaneGet(t, port, token, "/api/terminal", &frame) == nil &&
			frame.Cols == 80 && frame.Rows == 24 && bytes.Contains(frame.Data, []byte("web-plane-round-trip"))
	})
	app.stopWebPlaneForRun(sess.ID, snap.Revisions.Run)
	if tracker.GetWebUIStatus(sess.ID).State != webui.StateEnded {
		t.Fatal("current run's exit should end its web tracker")
	}

	// Remote Claude create/restart calls this adapter after PTY commit. Use
	// the same live shell to verify its model picker can read that process.
	remotePort, err := (appClaudeWebUILaunchPlane{app: app}).Start(claudewebui.PlaneConfig{
		SessionID: sess.ID, PID: pid, Token: token, WorkDir: dir,
	})
	if err != nil {
		t.Fatal(err)
	}
	var menuFrame pty.OutputWindow
	if err := claudePlaneGet(t, remotePort, token, "/api/terminal", &menuFrame); err != nil ||
		!bytes.Contains(menuFrame.Data, []byte("web-plane-round-trip")) {
		t.Fatalf("remote Claude could not read its live PTY: %v", err)
	}
}

// TestSessionJSONLPathInRoot_WSLUNCRootAndLinuxWorkDir：UNC 转录根 + Linux
// workDir 的编码落位——tailer 侧 resolvePath 直接拼接（使用 Windows 宿主的 UNC 语义，不访问 WSL）。
func TestSessionJSONLPathInRoot_WSLUNCRootAndLinuxWorkDir(t *testing.T) {
	root, err := platform.WSLToUNCPath("Ubuntu-24.04", "/home/amagi/.claude")
	if err != nil {
		t.Fatalf("WSLToUNCPath: %v", err)
	}
	got := claude.SessionJSONLPathInRoot(root, "/mnt/d/WorkPace/amagi-codebox", "1bdc84ba-0000")
	want := `\\wsl.localhost\Ubuntu-24.04\home\amagi\.claude\projects\-mnt-d-WorkPace-amagi-codebox\1bdc84ba-0000.jsonl`
	if got != want || !filepath.IsAbs(got) {
		t.Fatalf("jsonl path = %q, want %q", got, want)
	}
}

// TestStartClaudeWebPlane_WSLSpec_UsesCrossBoundaryRoot：WSL 目标的会话走跨界
// 转录根解析（2026-11 扩展）：PTY 实际目标经 claudePlaneWSLTargetFn 接缝注入；
// CLAUDE_CONFIG_DIR 为宿主原生路径（Windows 盘符）时原样透传——fixture 可直读，
// 平面起且 tracker 注册。Windows 临时目录是盘符路径，不访问真实 WSL。
func TestStartClaudeWebPlane_WSLSpec_UsesCrossBoundaryRoot(t *testing.T) {
	app := newTestApp(t)
	webuiSvc, _ := wireClaudeWebPlane(t, app)

	origTarget := claudePlaneWSLTargetFn
	claudePlaneWSLTargetFn = func(*App, string) (bool, string, error) {
		return true, "Ubuntu-24.04", nil
	}
	t.Cleanup(func() { claudePlaneWSLTargetFn = origTarget })

	workDir := "/mnt/d/WorkPace/amagi-codebox"
	configDirRoot := t.TempDir()
	const claudeSID = "claude-sid-wsl-0001"
	const sessID = "sess-plane-wsl"
	const fixtureText = "wsl cross-boundary root record"
	writeClaudePlaneFixture(t, configDirRoot, workDir, claudeSID, fixtureText)

	port, err := webui.AllocateFreePort()
	if err != nil {
		t.Fatalf("allocate port: %v", err)
	}
	spec := platform.ResolvedLaunchSpec{
		BootstrapMode: platform.BootstrapWSL,
		WorkDir:       workDir,
		Env:           platform.ResolvedEnv{Variables: []string{"CLAUDE_CONFIG_DIR=" + configDirRoot}},
	}
	app.startClaudeWebPlane(sessID, claudeSID, spec, 222222, port, "test-plane-token-wsl")

	// 宿主无关断言：平面已启动并注册（tracker probing → available）。
	st := webuiSvc.GetWebUIStatus(sessID)
	if st.State != webui.StateProbing && st.State != webui.StateAvailable {
		t.Fatalf("WSL 会话平面应已注册，got state=%s", st.State)
	}
	claudePlaneWaitFor(t, "history 读到跨界根下 fixture", func() bool {
		var h claudePlaneHistory
		if err := claudePlaneGet(t, port, "test-plane-token-wsl", "/api/history", &h); err != nil {
			return false
		}
		return len(h.Items) == 1 && h.Items[0].Text == fixtureText
	})
	app.stopClaudeWebPlane(sessID)
}
