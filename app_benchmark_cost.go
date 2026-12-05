package main

import (
	"encoding/json"
	"math"

	"amagi-codebox/internal/benchmark"
	"amagi-codebox/internal/usage"
)

// Amounts use the same micro-currency units as usage statistics.
type benchmarkCharge struct {
	Amounts        map[string]int64 `json:"amounts,omitempty"`
	Source         string           `json:"source,omitempty"`
	Reason         string           `json:"reason,omitempty"`
	CacheEstimated bool             `json:"cacheEstimated,omitempty"`
}

type harborModelUsage struct {
	Input  *int     `json:"n_input_tokens"`
	Output *int     `json:"n_output_tokens"`
	Cached *int     `json:"n_cache_tokens"`
	USD    *float64 `json:"cost_usd"`
}

type benchmarkCostRow struct {
	Agent                             string
	Input, Output, Cached, CacheWrite *int
	Cost                              *float64
	ModelUsage                        map[string]harborModelUsage
}

func harborCharge(cost *float64) (int64, bool) {
	if cost == nil || *cost < 0 || *cost >= float64(math.MaxInt64)/1e6 {
		return 0, false
	}
	return int64(math.Round(*cost * 1e6)), true
}

func trialCharge(row benchmarkCostRow, model string, prices *usage.PricingService) benchmarkCharge {
	if cost, ok := harborCharge(row.Cost); ok {
		return benchmarkCharge{Source: "harbor", Amounts: map[string]int64{"USD": cost}}
	}
	if row.Agent == "oracle" {
		return benchmarkCharge{Reason: "oracle"}
	}
	parts := row.ModelUsage
	if len(parts) == 0 {
		parts = map[string]harborModelUsage{model: {Input: row.Input, Output: row.Output, Cached: row.Cached}}
	}
	charge := benchmarkCharge{Amounts: map[string]int64{}}
	var reported, estimated bool
	var inputSum, outputSum int
	for name, part := range parts {
		if part.Input != nil {
			inputSum += *part.Input
		}
		if part.Output != nil {
			outputSum += *part.Output
		}
		if cost, ok := harborCharge(part.USD); ok {
			charge.Amounts["USD"] += cost
			reported = true
			continue
		}
		if part.Input == nil || part.Output == nil || *part.Input < 0 || *part.Output < 0 {
			return benchmarkCharge{Reason: "usage"}
		}
		if prices == nil {
			return benchmarkCharge{Reason: "pricing"}
		}
		price, ok := prices.Resolve(usage.NormalizeModelID(name))
		if !ok {
			return benchmarkCharge{Reason: "pricing"}
		}
		input, read, write := *part.Input, 0, 0
		if part.Cached != nil {
			read = *part.Cached
		} else if input > 0 {
			charge.CacheEstimated = true
		}
		if len(parts) == 1 && row.CacheWrite != nil {
			write = *row.CacheWrite
		} else if row.CacheWrite == nil || *row.CacheWrite != 0 {
			charge.CacheEstimated = true
		}
		// Harbor reports inclusive input. OpenCode already excludes cache creation.
		input -= read
		if row.Agent != "opencode" {
			input -= write
		}
		if input < 0 || read < 0 || write < 0 {
			return benchmarkCharge{Reason: "usage"}
		}
		_, _, _, _, cost := usage.ComputeCost(price, input, *part.Output, read, write)
		charge.Amounts[price.CurrencyCode] += cost
		estimated = true
	}
	if len(row.ModelUsage) > 0 && ((row.Input != nil && *row.Input != inputSum) || (row.Output != nil && *row.Output != outputSum)) {
		return benchmarkCharge{Reason: "usage"}
	}
	switch {
	case estimated && reported:
		charge.Source = "mixed"
	case estimated:
		charge.Source = "pricing"
	default:
		charge.Source = "harbor"
	}
	return charge
}

func (a *App) GetBenchmarkRun(id string) (string, error) {
	data, err := benchmark.Call("detail", id, nil)
	if err != nil {
		return "", err
	}
	var prices *usage.PricingService
	if a.Usage != nil {
		prices = a.Usage.Pricing()
	}
	return priceBenchmarkDetail(data, prices)
}

func priceBenchmarkDetail(data string, prices *usage.PricingService) (string, error) {
	var doc map[string]json.RawMessage
	if err := json.Unmarshal([]byte(data), &doc); err != nil {
		return "", err
	}
	var plan struct {
		Model       string
		Connections map[string]struct{ Model string }
	}
	if err := json.Unmarshal(doc["plan"], &plan); err != nil {
		return "", err
	}
	var rows []map[string]json.RawMessage
	if err := json.Unmarshal(doc["rows"], &rows); err != nil {
		return "", err
	}
	for _, fields := range rows {
		// Decode just the accounting fields so logs and other large artifacts
		// are preserved without being deserialized into interface values.
		var row benchmarkCostRow
		for key, dest := range map[string]any{"agent": &row.Agent, "input": &row.Input, "output": &row.Output, "cached": &row.Cached, "cacheWrite": &row.CacheWrite, "cost": &row.Cost, "modelUsage": &row.ModelUsage} {
			if value, exists := fields[key]; exists {
				if err := json.Unmarshal(value, dest); err != nil {
					return "", err
				}
			}
		}
		model := plan.Connections[row.Agent].Model
		if model == "" {
			model = plan.Model
		}
		charge := trialCharge(row, model, prices)
		fields["billing"], _ = json.Marshal(charge)
	}
	doc["rows"], _ = json.Marshal(rows)
	out, err := json.Marshal(doc)
	return string(out), err
}
