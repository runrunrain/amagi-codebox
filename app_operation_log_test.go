package main

import (
	"errors"
	"strings"
	"testing"
	"time"

	"amagi-codebox/internal/envcheck"
	"amagi-codebox/internal/logging"
)

func TestOperationLog(t *testing.T) {
	a := &App{Log: logging.NewService(t.TempDir())}
	defer a.Log.Close()
	if _, err := a.StartAIProxy(); err == nil {
		t.Fatal("expected unavailable proxy")
	}
	rows := a.Log.GetEntries("ERROR", "ai-proxy", "未初始化", 0)
	if len(rows) != 1 || !strings.Contains(rows[0].Detail, "耗时=") {
		t.Fatalf("missing proxy diagnostics: %+v", rows)
	}
	err := errors.New("https://example.invalid?token=PRIVATE_TEST_VALUE")
	a.traceOperation("ai-proxy", "刷新订阅")(&err, nil)
	if len(a.Log.GetEntries("", "", "PRIVATE_TEST_VALUE", 0)) != 0 {
		t.Fatal("sensitive error copied")
	}
	units := []WSLConfigUnitOutcome{{Outcome: "applied"}, {Outcome: "blocked", Detail: "sensitive"}}
	a.traceOperation("wslsupply", "应用配置")(nil, &units)
	rows = a.Log.GetEntries("", "wslsupply", "blocked=1", 0)
	if len(rows) != 1 || rows[0].Level != logging.LevelWarn || strings.Contains(rows[0].Detail, "sensitive") {
		t.Fatalf("partial result: %+v", rows)
	}
	now := time.Now()
	a.logToolOperation(envcheck.OperationState{StartedAt: now, FinishedAt: &now, Status: envcheck.OperationStatusSucceeded, Result: &envcheck.InstallResult{WSL: &envcheck.WSLSyncResult{Status: envcheck.WSLSyncFailed}}})
	if len(a.Log.GetEntries("WARN", "envcheck", "WSL 同步失败", 0)) != 1 {
		t.Fatal("missing WSL failure")
	}
}
