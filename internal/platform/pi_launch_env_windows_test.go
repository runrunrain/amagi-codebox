package platform

import (
	"context"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// Use a real WSL subprocess without starting Pi, a login shell or user config.
func TestEmbeddedWSLPiLaunchEnvCrossesWSLBoundary(t *testing.T) {
	distro := os.Getenv("AMAGI_CODEBOX_TEST_WSL")
	if distro == "" {
		t.Skip("set AMAGI_CODEBOX_TEST_WSL to an installed WSL distro")
	}
	t.Setenv("AMAGI_CODEBOX_PI_LAUNCH_V1", "external-direct")
	t.Setenv("WSLENV", "AMAGI_CODEBOX_PI_LAUNCH_V1/lp")
	ctx, cancel := context.WithTimeout(t.Context(), 15*time.Second)
	defer cancel()
	cmd := exec.CommandContext(ctx, "wsl.exe", "-d", distro, "--exec", "/usr/bin/printenv", "AMAGI_CODEBOX_PI_LAUNCH_V1")
	cmd.Env = EmbeddedPiLaunchEnv(ResolvedLaunchSpec{AppType: "pi", BootstrapMode: BootstrapWSL}, os.Environ())
	out, err := cmd.CombinedOutput()
	if err != nil || strings.TrimSpace(string(out)) != "embedded-wsl" {
		t.Fatalf("WSL received %q, err=%v; want embedded-wsl", out, err)
	}
}
