package aiproxy

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"amagi-codebox/internal/aiproxy/router"
	"amagi-codebox/internal/platform"
)

// wslGatedEnv returns the AMAGI_CODEBOX_AI_PROXY-active env entries with
// USERPROFILE pinned at a fresh temp home; networkingMode is the .wslconfig
// content to plant there ("" = no file). Pinning the home decouples the gate's
// verdict from the host machine's real WSL networking mode — CI/dev hosts may
// legitimately run mirrored (WSLNetworkingMode caches per home, so distinct
// temp homes always probe fresh).
func wslGatedEnv(t *testing.T, networkingMode string) []string {
	t.Helper()
	home := t.TempDir()
	if networkingMode != "" {
		if err := os.WriteFile(filepath.Join(home, ".wslconfig"), []byte(networkingMode), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	return []string{"AMAGI_CODEBOX_AI_PROXY=1", "HTTPS_PROXY=http://127.0.0.1:18890", "USERPROFILE=" + home}
}

func wslLaunchSpec(env []string) platform.ResolvedLaunchSpec {
	return platform.ResolvedLaunchSpec{
		BootstrapMode:  platform.BootstrapWSL,
		StartupCommand: "claude",
		Env:            platform.ResolvedEnv{Variables: env},
	}
}

// Mirrored networking makes the Windows loopback bidirectionally reachable
// from the distro: the session is admitted and the spec (with the unified
// proxy entry + WSLENV-forwarded proxy keys) passes through unchanged.
func TestPinProxyEnvironmentWSLMirroredPasses(t *testing.T) {
	env := wslGatedEnv(t, "[wsl2]\nnetworkingMode=mirrored\n")
	spec, err := PinProxyEnvironment(wslLaunchSpec(env))
	if err != nil {
		t.Fatalf("mirrored WSL session must be admitted: %v", err)
	}
	if spec.StartupCommand != "claude" {
		t.Fatalf("mirrored spec must pass through unchanged, got startup %q", spec.StartupCommand)
	}
	if len(spec.Env.Variables) != len(env) {
		t.Fatalf("mirrored spec env must be untouched: %v", spec.Env.Variables)
	}
}

// Explicit NAT passes through the pure planning phase; PTY start time bridges
// host loopback into the distro via (*Service).PrepareWSLLaunchSpec.
func TestPinProxyEnvironmentWSLNATAdmittedInPlanPhase(t *testing.T) {
	env := wslGatedEnv(t, "[wsl2]\nnetworkingMode=nat\n")
	spec, err := PinProxyEnvironment(wslLaunchSpec(env))
	if err != nil {
		t.Fatalf("NAT WSL session must pass pure plan phase: %v", err)
	}
	if spec.StartupCommand != "claude" {
		t.Fatalf("NAT spec must pass through unchanged in plan phase, got %q", spec.StartupCommand)
	}
}

// No .wslconfig at all: mode unknown (treated as NAT at PTY start time),
// admitted in the pure plan phase.
func TestPinProxyEnvironmentWSLNoConfigAdmittedInPlanPhase(t *testing.T) {
	env := wslGatedEnv(t, "")
	if _, err := PinProxyEnvironment(wslLaunchSpec(env)); err != nil {
		t.Fatalf("WSL session without .wslconfig must pass pure plan phase: %v", err)
	}
}

// Inactive sessions (no AMAGI_CODEBOX_AI_PROXY marker) never hit the gate,
// regardless of the resolved networking mode.
func TestPinProxyEnvironmentWSLInactiveBypassesGate(t *testing.T) {
	home := t.TempDir()
	if err := os.WriteFile(filepath.Join(home, ".wslconfig"), []byte("[wsl2]\nnetworkingMode=nat\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	spec, err := PinProxyEnvironment(wslLaunchSpec([]string{"USERPROFILE=" + home}))
	if err != nil || spec.StartupCommand != "claude" {
		t.Fatalf("inactive session must pass through untouched: %v", err)
	}
}

// D4: the disabled ApplyEnv path must strip an inherited AMAGI_CODEBOX_AI_PROXY
// marker. Nested CodeBox (a CodeBox-managed CLI session hosting another
// CodeBox) inherits the parent marker through MergeWithSystem; leaving it in
// place made PinProxyEnvironment treat the already-disabled proxy as active
// and reject WSL sessions with NAT guidance the user cannot act on.
func TestApplyEnvDisabledStripsInheritedMarker(t *testing.T) {
	s := New(t.TempDir())
	defer s.Close()
	if err := s.Load(context.Background()); err != nil {
		t.Fatal(err)
	}
	base := []string{
		"AMAGI_CODEBOX_AI_PROXY=1", // inherited from a CodeBox-proxied parent
		"HTTP_PROXY=http://user-proxy:8080", "HTTPS_PROXY=http://user-proxy:8080",
		"NO_PROXY=corp.example", "HOME=/example", "API_KEY=keep",
	}
	got, err := s.ApplyEnv(base)
	if err != nil {
		t.Fatal(err)
	}
	for _, entry := range got {
		if strings.HasPrefix(entry, aiProxyEnvMarker+"=") {
			t.Fatalf("disabled path leaked inherited marker: %v", got)
		}
	}
	for _, keep := range []string{"HTTP_PROXY=http://user-proxy:8080", "NO_PROXY=corp.example", "API_KEY=keep"} {
		if !containsEntry(got, keep) {
			t.Errorf("disabled path must preserve user env as-is, missing %q: %v", keep, got)
		}
	}
}

// D4: no marker in the base env — the disabled path returns the user env
// unchanged (deep-equal, no accidental reordering or filtering).
func TestApplyEnvDisabledWithoutMarkerUnchanged(t *testing.T) {
	s := New(t.TempDir())
	defer s.Close()
	if err := s.Load(context.Background()); err != nil {
		t.Fatal(err)
	}
	base := []string{"HTTP_PROXY=http://user-proxy:8080", "HOME=/example"}
	got, err := s.ApplyEnv(base)
	if err != nil || len(got) != len(base) {
		t.Fatalf("disabled path must not alter plain env: %v (%v)", got, err)
	}
}

func containsEntry(env []string, want string) bool {
	for _, e := range env {
		if e == want {
			return true
		}
	}
	return false
}

func TestPrepareWSLLaunchSpec(t *testing.T) {
	stubBridgeSpawner := func(_ context.Context, _ string) (*bridgeProcess, error) {
		stdinR, stdinW := io.Pipe()
		stdoutR, stdoutW := io.Pipe()
		go func() {
			_, _ = stdoutW.Write([]byte("CBXB1:43210\n"))
			_, _ = io.Copy(io.Discard, stdinR)
			_ = stdoutW.Close()
		}()
		return &bridgeProcess{
			stdin:  stdinW,
			stdout: stdoutR,
			stderr: newCappedBuffer(512),
			wait:   func() error { return nil },
			kill:   func() { _ = stdinR.Close(); _ = stdoutW.Close() },
		}, nil
	}

	t.Run("inactive session is a no-op", func(t *testing.T) {
		s := New(t.TempDir())
		defer s.Close()
		in := wslLaunchSpec([]string{"USERPROFILE=" + t.TempDir(), "HTTPS_PROXY=http://user:8080"})
		got, err := s.PrepareWSLLaunchSpec(in, "Ubuntu")
		if err != nil || !reflect.DeepEqual(got, in) {
			t.Fatalf("inactive session altered: %v (%v)", got, err)
		}
	})

	t.Run("mirrored mode passes through unchanged", func(t *testing.T) {
		s := New(t.TempDir())
		defer s.Close()
		env := wslGatedEnv(t, "[wsl2]\nnetworkingMode=mirrored\n")
		in := wslLaunchSpec(env)
		got, err := s.PrepareWSLLaunchSpec(in, "Ubuntu")
		if err != nil || !reflect.DeepEqual(got, in) {
			t.Fatalf("mirrored session altered: %v (%v)", got, err)
		}
	})

	t.Run("stopped proxy service fails closed in NAT mode", func(t *testing.T) {
		s := New(t.TempDir())
		defer s.Close()
		if err := s.Load(context.Background()); err != nil {
			t.Fatal(err)
		}
		in := wslLaunchSpec(wslGatedEnv(t, "[wsl2]\nnetworkingMode=nat\n"))
		if _, err := s.PrepareWSLLaunchSpec(in, "Ubuntu"); err == nil {
			t.Fatal("expected stopped proxy service to fail closed")
		}
	})

	t.Run("NAT mode bridges and rewrites all proxy URL vars", func(t *testing.T) {
		orig := resolveWSLBridgeTargetURL
		resolveWSLBridgeTargetURL = func(*Service, []Provider) (string, error) {
			return "http://127.0.0.1:18890", nil
		}
		t.Cleanup(func() { resolveWSLBridgeTargetURL = orig })

		s := New(t.TempDir())
		s.wslBridges = newWSLBridgeManager(stubBridgeSpawner)
		defer s.Close()

		home := t.TempDir()
		if err := os.WriteFile(filepath.Join(home, ".wslconfig"), []byte("[wsl2]\nnetworkingMode=nat\n"), 0o644); err != nil {
			t.Fatal(err)
		}
		in := wslLaunchSpec([]string{
			"USERPROFILE=" + home,
			"HTTP_PROXY=http://127.0.0.1:18890",
			"HTTPS_PROXY=http://127.0.0.1:18890",
			"ALL_PROXY=http://127.0.0.1:18890",
			"http_proxy=http://127.0.0.1:18890",
			"https_proxy=http://127.0.0.1:18890",
			"all_proxy=http://127.0.0.1:18890",
			"NO_PROXY=localhost,127.0.0.1,::1",
			"no_proxy=localhost,127.0.0.1,::1",
			"WSLENV=HTTP_PROXY:HTTPS_PROXY:ALL_PROXY:NO_PROXY",
			"AMAGI_CODEBOX_AI_PROXY=1",
		})
		got, err := s.PrepareWSLLaunchSpec(in, "Ubuntu")
		if err != nil {
			t.Fatalf("PrepareWSLLaunchSpec failed: %v", err)
		}
		wantURL := "http://127.0.0.1:43210"
		for _, k := range []string{"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"} {
			if !containsEntry(got.Env.Variables, k+"="+wantURL) {
				t.Errorf("missing rewritten %s=%s in %v", k, wantURL, got.Env.Variables)
			}
		}
		for _, keep := range []string{
			"NO_PROXY=localhost,127.0.0.1,::1",
			"no_proxy=localhost,127.0.0.1,::1",
			"WSLENV=HTTP_PROXY:HTTPS_PROXY:ALL_PROXY:NO_PROXY",
			"AMAGI_CODEBOX_AI_PROXY=1",
		} {
			if !containsEntry(got.Env.Variables, keep) {
				t.Errorf("lost preserved entry %q in %v", keep, got.Env.Variables)
			}
		}
	})

	t.Run("NAT bridge failure fails closed with actionable guidance", func(t *testing.T) {
		orig := resolveWSLBridgeTargetURL
		resolveWSLBridgeTargetURL = func(*Service, []Provider) (string, error) {
			return "http://127.0.0.1:18890", nil
		}
		t.Cleanup(func() { resolveWSLBridgeTargetURL = orig })

		s := New(t.TempDir())
		s.wslBridges = newWSLBridgeManager(func(context.Context, string) (*bridgeProcess, error) {
			return nil, errors.New("missing python3 and node in WSL distro")
		})
		defer s.Close()

		in := wslLaunchSpec(wslGatedEnv(t, ""))
		_, err := s.PrepareWSLLaunchSpec(in, "Ubuntu")
		if err == nil {
			t.Fatal("expected bridge failure to reject launch")
		}
		msg := err.Error()
		for _, want := range []string{"python3", "node", "networkingMode=mirrored", "wsl --shutdown", ".wslconfig"} {
			if !strings.Contains(msg, want) {
				t.Errorf("error missing %q: %s", want, msg)
			}
		}
	})
}

func TestSessionRoutingRejectsConflictingExits(t *testing.T) {
	for _, tc := range []struct {
		name, domain, node, mode string
		disabled, wantErr        bool
	}{
		{"same domain different exit", "api.example.com", "b", "proxy", false, true},
		{"parent domain different exit", "example.com", "b", "proxy", false, true},
		{"same node is allowed", "example.com", "a", "proxy", false, false},
		{"different domain", "notexample.com", "b", "proxy", false, false},
		{"direct conflict", "example.com", "", "direct", false, true},
		{"disabled rule", "example.com", "b", "proxy", true, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			rules := []router.Rule{{ID: "a", Name: "A", Enabled: true, Domains: []string{"api.example.com"}, Mode: "proxy", Node: "a"}, {ID: "b", Name: "B", Enabled: !tc.disabled, Domains: []string{tc.domain}, Mode: tc.mode, Node: tc.node}}
			if err := validateSessionRules(rules); (err != nil) != tc.wantErr {
				t.Fatalf("error=%v want rejection=%v", err, tc.wantErr)
			}
		})
	}
}
