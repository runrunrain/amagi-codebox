package main

import (
	"embed"
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"amagi-codebox/internal/config"
	"amagi-codebox/internal/logging"
	"amagi-codebox/internal/paths"
	"amagi-codebox/internal/piconfig"
	"amagi-codebox/internal/platform"
	"amagi-codebox/internal/remote"
	"amagi-codebox/internal/remote/contract"
	"amagi-codebox/internal/settings"
)

func stubRemoteShellHooks(t *testing.T, wslAvailable bool, existsFn func(string) bool) {
	t.Helper()
	origWSL := remoteWSLDistroAvailableFn
	origExists := remoteShellExecutableExistsFn
	origPiLogin := remotePiLoginProvidersFn
	remoteWSLDistroAvailableFn = func([]string) bool { return wslAvailable }
	if existsFn != nil {
		remoteShellExecutableExistsFn = existsFn
	}
	t.Cleanup(func() {
		remoteWSLDistroAvailableFn = origWSL
		remoteShellExecutableExistsFn = origExists
		remotePiLoginProvidersFn = origPiLogin
	})
}

func newTestAppWithSettings(t *testing.T) *App {
	t.Helper()
	app := newTestApp(t)
	if app.Settings == nil {
		app.Settings = settings.NewService(t.TempDir())
		if err := app.Settings.Load(); err != nil {
			t.Fatal(err)
		}
	}
	return app
}

func TestBuildRemoteLaunchSettings_ShellsFromCapabilitiesAndWSLFilter(t *testing.T) {
	app := newTestAppWithSettings(t)
	app.Capabilities = platform.PlatformCapabilities{
		PlatformID:      "windows-amd64",
		OS:              "windows",
		DefaultShellKey: "wsl",
		SupportedShells: []platform.ShellDescriptor{
			{Key: "wsl", Label: "WSL (Linux)", ResolvedPath: `C:\Windows\System32\wsl.exe`, Available: true},
			{Key: "pwsh", Label: "PowerShell 7", ResolvedPath: "", Available: false},
			{Key: "powershell", Label: "Windows PowerShell", ResolvedPath: `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`, Available: true},
			{Key: "cmd", Label: "Command Prompt", ResolvedPath: `C:\Windows\System32\cmd.exe`, Available: true},
		},
	}
	// Inject "__custom__" sentinel in dashboard defaults to ensure it never leaks.
	if err := app.Settings.SetDashboardDefaults(settings.DashboardDefaults{
		ClaudeShell: "__custom__",
		AgyShell:    "__custom__",
	}); err != nil {
		t.Fatal(err)
	}

	// Case 1: WSL distro unavailable -> wsl excluded, no "__custom__", no "默认 Shell" labels.
	stubRemoteShellHooks(t, false, func(string) bool { return false })
	ls := app.buildRemoteLaunchSettings()
	if len(ls.Shells) != 2 {
		t.Fatalf("expected 2 available shells without WSL distro, got %+v", ls.Shells)
	}
	if ls.Shells[0].Path != "powershell" || ls.Shells[1].Path != "cmd" {
		t.Fatalf("unexpected shell order/paths: %+v", ls.Shells)
	}
	for _, s := range ls.Shells {
		if s.Path == "__custom__" || strings.Contains(s.Label, "默认 Shell") {
			t.Fatalf("leaked invalid shell entry: %+v", s)
		}
	}

	// Case 2: WSL distro available -> wsl included first.
	remoteWSLDistroAvailableFn = func([]string) bool { return true }
	ls2 := app.buildRemoteLaunchSettings()
	if len(ls2.Shells) != 3 || ls2.Shells[0].Path != "wsl" || ls2.Shells[0].Label != "WSL (Linux)" {
		t.Fatalf("expected wsl first when distro available, got %+v", ls2.Shells)
	}
}

