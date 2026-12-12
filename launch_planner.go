package main

// launch_planner.go — Production launchplan.Planner that resolves desktop
// activation defaults into canonical Plans for all five CLIs.
//
// Design constraints (composite-commit-addendum.md §8):
//   - BuildPlan is pure read/pre-parse: no config write, no service mutation,
//     no process spawn. All side effects live in the Executor Apply phase.
//   - Remote/restart origins force ModeEmbedded.
//   - Per-CLI defaults are read from settings remoteLaunchDefaultsV1 and may be
//     overridden by explicit, non-secret remote launch selections.
//   - Probe checks executable capability independently from recipe readiness;
//     Create performs the full provider/preset/secret validation.

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"strings"

	"amagi-codebox/internal/config"
	"amagi-codebox/internal/envvars"
	"amagi-codebox/internal/launcher"
	"amagi-codebox/internal/launchplan"
	"amagi-codebox/internal/paths"
	"amagi-codebox/internal/platform"
	"amagi-codebox/internal/remote/contract"
	"amagi-codebox/internal/secrets"
	"amagi-codebox/internal/session"
	"amagi-codebox/internal/settings"
	"github.com/google/uuid"
)

// launchConfigPort is the narrow read-only interface over config.ConfigService
// used by the planner. Defined as an interface for testability.
type launchConfigPort interface {
	GetProvider(name string) (*config.Provider, error)
	ResolveTerminalPreset(terminalType, key string) (string, *config.TerminalPreset, error)
	// ResolvePiTerminalPreset：pi 启动链专用 resolver（openai 桶优先，
	// marked anthropic 桶 HarnessSync 预设 opt-in 回退）。
	ResolvePiTerminalPreset(key string) (string, *config.TerminalPreset, error)
	// ResolvePiLoginLaunch / RejectPiLoginLaunchRefs：登录引用分类与隔离拒绝
	//（R1：与公共 stable key 不相交，仅精确命中登录存储或结构化来源 id 才算登录）。
	ResolvePiLoginLaunch(modelRef, providerRef string) (*config.PiLoginPreset, bool, error)
	RejectPiLoginLaunchRefs(refs ...string) error
	GetOpenCodePreset(key string) (*config.OpenCodePreset, error)
	GetAgentTeams() config.AgentTeamsConfig
	GetAllTerminalPresets() *config.TerminalPresetsConfig
	GetModalityProbeCache() config.ModalityProbeSnapshot
}

// launchSecretsPort is the narrow read-only interface over secrets.SecretsService.
type launchSecretsPort interface {
	GetAPIKeyWithFallback(provider string) (string, string)
	GetAPIKey(provider string) (string, error)
}

// launchEnvVarsPort is the narrow read-only interface over envvars.EnvVarsService.
// Keys/PathAllowKeys 与桌面 resolveEmbeddedLaunchSpec 同源：自定义键必须进入
// WSLENV 转发清单，allowPathValue 标记键获得 /p 路径翻译与剥离豁免。
type launchEnvVarsPort interface {
	MergeWithSystem() []string
	Keys() []string
	PathAllowKeys() []string
}

// appLaunchPlanner is the production launchplan.Planner. It reads stored
// desktop activation defaults, re-resolves provider/preset/model/secret/CLI/
// shell/workdir, and builds a canonical Plan with typed Effects. BuildPlan has
// zero side effects; the Executor applies mutations.
type appLaunchPlanner struct {
	config       launchConfigPort
	secrets      launchSecretsPort
	defaults     *launchplan.DefaultStore
	resolver     platform.CLIResolver
	capabilities platform.PlatformCapabilities
	paths        *paths.PathsService
	envVars      launchEnvVarsPort
	homeDir      string
	networkEnv   func([]string) ([]string, error)
	// envObserver 是 WSL 环境防线（剥离/放行）的可观测接缝（nil 安全）：
	// 桌面 resolveEmbeddedLaunchSpec 对应动作记 WARN/INFO，remote/restart
	// 计划链经 App 装配注入同一日志面，不改变任何判定语义。
	envObserver func(level, message, detail string)
	// claudeCredentialAdmission 是凭据 admission 的纯读计划接缝（design
	// §6.3）：返回计划应携带的 SharedAdmissionSpec（false = 不携带）；错误
	// 表示池 blocked（needs-reconcile/未结事务）→ 计划构建失败，remote
	// create/restart 受影响入口关闭。nil = 未接线（测试，不携带）。
	claudeCredentialAdmission func() (launchplan.SharedAdmissionSpec, bool, error)
}

func newAppLaunchPlanner(
	cfg launchConfigPort,
	sec launchSecretsPort,
	defaults *launchplan.DefaultStore,
	resolver platform.CLIResolver,
	caps platform.PlatformCapabilities,
	pathsSvc *paths.PathsService,
	envVarsSvc launchEnvVarsPort,
	homeDir string,
) *appLaunchPlanner {
	return &appLaunchPlanner{
		config:       cfg,
		secrets:      sec,
		defaults:     defaults,
		resolver:     resolver,
		capabilities: caps,
		paths:        pathsSvc,
		envVars:      envVarsSvc,
		homeDir:      homeDir,
	}
}

// ---------------------------------------------------------------------------
// Planner interface
// ---------------------------------------------------------------------------

func cleanDashboardShell(raw string) string {
	trimmed := strings.TrimSpace(raw)
	if strings.EqualFold(trimmed, "__custom__") {
		return ""
	}
	return trimmed
}

func hasSubstantiveDashboardDefault(cli contract.CLIType, d settings.DashboardDefaults) bool {
	switch cli {
	case contract.CLITypeClaudeCode:
		return strings.TrimSpace(d.Provider) != "" && strings.TrimSpace(d.Preset) != ""
	case contract.CLITypeOpenCode:
		return strings.TrimSpace(d.OpenCodePresetKey) != ""
	default:
		return false
	}
}

func applyDashboardDefaultsToRecipe(recipe *launchplan.StableRecipe, d settings.DashboardDefaults) {
	if recipe == nil {
		return
	}
	switch recipe.CLIType {
	case contract.CLITypeClaudeCode:
		if recipe.ProviderRef == "" {
			recipe.ProviderRef = strings.TrimSpace(d.Provider)
		}
		if recipe.PresetRef == "" {
			recipe.PresetRef = strings.TrimSpace(d.Preset)
		}
		if recipe.ShellRef == "" {
			recipe.ShellRef = cleanDashboardShell(d.ClaudeShell)
		}
	case contract.CLITypeOpenCode:
		if recipe.PresetRef == "" {
			recipe.PresetRef = strings.TrimSpace(d.OpenCodePresetKey)
		}
		if recipe.ShellRef == "" {
			recipe.ShellRef = cleanDashboardShell(d.OpenCodeShell)
		}
	case contract.CLITypeCodex:
		if recipe.ShellRef == "" {
			recipe.ShellRef = cleanDashboardShell(d.CodexShell)
		}
	case contract.CLITypePi:
		if recipe.ShellRef == "" {
			recipe.ShellRef = cleanDashboardShell(d.PiShell)
		}
	case contract.CLITypeAgy:
		if recipe.ShellRef == "" {
			recipe.ShellRef = cleanDashboardShell(d.AgyShell)
		}
	}
}

