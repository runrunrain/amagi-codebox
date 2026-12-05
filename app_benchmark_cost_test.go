package main

import (
	"amagi-codebox/internal/usage"
	"encoding/json"
	"testing"
)

func TestBenchmarkTrialCost(t *testing.T) {
	prices := usage.NewPricingService(t.TempDir())
	if err := prices.Load(); err != nil {
		t.Fatal(err)
	}
	chargeFor := func(rows string) []benchmarkCharge {
		t.Helper()
		doc, err := priceBenchmarkDetail(`{"plan":{"model":"openai/other","connections":{"amagi":{"model":"openai/glm-5.4"}}},"rows":`+rows+`,"log":"preserved"}`, prices)
		if err != nil {
			t.Fatal(err)
		}
		var d struct {
			Log  string
			Rows []struct{ Billing benchmarkCharge }
		}
		if err = json.Unmarshal([]byte(doc), &d); err != nil || d.Log != "preserved" {
			t.Fatal("invalid detail", err)
		}
		result := make([]benchmarkCharge, len(d.Rows))
		for i, row := range d.Rows {
			result[i] = row.Billing
		}
		return result
	}
	got := chargeFor(`[
 {"agent":"amagi","input":335537,"output":17853,"cached":313856,"cacheWrite":0},
 {"agent":"pi","cost":0,"input":10,"output":2},
 {"agent":"amagi","modelUsage":{"unknown-model-xyz":{"n_input_tokens":4,"n_output_tokens":1}}},
 {"agent":"amagi","cached":0},
 {"agent":"oracle"},
 {"agent":"amagi","input":11,"output":2,"cached":4,"cacheWrite":3},
 {"agent":"amagi","input":1,"output":0,"modelUsage":{"glm-5.4":{"n_input_tokens":3,"n_output_tokens":0}}},
 {"agent":"amagi","input":1,"output":0,"cached":0},
 {"agent":"amagi","input":4,"output":2,"cached":0,"cacheWrite":0,"modelUsage":{"unknown":{"n_input_tokens":3,"n_output_tokens":1,"cost_usd":0.5},"glm-5.4":{"n_input_tokens":1,"n_output_tokens":1,"n_cache_tokens":0}}}
 ]`)
	if got[0].Amounts["CNY"] != 1301044 || got[0].Source != "pricing" {
		t.Errorf("GLM price %+v", got[0])
	}
	if got[1].Source != "harbor" || got[1].Amounts["USD"] != 0 {
		t.Error(got[1])
	}
	if got[2].Reason != "pricing" || got[3].Reason != "usage" || got[4].Reason != "oracle" {
		t.Error(got[2:5])
	}
	if got[5].Amounts["CNY"] != 96 || got[6].Reason != "usage" || !got[7].CacheEstimated {
		t.Error(got[5:8])
	}
	if got[8].Source != "mixed" || got[8].Amounts["USD"] != 500000 || got[8].Amounts["CNY"] != 36 {
		t.Error(got[8])
	}
}