func TestBuildRemoteLaunchSettings_CustomShellsValidationAndDedup(t *testing.T) {
	app := newTestAppWithSettings(t)
	tmpDir := t.TempDir()
	validCustom := filepath.Join(tmpDir, "my-shell.exe")
	if err := os.WriteFile(validCustom, []byte("stub"), 0o600); err != nil {
		t.Fatal(err)
	}
	subDir := filepath.Join(tmpDir, "dir-not-exe")
	if err := os.MkdirAll(subDir, 0o700); err != nil {
		t.Fatal(err)
	}

	app.Capabilities = platform.PlatformCapabilities{
		PlatformID:      "darwin-arm64",
		OS:              "darwin",
		DefaultShellKey: "zsh",
		SupportedShells: []platform.ShellDescriptor{
			{Key: "zsh", Label: "zsh", ResolvedPath: "/bin/zsh", Available: true},
		},
	}
	stubRemoteShellHooks(t, false, func(p string) bool {
		if p == "/bin/zsh" || p == validCustom {
			return true
		}
		info, err := os.Stat(p)
		return err == nil && !info.IsDir()
	})

	_ = app.Settings.AddShellPath(settings.ShellEntry{Path: "/bin/zsh", Label: "Duplicate Zsh"})
	_ = app.Settings.AddShellPath(settings.ShellEntry{Path: "__custom__", Label: "Sentinel"})
	_ = app.Settings.AddShellPath(settings.ShellEntry{Path: subDir, Label: "Directory"})
	_ = app.Settings.AddShellPath(settings.ShellEntry{Path: filepath.Join(tmpDir, "missing.exe"), Label: "Missing"})
	_ = app.Settings.AddShellPath(settings.ShellEntry{Path: validCustom, Label: "My Custom Shell"})

	ls := app.buildRemoteLaunchSettings()
	if len(ls.Shells) != 2 {
		t.Fatalf("expected 2 shells (builtin zsh + valid custom), got %+v", ls.Shells)
	}
	if ls.Shells[0].Path != "zsh" {
		t.Fatalf("shells[0] = %+v, want zsh", ls.Shells[0])
	}
	if ls.Shells[1].Path != filepath.Clean(validCustom) || ls.Shells[1].Label != "My Custom Shell" {
		t.Fatalf("shells[1] = %+v, want cleaned valid custom shell", ls.Shells[1])
	}
}

func TestBuildRemoteLaunchSettings_CanonicalizeHistoricalShellRef(t *testing.T) {
	app := newTestAppWithSettings(t)
	app.Capabilities = platform.PlatformCapabilities{
		PlatformID:      "windows-amd64",
		OS:              "windows",
		DefaultShellKey: "wsl",
		SupportedShells: []platform.ShellDescriptor{
			{Key: "wsl", Label: "WSL (Linux)", ResolvedPath: `C:\Windows\System32\wsl.exe`, Available: true},
			{Key: "cmd", Label: "Command Prompt", ResolvedPath: `C:\Windows\System32\cmd.exe`, Available: true},
		},
	}
	stubRemoteShellHooks(t, true, func(string) bool { return false })

	if err := app.Settings.RecordRemoteLaunchDefaultV1(string(contract.CLITypeClaudeCode), settings.RemoteLaunchDefaultV1{
		ShellRef: `C:\Windows\System32\wsl.exe`,
	}); err != nil {
		t.Fatal(err)
	}
	if err := app.Settings.RecordRemoteLaunchDefaultV1(string(contract.CLITypeCodex), settings.RemoteLaunchDefaultV1{
		ShellRef: "/bin/zsh", // cross-OS invalid on Windows -> cleaned and falls back to platform default "wsl"
	}); err != nil {
		t.Fatal(err)
	}

	ls := app.buildRemoteLaunchSettings()
	claude := findLaunchSettingsCLI(ls, contract.CLITypeClaudeCode)
	if claude == nil || claude.Defaults == nil || claude.Defaults.ShellRef != "wsl" {
		t.Fatalf("claude default shellRef = %+v, want canonical 'wsl'", claude)
	}
	codex := findLaunchSettingsCLI(ls, contract.CLITypeCodex)
	if codex == nil || codex.Defaults == nil || codex.Defaults.ShellRef != "wsl" {
		t.Fatalf("codex default shellRef = %+v, want fallback 'wsl' after cleaning invalid /bin/zsh", codex)
	}
}

