package main

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"net"
	"strings"
	"time"

	"amagi-codebox/internal/aiproxy"
	"amagi-codebox/internal/envcheck"
	"amagi-codebox/internal/sharedmarket"
)

// 只写固定分类和允许的结果字段。错误可能包含订阅 URL、凭据、命令输出等。
func operationFailure(err error) string {
	var network net.Error
	switch {
	case errors.Is(err, context.Canceled):
		return "操作已取消"
	case errors.Is(err, context.DeadlineExceeded):
		return "操作超时"
	case errors.Is(err, fs.ErrPermission):
		return "权限不足"
	case errors.Is(err, fs.ErrNotExist):
		return "找不到文件或目录"
	case errors.As(err, &network):
		if network.Timeout() {
			return "网络超时"
		}
		return "网络连接失败"
	}
	msg := strings.ToLower(err.Error())
	for _, rule := range []struct{ keyword, reason string }{
		{"未初始化", "服务未初始化"}, {"未就绪", "服务未就绪"}, {"未找到", "找不到所需资源"},
		{"密钥", "请检查提供商密钥"}, {"凭据", "请检查凭据配置"}, {"预设", "请检查预设配置"},
		{"冲突", "配置冲突"}, {"超时", "操作超时"}, {"timeout", "操作超时"}, {"wsl", "请检查 WSL 环境"},
	} {
		if strings.Contains(msg, rule.keyword) {
			return rule.reason
		}
	}
	return "请查看对应功能页的错误提示"
}

// defer 在进入操作时开始计时，返回时读取具名返回值。
func (a *App) traceOperation(source, action string, contextFields ...string) func(*error, any) {
	start := time.Now()
	return func(err *error, result any) {
		if a == nil || a.Log == nil {
			return
		}
		detail := fmt.Sprintf("耗时=%dms", time.Since(start).Milliseconds())
		if len(contextFields) > 0 {
			detail += " " + strings.Join(contextFields, " ")
		}
		if cause := recover(); cause != nil {
			a.Log.Error(source, action+"异常中断", detail)
			panic(cause)
		}
		if err != nil && *err != nil {
			a.Log.Error(source, action+"失败", detail+" · "+operationFailure(*err))
			return
		}
		log, suffix := a.Log.Info, "完成"
		switch r := result.(type) {
		case *string: // 仅会话启动返回的内部 ID
			detail += " id=" + *r
		case *aiproxy.State:
			detail += fmt.Sprintf(" enabled=%t pending=%t groups=%d issues=%d", r.Enabled, r.Pending, len(r.Groups), len(r.Issues))
			if len(r.Issues) > 0 || r.Error != "" {
				log, suffix = a.Log.Warn, "后存在异常"
			}
		case **envcheck.OverallStatus:
			if v := *r; v != nil {
				detail += fmt.Sprintf(" checks=%d issues=%d", len(v.Items), len(v.Issues))
				if !v.AllOK || len(v.Issues) > 0 {
					log, suffix = a.Log.Warn, "发现问题"
				}
			}
		case **envcheck.CheckStatus:
			if v := *r; v != nil {
				detail += fmt.Sprintf(" tool=%s installed=%t pathOK=%t", v.Tool, v.Installed, v.PATHOk)
				if !v.Installed || !v.PATHOk || v.Error != "" {
					log, suffix = a.Log.Warn, "发现问题"
				}
			}
		case **envcheck.FixActionResult:
			if v := *r; v != nil {
				detail += fmt.Sprintf(" changed=%t restart=%t", v.Changed, v.RequiresRestart)
				if !v.Success {
					log, suffix = a.Log.Error, "失败"
				}
			}
		case **envcheck.OperationState:
			if v := *r; v != nil {
				detail += fmt.Sprintf(" tool=%s status=%s", v.Tool, v.Status)
				if v.Status == envcheck.OperationStatusFailed || v.Status == envcheck.OperationStatusTimeout {
					log, suffix = a.Log.Error, "失败"
				}
			}
		case **sharedmarket.DeployReport:
			if v := *r; v != nil {
				detail += fmt.Sprintf(" deployed=%d skipped=%d", len(v.Deployed), len(v.Skipped))
			}
		case *sharedmarket.PluginUpdateReport:
			detail += fmt.Sprintf(" updated=%d retained=%d", len(r.UpdatedSkills), len(r.RetainedSkills))
			if len(r.RetainedSkills) > 0 {
				log, suffix = a.Log.Warn, "后有技能保留旧版"
			}
		case **sharedmarket.UninstallReport:
			if *r != nil {
				detail += fmt.Sprintf(" removed=%d", len((*r).Removed))
			}
		case *[]WSLConfigUnitOutcome:
			counts := map[string]int{}
			for _, unit := range *r {
				counts[unit.Outcome]++
			}
			ok := counts["applied"] + counts["fresh"]
			detail += fmt.Sprintf(" total=%d applied=%d fresh=%d blocked=%d failed=%d degraded=%d", len(*r), counts["applied"], counts["fresh"], counts["blocked"], counts["failed"], counts["warn-degraded"])
			switch {
			case len(*r) == 0:
				log, suffix = a.Log.Warn, "未执行，请检查发行版和选择范围"
			case counts["failed"] == len(*r):
				log, suffix = a.Log.Error, "失败"
			case ok < len(*r):
				log, suffix = a.Log.Warn, "存在未完成或降级项"
			}
		}
		log(source, action+suffix, detail)
	}
}

func (a *App) logToolOperation(op envcheck.OperationState) {
	if a.Log == nil || op.FinishedAt == nil {
		return
	}
	detail := fmt.Sprintf("tool=%s action=%s status=%s 耗时=%dms", op.Tool, op.Kind, op.Status, op.FinishedAt.Sub(op.StartedAt).Milliseconds())
	if op.Status != envcheck.OperationStatusSucceeded {
		a.Log.Error("envcheck", "工具操作失败", detail+" · "+operationFailure(errors.New(op.Error)))
		return
	}
	if op.Result != nil && op.Result.WSL != nil {
		detail += " wsl=" + op.Result.WSL.Status
		if op.Result.WSL.Status == envcheck.WSLSyncFailed {
			a.Log.Warn("envcheck", "本机操作成功，WSL 同步失败", detail)
			return
		}
	}
	a.Log.Info("envcheck", "工具操作完成", detail)
}

func logEngineField(name string) string {
	switch strings.ToLower(strings.TrimSpace(name)) {
	case "claude", "claudecode", "codex", "agy", "pi", "opencode":
		return "engine=" + strings.ToLower(strings.TrimSpace(name))
	}
	return "engine=unknown"
}
