// Package gitassist 提供终端会话工作区的 AI 辅助 Git 提交/推送后端：
// 对 session.workDir 所在 git 仓库做状态查询、分支切换、AI 总结变更生成
// 提交信息、提交与推送。AI 用的模型由用户在设置页从已有终端预设中选择
// （settings.CommitSummaryPreset，格式 "provider/preset名"）。
//
// 全部 git 操作通过 exec.CommandContext("git", "-C", workDir, ...) 执行，
// 禁止 shell 拼接；参数独立传递，天然免疫注入。
//
// 执行目标按 workDir 形态定谳（Service.targetFor）：Windows 盘符/UNC 形态由
// 宿主原生 git.exe 直接消费（WSL 会话的盘符形态 workDir 亦然——与既有行为
// 一致，git 身份/凭据沿用宿主侧）；Linux 形态（/mnt/<drive>/…、/home/…）只能
// 来自 WSL 会话，经会话实际目标（SessionWSLTarget：PTY 启动瞬间捕获的 distro）
// 在发行版内执行：wsl.exe -d <distro> --exec git -C <workDir> ...。argv 逐个
// 透传、无 shell、无 --cd（wsl.exe 对 --cd 失败会静默回退到默认目录，git -C
// 则以 fatal 明确失败，不会误操作其它仓库）。distro 不猜测默认值：会话缺失 /
// 非 WSL / 无记录一律返回结构化错误。
package gitassist

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os/exec"
	"strings"
	"time"

	"amagi-codebox/internal/config"
	"amagi-codebox/internal/platform"
	"amagi-codebox/internal/settings"
)

// gitCommandTimeout 常规 git 操作超时；push 走 pushTimeout（网络往返更长）。
const (
	gitCommandTimeout = 30 * time.Second
	pushTimeout       = 2 * time.Minute
	// llmTimeout AI 请求超时（长推理模型可能较慢）。
	llmTimeout = 120 * time.Second
	// maxDiffBytes 完整 diff 的截断上限（约 100KB），超出部分以截断标记结尾。
	maxDiffBytes = 100 * 1024
	// truncationMarker diff 截断时追加的标记。
	truncationMarker = "\n...(截断)"
)

// linuxStyleWorkDirMarker 是 Linux 形态前置拦截错误消息中的稳定标记片段
// （与 internal/paths 的 LinuxStylePathMarker 平行的契约面；前端 GitPanel 经
// 现有错误链直接展示全文，无需依赖此标记，仅供测试锚定）。
const linuxStyleWorkDirMarker = "WSL/Linux 形态"

// isLinuxStylePathFn 是 workDir 路径形态判定接缝（生产 platform.IsLinuxStylePath：
// Windows 宿主实现；非 Windows 宿主恒 false——macOS 上 / 形态是本机原生路径）。
// 包级 var 供 macOS CI 注入镜像 Windows 语义的假实现，驱动同一纯逻辑而不触达
// 真实 wsl.exe。
var isLinuxStylePathFn = platform.IsLinuxStylePath

// validateWorkDirForWindowsGit 前置拦截 Linux 形态 workDir（P4-A1/E7：WSL
// 会话的 ext4//mnt 工作目录 Windows 侧 git.exe 无法消费——/mnt 形态实测
// `fatal: cannot change to '...': No such file or directory`，裸撞 fatal 无从
// 引导）。返回带可操作文案的结构化错误，不执行任何 git.exe 调用。
// /mnt/<drive> 形态同时写入共享 DrvFS advisory（platform.RecordDrvFSAdvisory）。
// 非 Windows 宿主 / 形态即本机原生路径，判定恒否，行为不变。
//
// 现在仅服务「Linux 形态但无 WSL 执行目标」的路径（无会话上下文的调用方
// 如 agent CLI、会话目标解析失败）；能定谳 distro 的会话改在发行版内执行
// git，不再被拦截（见 Service.targetFor）。
func validateWorkDirForWindowsGit(workDir string) error {
	if !isLinuxStylePathFn(workDir) {
		return nil
	}
	if platform.WorkDirMapsToDrvFS(workDir) {
		platform.RecordDrvFSAdvisory(platform.DrvFSAdvisory{
			Source:    "gitassist",
			WorkDir:   workDir,
			MountPath: platform.DrvFSMountPath(workDir),
			Detail:    "Windows 侧 git 无法访问 Linux 形态工作目录，请在 WSL 终端内使用 git",
		})
	}
	return fmt.Errorf("工作目录为 %s（%s），Windows 侧 git 无法访问；请在 WSL 终端内使用 git，或改用 Windows 盘符路径", linuxStyleWorkDirMarker, workDir)
}

