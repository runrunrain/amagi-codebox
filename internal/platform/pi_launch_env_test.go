package platform

import (
	"slices"
	"testing"
)

func TestEmbeddedPiLaunchEnvUsesFinalBootstrap(t *testing.T) {
	pwsh := &ResolvedShell{Key: "pwsh", Path: `C:\Program Files\PowerShell\7\pwsh.exe`}
	cmd := &ResolvedShell{Key: "cmd", Path: "cmd.exe"}
	ps5 := &ResolvedShell{Key: "powershell", Path: "powershell.exe"}
	cases := []struct {
		name      string
		bootstrap LaunchBootstrapMode
		shell     *ResolvedShell
		want      string
	}{
		{"wsl bootstrap wins", BootstrapWSL, pwsh, "embedded-wsl"},
		{"PowerShell 7", BootstrapShellInline, pwsh, "embedded-pwsh"},
		{"cmd fallback", BootstrapShellAttach, cmd, "embedded-other"},
		{"Windows PowerShell is not pwsh", BootstrapShellInline, ps5, "embedded-other"},
		{"direct ignores shell metadata", BootstrapDirectCommand, pwsh, "embedded-other"},
		{"no shell", BootstrapDirectCommand, nil, "embedded-other"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			spec := ResolvedLaunchSpec{AppType: "pi", BootstrapMode: tc.bootstrap, Shell: tc.shell}
			env := []string{"PI_OFFLINE=1", "PI_CODING_AGENT_DIR=agent-root", "AMAGI_WEBUI_TOKEN=fixture"}
			if tc.bootstrap == BootstrapWSL {
				env = append(env, "WSLENV=PI_CODING_AGENT_DIR/p:PI_OFFLINE")
			}
			got := EmbeddedPiLaunchEnv(spec, env)
			if actual := envValue(got, "AMAGI_CODEBOX_PI_LAUNCH_V1"); actual != tc.want {
				t.Fatalf("launch source = %q, want %q", actual, tc.want)
			}
			wantWSLENV := ""
			if tc.bootstrap == BootstrapWSL {
				wantWSLENV = "PI_CODING_AGENT_DIR/p:PI_OFFLINE:AMAGI_CODEBOX_PI_LAUNCH_V1"
			}
			if actual := envValue(got, "WSLENV"); actual != wantWSLENV {
				t.Fatalf("WSLENV = %q, want %q", actual, wantWSLENV)
			}
			for _, key := range []string{"PI_OFFLINE", "PI_CODING_AGENT_DIR", "AMAGI_WEBUI_TOKEN"} {
				if envValue(got, key) != envValue(env, key) {
					t.Errorf("child environment changed %s", key)
				}
			}
		})
	}
}

func TestPiLaunchEnvReplacesStaleValuesAndWSLFlags(t *testing.T) {
	env := []string{
		"AMAGI_CODEBOX_PI_LAUNCH_V1=external-direct",
		"amagi_codebox_pi_launch_v1=embedded-other",
		"wslenv=OTHER/u:amagi_codebox_pi_launch_v1/up:PI_CODING_AGENT_DIR/p:AMAGI_CODEBOX_PI_LAUNCH_V1/w",
		"OTHER=unchanged",
	}
	original := append([]string(nil), env...)
	wsl := EmbeddedPiLaunchEnv(ResolvedLaunchSpec{AppType: "pi", BootstrapMode: BootstrapWSL}, env)
	wantWSL := []string{
		"WSLENV=OTHER/u:PI_CODING_AGENT_DIR/p:AMAGI_CODEBOX_PI_LAUNCH_V1",
		"OTHER=unchanged",
		"AMAGI_CODEBOX_PI_LAUNCH_V1=embedded-wsl",
	}
	if !slices.Equal(wsl, wantWSL) || !slices.Equal(env, original) {
		t.Fatalf("WSL env = %v, want %v; original env = %v", wsl, wantWSL, env)
	}
	// A new process recomputes the hint even if its input contains a prior run's hint.
	native := EmbeddedPiLaunchEnv(ResolvedLaunchSpec{AppType: "pi", BootstrapMode: BootstrapDirectCommand}, wsl)
	wantNative := []string{"WSLENV=OTHER/u:PI_CODING_AGENT_DIR/p", "OTHER=unchanged", "AMAGI_CODEBOX_PI_LAUNCH_V1=embedded-other"}
	if !slices.Equal(native, wantNative) {
		t.Fatalf("native env = %v, want %v", native, wantNative)
	}
	for _, cli := range []string{"claudecode", "codex", "opencode", "omp", ""} {
		for _, got := range [][]string{
			EmbeddedPiLaunchEnv(ResolvedLaunchSpec{AppType: cli, BootstrapMode: BootstrapWSL}, env),
			ExternalPiLaunchEnv(cli, env),
		} {
			want := []string{"wslenv=OTHER/u:PI_CODING_AGENT_DIR/p", "OTHER=unchanged"}
			if !slices.Equal(got, want) {
				t.Errorf("non-Pi %q env = %v, want %v", cli, got, want)
			}
		}
	}
}

func TestEmbeddedWSLPiLaunchEnvCreatesForwardingList(t *testing.T) {
	got := EmbeddedPiLaunchEnv(ResolvedLaunchSpec{AppType: "pi", BootstrapMode: BootstrapWSL}, []string{"PI_OFFLINE=1"})
	if value := envValue(got, "WSLENV"); value != "AMAGI_CODEBOX_PI_LAUNCH_V1" {
		t.Fatalf("WSLENV = %q, want only the plain Pi launch key", value)
	}
}