func hasExplicitModelOverride(req launchplan.BuildRequest, presetRef string) bool {
	if req.StableRefs == nil {
		return false
	}
	reqModel := strings.TrimSpace(req.StableRefs.ModelRef)
	return reqModel != "" && reqModel != strings.TrimSpace(presetRef)
}

func (p *appLaunchPlanner) BuildPlan(_ context.Context, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	if !launchplan.KnownCLIType(req.CLIType) {
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
	}
	// Remote/restart force embedded.
	if req.Origin == launchplan.OriginRemote || req.Origin == launchplan.OriginRestart {
		req.Mode = launchplan.ModeEmbedded
	}
	// Read per-CLI defaults from settings. An explicit remote selection may be
	// used before this CLI has ever been launched on the desktop.
	recipe, ok := p.defaults.HostDefaultRefs(req.CLIType)
	var dash settings.DashboardDefaults
	hasDash := false
	if p.defaults != nil {
		dash, hasDash = p.defaults.DashboardDefaults()
	}
	if !ok && req.StableRefs == nil {
		if hasDash && hasSubstantiveDashboardDefault(req.CLIType, dash) {
			recipe = launchplan.StableRecipe{CLIType: req.CLIType}
			applyDashboardDefaultsToRecipe(&recipe, dash)
			ok = true
		} else {
			return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
		}
	}
	if !ok {
		recipe = launchplan.StableRecipe{CLIType: req.CLIType}
	}
	if hasDash {
		applyDashboardDefaultsToRecipe(&recipe, dash)
	}
	if recipe.PresetRef != "" {
		switch req.CLIType {
		case contract.CLITypeAgy:
			recipe.ModelRef = recipe.PresetRef
		case contract.CLITypeCodex, contract.CLITypePi:
			if recipe.ModelRef == "" {
				recipe.ModelRef = recipe.PresetRef
			}
		}
	}
	if refs := req.StableRefs; refs != nil {
		agyNativeSelected := req.CLIType == contract.CLITypeAgy &&
			(refs.ProviderRef == contract.AgyNativeProviderRef || refs.PresetRef == contract.AgyNativePresetRef)
		openCodeGlobalSelected := req.CLIType == contract.CLITypeOpenCode &&
			refs.PresetRef == contract.OpenCodeGlobalPresetRef

		if agyNativeSelected {
			recipe.ProviderRef = ""
			recipe.PresetRef = ""
			if refs.ModelRef == "" {
				recipe.ModelRef = ""
			}
		} else if openCodeGlobalSelected {
			recipe.ProviderRef = ""
			recipe.PresetRef = ""
			recipe.ModelRef = ""
		} else {
			if refs.ProviderRef != "" {
				if refs.ProviderRef != recipe.ProviderRef {
					if refs.PresetRef == "" {
						recipe.PresetRef = ""
					}
					if refs.ModelRef == "" {
						recipe.ModelRef = ""
					}
				}
				recipe.ProviderRef = refs.ProviderRef
			}
			if refs.PresetRef != "" {
				recipe.PresetRef = refs.PresetRef
				// Codex/Pi/Agy address terminal presets through ModelRef in their
				// existing desktop planners. Preserve that stable-key convention for
				// a remote preset selection unless the caller supplied a model override.
				if refs.ModelRef == "" && (req.CLIType == contract.CLITypeCodex || req.CLIType == contract.CLITypePi || req.CLIType == contract.CLITypeAgy) {
					recipe.ModelRef = refs.PresetRef
				}
			}
		}
		if refs.ModelRef != "" && !openCodeGlobalSelected {
			recipe.ModelRef = refs.ModelRef
		}
		if refs.ShellRef != "" {
			recipe.ShellRef = refs.ShellRef
		}
	}
	if req.CLIType != contract.CLITypePi {
		if err := p.config.RejectPiLoginLaunchRefs(recipe.ProviderRef, recipe.PresetRef, recipe.ModelRef); err != nil {
			return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
		}
	}
	// Canonical workdir：与桌面 Launch* 入口共用同一校验/回退链
	// （launch_workdir.go）。无效的远程 workdir 不再作为不可用的
	// lpCurrentDirectory 击穿到 ConPTY，先回退默认目录→Home；全部不可用才报
	// FailureWorkdir。这里产出的是宿主侧权威值（原生目标/会话记录）；WSL
	// 目标的最终目录在计划构建后由 finalizeWorkdir 以解析产出的
	// spec.BootstrapMode 定谳（纯目标判据，零额外探测）。
	workdir, workdirErr := resolveLaunchWorkDirChain(strings.TrimSpace(req.Workdir), p.canonicalWorkdir(), nil)
	if workdirErr != nil {
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureWorkdir, CLIType: req.CLIType}
	}
	if err := platform.ValidateLaunchRequest(p.capabilities, string(session.ModeEmbedded)); err != nil {
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureCapability, CLIType: req.CLIType}
	}
	recipe.Workdir = workdir

	var plan *launchplan.Plan
	var failure *launchplan.BuildFailure
	switch req.CLIType {
	case contract.CLITypeClaudeCode:
		plan, failure = p.buildClaudePlan(recipe, req)
	case contract.CLITypeOpenCode:
		plan, failure = p.buildOpenCodePlan(recipe, req)
	case contract.CLITypeCodex:
		plan, failure = p.buildCodexPlan(recipe, req)
	case contract.CLITypePi:
		plan, failure = p.buildPiPlan(recipe, req)
	case contract.CLITypeAgy:
		plan, failure = p.buildAgyPlan(recipe, req)
	default:
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
	}
	return p.finalizeWorkdir(plan, failure, req)
}

