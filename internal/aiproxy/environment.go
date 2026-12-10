package aiproxy

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/url"
	"strings"
	"time"

	"amagi-codebox/internal/aiproxy/router"
	"amagi-codebox/internal/platform"
)

var proxyKeys = map[string]bool{"HTTP_PROXY": true, "HTTPS_PROXY": true, "ALL_PROXY": true, "NO_PROXY": true}

// aiProxyEnvMarker 是 CodeBox 内部激活标记键：ApplyEnv 启用路径追加它，
// PinProxyEnvironment 以「spec.Env 含该标记=1」判定代理已激活。停用路径必须
// 剥离继承自进程环境的同名键（D4）——嵌套 CodeBox（宿主 CLI 会话本身被
// CodeBox 代理）启动时，旧 marker 会随 MergeWithSystem 流入子 CodeBox 的
// 会话 env，使已停用代理的 WSL 会话仍被 NAT 文案拒绝，且文案指引（「停用
// AI 代理分流」）按提示操作无效。
const aiProxyEnvMarker = "AMAGI_CODEBOX_AI_PROXY"

// stripAIProxyEnvMarker 移除 env 中的内部激活标记，其余条目（含用户自设的
// 普通代理变量）原样保留。
func stripAIProxyEnvMarker(env []string) []string {
	out := make([]string, 0, len(env))
	for _, entry := range env {
		key, _, _ := strings.Cut(entry, "=")
		if key == aiProxyEnvMarker {
			continue
		}
		out = append(out, entry)
	}
	return out
}

func hasAIProxyEnvMarker(env []string) bool {
	for _, entry := range env {
		if entry == aiProxyEnvMarker+"=1" {
			return true
		}
	}
	return false
}

func rewriteProxyEnvURL(env []string, proxyURL string) []string {
	out := make([]string, 0, len(env))
	for _, entry := range env {
		key, _, ok := strings.Cut(entry, "=")
		if ok {
			upper := strings.ToUpper(key)
			if upper != "NO_PROXY" && proxyKeys[upper] {
				out = append(out, key+"="+proxyURL)
				continue
			}
		}
		out = append(out, entry)
	}
	return out
}

func (s *Service) proxyURLLocked(providers []Provider) (string, error) {
	if !s.loaded {
		return "", errors.New("AI 代理策略尚未加载，请等待应用初始化完成")
	}
	if !s.data.Enabled {
		return "", nil
	}
	if s.loadErr != "" {
		return "", errors.New(s.loadErr)
	}
	if s.manager == nil || !s.manager.Status().Running {
		return "", errors.New("AI 代理分流已启用但内核未运行，请在 AI 代理分流页启动或停用")
	}
	// A new launch/request must not silently use an old domain after its API
	// provider was changed or removed. Existing CLI connections need reapplying.
	resolved, issues := resolveProviders(s.active, providers)
	if len(issues) > 0 {
		return "", errors.New(strings.Join(issues, "；"))
	}
	for i, rule := range s.active.Routing.Rules {
		if rule.Enabled && rule.Provider != "" && strings.Join(rule.Domains, "\n") != strings.Join(resolved.Routing.Rules[i].Domains, "\n") {
			return "", errors.New("服务提供商 API 地址已变更，请在 AI 代理分流页应用更改")
		}
	}
	return fmt.Sprintf("http://127.0.0.1:%d", s.active.Routing.ProxyPort), nil
}