// SessionWSLTarget 把会话 ID 解析为该会话 PTY 实际所在的 WSL 发行版（生产
// 注入 pty.Service.SessionWSLTarget：PTY 启动瞬间捕获、不可变；wsl=false 表示
// 会话不是 WSL 目标）。err 非空表示无法确认目标（PTY 服务未就绪 / 会话已释放）。
type SessionWSLTarget func(sessionID string) (wsl bool, distro string, err error)

// Option 是 Service 的可选依赖注入（App 组装期经 NewWithHTTPClient 传入）。
// 不以导出 Setter 形式提供：Service 整体绑定 Wails，Setter 会成为 webview
// 可调用面。
type Option func(*Service)

// WithSessionWSLTarget 注入会话 WSL 目标解析器。缺省 nil：Linux 形态 workDir
// 一律按宿主不可访问拦截（agent CLI 等无会话上下文的调用方即此形态）。
func WithSessionWSLTarget(fn SessionWSLTarget) Option {
	return func(s *Service) { s.wslTarget = fn }
}

// Service 是 AI 辅助 Git 提交/推送服务。cfg 与 settings 由 App 注入；
// apiKeyResolver 把 provider 名解析为明文 API key（App 组装时由
// SecretsService.GetAPIKey 适配注入，参照 vision 导出的 resolver 模式）。
type Service struct {
	cfg            *config.ConfigService
	settings       *settings.Service
	apiKeyResolver func(string) string
	httpClient     *http.Client
	wslTarget      SessionWSLTarget
}

// New 构造 gitassist 服务（无 WSL 目标解析：Linux 形态 workDir 恒被拦截）。
func New(cfg *config.ConfigService, settings *settings.Service, apiKeyResolver func(string) string) *Service {
	return &Service{cfg: cfg, settings: settings, apiKeyResolver: apiKeyResolver}
}

// NewWithHTTPClient 构造带自定义 HTTP 客户端与可选依赖的 gitassist 服务。
func NewWithHTTPClient(cfg *config.ConfigService, settings *settings.Service, resolver func(string) string, client *http.Client, opts ...Option) *Service {
	s := New(cfg, settings, resolver)
	s.httpClient = client
	for _, opt := range opts {
		if opt != nil {
			opt(s)
		}
	}
	return s
}

// RepoStatus 仓库状态快照（前端弹窗展示用）。非 git 仓库时仅 IsGitRepo=false。
type RepoStatus struct {
	IsGitRepo bool   `json:"isGitRepo"`
	Branch    string `json:"branch"`    // 当前分支（detached HEAD 时为空）
	Upstream  string `json:"upstream"`  // 如 "origin/main"；无上游为空
	Ahead     int    `json:"ahead"`     // 领先上游的提交数
	Behind    int    `json:"behind"`    // 落后上游的提交数
	Staged    int    `json:"staged"`    // 已暂存文件数
	Unstaged  int    `json:"unstaged"`  // 未暂存修改文件数
	Untracked int    `json:"untracked"` // 未跟踪文件数
	RemoteURL string `json:"remoteUrl"` // origin 远端地址；无 origin 为空
}

// BranchInfo 分支条目。
type BranchInfo struct {
	Name    string `json:"name"`
	Current bool   `json:"current"`
}

// gitTarget 是一次 git 操作的执行目标。
type gitTarget struct {
	// wslDistro 非空：在 WSL 发行版内执行（Linux 形态 workDir 的唯一出路）；
	// 空：宿主原生 git.exe。
	wslDistro string
	workDir   string
}

// targetFor 定谳 workDir 的 git 执行目标。Windows 盘符/UNC 形态恒走宿主原生
// git（WSL 会话亦然：与修复前行为一致，git 身份/凭据沿用宿主侧）。Linux
// 形态仅 WSL 会话可能产出（原生目标/外部终端模式的 workDir 经宿主校验恒为
// Windows 形态），须经会话实际目标取得 distro：无解析器、无会话 ID、解析
// 失败、非 WSL 目标或无 distro 记录都返回结构化错误，不猜测默认发行版
// （distro 以 PTY 启动瞬间捕获为准；默认值可能在会话启动后变化）。
func (s *Service) targetFor(sessionID, workDir string) (gitTarget, error) {
	if !isLinuxStylePathFn(workDir) {
		return gitTarget{workDir: workDir}, nil
	}
	sessionID = strings.TrimSpace(sessionID)
	if s.wslTarget == nil || sessionID == "" {
		// 无会话上下文：沿用前置拦截（含 DrvFS advisory）。
		return gitTarget{}, validateWorkDirForWindowsGit(workDir)
	}
	wsl, distro, err := s.wslTarget(sessionID)
	if err != nil {
		return gitTarget{}, fmt.Errorf("工作目录为 %s（%s），且无法确认会话 %s 的实际 WSL 目标：%v；请在会话运行期间操作，或在 WSL 终端内使用 git", linuxStyleWorkDirMarker, workDir, sessionID, err)
	}
	distro = strings.TrimSpace(distro)
	if !wsl || distro == "" {
		return gitTarget{}, fmt.Errorf("工作目录为 %s（%s），但会话 %s 不是 WSL 目标或未记录发行版，宿主侧 git 无法访问；请在 WSL 终端内使用 git", linuxStyleWorkDirMarker, workDir, sessionID)
	}
	t := gitTarget{wslDistro: distro, workDir: workDir}
	// 定谳即校验：形态不合法（~ 形态、控制字符）在跑任何 git 之前报错，
	// 不会被 RepoInfo 的「非仓库 → IsGitRepo=false」吞掉。
	if err := validateGitTarget(t); err != nil {
		return gitTarget{}, err
	}
	return t, nil
}