func TestBuildRemoteLaunchSettings_PiLoginProvidersAndPresetsNoSecretLeak(t *testing.T) {
	app := newTestApp(t)
	stubRemoteShellHooks(t, false, nil)
	anthLoginID := config.PiLoginProviderID("anthropic")
	remotePiLoginProvidersFn = func(*App) ([]piconfig.PiLoginProvider, error) {
		return []piconfig.PiLoginProvider{
			{ID: anthLoginID, Provider: "anthropic", CLI: "pi", Source: "oauth"},
		}, nil
	}

	if err := app.Config.SavePiLoginPreset(config.PiLoginPreset{
		Name: "Pro", Provider: "anthropic", Model: "claude-sonnet-4-6",
	}); err != nil {
		t.Fatal(err)
	}
	// Preset for a provider that is NOT logged in must be excluded.
	if err := app.Config.SavePiLoginPreset(config.PiLoginPreset{
		Name: "Codex Sub", Provider: "openai", Model: "gpt-5.4",
	}); err != nil {
		t.Fatal(err)
	}
	claudeProKey := config.PiLoginPresetKey("anthropic", "Pro")
	codexSubKey := config.PiLoginPresetKey("openai", "Codex Sub")

	ls := app.buildRemoteLaunchSettings()
	pi := findLaunchSettingsCLI(ls, contract.CLITypePi)
	if pi == nil {
		t.Fatal("pi entry missing")
	}

	foundLoginProv := false
	for _, p := range pi.Providers {
		if p.Ref == anthLoginID {
			foundLoginProv = true
			if p.Label != "anthropic · 登录认证 (Pi)" || p.Kind != "pi-login" {
				t.Fatalf("unexpected pi login provider projection: %+v", p)
			}
		}
	}
	if !foundLoginProv {
		t.Fatalf("pi providers missing %q: %+v", anthLoginID, pi.Providers)
	}

	presets := launchPresetRefs(pi)
	if !presets[claudeProKey] {
		t.Fatalf("pi presets missing logged-in preset %q: %+v", claudeProKey, pi.Presets)
	}
	if presets[codexSubKey] {
		t.Fatalf("pi presets leaked non-logged-in preset %q: %+v", codexSubKey, pi.Presets)
	}

	raw, err := json.Marshal(ls)
	if err != nil {
		t.Fatal(err)
	}
	text := strings.ToLower(string(raw))
	for _, forbidden := range []string{"apikey", "api_key", "token", "secret", "baseurl", "base_url"} {
		if strings.Contains(text, forbidden) {
			t.Fatalf("serialized LaunchSettings leaked forbidden keyword %q: %s", forbidden, string(raw))
		}
	}
}