// finalizeWorkdir 在计划构建完成后定谳工作目录（纯目标判据：以解析产出的
// spec.BootstrapMode 为准，零额外探测；与桌面 resolveEmbeddedLaunchSpec 的
// 后置定谳同一语义/同一函数）。remote/restart 恒 embedded：
//   - WSL 目标 + 显式非空请求：Linux 形态原样保留给 wsl.exe --cd（存在性
//     由目标 distro 判定）；宿主形态校验失败直接 FailureWorkdir（明确请求
//     的 WSL 工程不得被静默换掉）；
//   - WSL 目标 + 空请求：默认目录为 Linux 形态时同样保留（用户配置的
//     ~/project 不被宿主校验吞掉）；
//   - 非 WSL 目标：维持宿主链产物，原生回退语义不变。
//
// 定谳后的目录同时写回 Recipe.Workdir（会话记录/restart 快照的忠实值）。
func (p *appLaunchPlanner) finalizeWorkdir(plan *launchplan.Plan, failure *launchplan.BuildFailure, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	if failure != nil {
		return plan, failure
	}
	for i := range plan.Effects {
		eff := &plan.Effects[i]
		if eff.Kind != launchplan.EffectPTYStart || eff.Process == nil {
			continue
		}
		spec := &eff.Process.Resolved
		wd, err := resolveLaunchWorkDirForSpec(
			spec.BootstrapMode == platform.BootstrapWSL, req.Workdir, spec.WorkDir,
			p.canonicalWorkdir(), nil)
		if err != nil {
			plan.Secrets.Dispose()
			return nil, &launchplan.BuildFailure{Kind: launchplan.FailureWorkdir, CLIType: req.CLIType}
		}
		spec.WorkDir = wd
		plan.Recipe.Workdir = wd
	}
	return plan, nil
}

func (p *appLaunchPlanner) Probe(ctx context.Context, cli contract.CLIType) (contract.CLIAvailability, *launchplan.BuildFailure) {
	if !launchplan.KnownCLIType(cli) || p.resolver == nil {
		return contract.CLIAvailability{CLIType: cli, Available: false}, &launchplan.BuildFailure{Kind: launchplan.FailureCapability, CLIType: cli}
	}
	workdir := p.canonicalWorkdir()
	if workdir == "" {
		return contract.CLIAvailability{CLIType: cli, Available: false}, &launchplan.BuildFailure{Kind: launchplan.FailureWorkdir, CLIType: cli}
	}
	_, err := p.resolver.Resolve(platform.ResolveRequest{
		AppType: string(cli), LaunchMode: string(session.ModeEmbedded), WorkDir: workdir,
		Env: p.envVars.MergeWithSystem(), PTYCols: 120, PTYRows: 40,
	})
	if err != nil {
		return contract.CLIAvailability{CLIType: cli, Available: false}, &launchplan.BuildFailure{Kind: launchplan.FailureCapability, CLIType: cli}
	}
	return contract.CLIAvailability{CLIType: cli, Available: true}, nil
}

// ---------------------------------------------------------------------------
// Claude Code
// ---------------------------------------------------------------------------

func (p *appLaunchPlanner) buildClaudePlan(recipe launchplan.StableRecipe, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	fail := func(kind launchplan.BuildFailureKind) (*launchplan.Plan, *launchplan.BuildFailure) {
		return nil, &launchplan.BuildFailure{Kind: kind, CLIType: req.CLIType}
	}

	providerName := recipe.ProviderRef
	presetName := recipe.PresetRef

	// Terminal preset bridge.
	tpProvider, tp, tpErr := p.config.ResolveTerminalPreset(string(config.TerminalPresetAnthropic), presetName)
	tpFound := tpErr == nil && tp != nil
	if tpFound && tpProvider != "" {
		providerName = tpProvider
	}

	provider, err := p.config.GetProvider(providerName)
	if err != nil || provider == nil {
		return fail(launchplan.FailureLaunchContext)
	}
	// Bridge terminal preset into provider copy for model/parameter resolution.
	if tpFound {
		provCopy := *provider
		converted := config.Preset{
			Name: tp.Name, Model: tp.Model, ModelHaiku: tp.ModelHaiku,
			ModelSonnet: tp.ModelSonnet, ModelOpus: tp.ModelOpus, Parameters: tp.Parameters,
		}
		if provCopy.Presets == nil {
			provCopy.Presets = map[string]config.Preset{}
		}
		provCopy.Presets[presetName] = converted
		*provider = provCopy
	}
	if !provider.IsAnthropicCompatible() {
		return fail(launchplan.FailureLaunchContext)
	}

	// API key.
	var apiKey string
	if !provider.IsOAuthMode() {
		apiKey = p.getAPIKey(providerName, *provider)
		if apiKey == "" {
			return fail(launchplan.FailureLaunchContext)
		}
	}

	// Preset is resolved inside computeClaudeOverrides via provider.Presets.

	// Compute env overrides without mutating the LauncherService routing port.
	overrides := computeClaudeOverrides(*provider, presetName, apiKey, p.config.GetAgentTeams())
	env := launcher.BuildEnv(p.envVars.MergeWithSystem(), overrides)

	// 方案 R 的 remote 链补齐（claude-webui design §5.4，2026-11 WSL 扩展）：
	// 生成 claude 会话 sid 并注入 --session-id（锁定转录 jsonl，消除同 workDir
	// 串扰），同时经 ProcessStartSpec.WebUIPlane 携带平面材料——执行器以
	// 字段非 nil 为门控才起平面（R8）。WSL 目标同样携带：转录根的跨界翻译
	// （UNC）与可行性裁决在 executor Prepare 阶段完成，解析失败仅降级为无平面
	// （会话照常）。CLIArgs 必须在解析前给定，而目标形态（spec.BootstrapMode）
	// 解析后才知道：桌面链本就无条件注入 --session-id，remote 链现在同样
	// 无条件注入（WSL 会话带锁定 sid 无害且是平面跟随的前提）。
	claudePlane := &launchplan.WebUIPlaneSpec{ClaudeSessionID: uuid.NewString()}
	claudeCLIArgs := []string{"--session-id", claudePlane.ClaudeSessionID}
	// Resolve CLI/shell.
	spec, err := p.resolveLaunch(platform.ResolveRequest{
		AppType: string(session.AppTypeClaudeCode), LaunchMode: string(session.ModeEmbedded),
		RequestedShellPath: recipe.ShellRef, WorkDir: recipe.Workdir, Env: env,
		CLIArgs: claudeCLIArgs,
		PTYCols: 120, PTYRows: 40,
	})
	if err != nil {
		return fail(launchplan.FailureCapability)
	}

	// Build effects in canonical order: PTY → Bootstrap.
	var admissions []launchplan.SharedAdmissionSpec
	var effects []launchplan.EffectSpec
	// Claude 订阅账号轮换（design §6.3）：canonical 凭据 admission 描述。
	// WSL 目标（distro 独立根）不携带；blocked 状态计划构建失败。
	if spec.BootstrapMode != platform.BootstrapWSL {
		if credSpec, ok, credErr := p.claudeCredentialAdmissionSpec(); credErr != nil {
			return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
		} else if ok {
			admissions = append(admissions, credSpec)
			// F07（design §6.3 R3）：受管 OAuth 启动在最终 shell 后边界清除身份/
			// 认证覆盖变量（与桌面 embedded 同一 managedClaudeIdentityBoundarySpec；
			// remote create/restart 消费同一 spec，不能只修桌面路径）。
			if provider.IsOAuthMode() {
				spec = managedClaudeIdentityBoundarySpec(spec)
			}
		}
	}
	effects = append(effects, launchplan.EffectSpec{
		Kind: launchplan.EffectPTYStart,
		Process: &launchplan.ProcessStartSpec{
			Mode: launchplan.ModeEmbedded, Resolved: spec, RequireRunHandle: true,
			WebUIPlane: claudePlane,
		},
	})
	// C-01: Bootstrap write effect carries the canonical startup command so the
	// executor writes it through the control-gated path before composite publish.
	effects = append(effects, buildBootstrapEffect(spec))

	return p.finalizePlan(recipe, admissions, effects)
}