// gitProcess 描述一次 git 子进程（与执行目标无关的参数形态）。
type gitProcess struct {
	wslDistro string
	workDir   string
	stdin     string   // 非空时作为子进程 stdin（git commit -F -）
	args      []string // 不含 "git"、"-C <workDir>" 与 WSL 载体参数
}

// gitProcessOutput 是一次 git 子进程的原始捕获：stdout/stderr 原样字节 + Run
// 的错误。exited 表示子进程已启动并以非零状态退出（*exec.ExitError），区别于
// 根本没启动起来（缺 git / 缺 wsl.exe）。WSL 路径下 stdout/stderr 都可能是
// wsl.exe 自身的 UTF-16 诊断（发行版未注册时走 stdout；relay 错误走 stderr，
// 为 ASCII）。
type gitProcessOutput struct {
	stdout []byte
	stderr []byte
	err    error
	exited bool
}

// runGitProcess 是 git 子进程执行接缝：生产实现 runGitProcessExec；测试注入
// 假实现，在不触达真实 git.exe / wsl.exe 的前提下验证目标分派与参数形态
// （distro 内路径无法在 macOS CI 用真实 WSL 验证）。
var runGitProcess = runGitProcessExec

// runGitProcessExec 用 exec.CommandContext 执行一次 git 子进程。宿主路径：
// git -C <workDir> ...；WSL 路径：wsl.exe -d <distro> --exec git -C <workDir> ...
// （--exec 后的 argv 由 wsl.exe 逐个透传给 Linux 进程，不经任何 shell；Go 的
// Windows 命令行转义 + wsl.exe 的 CommandLineToArgvW 解析保证含空格/引号的
// 路径与分支名原样到达）。
func runGitProcessExec(ctx context.Context, p gitProcess) gitProcessOutput {
	cmd := buildGitCommand(ctx, p)
	var stdout, stderr bytes.Buffer
	cmd.Stdout = &stdout
	cmd.Stderr = &stderr
	// 先 Run 再读缓冲：复合字面量的字段按源码顺序求值，内联 `stdout: stdout.Bytes()`
	// 会在进程跑起来之前就取走空切片。
	err := cmd.Run()
	var exitErr *exec.ExitError
	return gitProcessOutput{stdout: stdout.Bytes(), stderr: stderr.Bytes(), err: err, exited: errors.As(err, &exitErr)}
}

// buildGitCommand 构造（不启动）一次 git 子进程：宿主路径 git -C <workDir> …；
// WSL 路径 wsl.exe -d <distro> --exec git -C <workDir> …。stdin 非空时接入。
func buildGitCommand(ctx context.Context, p gitProcess) *exec.Cmd {
	var cmd *exec.Cmd
	if p.wslDistro == "" {
		cmd = exec.CommandContext(ctx, "git", append([]string{"-C", p.workDir}, p.args...)...)
	} else {
		argv := make([]string, 0, len(p.args)+5)
		argv = append(argv, "-d", p.wslDistro, "--exec", "git", "-C", p.workDir)
		argv = append(argv, p.args...)
		cmd = exec.CommandContext(ctx, "wsl.exe", argv...)
	}
	platform.SuppressConsoleWindow(cmd)
	if p.stdin != "" {
		cmd.Stdin = strings.NewReader(p.stdin)
	}
	return cmd
}

// gitFailure 是 git 子进程非零退出或无法执行时的错误；Detail 是可直接展示
// 给用户的失败说明（git stderr / 超时 / wsl.exe 诊断的可操作转译），调用方
// 经 errors.As 取出后拼接自身语境（如「推送失败: …」）。
//
// Launch 为 true 表示 git 根本没能在目标里跑起来——进程未启动（宿主缺 git、
// wsl.exe 缺失）、或 wsl.exe relay 侧失败（发行版未注册、发行版内无 git）——
// 区别于 git 自身跑起来后非零退出。RepoInfo 据此不把这类失败吞成
// IsGitRepo=false（「不是 git 仓库」只能在 git 真的跑过并这么说时才成立）。
type gitFailure struct {
	Subcommand string
	Detail     string
	Launch     bool
}