func TestBuildRemoteLaunchSettings_AgyNativeAndChatCompletionsOnly(t *testing.T) {
	app := newTestApp(t)
	cfgDir := t.TempDir()
	app.Config = config.NewConfigService(cfgDir)
	if err := app.Config.Load(); err != nil {
		t.Fatal(err)
	}
	stubRemoteShellHooks(t, false, nil)

	if err := app.Config.SaveProvider("chat-gw", config.Provider{
		OpenAI: &config.OpenAIFormat{Enabled: true, BaseURL: "https://chat.example/v1", WireAPI: config.WireAPIChat},
	}); err != nil {
		t.Fatal(err)
	}
	if err := app.Config.SaveProvider("resp-gw", config.Provider{
		OpenAI: &config.OpenAIFormat{Enabled: true, BaseURL: "https://resp.example/v1", WireAPI: config.WireAPIResponses},
	}); err != nil {
		t.Fatal(err)
	}
	if err := app.Config.SaveProvider("anth-gw", config.Provider{
		Anthropic: &config.AnthropicFormat{Enabled: true, BaseURL: "https://anth.example"},
	}); err != nil {
		t.Fatal(err)
	}
	_ = app.Config.SaveTerminalPreset("openai", "chat-gw/fast", config.TerminalPreset{
		Name: "Chat Fast", Provider: "chat-gw", Model: "gpt-4o",
	})
	_ = app.Config.SaveTerminalPreset("openai", "resp-gw/o3", config.TerminalPreset{
		Name: "Resp O3", Provider: "resp-gw", Model: "o3",
	})
	_ = app.Config.SaveTerminalPreset("anthropic", "anth-gw/sync", config.TerminalPreset{
		Name: "Anth Sync", Provider: "anth-gw", Model: "claude-sonnet", HarnessSync: true,
	})

	ls := app.buildRemoteLaunchSettings()
	agy := findLaunchSettingsCLI(ls, contract.CLITypeAgy)
	if agy == nil {
		t.Fatal("agy entry missing")
	}
	if len(agy.Providers) < 2 || agy.Providers[0].Ref != contract.AgyNativeProviderRef {
		t.Fatalf("agy first provider must be native auth, got %+v", agy.Providers)
	}
	if len(agy.Presets) < 2 || agy.Presets[0].Ref != contract.AgyNativePresetRef {
		t.Fatalf("agy first preset must be native default, got %+v", agy.Presets)
	}

	provs := launchProviderRefs(agy)
	if !provs["chat-gw"] || provs["resp-gw"] || provs["anth-gw"] {
		t.Fatalf("agy providers must only include native + chat completions gateway: %+v", agy.Providers)
	}
	presets := launchPresetRefs(agy)
	if !presets["chat-gw/fast"] || presets["resp-gw/o3"] || presets["anth-gw/sync"] {
		t.Fatalf("agy presets must only include native + chat completions preset: %+v", agy.Presets)
	}
	if agy.Defaults == nil || agy.Defaults.ProviderRef != contract.AgyNativeProviderRef || agy.Defaults.PresetRef != contract.AgyNativePresetRef {
		t.Fatalf("agy defaults without gateway history must default to native: %+v", agy.Defaults)
	}
}

func TestBuildRemoteLaunchSettings_OpenCodeEmptyProvidersAndGlobalFirst(t *testing.T) {
	app := newTestApp(t)
	stubRemoteShellHooks(t, false, nil)

	_ = app.Config.SaveProvider("p1", config.Provider{
		OpenAI: &config.OpenAIFormat{Enabled: true, BaseURL: "https://p1.example/v1"},
	})
	if err := app.Config.SaveOpenCodePreset("work", config.OpenCodePreset{
		Name: "Work Mix",
		Bindings: map[string]config.OpenCodeBinding{
			"p1": {LocalProvider: "p1"},
			"p2": {LocalProvider: "p2"},
		},
	}); err != nil {
		t.Fatal(err)
	}

	ls := app.buildRemoteLaunchSettings()
	oc := findLaunchSettingsCLI(ls, contract.CLITypeOpenCode)
	if oc == nil {
		t.Fatal("opencode entry missing")
	}
	if len(oc.Providers) != 0 {
		t.Fatalf("opencode providers must be empty, got %+v", oc.Providers)
	}
	if len(oc.Presets) != 2 || oc.Presets[0].Ref != contract.OpenCodeGlobalPresetRef {
		t.Fatalf("opencode first preset must be global config, got %+v", oc.Presets)
	}
	if oc.Presets[1].Ref != "work" || oc.Presets[1].Label != "Work Mix (2)" {
		t.Fatalf("opencode preset[1] = %+v, want work / 'Work Mix (2)'", oc.Presets[1])
	}
	if oc.Defaults == nil || oc.Defaults.ProviderRef != "" || oc.Defaults.PresetRef != contract.OpenCodeGlobalPresetRef {
		t.Fatalf("opencode defaults = %+v, want empty providerRef + global presetRef", oc.Defaults)
	}
}

