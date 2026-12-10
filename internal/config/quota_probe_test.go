package config

// quota_probe_test.go — 额度探测（额度查询与常显设计方案 §2/§4/§9）单测：
// GLM/DeepSeek httptest 三形态、Codex 本地 rollout fixture（多事件取最新、
// 大文件尾部截断、无文件 error 态）、家族判别表驱动、models.json 往返兼容。

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"
)

// quotaTestServer 可编程的额度假端点：path/status/body 三元组按序应答，
// authHeader 记录最近一次 Authorization 头（供鉴权形态断言）。
type quotaTestServer struct {
	mu         sync.Mutex
	path       string
	status     int
	body       string
	authHeader string
	calls      int
}

func (s *quotaTestServer) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc(s.path, func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		s.calls++
		s.authHeader = r.Header.Get("Authorization")
		status, body := s.status, s.body
		s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(status)
		_, _ = w.Write([]byte(body))
	})
	return mux
}

func newGLMTestServer(t *testing.T, status int, body string) (*quotaTestServer, *httptest.Server) {
	t.Helper()
	s := &quotaTestServer{path: "/api/monitor/usage/quota/limit", status: status, body: body}
	srv := httptest.NewServer(s.handler())
	t.Cleanup(srv.Close)
	return s, srv
}

// GLM 正向：code==200 信封 → ok；TIME_LIMIT 为主窗口（排在首位），其余
// 带 percentage/remaining 的条目为 secondary；数值字段字符串/数字混排宽松
// 解析；level trim；无数据条目（EMPTY）跳过；鉴权头无 Bearer 前缀。
func TestProbeGLMQuota_OK(t *testing.T) {
	body := `{"code":200,"msg":"success","data":{"level":" pro ",` +
		`"limits":[{"type":"OTHER","unit":"prompts","number":"120","usage":30,"percentage":31.5,"remaining":80},` +
		`{"type":"TIME_LIMIT","unit":"prompts","number":300,"usage":180,"currentValue":6,"percentage":62.0,"remaining":114},` +
		`{"type":"EMPTY","unit":"prompts"}]}}`
	s, srv := newGLMTestServer(t, http.StatusOK, body)

	entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "coding-plan-key", "glm")
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok (message=%q)", entry.Status, entry.Message)
	}
	if entry.Family != QuotaFamilyGLMBigmodel || entry.Source != QuotaSourceGLMAPI || entry.Provider != "glm" {
		t.Errorf("entry meta = family:%s source:%s provider:%s", entry.Family, entry.Source, entry.Provider)
	}
	if entry.Level != "pro" {
		t.Errorf("level = %q, want trimmed %q", entry.Level, "pro")
	}
	if len(entry.Windows) != 2 {
		t.Fatalf("windows = %+v, want 2 (primary + secondary)", entry.Windows)
	}
	// v1.3.81 新语义：primary 逃选 TOKENS_LIMIT 优先，无则首条可用条兑底
	//——本 fixture 无 TOKENS_LIMIT，首条 OTHER(31.5%) 为 primary，
	// TIME_LIMIT(62%) 归 secondary（label：unit="prompts" 非数值枚举 → 空，
	// 前端回退 kind 映射）。
	if w := entry.Windows[0]; w.Kind != QuotaWindowPrimary || w.UsedPercent != 31.5 || w.Remaining != 80 {
		t.Errorf("primary window = %+v, want first-available OTHER percentage=31.5 remaining=80", w)
	}
	if w := entry.Windows[1]; w.Kind != QuotaWindowSecondary || w.UsedPercent != 62.0 || w.Remaining != 114 {
		t.Errorf("secondary window = %+v, want TIME_LIMIT percentage=62 remaining=114", w)
	}
	if s.authHeader != "coding-plan-key" {
		t.Errorf("Authorization header = %q, want raw key without Bearer prefix", s.authHeader)
	}
	if entry.ProbedAt == "" {
		t.Error("ProbedAt must be set (RFC3339)")
	}
}