func (e *gitFailure) Error() string {
	return fmt.Sprintf("git %s 失败: %s", e.Subcommand, e.Detail)
}

// gitFailureDetailOf 从 execGit/runGit 的错误里取出失败说明；非 gitFailure
// （目标校验错误等）原样返回错误全文。
func gitFailureDetailOf(err error) string {
	var gf *gitFailure
	if errors.As(err, &gf) {
		return gf.Detail
	}
	return err.Error()
}

// gitNotStarted 报告 err 是否为「git 未能在目标里跑起来」的失败（见
// gitFailure.Launch）。
func gitNotStarted(err error) bool {
	var gf *gitFailure
	return errors.As(err, &gf) && gf.Launch
}

// isWSLRelayDiagnostic 报告文本是否为 wsl.exe 自身的 relay 诊断（形如
// `<3>WSL (… - Relay) ERROR: CreateProcessCommon:…` 或 `… WSL_E_…`）：
// 它们只在 git 没能被 exec 起来时出现。
func isWSLRelayDiagnostic(detail string) bool {
	return strings.Contains(detail, "Relay) ERROR") || strings.Contains(detail, "WSL_E_")
}

// classifyGitFailure 把失败时的原始输出归类为 gitFailure。Detail 优先级：
// stderr（WSL 路径经 UTF-16 宽容解码）→ wsl.exe 走 stdout 的诊断（仅 WSL
// 路径；宿主路径的 stdout 是 git 正常输出，不拿来做错误文案）→ 超时 → Run
// 错误。WSL 特有的两类 relay 失败转译为可操作提示：发行版内未装 git
// （execvpe(git) failed）、发行版未注册/已移除（WSL_E_DISTRO_NOT_FOUND）。
func classifyGitFailure(p gitProcess, out gitProcessOutput, timeout time.Duration, ctxErr error) *gitFailure {
	f := &gitFailure{Subcommand: p.args[0]}
	f.Launch = !out.exited // 进程没启动（缺 git / 缺 wsl.exe / 超时前未 start）

	detail := ""
	if p.wslDistro == "" {
		detail = strings.TrimSpace(string(out.stderr))
	} else {
		detail = strings.TrimSpace(platform.DecodeWSLMessage(out.stderr))
		if detail == "" {
			detail = strings.TrimSpace(platform.DecodeWSLMessage(out.stdout))
		}
	}
	if detail == "" {
		switch {
		case ctxErr != nil:
			detail = fmt.Sprintf("超过 %s 未完成，已终止", timeout)
		case out.err != nil:
			detail = out.err.Error()
		}
	}
	if p.wslDistro != "" {
		switch {
		case strings.Contains(detail, "execvpe(git) failed"):
			f.Launch = true
			detail = fmt.Sprintf("WSL 发行版 %s 内未找到 git（%s）；请在发行版内安装 git（如 sudo apt install git）后重试", p.wslDistro, detail)
		case strings.Contains(detail, "WSL_E_DISTRO_NOT_FOUND"):
			f.Launch = true
			detail = fmt.Sprintf("WSL 发行版 %s 不可用（未注册或已移除）；请在环境检测页核对 WSL 发行版后重试", p.wslDistro)
		default:
			f.Launch = f.Launch || isWSLRelayDiagnostic(detail)
		}
	}
	f.Detail = detail
	return f
}

// hasControlChars 报告 s 是否含 ASCII 控制字符（含 NUL/CR/LF）或 DEL：这类
// 值作为 wsl.exe / git 的 argv token 透传没有意义，且 NUL 根本无法进入
// Windows 命令行，入口即拒绝。
func hasControlChars(s string) bool {
	for i := 0; i < len(s); i++ {
		if s[i] < 0x20 || s[i] == 0x7f {
			return true
		}
	}
	return false
}

// validateGitTarget 是目标校验（targetFor 定谳后、execGit 入口各一次）：宿主
// 路径前置拦截 Linux 形态（兜底防未来新增内部调用方绕过 targetFor）；WSL
// 路径要求 distro 非空且 workDir 为 distro 内绝对 Linux 路径——distro 内 git
// 不展开 ~（实测 `git -C '~'` → fatal: cannot change to '~'），启动链已把会话
// workDir 定谳为绝对路径（prepareWSLStartupSpec），这里只接受该形态，不猜
// $HOME。
func validateGitTarget(t gitTarget) error {
	if t.wslDistro == "" {
		return validateWorkDirForWindowsGit(t.workDir)
	}
	if hasControlChars(t.wslDistro) {
		return fmt.Errorf("WSL 发行版名含不支持的控制字符")
	}
	if !strings.HasPrefix(t.workDir, "/") || hasControlChars(t.workDir) {
		return fmt.Errorf("WSL 发行版 %s 内执行 git 需要 distro 内绝对 Linux 路径（/…），收到 %q", t.wslDistro, t.workDir)
	}
	return nil
}