// ---------------------------------------------------------------------------
// OpenCode
// ---------------------------------------------------------------------------

func (p *appLaunchPlanner) buildOpenCodePlan(recipe launchplan.StableRecipe, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	fail := func(kind launchplan.BuildFailureKind) (*launchplan.Plan, *launchplan.BuildFailure) {
		return nil, &launchplan.BuildFailure{Kind: kind, CLIType: req.CLIType}
	}

	presetName := recipe.PresetRef
	envOverrides := map[string]string{}
	sessionProvider := "opencode"

	// Track 1: opencode_presets (new model).
	if presetName != "" {
		if ocPreset, err := p.config.GetOpenCodePreset(presetName); err == nil && ocPreset != nil {
			getAPIKey := func(localProvider, _ string) (string, error) {
				if local, pErr := p.config.GetProvider(localProvider); pErr == nil && local != nil {
					return p.getAPIKey(localProvider, *local), nil
				}
				return "", nil
			}
			getProvider := func(name string) (*config.Provider, error) {
				return p.config.GetProvider(name)
			}
			ocOverrides, err := launcher.BuildOpenCodeEnvOverridesFromPreset(*ocPreset, getAPIKey, getProvider)
			if err != nil {
				return fail(launchplan.FailureLaunchContext)
			}
			envOverrides = ocOverrides
			sessionProvider = "opencode-preset:" + presetName
			goto resolve
		}
	}
	// Track 2: terminal_presets / legacy provider preset.
	{
		providerName := recipe.ProviderRef
		tpProvider, tp, tpErr := p.config.ResolveTerminalPreset("opencode", presetName)
		tpFound := tpErr == nil && tp != nil
		if tpFound && tpProvider != "" {
			providerName = tpProvider
		}
		if providerName != "" {
			provider, err := p.config.GetProvider(providerName)
			if err != nil || provider == nil {
				return fail(launchplan.FailureLaunchContext)
			}
			if tpFound {
				provCopy := *provider
				converted := config.Preset{
					Name: tp.Name, Model: tp.Model, Parameters: tp.Parameters, OpenCodeConfig: tp.OpenCodeCfg,
				}
				if provCopy.Presets == nil {
					provCopy.Presets = map[string]config.Preset{}
				}
				provCopy.Presets[presetName] = converted
				*provider = provCopy
			}
			apiKey := p.getAPIKey(providerName, *provider)
			if apiKey == "" {
				return fail(launchplan.FailureLaunchContext)
			}
			ocOverrides, err := launcher.BuildOpenCodeEnvOverrides(providerName, *provider, presetName, apiKey)
			if err != nil {
				return fail(launchplan.FailureLaunchContext)
			}
			envOverrides = ocOverrides
			sessionProvider = providerName
		}
	}

resolve:
	env := launcher.BuildEnv(p.envVars.MergeWithSystem(), envOverrides)
	spec, err := p.resolveLaunch(platform.ResolveRequest{
		AppType: string(session.AppTypeOpenCode), LaunchMode: string(session.ModeEmbedded),
		RequestedShellPath: recipe.ShellRef, WorkDir: recipe.Workdir, Env: env,
		PTYCols: 120, PTYRows: 40,
	})
	if err != nil {
		return fail(launchplan.FailureCapability)
	}

	// Update recipe provider ref for stable identification.
	recipe.ProviderRef = sessionProvider

	var effects []launchplan.EffectSpec
	var secrets *launchplan.EphemeralSecretBundle
	if spec.BootstrapMode == platform.BootstrapWSL && strings.TrimSpace(envOverrides["OPENCODE_CONFIG_CONTENT"]) != "" {
		// P3-S2（remote 计划接入）：OpenCode WSL 会话需要 distro 内附加层 +
		// OPENCODE_CONFIG（Linux 路径）；层内容含 apiKey，经计划 SecretBuffer
		// 生命周期管理，由执行器在 Apply 阶段写入并重锄后续 PTY 的 env（与桌面
		// prepareWSLOpenCodeLayer 同一语义：写入失败 → 启动失败）。
		secrets = launchplan.NewEphemeralSecretBundle([]byte(envOverrides["OPENCODE_CONFIG_CONTENT"]))
		effects = append(effects, launchplan.EffectSpec{
			Kind: launchplan.EffectWSLConfigSupply,
			WSLSupply: &launchplan.WSLConfigSupplySpec{
				OpenCodeLayer: &launchplan.OpenCodeLayerSpec{Content: launchplan.SecretBufferRef{Index: 0}},
			},
		})
	}
	effects = append(effects, launchplan.EffectSpec{
		Kind: launchplan.EffectPTYStart,
		Process: &launchplan.ProcessStartSpec{
			Mode: launchplan.ModeEmbedded, Resolved: spec, RequireRunHandle: true,
		},
	})
	effects = append(effects, buildBootstrapEffect(spec))
	if secrets == nil {
		secrets = launchplan.NewEphemeralSecretBundle()
	}
	return p.finalizePlanWithSecrets(recipe, nil, effects, secrets)
}

// ---------------------------------------------------------------------------
// Codex
// ---------------------------------------------------------------------------

