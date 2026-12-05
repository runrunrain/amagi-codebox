package platform

import (
	"os"
	"path/filepath"
	"testing"
)

func TestWindowsCodexBundleUsedForVersionAndEmbeddedLaunch(t *testing.T) {
	root := t.TempDir()
	shimDir := filepath.Join(root, "npm")
	if err := os.Mkdir(shimDir, 0755); err != nil {
		t.Fatal(err)
	}
	shim := filepath.Join(shimDir, "codex.cmd")
	for _, path := range []string{shim, filepath.Join(shimDir, "pwsh.exe")} {
		if err := os.WriteFile(path, []byte("fixture"), 0755); err != nil {
			t.Fatal(err)
		}
	}
	bundle := filepath.Join(root, "Program Files", "Codex", "app", "resources", "codex.exe")
	previous := windowsCodexBundle
	t.Cleanup(func() { windowsCodexBundle = previous })
	windowsCodexBundle = func() string { return bundle }
	env := []string{"PATH=" + shimDir, "NPM_CONFIG_PREFIX=" + shimDir}
	resolver := NewCLIResolver(capabilitiesForTarget("windows", "amd64"))
	cli, diag, err := resolver.ResolveExecutable("codex", nil, env)
	if err != nil || cli.Path != bundle || diag.CLISource != "app-bundle" {
		t.Fatalf("version probe: cli=%+v source=%s err=%v", cli, diag.CLISource, err)
	}
	spec, err := resolver.Resolve(ResolveRequest{AppType: "codex", RequestedShellPath: "pwsh", Env: env, CLIArgs: []string{"--version"}})
	if err != nil || spec.CLI.Path != bundle || spec.StartupCommand != "& '"+bundle+"' '--version'" {
		t.Fatalf("embedded launch: path=%q command=%q err=%v", spec.CLI.Path, spec.StartupCommand, err)
	}
	cli, _, err = resolver.ResolveExecutable(shim, nil, env)
	if err != nil || cli.Path != shim {
		t.Fatalf("explicit shim path: %+v, %v", cli, err)
	}
	windowsCodexBundle = func() string { return "" }
	cli, _, err = resolver.ResolveExecutable("codex", nil, env)
	if err != nil || cli.Path != shim {
		t.Fatalf("standalone fallback: %+v, %v", cli, err)
	}
}

func TestWindowsAgyOutsidePATH(t *testing.T) {
	local := t.TempDir()
	desktop := filepath.Join(local, "Programs", "antigravity")
	resources := filepath.Join(desktop, "resources", "bin")
	bin := filepath.Join(local, "agy", "bin")
	for _, dir := range []string{resources, bin} {
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
	}
	env := []string{"PATH=", "LOCALAPPDATA=" + local}
	for _, path := range []string{filepath.Join(desktop, "Antigravity.exe"), filepath.Join(resources, "language_server.exe")} {
		if err := os.WriteFile(path, nil, 0755); err != nil {
			t.Fatal(err)
		}
	}
	if path, _ := resolveControlledCLI("windows", "agy", env); path != "" {
		t.Fatalf("desktop without a terminal CLI resolved to %s", path)
	}
	resolver := NewCLIResolver(capabilitiesForTarget("windows", "amd64"))
	for _, dir := range []string{resources, bin} {
		want := filepath.Join(dir, "agy.exe")
		if err := os.WriteFile(want, nil, 0755); err != nil {
			t.Fatal(err)
		}
		cli, _, err := resolver.ResolveExecutable("agy", nil, env)
		if err != nil || cli.Path != want {
			t.Fatalf("version probe: %+v, %v", cli, err)
		}
		spec, err := resolver.Resolve(ResolveRequest{AppType: "agy", Env: env})
		if err != nil || spec.CLI.Path != want {
			t.Fatalf("launch path=%q err=%v", spec.CLI.Path, err)
		}
	}
}

func TestWindowsAgySearchesBothDesktopInstalls(t *testing.T) {
	local, system := t.TempDir(), t.TempDir()
	userDesktop := filepath.Join(local, "Programs", "antigravity")
	systemDesktop := filepath.Join(system, "antigravity")
	bin := filepath.Join(systemDesktop, "resources", "bin")
	if err := os.MkdirAll(userDesktop, 0755); err != nil {
		t.Fatal(err)
	}
	if err := os.MkdirAll(bin, 0755); err != nil {
		t.Fatal(err)
	}
	want := filepath.Join(bin, "agy.exe")
	for _, file := range []string{filepath.Join(userDesktop, "Antigravity.exe"), filepath.Join(systemDesktop, "Antigravity.exe"), want} {
		if err := os.WriteFile(file, nil, 0755); err != nil {
			t.Fatal(err)
		}
	}
	for _, path := range []string{"", bin} {
		env := []string{"LOCALAPPDATA=" + local, "ProgramFiles=" + system, "PATH=" + path}
		got, source := resolveControlledCLI("windows", "agy", env)
		if got != want || source != "app-bundle" {
			t.Errorf("PATH=%q: got %q from %q", path, got, source)
		}
	}
}

func TestCodexBundleAlreadyOnPATHRemainsDesktopManaged(t *testing.T) {
	previous := windowsCodexBundle
	t.Cleanup(func() { windowsCodexBundle = previous })
	windowsCodexBundle = func() string { return "" }
	for _, tc := range []struct{ osName, dir, exe string }{
		{"darwin", "Codex.app/Contents/Resources", "codex"},
		{"windows", "WindowsApps/OpenAI.Codex_1.0.0.0_x64__2p2nqsd0c76g0/app/resources", "codex.exe"},
	} {
		dir := filepath.Join(t.TempDir(), filepath.FromSlash(tc.dir))
		if err := os.MkdirAll(dir, 0755); err != nil {
			t.Fatal(err)
		}
		want := filepath.Join(dir, tc.exe)
		if err := os.WriteFile(want, nil, 0755); err != nil {
			t.Fatal(err)
		}
		got, source := resolveControlledCLI(tc.osName, "codex", []string{"PATH=" + dir})
		if got != want || source != "app-bundle" {
			t.Errorf("%s: got %q from %q", tc.osName, got, source)
		}
	}
}
