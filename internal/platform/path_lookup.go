package platform

import (
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"sort"
	"strconv"
	"strings"
)

var darwinBaselinePATH = []string{"/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin", "/usr/sbin", "/sbin"}

// ControlDarwinBaselinePATH swaps the darwin controlled baseline PATH
// directories (defaults: /opt/homebrew/bin, /usr/local/bin, /usr/bin, /bin,
// /usr/sbin, /sbin) for the remainder of the current process and returns a
// restore function. It exists so tests OUTSIDE this package can isolate
// resolution from real host binaries living under those directories (e.g.
// production code must not call it. Not safe for concurrent use.
func ControlDarwinBaselinePATH(dirs []string) (restore func()) {
	previous := darwinBaselinePATH
	darwinBaselinePATH = append([]string(nil), dirs...)
	return func() { darwinBaselinePATH = previous }
}

var pathLookupUserHomeDir = os.UserHomeDir
var darwinSystemApplicationsDir = "/Applications"
var windowsCodexBundle = registeredWindowsCodexCLI

func resolveExecutableWithEnvForOS(osName string, command string, env []string) (string, string) {
	if resolved, source := resolveControlledCLI(osName, command, env); resolved != "" {
		return resolved, source
	}
	if osName == "darwin" {
		if resolved := resolveCommandViaShellFallback(command, env, nil); resolved != "" {
			return resolved, "fallback"
		}
	}
	if osName == currentOS() {
		if resolved, err := exec.LookPath(command); err == nil {
			return resolved, "ambient-path"
		}
	}
	return "", "missing"
}

// Shared by version checks, direct launches and embedded session resolution.
func resolveControlledCLI(osName, command string, env []string) (string, string) {
	resolved := resolveCommandPathForOS(osName, command, env)
	if isAbsoluteOrExplicitPath(command) {
		return resolved, "explicit-path"
	}
	if strings.EqualFold(command, "codex") {
		switch osName {
		case "windows":
			if resolved == "" || isWindowsCodexInstallPath(resolved, env) {
				if bundle := windowsCodexBundle(); bundle != "" {
					return bundle, "app-bundle"
				}
			}
			if isWindowsPackagedCodex(resolved) {
				return resolved, "app-bundle"
			}
		case "darwin":
			dir := filepath.Dir(resolved)
			app := filepath.Base(filepath.Dir(filepath.Dir(dir)))
			if filepath.Base(dir) == "Resources" && filepath.Base(filepath.Dir(dir)) == "Contents" &&
				(app == "Codex.app" || app == "ChatGPT.app") {
				return resolved, "app-bundle"
			}
			if resolved == "" || shouldPreferDarwinCodexAppBundle(command, resolved) {
				if bundle := resolveDarwinCodexAppBundle(command, env); bundle != "" {
					return bundle, "app-bundle"
				}
			}
		}
	}
	if osName == "windows" && strings.EqualFold(command, "agy") {
		if local := envValue(env, "LOCALAPPDATA"); resolved == "" && filepath.IsAbs(local) {
			path := filepath.Join(local, "agy", "bin", "agy.exe")
			if fileExists(path) {
				return path, "agy-install-dir"
			}
		}
		for _, desktop := range WindowsAntigravityDesktopDirs(env) {
			bundled := filepath.Join(desktop, "resources", "bin", "agy.exe")
			if strings.EqualFold(resolved, bundled) || (resolved == "" && fileExists(bundled)) {
				return bundled, "app-bundle"
			}
		}
	}
	if resolved != "" {
		return resolved, "path-search"
	}
	return "", "missing"
}

func isWindowsCodexInstallPath(path string, env []string) bool {
	dir := filepath.Dir(path)
	for _, known := range windowsNPMGlobalPrefixCandidates(env) {
		if strings.EqualFold(dir, known) {
			return true
		}
	}
	// Node version managers also install global shims beside node_modules.
	if fileExists(filepath.Join(dir, "node_modules", "@openai", "codex", "package.json")) {
		return true
	}
	for _, key := range []string{"USERPROFILE", "HOME"} {
		if home := envValue(env, key); home != "" && strings.EqualFold(dir, filepath.Join(home, ".local", "bin")) {
			return true
		}
	}
	return isWindowsPackagedCodex(path)
}