// execGit 对目标执行一个 git 子命令（args 不含 "git" 与 "-C workDir"），返回
// stdout 与 stderr 文本；stdin 非空时喂给子进程。失败返回 *gitFailure。
func execGit(t gitTarget, timeout time.Duration, stdin string, args ...string) (stdout, stderr string, err error) {
	if err := validateGitTarget(t); err != nil {
		return "", "", err
	}
	ctx, cancel := context.WithTimeout(context.Background(), timeout)
	defer cancel()
	p := gitProcess{wslDistro: t.wslDistro, workDir: t.workDir, stdin: stdin, args: args}
	out := runGitProcess(ctx, p)
	if out.err != nil {
		return "", "", classifyGitFailure(p, out, timeout, ctx.Err())
	}
	return string(out.stdout), string(out.stderr), nil
}

// runGit 在目标上执行 git 子命令并返回 stdout。失败时错误信息附带可直接
// 展示给用户的失败说明（git stderr / WSL 诊断转译 / 超时）。
func runGit(t gitTarget, timeout time.Duration, args ...string) (string, error) {
	stdout, _, err := execGit(t, timeout, "", args...)
	return stdout, err
}

// RepoInfo 汇总 workDir 所在仓库状态。sessionID 为 workDir 所属会话：Linux
// 形态 workDir 据此定位 WSL 发行版并在其内执行 git（见 targetFor）；Windows
// 形态忽略。非 git 仓库返回 IsGitRepo=false 而非 error。Linux 形态 workDir
// 无法定谳目标时为 error（不吞成 IsGitRepo=false——那会把形态问题伪装成
// 「不是 git 仓库」，前端拿不到可操作文案）。
func (s *Service) RepoInfo(sessionID, workDir string) (RepoStatus, error) {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return RepoStatus{}, err
	}
	out, err := runGit(t, gitCommandTimeout, "rev-parse", "--is-inside-work-tree")
	if err != nil {
		// git 没能在目标里跑起来（宿主缺 git、发行版不可用 / 内无 git）是错误，
		// 不得伪装成「不是 git 仓库」；只有 git 真的跑过并报非仓库才归为 false。
		if gitNotStarted(err) {
			return RepoStatus{}, err
		}
		return RepoStatus{IsGitRepo: false}, nil
	}
	if strings.TrimSpace(out) != "true" {
		return RepoStatus{IsGitRepo: false}, nil
	}
	status := RepoStatus{IsGitRepo: true}

	if branch, err := runGit(t, gitCommandTimeout, "branch", "--show-current"); err == nil {
		status.Branch = strings.TrimSpace(branch)
	}

	// 上游与 ahead/behind：无上游（新分支/未 push）时保持零值不报错。
	if upstream, err := runGit(t, gitCommandTimeout, "rev-list", "--left-right", "--count", "@{upstream}...HEAD"); err == nil {
		fields := strings.Fields(strings.TrimSpace(upstream))
		if len(fields) == 2 {
			// left = 仅上游有的提交（behind），right = 仅本地有的提交（ahead）；
			// rev-list --count 输出形态固定，解析失败保持零值不构成错误路径。
			_, _ = fmt.Sscanf(fields[0], "%d", &status.Behind)
			_, _ = fmt.Sscanf(fields[1], "%d", &status.Ahead)
			if upstreamRef, err := runGit(t, gitCommandTimeout, "rev-parse", "--abbrev-ref", "@{upstream}"); err == nil {
				status.Upstream = strings.TrimSpace(upstreamRef)
			}
		}
	}

	porcelain, err := runGit(t, gitCommandTimeout, "status", "--porcelain")
	if err != nil {
		return RepoStatus{}, fmt.Errorf("读取仓库状态失败: %w", err)
	}
	for _, line := range strings.Split(porcelain, "\n") {
		if len(line) < 2 {
			continue
		}
		x, y := line[0], line[1]
		switch {
		case x == '?' && y == '?':
			status.Untracked++
		default:
			if x != ' ' {
				status.Staged++
			}
			if y != ' ' {
				status.Unstaged++
			}
		}
	}

	if url, err := runGit(t, gitCommandTimeout, "remote", "get-url", "origin"); err == nil {
		status.RemoteURL = strings.TrimSpace(url)
	}
	return status, nil
}

// ListBranches 列出本地分支，Current 标记当前分支（sessionID 语义见 RepoInfo）。
func (s *Service) ListBranches(sessionID, workDir string) ([]BranchInfo, error) {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return nil, err
	}
	out, err := runGit(t, gitCommandTimeout, "branch", "--format=%(refname:short)%00%(HEAD)")
	if err != nil {
		return nil, fmt.Errorf("读取分支列表失败: %w", err)
	}
	branches := []BranchInfo{}
	for _, line := range strings.Split(out, "\n") {
		line = strings.TrimRight(line, "\r")
		if line == "" {
			continue
		}
		parts := strings.SplitN(line, "\x00", 2)
		info := BranchInfo{Name: parts[0]}
		if len(parts) == 2 && parts[1] == "*" {
			info.Current = true
		}
		branches = append(branches, info)
	}
	return branches, nil
}

