package main

import (
	"bytes"
	"encoding/json"
	"os"
	"strings"
	"testing"
	"time"

	"amagi-codebox/internal/agentcli"
	"amagi-codebox/internal/agentcli/client"
	"amagi-codebox/internal/agentcli/cmds"
	"amagi-codebox/internal/agentcli/spec"
	"amagi-codebox/internal/benchmark"
	"amagi-codebox/internal/config"
	"amagi-codebox/internal/secrets"
)

func TestBenchmarkRequiresLoadedSecrets(t *testing.T) {
	app := &App{Secrets: secrets.NewSecretsService(t.TempDir())}
	if _, err := app.benchmarkConnection("openai::glm/preset"); err == nil || !strings.Contains(err.Error(), "凭据库") {
		t.Fatalf("expected an unloaded credential store error, got %v", err)
	}
}

func TestBenchmarkDefaultComparisonResolvesAgentPresets(t *testing.T) {
	app := newTestApp(t)
	if err := app.Config.SaveProvider("fixture", config.Provider{Type: "openai", DefaultModel: "test-model",
		OpenAI: &config.OpenAIFormat{Enabled: true}}); err != nil {
		t.Fatal(err)
	}
	if err := app.Config.SaveTerminalPreset("openai", "fixture/test", config.TerminalPreset{
		Name: "Fixture", Provider: "fixture", Model: "test-model",
	}); err != nil {
		t.Fatal(err)
	}
	if err := app.Secrets.ReplaceAll(map[string]string{"fixture": "test-key"}); err != nil {
		t.Fatal(err)
	}
	_, err := app.StartBenchmarkRun(benchmark.Plan{Mode: "compare", Preset: "openai::fixture/test",
		AgentPresets: map[string]string{"amagi": "openai::missing/test"}})
	if err == nil || !strings.Contains(err.Error(), "amagi:") {
		t.Fatalf("implicit Amagi override must be resolved before launch, got %v", err)
	}
}

// Opt-in acceptance test. Uses real local provider credentials and runs paid
// model calls. The CLI server, endpoint token and audit file live in t.TempDir().
func realBenchmarkCLI(t *testing.T) func(string, ...string) json.RawMessage {
	dir := defaultConfigDir()
	app := &App{Config: config.NewConfigService(dir), Secrets: secrets.NewSecretsService(dir)}
	if err := app.Config.Load(); err != nil {
		t.Fatal(err)
	}
	if err := app.Secrets.Load(); err != nil {
		t.Fatal(err)
	}
	home := t.TempDir()
	table := cmds.Table()
	server := agentcli.NewServer(home, "live-test", table, newAgentCLIHost(app).handlers(), nil)
	if err := server.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { server.Stop() })
	return func(stdin string, argv ...string) json.RawMessage {
		t.Helper()
		var out, diag bytes.Buffer
		code := client.Run(t.Context(), append([]string{"--home", home, "--json", "benchmark"}, argv...), strings.NewReader(stdin), &out, &diag, table, "live-test")
		var env spec.Envelope
		if err := json.Unmarshal(out.Bytes(), &env); err != nil {
			t.Fatalf("CLI %s: exit %d invalid response: %v", argv[0], code, err)
		}
		if code != 0 || !env.OK {
			t.Fatalf("CLI %s: %v", argv[0], env.Error)
		}
		raw, err := json.Marshal(env.Data)
		if err != nil {
			t.Fatal(err)
		}
		return raw
	}
}

func TestBenchmarkCLIRealComparison(t *testing.T) {
	sourceID := os.Getenv("CODEBOX_TEST_REAL_BENCHMARK_RECIPE")
	if sourceID == "" {
		t.Skip("set CODEBOX_TEST_REAL_BENCHMARK_RECIPE to a real comparison UUID to run paid trials")
	}
	call := realBenchmarkCLI(t)
	var old struct{ Plan benchmark.Plan }
	if err := json.Unmarshal(call("", "detail", sourceID), &old); err != nil {
		t.Fatal(err)
	}
	if old.Plan.Mode != "compare" || len(old.Plan.Tasks) != 1 || old.Plan.Attempts != 1 || len(old.Plan.Agents) != 2 {
		t.Fatal("select a one-task, one-round, two-agent comparison")
	}
	old.Plan.ID = ""
	old.Plan.Replay = ""
	data, err := json.Marshal(old.Plan)
	if err != nil {
		t.Fatal(err)
	}
	var id string
	if err = json.Unmarshal(call(string(data), "start", "--plan", "-", "--yes"), &id); err != nil {
		t.Fatal(err)
	}
	t.Log("real benchmark UUID", id)
	for {
		var d struct {
			State struct{ Status, Error string }
			Rows  []struct {
				Agent, Phase, Error, Finished string
				Input, Output                 int
				Reward                        map[string]float64
			}
		}
		if err = json.Unmarshal(call("", "detail", id), &d); err != nil {
			t.Fatal(err)
		}
		switch d.State.Status {
		case "starting", "running", "stopping":
			time.Sleep(5 * time.Second)
			continue
		}
		if d.State.Status != "completed" || len(d.Rows) != 2 {
			t.Fatalf("run %s: status %s (%s), %d rows", id, d.State.Status, d.State.Error, len(d.Rows))
		}
		for _, row := range d.Rows {
			score, ok := row.Reward["reward"]
			if !ok || row.Error != "" || row.Finished == "" || row.Input+row.Output == 0 {
				t.Fatalf("incomplete trial for %s", row.Agent)
			}
			t.Logf("official reward %s = %g, tokens in/out %d/%d", row.Agent, score, row.Input, row.Output)
		}
		return
	}
}