// GLM 无套餐：code!=200 或 msg 命中关键词 → no_plan。
func TestProbeGLMQuota_NoPlan(t *testing.T) {
	cases := []struct {
		name string
		body string
	}{
		{"code!=200", `{"code":404,"msg":"订阅不存在","success":false}`},
		{"msg 关键词-不存在coding plan", `{"code":200,"msg":"该 key 不存在coding plan 套餐","success":false}`},
		{"msg 关键词-没有资格", `{"code":200,"msg":"当前账号没有资格使用该接口"}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, srv := newGLMTestServer(t, http.StatusOK, tc.body)
			entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "k", "glm")
			if entry.Status != QuotaStatusNoPlan {
				t.Fatalf("status = %q, want no_plan (message=%q)", entry.Status, entry.Message)
			}
			if entry.Message == "" {
				t.Error("no_plan must carry msg 概要 in Message")
			}
		})
	}
}

// GLM 鉴权失败：HTTP 401/403 或信封 code==1001 → no_key。
func TestProbeGLMQuota_NoKey(t *testing.T) {
	t.Run("HTTP 401", func(t *testing.T) {
		_, srv := newGLMTestServer(t, http.StatusUnauthorized, `{"error":"unauthorized"}`)
		entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "bad", "glm")
		if entry.Status != QuotaStatusNoKey {
			t.Fatalf("status = %q, want no_key", entry.Status)
		}
	})
	t.Run("code=1001", func(t *testing.T) {
		_, srv := newGLMTestServer(t, http.StatusOK, `{"code":1001,"msg":"令牌无效","success":false}`)
		entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "bad", "glm")
		if entry.Status != QuotaStatusNoKey {
			t.Fatalf("status = %q, want no_key (message=%q)", entry.Status, entry.Message)
		}
		if !strings.Contains(entry.Message, "令牌无效") {
			t.Errorf("message = %q, want msg 概要", entry.Message)
		}
	})
}

// GLM 未决：网络/取消/解析失败 → error（不落 ok 缓存由 RecordProviderQuota 兜底）。
func TestProbeGLMQuota_Error(t *testing.T) {
	t.Run("ctx 取消", func(t *testing.T) {
		_, srv := newGLMTestServer(t, http.StatusOK, `{}`)
		ctx, cancel := context.WithCancel(context.Background())
		cancel()
		entry := ProbeGLMQuota(ctx, srv.Client(), srv.URL, "k", "glm")
		if entry.Status != QuotaStatusError {
			t.Fatalf("status = %q, want error", entry.Status)
		}
	})
	t.Run("响应体非 JSON", func(t *testing.T) {
		_, srv := newGLMTestServer(t, http.StatusOK, `<html>gateway error</html>`)
		entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "k", "glm")
		if entry.Status != QuotaStatusError {
			t.Fatalf("status = %q, want error", entry.Status)
		}
	})
	t.Run("信封 ok 但 limits 全空", func(t *testing.T) {
		_, srv := newGLMTestServer(t, http.StatusOK, `{"code":200,"msg":"ok","data":{"limits":[]}}`)
		entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "k", "glm")
		if entry.Status != QuotaStatusError {
			t.Fatalf("status = %q, want error (无可用限额数据不得记空 ok)", entry.Status)
		}
	})
}

// DeepSeek 正向：字符串数字 → float 余额；Bearer 头；is_available=false 标注。
func TestProbeDeepSeekQuota_OK(t *testing.T) {
	s := &quotaTestServer{path: "/user/balance", status: http.StatusOK,
		body: `{"is_available":true,"balance_infos":[{"total_balance":"128.50","granted_balance":"10.00","topped_up_balance":"118.50","currency":"CNY"}]}`}
	srv := httptest.NewServer(s.handler())
	defer srv.Close()

	entry := ProbeDeepSeekQuota(context.Background(), srv.Client(), srv.URL, "sk-ds", "deepseek")
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok", entry.Status)
	}
	if entry.Family != QuotaFamilyDeepSeek || entry.Source != QuotaSourceDeepSeekAPI {
		t.Errorf("entry meta = family:%s source:%s", entry.Family, entry.Source)
	}
	b := entry.Balance
	if b == nil {
		t.Fatal("balance must be set")
	}
	if b.Currency != "CNY" || b.Total != 128.5 || b.Granted != 10 || b.ToppedUp != 118.5 {
		t.Errorf("balance = %+v, want CNY 128.5/10/118.5", b)
	}
	if entry.Message != "" {
		t.Errorf("available account must not carry message, got %q", entry.Message)
	}
	if s.authHeader != "Bearer sk-ds" {
		t.Errorf("Authorization header = %q, want Bearer form", s.authHeader)
	}
}

// DeepSeek 401 → no_key；无 balance_infos → error；is_available=false → 标注。
func TestProbeDeepSeekQuota_SpecialStates(t *testing.T) {
	t.Run("HTTP 401", func(t *testing.T) {
		s := &quotaTestServer{path: "/user/balance", status: http.StatusUnauthorized, body: `{"error":"auth"}`}
		srv := httptest.NewServer(s.handler())
		defer srv.Close()
		entry := ProbeDeepSeekQuota(context.Background(), srv.Client(), srv.URL, "bad", "deepseek")
		if entry.Status != QuotaStatusNoKey {
			t.Fatalf("status = %q, want no_key", entry.Status)
		}
	})
	t.Run("空 balance_infos", func(t *testing.T) {
		s := &quotaTestServer{path: "/user/balance", status: http.StatusOK, body: `{"is_available":true,"balance_infos":[]}`}
		srv := httptest.NewServer(s.handler())
		defer srv.Close()
		entry := ProbeDeepSeekQuota(context.Background(), srv.Client(), srv.URL, "k", "deepseek")
		if entry.Status != QuotaStatusError {
			t.Fatalf("status = %q, want error", entry.Status)
		}
	})
	t.Run("is_available=false 标注", func(t *testing.T) {
		s := &quotaTestServer{path: "/user/balance", status: http.StatusOK,
			body: `{"is_available":false,"balance_infos":[{"total_balance":"1.00","granted_balance":"1.00","topped_up_balance":"0","currency":"CNY"}]}`}
		srv := httptest.NewServer(s.handler())
		defer srv.Close()
		entry := ProbeDeepSeekQuota(context.Background(), srv.Client(), srv.URL, "k", "deepseek")
		if entry.Status != QuotaStatusOK || entry.Balance == nil {
			t.Fatalf("status=%q balance=%v, want ok with balance", entry.Status, entry.Balance)
		}
		if entry.Message == "" {
			t.Error("is_available=false must be annotated in Message")
		}
	})
}

// codexRolloutLine 构造一条 token_count 事件行（rate_limits 字段宽松可缺）。
func codexRolloutLine(ts string, primaryPercent, secondaryPercent float64, planType string) string {
	return fmt.Sprintf(`{"timestamp":%q,"type":"event_msg","payload":{"type":"token_count",`+
		`"rate_limits":{"primary":{"used_percent":%v,"window_minutes":300,"resets_at":1758286980},`+
		`"secondary":{"used_percent":%v,"window_minutes":10080,"resets_at":1758891180},`+
		`"credits":{"has_credits":%t,"unlimited":false},"plan_type":%q}}}`,
		ts, primaryPercent, secondaryPercent, planType != "" && planType != "none", planType)
}

// writeCodexRollout 在 dir 下写一个 rollout jsonl 并设定 mtime。
func writeCodexRollout(t *testing.T, dir, name string, content string, mtime time.Time) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.Chtimes(path, mtime, mtime); err != nil {
		t.Fatal(err)
	}
	return path
}

// Codex 正向：windows=[primary,secondary]、Level=plan_type、ProbedAt=事件
// 时间戳、credits 概要进 Message。
func TestProbeCodexSubscriptionQuota_OK(t *testing.T) {
	root := t.TempDir()
	content := `{"timestamp":"2026-09-19T10:00:00Z","type":"session_meta","payload":{"cwd":"/w"}}` + "\n" +
		codexRolloutLine("2026-09-19T12:03:00Z", 47.2, 12.5, "goplus") + "\n"
	writeCodexRollout(t, root, "rollout-2026-09-19T12-00-00-abc.jsonl", content, time.Now())

	entry := ProbeCodexSubscriptionQuota(root)
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok (message=%q)", entry.Status, entry.Message)
	}
	if entry.Provider != "codex" || entry.Family != QuotaFamilyCodexSub || entry.Source != QuotaSourceCodexSessionFile {
		t.Errorf("entry meta = provider:%s family:%s source:%s", entry.Provider, entry.Family, entry.Source)
	}
	if entry.ProbedAt != "2026-09-19T12:03:00Z" {
		t.Errorf("ProbedAt = %q, want event timestamp", entry.ProbedAt)
	}
	if entry.Level != "goplus" {
		t.Errorf("level = %q, want plan_type goplus", entry.Level)
	}
	if len(entry.Windows) != 2 {
		t.Fatalf("windows = %+v, want primary+secondary", entry.Windows)
	}
	if w := entry.Windows[0]; w.Kind != QuotaWindowPrimary || w.UsedPercent != 47.2 || w.WindowMin != 300 || w.ResetsAt != 1758286980 {
		t.Errorf("primary window = %+v", w)
	}
	if w := entry.Windows[1]; w.Kind != QuotaWindowSecondary || w.UsedPercent != 12.5 || w.WindowMin != 10080 {
		t.Errorf("secondary window = %+v", w)
	}
	if entry.Message == "" {
		t.Error("credits 概要应进 Message")
	}
}

// Codex 多 token_count 取最新：单文件内倒序扫描命中最后一条；跨文件按
// mtime 先扫最新文件。
func TestProbeCodexSubscriptionQuota_NewestEventWins(t *testing.T) {
	root := t.TempDir()
	now := time.Now()
	// 旧文件（mtime 较旧）：更早的额度事件。
	writeCodexRollout(t, root, "rollout-old.jsonl",
		codexRolloutLine("2026-09-19T08:00:00Z", 90, 80, "lite")+"\n", now.Add(-2*time.Hour))
	// 新文件：两条 token_count，后者（12:03）应胜出。
	writeCodexRollout(t, root, "rollout-new.jsonl",
		codexRolloutLine("2026-09-19T11:00:00Z", 10, 20, "lite")+"\n"+
			codexRolloutLine("2026-09-19T12:03:00Z", 33.3, 44.4, "max")+"\n", now)

	entry := ProbeCodexSubscriptionQuota(root)
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok", entry.Status)
	}
	if entry.ProbedAt != "2026-09-19T12:03:00Z" {
		t.Errorf("ProbedAt = %q, want newest event 12:03", entry.ProbedAt)
	}
	if entry.Level != "max" || entry.Windows[0].UsedPercent != 33.3 || entry.Windows[1].UsedPercent != 44.4 {
		t.Errorf("entry = level:%s windows:%+v, want newest values", entry.Level, entry.Windows)
	}
}

// Codex 尾部截断：>256KB 的文件只读尾部（头部事件不可见）；最新文件无命中
// 时回退扫描旧文件。
func TestProbeCodexSubscriptionQuota_TailTruncationAndFallback(t *testing.T) {
	root := t.TempDir()
	now := time.Now()
	// 旧文件：尾部有一条可命中事件。
	oldContent := codexRolloutLine("2026-09-19T08:00:00Z", 90, 80, "lite") + "\n"
	writeCodexRollout(t, root, "rollout-old.jsonl", oldContent, now.Add(-2*time.Hour))
	// 新文件：头部（>256KB 之外）有 token_count，尾部全部是无关事件 → 该文件
	// 不得命中，探测回退到旧文件。
	var head strings.Builder
	head.WriteString(codexRolloutLine("2026-09-18T00:00:00Z", 1, 1, "ancient") + "\n")
	for head.Len() <= 300*1024 {
		head.WriteString(`{"timestamp":"2026-09-19T09:00:00Z","type":"event_msg","payload":{"type":"agent_message","message":"noise"}}` + "\n")
	}
	writeCodexRollout(t, root, "rollout-huge.jsonl", head.String(), now)

	entry := ProbeCodexSubscriptionQuota(root)
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok via fallback file (message=%q)", entry.Status, entry.Message)
	}
	if entry.ProbedAt != "2026-09-19T08:00:00Z" {
		t.Errorf("ProbedAt = %q, want fallback file event", entry.ProbedAt)
	}
}

// Codex 无数据：目录为空/根目录不存在 → error（未找到本地 codex 会话数据）。
func TestProbeCodexSubscriptionQuota_NoData(t *testing.T) {
	for name, root := range map[string]string{
		"空目录":    t.TempDir(),
		"根目录不存在": filepath.Join(t.TempDir(), "missing"),
		"根目录为空串": "",
	} {
		t.Run(name, func(t *testing.T) {
			entry := ProbeCodexSubscriptionQuota(root)
			if entry.Status != QuotaStatusError {
				t.Fatalf("status = %q, want error", entry.Status)
			}
			if !strings.Contains(entry.Message, "未找到本地 codex 会话数据") {
				t.Errorf("message = %q, want 未找到本地 codex 会话数据", entry.Message)
			}
		})
	}
}

// 家族判别表驱动：baseURL × family × origin。
func TestDetectQuotaFamily(t *testing.T) {
	tests := []struct {
		baseURL string
		family  string
		origin  string
	}{
		{"https://open.bigmodel.cn/api/paas/v4", QuotaFamilyGLMBigmodel, "https://open.bigmodel.cn"},
		{"https://bigmodel.cn", QuotaFamilyGLMBigmodel, "https://bigmodel.cn"},
		{"https://open.BIGMODEL.cn/api/paas/v4/", QuotaFamilyGLMBigmodel, "https://open.bigmodel.cn"},
		{"https://api.z.ai/api/anthropic", QuotaFamilyGLMZai, "https://api.z.ai"},
		{"https://api.z.ai/v1", QuotaFamilyGLMZai, "https://api.z.ai"},
		{"https://api.deepseek.com/v1", QuotaFamilyDeepSeek, "https://api.deepseek.com"},
		{"https://api.deepseek.com", QuotaFamilyDeepSeek, "https://api.deepseek.com"},
		{"https://opencode.ai/zen/go/v1", QuotaFamilyOpenCodeZen, "https://opencode.ai/zen/go/v1"},
		{"https://opencode.ai/zen/go", QuotaFamilyOpenCodeZen, "https://opencode.ai/zen/go/v1"},
		{"https://opencode.ai/zen/go/v1/chat/completions", QuotaFamilyOpenCodeZen, "https://opencode.ai/zen/go/v1"},
		{"https://opencode.ai/zen/go/v1/responses", QuotaFamilyOpenCodeZen, "https://opencode.ai/zen/go/v1"},
		{"https://OPENCODE.AI/zen/go/", QuotaFamilyOpenCodeZen, "https://opencode.ai/zen/go/v1"},
		{"https://openrouter.ai/api/v1", QuotaFamilyOpenRouter, "https://openrouter.ai/api/v1"},
		{"https://openrouter.ai/api/v1/chat/completions", QuotaFamilyOpenRouter, "https://openrouter.ai/api/v1"},
		{"https://openrouter.ai/", QuotaFamilyOpenRouter, "https://openrouter.ai/api/v1"},
		{"https://opencode.ai/models", "", ""},
		{"https://openrouter-ai.example.com", "", ""},
		// diting F-1 回归：内嵌官方域子串的中转/仿冒域不得误判（host 锚定）
		{"https://openrouter.aimirror.com", "", ""},
		{"https://opencode.ai.relay.cn/zen", "", ""},
		{"https://openrouter.ai.cdn.example.com/api/v1", "", ""},
		{"https://sub.bigmodel.cn.evil.tld", QuotaFamilyGLMBigmodel, "https://sub.bigmodel.cn.evil.tld"}, // 历史行为（GLM 子串匹配）follow-up 再收窄
		{"https://api.openai.com/v1", "", ""},
		{"https://sub.example.com", "", ""},
		{"", "", ""},
	}
	for _, tt := range tests {
		family, origin := DetectQuotaFamily(tt.baseURL)
		if family != tt.family || origin != tt.origin {
			t.Errorf("DetectQuotaFamily(%q) = (%q, %q), want (%q, %q)", tt.baseURL, family, origin, tt.family, tt.origin)
		}
	}
}

// ---- OpenCode Zen（GET {base}/usage，实证形态见
// agent-outputs/2026-09-22-quota-ext-zen-openrouter/design.md §2.1）----

func newZenTestServer(t *testing.T, status int, body string) (*quotaTestServer, *httptest.Server) {
	t.Helper()
	s := &quotaTestServer{path: "/usage", status: status, body: body}
	srv := httptest.NewServer(s.handler())
	t.Cleanup(srv.Close)
	return s, srv
}

// Zen ok：三窗口 Kind/Label/UsedPercent/ResetsAt（ISO→unix）全量断言 + Bearer 头形态。
func TestProbeOpenCodeZenQuota_OKThreeWindows(t *testing.T) {
	body := `{"usage":{
		"rolling":{"status":"ok","percent":42,"resetsAt":"2026-09-22T12:00:00Z"},
		"weekly":{"status":"ok","percent":7.5,"resetsAt":"2026-09-23T00:00:00Z"},
		"monthly":{"status":"rate-limited","percent":100,"resetsAt":"2026-10-01T00:00:00Z"}}}`
	s, srv := newZenTestServer(t, http.StatusOK, body)
	entry := ProbeOpenCodeZenQuota(context.Background(), srv.Client(), srv.URL, "sk-test", "opencode-go")
	if entry.Status != QuotaStatusOK || entry.Family != QuotaFamilyOpenCodeZen || entry.Source != QuotaSourceOpenCodeZenAPI {
		t.Fatalf("entry meta = (%q,%q,%q), want (ok,opencode-zen,opencode-zen-api)", entry.Status, entry.Family, entry.Source)
	}
	if s.authHeader != "Bearer sk-test" {
		t.Fatalf("Authorization = %q, want Bearer sk-test", s.authHeader)
	}
	if len(entry.Windows) != 3 {
		t.Fatalf("windows = %d, want 3", len(entry.Windows))
	}
	want := []struct {
		kind, label string
		percent     float64
		resetsAt    int64
	}{
		{QuotaWindowPrimary, "滚动", 42, time.Date(2026, 9, 22, 12, 0, 0, 0, time.UTC).Unix()},
		{QuotaWindowSecondary, "周", 7.5, time.Date(2026, 9, 23, 0, 0, 0, 0, time.UTC).Unix()},
		{QuotaWindowTertiary, "月", 100, time.Date(2026, 10, 1, 0, 0, 0, 0, time.UTC).Unix()},
	}
	for i, w := range want {
		got := entry.Windows[i]
		if got.Kind != w.kind || got.Label != w.label || got.UsedPercent != w.percent || got.ResetsAt != w.resetsAt {
			t.Errorf("windows[%d] = %+v, want %+v", i, got, w)
		}
	}
	if entry.Balance != nil {
		t.Error("zen entry must be window-typed without balance")
	}
}

// Zen percent 缺省的窗口跳过（不硬造）；坏 resetsAt 归 0。
func TestProbeOpenCodeZenQuota_SkipMissingWindows(t *testing.T) {
	body := `{"usage":{"rolling":{"status":"ok","percent":42,"resetsAt":"bad-time"},"weekly":{},"monthly":null}}`
	_, srv := newZenTestServer(t, http.StatusOK, body)
	entry := ProbeOpenCodeZenQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
	if entry.Status != QuotaStatusOK || len(entry.Windows) != 1 {
		t.Fatalf("status=%q windows=%d, want ok/1", entry.Status, len(entry.Windows))
	}
	if w := entry.Windows[0]; w.Kind != QuotaWindowPrimary || w.UsedPercent != 42 || w.ResetsAt != 0 {
		t.Errorf("window = %+v, want primary/42/resetsAt=0", w)
	}
}

// Zen 状态矩阵：401→no_key、403 EntitlementError→no_plan（透传服务端 message）、
// 500→error、坏 JSON→error、缺 usage→error。
func TestProbeOpenCodeZenQuota_StatusMatrix(t *testing.T) {
	cases := []struct {
		name      string
		status    int
		body      string
		want      string
		wantMsgIn string
	}{
		{"401 AuthError", 401, `{"type":"error","error":{"type":"AuthError","message":"Unauthorized"}}`, QuotaStatusNoKey, "Unauthorized"},
		{"403 EntitlementError", 403, `{"type":"error","error":{"type":"EntitlementError","message":"OpenCode Go subscription required."}}`, QuotaStatusNoPlan, "OpenCode Go subscription required."},
		{"500", 500, `oops`, QuotaStatusError, "HTTP 500"},
		{"200 坏 JSON", 200, `not-json`, QuotaStatusError, "响应解析失败"},
		{"200 缺 usage", 200, `{"usage":{}}`, QuotaStatusError, "缺少 usage"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			_, srv := newZenTestServer(t, tc.status, tc.body)
			entry := ProbeOpenCodeZenQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
			if entry.Status != tc.want {
				t.Fatalf("status = %q, want %q", entry.Status, tc.want)
			}
			if !strings.Contains(entry.Message, tc.wantMsgIn) {
				t.Errorf("message = %q, want contains %q", entry.Message, tc.wantMsgIn)
			}
		})
	}
}

// ---- OpenRouter（GET {base}/credits 主跳 + {base}/key 降级，实证形态见
// agent-outputs/2026-09-22-quota-ext-zen-openrouter/design.md §2.2）----

// openRouterTestServer 双路径假端点，记录各跳命中次数（验证降级只在必要时发生）。
type openRouterTestServer struct {
	mu            sync.Mutex
	creditsStatus int
	creditsBody   string
	keyStatus     int
	keyBody       string
	authHeader    string
	creditsCalls  int
	keyCalls      int
}

func (s *openRouterTestServer) handler() http.Handler {
	mux := http.NewServeMux()
	hit := func(code int, body string) (int, string) {
		return code, body
	}
	_ = hit
	mux.HandleFunc("/credits", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		s.creditsCalls++
		s.authHeader = r.Header.Get("Authorization")
		code, body := s.creditsStatus, s.creditsBody
		s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		_, _ = w.Write([]byte(body))
	})
	mux.HandleFunc("/key", func(w http.ResponseWriter, r *http.Request) {
		s.mu.Lock()
		s.keyCalls++
		s.authHeader = r.Header.Get("Authorization")
		code, body := s.keyStatus, s.keyBody
		s.mu.Unlock()
		w.Header().Set("Content-Type", "application/json")
		w.WriteHeader(code)
		_, _ = w.Write([]byte(body))
	})
	return mux
}

func newOpenRouterTestServer(t *testing.T, creditsStatus int, creditsBody string, keyStatus int, keyBody string) (*openRouterTestServer, *httptest.Server) {
	t.Helper()
	s := &openRouterTestServer{creditsStatus: creditsStatus, creditsBody: creditsBody, keyStatus: keyStatus, keyBody: keyBody}
	srv := httptest.NewServer(s.handler())
	t.Cleanup(srv.Close)
	return s, srv
}

// 主跳 /credits 两种形态（data 包裹/平铺）→ 余额映射（Total/Used/Remaining 差值）；
// 主跳 ok 不得降级打 /key。
func TestProbeOpenRouterQuota_CreditsPrimary(t *testing.T) {
	cases := []struct{ name, body string }{
		{"data 包裹", `{"data":{"total_credits":100.5,"total_usage":25.75}}`},
		{"平铺", `{"total_credits":100.5,"total_usage":25.75}`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s, srv := newOpenRouterTestServer(t, http.StatusOK, tc.body, http.StatusOK, `{}`)
			entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk-or", "openrouter")
			if entry.Status != QuotaStatusOK || entry.Family != QuotaFamilyOpenRouter || entry.Source != QuotaSourceOpenRouterAPI {
				t.Fatalf("entry meta = (%q,%q,%q)", entry.Status, entry.Family, entry.Source)
			}
			b := entry.Balance
			if b == nil || b.Currency != "USD" || b.Total != 100.5 || b.Used == nil || *b.Used != 25.75 || b.Remaining == nil || *b.Remaining != 74.75 {
				t.Fatalf("balance = %+v, want USD/100.5/25.75/74.75", b)
			}
			if entry.Message != "" {
				t.Errorf("primary hit must not carry口径 message, got %q", entry.Message)
			}
			s.mu.Lock()
			defer s.mu.Unlock()
			if s.keyCalls != 0 {
				t.Errorf("fallback /key must not be called on primary ok, got %d", s.keyCalls)
			}
		})
	}
}

// Remaining=0（真花光）指针不失踪。
func TestProbeOpenRouterQuota_RemainingZeroKept(t *testing.T) {
	_, srv := newOpenRouterTestServer(t, http.StatusOK, `{"total_credits":25.75,"total_usage":25.75}`, http.StatusOK, `{}`)
	entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
	if entry.Balance == nil || entry.Balance.Remaining == nil || *entry.Balance.Remaining != 0 {
		t.Fatalf("remaining must be present 0, got %+v", entry.Balance)
	}
}

// 降级 /key：limit_remaining 非 null → per-key 口径（Total=limit、Message 标注）；
// null → 仅 Used（Remaining 缺省，不硬造）。
func TestProbeOpenRouterQuota_KeyFallback(t *testing.T) {
	t.Run("per-key 上限口径", func(t *testing.T) {
		_, srv := newOpenRouterTestServer(t, http.StatusForbidden, `{"error":{}}`,
			http.StatusOK, `{"data":{"label":"k","limit":50,"limit_remaining":20,"usage":30}}`)
		entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
		if entry.Status != QuotaStatusOK {
			t.Fatalf("status = %q, want ok", entry.Status)
		}
		if !strings.Contains(entry.Message, "Key 额度上限口径") {
			t.Errorf("message = %q, want口径标注", entry.Message)
		}
		b := entry.Balance
		if b == nil || b.Total != 50 || b.Used == nil || *b.Used != 30 || b.Remaining == nil || *b.Remaining != 20 {
			t.Fatalf("balance = %+v, want 50/30/20", b)
		}
	})
	t.Run("无上限仅已用", func(t *testing.T) {
		_, srv := newOpenRouterTestServer(t, http.StatusInternalServerError, `oops`,
			http.StatusOK, `{"data":{"usage":30,"limit":null,"limit_remaining":null}}`)
		entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
		if entry.Status != QuotaStatusOK || entry.Balance == nil {
			t.Fatalf("entry = %+v, want ok with balance", entry)
		}
		if entry.Balance.Used == nil || *entry.Balance.Used != 30 || entry.Balance.Remaining != nil {
			t.Fatalf("balance = %+v, want used=30 without remaining", entry.Balance)
		}
	})
}

// 两跳均鉴权失败 → no_key；两跳均失败 → error（message 含两跳概要）；
// 200 但缺额度字段 → 降级直至 error。
func TestProbeOpenRouterQuota_FailureMatrix(t *testing.T) {
	t.Run("401+401 → no_key", func(t *testing.T) {
		_, srv := newOpenRouterTestServer(t, http.StatusUnauthorized, `{}`, http.StatusUnauthorized, `{}`)
		entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
		if entry.Status != QuotaStatusNoKey {
			t.Fatalf("status = %q, want no_key", entry.Status)
		}
	})
	t.Run("500+502 → error", func(t *testing.T) {
		_, srv := newOpenRouterTestServer(t, http.StatusInternalServerError, `oops`, http.StatusBadGateway, `oops`)
		entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
		if entry.Status != QuotaStatusError {
			t.Fatalf("status = %q, want error", entry.Status)
		}
		if !strings.Contains(entry.Message, "/credits") || !strings.Contains(entry.Message, "/key") {
			t.Errorf("message = %q, want both legs mentioned", entry.Message)
		}
	})
	t.Run("200 缺额度字段 → error", func(t *testing.T) {
		_, srv := newOpenRouterTestServer(t, http.StatusOK, `{"data":{}}`, http.StatusOK, `{"data":{}}`)
		entry := ProbeOpenRouterQuota(context.Background(), srv.Client(), srv.URL, "sk", "p")
		if entry.Status != QuotaStatusError {
			t.Fatalf("status = %q, want error", entry.Status)
		}
	})
}

// models.json 往返：旧文件无 provider_quota 字段加载不报错；记录后落盘含该
// 字段；重载可见；error 不覆盖已有 ok 缓存。
func TestProviderQuotaModelsJSONRoundTrip(t *testing.T) {
	dir := t.TempDir()
	// 旧版 JSON：无 provider_quota（也无常驻 modality_probe），加载必须安全。
	legacy := `{
  "models": {
    "glm": {"type": "openai", "base_url": "https://open.bigmodel.cn/api/paas/v4", "auth_key": "OPENAI_API_KEY"}
  },
  "agent_teams": {"enabled": false, "teammate_mode": ""},
  "version": "1.0"
}`
	if err := os.WriteFile(filepath.Join(dir, "models.json"), []byte(legacy), 0o600); err != nil {
		t.Fatal(err)
	}
	svc := NewConfigService(dir)
	if err := svc.Load(); err != nil {
		t.Fatalf("load legacy models.json: %v", err)
	}
	if got := len(svc.GetProviderQuotaCache()); got != 0 {
		t.Fatalf("legacy file must load with empty quota cache, got %d entries", got)
	}

	okEntry := ProviderQuotaEntry{
		Provider: "glm", Family: QuotaFamilyGLMBigmodel, Status: QuotaStatusOK,
		Level: "pro", Source: QuotaSourceGLMAPI, ProbedAt: "2026-09-19T12:03:00+08:00",
		Windows: []QuotaWindow{{Kind: QuotaWindowPrimary, UsedPercent: 62, Remaining: 114}},
	}
	if err := svc.RecordProviderQuota(okEntry); err != nil {
		t.Fatalf("RecordProviderQuota: %v", err)
	}
	raw, err := os.ReadFile(filepath.Join(dir, "models.json"))
	if err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(string(raw), `"provider_quota"`) {
		t.Error("saved models.json must contain provider_quota field")
	}

	// 新实例重载可见（深拷贝快照值等价）。
	svc2 := NewConfigService(dir)
	if err := svc2.Load(); err != nil {
		t.Fatalf("reload: %v", err)
	}
	cache := svc2.GetProviderQuotaCache()
	got, ok := cache["glm"]
	if !ok || got.Status != QuotaStatusOK || got.Level != "pro" || len(got.Windows) != 1 {
		t.Fatalf("reloaded entry = %+v ok=%v, want persisted ok entry", got, ok)
	}
	// 深拷贝隔离：改快照不影响内部缓存。
	got.Windows[0].UsedPercent = 999
	if again := svc2.GetProviderQuotaCache()["glm"]; again.Windows[0].UsedPercent != 62 {
		t.Error("GetProviderQuotaCache must deep-copy windows slice")
	}

	// 未决语义：error 不覆盖已有 ok。
	errEntry := ProviderQuotaEntry{Provider: "glm", Family: QuotaFamilyGLMBigmodel,
		Status: QuotaStatusError, Message: "请求失败", Source: QuotaSourceGLMAPI, ProbedAt: "2026-09-19T13:00:00+08:00"}
	if err := svc2.RecordProviderQuota(errEntry); err != nil {
		t.Fatalf("RecordProviderQuota error entry: %v", err)
	}
	if kept := svc2.GetProviderQuotaCache()["glm"]; kept.Status != QuotaStatusOK {
		t.Errorf("error must not overwrite cached ok, got status=%q", kept.Status)
	}
	// 首探直接落 error 允许（无既有 ok 时）。
	first := ProviderQuotaEntry{Provider: "deepseek", Family: QuotaFamilyDeepSeek,
		Status: QuotaStatusError, Message: "请求失败", Source: QuotaSourceDeepSeekAPI, ProbedAt: "2026-09-19T13:00:00+08:00"}
	if err := svc2.RecordProviderQuota(first); err != nil {
		t.Fatalf("RecordProviderQuota first error: %v", err)
	}
	if e := svc2.GetProviderQuotaCache()["deepseek"]; e.Status != QuotaStatusError {
		t.Errorf("first probe error must be cached, got %q", e.Status)
	}
	// 空 provider 名拒绝。
	if err := svc2.RecordProviderQuota(ProviderQuotaEntry{Provider: "  "}); err == nil {
		t.Error("empty provider name must be rejected")
	}
}

// Entry JSON 序列化冒烟：字段名是 models.json 缓存文件 API。
func TestProviderQuotaEntryJSON(t *testing.T) {
	entry := ProviderQuotaEntry{
		Provider: "glm", Family: QuotaFamilyGLMBigmodel, Status: QuotaStatusOK, Level: "pro",
		Windows: []QuotaWindow{{Kind: QuotaWindowPrimary, UsedPercent: 62, Remaining: 114, WindowMin: 300, ResetsAt: 1758286980}},
		Balance: nil,
		Source:  QuotaSourceGLMAPI, ProbedAt: "2026-09-19T12:03:00Z",
	}
	b, err := json.Marshal(entry)
	if err != nil {
		t.Fatal(err)
	}
	s := string(b)
	for _, key := range []string{`"provider":"glm"`, `"family":"glm-bigmodel"`, `"status":"ok"`, `"level":"pro"`, `"used_percent":62`, `"window_minutes":300`, `"resets_at":1758286980`, `"source":"glm-api"`, `"probed_at"`} {
		if !strings.Contains(s, key) {
			t.Errorf("entry json %s missing %s", s, key)
		}
	}
	// Balance 指针形态。
	bEntry := ProviderQuotaEntry{Provider: "deepseek", Family: QuotaFamilyDeepSeek, Status: QuotaStatusOK,
		Balance: &QuotaBalance{Currency: "CNY", Total: 128.5, Granted: 10, ToppedUp: 118.5},
		Source:  QuotaSourceDeepSeekAPI, ProbedAt: "2026-09-19T12:03:00Z"}
	b2, _ := json.Marshal(bEntry)
	for _, key := range []string{`"currency":"CNY"`, `"total":128.5`, `"granted":10`, `"topped_up":118.5`} {
		if !strings.Contains(string(b2), key) {
			t.Errorf("balance json %s missing %s", string(b2), key)
		}
	}
}

// Major-1 回归：GLM 家族标签按 origin 推导，不再硬编码 bigmodel——
// 否则 glm-zai provider 落盘条目标签错误，前端 z.ai 卡永不渲染。
func TestGlmFamilyForOrigin(t *testing.T) {
	cases := []struct {
		origin string
		want   string
	}{
		{"https://api.z.ai", QuotaFamilyGLMZai},
		{"https://api.z.ai/", QuotaFamilyGLMZai},
		{"https://bigmodel.cn", QuotaFamilyGLMBigmodel},
		{"https://open.bigmodel.cn", QuotaFamilyGLMBigmodel},
		// 非双域 origin（如 httptest 本地地址）：回退 bigmodel，
		// 与 DetectQuotaFamily 家族判别入口一致。
		{"http://127.0.0.1:58081", QuotaFamilyGLMBigmodel},
		{"", QuotaFamilyGLMBigmodel},
	}
	for _, c := range cases {
		if got := glmFamilyForOrigin(c.origin); got != c.want {
			t.Errorf("glmFamilyForOrigin(%q) = %q, want %q", c.origin, got, c.want)
		}
	}
}

// v1.3.81 回归：max 套餐真实响应（TIME_LIMIT=月 MCP + TOKENS_LIMIT=5h）
// 窗口语义不得错位——旧版把 MCP 月额当 5h、把 5h 当周。
func TestProbeGLMQuota_MaxPlanWindowSemantics(t *testing.T) {
	body := `{"code":200,"msg":"操作成功","data":{"level":"max",` +
		`"limits":[` +
		`{"type":"TIME_LIMIT","unit":5,"number":1,"usage":4000,"currentValue":290,"remaining":3710,` +
		`"percentage":7,"nextResetTime":1790015120997,` +
		`"usageDetails":[{"modelCode":"search-prime","usage":170},{"modelCode":"zread","usage":46}]},` +
		`{"type":"TOKENS_LIMIT","unit":3,"number":5,"percentage":3,"nextResetTime":1789879726323}]}}`
	_, srv := newGLMTestServer(t, http.StatusOK, body)
	entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "k", "glm")
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok (message=%q)", entry.Status, entry.Message)
	}
	if len(entry.Windows) != 2 {
		t.Fatalf("windows = %+v, want 2", entry.Windows)
	}
	// primary 必须是 TOKENS_LIMIT（5h 主额度），排在首位，label=5h
	p := entry.Windows[0]
	if p.Kind != QuotaWindowPrimary || p.Label != "5h" || p.UsedPercent != 3 {
		t.Errorf("primary = %+v, want TOKENS_LIMIT label=5h used=3%%", p)
	}
	if p.ResetsAt != 1789879726 { // 毫秒→秒
		t.Errorf("primary ResetsAt = %d, want 1789879726", p.ResetsAt)
	}
	// secondary 是 TIME_LIMIT（MCP 月额度），label=MCP·月，重置时间解析
	s2 := entry.Windows[1]
	if s2.Kind != QuotaWindowSecondary || s2.Label != "MCP·月" || s2.UsedPercent != 7 || s2.Remaining != 3710 {
		t.Errorf("secondary = %+v, want TIME_LIMIT label=MCP·月 used=7%% remaining=3710", s2)
	}
	if s2.ResetsAt != 1790015120 {
		t.Errorf("secondary ResetsAt = %d, want 1790015120", s2.ResetsAt)
	}
	if entry.Level != "max" {
		t.Errorf("level = %q, want max", entry.Level)
	}
}

// v1.3.77 线上回归：GLM 真实端点 limits[].unit 为数字形态（zcode 侧
// typeof unit=="number" 消费），旧 string 声明导致整包反序列化失败
// （json: cannot unmarshal number into ... limits.unit of type string）。
func TestProbeGLMQuota_UnitNumberForm(t *testing.T) {
	body := `{"code":200,"msg":"success","data":{"level":"pro",` +
		`"limits":[{"type":"TIME_LIMIT","unit":1,"number":300,"usage":180,"percentage":62.0,"remaining":114},` +
		`{"type":"WEEK","unit":null,"number":"120","usage":30,"percentage":31.5,"remaining":80},` +
		`{"type":"MIXED"}]}}`
	_, srv := newGLMTestServer(t, http.StatusOK, body)
	entry := ProbeGLMQuota(context.Background(), srv.Client(), srv.URL, "k", "glm")
	if entry.Status != QuotaStatusOK {
		t.Fatalf("status = %q, want ok (message=%q)", entry.Status, entry.Message)
	}
	if len(entry.Windows) != 2 {
		t.Fatalf("windows = %+v, want 2（数字/null 形态 unit 不阻断解析）", entry.Windows)
	}
	if w := entry.Windows[0]; w.Kind != QuotaWindowPrimary || w.UsedPercent != 62.0 {
		t.Errorf("primary = %+v, want percentage=62", w)
	}
}

// ---- Google AI Ultra（Pi 第三方订阅）测试 ----

func writePiUltraAuthJSON(t *testing.T, agentDir, content string, modTime time.Time) string {
	t.Helper()
	if err := os.MkdirAll(agentDir, 0o755); err != nil {
		t.Fatalf("mkdir agentDir: %v", err)
	}
	authPath := filepath.Join(agentDir, "auth.json")
	if err := os.WriteFile(authPath, []byte(content), 0o600); err != nil {
		t.Fatalf("write auth.json: %v", err)
	}
	if !modTime.IsZero() {
		if err := os.Chtimes(authPath, modTime, modTime); err != nil {
			t.Fatalf("chtimes auth.json: %v", err)
		}
	}
	return authPath
}

func writePiUltraSessionFile(t *testing.T, agentDir, relPath string, lines []string, modTime time.Time) string {
	t.Helper()
	full := filepath.Join(agentDir, "sessions", relPath)
	if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
		t.Fatalf("mkdir sessions: %v", err)
	}
	body := strings.Join(lines, "\n") + "\n"
	if err := os.WriteFile(full, []byte(body), 0o600); err != nil {
		t.Fatalf("write session jsonl: %v", err)
	}
	if !modTime.IsZero() {
		if err := os.Chtimes(full, modTime, modTime); err != nil {
			t.Fatalf("chtimes session jsonl: %v", err)
		}
	}
	return full
}

func TestHasGoogleAIUltraOAuth(t *testing.T) {
	if HasGoogleAIUltraOAuth("") {
		t.Error("empty agentDir must return false")
	}
	dir := t.TempDir()
	if HasGoogleAIUltraOAuth(dir) {
		t.Error("missing auth.json must return false")
	}
	writePiUltraAuthJSON(t, dir, `not-json`, time.Time{})
	if HasGoogleAIUltraOAuth(dir) {
		t.Error("malformed auth.json must return false")
	}
	writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"api_key","key":"k"}}`, time.Time{})
	if HasGoogleAIUltraOAuth(dir) {
		t.Error("non-oauth type must return false")
	}
	writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":""}}`, time.Time{})
	if HasGoogleAIUltraOAuth(dir) {
		t.Error("empty refresh must return false")
	}
	writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"","refresh":"ref"}}`, time.Time{})
	if HasGoogleAIUltraOAuth(dir) {
		t.Error("empty access must return false")
	}
	writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, time.Time{})
	if !HasGoogleAIUltraOAuth(dir) {
		t.Error("valid oauth entry must return true")
	}
}

func TestProbeGoogleAIUltraQuota_AuthStates(t *testing.T) {
	now := time.Date(2026, 12, 10, 15, 0, 0, 0, time.UTC)

	t.Run("missing auth.json -> no_key", func(t *testing.T) {
		entry := ProbeGoogleAIUltraQuota(t.TempDir(), now)
		if entry.Status != QuotaStatusNoKey {
			t.Fatalf("status = %q, want no_key", entry.Status)
		}
		if entry.Provider != GoogleAIUltraQuotaProviderName || entry.Family != QuotaFamilyGoogleAIUltra || entry.Source != QuotaSourcePiSessionFile {
			t.Errorf("meta = %+v", entry)
		}
		if !strings.Contains(entry.Message, "/login google-ai-ultra") {
			t.Errorf("message = %q, want login guidance", entry.Message)
		}
	})

	t.Run("invalid JSON -> error", func(t *testing.T) {
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{bad json`, now.Add(-time.Hour))
		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusError || entry.Message != googleAIUltraReadAuthErrMsg {
			t.Fatalf("entry = %+v, want error", entry)
		}
	})

	t.Run("non-oauth -> no_key", func(t *testing.T) {
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"api_key","access":"a","refresh":"b"}}`, now.Add(-time.Hour))
		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusNoKey {
			t.Fatalf("status = %q, want no_key", entry.Status)
		}
	})

	t.Run("logged in with no sessions -> ok zero usage and no fake windows", func(t *testing.T) {
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"secret-access-token","refresh":"secret-refresh-token","dpopKey":{"d":"secret-dpop"}}}`, now.Add(-time.Hour))
		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusOK || entry.Level != "Ultra" {
			t.Fatalf("entry = %+v, want ok/Ultra", entry)
		}
		if len(entry.Windows) != 0 {
			t.Fatalf("windows = %+v, must not fabricate percentage windows", entry.Windows)
		}
		if entry.TokenUsage == nil || entry.TokenUsage.TotalTokens != 0 || entry.TokenUsage.Requests != 0 || entry.TokenUsage.PeriodLabel != "本月" {
			t.Fatalf("token_usage = %+v, want zero monthly usage", entry.TokenUsage)
		}
		raw, _ := json.Marshal(entry)
		for _, secret := range []string{"secret-access-token", "secret-refresh-token", "secret-dpop"} {
			if strings.Contains(string(raw), secret) {
				t.Fatalf("entry leaked credential %q", secret)
			}
		}
	})
}

