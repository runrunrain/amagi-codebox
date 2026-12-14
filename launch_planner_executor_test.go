package main

import (
	"amagi-codebox/internal/launcher"
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"amagi-codebox/internal/config"
	"amagi-codebox/internal/envvars"
	"amagi-codebox/internal/launchplan"
	"amagi-codebox/internal/paths"
	"amagi-codebox/internal/platform"
	"amagi-codebox/internal/processcap"
	"amagi-codebox/internal/remote/contract"
	"amagi-codebox/internal/secrets"
	"amagi-codebox/internal/settings"
)

// fakeCLIResolver returns a valid spec for any request.
type fakeCLIResolver struct{}

func (fakeCLIResolver) Resolve(req platform.ResolveRequest) (platform.ResolvedLaunchSpec, error) {
	command := strings.TrimSpace(strings.Join(append([]string{req.AppType}, req.CLIArgs...), " "))
	return platform.ResolvedLaunchSpec{
		AppType: req.AppType, LaunchMode: req.LaunchMode, WorkDir: req.WorkDir,
		CLI:            platform.ResolvedCLI{Name: req.AppType, Path: "/usr/bin/echo", Args: append([]string(nil), req.CLIArgs...)},
		Env:            platform.ResolvedEnv{Variables: append([]string(nil), req.Env...)},
		PTYCols:        120,
		PTYRows:        40,
		BootstrapMode:  platform.BootstrapShellAttach,
		StartupCommand: command,
	}, nil
}

func (fakeCLIResolver) ResolveExecutable(command string, args []string, env []string) (platform.ResolvedCLI, platform.LaunchDiagnostics, error) {
	return platform.ResolvedCLI{Name: "test", Path: "/usr/bin/echo"}, platform.LaunchDiagnostics{}, nil
}

func fakePlatformCaps() platform.PlatformCapabilities {
	return platform.PlatformCapabilities{
		OS: "linux", EmbeddedTerminalSupported: true, StandaloneTerminalSupported: true,
	}
}

// isolatedHome is a helper that sets HOME and USERPROFILE to a temp dir.
func isolatedHome(t *testing.T) string {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("HOME", dir)
	t.Setenv("USERPROFILE", dir)
	return dir
}

// testPlannerSetup creates a planner with isolated temp-dir services.
// All tests MUST call isolatedHome first (m-01).
func testPlannerSetup(t *testing.T, cli contract.CLIType, providerName, apiKey string) (*appLaunchPlanner, *settings.Service, *config.ConfigService, *secrets.SecretsService) {
	t.Helper()
	homeDir := isolatedHome(t)
	dir := t.TempDir()
	cfgSvc := config.NewConfigService(dir)
	if err := cfgSvc.Load(); err != nil {
		t.Fatalf("config Load: %v", err)
	}
	secSvc := secrets.NewSecretsService(dir)
	settingsSvc := settings.NewService(dir)
	if err := settingsSvc.Load(); err != nil {
		t.Fatalf("settings Load: %v", err)
	}
	envVarsSvc := envvars.NewEnvVarsService(dir)
	pathsSvc := paths.NewPathsService(dir)
	defaults, err := launchplan.NewDefaultStore(settingsSvc)
	if err != nil {
		t.Fatalf("NewDefaultStore: %v", err)
	}
	provider := config.Provider{
		Anthropic: &config.AnthropicFormat{
			Enabled: true, BaseURL: "https://api.test.com",
		},
		DefaultModel: "test-model",
		Presets: map[string]config.Preset{
			"test-preset": {Name: "test-preset", Model: "test-model"},
		},
	}
	if cli == contract.CLITypeCodex || cli == contract.CLITypeAgy {
		provider.Anthropic = nil
		provider.OpenAI = &config.OpenAIFormat{
			Enabled: true, BaseURL: "https://api.openai.com/v1", AuthKey: "OPENAI_API_KEY",
		}
	}
	if err := cfgSvc.SaveProvider(providerName, provider); err != nil {
		t.Fatalf("SaveProvider: %v", err)
	}
	if err := secSvc.SetAPIKey(providerName, apiKey); err != nil {
		t.Fatalf("SetAPIKey: %v", err)
	}
	recipe := launchplan.StableRecipe{
		CLIType: cli, Workdir: dir,
		ProviderRef: providerName, PresetRef: "test-preset", ModelRef: "test-model",
		ShellRef: "/bin/sh",
	}
	if err := defaults.RecordDesktopActivation(recipe); err != nil {
		t.Fatalf("RecordDesktopActivation: %v", err)
	}
	return newAppLaunchPlanner(cfgSvc, secSvc, defaults, fakeCLIResolver{}, fakePlatformCaps(), pathsSvc, envVarsSvc, homeDir), settingsSvc, cfgSvc, secSvc
}

// --- Probe / BuildPlan basics ---

func TestProbeChecksInstalledCLIWithoutDefaults(t *testing.T) {
	isolatedHome(t)
	dir := t.TempDir()
	settingsSvc := settings.NewService(dir)
	settingsSvc.Load()
	defaults, _ := launchplan.NewDefaultStore(settingsSvc)
	p := newAppLaunchPlanner(
		config.NewConfigService(dir), secrets.NewSecretsService(dir),
		defaults, fakeCLIResolver{}, fakePlatformCaps(),
		paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), dir,
	)
	for _, cli := range contract.KnownCLITypes {
		avail, failure := p.Probe(context.Background(), cli)
		if !avail.Available || failure != nil {
			t.Fatalf("%s Probe should reflect installed CLI without requiring launch defaults", cli)
		}
	}
}

func TestBuildPlanFiveCLICanonicalStructure(t *testing.T) {
	for _, cli := range contract.KnownCLITypes {
		t.Run(string(cli), func(t *testing.T) {
			p, _, _, _ := testPlannerSetup(t, cli, "test-provider", "test-key-123456789")
			plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
				CLIType: cli, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
			})
			if failure != nil {
				t.Fatalf("%s BuildPlan failure: kind=%d", cli, failure.Kind)
			}
			defer plan.Secrets.Dispose()
			if err := plan.Validate(); err != nil {
				t.Fatalf("%s plan Validate: %v", cli, err)
			}
			processCount := 0
			hasBootstrap := false
			lastRank := -1
			for _, eff := range plan.Effects {
				rank := launchplan.CanonicalEffectRank(eff)
				if rank < lastRank {
					t.Fatalf("%s effects out of canonical order", cli)
				}
				lastRank = rank
				if eff.Process != nil {
					processCount++
					if eff.Process.Mode != launchplan.ModeEmbedded || !eff.Process.RequireRunHandle {
						t.Fatalf("%s process effect invalid", cli)
					}
				}
				if eff.Bootstrap != nil {
					hasBootstrap = true
				}
			}
			if processCount != 1 {
				t.Fatalf("%s plan has %d process effects", cli, processCount)
			}
			// C-01: every plan must include a bootstrap effect.
			if !hasBootstrap {
				t.Fatalf("%s plan missing EffectBootstrapWrite (C-01)", cli)
			}
		})
	}
}

func TestAgyGatewayAndNativeLaunch(t *testing.T) {
	planner, _, _, _ := testPlannerSetup(t, contract.CLITypeAgy, "gateway-test", "gateway-secret")
	model, env, err := agyLaunchSettings(planner.config, "sample", "gateway-test", planner.getAPIKey)
	if err != nil || env["AGY_LLM_GATEWAY_API_KEY"] != "gateway-secret" || env["AGY_LLM_GATEWAY_WIRE_PROTOCOL"] != "openai" || env["AGY_LLM_GATEWAY_URL"] != "https://api.openai.com/v1" {
		t.Fatal("gateway settings do not match the selected provider")
	}
	args := launcher.AgyArgs(model, true)
	if len(args) != 4 || args[0] != "--settings" || !strings.Contains(args[1], "\"modelProvider\":\"gateway\"") || strings.Contains(args[1], "gateway-secret") || args[2] != "--model" || args[3] != "sample" {
		t.Fatal("incorrect gateway arguments")
	}
	model, env, err = agyLaunchSettings(planner.config, "", "", planner.getAPIKey)
	if err != nil || len(env) != 0 || len(launcher.AgyArgs(model, false)) != 0 {
		t.Fatal("native launch must use the local login")
	}
	if _, _, err := agyLaunchSettings(planner.config, "sample", "missing", planner.getAPIKey); err == nil {
		t.Fatal("unknown gateway accepted")
	}
}

func TestProbeSamePathAsBuildPlan(t *testing.T) {
	for _, cli := range contract.KnownCLITypes {
		t.Run(string(cli), func(t *testing.T) {
			p, _, _, _ := testPlannerSetup(t, cli, "probe-provider", "probe-key-123456789")
			plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
				CLIType: cli, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
			})
			if failure != nil {
				t.Fatalf("%s BuildPlan failure", cli)
			}
			plan.Secrets.Dispose()
			avail, probeFailure := p.Probe(context.Background(), cli)
			if !avail.Available || probeFailure != nil {
				t.Fatalf("%s Probe should return true when BuildPlan succeeds", cli)
			}
		})
	}
}

