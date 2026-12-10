//go:build windows

package pty

import (
	"errors"
	"strings"
	"testing"

	"amagi-codebox/internal/platform"
)

// TestEnsureWSLUTF8LocaleEnvAddsLangAndWslenv pins the T13 injection: with no
// locale vars at all, LANG=en_US.UTF-8 is appended AND listed in WSLENV (env
// vars only cross the Windows→WSL boundary through the WSLENV allowlist —
// setting LANG alone would be a no-op inside the distro).
func TestEnsureWSLUTF8LocaleEnvAddsLangAndWslenv(t *testing.T) {
	env := []string{"PATH=/x", "ANTHROPIC_API_KEY=sk"}
	out := ensureWSLUTF8LocaleEnv(env)
	if envEntryValue(out, "LANG") != "en_US.UTF-8" {
		t.Fatalf("LANG = %q, want en_US.UTF-8", envEntryValue(out, "LANG"))
	}
	if wslenv := envEntryValue(out, "WSLENV"); wslenv != "LANG" {
		t.Fatalf("WSLENV = %q, want LANG", wslenv)
	}
	// 入参不被修改。
	if len(env) != 2 || hasEnvEntry(env, "LANG") || hasEnvEntry(env, "WSLENV") {
		t.Fatalf("input env mutated: %v", env)
	}
}

// TestEnsureWSLUTF8LocaleEnvAppendsToExistingWslenv: a resolver-computed WSLENV
// list is preserved and LANG is appended at the end.
func TestEnsureWSLUTF8LocaleEnvAppendsToExistingWslenv(t *testing.T) {
	env := []string{"WSLENV=ANTHROPIC_API_KEY:PI_OFFLINE", "ANTHROPIC_API_KEY=sk", "PI_OFFLINE=1"}
	out := ensureWSLUTF8LocaleEnv(env)
	if wslenv := envEntryValue(out, "WSLENV"); wslenv != "ANTHROPIC_API_KEY:PI_OFFLINE:LANG" {
		t.Fatalf("WSLENV = %q, want ANTHROPIC_API_KEY:PI_OFFLINE:LANG", wslenv)
	}
}

// TestEnsureWSLUTF8LocaleEnvSkipsExistingWslenvLang: LANG already in WSLENV
// (including the /flagged form) is not duplicated.
func TestEnsureWSLUTF8LocaleEnvSkipsExistingWslenvLang(t *testing.T) {
	for _, existing := range []string{"LANG", "LANG/p", "FOO:lang"} {
		env := []string{"WSLENV=" + existing}
		out := ensureWSLUTF8LocaleEnv(env)
		if wslenv := envEntryValue(out, "WSLENV"); wslenv != existing {
			t.Errorf("WSLENV = %q, want unchanged %q", wslenv, existing)
		}
	}
}

// TestEnsureWSLUTF8LocaleEnvNeverOverridesExistingLocale mirrors the darwin
// contract (buildDarwinPTYEnvironmentFromBase): any of LANG/LC_ALL/LC_CTYPE
// already present (even with an empty value or different casing) suppresses
// the injection entirely.
func TestEnsureWSLUTF8LocaleEnvNeverOverridesExistingLocale(t *testing.T) {
	for _, kv := range []string{"LANG=zh_CN.UTF-8", "LC_ALL=C.UTF-8", "LC_CTYPE=en_US.UTF-8", "lang=", "Lc_All=x"} {
		env := []string{kv, "WSLENV=ANTHROPIC_API_KEY"}
		out := ensureWSLUTF8LocaleEnv(env)
		if len(out) != len(env) {
			t.Errorf("locale entry %q must suppress injection, got %v", kv, out)
		}
		if wslenv := envEntryValue(out, "WSLENV"); strings.Contains(wslenv, "LANG") {
			t.Errorf("WSLENV must stay untouched when %q present, got %q", kv, wslenv)
		}
	}
}

func TestBuildWSLCommandLinePinsAIProxyEnvInLoginShell(t *testing.T) {
	spec := platform.ResolvedLaunchSpec{
		AppType:       "claude",
		BootstrapMode: platform.BootstrapWSL,
		WorkDir:       "/home/u/proj",
		CLI:           platform.ResolvedCLI{Path: "claude"},
		Env: platform.ResolvedEnv{Variables: []string{
			"AMAGI_CODEBOX_AI_PROXY=1",
			"HTTP_PROXY=http://127.0.0.1:43210",
			"HTTPS_PROXY=http://127.0.0.1:43210",
			"ALL_PROXY=http://127.0.0.1:43210",
			"NO_PROXY=localhost,127.0.0.1,::1",
		}},
	}
	cmd := buildWSLCommandLineForDistro(spec, nil, "Ubuntu")
	for _, want := range []string{
		"export ",
		"'HTTP_PROXY=http://127.0.0.1:43210'",
		"'HTTPS_PROXY=http://127.0.0.1:43210'",
		"'ALL_PROXY=http://127.0.0.1:43210'",
		"'NO_PROXY=localhost,127.0.0.1,::1'",
	} {
		if !strings.Contains(cmd, want) {
			t.Errorf("WSL command missing %q: %s", want, cmd)
		}
	}

	// Without AMAGI_CODEBOX_AI_PROXY=1, command line must not inject export prefix.
	inactive := spec
	inactive.Env.Variables = []string{"HTTPS_PROXY=http://user-proxy:8080"}
	cmdInactive := buildWSLCommandLineForDistro(inactive, nil, "Ubuntu")
	if strings.Contains(cmdInactive, "export ") {
		t.Errorf("inactive proxy must not inject export prefix: %s", cmdInactive)
	}
}

func TestStartResolvedWithRunEvidenceInvokesWSLProxyPreparerFailClosed(t *testing.T) {
	svc := NewService(nil)
	wantErr := errors.New("bridge unavailable")
	called := false
	svc.SetWSLProxyPreparer(func(spec platform.ResolvedLaunchSpec, distro string) (platform.ResolvedLaunchSpec, error) {
		called = true
		return spec, wantErr
	})
	spec := platform.ResolvedLaunchSpec{
		AppType:                     "claude",
		BootstrapMode:               platform.BootstrapWSL,
		WorkDir:                     "/home/u/proj",
		WSLWorkDirPreflightResolved: true,
		Env: platform.ResolvedEnv{Variables: []string{
			"AMAGI_CODEBOX_AI_PROXY=1",
			"HTTPS_PROXY=http://127.0.0.1:18890",
		}},
	}
	_, err := svc.StartResolvedWithRunEvidence("test-wsl-fail-closed", spec, nil)
	if !called {
		t.Fatal("expected wslProxyPreparer to be invoked")
	}
	if !errors.Is(err, wantErr) {
		t.Fatalf("err = %v, want %v", err, wantErr)
	}
}