func (p *appLaunchPlanner) buildCodexPlan(recipe launchplan.StableRecipe, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	fail := func(kind launchplan.BuildFailureKind) (*launchplan.Plan, *launchplan.BuildFailure) {
		return nil, &launchplan.BuildFailure{Kind: kind, CLIType: req.CLIType}
	}

	providerID := recipe.ProviderRef
	modelRef := recipe.ModelRef
	var selectedPresetParams *config.Parameters

	// Terminal preset / legacy fallback for model resolution.
	// Prefer PresetRef when present so an explicit ModelRef override still
	// preserves the selected preset's parameters (reasoning_effort, etc.).
	explicitModelOverride := hasExplicitModelOverride(req, recipe.PresetRef)
	var tpProvider string
	var tp *config.TerminalPreset
	var tpErr error
	tpFound := false
	if recipe.PresetRef != "" {
		tpProvider, tp, tpErr = p.config.ResolveTerminalPreset(string(config.TerminalPresetOpenAI), recipe.PresetRef)
		tpFound = tpErr == nil && tp != nil
	}
	if !tpFound && modelRef != "" {
		tpProvider, tp, tpErr = p.config.ResolveTerminalPreset(string(config.TerminalPresetOpenAI), modelRef)
		tpFound = tpErr == nil && tp != nil
		if tpFound {
			explicitModelOverride = false
		}
	}
	if tpFound {
		if tpProvider != "" {
			providerID = tpProvider
		}
		if !explicitModelOverride {
			modelRef = tp.Model
		}
		params := tp.Parameters
		selectedPresetParams = &params
	}
	if !tpFound && providerID != "" {
		if provider, pErr := p.config.GetProvider(providerID); pErr == nil && provider != nil {
			legacyKey := recipe.PresetRef
			if legacyKey == "" {
				legacyKey = modelRef
			}
			if preset, ok := provider.Presets[legacyKey]; ok {
				params := preset.Parameters
				selectedPresetParams = &params
				if !explicitModelOverride {
					resolved := preset.Model
					if resolved == "" {
						resolved = provider.DefaultModel
					}
					modelRef = resolved
				}
			}
		}
	}

	provider, err := p.config.GetProvider(providerID)
	if err != nil || provider == nil {
		return fail(launchplan.FailureLaunchContext)
	}
	if !isOpenAIProvider(*provider) {
		return fail(launchplan.FailureLaunchContext)
	}
	launchSettings := resolveCodexLaunchSettings(*provider, modelRef)
	if selectedPresetParams != nil {
		applyCodexPresetParameters(&launchSettings, *selectedPresetParams)
	}
	if launchSettings.Model == "" {
		return fail(launchplan.FailureLaunchContext)
	}

	// Provider env injection.
	envOverrides := map[string]string{}
	codexProviderBaseURL := ""
	apiKey := p.getAPIKey(providerID, *provider)
	if apiKey != "" {
		envOverrides["OPENAI_API_KEY"] = apiKey
		if baseURL := provider.EffectiveBaseURL("openai"); baseURL != "" {
			envOverrides["OPENAI_BASE_URL"] = baseURL
			if isCustomCodexOpenAIBaseURL(baseURL) {
				codexProviderBaseURL = baseURL
			}
		}
	}
	if baseURL := provider.EffectiveBaseURL("openai"); isCustomCodexOpenAIBaseURL(baseURL) && codexProviderBaseURL == "" {
		return fail(launchplan.FailureLaunchContext)
	}

	launchSettings.ProviderBaseURL = codexProviderBaseURL

	env := launcher.BuildEnv(p.envVars.MergeWithSystem(), envOverrides)
	args := buildCodexCLIArgs(launchSettings)
	spec, err := p.resolveLaunch(platform.ResolveRequest{
		AppType: string(session.AppTypeCodex), LaunchMode: string(session.ModeEmbedded),
		RequestedShellPath: recipe.ShellRef, WorkDir: recipe.Workdir, Env: env,
		CLIArgs: args, PTYCols: 120, PTYRows: 40,
	})
	if err != nil {
		return fail(launchplan.FailureCapability)
	}

	// Effects: PTYStart. Model/provider/preset routing is
	// carried as per-process CLI overrides, so concurrent Codex sessions never
	// race by rewriting the user's config.toml.
	var admissions []launchplan.SharedAdmissionSpec
	var effects []launchplan.EffectSpec
	effects = append(effects, launchplan.EffectSpec{
		Kind: launchplan.EffectPTYStart,
		Process: &launchplan.ProcessStartSpec{
			Mode: launchplan.ModeEmbedded, Resolved: spec, RequireRunHandle: true,
		},
	})
	effects = append(effects, buildBootstrapEffect(spec))
	return p.finalizePlan(recipe, admissions, effects)
}

// ---------------------------------------------------------------------------
// Pi
// ---------------------------------------------------------------------------

func (p *appLaunchPlanner) buildPiPlan(recipe launchplan.StableRecipe, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	// 登录路由与启动解析同一分类器：精确命中登录存储，或 provider ref 是
	// 结构化登录来源 id。普通 "pi-login/Daily" 公共 key 不再被前缀劫持（R1）。
	loginLookupKey := recipe.PresetRef
	if loginLookupKey == "" {
		loginLookupKey = recipe.ModelRef
	}
	if _, isLogin, _ := p.config.ResolvePiLoginLaunch(loginLookupKey, recipe.ProviderRef); isLogin {
		return p.buildPiLoginPlan(recipe, req)
	}
	providerID := recipe.ProviderRef
	modelRef := recipe.ModelRef
	explicitModelOverride := hasExplicitModelOverride(req, recipe.PresetRef)
	// 回退语义：openai 桶（pi 原生桶，撞名优先）→ anthropic 桶 HarnessSync
	// 标记预设（opt-in）；unmarked anthropic 预设不命中，走 legacy 回退。
	var tpProvider string
	var tp *config.TerminalPreset
	var tpErr error
	tpFound := false
	if recipe.PresetRef != "" {
		tpProvider, tp, tpErr = p.config.ResolvePiTerminalPreset(recipe.PresetRef)
		tpFound = tpErr == nil && tp != nil
	}
	if !tpFound && modelRef != "" {
		tpProvider, tp, tpErr = p.config.ResolvePiTerminalPreset(modelRef)
		tpFound = tpErr == nil && tp != nil
		if tpFound {
			explicitModelOverride = false
		}
	}
	var presetParams config.Parameters
	if tpFound {
		if tpProvider != "" {
			providerID = tpProvider
		}
		if !explicitModelOverride {
			modelRef = tp.Model
		}
		presetParams = tp.Parameters
	}
	if !tpFound && providerID != "" {
		if prov, pErr := p.config.GetProvider(providerID); pErr == nil && prov != nil {
			legacyKey := recipe.PresetRef
			if legacyKey == "" {
				legacyKey = modelRef
			}
			if preset, ok := prov.Presets[legacyKey]; ok {
				if !explicitModelOverride {
					resolved := preset.Model
					if resolved == "" {
						resolved = prov.DefaultModel
					}
					modelRef = resolved
				}
				presetParams = preset.Parameters
			}
		}
	}
	var result piLaunchResult
	if prov, pErr := p.config.GetProvider(providerID); pErr == nil && prov != nil {
		s := resolvePiLaunchSettings(*prov, modelRef, presetParams)
		result = piLaunchResult(s)
	} else {
		result = piLaunchResult{Model: modelRef}
	}
	return p.buildConfiguredPiPlan(recipe, req, session.AppTypePi, string(config.TerminalPresetOpenAI),
		launcher.BuildPiModelsConfig, launcher.MergePiAgentConfig,
		defaultPiAgentDir, launchplan.ConfigPi, result,
	)
}

// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------

func agyLaunchSettings(cfg launchConfigPort, model, providerID string, keyFor func(string, config.Provider) string) (string, map[string]string, error) {
	if err := cfg.RejectPiLoginLaunchRefs(providerID, model); err != nil {
		return "", nil, err
	}
	if id, preset, err := cfg.ResolveTerminalPreset("openai", model); err == nil && preset != nil {
		providerID, model = id, preset.Model
	}
	if providerID == "" {
		return model, nil, nil
	}
	p, err := cfg.GetProvider(providerID)
	if err != nil || p == nil || !p.IsOpenAICompatible() {
		return "", nil, fmt.Errorf("agy 需要 OpenAI Chat Completions 网关预设")
	}
	if p.OpenAI != nil && p.OpenAI.EffectiveWireAPI() == "responses" {
		return "", nil, fmt.Errorf("agy 网关使用 Chat Completions 协议")
	}
	key := keyFor(providerID, *p)
	if key == "" {
		return "", nil, fmt.Errorf("agy 网关缺少 API Key")
	}
	endpoint := p.EffectiveBaseURL("openai")
	if endpoint == "" {
		endpoint = "https://api.openai.com/v1"
	}
	env := map[string]string{"AGY_LLM_GATEWAY_URL": endpoint, "AGY_LLM_GATEWAY_WIRE_PROTOCOL": "openai", "AGY_LLM_GATEWAY_API_KEY": key}
	if model != "" {
		env["AGY_LLM_GATEWAY_MODELS"] = model
	}
	return model, env, nil
}

func (p *appLaunchPlanner) buildAgyPlan(recipe launchplan.StableRecipe, req launchplan.BuildRequest) (*launchplan.Plan, *launchplan.BuildFailure) {
	providerID := recipe.ProviderRef
	modelRef := recipe.ModelRef
	explicitModelOverride := hasExplicitModelOverride(req, recipe.PresetRef)
	if recipe.PresetRef != "" {
		if tpProvider, tp, tpErr := p.config.ResolveTerminalPreset(string(config.TerminalPresetOpenAI), recipe.PresetRef); tpErr == nil && tp != nil {
			if tpProvider != "" {
				providerID = tpProvider
			}
			if !explicitModelOverride {
				modelRef = tp.Model
			}
		}
	}
	model, overrides, err := agyLaunchSettings(p.config, modelRef, providerID, p.getAPIKey)
	if err != nil {
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
	}
	spec, err := p.resolveLaunch(platform.ResolveRequest{
		AppType: string(session.AppTypeAgy), LaunchMode: string(session.ModeEmbedded),
		RequestedShellPath: recipe.ShellRef, WorkDir: recipe.Workdir, CLIArgs: launcher.AgyArgs(model, overrides["AGY_LLM_GATEWAY_URL"] != ""),
		Env: launcher.BuildEnv(p.envVars.MergeWithSystem(), overrides), PTYCols: 120, PTYRows: 40,
	})
	if err != nil {
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureCapability, CLIType: req.CLIType}
	}
	return p.finalizePlan(recipe, nil, []launchplan.EffectSpec{
		{Kind: launchplan.EffectPTYStart, Process: &launchplan.ProcessStartSpec{Mode: launchplan.ModeEmbedded, Resolved: spec, RequireRunHandle: true}},
		buildBootstrapEffect(spec),
	})
}

type piConfigBuilder func(providerName string, provider config.Provider, model string, apiKey string, params config.Parameters, presetModels []launcher.ManagedProviderModel) (map[string]any, error)

type piConfigMerger func(cfg map[string]any, agentDir string) map[string]any

// piLaunchResult holds the resolved provider/model/thinking for Pi.
type piLaunchResult struct {
	Provider string
	Model    string
	Thinking string
}