func TestBuildPlanMissingProviderFails(t *testing.T) {
	isolatedHome(t)
	dir := t.TempDir()
	settingsSvc := settings.NewService(dir)
	settingsSvc.Load()
	defaults, _ := launchplan.NewDefaultStore(settingsSvc)
	defaults.RecordDesktopActivation(launchplan.StableRecipe{
		CLIType: contract.CLITypeClaudeCode, Workdir: dir,
		ProviderRef: "nonexistent", PresetRef: "x", ModelRef: "m",
	})
	p := newAppLaunchPlanner(
		config.NewConfigService(dir), secrets.NewSecretsService(dir),
		defaults, fakeCLIResolver{}, fakePlatformCaps(),
		paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), dir,
	)
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeClaudeCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if plan != nil {
		plan.Secrets.Dispose()
		t.Fatal("BuildPlan should fail with missing provider")
	}
	if failure == nil || failure.Kind != launchplan.FailureLaunchContext {
		t.Fatalf("expected FailureLaunchContext, got %v", failure)
	}
}

func TestRemoteModeForcedEmbedded(t *testing.T) {
	p, _, _, _ := testPlannerSetup(t, contract.CLITypePi, "force-provider", "force-key-123456789")
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeExternal,
	})
	if failure != nil {
		t.Fatalf("BuildPlan failure: %v", failure)
	}
	defer plan.Secrets.Dispose()
	for _, eff := range plan.Effects {
		if eff.Process != nil && eff.Process.Mode != launchplan.ModeEmbedded {
			t.Fatal("remote should force embedded")
		}
	}
}

func TestBuildPlanRemoteOverridesStoredDefaults(t *testing.T) {
	p, _, cfgSvc, secSvc := testPlannerSetup(t, contract.CLITypeCodex, "old-provider", "old-key-123456789")
	if err := cfgSvc.SaveProvider("new-provider", config.Provider{
		OpenAI:       &config.OpenAIFormat{Enabled: true, BaseURL: "https://api.openai.com/v1", AuthKey: "OPENAI_API_KEY"},
		DefaultModel: "gpt-new",
	}); err != nil {
		t.Fatal(err)
	}
	if err := secSvc.SetAPIKey("new-provider", "new-key-123456789"); err != nil {
		t.Fatal(err)
	}
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeCodex, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{ProviderRef: "new-provider", ModelRef: "gpt-new"},
	})
	if failure != nil {
		t.Fatalf("override BuildPlan failure: %#v", failure)
	}
	defer plan.Secrets.Dispose()
	if plan.Recipe.ProviderRef != "new-provider" || plan.Recipe.ModelRef != "gpt-new" {
		t.Fatalf("remote override not applied: %#v", plan.Recipe)
	}
}

func TestBuildPlanCodexUsesProviderAndPresetAsPerProcessOverrides(t *testing.T) {
	home := isolatedHome(t)
	dir := t.TempDir()
	cfgSvc := config.NewConfigService(dir)
	if err := cfgSvc.Load(); err != nil {
		t.Fatal(err)
	}
	secSvc := secrets.NewSecretsService(dir)
	settingsSvc := settings.NewService(dir)
	if err := settingsSvc.Load(); err != nil {
		t.Fatal(err)
	}
	defaults, err := launchplan.NewDefaultStore(settingsSvc)
	if err != nil {
		t.Fatal(err)
	}
	providerID := "codex-proxy"
	if err := cfgSvc.SaveProvider(providerID, config.Provider{
		OpenAI:       &config.OpenAIFormat{Enabled: true, BaseURL: "https://proxy.example.com/v1", AuthKey: "OPENAI_API_KEY"},
		DefaultModel: "gpt-5.6-luna",
	}); err != nil {
		t.Fatal(err)
	}
	if err := cfgSvc.SaveTerminalPreset("codex", providerID+"/max", config.TerminalPreset{
		Name: "Max", Provider: providerID, Model: "gpt-5.6-luna",
		Parameters: config.Parameters{
			ReasoningEffort: "max",
			ContextWindow: &config.ContextWindowConfig{
				ModelContextWindow: 1047576, AutoCompactTokenLimit: 900000,
			},
		},
	}); err != nil {
		t.Fatal(err)
	}
	if err := secSvc.SetAPIKey(providerID, "codex-secret-123456789"); err != nil {
		t.Fatal(err)
	}
	if err := defaults.RecordDesktopActivation(launchplan.StableRecipe{
		CLIType: contract.CLITypeCodex, Workdir: dir, ProviderRef: providerID, ModelRef: providerID + "/max",
	}); err != nil {
		t.Fatal(err)
	}
	planner := newAppLaunchPlanner(cfgSvc, secSvc, defaults, fakeCLIResolver{}, fakePlatformCaps(), paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), home)
	plan, failure := planner.BuildPlan(context.Background(), launchplan.BuildRequest{CLIType: contract.CLITypeCodex, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded})
	if failure != nil {
		t.Fatalf("BuildPlan failure: %#v", failure)
	}
	defer plan.Secrets.Dispose()
	for _, effect := range plan.Effects {
		if effect.Config != nil {
			t.Fatal("Codex plan must not mutate shared config.toml")
		}
		if effect.Process == nil {
			continue
		}
		joinedArgs := strings.Join(effect.Process.Resolved.CLI.Args, "\n")
		for _, want := range []string{
			"gpt-5.6-luna", `model_reasoning_effort="max"`, "model_context_window=1047576",
			"model_auto_compact_token_limit=900000", `model_provider="amagi-codebox-provider"`,
			`base_url="https://proxy.example.com/v1"`,
		} {
			if !strings.Contains(joinedArgs, want) {
				t.Fatalf("Codex process args missing %q: %v", want, effect.Process.Resolved.CLI.Args)
			}
		}
		if !envContainsExact(effect.Process.Resolved.Env.Variables, "OPENAI_API_KEY=codex-secret-123456789") {
			t.Fatalf("Codex process env missing provider credential: %v", effect.Process.Resolved.Env.Variables)
		}
	}
}

// --- M-01: fake services verify Start parameters ---

func TestSharedServiceFingerprintIsExactTupleHash(t *testing.T) {
	longPrefix := "https://api.example.test/" + strings.Repeat("segment/", 12)
	base := sharedServiceFingerprint("svc-left", longPrefix+"left", 8787)
	for name, candidate := range map[string][32]byte{
		"url-suffix": sharedServiceFingerprint("svc-left", longPrefix+"right", 8787),
		"port":       sharedServiceFingerprint("svc-left", longPrefix+"left", 8788),
		"service":    sharedServiceFingerprint("svc-right", longPrefix+"left", 8787),
		"boundary":   sharedServiceFingerprint("svc-left", longPrefix+"left8", 787),
	} {
		if candidate == base {
			t.Fatalf("%s change collided with exact tuple fingerprint", name)
		}
	}
	if sharedServiceFingerprint("svc", "https://x.test/x1", 23) == sharedServiceFingerprint("svc", "https://x.test/x12", 3) {
		t.Fatal("length-boundary tuple ambiguity collided")
	}
}

// --- M-02: Pi provider ID = PiProviderID ---

func TestBuildPlanPiProviderIDMatchesConfig(t *testing.T) {
	p, _, _, _ := testPlannerSetup(t, contract.CLITypePi, "pi-provider", "pi-key-123456789")
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failure != nil {
		t.Fatalf("BuildPlan: %v", failure)
	}
	defer plan.Secrets.Dispose()
	// Extract config mutation content and argv --provider.
	var configContent []byte
	for _, eff := range plan.Effects {
		if eff.Config != nil {
			content, ok := plan.Secrets.Buffer(eff.Config.Candidate)
			if !ok {
				t.Fatal("config buffer not found")
			}
			configContent = content
		}
	}
	if configContent == nil {
		t.Fatal("Pi plan should have config mutation")
	}
	// The config should contain amagi-pi-provider.
	var cfg map[string]any
	if err := json.Unmarshal(configContent, &cfg); err != nil {
		t.Fatalf("unmarshal config: %v", err)
	}
	providers, ok := cfg["providers"].(map[string]any)
	if !ok {
		t.Fatal("config missing providers map")
	}
	expectedID := "amagi-pi-provider"
	if _, ok := providers[expectedID]; !ok {
		t.Fatalf("config providers missing %s, have: %v", expectedID, providers)
	}
}

