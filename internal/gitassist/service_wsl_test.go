package gitassist

import (
	"context"
	"errors"
	"fmt"
	"os/exec"
	"strings"
	"testing"
	"time"
	"unicode/utf16"
)

// service_wsl_test.go — WSL 会话 git 执行目标（targetFor / 发行版内 git）的离线
// 回归：以假 isLinuxStylePathFn（镜像 Windows 宿主语义）、假 wslTarget 与假
// runGitProcess 驱动同一纯逻辑，不触达真实 git.exe / wsl.exe（macOS CI 可跑；
// 真机链路由 service_wsl_smoke_windows_test.go 覆盖）。
//
// 背景：WSL 会话的 Linux 形态 workDir（/mnt/<drive>/…、/home/…）宿主 git.exe 无法
// 消费，修复前 GitAssist 一律前置拦截（提交/推送面板不可用）。修复后按会话实际
// distro 在发行版内执行 git；本文件冻结：目标定谳规则、发行版内调用的参数形态
//（--exec git -C，stdin 透传）、WSL 特有失败的可操作转译，以及「git 没跑起来」
// 不得被吞成「不是 git 仓库」。

// withWindowsPathSemantics 让 isLinuxStylePathFn 镜像 Windows 宿主判定（/…、~/…、
// 裸 ~ 为 Linux 形态），测试结束还原（非 Windows 宿主生产实现恒 false）。
func withWindowsPathSemantics(t *testing.T) {
	t.Helper()
	prev := isLinuxStylePathFn
	isLinuxStylePathFn = func(workDir string) bool {
		w := strings.TrimSpace(workDir)
		return strings.HasPrefix(w, "/") || strings.HasPrefix(w, "~/") || w == "~"
	}
	t.Cleanup(func() { isLinuxStylePathFn = prev })
}

// fakeGitProcess 记录 runGitProcess 的每次调用，并按「完整参数串」或「子命令名」
// 脚本返回；未命中的调用返回零值（空输出、nil err）。
type fakeGitProcess struct {
	calls     []gitProcess
	responses map[string]gitProcessOutput
}

func (f *fakeGitProcess) install(t *testing.T) {
	t.Helper()
	prev := runGitProcess
	runGitProcess = func(ctx context.Context, p gitProcess) gitProcessOutput {
		f.calls = append(f.calls, p)
		if out, ok := f.responses[strings.Join(p.args, " ")]; ok {
			return out
		}
		if len(p.args) > 0 {
			if out, ok := f.responses[p.args[0]]; ok {
				return out
			}
		}
		return gitProcessOutput{}
	}
	t.Cleanup(func() { runGitProcess = prev })
}

// subcommands 按调用顺序列出完整参数串。
func (f *fakeGitProcess) subcommands() []string {
	names := make([]string, 0, len(f.calls))
	for _, c := range f.calls {
		names = append(names, strings.Join(c.args, " "))
	}
	return names
}

func wslTargetOf(distro string) SessionWSLTarget {
	return func(string) (bool, string, error) { return true, distro, nil }
}

func utf16LE(s string) []byte {
	u := utf16.Encode([]rune(s))
	b := make([]byte, 0, len(u)*2)
	for _, v := range u {
		b = append(b, byte(v), byte(v>>8))
	}
	return b
}

// exitedWith 返回「子进程已启动并以非零状态退出」的捕获（*exec.ExitError 的
// 离线替身：生产 runner 自行填 exited，分类逻辑只看该标志）。
func exitedWith(code int, stderr string) gitProcessOutput {
	return gitProcessOutput{stderr: []byte(stderr), err: fmt.Errorf("exit status %d", code), exited: true}
}

// ---- targetFor：执行目标定谳 ----