func TestBuildRemoteLaunchSettings_FallbackToDashboardDefaultsWhenNeverLaunched(t *testing.T) {
	app := newTestAppWithSettings(t)
	app.Capabilities = platform.PlatformCapabilities{
		PlatformID:      "darwin-arm64",
		OS:              "darwin",
		DefaultShellKey: "zsh",
		SupportedShells: []platform.ShellDescriptor{
			{Key: "zsh", Label: "zsh", ResolvedPath: "/bin/zsh", Available: true},
			{Key: "pwsh", Label: "PowerShell 7", ResolvedPath: "/usr/local/bin/pwsh", Available: true},
		},
	}
	stubRemoteShellHooks(t, false, nil)

	if err := app.Settings.SetDashboardDefaults(settings.DashboardDefaults{
		Provider:          "anth-p",
		Preset:            "anth-p/main",
		OpenCodePresetKey: "oc-team",
		ClaudeShell:       "pwsh",
		OpenCodeShell:     "pwsh",
	}); err != nil {
		t.Fatal(err)
	}

	ls := app.buildRemoteLaunchSettings()
	claude := findLaunchSettingsCLI(ls, contract.CLITypeClaudeCode)
	if claude == nil || claude.Defaults == nil {
		t.Fatalf("claude defaults missing")
	}
	if claude.Defaults.ProviderRef != "anth-p" || claude.Defaults.PresetRef != "anth-p/main" || claude.Defaults.ShellRef != "pwsh" {
		t.Fatalf("claude defaults = %+v, want dashboard fallback", claude.Defaults)
	}

	oc := findLaunchSettingsCLI(ls, contract.CLITypeOpenCode)
	if oc == nil || oc.Defaults == nil {
		t.Fatalf("opencode defaults missing")
	}
	if oc.Defaults.ProviderRef != "" || oc.Defaults.PresetRef != "oc-team" || oc.Defaults.ShellRef != "pwsh" {
		t.Fatalf("opencode defaults = %+v, want dashboard fallback", oc.Defaults)
	}
}

func TestBuildRemoteLaunchSettings_CustomShellSameBasenameNotSwallowed(t *testing.T) {
	app := newTestAppWithSettings(t)
	app.Capabilities = platform.PlatformCapabilities{
		PlatformID:      "darwin-arm64",
		OS:              "darwin",
		DefaultShellKey: "zsh",
		SupportedShells: []platform.ShellDescriptor{
			{Key: "zsh", Label: "zsh", ResolvedPath: "/bin/zsh", Available: true},
			{Key: "bash", Label: "bash", ResolvedPath: "/bin/bash", Available: true},
		},
	}
	homebrewBash := "/opt/homebrew/bin/bash"
	stubRemoteShellHooks(t, false, func(p string) bool {
		return p == "/bin/zsh" || p == "/bin/bash" || p == homebrewBash
	})
	remotePiLoginProvidersFn = func(*App) ([]piconfig.PiLoginProvider, error) { return nil, nil }

	if err := app.Settings.AddShellPath(settings.ShellEntry{
		Path:  homebrewBash,
		Label: "Homebrew Bash 5",
	}); err != nil {
		t.Fatal(err)
	}
	if err := app.Settings.SetDashboardDefaults(settings.DashboardDefaults{
		ClaudeShell: homebrewBash,
	}); err != nil {
		t.Fatal(err)
	}

	ls := app.buildRemoteLaunchSettings()
	foundHomebrew := false
	for _, s := range ls.Shells {
		if s.Path == filepath.Clean(homebrewBash) && s.Label == "Homebrew Bash 5" {
			foundHomebrew = true
		}
	}
	if !foundHomebrew {
		t.Fatalf("expected custom %q to remain in remote shells, got %+v", homebrewBash, ls.Shells)
	}
	claude := findLaunchSettingsCLI(ls, contract.CLITypeClaudeCode)
	if claude == nil || claude.Defaults == nil || claude.Defaults.ShellRef != filepath.Clean(homebrewBash) {
		t.Fatalf("claude default shellRef = %+v, want preserved %q (not rewritten to builtin bash)", claude, filepath.Clean(homebrewBash))
	}
}

