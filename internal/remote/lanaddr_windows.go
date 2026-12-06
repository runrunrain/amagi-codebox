package remote

import (
	"net"

	"golang.org/x/sys/windows"
)

// Windows interface aliases can be renamed or localized. Virtual adapters
// can also report Ethernet as their type, so check the hardware flag as well.
func isPhysicalLAN(ifi net.Interface) bool {
	row := windows.MibIfRow2{InterfaceIndex: uint32(ifi.Index)}
	if err := windows.GetIfEntry2Ex(windows.MibIfEntryNormalWithoutStatistics, &row); err != nil {
		return false
	}
	const hardwareInterface = 1 // MIB_IF_ROW2.InterfaceAndOperStatusFlags.HardwareInterface
	return row.InterfaceAndOperStatusFlags&hardwareInterface != 0 &&
		(row.Type == windows.IF_TYPE_ETHERNET_CSMACD || row.Type == windows.IF_TYPE_IEEE80211)
}