func TestBuildPlanPiCredentialArgvConfigEnvJoint(t *testing.T) {
	for _, cli := range []contract.CLIType{contract.CLITypePi} {
		t.Run(string(cli), func(t *testing.T) {
			home := isolatedHome(t)
			dir := t.TempDir()
			cfgSvc := config.NewConfigService(dir)
			if err := cfgSvc.Load(); err != nil {
				t.Fatal(err)
			}
			secSvc := secrets.NewSecretsService(dir)
			settingsSvc := settings.NewService(dir)
			if err := settingsSvc.Load(); err != nil {
				t.Fatal(err)
			}
			defaults, err := launchplan.NewDefaultStore(settingsSvc)
			if err != nil {
				t.Fatal(err)
			}
			providerID := "joint-provider"
			secret := "joint-secret-123456789"
			provider := config.Provider{
				Anthropic:    &config.AnthropicFormat{Enabled: true, BaseURL: "https://joint.example/v1", AuthKey: config.AuthTypeAPIKey},
				DefaultModel: "joint-model",
				Presets: map[string]config.Preset{
					"joint-preset": {Name: "joint-preset", Model: "joint-model", Parameters: config.Parameters{ReasoningEffort: "high"}},
				},
			}
			if err := cfgSvc.SaveProvider(providerID, provider); err != nil {
				t.Fatal(err)
			}
			if err := secSvc.SetAPIKey(providerID, secret); err != nil {
				t.Fatal(err)
			}
			if err := defaults.RecordDesktopActivation(launchplan.StableRecipe{
				CLIType: cli, Workdir: dir, ProviderRef: providerID, PresetRef: "joint-preset", ModelRef: "joint-preset", ShellRef: "/bin/sh",
			}); err != nil {
				t.Fatal(err)
			}
			planner := newAppLaunchPlanner(cfgSvc, secSvc, defaults, fakeCLIResolver{}, fakePlatformCaps(), paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), home)
			plan, failure := planner.BuildPlan(context.Background(), launchplan.BuildRequest{CLIType: cli, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded})
			if failure != nil {
				t.Fatalf("BuildPlan failure: %v", failure)
			}
			defer plan.Secrets.Dispose()

			var process *launchplan.ProcessStartSpec
			var configContent []byte
			for _, effect := range plan.Effects {
				if effect.Process != nil {
					process = effect.Process
				}
				if effect.Config != nil {
					configContent, _ = plan.Secrets.Buffer(effect.Config.Candidate)
				}
			}
			if process == nil || configContent == nil {
				t.Fatal("joint plan missing process or config effect")
			}
			wantProvider := "amagi-" + providerID
			wantArgs := []string{"--provider", wantProvider, "--model", "joint-model", "--thinking", "high"}
			if strings.Join(process.Resolved.CLI.Args, "|") != strings.Join(wantArgs, "|") {
				t.Fatalf("argv = %v, want %v", process.Resolved.CLI.Args, wantArgs)
			}
			if !strings.Contains(process.Resolved.StartupCommand, "--provider "+wantProvider) ||
				!strings.Contains(process.Resolved.StartupCommand, "--model joint-model") ||
				!strings.Contains(process.Resolved.StartupCommand, "--thinking high") {
				t.Fatalf("startup command missing exact args: %q", process.Resolved.StartupCommand)
			}
			if !envContainsExact(process.Resolved.Env.Variables, "ANTHROPIC_API_KEY="+secret) {
				t.Fatalf("resolved env missing exact credential: %v", process.Resolved.Env.Variables)
			}
			var cfg map[string]any
			if err := json.Unmarshal(configContent, &cfg); err != nil {
				t.Fatal(err)
			}
			providers := cfg["providers"].(map[string]any)
			entry := providers[wantProvider].(map[string]any)
			if entry["apiKey"] != secret {
				t.Fatalf("config apiKey = %#v, want exact secret", entry["apiKey"])
			}
		})
	}
}

func TestBuildPlanPiMissingCredentialTypedFailBeforeResolve(t *testing.T) {
	for _, cli := range []contract.CLIType{contract.CLITypePi} {
		t.Run(string(cli), func(t *testing.T) {
			home := isolatedHome(t)
			dir := t.TempDir()
			cfgSvc := config.NewConfigService(dir)
			_ = cfgSvc.Load()
			settingsSvc := settings.NewService(dir)
			_ = settingsSvc.Load()
			defaults, _ := launchplan.NewDefaultStore(settingsSvc)
			_ = cfgSvc.SaveProvider("missing-key", config.Provider{
				Anthropic:    &config.AnthropicFormat{Enabled: true, BaseURL: "https://missing.example", AuthKey: config.AuthTypeAPIKey},
				DefaultModel: "model",
			})
			_ = defaults.RecordDesktopActivation(launchplan.StableRecipe{CLIType: cli, Workdir: dir, ProviderRef: "missing-key", ModelRef: "model"})
			resolver := &countingCLIResolver{}
			planner := newAppLaunchPlanner(cfgSvc, secrets.NewSecretsService(dir), defaults, resolver, fakePlatformCaps(), paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), home)
			plan, failure := planner.BuildPlan(context.Background(), launchplan.BuildRequest{CLIType: cli, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded})
			if plan != nil {
				plan.Secrets.Dispose()
				t.Fatal("missing credential produced a plan")
			}
			if failure == nil || failure.Kind != launchplan.FailureLaunchContext {
				t.Fatalf("failure = %#v, want typed launch context", failure)
			}
			if resolver.calls != 0 {
				t.Fatalf("resolver calls = %d, want 0 before process planning", resolver.calls)
			}
		})
	}
}

func TestBuildPlanPiOAuthIsKeylessBuiltInAndClearsInheritedCredentials(t *testing.T) {
	for _, cli := range []contract.CLIType{contract.CLITypePi} {
		t.Run(string(cli), func(t *testing.T) {
			home := isolatedHome(t)
			t.Setenv("ANTHROPIC_API_KEY", "must-not-inherit")
			t.Setenv("ANTHROPIC_AUTH_TOKEN", "must-not-inherit")
			t.Setenv("ANTHROPIC_BASE_URL", "https://must-not-inherit.example")
			dir := t.TempDir()
			configService := config.NewConfigService(dir)
			_ = configService.Load()
			settingsService := settings.NewService(dir)
			_ = settingsService.Load()
			defaults, _ := launchplan.NewDefaultStore(settingsService)
			if err := configService.SaveProvider("oauth", config.Provider{
				Anthropic: &config.AnthropicFormat{Enabled: true, AuthKey: config.AuthTypeOAuth}, DefaultModel: "oauth-model",
			}); err != nil {
				t.Fatal(err)
			}
			if err := defaults.RecordDesktopActivation(launchplan.StableRecipe{
				CLIType: cli, Workdir: dir, ProviderRef: "oauth", ModelRef: "oauth-model",
			}); err != nil {
				t.Fatal(err)
			}
			planner := newAppLaunchPlanner(configService, secrets.NewSecretsService(dir), defaults, fakeCLIResolver{}, fakePlatformCaps(), paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), home)
			plan, failure := planner.BuildPlan(context.Background(), launchplan.BuildRequest{CLIType: cli, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded})
			if failure != nil {
				t.Fatalf("OAuth keyless plan failure: %#v", failure)
			}
			defer plan.Secrets.Dispose()
			for _, effect := range plan.Effects {
				if effect.Config != nil {
					t.Fatal("OAuth built-in plan generated a credential config mutation")
				}
				if effect.Process != nil {
					if strings.Join(effect.Process.Resolved.CLI.Args, "|") != "--provider|anthropic|--model|oauth-model" {
						t.Fatalf("OAuth argv = %v", effect.Process.Resolved.CLI.Args)
					}
					for _, entry := range effect.Process.Resolved.Env.Variables {
						if strings.HasPrefix(entry, "ANTHROPIC_API_KEY=") || strings.HasPrefix(entry, "ANTHROPIC_AUTH_TOKEN=") || strings.HasPrefix(entry, "ANTHROPIC_BASE_URL=") {
							t.Fatalf("OAuth plan inherited credential routing env: %q", entry)
						}
					}
				}
			}
		})
	}
}

func envContainsExact(env []string, want string) bool {
	for _, entry := range env {
		if entry == want {
			return true
		}
	}
	return false
}

type countingCLIResolver struct{ calls int }

func (r *countingCLIResolver) Resolve(req platform.ResolveRequest) (platform.ResolvedLaunchSpec, error) {
	r.calls++
	return fakeCLIResolver{}.Resolve(req)
}

func (r *countingCLIResolver) ResolveExecutable(command string, args []string, env []string) (platform.ResolvedCLI, platform.LaunchDiagnostics, error) {
	return fakeCLIResolver{}.ResolveExecutable(command, args, env)
}

// --- M-02: builder failure produces typed failure, not silent fallback ---

func TestBuildPlanPiBuilderFailureFailsClosed(t *testing.T) {
	homeDir := isolatedHome(t)
	dir := t.TempDir()
	cfgSvc := config.NewConfigService(dir)
	cfgSvc.Load()
	settingsSvc := settings.NewService(dir)
	settingsSvc.Load()
	defaults, _ := launchplan.NewDefaultStore(settingsSvc)
	// Provider without any format (not Anthropic/OpenAI compatible) → BuildPiModelsConfig will fail.
	cfgSvc.SaveProvider("bad", config.Provider{DefaultModel: "m"})
	defaults.RecordDesktopActivation(launchplan.StableRecipe{
		CLIType: contract.CLITypePi, Workdir: dir,
		ProviderRef: "bad", PresetRef: "x", ModelRef: "m",
	})
	p := newAppLaunchPlanner(cfgSvc, secrets.NewSecretsService(dir), defaults, fakeCLIResolver{},
		fakePlatformCaps(), paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), homeDir)
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if plan != nil {
		plan.Secrets.Dispose()
		t.Fatal("BuildPlan should fail for bad provider (M-02: no silent fallback)")
	}
	if failure == nil {
		t.Fatal("expected failure for bad provider")
	}
}