func (p *appLaunchPlanner) buildConfiguredPiPlan(
	recipe launchplan.StableRecipe,
	req launchplan.BuildRequest,
	appType session.AppType,
	terminalType string,
	configBuilder piConfigBuilder,
	configMerger piConfigMerger,
	agentDirFn func() string,
	configTarget launchplan.ConfigTarget,
	launchResult piLaunchResult,
) (*launchplan.Plan, *launchplan.BuildFailure) {
	fail := func(kind launchplan.BuildFailureKind) (*launchplan.Plan, *launchplan.BuildFailure) {
		return nil, &launchplan.BuildFailure{Kind: kind, CLIType: req.CLIType}
	}

	providerID := recipe.ProviderRef
	modelRef := recipe.ModelRef

	// Terminal preset / legacy fallback.
	// 与 buildPiPlan 同一回退语义：openai 桶优先 → marked
	// anthropic 预设（HarnessSync opt-in）。此处仅取 providerID 回退与
	// presetParams（模型解析已在调用方写入 launchResult）。
	var tpProvider string
	var tp *config.TerminalPreset
	var tpErr error
	tpFound := false
	if recipe.PresetRef != "" {
		tpProvider, tp, tpErr = p.config.ResolvePiTerminalPreset(recipe.PresetRef)
		tpFound = tpErr == nil && tp != nil
	}
	if !tpFound && modelRef != "" {
		tpProvider, tp, tpErr = p.config.ResolvePiTerminalPreset(modelRef)
		tpFound = tpErr == nil && tp != nil
	}
	var presetParams config.Parameters
	if tpFound {
		if tpProvider != "" {
			providerID = tpProvider
		}
		presetParams = tp.Parameters
	}
	if !tpFound && providerID != "" {
		if provider, pErr := p.config.GetProvider(providerID); pErr == nil && provider != nil {
			// 预设命中时仅取 presetParams：模型解析已在调用方经
			// resolvePiLaunchSettings 写入 launchResult，
			// 此处的 modelRef 解析结果不会被后续读取。
			legacyKey := recipe.PresetRef
			if legacyKey == "" {
				legacyKey = modelRef
			}
			if preset, ok := provider.Presets[legacyKey]; ok {
				presetParams = preset.Parameters
			}
		}
	}

	provider, err := p.config.GetProvider(providerID)
	if err != nil || provider == nil {
		return fail(launchplan.FailureLaunchContext)
	}
	if launchResult.Model == "" {
		return fail(launchplan.FailureLaunchContext)
	}

	apiKey := p.getAPIKey(providerID, *provider)

	// M-02: OAuth is the only keyless built-in mode. Every generated custom
	// provider is credential-bearing and fails with a typed launch-context error
	// before config/process effects when its resolved secret is absent.
	envOverrides := map[string]string{
		"PI_CODING_AGENT_DIR": "", // BuildEnv deletes on empty.
	}
	var configBuf []byte
	var preimage [32]byte
	hasConfigMutation := false
	if provider.IsOAuthMode() {
		var inheritedCredential string
		launchResult.Provider, inheritedCredential = piProviderMappingForType(terminalType, *provider)
		if launchResult.Provider == "" {
			return fail(launchplan.FailureLaunchContext)
		}
		if inheritedCredential != "" {
			envOverrides[inheritedCredential] = ""
		}
		switch launchResult.Provider {
		case "anthropic":
			envOverrides["ANTHROPIC_API_KEY"] = ""
			envOverrides["ANTHROPIC_AUTH_TOKEN"] = ""
			envOverrides["ANTHROPIC_BASE_URL"] = ""
		case "openai":
			envOverrides["OPENAI_API_KEY"] = ""
			envOverrides["OPENAI_BASE_URL"] = ""
		}
	} else {
		if strings.TrimSpace(apiKey) == "" {
			return fail(launchplan.FailureLaunchContext)
		}
		cfg, cfgErr := configBuilder(providerID, *provider, launchResult.Model, apiKey, presetParams, launcher.ManagedPresetModels(providerID, *provider, p.config.GetAllTerminalPresets(), p.config.GetModalityProbeCache(), config.TerminalPresetOpenAI))
		if cfgErr != nil {
			return fail(launchplan.FailureLaunchContext)
		}
		agentDir := agentDirFn()
		cfg = configMerger(cfg, agentDir)
		jsonBytes, jsonErr := json.Marshal(cfg)
		if jsonErr != nil {
			return fail(launchplan.FailureLaunchContext)
		}
		configBuf = jsonBytes
		preimage = computeFilePreimage(filepath.Join(agentDir, configFileName(configTarget)))
		hasConfigMutation = true
		launchResult.Provider = customProviderID(terminalType, providerID)
		if _, apiKeyEnv := piProviderMappingForType(terminalType, *provider); apiKeyEnv != "" {
			envOverrides[apiKeyEnv] = apiKey
		}
	}

	env := launcher.BuildEnv(p.envVars.MergeWithSystem(), envOverrides)
	args := []string{}
	if launchResult.Provider != "" {
		args = append(args, "--provider", launchResult.Provider)
	}
	if launchResult.Model != "" {
		args = append(args, "--model", launchResult.Model)
	}
	if launchResult.Thinking != "" {
		args = append(args, "--thinking", launchResult.Thinking)
	}
	spec, err := p.resolveLaunch(platform.ResolveRequest{
		AppType: string(appType), LaunchMode: string(session.ModeEmbedded),
		RequestedShellPath: recipe.ShellRef, WorkDir: recipe.Workdir, Env: env,
		CLIArgs: args, PTYCols: 120, PTYRows: 40,
	})
	if err != nil {
		return fail(launchplan.FailureCapability)
	}

	var effects []launchplan.EffectSpec
	var secrets *launchplan.EphemeralSecretBundle
	// WSL 内 pi 共享 Windows agent 根（主上裁定 2026-10）：WSL 与原生同一路径——
	// Windows 侧 ConfigMutation 写 models.json（pi 读同一份），不再携带 distro
	// 供给 effect；凭据 admission 同样携带（共享 canonical 凭据）。
	if hasConfigMutation {
		secrets = launchplan.NewEphemeralSecretBundle(configBuf)
		effects = append(effects, launchplan.EffectSpec{
			Kind: launchplan.EffectConfigMutation,
			Config: &launchplan.ConfigMutationSpec{
				Target: configTarget, Candidate: launchplan.SecretBufferRef{Index: 0},
				ExpectedPreimageDigest: preimage,
			},
		})
	}
	// Claude 订阅账号轮换（design §6.3）：Pi 会话使用 canonical ~/.pi/agent
	// 根（启动时 provider 无关，运行中可 /login），受管时保守持有凭据
	var piAdmissions []launchplan.SharedAdmissionSpec
	if appType == session.AppTypePi {
		if credSpec, ok, credErr := p.claudeCredentialAdmissionSpec(); credErr != nil {
			if secrets != nil {
				secrets.Dispose()
			}
			return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: req.CLIType}
		} else if ok {
			piAdmissions = append(piAdmissions, credSpec)
		}
	}
	effects = append(effects, launchplan.EffectSpec{
		Kind: launchplan.EffectPTYStart,
		Process: &launchplan.ProcessStartSpec{
			Mode: launchplan.ModeEmbedded, Resolved: spec, RequireRunHandle: true,
		},
	})
	effects = append(effects, buildBootstrapEffect(spec))
	if secrets == nil {
		secrets = launchplan.NewEphemeralSecretBundle()
	}
	return p.finalizePlanWithSecrets(recipe, piAdmissions, effects, secrets)
}