// validateBranchName 按 git refname 规则做保守校验：以 - 开头（会被当选项）、
// 含空白/非法字符、".."、"@{"、".lock" 结尾等一律拒绝，防止参数被误解析。
func validateBranchName(branch string) error {
	if strings.TrimSpace(branch) != branch || branch == "" {
		return errors.New("分支名不能为空或含首尾空白")
	}
	if strings.HasPrefix(branch, "-") {
		return errors.New("分支名不能以 - 开头")
	}
	if strings.ContainsAny(branch, " \t\n\r~^:?*[\\") {
		return errors.New("分支名包含非法字符（空白、~ ^ : ? * [ \\ 等）")
	}
	if strings.Contains(branch, "..") || strings.Contains(branch, "@{") {
		return errors.New("分支名包含非法序列（.. 或 @{）")
	}
	if strings.HasSuffix(branch, "/") || strings.HasSuffix(branch, ".lock") || strings.HasSuffix(branch, ".") {
		return errors.New("分支名不能以 / 、. 或 .lock 结尾")
	}
	return nil
}

// SwitchBranch 切换本地分支。分支名先做非法字符校验再执行 git switch。
func (s *Service) SwitchBranch(sessionID, workDir, branch string) error {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return err
	}
	if err := validateBranchName(branch); err != nil {
		return fmt.Errorf("分支名非法: %w", err)
	}
	if _, err := runGit(t, gitCommandTimeout, "switch", branch); err != nil {
		return fmt.Errorf("切换分支失败: %w", err)
	}
	return nil
}

// commitMessageSystemPrompt 是提交信息生成的 system prompt（中文），
// 风格对齐仓库既有提交样例（type(scope): 主题 + "- key: 变更点" 要点列表）。
const commitMessageSystemPrompt = `你是 Git 提交信息撰写助手。根据【最近提交风格】与【本次变更】输出一条提交信息：
- 首行 "type(scope): 主题"（type 如 feat/fix/docs/refactor/chore；scope 与主题用中文，主题不超过 50 字）
- 空行后以 "- key: 变更点" 形式列 3-6 条要点；key 从变更内容提炼（如 description/模块名/修复项），每个 key 尽量不重复
- 版本号变化写成 "模块: a.b.c -> d.e.f"
- 直接输出提交信息本身，禁止代码块包裹或任何解释`