func TestTargetFor_WindowsFormAlwaysNative(t *testing.T) {
	withWindowsPathSemantics(t)
	svc := New(nil, nil, nil)
	consulted := false
	svc.wslTarget = func(string) (bool, string, error) {
		consulted = true
		return true, "Ubuntu-24.04", nil
	}
	for _, wd := range []string{`D:\repo`, `\\wsl.localhost\Ubuntu-24.04\home\u\repo`, `C:\a b\c`} {
		tg, err := svc.targetFor("s1", wd)
		if err != nil {
			t.Fatalf("targetFor(%q) unexpected error: %v", wd, err)
		}
		if tg.wslDistro != "" || tg.workDir != wd {
			t.Errorf("targetFor(%q) = %+v, want native git with workDir verbatim", wd, tg)
		}
	}
	if consulted {
		t.Error("Windows-form workDir must not consult the session resolver (host git consumes it directly)")
	}
}

func TestTargetFor_LinuxFormUsesSessionDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	svc := New(nil, nil, nil)
	var gotSession string
	svc.wslTarget = func(id string) (bool, string, error) {
		gotSession = id
		return true, " Ubuntu-24.04 ", nil
	}
	tg, err := svc.targetFor("  s1  ", "/mnt/d/repo")
	if err != nil {
		t.Fatalf("targetFor: %v", err)
	}
	if tg.wslDistro != "Ubuntu-24.04" || tg.workDir != "/mnt/d/repo" {
		t.Errorf("target = %+v, want distro Ubuntu-24.04 (trimmed) + workDir verbatim", tg)
	}
	if gotSession != "s1" {
		t.Errorf("resolver got session %q, want trimmed s1", gotSession)
	}
}

func TestTargetFor_LinuxFormWithoutTargetIsStructuredError(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{}
	fake.install(t)
	const wd = "/mnt/x/repo"

	cases := []struct {
		name    string
		target  SessionWSLTarget
		session string
		wantSub []string // 错误文案必须包含的片段
	}{
		{"no resolver", nil, "s9", []string{linuxStyleWorkDirMarker, wd}},
		{"resolver but empty session", wslTargetOf("Ubuntu-24.04"), "   ", []string{linuxStyleWorkDirMarker, wd}},
		{"resolver error", func(string) (bool, string, error) { return false, "", errors.New("PTY session s9 is unavailable") }, "s9", []string{linuxStyleWorkDirMarker, wd, "s9", "PTY session s9 is unavailable"}},
		{"resolver says not WSL", func(string) (bool, string, error) { return false, "", nil }, "s9", []string{linuxStyleWorkDirMarker, wd, "s9"}},
		{"resolver returns empty distro", func(string) (bool, string, error) { return true, "  ", nil }, "s9", []string{linuxStyleWorkDirMarker, wd, "s9"}},
	}
	for _, tc := range cases {
		svc := New(nil, nil, nil)
		svc.wslTarget = tc.target
		tge, err := svc.targetFor(tc.session, wd)
		if err == nil {
			t.Errorf("%s: targetFor must error, got %+v", tc.name, tge)
			continue
		}
		for _, sub := range tc.wantSub {
			if !strings.Contains(err.Error(), sub) {
				t.Errorf("%s: error %q must mention %q", tc.name, err, sub)
			}
		}
	}
	// 公共入口同样返回结构化错误，且零 git 子进程调用。
	svc := New(nil, nil, nil)
	if _, err := svc.RepoInfo("", wd); err == nil || !strings.Contains(err.Error(), linuxStyleWorkDirMarker) {
		t.Errorf("RepoInfo without target must return the structured pre-check error, got %v", err)
	}
	if _, err := svc.Push("", wd); err == nil {
		t.Error("Push without target must be rejected")
	}
	if len(fake.calls) != 0 {
		t.Fatalf("rejected targets must not spawn any git process, got %v", fake.subcommands())
	}
}

// ---- 发行版内 git：参数形态与结果解析 ----