// --- C-01: Bootstrap effect carries startup command ---

func TestBuildBootstrapEffectWritesOnlyShellAttach(t *testing.T) {
	for _, tc := range []struct {
		mode platform.LaunchBootstrapMode
		want string
	}{
		{mode: platform.BootstrapDirectCommand},
		{mode: platform.BootstrapShellInline},
		{mode: platform.BootstrapShellAttach, want: "target --model exact"},
	} {
		effect := buildBootstrapEffect(platform.ResolvedLaunchSpec{BootstrapMode: tc.mode, StartupCommand: "target --model exact"})
		if effect.Bootstrap == nil || effect.Bootstrap.StartupCommand != tc.want {
			t.Fatalf("mode %q bootstrap = %#v, want command %q", tc.mode, effect.Bootstrap, tc.want)
		}
	}
}

func TestBootstrapEffectCarriesStartupCommand(t *testing.T) {
	p, _, _, _ := testPlannerSetup(t, contract.CLITypeClaudeCode, "bs-provider", "bs-key-123456789")
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeClaudeCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failure != nil {
		t.Fatalf("BuildPlan: %v", failure)
	}
	defer plan.Secrets.Dispose()
	var bootstrapCmd string
	for _, eff := range plan.Effects {
		if eff.Bootstrap != nil {
			bootstrapCmd = eff.Bootstrap.StartupCommand
		}
	}
	if bootstrapCmd == "" {
		t.Fatal("bootstrap effect should carry non-empty startup command (C-01)")
	}
}

// --- M-04: Config CAS rollback tests ---

type faultAtomicConfigFile struct {
	atomicConfigFile
	failStep string
}

func (f *faultAtomicConfigFile) Chmod(mode os.FileMode) error {
	if f.failStep == "chmod-temp" {
		return errors.New("injected chmod-temp failure")
	}
	return f.atomicConfigFile.Chmod(mode)
}

func (f *faultAtomicConfigFile) Write(data []byte) (int, error) {
	if f.failStep == "write-temp" {
		return 0, errors.New("injected write-temp failure")
	}
	return f.atomicConfigFile.Write(data)
}

func (f *faultAtomicConfigFile) Sync() error {
	if f.failStep == "sync-temp" {
		return errors.New("injected sync-temp failure")
	}
	return f.atomicConfigFile.Sync()
}

func (f *faultAtomicConfigFile) Close() error {
	err := f.atomicConfigFile.Close()
	if f.failStep == "close-temp" {
		return errors.Join(err, errors.New("injected close-temp failure"))
	}
	return err
}

type faultAtomicConfigOperations struct {
	base       atomicConfigOperations
	failStep   string
	chmodCalls int
}

func (o *faultAtomicConfigOperations) MkdirAll(path string, mode os.FileMode) error {
	if o.failStep == "mkdir" {
		return errors.New("injected mkdir failure")
	}
	return o.base.MkdirAll(path, mode)
}

func (o *faultAtomicConfigOperations) Chmod(path string, mode os.FileMode) error {
	o.chmodCalls++
	if (o.failStep == "chmod-directory" && o.chmodCalls == 1) || (o.failStep == "chmod-target" && o.chmodCalls == 2) {
		return errors.New("injected chmod failure")
	}
	return o.base.Chmod(path, mode)
}

func (o *faultAtomicConfigOperations) CreateTemp(dir, pattern string) (atomicConfigFile, error) {
	if o.failStep == "create-temp" {
		return nil, errors.New("injected create-temp failure")
	}
	file, err := o.base.CreateTemp(dir, pattern)
	if err != nil {
		return nil, err
	}
	return &faultAtomicConfigFile{atomicConfigFile: file, failStep: o.failStep}, nil
}

func (o *faultAtomicConfigOperations) Rename(oldPath, newPath string) error {
	if o.failStep == "rename" {
		return errors.New("injected rename failure")
	}
	return o.base.Rename(oldPath, newPath)
}

func (o *faultAtomicConfigOperations) Remove(path string) error { return o.base.Remove(path) }
func (o *faultAtomicConfigOperations) SyncDirectory(path string) error {
	if o.failStep == "sync-directory" {
		return errors.New("injected sync-directory failure")
	}
	return o.base.SyncDirectory(path)
}

func TestAtomicConfigWriteFaultProjection(t *testing.T) {
	for _, step := range []string{
		"mkdir", "chmod-directory", "create-temp", "chmod-temp", "write-temp",
		"sync-temp", "close-temp", "rename", "chmod-target", "sync-directory",
	} {
		t.Run(step, func(t *testing.T) {
			path := filepath.Join(t.TempDir(), "agent", "models.json")
			ops := &faultAtomicConfigOperations{base: osAtomicConfigOperations{}, failStep: step}
			result, err := writeAtomicConfigWithOperations(path, []byte("candidate"), 0o600, 0o700, ops)
			if err == nil {
				t.Fatalf("%s failure was ignored", step)
			}
			var ioErr *configIOError
			if !errors.As(err, &ioErr) || ioErr.step != step {
				t.Fatalf("error = %v, want typed step %q", err, step)
			}
			wantReplaced := step == "chmod-target" || step == "sync-directory"
			if result.Replaced != wantReplaced {
				t.Fatalf("Replaced = %v, want %v", result.Replaced, wantReplaced)
			}
		})
	}
}

func TestConfigMutationCASExisted(t *testing.T) {
	isolatedHome(t)
	// Create an existing config file.
	agentDir := defaultPiAgentDir()
	configPath := filepath.Join(agentDir, "models.json")
	originalContent := []byte(`{"existing":true}`)
	os.MkdirAll(agentDir, 0755)
	os.WriteFile(configPath, originalContent, 0644)
	// Create effect that writes new content.
	newContent := []byte(`{"providers":{"amagi-test":{}}}`)
	effect := &configMutationEffect{
		target:   launchplan.ConfigPi,
		content:  newContent,
		preimage: sha256.Sum256(originalContent),
	}
	_, err := effect.Apply(context.Background())
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	// Verify file was written.
	data, _ := os.ReadFile(configPath)
	if string(data) == `{"existing":true}` {
		t.Fatal("config not written")
	}
	// Compensate (CAS rollback).
	if outcome := effect.compensate(context.Background()); outcome.Disposition != launchplan.CompensationConfirmed {
		t.Fatalf("restore compensation = %#v", outcome)
	}
	// Verify restored to original.
	data, _ = os.ReadFile(configPath)
	if string(data) != `{"existing":true}` {
		t.Fatalf("config not restored after CAS rollback, got %s", data)
	}
}

func TestConfigMutationCASNonexistent(t *testing.T) {
	isolatedHome(t)
	agentDir := defaultPiAgentDir()
	configPath := filepath.Join(agentDir, "models.json")
	os.RemoveAll(agentDir) // ensure nonexistent
	newContent := []byte(`{"providers":{"amagi-test":{}}}`)
	effect := &configMutationEffect{
		target:   launchplan.ConfigPi,
		content:  newContent,
		preimage: [32]byte{}, // zero digest for nonexistent
	}
	_, err := effect.Apply(context.Background())
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	if _, err := os.Stat(configPath); err != nil {
		t.Fatal("config not created")
	}
	// Compensate: should exact-delete since original didn't exist.
	if outcome := effect.compensate(context.Background()); outcome.Disposition != launchplan.CompensationConfirmed {
		t.Fatalf("delete compensation = %#v", outcome)
	}
	if _, err := os.Stat(configPath); !os.IsNotExist(err) {
		t.Fatal("config should be deleted after CAS rollback of nonexistent original")
	}
}

func TestConfigMutationCASConcurrentEdit(t *testing.T) {
	isolatedHome(t)
	agentDir := defaultPiAgentDir()
	configPath := filepath.Join(agentDir, "models.json")
	os.MkdirAll(agentDir, 0755)
	originalContent := []byte(`{"original":true}`)
	os.WriteFile(configPath, originalContent, 0644)
	newContent := []byte(`{"providers":{"amagi-test":{}}}`)
	effect := &configMutationEffect{
		target:   launchplan.ConfigPi,
		content:  newContent,
		preimage: sha256.Sum256(originalContent),
	}
	_, err := effect.Apply(context.Background())
	if err != nil {
		t.Fatalf("Apply: %v", err)
	}
	// Simulate concurrent external edit.
	externalEdit := []byte(`{"external":true}`)
	os.WriteFile(configPath, externalEdit, 0644)
	// Compensate: should NOT overwrite external edit (CAS mismatch).
	outcome := effect.compensate(context.Background())
	data, _ := os.ReadFile(configPath)
	if string(data) != `{"external":true}` {
		t.Fatalf("CAS rollback overwrote external edit, got %s", data)
	}
	// The typed outcome conservatively projects the unresolved CAS owner.
	if outcome.Disposition != launchplan.CompensationIndeterminate {
		t.Fatalf("compensation disposition = %s, want indeterminate", outcome.Disposition)
	}
}