func TestBuildRemoteLaunchSettings_WindowsNoWSLFallsBackToFirstAvailableShell(t *testing.T) {
	app := newTestAppWithSettings(t)
	app.Capabilities = platform.PlatformCapabilities{
		PlatformID:      "windows-amd64",
		OS:              "windows",
		DefaultShellKey: "wsl",
		SupportedShells: []platform.ShellDescriptor{
			{Key: "wsl", Label: "WSL (Linux)", ResolvedPath: `C:\Windows\System32\wsl.exe`, Available: true},
			{Key: "powershell", Label: "Windows PowerShell", ResolvedPath: `C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe`, Available: true},
			{Key: "cmd", Label: "Command Prompt", ResolvedPath: `C:\Windows\System32\cmd.exe`, Available: true},
		},
	}
	stubRemoteShellHooks(t, false, func(string) bool { return false })
	remotePiLoginProvidersFn = func(*App) ([]piconfig.PiLoginProvider, error) { return nil, nil }

	ls := app.buildRemoteLaunchSettings()
	claude := findLaunchSettingsCLI(ls, contract.CLITypeClaudeCode)
	if claude == nil || claude.Defaults == nil || claude.Defaults.ShellRef != "powershell" {
		t.Fatalf("claude default shellRef = %+v, want fallback 'powershell' when WSL unavailable", claude)
	}
}

func TestSettingsConfigPathsChangeInvalidatesRemoteHostSummaryCache(t *testing.T) {
	dir := t.TempDir()
	app := newTestAppWithSettings(t)
	app.Config = config.NewConfigService(dir)
	if err := app.Config.Load(); err != nil {
		t.Fatal(err)
	}
	app.Paths = paths.NewPathsService(dir)
	if err := app.Paths.Load(); err != nil {
		t.Fatal(err)
	}

	logSvc := logging.NewService(dir)
	defer logSvc.Close()
	var emptyFS embed.FS
	app.Remote = remote.NewServerWithSecurity(0, app.remoteAdapter(), logSvc, emptyFS,
		remote.NewProductionSecurityOptions(dir, func() (contract.HostSummary, error) {
			return contract.HostSummary{
				APIVersion:    contract.APIVersionV1,
				ServerVersion: "test-host",
				CLIAvailability: []contract.CLIAvailability{
					{CLIType: contract.CLITypeClaudeCode, Available: true},
					{CLIType: contract.CLITypeCodex, Available: true},
					{CLIType: contract.CLITypeOpenCode, Available: true},
					{CLIType: contract.CLITypePi, Available: true},
					{CLIType: contract.CLITypeAgy, Available: true},
				},
			}, nil
		}))
	// Verify listener wiring triggers InvalidateHostSummaryCache on each service write.
	var invalidated atomic.Int32
	settings.SetChangeListener(app.Settings, func() {
		invalidated.Add(1)
		app.invalidateRemoteHostSummary()
	})
	config.SetChangeListener(app.Config, func() {
		invalidated.Add(1)
		app.invalidateRemoteHostSummary()
	})
	paths.SetChangeListener(app.Paths, func() {
		invalidated.Add(1)
		app.invalidateRemoteHostSummary()
	})

	if err := app.Settings.AddShellPath(settings.ShellEntry{Path: "/usr/local/bin/nu", Label: "Nushell"}); err != nil {
		t.Fatal(err)
	}
	if err := app.Settings.SetDashboardDefaults(settings.DashboardDefaults{ClaudeShell: "zsh"}); err != nil {
		t.Fatal(err)
	}
	if err := app.Config.SaveOpenCodePreset("team-oc", config.OpenCodePreset{Name: "Team"}); err != nil {
		t.Fatal(err)
	}
	if err := app.Paths.AddPath(paths.PathEntry{Path: dir, Label: "Work"}); err != nil {
		t.Fatal(err)
	}
	if got := invalidated.Load(); got != 4 {
		t.Fatalf("expected 4 cache invalidations across Settings/Config/Paths writes, got %d", got)
	}
}

func TestServer_InvalidateHostSummaryCache(t *testing.T) {
	// Nil-safe checks on both Server and App wrapper.
	var nilSrv *remote.Server
	nilSrv.InvalidateHostSummaryCache()

	app := newTestApp(t)
	app.invalidateRemoteHostSummary()
}