func isWindowsPackagedCodex(path string) bool {
	parent := filepath.Dir(filepath.Dir(filepath.Dir(path)))
	pkg := strings.ToLower(filepath.Base(parent))
	return strings.EqualFold(filepath.Base(filepath.Dir(parent)), "WindowsApps") &&
		strings.HasPrefix(pkg, "openai.codex_") && strings.HasSuffix(pkg, "__2p2nqsd0c76g0") &&
		strings.EqualFold(path, filepath.Join(parent, "app", "resources", "codex.exe"))
}

// WindowsAntigravityDesktopDirs lists verified desktop installations. Some
// versions ship only the language server and need a separate terminal client.
func WindowsAntigravityDesktopDirs(env []string) []string {
	var dirs []string
	for _, key := range []string{"LOCALAPPDATA", "ProgramFiles"} {
		root := envValue(env, key)
		if !filepath.IsAbs(root) {
			continue
		}
		if key == "LOCALAPPDATA" {
			root = filepath.Join(root, "Programs")
		}
		dir := filepath.Join(root, "antigravity")
		if fileExists(filepath.Join(dir, "Antigravity.exe")) {
			dirs = append(dirs, dir)
		}
	}
	return dirs
}

// shouldPreferDarwinCodexAppBundle identifies installation paths that commonly
// belong to the legacy standalone CLI channels. A caller-supplied executable
// in an arbitrary directory remains an explicit override (and keeps tests and
// managed enterprise wrappers viable), while known npm/Homebrew/user-bin shims
// cannot shadow the desktop-bundled Codex.
func shouldPreferDarwinCodexAppBundle(command, resolvedPath string) bool {
	if !strings.EqualFold(strings.TrimSpace(command), "codex") || strings.TrimSpace(resolvedPath) == "" {
		return false
	}
	normalized := strings.ToLower(filepath.ToSlash(filepath.Clean(resolvedPath)))
	for _, marker := range []string{
		"/.local/node/bin/",
		"/.local/bin/",
		"/.npm-global/bin/",
		"/.nvm/versions/node/",
		"/.fnm/node-versions/",
		"/.fnm/aliases/",
		"/.local/share/fnm/",
		"/.volta/bin/",
		"/.asdf/installs/nodejs/",
		"/.local/share/pnpm/",
		"/.bun/bin/",
		"/opt/homebrew/bin/",
		"/usr/local/bin/",
	} {
		if strings.Contains(normalized, marker) {
			return true
		}
	}
	return false
}

func BuildEffectiveEnv(env []string) []string {
	vars, _, _, _ := buildEffectiveEnvForOS(currentOS(), env)
	return vars
}

func currentOS() string {
	return runtime.GOOS
}

func resolveCommandPathForOS(osName string, command string, env []string) string {
	return resolveCommandPathForOSWithOptions(osName, command, env, true)
}

func resolveCommandPathForOSWithOptions(osName string, command string, env []string, preferDefault bool) string {
	trimmed := strings.TrimSpace(command)
	if trimmed == "" {
		return ""
	}
	if isAbsoluteOrExplicitPath(trimmed) {
		if fileExists(trimmed) {
			return trimmed
		}
		return ""
	}
	if preferDefault {
		if resolved := resolvePreferredDefaultCommandPathForOS(osName, trimmed, env); resolved != "" {
			return resolved
		}
	}

	_, pathValue, _, _ := buildEffectiveEnvForOS(osName, env)
	for _, dir := range splitPathListForOS(osName, pathValue) {
		if strings.TrimSpace(dir) == "" {
			continue
		}
		candidate := filepath.Join(dir, trimmed)
		if osName == "windows" && filepath.Ext(candidate) == "" {
			// On Windows, check executable extensions first (.exe, .cmd, .bat)
			// before the bare filename. npm creates extensionless POSIX shell
			// shims alongside .cmd wrappers; the extensionless file is not a
			// valid Win32 executable and must not shadow the real wrapper.
			for _, ext := range []string{".exe", ".cmd", ".bat"} {
				if fileExists(candidate + ext) {
					return candidate + ext
				}
			}
		}
		if fileExists(candidate) {
			return candidate
		}
	}
	if osName == "windows" && strings.EqualFold(trimmed, "claude") {
		if resolved := firstExistingWindowsClaudePackageBinaryFallback(env); resolved != "" {
			return resolved
		}
	}
	return ""
}

