package remote

import (
	"errors"
	"sync/atomic"
	"testing"
	"time"

	"amagi-codebox/internal/remote/contract"
)

func testValidHostSummary(version string) contract.HostSummary {
	return contract.HostSummary{
		APIVersion:    contract.APIVersionV1,
		ServerVersion: version,
		CLIAvailability: []contract.CLIAvailability{
			{CLIType: contract.CLITypeClaudeCode, Available: true},
			{CLIType: contract.CLITypeCodex, Available: true},
			{CLIType: contract.CLITypeOpenCode, Available: true},
			{CLIType: contract.CLITypePi, Available: true},
			{CLIType: contract.CLITypeAgy, Available: true},
		},
	}
}

func TestHostSummaryCache_InvalidateTriggersRefetchAndResetsFailure(t *testing.T) {
	var calls atomic.Int32
	var shouldFail atomic.Bool

	cache := newHostSummaryCache(func() (contract.HostSummary, error) {
		n := calls.Add(1)
		if shouldFail.Load() {
			return contract.HostSummary{}, errors.New("boom")
		}
		if n == 1 {
			return testValidHostSummary("host-v1"), nil
		}
		return testValidHostSummary("host-v2"), nil
	})
	cache.successTTL = time.Minute
	cache.failureTTL = time.Minute

	// 1. First call populates cache; second call hits cache.
	hs, err := cache.get()
	if err != nil {
		t.Fatalf("first get: %v", err)
	}
	if hs.ServerVersion != "host-v1" {
		t.Fatalf("ServerVersion = %q, want host-v1", hs.ServerVersion)
	}
	hs2, err := cache.get()
	if err != nil || hs2.ServerVersion != "host-v1" {
		t.Fatalf("cached get = (%q, %v), want (host-v1, nil)", hs2.ServerVersion, err)
	}
	if got := calls.Load(); got != 1 {
		t.Fatalf("provider calls before invalidate = %d, want 1", got)
	}

	// 2. Invalidate forces a fresh fetch.
	cache.invalidate()
	hs3, err := cache.get()
	if err != nil {
		t.Fatalf("get after invalidate: %v", err)
	}
	if hs3.ServerVersion != "host-v2" {
		t.Fatalf("ServerVersion after invalidate = %q, want host-v2", hs3.ServerVersion)
	}
	if got := calls.Load(); got != 2 {
		t.Fatalf("provider calls after invalidate = %d, want 2", got)
	}

	// 3. Failure is cached until invalidate resets failUntil.
	shouldFail.Store(true)
	cache.invalidate()
	if _, err := cache.get(); err == nil {
		t.Fatal("expected error when provider fails")
	}
	if _, err := cache.get(); err == nil {
		t.Fatal("expected cached failure before invalidate")
	}
	if got := calls.Load(); got != 3 {
		t.Fatalf("provider calls during cached failure = %d, want 3", got)
	}

	shouldFail.Store(false)
	cache.invalidate()
	hs4, err := cache.get()
	if err != nil {
		t.Fatalf("get after failure invalidate: %v", err)
	}
	if hs4.ServerVersion != "host-v2" {
		t.Fatalf("ServerVersion after recovery = %q, want host-v2", hs4.ServerVersion)
	}
	if got := calls.Load(); got != 4 {
		t.Fatalf("provider calls after recovery = %d, want 4", got)
	}
}

func TestHostSummaryCache_InflightInvalidateDoesNotPolluteCache(t *testing.T) {
	started := make(chan struct{})
	release := make(chan struct{})
	var calls atomic.Int32

	cache := newHostSummaryCache(func() (contract.HostSummary, error) {
		n := calls.Add(1)
		if n == 1 {
			close(started)
			<-release
			return testValidHostSummary("stale-v1"), nil
		}
		return testValidHostSummary("fresh-v2"), nil
	})
	cache.successTTL = time.Minute

	type result struct {
		hs  contract.HostSummary
		err error
	}
	done := make(chan result, 1)
	go func() {
		hs, err := cache.get()
		done <- result{hs: hs, err: err}
	}()

	// Wait until provider call #1 is in flight, then invalidate before it returns.
	<-started
	cache.invalidate()
	close(release)

	first := <-done
	if first.err != nil {
		t.Fatalf("in-flight get returned error: %v", first.err)
	}
	if first.hs.ServerVersion != "stale-v1" {
		t.Fatalf("in-flight get ServerVersion = %q, want stale-v1", first.hs.ServerVersion)
	}

	// Next get MUST NOT see stale-v1 from cache; it must re-fetch fresh-v2.
	second, err := cache.get()
	if err != nil {
		t.Fatalf("post-invalidate get returned error: %v", err)
	}
	if second.ServerVersion != "fresh-v2" {
		t.Fatalf("post-invalidate ServerVersion = %q, want fresh-v2 (stale in-flight polluted cache)", second.ServerVersion)
	}
	if got := calls.Load(); got != 2 {
		t.Fatalf("provider calls = %d, want 2", got)
	}
}