func TestRepoInfo_RunsGitInsideDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse --is-inside-work-tree":                  {stdout: []byte("true\n")},
		"branch --show-current":                            {stdout: []byte("main\n")},
		"rev-list --left-right --count @{upstream}...HEAD": exitedWith(128, "fatal: no upstream configured for branch 'main'\n"),
		"status --porcelain":                               {stdout: []byte("?? a.txt\nM  b.txt\n M c.txt\n")},
		"remote get-url origin":                            {stdout: []byte("git@github.com:u/r.git\n")},
	}}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")
	const wd = "/mnt/d/WorkPace/feishu-sync"

	info, err := svc.RepoInfo("s1", wd)
	if err != nil {
		t.Fatalf("RepoInfo: %v", err)
	}
	want := RepoStatus{IsGitRepo: true, Branch: "main", Staged: 1, Unstaged: 1, Untracked: 1, RemoteURL: "git@github.com:u/r.git"}
	if info != want {
		t.Errorf("RepoInfo = %+v, want %+v", info, want)
	}
	// 每次子进程都落在会话 distro 内、携带同一 workDir；上游探测失败后不再查上游名。
	wantSeq := []string{"rev-parse --is-inside-work-tree", "branch --show-current", "rev-list --left-right --count @{upstream}...HEAD", "status --porcelain", "remote get-url origin"}
	if got := fake.subcommands(); strings.Join(got, "|") != strings.Join(wantSeq, "|") {
		t.Errorf("git sequence = %v, want %v", got, wantSeq)
	}
	for _, c := range fake.calls {
		if c.wslDistro != "Ubuntu-24.04" || c.workDir != wd {
			t.Errorf("process %+v must run inside Ubuntu-24.04 at %s", c, wd)
		}
	}
}

// ---- RepoInfo：git 没跑起来 ≠ 不是仓库 ----

func TestRepoInfo_LaunchFailureIsErrorNotNotARepo(t *testing.T) {
	withWindowsPathSemantics(t)
	const wd = "/mnt/d/repo"
	svc := New(nil, nil, nil)

	// 发行版未注册：rev-parse 的 relay 诊断必须以错误透出，不得吞成 IsGitRepo=false。
	unregistered := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse": {stdout: utf16LE("\r\n<3>WSL (1 - Wsl/Service) ERROR: Wsl/Service/WSL_E_DISTRO_NOT_FOUND\r\n"), err: errors.New("exit status 255"), exited: true},
	}}
	unregistered.install(t)
	svc.wslTarget = wslTargetOf("NoSuchDistro")
	info, err := svc.RepoInfo("s1", wd)
	if err == nil || !strings.Contains(err.Error(), "不可用") || info.IsGitRepo {
		t.Errorf("unregistered distro must error (not IsGitRepo=false), got info=%+v err=%v", info, err)
	}

	// 发行版内未装 git：同样是错误（带安装提示）。
	bare := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse": exitedWith(1, "<3>WSL (1 - Relay) ERROR: CreateProcessCommon:818: execvpe(git) failed: No such file or directory\n"),
	}}
	bare.install(t)
	svc.wslTarget = wslTargetOf("BareDistro")
	if info, err := svc.RepoInfo("s1", wd); err == nil || !strings.Contains(err.Error(), "apt install git") || info.IsGitRepo {
		t.Errorf("distro without git must error with an install hint, got info=%+v err=%v", info, err)
	}

	// git 真的跑过并报「不是仓库」：维持 IsGitRepo=false、不报错。
	notRepo := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse": exitedWith(128, "fatal: not a git repository (or any of the parent directories): .git\n"),
	}}
	notRepo.install(t)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")
	info, err = svc.RepoInfo("s1", wd)
	if err != nil || info.IsGitRepo {
		t.Errorf("genuine not-a-repo must stay IsGitRepo=false without error, got info=%+v err=%v", info, err)
	}
	if len(notRepo.calls) != 1 {
		t.Errorf("not-a-repo must stop after rev-parse, got %v", notRepo.subcommands())
	}
}