func resolveCommandPathWithoutPreferredDefaultForOS(osName string, command string, env []string) string {
	return resolveCommandPathForOSWithOptions(osName, command, env, false)
}

func buildEffectiveEnvForOS(osName string, env []string) ([]string, string, []string, []string) {
	vars := append([]string(nil), env...)
	callerPATH := envValue(vars, "PATH")
	callerProvidedPATH := hasEnvValue(vars, "PATH")
	inheritedPATH := os.Getenv("PATH")

	pathSources := []string{}

	addedEntries := []string{}
	callerEntries := []string{}
	inheritedEntries := []string{}
	seen := map[string]struct{}{}
	for _, entry := range splitPathListForOS(osName, callerPATH) {
		trimmed := strings.TrimSpace(entry)
		if trimmed == "" {
			continue
		}
		key := normalizePathKey(trimmed, osName)
		if _, ok := seen[key]; ok {
			continue
		}
		seen[key] = struct{}{}
		callerEntries = append(callerEntries, trimmed)
	}

	entries := make([]string, 0, len(callerEntries)+len(inheritedEntries)+len(darwinBaselinePATH)+2)
	entries = append(entries, callerEntries...)
	if len(callerEntries) > 0 {
		pathSources = append(pathSources, "app-env")
	}

	if osName == "darwin" {
		for _, entry := range darwinControlledPATHCandidates(vars) {
			key := normalizePathKey(entry, osName)
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			entries = append(entries, entry)
			addedEntries = append(addedEntries, entry)
		}
		if len(addedEntries) > 0 {
			pathSources = append(pathSources, "controlled-additions")
		}
	}

	if osName == "windows" {
		for _, entry := range windowsControlledPATHCandidates(vars) {
			key := normalizePathKey(entry, osName)
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			entries = append(entries, entry)
			addedEntries = append(addedEntries, entry)
		}
		if len(addedEntries) > 0 {
			pathSources = append(pathSources, "controlled-additions")
		}
	}

	if !callerProvidedPATH {
		for _, entry := range splitPathListForOS(osName, inheritedPATH) {
			trimmed := strings.TrimSpace(entry)
			if trimmed == "" {
				continue
			}
			key := normalizePathKey(trimmed, osName)
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			inheritedEntries = append(inheritedEntries, trimmed)
		}
	}

	entries = append(entries, inheritedEntries...)
	if len(inheritedEntries) > 0 {
		pathSources = append(pathSources, "inherited")
	}

	effectivePATH := strings.Join(entries, pathListSeparatorForOS(osName))
	vars = setEnvValue(vars, "PATH", effectivePATH)
	return vars, effectivePATH, addedEntries, pathSources
}

func resolvePreferredDefaultCommandPathForOS(osName string, command string, env []string) string {
	if osName != "darwin" || command != "claude" {
		return ""
	}
	for _, dir := range userNativeBinCandidatesForOS(osName, env) {
		candidate := filepath.Join(dir, command)
		if fileExists(candidate) {
			return candidate
		}
	}
	return ""
}

func darwinControlledPATHCandidates(env []string) []string {
	candidates := append([]string{}, userLocalBinCandidatesForOS("darwin", env)...)
	candidates = append(candidates, darwinBaselinePATH...)
	return candidates
}

func userLocalBinCandidatesForOS(osName string, env []string) []string {
	candidates := userBinCandidatesForOS(osName, env, [][]string{{".local", "bin"}})
	// fnm-managed bin dirs must precede ~/.local/node/bin: a terminal
	// `npm install -g` lands in the fnm-managed prefix, and GUI processes
	// cannot see the per-shell multishell PATH that `fnm env` injects.
	// Without these candidates resolution falls back to stale ad-hoc
	// copies in ~/.local/node/bin and diverges from what a terminal runs.
	candidates = append(candidates, fnmControlledBinCandidatesForOS(osName, env)...)
	candidates = append(candidates, userBinCandidatesForOS(osName, env, [][]string{
		{".local", "node", "bin"},
		{".npm-global", "bin"},
	})...)
	return candidates
}

