package sharedmcp

//

import "strings"

// 引擎 ID 常量（状态库 Selected/Applied 的 key 域）。
const (
	engineIDClaude   = "claude"
	engineIDCodex    = "codex"
	engineIDOpenCode = "opencode"
	engineIDPi       = "pi"
)

// engineDisplayName 返回面向用户的引擎名。
func engineDisplayName(id string) string {
	switch id {
	case engineIDClaude:
		return "Claude"
	case engineIDCodex:
		return "Codex"
	case engineIDOpenCode:
		return "OpenCode"
	case engineIDPi:
		return "Pi"
	}
	return id
}

// engineIDsCSV 返回四个真实引擎的 ID 列表（错误文案用）。
func engineIDsCSV() string {
	return strings.Join([]string{engineIDClaude, engineIDCodex, engineIDOpenCode, engineIDPi}, "/")
}

// EngineMeta 是状态查询「每引擎」一行的元数据（支持面 / 目标路径 / 已托管
// 条目数）。
type EngineMeta struct {
	ID string `json:"id"`
	// Name 面向用户的引擎名。
	Name string `json:"name"`
	// Support 是支持面声明："ok"（可分发）| "excluded"（无 MCP 配置面，
	Support string `json:"support"`
	Detail string `json:"detail,omitempty"`
	TargetPath string `json:"targetPath,omitempty"`
	// ManagedCount 是当前由本应用托管（Applied）的条目数。
	ManagedCount int `json:"managedCount"`
}

// pathExposer 由写入器实现，暴露目标配置文件路径（仅用于展示）。
type pathExposer interface{ TargetPath() string }

func buildEnginesMeta(writers []EngineWriter, managedCounts map[string]int) []EngineMeta {
	out := make([]EngineMeta, 0, len(writers)+1)
	for _, w := range writers {
		meta := EngineMeta{ID: w.ID(), Name: engineDisplayName(w.ID()), Support: "ok", ManagedCount: managedCounts[w.ID()]}
		if pe, ok := w.(pathExposer); ok {
			meta.TargetPath = pe.TargetPath()
		}
		out = append(out, meta)
	}
	return out
}
