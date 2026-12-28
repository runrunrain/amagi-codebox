package main

import (
	"fmt"
	"net/url"
	"strings"

	"amagi-codebox/internal/benchmark"
	"amagi-codebox/internal/config"
)

// Local desktop facades. Credentials are resolved here, never returned to Vue.
func (a *App) BenchmarkOverview() (string, error) {
	var candidates []string
	if a.PiPlugins != nil {
		packages, _ := a.PiPlugins.ListInstalledPackages()
		for _, pkg := range packages {
			if pkg.Enabled && pkg.Name == "amagi-pi" && pkg.InstallPath != "" {
				candidates = append(candidates, pkg.InstallPath)
			}
		}
	}
	return benchmark.Call("overview", candidates, nil)
}
func (a *App) SyncBenchmarkCatalog() (opResult string, opErr error) {
	defer a.traceOperation("benchmark", "同步题库")(&opErr, nil)
	return benchmark.Call("sync", nil, nil)
}
func (a *App) StopBenchmarkRun(id string) (opResult string, opErr error) {
	defer a.traceOperation("benchmark", "停止评测")(&opErr, nil)
	return benchmark.Call("stop", id, nil)
}

func (a *App) StartBenchmarkRun(plan benchmark.Plan) (opResult string, opErr error) {
	defer a.traceOperation("benchmark", "提交评测任务", fmt.Sprintf("tasks=%d attempts=%d parallel=%d", len(plan.Tasks), plan.Attempts, plan.Parallel))(&opErr, nil)

	if plan.Mode == "oracle" {
		return benchmark.Call("start", plan, nil)
	}
	connection, err := a.benchmarkConnection(plan.Preset)
	if err != nil {
		return "", err
	}
	if plan.Mode == "compare" {
		if plan.Agents == nil {
			plan.Agents = []string{"pi", "amagi"}
		}
		connection.Peers = map[string]*benchmark.Connection{}
		for _, agent := range plan.Agents {
			preset := plan.AgentPresets[agent]
			if preset == "" || preset == plan.Preset {
				continue
			}
			peer, err := a.benchmarkConnection(preset)
			if err != nil {
				return "", fmt.Errorf("%s: %w", agent, err)
			}
			connection.Peers[agent] = peer
		}
	}
	return benchmark.Call("start", plan, connection)
}

func (a *App) benchmarkConnection(keyName string) (*benchmark.Connection, error) {
	if a.Secrets == nil || !a.Secrets.Ready() {
		return nil, fmt.Errorf("CodeBox 凭据库尚未就绪，请检查 Provider Center 后重试")
	}
	bucket, scopedKey, scoped := strings.Cut(keyName, "::")
	if !scoped || (bucket != "openai" && bucket != "anthropic") {
		bucket, scoped = "openai", false
	}
	if scoped {
		keyName = scopedKey
	}
	presets, err := a.GetMergedTerminalPresets(bucket)
	if err != nil {
		return nil, err
	}
	if !scoped {
		// Older run manifests stored the shared preset key without a protocol.
		anthropic, err := a.GetMergedTerminalPresets("anthropic")
		if err != nil {
			return nil, err
		}
		for _, preset := range anthropic {
			if preset.HarnessSync {
				presets = append(presets, preset)
			}
		}
	}
	for _, preset := range presets {
		if preset.Key != keyName {
			continue
		}
		p, err := a.Config.GetProvider(preset.Provider)
		if err != nil {
			return nil, err
		}
		settings := resolvePiLaunchSettings(*p, preset.Model, preset.Parameters)
		provider, _ := piProviderMapping(*p)
		if scoped {
			if (bucket == "anthropic" && !p.IsAnthropicCompatible()) || (bucket == "openai" && !p.IsOpenAICompatible()) {
				return nil, fmt.Errorf("预设与提供商协议不匹配")
			}
			provider = bucket
		}
		format := benchmarkFormat(provider, p)
		if format == "" {
			return nil, fmt.Errorf("预设未配置兼容 API")
		}
		key, _ := a.getProviderAPIKeyWithLegacyCandidates(preset.Provider, []string{provider})
		if key == "" || settings.Model == "" {
			return nil, fmt.Errorf("请在 Provider Center 补全预设模型和 API Key")
		}
		endpoint := p.EffectiveBaseURL(provider)
		if endpoint != "" {
			u, e := url.Parse(endpoint)
			if e != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
				return nil, fmt.Errorf("请使用无内嵌凭据的 HTTP(S) 模型端点")
			}
		}
		model := strings.TrimPrefix(settings.Model, provider+"/")
		return &benchmark.Connection{Model: provider + "/" + model, Key: key, Endpoint: endpoint, Format: format, Effort: settings.Thinking}, nil
	}
	return nil, fmt.Errorf("所选预设已不存在")
}

func benchmarkFormat(protocol string, provider *config.Provider) string {
	switch protocol {
	case "anthropic":
		return "anthropic-messages"
	case "openai":
		if provider.OpenAI != nil && provider.OpenAI.EffectiveWireAPI() == "responses" {
			return "openai-responses"
		}
		return "openai-completions"
	default:
		return ""
	}
}

func (a *App) BenchmarkArtifact(id, job, trial, kind string) (string, error) {
	return benchmark.Call("artifact", map[string]string{"id": id, "job": job, "trial": trial, "kind": kind}, nil)
}

func (a *App) InstallBenchmarkRuntime() (opResult string, opErr error) {
	defer a.traceOperation("benchmark", "安装评测环境")(&opErr, nil)
	return benchmark.Call("install", nil, nil)
}
func (a *App) UpdateBenchmarkRuntime() (opResult string, opErr error) {
	defer a.traceOperation("benchmark", "更新评测环境")(&opErr, nil)
	return benchmark.Call("update", nil, nil)
}

func (a *App) SetBenchmarkRegistryProxy(proxy string) (string, error) {
	return benchmark.Call("registry-proxy", proxy, nil)
}

func (a *App) SetBenchmarkContainerProxy(proxy string) (string, error) {
	return benchmark.Call("container-proxy", proxy, nil)
}

func (a *App) SetBenchmarkRegistryMirror(host string) (string, error) {
	return benchmark.Call("registry-mirror", host, nil)
}