func userNativeBinCandidatesForOS(osName string, env []string) []string {
	return userBinCandidatesForOS(osName, env, [][]string{{".local", "bin"}})
}

// fnmControlledBinCandidatesForOS returns the stable bin directories managed
// by fnm (Fast Node Manager): the default alias first, then every installed
// node version from newest to oldest.
//
// GUI-launched processes never see the per-shell multishell PATH that
// `fnm env` injects into interactive shells, so binaries installed from a
// terminal via `npm install -g` into the fnm-managed prefix stay invisible
// and resolution falls back to stale ad-hoc copies such as ~/.local/node/bin.
// Surfacing the stable fnm directories keeps detection and launch aligned
// with what a default terminal shell would run.
func fnmControlledBinCandidatesForOS(osName string, env []string) []string {
	if osName != "darwin" {
		return nil
	}
	base := firstExistingFNMBaseDir(env)
	if base == "" {
		return nil
	}
	candidates := []string{}
	seen := map[string]struct{}{}
	appendCandidate := func(dir string) {
		dir = filepath.Clean(dir)
		key := normalizePathKey(dir, osName)
		if resolved, err := filepath.EvalSymlinks(dir); err == nil {
			key = normalizePathKey(resolved, osName)
		}
		if _, ok := seen[key]; ok {
			return
		}
		seen[key] = struct{}{}
		candidates = append(candidates, dir)
	}
	if dir := filepath.Join(base, "aliases", "default", "bin"); dirExists(dir) {
		appendCandidate(dir)
	}
	installed, err := filepath.Glob(filepath.Join(base, "node-versions", "*", "installation", "bin"))
	if err != nil {
		return candidates
	}
	sort.Slice(installed, func(i, j int) bool {
		return compareNodeVersionDir(installed[i], installed[j]) > 0
	})
	for _, dir := range installed {
		appendCandidate(dir)
	}
	return candidates
}

// firstExistingFNMBaseDir mirrors fnm's base-dir resolution: FNM_DIR wins
// when set, otherwise the XDG data dir, the legacy ~/.fnm and the macOS data
// dir are probed in turn and the first existing directory wins. Home
// resolution follows the same precedence as userBinCandidatesForOS.
func firstExistingFNMBaseDir(env []string) string {
	candidates := []string{}
	if value := strings.TrimSpace(envValue(env, "FNM_DIR")); value != "" {
		candidates = append(candidates, value)
	}
	homes := []string{}
	for _, key := range []string{"HOME", "USERPROFILE"} {
		if home := strings.TrimSpace(envValue(env, key)); home != "" {
			homes = append(homes, home)
		}
	}
	if home, err := pathLookupUserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		homes = append(homes, home)
	}
	for _, home := range homes {
		for _, suffix := range [][]string{
			{".local", "share", "fnm"},
			{".fnm"},
			{"Library", "Application Support", "fnm"},
		} {
			candidates = append(candidates, filepath.Join(append([]string{home}, suffix...)...))
		}
	}
	for _, candidate := range candidates {
		if dirExists(candidate) {
			return filepath.Clean(candidate)
		}
	}
	return ""
}

// compareNodeVersionDir orders fnm node-version bin dirs by semantic version
// so that newer installs win PATH-search precedence (v10.0.0 > v9.1.0).
func compareNodeVersionDir(a, b string) int {
	return compareDottedVersions(fnmNodeVersionOfBinDir(a), fnmNodeVersionOfBinDir(b))
}

// fnmNodeVersionOfBinDir extracts the bare version from
// <base>/node-versions/v24.18.0/installation/bin.
func fnmNodeVersionOfBinDir(dir string) string {
	version := filepath.Base(filepath.Dir(filepath.Dir(dir)))
	return strings.TrimPrefix(version, "v")
}