func TestCommitAll_FeedsMessageViaStdinInsideDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")
	const msg = "feat: 中文标题\n\n- key: 值's"

	if err := svc.CommitAll("s1", "/home/u/repo", msg); err != nil {
		t.Fatalf("CommitAll: %v", err)
	}
	if got := fake.subcommands(); strings.Join(got, "|") != "add -A|commit -F -" {
		t.Fatalf("sequence = %v, want add -A then commit -F -", got)
	}
	if fake.calls[0].stdin != "" {
		t.Errorf("git add must not receive stdin, got %q", fake.calls[0].stdin)
	}
	if fake.calls[1].stdin != msg || fake.calls[1].wslDistro != "Ubuntu-24.04" {
		t.Errorf("commit must receive the message verbatim via stdin inside the distro, got %+v", fake.calls[1])
	}
}

func TestPush_InsideDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse --abbrev-ref @{upstream}": {stdout: []byte("origin/main\n")},
		"push":                               {stderr: []byte("To github.com:u/r.git\n   main -> origin/main\n")},
	}}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")

	summary, err := svc.Push("s1", "/home/u/repo")
	if err != nil {
		t.Fatalf("Push: %v", err)
	}
	if summary != "To github.com:u/r.git；main -> origin/main" {
		t.Errorf("summary = %q", summary)
	}
	last := fake.calls[len(fake.calls)-1]
	if last.wslDistro != "Ubuntu-24.04" || strings.Join(last.args, " ") != "push" {
		t.Errorf("push process = %+v, want bare `git push` inside Ubuntu-24.04", last)
	}
}

func TestPush_NoUpstreamSetsUpstreamInsideDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse --abbrev-ref @{upstream}": exitedWith(128, "fatal: no upstream configured"),
		"branch --show-current":              {stdout: []byte("dev\n")},
		"push":                               {stderr: []byte("branch 'dev' set up to track 'origin/dev'.\n")},
	}}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")

	summary, err := svc.Push("s1", "/home/u/repo")
	if err != nil {
		t.Fatalf("Push: %v", err)
	}
	if summary != "branch 'dev' set up to track 'origin/dev'." {
		t.Errorf("summary = %q", summary)
	}
	last := fake.calls[len(fake.calls)-1]
	if strings.Join(last.args, " ") != "push --set-upstream origin dev" {
		t.Errorf("push args = %v, want --set-upstream origin dev", last.args)
	}
}

func TestPush_FailureSurfacesGitStderrInsideDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"rev-parse --abbrev-ref @{upstream}": {stdout: []byte("origin/main\n")},
		"push":                               exitedWith(128, "fatal: could not read from remote repository.\n"),
	}}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")

	_, err := svc.Push("s1", "/home/u/repo")
	if err == nil || err.Error() != "推送失败: fatal: could not read from remote repository." {
		t.Errorf("Push error = %v, want 推送失败 + git stderr detail", err)
	}
}

func TestListBranches_InsideDistro(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{responses: map[string]gitProcessOutput{
		"branch": {stdout: []byte("dev\x00 \nmain\x00*\n")},
	}}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")

	branches, err := svc.ListBranches("s1", "/home/u/repo")
	if err != nil {
		t.Fatalf("ListBranches: %v", err)
	}
	want := []BranchInfo{{Name: "dev"}, {Name: "main", Current: true}}
	if len(branches) != 2 || branches[0] != want[0] || branches[1] != want[1] {
		t.Errorf("branches = %+v, want %+v", branches, want)
	}
}