func TestConfigMutationCASCodexModeRestore(t *testing.T) {
	home := isolatedHome(t)
	for _, tc := range []struct {
		name     string
		target   launchplan.ConfigTarget
		path     string
		original []byte
		content  []byte
		mode     os.FileMode
	}{
		{name: "codex", target: launchplan.ConfigCodex, path: filepath.Join(home, ".codex", "config.toml"), original: []byte("model = \"retained\"\n"), content: []byte("replacement-model\nhttps://api.test.example/v1"), mode: 0o604},
	} {
		t.Run(tc.name, func(t *testing.T) {
			if err := os.MkdirAll(filepath.Dir(tc.path), 0o755); err != nil {
				t.Fatal(err)
			}
			if err := os.WriteFile(tc.path, tc.original, tc.mode); err != nil {
				t.Fatal(err)
			}
			// Windows only preserves the writable bit of the requested Unix mode.
			before, err := os.Stat(tc.path)
			if err != nil {
				t.Fatal(err)
			}
			effect := &configMutationEffect{target: tc.target, content: tc.content, preimage: sha256.Sum256(tc.original)}
			if _, err := effect.Apply(context.Background()); err != nil {
				t.Fatalf("Apply: %v", err)
			}
			outcome := effect.compensate(context.Background())
			if outcome.Disposition != launchplan.CompensationConfirmed {
				t.Fatalf("compensation = %#v", outcome)
			}
			data, err := os.ReadFile(tc.path)
			if err != nil || string(data) != string(tc.original) {
				t.Fatalf("restored content = %q, err=%v", data, err)
			}
			info, err := os.Stat(tc.path)
			if err != nil {
				t.Fatalf("stat restored config: %v", err)
			}
			if info.Mode().Perm() != before.Mode().Perm() {
				t.Fatalf("restored mode = %v, want %v", info.Mode().Perm(), before.Mode().Perm())
			}
		})
	}
}

// --- Derived: DisposeSecrets zeroes env copies ---

func TestDisposeSecretsZeroesConfigCandidate(t *testing.T) {
	planner, _, _, _ := testPlannerSetup(t, contract.CLITypePi, "dispose-provider", "dispose-key-123456789")
	plan, failure := planner.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failure != nil {
		t.Fatalf("BuildPlan: %v", failure)
	}
	prepared, err := newAppLaunchExecutor(launchExecutorDeps{}).Prepare(context.Background(), plan, launchplan.ExecutionBinding{SessionID: "dispose", RunEpoch: 1, RunHandle: "run"})
	if err != nil {
		plan.Secrets.Dispose()
		t.Fatal(err)
	}
	var derived []byte
	for i := 0; i < prepared.Count(); i++ {
		if effect, ok := prepared.Effect(i).(*configMutationEffect); ok {
			derived = effect.content
		}
	}
	if len(derived) == 0 {
		t.Fatal("config candidate copy was not prepared")
	}
	prepared.DisposeSecrets()
	for i, value := range derived {
		if value != 0 {
			t.Fatalf("derived config byte %d was not zeroed", i)
		}
	}
}

func TestDisposeSecretsZeroesEnv(t *testing.T) {
	p, _, _, _ := testPlannerSetup(t, contract.CLITypeOpenCode, "env-provider", "env-key-123456789")
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeOpenCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failure != nil {
		t.Fatalf("BuildPlan: %v", failure)
	}
	exec := newAppLaunchExecutor(launchExecutorDeps{})
	prepared, err := exec.Prepare(context.Background(), plan, launchplan.ExecutionBinding{
		SessionID: "s", RunHandle: "dummy",
	})
	if err != nil {
		plan.Secrets.Dispose()
		t.Fatalf("Prepare: %v", err)
	}
	// Find the ptyStartEffect and check it has non-empty env.
	var hadEnv bool
	for i := 0; i < prepared.Count(); i++ {
		if pt, ok := prepared.Effect(i).(*ptyStartEffect); ok {
			if len(pt.spec.Env.Variables) > 0 {
				hadEnv = true
			}
		}
	}
	prepared.DisposeSecrets()
	// After dispose, env variables should be zeroed.
	for i := 0; i < prepared.Count(); i++ {
		if pt, ok := prepared.Effect(i).(*ptyStartEffect); ok {
			for _, v := range pt.spec.Env.Variables {
				if v != "" {
					t.Fatal("env variable not zeroed after DisposeSecrets")
				}
			}
		}
	}
	if !hadEnv {
		t.Fatal("no ptyStartEffect with non-empty env found; test setup did not exercise secret env vars")
	}
}

// --- Executor Prepare/Abort ---

type unresolvedCloseWaiter struct{}

func (unresolvedCloseWaiter) Wait(context.Context) error {
	return errors.New("close remains unresolved")
}
func (unresolvedCloseWaiter) Confirmed() bool { return false }

type unresolvedCloseBinding struct {
	id         processcap.BindingID
	closeCalls uint64
}

func (b *unresolvedCloseBinding) BindingID() processcap.BindingID { return b.id }
func (b *unresolvedCloseBinding) CloseExact(context.Context) processcap.ExactCloseEvidence {
	b.closeCalls++
	evidence, err := processcap.NewExactCloseEvidence(b.id, b.closeCalls, processcap.CloseIndeterminate, unresolvedCloseWaiter{})
	if err != nil {
		panic(err)
	}
	return evidence
}

type readyFailurePTY struct{ binding *unresolvedCloseBinding }

func (p *readyFailurePTY) StartResolvedWithRunEvidence(string, platform.ResolvedLaunchSpec, any) (processcap.StartEvidence, error) {
	return processcap.StartEvidence{PID: 7171, Binding: p.binding}, nil
}
func (*readyFailurePTY) WaitReadyForBinding(context.Context, string, processcap.BindingID) error {
	return errors.New("injected ready timeout")
}
func (*readyFailurePTY) WriteRawForBinding(context.Context, string, processcap.BindingID, []byte) error {
	return nil
}

func TestExecutorAbortRetriesUnrecordedPartialPTYApply(t *testing.T) {
	owner, err := processcap.NewOwnerID()
	if err != nil {
		t.Fatal(err)
	}
	binding := &unresolvedCloseBinding{id: processcap.BindingID{Kind: processcap.BackendPTY, Owner: owner, Generation: 1}}
	plan := &launchplan.Plan{
		Recipe: launchplan.StableRecipe{CLIType: contract.CLITypeClaudeCode, Workdir: t.TempDir()},
		Effects: []launchplan.EffectSpec{{
			Kind: launchplan.EffectPTYStart,
			Process: &launchplan.ProcessStartSpec{Mode: launchplan.ModeEmbedded, Resolved: platform.ResolvedLaunchSpec{
				AppType: "claudecode", LaunchMode: "embedded", WorkDir: t.TempDir(),
				CLI: platform.ResolvedCLI{Name: "claudecode", Path: "/fake/claude"},
			}},
		}},
		Secrets: launchplan.NewEphemeralSecretBundle(),
	}
	prepared, err := newAppLaunchExecutor(launchExecutorDeps{pty: &readyFailurePTY{binding: binding}}).Prepare(context.Background(), plan, launchplan.ExecutionBinding{SessionID: "partial", RunEpoch: 1})
	if err != nil {
		t.Fatal(err)
	}
	effect := prepared.Effect(0)
	effect.ArmOwnership()
	if _, err := effect.Apply(context.Background()); err == nil {
		t.Fatal("ready failure was presented as success")
	}
	report := prepared.Abort(context.Background())
	if report.Attempted != 1 || report.Failed != 1 || binding.closeCalls != 2 {
		t.Fatalf("partial Apply compensation report=%#v closeCalls=%d, want attempted/failed/closeCalls=1/1/2", report, binding.closeCalls)
	}
	prepared.DisposeSecrets()
}

func TestExecutorPrepareAndAbort(t *testing.T) {
	p, _, _, _ := testPlannerSetup(t, contract.CLITypeOpenCode, "exec-provider", "exec-key-123456789")
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeOpenCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failure != nil {
		t.Fatalf("BuildPlan: %v", failure)
	}
	exec := newAppLaunchExecutor(launchExecutorDeps{})
	prepared, err := exec.Prepare(context.Background(), plan, launchplan.ExecutionBinding{
		SessionID: "test-session", RunHandle: "dummy-run-handle",
	})
	if err != nil {
		plan.Secrets.Dispose()
		t.Fatalf("Prepare: %v", err)
	}
	report := prepared.Abort(context.Background())
	if report.Failed > 0 {
		t.Fatalf("Abort should not fail for unapplied effects, got %d failed", report.Failed)
	}
	prepared.DisposeSecrets()
}

// --- Zero side effects ---

func TestBuildPlanDoesNotWriteConfigFiles(t *testing.T) {
	dir := isolatedHome(t)
	t.Setenv("HOME", dir) // extra safety
	p, _, _, _ := testPlannerSetup(t, contract.CLITypePi, "sideffect-provider", "side-key-123456789")
	// Reset HOME to test dir after testPlannerSetup (which sets it to its own temp).
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failure != nil {
		t.Fatalf("BuildPlan: %v", failure)
	}
	plan.Secrets.Dispose()
	if _, err := os.Stat(filepath.Join(dir, ".pi", "agent", "models.json")); err == nil {
		t.Fatal("BuildPlan should not write pi models.json")
	}
}

