package platform

import (
	"slices"
	"strings"
)

const (
	piLaunchEnvKey = "AMAGI_CODEBOX_PI_LAUNCH_V1"
	piLaunchWSL    = "embedded-wsl"
)

// EmbeddedPiLaunchEnv annotates the child environment from the final PTY spec,
// not the requested shell or the interpreter that Pi may pick for its tools.
func EmbeddedPiLaunchEnv(spec ResolvedLaunchSpec, env []string) []string {
	source := ""
	if strings.EqualFold(strings.TrimSpace(spec.AppType), "pi") {
		switch {
		case spec.BootstrapMode == BootstrapWSL:
			source = piLaunchWSL
		case (spec.BootstrapMode == BootstrapShellInline || spec.BootstrapMode == BootstrapShellAttach) &&
			spec.Shell != nil && spec.Shell.Path != "" && spec.Shell.Key == "pwsh":
			source = "embedded-pwsh"
		default:
			source = "embedded-other"
		}
	}
	return withPiLaunchEnv(env, source)
}

// ExternalPiLaunchEnv annotates direct Launcher children. No shell selection
// or WSL forwarding takes place on this path.
func ExternalPiLaunchEnv(appType string, env []string) []string {
	source := ""
	if appType == "pi" {
		source = "external-direct"
	}
	return withPiLaunchEnv(env, source)
}

// The hint is owned by CodeBox, even if a parent or custom env supplied it
// under another capitalization. Remove stale WSLENV flags for this key only;
// in particular, keep /p on unrelated path values like PI_CODING_AGENT_DIR.
func withPiLaunchEnv(env []string, source string) []string {
	out := make([]string, 0, len(env)+2)
	for _, entry := range env {
		key, value, ok := strings.Cut(entry, "=")
		if ok && strings.EqualFold(key, piLaunchEnvKey) {
			continue
		}
		if ok && strings.EqualFold(key, "WSLENV") {
			entries := strings.Split(value, ":")
			kept := slices.DeleteFunc(entries, func(item string) bool {
				name, _, _ := strings.Cut(strings.TrimSpace(item), "/")
				return strings.EqualFold(name, piLaunchEnvKey)
			})
			if len(kept) != len(entries) {
				if len(kept) == 0 {
					continue
				}
				entry = key + "=" + strings.Join(kept, ":")
			}
		}
		out = append(out, entry)
	}
	if source != "" {
		out = append(out, piLaunchEnvKey+"="+source)
	}
	if source == piLaunchWSL {
		list := envValue(out, "WSLENV")
		if list != "" {
			list += ":"
		}
		out = setEnvValue(out, "WSLENV", list+piLaunchEnvKey)
	}
	return out
}