func TestWSLTarget_RejectsTildeAndControlChars(t *testing.T) {
	withWindowsPathSemantics(t)
	fake := &fakeGitProcess{}
	fake.install(t)
	svc := New(nil, nil, nil)
	svc.wslTarget = wslTargetOf("Ubuntu-24.04")

	for _, wd := range []string{"~", "~/repo", "/a\x00b", "/a\nb"} {
		_, err := svc.RepoInfo("s1", wd)
		if err == nil || !strings.Contains(err.Error(), "绝对 Linux 路径") {
			t.Errorf("RepoInfo(%q) must demand an absolute distro path, got %v", wd, err)
		}
	}
	if err := svc.CommitStaged("s1", "~/repo", "msg"); err == nil || !strings.Contains(err.Error(), "绝对 Linux 路径") {
		t.Errorf("CommitStaged(~/repo) must be rejected before any process, got %v", err)
	}
	if len(fake.calls) != 0 {
		t.Fatalf("tilde-form workDir must not spawn git, got %v", fake.subcommands())
	}
	// distro 名含控制字符同样拒绝（经公共入口，resolver 返回异常 distro）。
	svc.wslTarget = func(string) (bool, string, error) { return true, "Ubuntu\n24.04", nil }
	if _, err := svc.RepoInfo("s1", "/home/u/repo"); err == nil || !strings.Contains(err.Error(), "控制字符") {
		t.Errorf("distro with control chars must be rejected, got %v", err)
	}
}

// ---- 失败归类（纯函数） ----

func TestClassifyGitFailure(t *testing.T) {
	notFound := utf16LE("\r\n<3>WSL (1 - Wsl/Service) ERROR: Wsl/Service/WSL_E_DISTRO_NOT_FOUND\r\n")
	cases := []struct {
		name   string
		p      gitProcess
		out    gitProcessOutput
		ctxErr error
		want   string // Detail 精确值（覆盖转译/透传/超时/回退四类）
		launch bool
	}{
		{
			name:   "git missing inside distro → install hint",
			p:      gitProcess{wslDistro: "Ubuntu-24.04"},
			out:    exitedWith(1, "<3>WSL (32143 - Relay) ERROR: CreateProcessCommon:818: execvpe(git) failed: No such file or directory\n"),
			want:   "WSL 发行版 Ubuntu-24.04 内未找到 git（<3>WSL (32143 - Relay) ERROR: CreateProcessCommon:818: execvpe(git) failed: No such file or directory）；请在发行版内安装 git（如 sudo apt install git）后重试",
			launch: true,
		},
		{
			name:   "distro not registered (UTF-16 on stdout) → unavailable",
			p:      gitProcess{wslDistro: "NoSuchDistro"},
			out:    gitProcessOutput{stdout: notFound, err: errors.New("exit status 255"), exited: true},
			want:   "WSL 发行版 NoSuchDistro 不可用（未注册或已移除）；请在环境检测页核对 WSL 发行版后重试",
			launch: true,
		},
		{
			name:   "other relay error is still a launch failure, text kept",
			p:      gitProcess{wslDistro: "Ubuntu-24.04"},
			out:    exitedWith(128, "<3>WSL (7 - Relay) ERROR: CreateProcessCommon:810: chdir(/x) failed 2\n"),
			want:   "<3>WSL (7 - Relay) ERROR: CreateProcessCommon:810: chdir(/x) failed 2",
			launch: true,
		},
		{
			name:   "plain git stderr passes through (git ran)",
			p:      gitProcess{wslDistro: "Ubuntu-24.04"},
			out:    exitedWith(128, "fatal: not a git repository (or any of the parent directories): .git\n"),
			want:   "fatal: not a git repository (or any of the parent directories): .git",
			launch: false,
		},
		{
			name:   "timeout → bounded description",
			p:      gitProcess{wslDistro: "Ubuntu-24.04"},
			out:    gitProcessOutput{err: errors.New("exit status 128"), exited: true},
			ctxErr: context.DeadlineExceeded,
			want:   "超过 2m0s 未完成，已终止",
			launch: false,
		},
		{
			name:   "native git missing on host → launch failure, stdout ignored",
			p:      gitProcess{workDir: `D:\repo`},
			out:    gitProcessOutput{stdout: []byte("partial listing"), err: &exec.Error{Name: "git", Err: exec.ErrNotFound}},
			want:   "exec: \"git\": executable file not found in %PATH%",
			launch: true,
		},
		{
			name:   "native git exit → detail from stderr only",
			p:      gitProcess{workDir: `D:\repo`},
			out:    gitProcessOutput{stdout: []byte("partial listing"), stderr: []byte("fatal: bad revision\n"), err: errors.New("exit status 128"), exited: true},
			want:   "fatal: bad revision",
			launch: false,
		},
		{
			name:   "WSL stderr in UTF-16 is decoded",
			p:      gitProcess{wslDistro: "Ubuntu-24.04"},
			out:    gitProcessOutput{stderr: utf16LE("fatal: 错误\n"), err: errors.New("exit status 128"), exited: true},
			want:   "fatal: 错误",
			launch: false,
		},
	}
	for _, tc := range cases {
		p := tc.p
		p.args = []string{"rev-parse"}
		f := classifyGitFailure(p, tc.out, 2*time.Minute, tc.ctxErr)
		if f == nil {
			t.Fatalf("%s: nil failure", tc.name)
		}
		if f.Subcommand != "rev-parse" {
			t.Errorf("%s: subcommand = %q", tc.name, f.Subcommand)
		}
		if f.Detail != tc.want {
			t.Errorf("%s:\n got detail %q\nwant detail %q", tc.name, f.Detail, tc.want)
		}
		if f.Launch != tc.launch {
			t.Errorf("%s: Launch = %v, want %v", tc.name, f.Launch, tc.launch)
		}
	}
}