// --- Workdir validation/fallback (launch_workdir.go) ---

// 无效的远程 workdir 不再作为不可用的 lpCurrentDirectory 击穿到 ConPTY，
// 而是回退 canonical workdir（默认目录→Home）后正常出计划。
func TestBuildPlanInvalidWorkdirFallsBackToCanonical(t *testing.T) {
	p, _, _, _ := testPlannerSetup(t, contract.CLITypePi, "workdir-fallback-provider", "workdir-key-123456789")
	missing := filepath.Join(t.TempDir(), "definitely-missing")
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		Workdir: missing,
	})
	if failure != nil {
		t.Fatalf("BuildPlan should fall back to canonical workdir, got failure: %v", failure)
	}
	defer plan.Secrets.Dispose()
	if plan.Recipe.Workdir == "" || plan.Recipe.Workdir == missing {
		t.Fatalf("Recipe.Workdir = %q, want canonical fallback (not the invalid %q)", plan.Recipe.Workdir, missing)
	}
	if _, err := os.Stat(plan.Recipe.Workdir); err != nil {
		t.Fatalf("fallback workdir %q should exist: %v", plan.Recipe.Workdir, err)
	}
}

// requested、canonical（homeDir 字段）与真实 HOME 全部不可用时按 FailureWorkdir 失败。
func TestBuildPlanAllWorkdirsInvalidFails(t *testing.T) {
	isolatedHome(t)
	dir := t.TempDir()
	missingHome := filepath.Join(dir, "missing-home")
	t.Setenv("HOME", missingHome)
	t.Setenv("USERPROFILE", missingHome)
	settingsSvc := settings.NewService(dir)
	if err := settingsSvc.Load(); err != nil {
		t.Fatalf("settings Load: %v", err)
	}
	defaults, _ := launchplan.NewDefaultStore(settingsSvc)
	defaults.RecordDesktopActivation(launchplan.StableRecipe{
		CLIType: contract.CLITypeClaudeCode, Workdir: filepath.Join(dir, "recipe"),
		ProviderRef: "p", PresetRef: "preset", ModelRef: "m",
	})
	p := newAppLaunchPlanner(
		config.NewConfigService(dir), secrets.NewSecretsService(dir),
		defaults, fakeCLIResolver{}, fakePlatformCaps(),
		paths.NewPathsService(dir), envvars.NewEnvVarsService(dir), missingHome,
	)
	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeClaudeCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		Workdir: filepath.Join(dir, "missing-requested"),
	})
	if plan != nil {
		plan.Secrets.Dispose()
		t.Fatal("BuildPlan should fail when every workdir candidate is unusable")
	}
	if failure == nil || failure.Kind != launchplan.FailureWorkdir {
		t.Fatalf("expected FailureWorkdir, got %v", failure)
	}
}

// sharedServiceFingerprint computes SHA-256 over the exact service, upstream,
// and listen-port tuple (测试断言用：与 planner/executor 的指纹构成语义对齐)。
func sharedServiceFingerprint(service, upstreamURL string, port int) [32]byte {
	payload := make([]byte, 0, 16+len(service)+len(upstreamURL)+8)
	var scalar [8]byte
	binary.BigEndian.PutUint64(scalar[:], uint64(len(service)))
	payload = append(payload, scalar[:]...)
	payload = append(payload, service...)
	binary.BigEndian.PutUint64(scalar[:], uint64(len(upstreamURL)))
	payload = append(payload, scalar[:]...)
	payload = append(payload, upstreamURL...)
	binary.BigEndian.PutUint64(scalar[:], uint64(int64(port)))
	payload = append(payload, scalar[:]...)
	return sha256.Sum256(payload)
}

func TestBuildPlan_AgyNativeSentinelClearsGatewayDefault(t *testing.T) {
	p, settingsSvc, cfg, _ := testPlannerSetup(t, contract.CLITypeAgy, "gw", "sk-gw-key")
	if err := cfg.SaveTerminalPreset("openai", "gw/fast", config.TerminalPreset{
		Name: "Fast", Provider: "gw", Model: "gpt-4o",
	}); err != nil {
		t.Fatal(err)
	}
	if err := settingsSvc.RecordRemoteLaunchDefaultV1(string(contract.CLITypeAgy), settings.RemoteLaunchDefaultV1{
		ProviderRef: "gw", PresetRef: "gw/fast", ModelRef: "gpt-4o",
	}); err != nil {
		t.Fatal(err)
	}

	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeAgy, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			ProviderRef: contract.AgyNativeProviderRef,
			PresetRef:   contract.AgyNativePresetRef,
		},
	})
	if failure != nil {
		t.Fatalf("BuildPlan with Agy native sentinel failed: %+v", failure)
	}
	defer plan.Secrets.Dispose()
	if plan.Recipe.ProviderRef != "" || plan.Recipe.PresetRef != "" || plan.Recipe.ModelRef != "" {
		t.Fatalf("expected cleared gateway refs, got %+v", plan.Recipe)
	}
	for _, eff := range plan.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			for _, kv := range eff.Process.Resolved.Env.Variables {
				if strings.HasPrefix(kv, "AGY_LLM_GATEWAY_URL=") {
					t.Fatalf("native agy launch must not set AGY_LLM_GATEWAY_URL: %s", kv)
				}
			}
		}
	}
}

func TestBuildPlan_OpenCodeGlobalSentinelClearsPresetDefault(t *testing.T) {
	p, settingsSvc, cfg, _ := testPlannerSetup(t, contract.CLITypeOpenCode, "gw", "sk-gw-key")
	if err := cfg.SaveOpenCodePreset("team", config.OpenCodePreset{
		Name: "Team",
		Bindings: map[string]config.OpenCodeBinding{
			"gw": {LocalProvider: "gw"},
		},
	}); err != nil {
		t.Fatal(err)
	}
	if err := settingsSvc.RecordRemoteLaunchDefaultV1(string(contract.CLITypeOpenCode), settings.RemoteLaunchDefaultV1{
		ProviderRef: "opencode-preset:team", PresetRef: "team",
	}); err != nil {
		t.Fatal(err)
	}

	plan, failure := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeOpenCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			PresetRef: contract.OpenCodeGlobalPresetRef,
		},
	})
	if failure != nil {
		t.Fatalf("BuildPlan with OpenCode global sentinel failed: %+v", failure)
	}
	defer plan.Secrets.Dispose()
	if plan.Recipe.PresetRef != "" || plan.Recipe.ModelRef != "" || strings.HasPrefix(plan.Recipe.ProviderRef, "opencode-preset:") {
		t.Fatalf("expected cleared opencode preset refs, got %+v", plan.Recipe)
	}
}

func TestBuildPlan_SwitchProviderWithoutPresetClearsOldDefaults(t *testing.T) {
	// Claude: default has provider A + preset A/p1; switching to provider B (no preset) must not inherit A/p1.
	pClaude, settingsClaude, cfgClaude, secClaude := testPlannerSetup(t, contract.CLITypeClaudeCode, "provA", "sk-a")
	_ = cfgClaude.SaveProvider("provB", config.Provider{
		Anthropic: &config.AnthropicFormat{Enabled: true, BaseURL: "https://b.example"}, DefaultModel: "claude-b",
	})
	_ = secClaude.SetAPIKey("provB", "sk-b")
	_ = cfgClaude.SaveTerminalPreset("anthropic", "provA/p1", config.TerminalPreset{
		Name: "P1", Provider: "provA", Model: "claude-a",
	})
	_ = settingsClaude.RecordRemoteLaunchDefaultV1(string(contract.CLITypeClaudeCode), settings.RemoteLaunchDefaultV1{
		ProviderRef: "provA", PresetRef: "provA/p1", ModelRef: "claude-a",
	})
	planC, failC := pClaude.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeClaudeCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{ProviderRef: "provB"},
	})
	if failC != nil {
		t.Fatalf("Claude switch to provB failed: %+v", failC)
	}
	defer planC.Secrets.Dispose()
	if planC.Recipe.ProviderRef != "provB" || planC.Recipe.PresetRef != "" || planC.Recipe.ModelRef != "" {
		t.Fatalf("Claude switch leaked old preset/model: %+v", planC.Recipe)
	}

	// Codex: default has provider A + model-a; switching to provider B must not inherit model-a.
	pCodex, settingsCodex, cfgCodex, secCodex := testPlannerSetup(t, contract.CLITypeCodex, "oaA", "sk-oa-a")
	_ = cfgCodex.SaveProvider("oaB", config.Provider{
		OpenAI: &config.OpenAIFormat{Enabled: true, BaseURL: "https://oab.example/v1"}, DefaultModel: "gpt-b",
	})
	_ = secCodex.SetAPIKey("oaB", "sk-oa-b")
	_ = settingsCodex.RecordRemoteLaunchDefaultV1(string(contract.CLITypeCodex), settings.RemoteLaunchDefaultV1{
		ProviderRef: "oaA", PresetRef: "oaA/p1", ModelRef: "gpt-a",
	})
	planX, failX := pCodex.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeCodex, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{ProviderRef: "oaB"},
	})
	if failX != nil {
		t.Fatalf("Codex switch to oaB failed: %+v", failX)
	}
	defer planX.Secrets.Dispose()
	if planX.Recipe.ProviderRef != "oaB" || planX.Recipe.PresetRef != "" || planX.Recipe.ModelRef != "" {
		t.Fatalf("Codex switch leaked old preset/model: %+v", planX.Recipe)
	}
}

