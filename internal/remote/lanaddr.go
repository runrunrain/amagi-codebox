package remote

import (
	"net"
	"sort"
	"strings"
)

// LanAddressInfo 描述一个配对候选地址。手动选择列表仅展示 IPv4。
type LanAddressInfo struct {
	// IP 为可通告的单播地址。
	IP string `json:"ip"`
	// Interface 为操作系统网卡名（en0 / 以太网 / utun3 …）。
	Interface string `json:"interface"`
	// PrefixLen 为掩码长度（CIDR 前缀位数，如 24）。
	PrefixLen int `json:"prefixLen"`
	// Private 标记是否私网地址（net.IP.IsPrivate：RFC1918 私网段与 RFC4193 IPv6 ULA；
	// 不含 CGNAT 100.64/10 共享段——该段在 Go 标准库非 IsPrivate 语义，diting Minor-1 勘误）。
	Private bool `json:"private"`
	// VPNLike 按启发式标注疑似 VPN/虚拟网卡（点对点接口标志或常见隧道/虚拟
	// 网卡名前缀）；只标注、不硬滤——VPN 内网地址在远程场景可能同样可达。
	VPNLike     bool `json:"vpnLike"`
	physicalLAN bool
}

// ifaceView 是 net.Interface 的可测试投影：ListLocalLanAddresses 负责真实
// 枚举并填充，selectLanAddresses 只消费该结构，使过滤与排序逻辑可单测。
type ifaceView struct {
	Name         string
	Up           bool
	Loopback     bool
	PointToPoint bool
	PhysicalLAN  bool
	Addrs        []net.Addr
}

// vpnNamePrefixes 收录常见 VPN 隧道与虚拟网卡名前缀（小写比较）。点对点
// 接口标志已覆盖大多数隧道（utun/ppp/wg 等），前缀仅补充确实以广播多路
// 访问（非点对点）形式出现的虚拟交换/桥接网卡。
var vpnNamePrefixes = []string{
	"amagitun", "tailscale", "utun", "tun", "tap", "wireguard", "wg",
	"vmnet",     // VMware / Parallels 共享网络
	"vethernet", // Windows Hyper-V 虚拟交换机
	"veth",      // Linux veth pair
	"virbr",     // libvirt 桥接
	"docker",    // Docker 桥接
	"br-",       // Docker 自定义网桥
	"zt",        // ZeroTier
}

// ListLocalLanAddresses 枚举本机网卡并返回排序后的 IPv4 候选列表。
// 单块网卡地址枚举失败不影响整体（跳过该网卡继续）；net.Interfaces 本身
// 失败时返回错误，由调用方决定降级路径（前端兜底回手动输入）。
func ListLocalLanAddresses() ([]LanAddressInfo, error) {
	views, err := localInterfaceViews()
	if err != nil {
		return nil, err
	}
	return selectLanAddresses(views, false), nil
}

func localInterfaceViews() ([]ifaceView, error) {
	ifaces, err := net.Interfaces()
	if err != nil {
		return nil, err
	}
	views := make([]ifaceView, 0, len(ifaces))
	for _, ifi := range ifaces {
		if ifi.Flags&net.FlagUp == 0 || ifi.Flags&net.FlagLoopback != 0 {
			continue
		}
		addrs, aerr := ifi.Addrs()
		if aerr != nil {
			continue
		}
		views = append(views, ifaceView{
			Name:         ifi.Name,
			Up:           ifi.Flags&net.FlagUp != 0,
			Loopback:     ifi.Flags&net.FlagLoopback != 0,
			PointToPoint: ifi.Flags&net.FlagPointToPoint != 0,
			PhysicalLAN:  isPhysicalLAN(ifi),
			Addrs:        addrs,
		})
	}
	return views, nil
}

// selectLanAddresses 过滤并排序候选地址（纯函数）：
//   - 仅保留监听地址族内启用的非回环网卡上的全局单播地址。
//   - 同为私网或公网时，优先物理 LAN，其次普通网卡，最后是疑似隧道。
func selectLanAddresses(views []ifaceView, ipv6 bool) []LanAddressInfo {
	out := []LanAddressInfo{}
	for _, ifv := range views {
		if !ifv.Up || ifv.Loopback {
			continue
		}
		vpn := ifv.PointToPoint || hasVPNNamePrefix(ifv.Name)
		for _, addr := range ifv.Addrs {
			ipnet, ok := addr.(*net.IPNet)
			if !ok {
				continue
			}
			ip := ipnet.IP
			if !ip.IsGlobalUnicast() || (ip.To4() == nil) != ipv6 {
				continue
			}
			prefixLen, _ := ipnet.Mask.Size()
			out = append(out, LanAddressInfo{
				IP:          ip.String(),
				Interface:   ifv.Name,
				PrefixLen:   prefixLen,
				Private:     ip.IsPrivate(),
				VPNLike:     vpn,
				physicalLAN: ifv.PhysicalLAN && !vpn,
			})
		}
	}
	sort.Slice(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.Private != b.Private {
			return a.Private // 私网优先
		}
		if a.physicalLAN != b.physicalLAN {
			return a.physicalLAN
		}
		if a.VPNLike != b.VPNLike {
			return !a.VPNLike // 物理网卡优先于疑似 VPN/虚拟网卡
		}
		if a.Interface != b.Interface {
			return a.Interface < b.Interface
		}
		return a.IP < b.IP
	})
	return out
}

// hasVPNNamePrefix 报告网卡名是否命中已知 VPN/虚拟网卡前缀（大小写不敏感）。
func hasVPNNamePrefix(name string) bool {
	n := strings.ToLower(strings.TrimSpace(name))
	for _, p := range vpnNamePrefixes {
		if strings.HasPrefix(n, p) {
			return true
		}
	}
	return false
}