func compareDottedVersions(a, b string) int {
	if a == b {
		return 0
	}
	aParts := strings.Split(a, ".")
	bParts := strings.Split(b, ".")
	for i := 0; i < len(aParts) || i < len(bParts); i++ {
		var av, bv int
		if i < len(aParts) {
			av, _ = strconv.Atoi(aParts[i])
		}
		if i < len(bParts) {
			bv, _ = strconv.Atoi(bParts[i])
		}
		if av != bv {
			if av > bv {
				return 1
			}
			return -1
		}
	}
	return 0
}

// resolveDarwinCodexAppBundle resolves the Codex binary embedded by the
// ChatGPT and standalone Codex applications. It intentionally accepts only a
// bare `codex` command: explicit paths and arbitrary command names must remain
// governed by the normal resolver rules.
//
// Both /Applications and ~/Applications are supported. The latter matters for
// users without administrator rights who drag an app into their own Applications
// directory. The user-home fallback mirrors userBinCandidatesForOS so detection
// still works when the application environment omits HOME.
func resolveDarwinCodexAppBundle(command string, env []string) string {
	if !strings.EqualFold(strings.TrimSpace(command), "codex") {
		return ""
	}

	applicationDirs := make([]string, 0, 4)
	seenDirs := map[string]struct{}{}
	appendApplicationDir := func(dir string) {
		dir = strings.TrimSpace(dir)
		if dir == "" {
			return
		}
		dir = filepath.Clean(dir)
		key := normalizePathKey(dir, "darwin")
		if _, ok := seenDirs[key]; ok {
			return
		}
		seenDirs[key] = struct{}{}
		applicationDirs = append(applicationDirs, dir)
	}

	for _, key := range []string{"HOME", "USERPROFILE"} {
		if home := strings.TrimSpace(envValue(env, key)); home != "" {
			appendApplicationDir(filepath.Join(home, "Applications"))
		}
	}
	if home, err := pathLookupUserHomeDir(); err == nil && strings.TrimSpace(home) != "" {
		appendApplicationDir(filepath.Join(home, "Applications"))
	}
	appendApplicationDir(darwinSystemApplicationsDir)

	for _, appDir := range applicationDirs {
		for _, appName := range []string{"ChatGPT.app", "Codex.app"} {
			candidate := filepath.Join(appDir, appName, "Contents", "Resources", "codex")
			if fileExists(candidate) {
				return candidate
			}
		}
	}
	return ""
}

func userBinCandidatesForOS(osName string, env []string, suffixes [][]string) []string {
	candidates := []string{}
	seen := map[string]struct{}{}
	appendCandidate := func(base string) {
		base = strings.TrimSpace(base)
		if base == "" {
			return
		}
		for _, suffix := range suffixes {
			dirParts := append([]string{base}, suffix...)
			dir := filepath.Join(dirParts...)
			normalized := normalizePathKey(filepath.Clean(dir), osName)
			if _, ok := seen[normalized]; ok {
				continue
			}
			seen[normalized] = struct{}{}
			candidates = append(candidates, dir)
		}
	}
	for _, key := range []string{"HOME", "USERPROFILE"} {
		appendCandidate(envValue(env, key))
	}
	if home, err := pathLookupUserHomeDir(); err == nil {
		appendCandidate(home)
	}
	return candidates
}