func TestProbeGoogleAIUltraQuota_MonthlyAggregationDedupAndLongLines(t *testing.T) {
	now := time.Date(2026, 12, 10, 15, 0, 0, 0, time.UTC)
	dir := t.TempDir()
	writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, now.Add(-48*time.Hour))

	// 构造 >128KB 的超长 toolResult 行（含/不含关键字），验证流式 ReadBytes 不断行。
	hugePayload := strings.Repeat("x", 150*1024)
	hugeLine := fmt.Sprintf(`{"type":"message","id":"big1","timestamp":"2026-12-05T10:00:00Z","message":{"role":"toolResult","content":"%s"}}`, hugePayload)
	hugeMentionLine := fmt.Sprintf(`{"type":"message","id":"big2","timestamp":"2026-12-05T10:01:00Z","message":{"role":"user","content":"google-ai-ultra %s"}}`, hugePayload)

	// 上月记录（11 月末）：即使落在新修改文件中也应按月起点过滤。
	prevMonthLine := `{"type":"message","id":"prev1","timestamp":"2026-11-30T23:59:59Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"input":900,"output":100,"totalTokens":1000}}}`
	// 本月跨模型记录：Hydrogen（有 totalTokens）+ Neon（无 totalTokens 由分量兜底）+ Carbon（其他 provider 应忽略）
	turn1 := `{"type":"message","id":"t1","timestamp":"2026-12-02T08:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"input":1000,"output":250,"cacheRead":400,"totalTokens":1650}}}`
	turn2 := `{"type":"message","id":"t2","timestamp":"2026-12-03T09:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-neon","stopReason":"toolUse","usage":{"input":500,"output":200,"cacheRead":100,"cacheWrite":50}}}`
	otherProvider := `{"type":"message","id":"o1","timestamp":"2026-12-04T09:00:00Z","message":{"role":"assistant","provider":"openai-codex","model":"gpt-5","stopReason":"stop","usage":{"input":9999,"output":9999,"totalTokens":19998}}}`
	// error 行带部分消耗 token：计入 token 但不增 requests
	errorWithTokens := `{"type":"message","id":"e1","timestamp":"2026-12-04T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-carbon","stopReason":"error","errorMessage":"ECONNRESET","usage":{"input":100,"output":20,"totalTokens":120}}}`

	writePiUltraSessionFile(t, dir, "proj-a/s1.jsonl", []string{
		`{"type":"session","id":"s1"}`,
		hugeLine,
		hugeMentionLine,
		prevMonthLine,
		turn1,
		turn2,
		otherProvider,
		errorWithTokens,
	}, now.Add(-time.Hour))

	// Fork 会话：原样复制 turn1 + 新增 turn3（Carbon）
	turn3 := `{"type":"message","id":"t3","timestamp":"2026-12-09T12:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-carbon","stopReason":"stop","usage":{"input":300,"output":100,"cacheRead":50,"totalTokens":450}}}`
	writePiUltraSessionFile(t, dir, "proj-a/s1-fork.jsonl", []string{
		`{"type":"session","id":"s1-fork","parentSession":"s1.jsonl"}`,
		turn1, // 重复条目，必须去重
		turn3,
	}, now.Add(-30*time.Minute))

	// 陈旧文件（mtime 早于 35 天滚动回看窗口）：按性能裁剪直接跳过。
	staleLine := `{"type":"message","id":"old1","timestamp":"2026-12-05T00:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"totalTokens":99999}}}`
	writePiUltraSessionFile(t, dir, "proj-old/old.jsonl", []string{staleLine}, time.Date(2026, 10, 15, 0, 0, 0, 0, time.UTC))

	entry := ProbeGoogleAIUltraQuota(dir, now)
	if entry.Status != QuotaStatusOK || entry.Level != "Ultra" {
		t.Fatalf("entry = %+v, want ok/Ultra", entry)
	}
	if len(entry.Windows) != 0 {
		t.Fatalf("windows = %+v, want empty in normal state", entry.Windows)
	}
	u := entry.TokenUsage
	if u == nil {
		t.Fatal("TokenUsage must not be nil")
	}
	// total: 1650 (t1) + 850 (t2) + 120 (e1) + 450 (t3) = 3070
	// input: 1000 + 500 + 100 + 300 = 1900
	// output: 250 + 200 + 20 + 100 = 570
	// cacheRead: 400 + 100 + 0 + 50 = 550
	// requests: 3 (t1, t2, t3; e1 不计入 requests)
	if u.TotalTokens != 3070 || u.InputTokens != 1900 || u.OutputTokens != 570 || u.CacheReadTokens != 550 || u.Requests != 3 {
		t.Fatalf("TokenUsage = %+v, want total=3070 in=1900 out=570 cacheRead=550 req=3", u)
	}
}

