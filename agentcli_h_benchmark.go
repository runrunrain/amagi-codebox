package main

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"

	"amagi-codebox/internal/agentcli/spec"
	"amagi-codebox/internal/benchmark"
	"github.com/google/uuid"
)

func (h *agentCLIHost) benchmarkHandlers() map[string]spec.Handler {
	m := map[string]spec.Handler{}
	for _, name := range []string{"overview", "presets", "sync", "install", "update", "registry-proxy", "container-proxy", "registry-mirror", "start", "detail", "rerun", "stop", "artifact"} {
		op := name
		m["benchmark."+op] = func(ctx context.Context, args spec.Args) (any, error) {
			if err := ctx.Err(); err != nil {
				return nil, agentCLICtxErr(err)
			}
			return h.benchmarkCommand(op, args)
		}
	}
	return m
}

func (h *agentCLIHost) benchmarkCommand(op string, a spec.Args) (any, error) {
	app := h.app
	var payload string
	var err error
	switch op {
	case "overview":
		payload, err = app.BenchmarkOverview()
	case "sync":
		payload, err = app.SyncBenchmarkCatalog()
	case "install":
		payload, err = app.InstallBenchmarkRuntime()
	case "update":
		payload, err = app.UpdateBenchmarkRuntime()
	case "registry-proxy", "container-proxy", "registry-mirror":
		proxy := a.String("url")
		if op == "registry-mirror" {
			proxy = a.String("host")
		}
		if proxy == "direct" {
			proxy = ""
		}
		switch op {
		case "registry-proxy":
			payload, err = app.SetBenchmarkRegistryProxy(proxy)
		case "registry-mirror":
			payload, err = app.SetBenchmarkRegistryMirror(proxy)
		default:
			payload, err = app.SetBenchmarkContainerProxy(proxy)
		}
	case "presets":
		rows := []map[string]string{}
		for _, bucket := range []string{"openai", "anthropic"} {
			presets, e := app.GetMergedTerminalPresets(bucket)
			if e != nil {
				return nil, e
			}
			for _, p := range presets {
				provider, err := app.Config.GetProvider(p.Provider)
				if err != nil {
					return nil, err
				}
				rows = append(rows, map[string]string{"key": bucket + "::" + p.Key, "provider": p.Provider,
					"label": p.Label, "model": p.Model, "format": benchmarkFormat(bucket, provider)})
			}
		}
		return rows, nil
	case "detail":
		payload, err = app.GetBenchmarkRun(a.String("id"))
	case "stop":
		payload, err = app.StopBenchmarkRun(a.String("id"))
	case "artifact":
		payload, err = app.BenchmarkArtifact(a.String("id"), a.String("job"), a.String("trial"), a.String("kind"))
	case "start", "rerun":
		var plan benchmark.Plan
		if op == "rerun" {
			old, e := app.GetBenchmarkRun(a.String("id"))
			if e != nil {
				return nil, e
			}
			var record struct{ Plan benchmark.Plan }
			if e = json.Unmarshal([]byte(old), &record); e != nil {
				return nil, e
			}
			plan = record.Plan
			plan.Replay = plan.ID
			if a.Bool("current") {
				plan.Replay = ""
			}
			plan.ID = ""
		} else {
			dec := json.NewDecoder(strings.NewReader(a.String("plan")))
			dec.DisallowUnknownFields()
			if !json.Valid([]byte(a.String("plan"))) {
				return nil, spec.Errorf(spec.ErrBadArgs, "无效的评测计划 JSON")
			}
			if e := dec.Decode(&plan); e != nil {
				return nil, spec.Errorf(spec.ErrBadArgs, "无效的评测计划：%s", e)
			}
			if plan.Replay != "" {
				return nil, spec.Errorf(spec.ErrBadArgs, "重跑请使用 benchmark rerun")
			}
			if plan.Attempts == 0 {
				plan.Attempts = 1
			}
			if plan.Parallel == 0 {
				plan.Parallel = 1
			}
			needsAmagi := plan.Mode == "amagi" || (plan.Mode == "compare" && plan.Agents == nil)
			for _, agent := range plan.Agents {
				if agent == "amagi" {
					needsAmagi = true
				}
			}
			if plan.Revision == "" || (needsAmagi && plan.Source == "") {
				s, e := app.BenchmarkOverview()
				if e != nil {
					return nil, e
				}
				var v struct {
					Catalog struct{ Revision string }
					Amagi   struct{ Source, Commit string }
				}
				if e = json.Unmarshal([]byte(s), &v); e != nil {
					return nil, e
				}
				if plan.Revision == "" {
					plan.Revision = v.Catalog.Revision
				}
				if needsAmagi && plan.Source == "" {
					plan.Source = v.Amagi.Source
					if plan.Commit == "" {
						plan.Commit = v.Amagi.Commit
					}
				}
			}
		}
		if plan.ID == "" {
			plan.ID = uuid.NewString()
		}
		payload, err = app.StartBenchmarkRun(plan)
	default:
		return nil, fmt.Errorf("未知评测操作 %s", op)
	}
	if err != nil {
		return nil, err
	}
	return json.RawMessage(payload), nil
}
