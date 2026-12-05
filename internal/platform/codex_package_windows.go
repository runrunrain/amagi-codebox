package platform

import (
	"path/filepath"
	"strings"

	"golang.org/x/sys/windows/registry"
)

// The current user's package registration works on alternate install volumes
// and does not require directory-listing access to Program Files\WindowsApps.
func registeredWindowsCodexCLI() string {
	packages, err := registry.OpenKey(registry.CURRENT_USER, `Software\Classes\Local Settings\Software\Microsoft\Windows\CurrentVersion\AppModel\Repository\Packages`, registry.ENUMERATE_SUB_KEYS)
	if err != nil {
		return ""
	}
	defer packages.Close()
	names, err := packages.ReadSubKeyNames(-1)
	if err != nil {
		return ""
	}
	var bestVersion, bestPath string
	for _, name := range names {
		// Full names contain name_version_arch_resourceID_publisherID.
		fields := strings.Split(name, "_")
		if len(fields) != 5 || fields[0] != "OpenAI.Codex" || fields[3] != "" || fields[4] != "2p2nqsd0c76g0" {
			continue
		}
		key, err := registry.OpenKey(packages, name, registry.QUERY_VALUE)
		if err != nil {
			continue
		}
		root, _, err := key.GetStringValue("PackageRootFolder")
		key.Close()
		path := filepath.Join(root, "app", "resources", "codex.exe")
		if err == nil && filepath.IsAbs(root) && fileExists(path) && compareDottedVersions(fields[1], bestVersion) > 0 {
			bestVersion, bestPath = fields[1], path
		}
	}
	return bestPath
}