// SummarizeDiff 调用设置页选定的终端预设（OpenAI 兼容 /chat/completions）
// 总结本次变更并生成提交信息，原样返回模型输出。untracked 文件只列文件名、
// 不读内容；完整 diff 截断到约 100KB 防止超大变更打爆上下文。
func (s *Service) SummarizeDiff(sessionID, workDir string) (string, error) {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return "", err
	}
	// 1. 解析 settings 中的 preset 引用。
	ref := s.settings.GetCommitSummaryPreset()
	if ref == "" {
		return "", errors.New("请先在设置页选择提交总结模型")
	}
	parts := strings.SplitN(ref, "/", 2)
	if len(parts) != 2 || parts[0] == "" || parts[1] == "" {
		return "", fmt.Errorf("提交总结模型引用格式非法（%q），应为 provider/preset名，请在设置页重新选择", ref)
	}
	providerName, presetName := parts[0], parts[1]

	provider, ok := s.cfg.GetProviders()[providerName]
	if !ok {
		return "", fmt.Errorf("提交总结模型引用的 Provider %q 不存在，请在设置页重新选择", providerName)
	}
	if !strings.EqualFold(provider.EffectiveType(), "openai") {
		return "", errors.New("当前仅支持 OpenAI 兼容 Provider 的预设")
	}

	preset, ok := s.findTerminalPreset(providerName, presetName)
	if !ok {
		return "", fmt.Errorf("预设 %q 不存在（Provider %q），请在设置页重新选择", presetName, providerName)
	}

	model := preset.Model
	if model == "" {
		model = provider.DefaultModel
	}
	if model == "" {
		return "", fmt.Errorf("预设 %q 与 Provider %q 均未配置模型，无法生成提交信息", presetName, providerName)
	}

	// 运行时 HTTP 消费端按仓库约定使用归一化后的 base URL（EffectiveBaseURL，
	// 剥离 /chat/completions 后缀与尾斜杠），再统一拼接 /chat/completions，
	// 保证用户粘贴完整端点时不会出现双重后缀。
	baseURL := strings.TrimRight(provider.EffectiveBaseURL("openai"), "/")
	if baseURL == "" {
		return "", fmt.Errorf("Provider %q 未配置 BaseURL，无法生成提交信息", providerName)
	}

	var apiKey string
	if s.apiKeyResolver != nil {
		apiKey = strings.TrimSpace(s.apiKeyResolver(providerName))
	}
	if apiKey == "" {
		return "", fmt.Errorf("Provider %q 未配置 API Key，无法生成提交信息", providerName)
	}

	// 2. 收集变更材料（风格参考 + 文件清单 + diff）。
	var userPrompt strings.Builder
	userPrompt.WriteString("【最近提交风格】\n")
	if logOut, err := runGit(t, gitCommandTimeout, "log", "-8", "--pretty=format:%s"); err == nil && strings.TrimSpace(logOut) != "" {
		userPrompt.WriteString(logOut)
	} else {
		userPrompt.WriteString("（无历史提交）")
	}
	userPrompt.WriteString("\n\n【本次变更文件清单】\n")
	porcelain, err := runGit(t, gitCommandTimeout, "status", "--porcelain")
	if err != nil {
		return "", fmt.Errorf("读取仓库状态失败: %w", err)
	}
	untracked := []string{}
	if strings.TrimSpace(porcelain) == "" {
		userPrompt.WriteString("（无变更文件）")
	} else {
		for _, line := range strings.Split(porcelain, "\n") {
			if len(line) < 4 {
				continue
			}
			xy, file := line[:2], strings.TrimSpace(line[3:])
			userPrompt.WriteString(xy + " " + file + "\n")
			if strings.HasPrefix(xy, "??") {
				untracked = append(untracked, file)
			}
		}
	}
	if len(untracked) > 0 {
		userPrompt.WriteString("\n【未跟踪文件】（仅文件名，内容未知）\n")
		userPrompt.WriteString(strings.Join(untracked, "\n"))
	}

	userPrompt.WriteString("\n\n【变更统计】\n")
	if statOut, err := runGit(t, gitCommandTimeout, "diff", "HEAD", "--stat"); err == nil {
		userPrompt.WriteString(statOut)
	} else {
		userPrompt.WriteString("（暂无 diff）")
	}

	userPrompt.WriteString("\n\n【完整 diff】\n")
	if diffOut, err := runGit(t, gitCommandTimeout, "diff", "HEAD"); err == nil && diffOut != "" {
		userPrompt.WriteString(truncateBytes(diffOut, maxDiffBytes))
	} else {
		userPrompt.WriteString("（暂无 diff，仅未跟踪文件）")
	}

	// 3. 组装 OpenAI 兼容 chat/completions 请求，透传 preset 推理参数。
	body := map[string]any{
		"model": model,
		"messages": []map[string]string{
			{"role": "system", "content": commitMessageSystemPrompt},
			{"role": "user", "content": userPrompt.String()},
		},
	}
	// 透传 preset parameters 里的推理参数（仅非零字段，与视觉导出契约口径一致）。
	p := preset.Parameters
	if p.ReasoningEffort != "" {
		body["reasoning_effort"] = p.ReasoningEffort
	}
	if p.MaxTokens != 0 {
		body["max_tokens"] = p.MaxTokens
	}
	if p.Temperature != 0 {
		body["temperature"] = p.Temperature
	}
	if p.TopP != 0 {
		body["top_p"] = p.TopP
	}
	payload, err := json.Marshal(body)
	if err != nil {
		return "", fmt.Errorf("构造请求失败: %w", err)
	}

	ctx, cancel := context.WithTimeout(context.Background(), llmTimeout)
	defer cancel()
	url := baseURL + "/chat/completions"
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, url, bytes.NewReader(payload))
	if err != nil {
		return "", fmt.Errorf("构造请求失败: %w", err)
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+apiKey)

	client := s.httpClient
	if client == nil {
		client = http.DefaultClient
	}
	resp, err := client.Do(req)
	if err != nil {
		return "", fmt.Errorf("请求提交总结模型失败（%s）: %w", url, err)
	}
	defer resp.Body.Close()
	respBody, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return "", fmt.Errorf("读取模型响应失败: %w", err)
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("提交总结模型返回错误（HTTP %d）: %s", resp.StatusCode, extractAPIErrorMessage(respBody))
	}

	var completion struct {
		Choices []struct {
			Message struct {
				Content string `json:"content"`
			} `json:"message"`
		} `json:"choices"`
	}
	if err := json.Unmarshal(respBody, &completion); err != nil {
		return "", fmt.Errorf("解析模型响应失败: %w", err)
	}
	if len(completion.Choices) == 0 {
		return "", errors.New("模型响应中没有 choices，无法生成提交信息")
	}
	return completion.Choices[0].Message.Content, nil
}