func TestGitFailure_ErrorShapeAndDetailOf(t *testing.T) {
	gf := &gitFailure{Subcommand: "status", Detail: "boom"}
	if gf.Error() != "git status 失败: boom" {
		t.Errorf("Error() = %q", gf.Error())
	}
	if got := gitFailureDetailOf(fmt.Errorf("outer: %w", gf)); got != "boom" {
		t.Errorf("gitFailureDetailOf(wrapped) = %q, want inner detail", got)
	}
	plain := errors.New("工作目录为 WSL/Linux 形态")
	if got := gitFailureDetailOf(plain); got != plain.Error() {
		t.Errorf("gitFailureDetailOf(plain) = %q, want full message", got)
	}
	if gitNotStarted(errors.New("plain")) {
		t.Error("plain errors are not launch failures")
	}
	if gitNotStarted(fmt.Errorf("w: %w", &gitFailure{Subcommand: "x", Detail: "d"})) {
		t.Error("git ran and failed → not a launch failure")
	}
	if !gitNotStarted(fmt.Errorf("w: %w", &gitFailure{Subcommand: "x", Detail: "d", Launch: true})) {
		t.Error("Launch failure must be recognised through wrapping")
	}
}

// ---- 子进程命令形态（buildGitCommand，不启动） ----

func TestBuildGitCommand_ArgvShape(t *testing.T) {
	ctx := context.Background()

	native := buildGitCommand(ctx, gitProcess{workDir: `D:\repo`, args: []string{"status", "--porcelain"}})
	if strings.Join(native.Args, " ") != "git -C D:\\repo status --porcelain" {
		t.Errorf("native argv = %q", native.Args)
	}
	if native.Stdin != nil {
		t.Error("native command without stdin payload must leave Stdin nil")
	}

	wsl := buildGitCommand(ctx, gitProcess{wslDistro: "Ubuntu 22.04 LTS", workDir: "/mnt/d/repo with space", stdin: "msg", args: []string{"commit", "-F", "-"}})
	want := []string{"wsl.exe", "-d", "Ubuntu 22.04 LTS", "--exec", "git", "-C", "/mnt/d/repo with space", "commit", "-F", "-"}
	if strings.Join(wsl.Args, "\x00") != strings.Join(want, "\x00") {
		t.Errorf("wsl argv = %q, want %q", wsl.Args, want)
	}
	// 无 --cd（失败会静默回退默认目录）、无 shell（--exec 直接 exec git）。
	for _, a := range wsl.Args {
		if a == "--cd" || a == "sh" || a == "-lc" || a == "bash" {
			t.Errorf("wsl argv must not use --cd or a shell, got %q", wsl.Args)
			break
		}
	}
	if wsl.Stdin == nil {
		t.Error("commit message must be wired to the process stdin")
	}
}
