//go:build !windows

package remote

import (
	"net"
	"strings"
)

// en0/en1 on macOS, eth0/enp… and wlan0/wlp… on Linux.
func isPhysicalLAN(ifi net.Interface) bool {
	for _, prefix := range []string{"en", "eth", "wl"} {
		if strings.HasPrefix(ifi.Name, prefix) {
			return true
		}
	}
	return false
}
