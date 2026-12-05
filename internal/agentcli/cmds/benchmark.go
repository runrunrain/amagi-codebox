package cmds

import "amagi-codebox/internal/agentcli/spec"

func benchmarkCommands() []spec.Command {
	id := positional("id", "运行 UUID")
	commands := []spec.Command{
		newCommand("benchmark overview", "查看运行环境、官方题库、历史运行及自动发现的 Amagi 版本", spec.RiskRead, ""),
		newCommand("benchmark presets", "列出评测可选的模型预设及协议", spec.RiskRead, ""),
		newCommand("benchmark sync", "同步官方题库", spec.RiskMutate, ""),
		newCommand("benchmark install", "安装 Harbor 执行环境", spec.RiskExec, "INSTALL"),
		newCommand("benchmark update", "检查并安装候选 Harbor 版本", spec.RiskExec, "UPDATE"),
		newCommand("benchmark registry-mirror", "设置官方 Docker Hub 镜像的下载缓存，按源仓库摘要拉取", spec.RiskMutate, "", positional("host", "缓存主机名或 direct")),
		newCommand("benchmark container-proxy", "设置允许联网的评测容器的依赖代理，模型端点直连", spec.RiskMutate, "", positional("url", "容器可访问的地址或 direct")),
		newCommand("benchmark registry-proxy", "设置评测下载镜像的 HTTP(S) 代理，传 direct 清除", spec.RiskMutate, "", positional("url", "WSL 可访问的代理或 direct")),
		newCommand("benchmark start", "用 Provider Center 预设启动真实评测，返回运行 UUID", spec.RiskExec, "START", spec.Param{Name: "plan", Type: spec.TypeString, Stdin: true, Required: true, Desc: "评测计划 JSON 或 - 读 stdin。包含 mode、tasks、preset，可选 agents、agentPresets、revision、attempts、parallel、id"}),
		newCommand("benchmark detail", "读取逐题实时阶段、得分、测试项、答题耗时、token 与缓存用量、日志和 Harbor 汇总", spec.RiskRead, "", id),
		newCommand("benchmark rerun", "按历史题库、模型及源码版本重新启动评测", spec.RiskExec, "START", id, boolFlag("current", "使用当前执行器、适配器和模型预设，保留原题库、任务和 Amagi 提交")),
		newCommand("benchmark stop", "停止指定评测并保留已完成结果", spec.RiskExec, "STOP", id),
		newCommand("benchmark artifact", "读取试跑日志、官方判分输出或轨迹节选", spec.RiskRead, "", id, positional("job", "例如 amagi-1"), positional("trial", "detail 中的 trial"), positional("kind", "产物种类", "trial", "verifier", "trajectory")),
	}
	for i := range commands {
		commands[i].Timeout = 320
	}
	return commands
}