// ApplyEnv runs after user/system environment merging. Enabled routing owns all
// proxy keys so stale ALL_PROXY or NO_PROXY=* cannot defeat the chosen exits.
// Requests to local relays still bypass the forward proxy.
func (s *Service) ApplyEnv(base []string) ([]string, error) {
	providers := s.providers()
	s.mu.Lock()
	defer s.mu.Unlock()
	address, err := s.proxyURLLocked(providers)
	if err != nil {
		return nil, err
	}
	if address == "" {
		// D4：停用路径不得继承进程环境里的内部标记（嵌套 CodeBox 场景旧
		// marker 残留会让 PinProxyEnvironment 误判激活，WSL 会话被 NAT 文案
		// 拒绝）；用户的普通代理变量语义保持原样透传。
		return stripAIProxyEnvMarker(base), nil
	}
	if err := s.validateSessionRoutingLocked(); err != nil {
		return nil, err
	}
	u, err := url.Parse(address)
	if err != nil {
		return nil, errors.New("AI 代理入口地址无效")
	}
	conn, err := net.DialTimeout("tcp", u.Host, 500*time.Millisecond)
	if err != nil {
		return nil, errors.New("AI 代理入口不可达，已阻止会话启动；请在 AI 代理分流页重新应用配置")
	}
	_ = conn.Close()
	out := make([]string, 0, len(base)+8)
	for _, entry := range base {
		key, _, _ := strings.Cut(entry, "=")
		// 启用路径由本函数唯一重建 marker（先剔旧值再追加新值，D4）；代理键
		// 由启用路由整体接管（既有语义）。
		if !proxyKeys[strings.ToUpper(key)] && key != aiProxyEnvMarker {
			out = append(out, entry)
		}
	}
	for _, key := range []string{"HTTP_PROXY", "HTTPS_PROXY", "ALL_PROXY", "http_proxy", "https_proxy", "all_proxy"} {
		out = append(out, key+"="+address)
	}
	out = append(out, "NO_PROXY=localhost,127.0.0.1,::1", "no_proxy=localhost,127.0.0.1,::1")
	out = append(out, aiProxyEnvMarker+"=1")
	return out, nil
}

// PinProxyEnvironment re-anchors proxy variables after login-shell profiles.
// WSL sessions pass through unchanged in the pure planning phase: mirrored mode
// reaches Windows 127.0.0.1 directly, while NAT/unknown mode is bridged to a
// distro-local loopback listener inside (*Service).PrepareWSLLaunchSpec at PTY
// start time.
func PinProxyEnvironment(spec platform.ResolvedLaunchSpec) (platform.ResolvedLaunchSpec, error) {
	if !hasAIProxyEnvMarker(spec.Env.Variables) {
		return spec, nil
	}
	if spec.BootstrapMode == platform.BootstrapWSL {
		return spec, nil
	}
	if spec.Shell == nil || (spec.BootstrapMode != platform.BootstrapShellInline && spec.BootstrapMode != platform.BootstrapShellAttach) {
		return spec, nil
	}
	switch strings.ToLower(spec.Shell.Key) {
	case "bash", "zsh", "sh", "fish", "":
	default:
		return spec, nil
	}
	parts := []string{"env"}
	for _, entry := range spec.Env.Variables {
		key, _, _ := strings.Cut(entry, "=")
		if proxyKeys[strings.ToUpper(key)] {
			parts = append(parts, "'"+strings.ReplaceAll(entry, "'", `'\''`)+"'")
		}
	}
	spec.StartupCommand = strings.Join(parts, " ") + " " + spec.StartupCommand
	return spec, nil
}

var resolveWSLBridgeTargetURL = func(s *Service, providers []Provider) (string, error) {
	return s.proxyURLLocked(providers)
}