// findTerminalPreset 在两个公共桶（anthropic/openai）里按稳定 key（provider/preset）
// 或 Name+Provider 匹配查找终端预设。
func (s *Service) findTerminalPreset(providerName, presetName string) (config.TerminalPreset, bool) {
	for _, bucket := range []string{"anthropic", "openai"} {
		presets, err := s.cfg.GetTerminalPresets(bucket)
		if err != nil {
			continue
		}
		if tp, ok := presets[providerName+"/"+presetName]; ok {
			return tp, true
		}
		for _, tp := range presets {
			if tp.Provider == providerName && tp.Name == presetName {
				return tp, true
			}
		}
	}
	return config.TerminalPreset{}, false
}

// extractAPIErrorMessage 从 OpenAI 兼容错误响应体中提取 error.message；
// 提取不到时返回截断后的原始响应。
func extractAPIErrorMessage(body []byte) string {
	var errResp struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
	}
	if err := json.Unmarshal(body, &errResp); err == nil && errResp.Error.Message != "" {
		return errResp.Error.Message
	}
	msg := strings.TrimSpace(string(body))
	if len(msg) > 500 {
		msg = msg[:500] + "..."
	}
	return msg
}

// truncateBytes 按字节截断（遵守 maxBytes 上限），超出时追加截断标记。
func truncateBytes(s string, maxBytes int) string {
	if len(s) <= maxBytes {
		return s
	}
	// 回退到最后一个完整 UTF-8 序列边界，避免中文被切出乱码。
	cut := maxBytes
	for cut > 0 && !utf8RuneStart(s[cut]) {
		cut--
	}
	return s[:cut] + truncationMarker
}

func utf8RuneStart(b byte) bool {
	return b&0xC0 != 0x80
}

// commitViaStdin 用 git commit -F - 从 stdin 读取提交信息（多行/特殊字符
// 安全，不经命令行参数，无注入与转义问题；WSL 路径下 stdin 由 wsl.exe 原样
// 转发给 Linux 侧 git）。
func commitViaStdin(t gitTarget, message string) error {
	if _, _, err := execGit(t, gitCommandTimeout, message, "commit", "-F", "-"); err != nil {
		return fmt.Errorf("提交失败: %s", gitFailureDetailOf(err))
	}
	return nil
}

// CommitAll 暂存全部变更（git add -A，含 untracked）后提交。
func (s *Service) CommitAll(sessionID, workDir, message string) error {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return err
	}
	if strings.TrimSpace(message) == "" {
		return errors.New("提交信息不能为空")
	}
	if _, err := runGit(t, gitCommandTimeout, "add", "-A"); err != nil {
		return fmt.Errorf("暂存变更失败: %w", err)
	}
	return commitViaStdin(t, message)
}

// CommitStaged 仅提交已暂存变更（不执行 git add）。
func (s *Service) CommitStaged(sessionID, workDir, message string) error {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return err
	}
	if strings.TrimSpace(message) == "" {
		return errors.New("提交信息不能为空")
	}
	return commitViaStdin(t, message)
}

// Push 推送当前分支。无上游时自动 git push --set-upstream origin <branch>。
// 返回值是 git push stderr 中的推送摘要（如 "main -> origin/main"）。
func (s *Service) Push(sessionID, workDir string) (string, error) {
	t, err := s.targetFor(sessionID, workDir)
	if err != nil {
		return "", err
	}
	push := func(args ...string) (string, error) {
		_, stderr, err := execGit(t, pushTimeout, "", append([]string{"push"}, args...)...)
		if err != nil {
			return "", fmt.Errorf("推送失败: %s", gitFailureDetailOf(err))
		}
		return strings.TrimSpace(stderr), nil
	}

	// 无上游分支时自动 --set-upstream origin <branch>。
	if _, err := runGit(t, gitCommandTimeout, "rev-parse", "--abbrev-ref", "@{upstream}"); err != nil {
		branch, berr := runGit(t, gitCommandTimeout, "branch", "--show-current")
		if berr != nil || strings.TrimSpace(branch) == "" {
			return "", errors.New("当前无上游分支且处于 detached HEAD，无法推送")
		}
		summary, err := push("--set-upstream", "origin", strings.TrimSpace(branch))
		if err != nil {
			return "", err
		}
		return joinPushSummary(summary), nil
	}
	summary, err := push()
	if err != nil {
		return "", err
	}
	return joinPushSummary(summary), nil
}

// joinPushSummary 把 stderr 摘要压成单行展示；空摘要回退固定成功文案。
func joinPushSummary(summary string) string {
	lines := []string{}
	for _, l := range strings.Split(summary, "\n") {
		if l = strings.TrimSpace(l); l != "" {
			lines = append(lines, l)
		}
	}
	if len(lines) == 0 {
		return "推送成功"
	}
	return strings.Join(lines, "；")
}