func TestProbeGoogleAIUltraQuota_ExhaustedRecoveryAndFalsePositives(t *testing.T) {
	errAt := time.Date(2026, 12, 10, 10, 0, 0, 0, time.UTC)
	now := errAt.Add(time.Hour)

	t.Run("429 monthly exhausted with Resets in 12d 4h", func(t *testing.T) {
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, errAt.Add(-24*time.Hour))
		writePiUltraSessionFile(t, dir, "s/s1.jsonl", []string{
			`{"type":"message","id":"ok1","timestamp":"2026-12-10T09:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"input":500,"output":100,"totalTokens":600}}}`,
			`{"type":"message","id":"ex1","timestamp":"2026-12-10T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"Monthly Google AI Ultra allowance reached. Resets in 12d 4h."}}`,
		}, now)

		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusOK || entry.Level != "Ultra" || entry.Message != googleAIUltraExhaustedMsg {
			t.Fatalf("entry = %+v, want exhausted ok/Ultra", entry)
		}
		if len(entry.Windows) != 1 {
			t.Fatalf("windows = %+v, want 1", entry.Windows)
		}
		wantReset := errAt.Add(12*24*time.Hour + 4*time.Hour).Unix()
		w := entry.Windows[0]
		if w.Kind != QuotaWindowPrimary || w.Label != "月" || w.UsedPercent != 100 || w.ResetsAt != wantReset {
			t.Errorf("window = %+v, want primary/月/100%%/resetsAt=%d", w, wantReset)
		}
		if entry.TokenUsage == nil || entry.TokenUsage.TotalTokens != 600 || entry.TokenUsage.Requests != 1 {
			t.Errorf("token_usage = %+v, want total=600 req=1", entry.TokenUsage)
		}

		// 重置时刻已过 → 自动恢复正常态
		afterReset := time.Unix(wantReset+60, 0).UTC()
		recovered := ProbeGoogleAIUltraQuota(dir, afterReset)
		if len(recovered.Windows) != 0 || recovered.Message != googleAIUltraSharedPoolMsg {
			t.Errorf("after reset = %+v, want recovered normal state", recovered)
		}
	})

	t.Run("later success after exhaustion recovers normal state", func(t *testing.T) {
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, errAt.Add(-24*time.Hour))
		writePiUltraSessionFile(t, dir, "s/s1.jsonl", []string{
			`{"type":"message","id":"ex1","timestamp":"2026-12-10T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"Monthly Google AI Ultra allowance reached. Resets in 12d 4h."}}`,
			`{"type":"message","id":"ok2","timestamp":"2026-12-10T10:30:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"totalTokens":200}}}`,
		}, now)

		entry := ProbeGoogleAIUltraQuota(dir, now)
		if len(entry.Windows) != 0 || entry.Message != googleAIUltraSharedPoolMsg {
			t.Fatalf("entry = %+v, want normal state after subsequent success", entry)
		}
	})

	t.Run("transient 429 / zero-limit 429 / ECONNRESET / 400 region must NOT be misclassified", func(t *testing.T) {
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, errAt.Add(-24*time.Hour))
		writePiUltraSessionFile(t, dir, "s/s1.jsonl", []string{
			`{"type":"message","id":"b1","timestamp":"2026-12-10T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"429 Too Many Requests: short-term burst rate limit, retry in 30 seconds"}}`,
			`{"type":"message","id":"b2","timestamp":"2026-12-10T10:01:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"read tcp: ECONNRESET"}}`,
			`{"type":"message","id":"b3","timestamp":"2026-12-10T10:02:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"400 This API is not available in your current location"}}`,
			`{"type":"message","id":"b4","timestamp":"2026-12-10T10:03:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-carbon","stopReason":"error","errorMessage":"429 rate limit exceeded for model gemini-4-carbon (limit: 0 tokens per month) gemini-4-carbon is not available on the Google AI Ultra plan. Choose another model."}}`,
			`{"type":"message","id":"b5","timestamp":"2026-12-10T10:04:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-carbon","stopReason":"error","errorMessage":"429 Please upgrade your tier"}}`,
		}, now)

		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusOK || len(entry.Windows) != 0 {
			t.Fatalf("transient or zero-limit errors misclassified: %+v", entry)
		}
	})

	t.Run("cross-month active 429 cooldown is preserved while previous-month tokens are excluded", func(t *testing.T) {
		// 11 月 20 日触发 429（Resets in 20d -> 12 月 10 日重置），文件 mtime 停留在 11 月 20 日；
		// 12 月 2 日打开 CodeBox 时仍应识别到跨月冷却期，且本月 Token 统计为 0（不混入 11 月用量）。
		novErrAt := time.Date(2026, 11, 20, 10, 0, 0, 0, time.UTC)
		decNow := time.Date(2026, 12, 2, 10, 0, 0, 0, time.UTC)
		dir := t.TempDir()
		writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, novErrAt.Add(-time.Hour))
		writePiUltraSessionFile(t, dir, "s/nov.jsonl", []string{
			`{"type":"message","id":"nov1","timestamp":"2026-11-20T09:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"totalTokens":9000}}}`,
			`{"type":"message","id":"nov2","timestamp":"2026-11-20T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"429 Monthly Google AI Ultra allowance reached (resets in 20d 0h)."}}`,
		}, novErrAt)

		entry := ProbeGoogleAIUltraQuota(dir, decNow)
		if entry.Status != QuotaStatusOK || len(entry.Windows) != 1 || entry.Windows[0].UsedPercent != 100 {
			t.Fatalf("cross-month cooldown lost: %+v", entry)
		}
		if entry.Windows[0].ResetsAt != novErrAt.Add(20*24*time.Hour).Unix() {
			t.Errorf("resetsAt = %d, want %d", entry.Windows[0].ResetsAt, novErrAt.Add(20*24*time.Hour).Unix())
		}
		if entry.TokenUsage == nil || entry.TokenUsage.TotalTokens != 0 || entry.TokenUsage.Requests != 0 {
			t.Errorf("december token_usage included november tokens: %+v", entry.TokenUsage)
		}
	})
}