func TestRemotePiPresetLaunchWritesConfig(t *testing.T) {
	ctx := context.Background()
	planner, _, cfg, _ := testPlannerSetup(t, contract.CLITypePi, "glm", "test-key-123456789")
	if err := cfg.SaveTerminalPreset("openai", "glm/glm-5.4", config.TerminalPreset{
		Name: "glm-5.4", Provider: "glm", Model: "glm-5.4",
	}); err != nil {
		t.Fatal(err)
	}
	workdir := filepath.Join(t.TempDir(), "feishu-sync")
	if err := os.Mkdir(workdir, 0755); err != nil {
		t.Fatal(err)
	}
	plan, failure := planner.BuildPlan(ctx, launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		Workdir: workdir, StableRefs: &launchplan.StableLaunchRefs{
			ProviderRef: "glm", PresetRef: "glm/glm-5.4", ShellRef: `C:\Program Files\PowerShell\7\pwsh.exe`,
		},
	})
	if failure != nil {
		t.Fatal(failure)
	}
	defer plan.Secrets.Dispose()
	pty := &webuiPlanePTY{}
	prepared, err := newAppLaunchExecutor(launchExecutorDeps{pty: pty}).Prepare(ctx, plan, launchplan.ExecutionBinding{
		SessionID: "remote-pi-glm", RunEpoch: 1, RunHandle: "run",
	})
	if err != nil {
		t.Fatal(err)
	}
	defer prepared.Abort(ctx)
	// Apply the real config write before the stub PTY, including directory sync.
	for i := 0; i < prepared.Count(); i++ {
		effect := prepared.Effect(i)
		effect.ArmOwnership()
		evidence, err := effect.Apply(ctx)
		if err != nil {
			t.Fatalf("apply %v: %v", effect.Kind(), err)
		}
		prepared.RecordApplied(i, evidence)
	}
	data, err := os.ReadFile(filepath.Join(defaultPiAgentDir(), "models.json"))
	if err != nil || !strings.Contains(string(data), "glm-5.4") {
		t.Fatalf("missing preset model in Pi config, read error: %v", err)
	}
	if len(pty.capturedSpecs()) != 1 {
		t.Fatal("expected one Pi terminal start")
	}
}

func TestBuildPlan_CodexAndPiPresetWithModelOverridePreservesParameters(t *testing.T) {
	// Codex: PresetRef carries reasoning_effort="high"; ModelRef overrides model name -> both model override and effort preserved.
	pCodex, _, cfgCodex, _ := testPlannerSetup(t, contract.CLITypeCodex, "oa", "sk-oa")
	if err := cfgCodex.SaveTerminalPreset("openai", "oa/deep", config.TerminalPreset{
		Name: "Deep", Provider: "oa", Model: "gpt-5.3",
		Parameters: config.Parameters{ReasoningEffort: "high"},
	}); err != nil {
		t.Fatal(err)
	}
	planX, failX := pCodex.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeCodex, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			ProviderRef: "oa", PresetRef: "oa/deep", ModelRef: "gpt-5.4",
		},
	})
	if failX != nil {
		t.Fatalf("Codex BuildPlan failed: %+v", failX)
	}
	defer planX.Secrets.Dispose()
	foundModel, foundEffort := false, false
	for _, eff := range planX.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			args := strings.Join(eff.Process.Resolved.CLI.Args, " ")
			if strings.Contains(args, "gpt-5.4") {
				foundModel = true
			}
			if strings.Contains(args, "model_reasoning_effort=\"high\"") {
				foundEffort = true
			}
		}
	}
	if !foundModel || !foundEffort {
		t.Fatalf("Codex expected both model override gpt-5.4 (%v) and reasoning_effort=high (%v)", foundModel, foundEffort)
	}

	// Pi: PresetRef carries thinking enabled + effort="high"; ModelRef overrides model name -> both model override and --thinking preserved.
	pPi, _, cfgPi, _ := testPlannerSetup(t, contract.CLITypePi, "oa", "sk-oa")
	if err := cfgPi.SaveTerminalPreset("openai", "oa/think", config.TerminalPreset{
		Name: "Think", Provider: "oa", Model: "gpt-5.3",
		Parameters: config.Parameters{ReasoningEffort: "high", Thinking: &config.ThinkingConfig{Type: "enabled"}},
	}); err != nil {
		t.Fatal(err)
	}
	planP, failP := pPi.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			ProviderRef: "oa", PresetRef: "oa/think", ModelRef: "gpt-5.4",
		},
	})
	if failP != nil {
		t.Fatalf("Pi BuildPlan failed: %+v", failP)
	}
	defer planP.Secrets.Dispose()
	foundPiModel, foundThinking := false, false
	for _, eff := range planP.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			args := strings.Join(eff.Process.Resolved.CLI.Args, " ")
			if strings.Contains(args, "gpt-5.4") {
				foundPiModel = true
			}
			if strings.Contains(args, "--thinking high") {
				foundThinking = true
			}
		}
	}
	if !foundPiModel || !foundThinking {
		t.Fatalf("Pi expected both model override gpt-5.4 (%v) and --thinking high (%v)", foundPiModel, foundThinking)
	}
}

func TestBuildPlan_CodexAndPiInheritStoredPresetKeyFromDesktop(t *testing.T) {
	// Verify that when desktop persists PresetRef="oa/deep" + ModelRef="gpt-5.3"
	// (as LaunchCodexSession/LaunchPiSession now do), remote launch without
	// StableRefs still resolves preset parameters from PresetRef.
	pCodex, settingsCodex, cfgCodex, _ := testPlannerSetup(t, contract.CLITypeCodex, "oa", "sk-oa")
	_ = cfgCodex.SaveTerminalPreset("openai", "oa/deep", config.TerminalPreset{
		Name: "Deep", Provider: "oa", Model: "gpt-5.3",
		Parameters: config.Parameters{ReasoningEffort: "high"},
	})
	_ = settingsCodex.RecordRemoteLaunchDefaultV1(string(contract.CLITypeCodex), settings.RemoteLaunchDefaultV1{
		ProviderRef: "oa", PresetRef: "oa/deep", ModelRef: "gpt-5.3",
	})
	planX, failX := pCodex.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeCodex, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failX != nil {
		t.Fatalf("Codex BuildPlan from desktop default failed: %+v", failX)
	}
	defer planX.Secrets.Dispose()
	foundEffort := false
	for _, eff := range planX.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			if strings.Contains(strings.Join(eff.Process.Resolved.CLI.Args, " "), "model_reasoning_effort=\"high\"") {
				foundEffort = true
			}
		}
	}
	if !foundEffort {
		t.Fatalf("Codex remote launch from desktop default lost reasoning_effort=high")
	}
}

func TestBuildPlan_PiLoginPersistedDesktopDefaultAndRestart(t *testing.T) {
	pPi, settingsPi, cfgPi, _ := testPlannerSetup(t, contract.CLITypePi, "oa", "sk-oa")
	agentDir := filepath.Join(pPi.homeDir, ".pi", "agent")
	if err := os.MkdirAll(agentDir, 0o700); err != nil {
		t.Fatal(err)
	}
	authJSON := `{"anthropic":{"type":"oauth","access":"test-access","refresh":"test-refresh","expires":4102444800000}}`
	if err := os.WriteFile(filepath.Join(agentDir, "auth.json"), []byte(authJSON), 0o600); err != nil {
		t.Fatal(err)
	}

	if err := cfgPi.SavePiLoginPreset(config.PiLoginPreset{
		Name: "Pro", Provider: "anthropic", Model: "claude-sonnet-4-6", Thinking: "high",
	}); err != nil {
		t.Fatal(err)
	}
	loginKey := config.PiLoginPresetKey("anthropic", "Pro")
	loginProvID := config.PiLoginProviderID("anthropic")
	if err := settingsPi.RecordRemoteLaunchDefaultV1(string(contract.CLITypePi), settings.RemoteLaunchDefaultV1{
		ProviderRef: loginProvID,
		PresetRef:   loginKey,
		ModelRef:    "claude-sonnet-4-6",
	}); err != nil {
		t.Fatal(err)
	}

	// 1. Remote default create (no StableRefs) must succeed and preserve PresetRef.
	planCreate, failCreate := pPi.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failCreate != nil {
		t.Fatalf("Pi Login remote default create failed: %+v", failCreate)
	}
	defer planCreate.Secrets.Dispose()
	if planCreate.Recipe.PresetRef != loginKey || planCreate.Recipe.ProviderRef != loginProvID || planCreate.Recipe.ModelRef != loginKey {
		t.Fatalf("unexpected Pi Login recipe: %+v", planCreate.Recipe)
	}
	foundModelArg := false
	for _, eff := range planCreate.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			args := eff.Process.Resolved.CLI.Args
			for i := 0; i+1 < len(args); i++ {
				if args[i] == "--model" && args[i+1] == "claude-sonnet-4-6" {
					foundModelArg = true
				}
			}
		}
	}
	if !foundModelArg {
		t.Fatalf("Pi Login plan missing --model claude-sonnet-4-6 in PTY args: %+v", planCreate.Effects)
	}

	// 2. OriginRestart with persisted recipe must also succeed.
	planRestart, failRestart := pPi.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRestart, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			ProviderRef: planCreate.Recipe.ProviderRef,
			PresetRef:   planCreate.Recipe.PresetRef,
			ModelRef:    planCreate.Recipe.ModelRef,
		},
	})
	if failRestart != nil {
		t.Fatalf("Pi Login restart failed: %+v", failRestart)
	}
	defer planRestart.Secrets.Dispose()

	// 3. Explicit conflicting ModelRef override on Pi Login must fail closed.
	_, failOverride := pPi.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			ProviderRef: loginProvID,
			PresetRef:   loginKey,
			ModelRef:    "claude-opus-4-6",
		},
	})
	if failOverride == nil || failOverride.Kind != launchplan.FailureLaunchContext {
		t.Fatalf("expected FailureLaunchContext for Pi Login bare model override, got %+v", failOverride)
	}
}

