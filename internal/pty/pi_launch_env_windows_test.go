package pty

import (
	"fmt"
	"os"
	"strings"
	"testing"
	"time"

	"amagi-codebox/internal/platform"
)

func TestPiLaunchHintOnExactPTYRestart(t *testing.T) {
	const helperKey = "AMAGI_TEST_PRINT_PI_LAUNCH_HINT"
	const hintKey = "AMAGI_CODEBOX_PI_LAUNCH_V1"
	if os.Getenv(helperKey) == "1" {
		value, present := os.LookupEnv(hintKey)
		fmt.Printf("pi-hint: present=%t value=%q\n", present, value)
		return
	}

	svc := NewService(nil)
	const id = "pi-launch-hint"
	spec := platform.ResolvedLaunchSpec{
		AppType: "pi", BootstrapMode: platform.BootstrapDirectCommand,
		CLI: platform.ResolvedCLI{Path: os.Args[0], Args: []string{"-test.run=^TestPiLaunchHintOnExactPTYRestart$"}},
	}
	// A stale parent value must not survive any new run, even when the same
	// session ID is reused. The non-Pi control also must not inherit the hint.
	runs := []struct{ appType, stale, want string }{
		{"pi", "external-direct", `pi-hint: present=true value="embedded-other"`},
		{"pi", "embedded-wsl", `pi-hint: present=true value="embedded-other"`},
		{"agy", "embedded-pwsh", `pi-hint: present=false value=""`},
	}
	for i, run := range runs {
		spec.AppType = run.appType
		t.Setenv(hintKey, run.stale)
		spec.Env.Variables = append(os.Environ(), helperKey+"=1")
		evidence, err := svc.StartResolvedWithRunEvidence(id, spec, struct{}{})
		if err != nil {
			t.Fatalf("run %d: start PTY: %v", i, err)
		}
		t.Cleanup(func() { evidence.Binding.CloseExact(t.Context()) })
		deadline := time.Now().Add(5 * time.Second)
		var history []byte
		for time.Now().Before(deadline) {
			history, err = svc.GetOutputHistory(id)
			if err != nil {
				t.Fatal(err)
			}
			if strings.Contains(string(history), run.want) {
				break
			}
			time.Sleep(10 * time.Millisecond)
		}
		if !strings.Contains(string(history), run.want) {
			t.Fatalf("run %d: wanted %q; ConPTY output: %q", i, run.want, history)
		}
		if !evidence.Binding.CloseExact(t.Context()).Confirmed() {
			t.Fatalf("run %d: exact close not confirmed", i)
		}
	}
}