// PrepareWSLLaunchSpec prepares a WSL launch spec for AI proxy routing at PTY
// start time. Under WSL2 mirrored mode, Windows loopback is directly reachable
// and the spec passes through unchanged. Under NAT or unknown mode, CodeBox
// starts or reuses an on-demand per-distro loopback bridge and rewrites the
// proxy URL variables to point at the distro-local listener. Fails closed if
// the proxy service is unavailable or the bridge cannot start.
func (s *Service) PrepareWSLLaunchSpec(spec platform.ResolvedLaunchSpec, distro string) (platform.ResolvedLaunchSpec, error) {
	if spec.BootstrapMode != platform.BootstrapWSL || !hasAIProxyEnvMarker(spec.Env.Variables) {
		return spec, nil
	}
	if platform.WSLNetworkingMode(spec.Env.Variables) == "mirrored" {
		return spec, nil
	}
	providers := s.providers()
	s.mu.Lock()
	address, err := resolveWSLBridgeTargetURL(s, providers)
	bridges := s.wslBridges
	s.mu.Unlock()
	if err != nil {
		return spec, err
	}
	if address == "" {
		return spec, errors.New("AI 代理分流已停用，无法建立 WSL NAT 代理桥接")
	}
	u, err := url.Parse(address)
	if err != nil || u.Host == "" {
		return spec, errors.New("AI 代理入口地址无效")
	}
	if bridges == nil {
		bridges = newWSLBridgeManager(nil)
		s.mu.Lock()
		if s.wslBridges == nil {
			s.wslBridges = bridges
		} else {
			bridges = s.wslBridges
		}
		s.mu.Unlock()
	}
	distro = strings.TrimSpace(distro)
	if distro == "" {
		return spec, errors.New("未检测到可用的 WSL 发行版，无法建立 AI 代理分流桥接")
	}
	ctx, cancel := context.WithTimeout(context.Background(), bridgeStartupTimeout)
	defer cancel()
	bridgeURL, err := bridges.Ensure(ctx, distro, u.Host)
	if err != nil {
		return spec, fmt.Errorf(`无法建立 WSL NAT 代理桥接（%s）。请确认发行版内已安装 python3 或 node；或在 %%USERPROFILE%%\.wslconfig 的 [wsl2] 段设置 networkingMode=mirrored 后执行 wsl --shutdown 重启 WSL；或停用 AI 代理分流后启动 WSL 会话`, err.Error())
	}
	spec.Env.Variables = rewriteProxyEnvURL(spec.Env.Variables, bridgeURL)
	return spec, nil
}

// ProxyForRequest adapts the same routing to CodeBox's own model requests.
// It never changes http.DefaultTransport or the parent process environment.
func (s *Service) ProxyForRequest(req *http.Request) (*url.URL, error) {
	providers := s.providers()
	s.mu.Lock()
	defer s.mu.Unlock()
	address, err := s.proxyURLLocked(providers)
	if err != nil {
		return nil, err
	}
	if address == "" {
		return http.ProxyFromEnvironment(req)
	}
	host := strings.ToLower(req.URL.Hostname())
	ip := net.ParseIP(host)
	if host == "localhost" || ip != nil && ip.IsLoopback() {
		return nil, nil
	}
	return url.Parse(address)
}

// Session admission must not silently accept a saved but unapplied egress.
// It is separate from ProxyForRequest: existing local relays retain the
// active policy until the user applies the replacement.
func (s *Service) validateSessionRoutingLocked() error {
	if s.manager.Status().Revision != s.data.Revision {
		return errors.New("AI 代理配置已修改但尚未应用，已阻止会话启动；请先在 AI 代理分流页应用更改")
	}
	return validateSessionRules(s.active.Routing.Rules)
}

func validateSessionRules(rules []router.Rule) error {
	for i, a := range rules {
		if !a.Enabled {
			continue
		}
		for _, b := range rules[i+1:] {
			if !b.Enabled || (a.Mode == b.Mode && (a.Mode == "direct" || a.Node == b.Node)) {
				continue
			}
			for _, ad := range a.Domains {
				for _, bd := range b.Domains {
					if ad == bd || (net.ParseIP(ad) == nil && net.ParseIP(bd) == nil && (strings.HasSuffix(ad, "."+bd) || strings.HasSuffix(bd, "."+ad))) {
						return fmt.Errorf("规则 %q 与 %q 的域名重叠但指定了不同出口，无法保证各自出口；请消除冲突后重新应用", a.Name, b.Name)
					}
				}
			}
		}
	}
	return nil
}