func TestBuildPlan_CodexAndPiPresetModelUpdateFollowsLatestPreset(t *testing.T) {
	// Codex: desktop recorded old ModelRef="gpt-5.3", then preset upgraded to "gpt-5.4".
	pCodex, settingsCodex, cfgCodex, _ := testPlannerSetup(t, contract.CLITypeCodex, "oa", "sk-oa")
	_ = cfgCodex.SaveTerminalPreset("openai", "oa/deep", config.TerminalPreset{
		Name: "Deep", Provider: "oa", Model: "gpt-5.3",
		Parameters: config.Parameters{ReasoningEffort: "high"},
	})
	_ = settingsCodex.RecordRemoteLaunchDefaultV1(string(contract.CLITypeCodex), settings.RemoteLaunchDefaultV1{
		ProviderRef: "oa", PresetRef: "oa/deep", ModelRef: "gpt-5.3",
	})
	// Upgrade preset model without re-launching on desktop.
	_ = cfgCodex.SaveTerminalPreset("openai", "oa/deep", config.TerminalPreset{
		Name: "Deep", Provider: "oa", Model: "gpt-5.4",
		Parameters: config.Parameters{ReasoningEffort: "high"},
	})

	planX, failX := pCodex.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeCodex, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failX != nil {
		t.Fatalf("Codex BuildPlan failed: %+v", failX)
	}
	defer planX.Secrets.Dispose()
	foundCodexNew := false
	for _, eff := range planX.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			if strings.Contains(strings.Join(eff.Process.Resolved.CLI.Args, " "), "gpt-5.4") {
				foundCodexNew = true
			}
		}
	}
	if !foundCodexNew {
		t.Fatalf("Codex remote launch stayed locked on old model instead of following updated preset gpt-5.4")
	}

	// Pi: same scenario — desktop recorded old ModelRef="gpt-5.3", preset upgraded to "gpt-5.4".
	pPi, settingsPi, cfgPi, _ := testPlannerSetup(t, contract.CLITypePi, "oa", "sk-oa")
	_ = cfgPi.SaveTerminalPreset("openai", "oa/think", config.TerminalPreset{
		Name: "Think", Provider: "oa", Model: "gpt-5.3",
		Parameters: config.Parameters{ReasoningEffort: "high", Thinking: &config.ThinkingConfig{Type: "enabled"}},
	})
	_ = settingsPi.RecordRemoteLaunchDefaultV1(string(contract.CLITypePi), settings.RemoteLaunchDefaultV1{
		ProviderRef: "oa", PresetRef: "oa/think", ModelRef: "gpt-5.3",
	})
	_ = cfgPi.SaveTerminalPreset("openai", "oa/think", config.TerminalPreset{
		Name: "Think", Provider: "oa", Model: "gpt-5.4",
		Parameters: config.Parameters{ReasoningEffort: "high", Thinking: &config.ThinkingConfig{Type: "enabled"}},
	})

	planP, failP := pPi.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypePi, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if failP != nil {
		t.Fatalf("Pi BuildPlan failed: %+v", failP)
	}
	defer planP.Secrets.Dispose()
	foundPiNew, foundPiThinking := false, false
	for _, eff := range planP.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			args := strings.Join(eff.Process.Resolved.CLI.Args, " ")
			if strings.Contains(args, "gpt-5.4") {
				foundPiNew = true
			}
			if strings.Contains(args, "--thinking high") {
				foundPiThinking = true
			}
		}
	}
	if !foundPiNew || !foundPiThinking {
		t.Fatalf("Pi remote launch expected updated model gpt-5.4 (%v) and --thinking high (%v)", foundPiNew, foundPiThinking)
	}
}

func TestBuildPlan_DashboardDefaultsFallbackWhenNeverLaunched(t *testing.T) {
	p, settingsSvc, cfgSvc, _ := testPlannerSetup(t, contract.CLITypeClaudeCode, "anth", "sk-anth")
	if err := cfgSvc.SaveProvider("anth", config.Provider{
		Anthropic:    &config.AnthropicFormat{Enabled: true, BaseURL: "https://anth.example"},
		DefaultModel: "claude-sonnet-4-6",
	}); err != nil {
		t.Fatal(err)
	}
	if err := cfgSvc.SaveTerminalPreset("anthropic", "anth/main", config.TerminalPreset{
		Name: "Main", Provider: "anth", Model: "claude-sonnet-4-6",
	}); err != nil {
		t.Fatal(err)
	}
	// Never launched on desktop (clear RemoteLaunchDefaultsV1 seeded by testPlannerSetup),
	// only DashboardDefaults configured.
	s := settingsSvc.GetSettings()
	s.RemoteLaunchDefaultsV1 = map[string]settings.RemoteLaunchDefaultV1{}
	if err := settingsSvc.ReplaceSettings(*s); err != nil {
		t.Fatal(err)
	}
	if err := settingsSvc.SetDashboardDefaults(settings.DashboardDefaults{
		Provider:    "anth",
		Preset:      "anth/main",
		ClaudeShell: "pwsh",
	}); err != nil {
		t.Fatal(err)
	}

	plan, fail := p.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeClaudeCode, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
	})
	if fail != nil {
		t.Fatalf("Claude BuildPlan with DashboardDefaults fallback failed: %+v", fail)
	}
	defer plan.Secrets.Dispose()
	if plan.Recipe.ProviderRef != "anth" || plan.Recipe.PresetRef != "anth/main" || plan.Recipe.ShellRef != "pwsh" {
		t.Fatalf("unexpected recipe from DashboardDefaults fallback: %+v", plan.Recipe)
	}
}

func TestBuildPlan_AgyPresetRefWithExplicitModelOverride(t *testing.T) {
	pAgy, _, cfgAgy, _ := testPlannerSetup(t, contract.CLITypeAgy, "oa", "sk-oa")
	if err := cfgAgy.SaveProvider("oa", config.Provider{
		OpenAI: &config.OpenAIFormat{Enabled: true, BaseURL: "https://gw.example/v1", WireAPI: config.WireAPIChat},
	}); err != nil {
		t.Fatal(err)
	}
	if err := cfgAgy.SaveTerminalPreset("openai", "oa/chat", config.TerminalPreset{
		Name: "Chat", Provider: "oa", Model: "gpt-4o",
	}); err != nil {
		t.Fatal(err)
	}

	plan, fail := pAgy.BuildPlan(context.Background(), launchplan.BuildRequest{
		CLIType: contract.CLITypeAgy, Origin: launchplan.OriginRemote, Mode: launchplan.ModeEmbedded,
		StableRefs: &launchplan.StableLaunchRefs{
			PresetRef: "oa/chat",
			ModelRef:  "gpt-4.1",
		},
	})
	if fail != nil {
		t.Fatalf("Agy BuildPlan with PresetRef + ModelRef override failed: %+v", fail)
	}
	defer plan.Secrets.Dispose()
	foundGateway, foundModel := false, false
	for _, eff := range plan.Effects {
		if eff.Kind == launchplan.EffectPTYStart && eff.Process != nil {
			for _, kv := range eff.Process.Resolved.Env.Variables {
				if kv == "AGY_LLM_GATEWAY_URL=https://gw.example/v1" {
					foundGateway = true
				}
				if kv == "AGY_LLM_GATEWAY_MODELS=gpt-4.1" {
					foundModel = true
				}
			}
		}
	}
	if !foundGateway || !foundModel {
		t.Fatalf("Agy expected gateway URL (%v) and overridden model gpt-4.1 (%v)", foundGateway, foundModel)
	}
}
