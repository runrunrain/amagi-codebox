package main

import (
	"fmt"
	"net/url"
	"strings"

	"amagi-codebox/internal/benchmark"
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
func (a *App) SyncBenchmarkCatalog() (string, error)      { return benchmark.Call("sync", nil, nil) }
func (a *App) GetBenchmarkRun(id string) (string, error)  { return benchmark.Call("detail", id, nil) }
func (a *App) StopBenchmarkRun(id string) (string, error) { return benchmark.Call("stop", id, nil) }

func (a *App) StartBenchmarkRun(plan benchmark.Plan) (string, error) {
	if plan.Mode == "oracle" {
		return benchmark.Call("start", plan, nil)
	}
	presets, err := a.GetMergedTerminalPresets("openai")
	if err != nil {
		return "", err
	}
	anthropic, err := a.GetMergedTerminalPresets("anthropic")
	if err != nil {
		return "", err
	}
	for _, p := range anthropic {
		if p.HarnessSync {
			presets = append(presets, p)
		}
	}
	for _, preset := range presets {
		if preset.Key != plan.Preset {
			continue
		}
		p, err := a.Config.GetProvider(preset.Provider)
		if err != nil {
			return "", err
		}
		settings := resolvePiLaunchSettings(*p, preset.Model, preset.Parameters)
		provider, _ := piProviderMapping(*p)
		format := "openai-completions"
		if provider == "anthropic" {
			format = "anthropic-messages"
		} else if provider != "openai" {
			return "", fmt.Errorf("预设未配置兼容 API")
		} else if p.OpenAI != nil && p.OpenAI.EffectiveWireAPI() == "responses" {
			format = "openai-responses"
		}
		key, _ := a.getProviderAPIKey(preset.Provider, *p)
		if key == "" || settings.Model == "" {
			return "", fmt.Errorf("请在 Provider Center 补全预设模型和 API Key")
		}
		endpoint := p.EffectiveBaseURL(provider)
		if endpoint != "" {
			u, e := url.Parse(endpoint)
			if e != nil || u.Hostname() == "" || (u.Scheme != "http" && u.Scheme != "https") || u.User != nil || u.RawQuery != "" || u.Fragment != "" {
				return "", fmt.Errorf("请使用无内嵌凭据的 HTTP(S) 模型端点")
			}
		}
		model := strings.TrimPrefix(settings.Model, provider+"/")
		return benchmark.Call("start", plan, &benchmark.Connection{Model: provider + "/" + model, Key: key, Endpoint: endpoint, Format: format, Effort: settings.Thinking})
	}
	return "", fmt.Errorf("所选预设已不存在")
}

func (a *App) BenchmarkArtifact(id, job, trial, kind string) (string, error) {
	return benchmark.Call("artifact", map[string]string{"id": id, "job": job, "trial": trial, "kind": kind}, nil)
}

func (a *App) InstallBenchmarkRuntime() (string, error) { return benchmark.Call("install", nil, nil) }
func (a *App) UpdateBenchmarkRuntime() (string, error)  { return benchmark.Call("update", nil, nil) }