func TestParseGoogleAIUltraResetDuration(t *testing.T) {
	cases := []struct {
		msg  string
		want time.Duration
	}{
		{"Monthly Google AI Ultra allowance reached. Resets in 12d 4h.", 12*24*time.Hour + 4*time.Hour},
		{"Resets in 5h 18m", 5*time.Hour + 18*time.Minute},
		{"Resets in 7m", 7 * time.Minute},
		{"Allowance refreshes in 12 days, 4 hours.", 12*24*time.Hour + 4*time.Hour},
		{"Please retry in 2 hours and 30 minutes", 2*time.Hour + 30*time.Minute},
		{"Quota reached. Retry-After: 3600 seconds", 3600 * time.Second},
		{"Short burst Retry-After: 60 seconds", 0},
		{"429 Please retry in 30 seconds. Monthly Google AI Ultra allowance reached. Resets in 12d 4h.", 12*24*time.Hour + 4*time.Hour},
		{"429 Too Many Requests, retry in 30 seconds", 0},
	}
	for _, tc := range cases {
		if got := parseGoogleAIUltraResetDuration(tc.msg); got != tc.want {
			t.Errorf("parseGoogleAIUltraResetDuration(%q) = %v, want %v", tc.msg, got, tc.want)
		}
	}
}

func TestProbeGoogleAIUltraQuota_NoPlanAndAuthExpired(t *testing.T) {
	errAt := time.Date(2026, 12, 10, 10, 0, 0, 0, time.UTC)
	now := errAt.Add(time.Hour)

	t.Run("402/403 no eligible plan -> no_plan, cleared by re-login or success", func(t *testing.T) {
		dir := t.TempDir()
		authPath := writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, errAt.Add(-time.Hour))
		writePiUltraSessionFile(t, dir, "s/s1.jsonl", []string{
			`{"type":"message","id":"np1","timestamp":"2026-12-10T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"Your Google account does not have an eligible Google AI Ultra plan."}}`,
		}, now)

		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusNoPlan || entry.Message != googleAIUltraNoPlanMsg {
			t.Fatalf("entry = %+v, want no_plan", entry)
		}

		// 重登更新 auth.json mtime（晚于错误时间）→ 解除 no_plan
		reloginAt := errAt.Add(30 * time.Minute)
		if err := os.Chtimes(authPath, reloginAt, reloginAt); err != nil {
			t.Fatal(err)
		}
		cleared := ProbeGoogleAIUltraQuota(dir, now)
		if cleared.Status != QuotaStatusOK {
			t.Fatalf("after relogin status = %q, want ok", cleared.Status)
		}

		// 回退 auth.json mtime，但追加更晚的成功请求 → 同样解除 no_plan
		if err := os.Chtimes(authPath, errAt.Add(-time.Hour), errAt.Add(-time.Hour)); err != nil {
			t.Fatal(err)
		}
		writePiUltraSessionFile(t, dir, "s/s2.jsonl", []string{
			`{"type":"message","id":"ok1","timestamp":"2026-12-10T10:15:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"stop","usage":{"totalTokens":100}}}`,
		}, now)
		clearedBySuccess := ProbeGoogleAIUltraQuota(dir, now)
		if clearedBySuccess.Status != QuotaStatusOK {
			t.Fatalf("after later success status = %q, want ok", clearedBySuccess.Status)
		}
	})

	t.Run("401 / 7-day auth expired -> no_key, cleared by re-login", func(t *testing.T) {
		dir := t.TempDir()
		authPath := writePiUltraAuthJSON(t, dir, `{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref"}}`, errAt.Add(-time.Hour))
		writePiUltraSessionFile(t, dir, "s/s1.jsonl", []string{
			`{"type":"message","id":"ae1","timestamp":"2026-12-10T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"Your Google AI Ultra plan sign-in is no longer valid. Run /login to sign in again."}}`,
		}, now)

		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusNoKey || entry.Message != googleAIUltraAuthExpiredMsg {
			t.Fatalf("entry = %+v, want no_key auth expired", entry)
		}

		reloginAt := errAt.Add(15 * time.Minute)
		if err := os.Chtimes(authPath, reloginAt, reloginAt); err != nil {
			t.Fatal(err)
		}
		cleared := ProbeGoogleAIUltraQuota(dir, now)
		if cleared.Status != QuotaStatusOK {
			t.Fatalf("after relogin status = %q, want ok", cleared.Status)
		}
	})

	t.Run("other provider refreshing shared auth.json mtime does not clear google-ai-ultra expired state when expires is stale", func(t *testing.T) {
		dir := t.TempDir()
		// google-ai-ultra token 签发于 errAt - 2h（expires = errAt - 1h），但其他 provider 在 errAt + 20m 刷新了 auth.json 的文件 mtime。
		staleExpiresMS := errAt.Add(-time.Hour).UnixMilli()
		authJSON := fmt.Sprintf(`{"google-ai-ultra":{"type":"oauth","access":"tok","refresh":"ref","expires":%d},"openai-codex":{"type":"oauth","access":"c","refresh":"r"}}`, staleExpiresMS)
		writePiUltraAuthJSON(t, dir, authJSON, errAt.Add(20*time.Minute))
		writePiUltraSessionFile(t, dir, "s/s1.jsonl", []string{
			`{"type":"message","id":"ae2","timestamp":"2026-12-10T10:00:00Z","message":{"role":"assistant","provider":"google-ai-ultra","model":"gemini-4-hydrogen","stopReason":"error","errorMessage":"Your Google AI Ultra plan sign-in is no longer valid. Run /login to sign in again."}}`,
		}, now)

		entry := ProbeGoogleAIUltraQuota(dir, now)
		if entry.Status != QuotaStatusNoKey || entry.Message != googleAIUltraAuthExpiredMsg {
			t.Fatalf("shared auth.json mtime falsely cleared expired state: %+v", entry)
		}

		// google-ai-ultra 自身重新签发（expires = errAt + 90m -> issuedAt = errAt + 30m > errAt）→ 正常清除
		freshExpiresMS := errAt.Add(90 * time.Minute).UnixMilli()
		freshJSON := fmt.Sprintf(`{"google-ai-ultra":{"type":"oauth","access":"tok2","refresh":"ref2","expires":%d}}`, freshExpiresMS)
		writePiUltraAuthJSON(t, dir, freshJSON, errAt.Add(30*time.Minute))
		recovered := ProbeGoogleAIUltraQuota(dir, now)
		if recovered.Status != QuotaStatusOK {
			t.Fatalf("fresh google-ai-ultra expires should clear expired state, got %+v", recovered)
		}
	})
}

func TestCloneProviderQuotaEntry_TokenUsageDeepCopy(t *testing.T) {
	orig := ProviderQuotaEntry{
		Provider: GoogleAIUltraQuotaProviderName,
		Family:   QuotaFamilyGoogleAIUltra,
		Status:   QuotaStatusOK,
		TokenUsage: &QuotaTokenUsage{
			PeriodLabel:     "本月",
			TotalTokens:     12345,
			InputTokens:     10000,
			OutputTokens:    2345,
			CacheReadTokens: 5000,
			Requests:        7,
		},
	}
	cloned := cloneProviderQuotaEntry(orig)
	if cloned.TokenUsage == nil || cloned.TokenUsage == orig.TokenUsage {
		t.Fatal("TokenUsage must be deep-copied to a distinct pointer")
	}
	cloned.TokenUsage.TotalTokens = 999
	cloned.TokenUsage.Requests = 99
	if orig.TokenUsage.TotalTokens != 12345 || orig.TokenUsage.Requests != 7 {
		t.Fatalf("mutating clone affected original: %+v", orig.TokenUsage)
	}
}