func windowsControlledPATHCandidates(env []string) []string {
	candidates := []string{}
	for _, key := range []string{"APPDATA", "LOCALAPPDATA"} {
		base := strings.TrimSpace(envValue(env, key))
		if base == "" {
			continue
		}
		candidates = append(candidates, strings.TrimRight(base, `/\`)+`\npm`)
	}
	for _, key := range []string{"USERPROFILE", "HOME"} {
		base := strings.TrimSpace(envValue(env, key))
		if base == "" {
			continue
		}
		candidates = append(candidates, strings.TrimRight(base, `/\`)+`\.local\bin`)
	}
	return candidates
}

func firstExistingWindowsClaudePackageBinaryFallback(env []string) string {
	for _, candidate := range windowsClaudePackageBinaryFallbackCandidates(env) {
		if fileExists(candidate) {
			return filepath.Clean(candidate)
		}
	}
	return ""
}

func windowsClaudePackageBinaryFallbackCandidates(env []string) []string {
	prefixes := windowsNPMGlobalPrefixCandidates(env)
	candidates := []string{}
	seen := map[string]struct{}{}
	for _, prefix := range prefixes {
		for _, candidate := range claudePackageBinaryFallbackCandidatesForPrefix(prefix, "windows") {
			key := normalizePathKey(filepath.Clean(candidate), "windows")
			if _, ok := seen[key]; ok {
				continue
			}
			seen[key] = struct{}{}
			candidates = append(candidates, candidate)
		}
	}
	return candidates
}

func windowsNPMGlobalPrefixCandidates(env []string) []string {
	candidates := []string{}
	seen := map[string]struct{}{}
	appendPrefix := func(value string) {
		trimmed := strings.TrimSpace(value)
		if trimmed == "" {
			return
		}
		cleaned := filepath.Clean(trimmed)
		if cleaned == "." {
			return
		}
		key := normalizePathKey(cleaned, "windows")
		if _, ok := seen[key]; ok {
			return
		}
		seen[key] = struct{}{}
		candidates = append(candidates, cleaned)
	}

	appendPrefix(envValue(env, "NPM_CONFIG_PREFIX"))
	for _, key := range []string{"APPDATA", "LOCALAPPDATA"} {
		base := strings.TrimSpace(envValue(env, key))
		if base == "" {
			continue
		}
		appendPrefix(strings.TrimRight(base, `/\`) + `\npm`)
	}
	return candidates
}

func claudePackageBinaryFallbackCandidatesForPrefix(prefix string, osName string) []string {
	prefix = filepath.Clean(strings.TrimSpace(prefix))
	if prefix == "" || prefix == "." {
		return nil
	}

	packageNames, executableNames := claudePackageBinaryNamesForOS(osName)
	if len(packageNames) == 0 || len(executableNames) == 0 {
		return nil
	}

	roots := []string{
		filepath.Join(prefix, "node_modules", "@anthropic-ai"),
		filepath.Join(prefix, "node_modules", "@anthropic-ai", "claude-code", "node_modules", "@anthropic-ai"),
	}
	if matches, err := filepath.Glob(filepath.Join(prefix, "node_modules", "@anthropic-ai", ".claude-code-*", "node_modules", "@anthropic-ai")); err == nil {
		roots = append(roots, matches...)
	}

	candidates := []string{}
	seen := map[string]struct{}{}
	for _, root := range roots {
		for _, packageName := range packageNames {
			for _, executableName := range executableNames {
				candidate := filepath.Join(root, packageName, executableName)
				key := normalizePathKey(filepath.Clean(candidate), osName)
				if _, ok := seen[key]; ok {
					continue
				}
				seen[key] = struct{}{}
				candidates = append(candidates, candidate)
			}
		}
	}
	return candidates
}

func claudePackageBinaryNamesForOS(osName string) ([]string, []string) {
	switch osName {
	case "windows":
		return []string{"claude-code-win32-arm64", "claude-code-win32-x64"}, []string{"claude.exe"}
	case "darwin":
		return []string{"claude-code-darwin-arm64", "claude-code-darwin-x64"}, []string{"claude"}
	case "linux":
		return []string{"claude-code-linux-arm64", "claude-code-linux-x64"}, []string{"claude"}
	default:
		return nil, nil
	}
}

func splitPathListForOS(osName string, value string) []string {
	if osName == "windows" {
		return strings.Split(value, ";")
	}
	return filepath.SplitList(value)
}

func pathListSeparatorForOS(osName string) string {
	if osName == "windows" {
		return ";"
	}
	return string(os.PathListSeparator)
}

func setEnvValue(env []string, key string, value string) []string {
	updated := false
	out := make([]string, 0, len(env)+1)
	for _, entry := range env {
		parts := strings.SplitN(entry, "=", 2)
		if len(parts) != 2 {
			out = append(out, entry)
			continue
		}
		if strings.EqualFold(parts[0], key) {
			if !updated {
				out = append(out, key+"="+value)
				updated = true
			}
			continue
		}
		out = append(out, entry)
	}
	if !updated {
		out = append(out, key+"="+value)
	}
	return out
}

func normalizePathKey(path string, osName string) string {
	if osName == "windows" {
		return strings.ToLower(path)
	}
	return path
}

// darwinShellFallbackEnabled gates the shell-assisted fallback (zsh -ilc
// 'command -v ...') used by darwin resolution when PATH search fails. Tests
// outside the package disable it to isolate resolution from host login-shell
// PATH injections (e.g. /etc/paths.d/homebrew on the test machine).
var darwinShellFallbackEnabled = true

// ControlDarwinShellFallback enables or disables the darwin shell-assisted
// fallback for the remainder of the current process and returns a restore
// function. Production code must not call it; not safe for concurrent use.
func ControlDarwinShellFallback(enabled bool) (restore func()) {
	previous := darwinShellFallbackEnabled
	darwinShellFallbackEnabled = enabled
	return func() { darwinShellFallbackEnabled = previous }
}

func resolveCommandViaShellFallback(command string, env []string, selectedShell *ResolvedShell) string {
	if !darwinShellFallbackEnabled {
		return ""
	}
	for _, shell := range shellResolutionOrder(selectedShell) {
		if !fileExists(shell.Path) {
			continue
		}
		args := buildShellResolveArgs(shell, command)
		cmd := exec.Command(shell.Path, args[0], args[1])
		cmd.Env = env
		// 统一防御：当前仅 darwin 解析路径会到达这里，但本文件跨平台，
		// 万一未来被 Windows 路径复用也保证不闪控制台窗口。
		SuppressConsoleWindow(cmd)
		out, err := cmd.Output()
		if err != nil {
			continue
		}
		resolved := strings.TrimSpace(string(out))
		if resolved != "" && fileExists(resolved) {
			return resolved
		}
	}
	return ""
}

func shellResolutionOrder(selectedShell *ResolvedShell) []ResolvedShell {
	ordered := make([]ResolvedShell, 0, 4)
	seen := map[string]struct{}{}
	appendShell := func(shell ResolvedShell) {
		if strings.TrimSpace(shell.Path) == "" {
			return
		}
		if _, ok := seen[shell.Path]; ok {
			return
		}
		seen[shell.Path] = struct{}{}
		ordered = append(ordered, shell)
	}
	if selectedShell != nil {
		appendShell(*selectedShell)
	}
	appendShell(ResolvedShell{Key: "zsh", Path: "/bin/zsh"})
	appendShell(ResolvedShell{Key: "bash", Path: "/bin/bash"})
	appendShell(ResolvedShell{Key: "sh", Path: "/bin/sh"})
	return ordered
}

func buildShellResolveArgs(shell ResolvedShell, command string) []string {
	probe := "command -v -- " + quoteShellLiteral(command)
	bootstrapArg := "-lc"
	switch shell.Key {
	case "zsh", "bash":
		bootstrapArg = "-ilc"
	case "sh", "fish", "":
		bootstrapArg = "-lc"
	default:
		if strings.TrimSpace(shell.BootstrapArg) != "" {
			bootstrapArg = shell.BootstrapArg
		}
	}
	return []string{bootstrapArg, probe}
}

func quoteShellLiteral(value string) string {
	if value == "" {
		return "''"
	}
	return "'" + strings.ReplaceAll(value, "'", `"'"'`) + "'"
}

func envValue(env []string, key string) string {
	for _, entry := range env {
		parts := strings.SplitN(entry, "=", 2)
		if len(parts) != 2 {
			continue
		}
		if strings.EqualFold(parts[0], key) {
			return parts[1]
		}
	}
	return ""
}

func hasEnvValue(env []string, key string) bool {
	for _, entry := range env {
		parts := strings.SplitN(entry, "=", 2)
		if len(parts) != 2 {
			continue
		}
		if strings.EqualFold(parts[0], key) {
			return true
		}
	}
	return false
}