// claudeCredentialAdmissionSpec 是凭据 admission 接缝的安全包装（nil 接缝
// = 未接线，不携带；design §6.3）。
func (p *appLaunchPlanner) claudeCredentialAdmissionSpec() (launchplan.SharedAdmissionSpec, bool, error) {
	if p.claudeCredentialAdmission == nil {
		return launchplan.SharedAdmissionSpec{}, false, nil
	}
	return p.claudeCredentialAdmission()
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

func (p *appLaunchPlanner) canonicalWorkdir() string {
	if p.paths != nil {
		if dir := p.paths.GetDefaultPath(); dir != "" {
			return dir
		}
	}
	if p.homeDir != "" {
		return p.homeDir
	}
	home, err := os.UserHomeDir()
	if err != nil {
		return ""
	}
	return home
}

func (p *appLaunchPlanner) getAPIKey(providerName string, provider config.Provider) string {
	if key, _ := p.secrets.GetAPIKeyWithFallback(providerName); key != "" {
		return key
	}
	for _, format := range legacyProviderAPIKeyCandidates(provider) {
		if key, err := p.secrets.GetAPIKey(providerName + ":" + format); err == nil {
			trimmed := strings.TrimSpace(key)
			if trimmed != "" {
				return trimmed
			}
		}
	}
	return ""
}

func (p *appLaunchPlanner) finalizePlan(recipe launchplan.StableRecipe, admissions []launchplan.SharedAdmissionSpec, effects []launchplan.EffectSpec) (*launchplan.Plan, *launchplan.BuildFailure) {
	return p.finalizePlanWithSecrets(recipe, admissions, effects, launchplan.NewEphemeralSecretBundle())
}

// buildBootstrapEffect creates the canonical EffectBootstrapWrite from a
// resolved launch spec. Only shell-attach starts a shell without the CLI and
// therefore carries input; direct/shell-inline already execute the target and
// retain an explicit no-op effect to preserve canonical ordering.
func buildBootstrapEffect(spec platform.ResolvedLaunchSpec) launchplan.EffectSpec {
	startupCommand := ""
	if spec.BootstrapMode == platform.BootstrapShellAttach {
		startupCommand = spec.StartupCommand
	}
	return launchplan.EffectSpec{
		Kind: launchplan.EffectBootstrapWrite,
		Bootstrap: &launchplan.BootstrapWriteSpec{
			Payload:        launchplan.SecretBufferRef{Index: 0},
			StartupCommand: startupCommand,
		},
	}
}

func (p *appLaunchPlanner) finalizePlanWithSecrets(recipe launchplan.StableRecipe, admissions []launchplan.SharedAdmissionSpec, effects []launchplan.EffectSpec, secrets *launchplan.EphemeralSecretBundle) (*launchplan.Plan, *launchplan.BuildFailure) {
	plan := &launchplan.Plan{
		Recipe: recipe, Admissions: admissions, Effects: effects,
		Secrets: secrets, Dependency: launchplan.DependencyRevision{},
	}
	if err := plan.Validate(); err != nil {
		secrets.Dispose()
		return nil, &launchplan.BuildFailure{Kind: launchplan.FailureLaunchContext, CLIType: recipe.CLIType}
	}
	return plan, nil
}

// computeFilePreimage returns SHA-256 of the file content, or zero digest if
// the file does not exist.
func computeFilePreimage(path string) [32]byte {
	data, err := os.ReadFile(path)
	if err != nil {
		return [32]byte{}
	}
	return sha256.Sum256(data)
}

// computeClaudeOverrides replicates launcher.LauncherService.BuildOverrides
// without mutating LauncherService state.
func computeClaudeOverrides(provider config.Provider, presetName, apiKey string, agentTeams config.AgentTeamsConfig) map[string]string {
	preset, ok := provider.Presets[presetName]
	overrides := map[string]string{}
	if !provider.IsAnthropicCompatible() {
		overrides["ANTHROPIC_BASE_URL"] = ""
		overrides["ANTHROPIC_API_KEY"] = ""
		overrides["ANTHROPIC_AUTH_TOKEN"] = ""
		return overrides
	}
	if provider.IsOAuthMode() {
		overrides["ANTHROPIC_BASE_URL"] = ""
	} else {
		overrides["ANTHROPIC_BASE_URL"] = provider.EffectiveBaseURL("anthropic")
	}
	effectiveAuthKey := provider.EffectiveAuthKey("anthropic")
	switch effectiveAuthKey {
	case config.AuthTypeOAuth:
		overrides["ANTHROPIC_API_KEY"] = ""
		overrides["ANTHROPIC_AUTH_TOKEN"] = ""
	case config.AuthTypeAuthToken:
		overrides["ANTHROPIC_AUTH_TOKEN"] = apiKey
		overrides["ANTHROPIC_API_KEY"] = ""
	default:
		overrides["ANTHROPIC_API_KEY"] = apiKey
		overrides["ANTHROPIC_AUTH_TOKEN"] = ""
	}
	model := provider.DefaultModel
	if ok && strings.TrimSpace(preset.Model) != "" {
		model = preset.Model
	}
	overrides["ANTHROPIC_MODEL"] = model
	if ok {
		if trimmed := strings.TrimSpace(preset.ModelHaiku); trimmed != "" {
			overrides["ANTHROPIC_DEFAULT_HAIKU_MODEL"] = trimmed
		}
		if trimmed := strings.TrimSpace(preset.ModelSonnet); trimmed != "" {
			overrides["ANTHROPIC_DEFAULT_SONNET_MODEL"] = trimmed
		}
		if trimmed := strings.TrimSpace(preset.ModelOpus); trimmed != "" {
			overrides["ANTHROPIC_DEFAULT_OPUS_MODEL"] = trimmed
		}
	}
	if ok {
		params := preset.Parameters
		if params.Temperature != 0 {
			overrides["ANTHROPIC_TEMPERATURE"] = fmt.Sprintf("%g", params.Temperature)
		}
		if params.TopP != 0 {
			overrides["ANTHROPIC_TOP_P"] = fmt.Sprintf("%g", params.TopP)
		}
		if params.MaxTokens != 0 {
			overrides["ANTHROPIC_MAX_TOKENS"] = fmt.Sprintf("%d", params.MaxTokens)
		}
		if params.MaxContextLength != 0 {
			overrides["CLAUDE_CODE_AUTO_COMPACT_WINDOW"] = fmt.Sprintf("%d", params.MaxContextLength)
		}
		if params.DoSample != nil {
			overrides["ANTHROPIC_DO_SAMPLE"] = fmt.Sprintf("%t", *params.DoSample)
		}
		if params.Stream != nil {
			overrides["ANTHROPIC_STREAM"] = fmt.Sprintf("%t", *params.Stream)
		}
		if params.Thinking != nil {
			if b, err := json.Marshal(params.Thinking); err == nil {
				overrides["ANTHROPIC_THINKING"] = string(b)
			}
		}
		if strings.TrimSpace(params.ReasoningEffort) != "" {
			overrides["CLAUDE_CODE_EFFORT_LEVEL"] = strings.TrimSpace(params.ReasoningEffort)
		}
	}
	if agentTeams.Enabled {
		overrides["CLAUDE_CODE_EXPERIMENTAL_AGENT_TEAMS"] = "1"
		overrides["CLAUDE_TEAMMATE_MODE"] = agentTeams.TeammateMode
	}
	return overrides
}

// configFileName returns the config file name for a ConfigTarget.
func configFileName(target launchplan.ConfigTarget) string {
	switch target {
	case launchplan.ConfigPi:
		return "models.json"
	default:
		return ""
	}
}

func piProviderMappingForType(terminalType string, p config.Provider) (string, string) {
	return piProviderMapping(p)
}

func customProviderID(terminalType, providerID string) string {
	return launcher.PiProviderID(providerID)
}

// Adapter type assertions to ensure concrete services satisfy the planner ports.
var (
	_ launchConfigPort  = (*config.ConfigService)(nil)
	_ launchSecretsPort = (*secrets.SecretsService)(nil)
	_ launchEnvVarsPort = (*envvars.EnvVarsService)(nil)
)