func TestBenchmarkCLIRealOracle(t *testing.T) {
	if os.Getenv("CODEBOX_TEST_REAL_BENCHMARK_ORACLE") == "" {
		t.Skip("requires a live Harbor and Docker installation")
	}
	call := realBenchmarkCLI(t)
	var id string
	if err := json.Unmarshal(call(`{"mode":"oracle","tasks":["fix-git"]}`, "start", "--plan", "-", "--yes"), &id); err != nil {
		t.Fatal(err)
	}
	t.Log("official oracle UUID", id)
	for {
		var d struct {
			State struct{ Status string }
			Rows  []struct {
				Agent, Error, Finished string
				Reward                 map[string]float64
			}
		}
		if err := json.Unmarshal(call("", "detail", id), &d); err != nil {
			t.Fatal(err)
		}
		switch d.State.Status {
		case "running", "starting", "stopping":
			time.Sleep(5 * time.Second)
			continue
		}
		if d.State.Status != "completed" || len(d.Rows) != 1 || d.Rows[0].Agent != "oracle" ||
			d.Rows[0].Finished == "" || d.Rows[0].Error != "" || d.Rows[0].Reward["reward"] != 1 {
			t.Fatalf("oracle %s: status %s, rows %+v", id, d.State.Status, d.Rows)
		}
		t.Log("official oracle reward = 1")
		return
	}
}

func TestBenchmarkCLIRealLiveMetrics(t *testing.T) {
	source := os.Getenv("CODEBOX_TEST_REAL_LIVE_METRICS")
	if source == "" {
		t.Skip("requires an existing fix-git recipe and real model credentials")
	}
	call := realBenchmarkCLI(t)
	var old struct{ Plan benchmark.Plan }
	if err := json.Unmarshal(call("", "detail", source), &old); err != nil {
		t.Fatal(err)
	}
	p := old.Plan
	if len(p.Tasks) != 1 || p.Tasks[0] != "fix-git" || p.Attempts != 1 {
		t.Fatal("select a single fix-git trial")
	}
	if preset := p.AgentPresets["amagi"]; preset != "" {
		p.Preset = preset
	}
	p.ID, p.Replay, p.Mode, p.Agents, p.AgentPresets = "", "", "amagi", nil, nil
	data, err := json.Marshal(p)
	if err != nil {
		t.Fatal(err)
	}
	var id string
	if err = json.Unmarshal(call(string(data), "start", "--plan", "-", "--yes"), &id); err != nil {
		t.Fatal(err)
	}
	t.Log("live benchmark UUID", id)
	var observed bool
	for {
		var d struct {
			State struct{ Status string }
			Rows  []struct {
				Phase, UsageSource, Error                 string
				AnswerSeconds, Input, Output, TotalTokens int
				Cached                                    *int
				CacheHitRate                              *float64
				Reward                                    map[string]float64
				Checks                                    []struct{ Status string }
			}
		}
		if err = json.Unmarshal(call("", "detail", id), &d); err != nil {
			t.Fatal(err)
		}
		if len(d.Rows) == 1 {
			r := d.Rows[0]
			if !observed && r.Phase == "Agent 执行中" && r.UsageSource == "observed" && r.AnswerSeconds > 0 && r.Input > 0 && r.Output > 0 && r.TotalTokens == r.Input+r.Output {
				observed = true
				t.Logf("live at %ds: %d input + %d output = %d", r.AnswerSeconds, r.Input, r.Output, r.TotalTokens)
			}
			if d.State.Status == "completed" {
				if !observed || r.Error != "" || r.UsageSource != "harbor" || r.Output <= 0 || r.TotalTokens != r.Input+r.Output || r.Cached == nil || r.CacheHitRate == nil || r.Reward["reward"] != 1 || len(r.Checks) != 2 {
					t.Fatalf("final trial status: live=%t, source=%s, score=%v, checks=%d, error=%s", observed, r.UsageSource, r.Reward, len(r.Checks), r.Error)
				}
				t.Logf("official: %ds, %d input + %d output = %d, %d cached, %.2f%%, %v, %d checks", r.AnswerSeconds, r.Input, r.Output, r.TotalTokens, *r.Cached, 100**r.CacheHitRate, r.Reward, len(r.Checks))
				return
			}
		}
		switch d.State.Status {
		case "starting", "running", "stopping":
			time.Sleep(3 * time.Second)
		default:
			t.Fatalf("unexpected state %s", d.State.Status)
		}
	}
}
