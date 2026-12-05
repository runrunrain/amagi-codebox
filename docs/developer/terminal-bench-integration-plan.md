# Terminal-Bench 桌面评测页

设计提案 · 2026-12-05

在 CodeBox 桌面侧栏增加「Terminal-Bench」。用户在启动页选择官方题集、Agent 和现有模型预设，点击运行后直接进入详情页。Harbor 在本机执行任务，按题集自带的 verifier 判分。用户可以边跑边看每道题，次日重新打开同一份结果，也可以用相同配置复测旧版 Amagi。

## 页面与操作

| 位置 | 用户看到什么 | 操作与反馈 |
|---|---|---|
| 启动页 `/benchmarks/terminal` | 本机环境、Harbor 版本、题集版本及上次同步时间。首次默认一题、一次、并发一 | 选参考解 Oracle、原生 pi、amagi-pi 或两者对照。Oracle 隐去模型配置。对照共用题目、模型、推理设置和运行限制 |
| 启动配置 | 官方题目清单、所选题目的环境要求、服务商预设、模型、重复次数和并发数。Amagi 另选待测源码版本 | 开始前列出任务数 × 重复次数 × Agent 数。例如 10 题、每题 3 次、两个 Agent 共 60 次试跑。零匹配和当前后端无法运行的题目在启动前列出原因，可重新选题 |
| 详情页 `/benchmarks/terminal/runs/:runId` | 顶部显示实际结束数 / 计划数、运行中数量、异常数与耗时。下方每行是某 Agent 在某题上的一次尝试 | 展开行查看已观测阶段、最近日志、verifier 输出、原始 reward 和可用轨迹。可切换页面、返回现场或停止整批 |
| 结束与历史 | 详情页原位切换为结果，启动页保留历史入口。显示官方汇总指标、错误、耗时和可用的成本数据 | 可查看原始产物、按原配置再跑。对照模式按同题同次展开，列出各自得分和用量。每次复跑生成独立记录 |

本地试跑在标题下展示题集版本、选题范围和重复次数，例如「Terminal-Bench 2 · 10/89 题 · 每题 3 次 · 本机评测」。这样截取结果页时也能知道成绩的适用范围。

## 与 CodeBox 的接点

- **桌面界面**沿用 Vue Router 子路由和现有侧栏导航。页面通过 Pinia 保留选题和订阅状态，打开详情时按 `runId` 获取后端快照。首版目标为 Windows 本机 WSL2 + Docker。切换远端主机时明确显示执行目标，首版仅在本机范围提供启动入口。[路由](../../frontend/src/router/index.ts) · [桌面侧栏](../../frontend/src/components/layout/SidebarNormal.vue)
- **Go 后端**建议新增 `internal/benchmark` 管理目录缓存、运行计划、生命周期和结果索引。根目录的 `app_benchmark.go` 提供窄接口，沿用现有 App facade 与桌面控制权限。启动前复用 WSL 目标解析和 Docker 健康检查，并实际探测该发行版里的 Harbor、Docker 和模型端点可达性。环境修复操作从已有环境检查入口发起。[绑定边界](../../bind_list.go) · [WSL 目标](../../internal/platform/wsl_target.go) · [Docker 检查](../../internal/dockerwsl/service.go)
- **官方执行器**在所选 WSL 发行版的隔离 Python 环境中安装指定发行版的 Harbor。后端生成该版支持的 JobConfig，使用参数数组调用 CLI。首版以单题 Oracle 验证参考解、容器与 verifier，再启动模型评测。控制台文本用于诊断，记分读取 Harbor 原始结果。[Harbor CLI](https://github.com/harbor-framework/harbor/blob/main/src/harbor/cli/jobs.py) · [官方题库](https://hub.harborframework.com/)
- **Agent 与凭据**沿用 CodeBox 服务商预设选择。后端按预设取所需凭据，限定传入对应 Agent 进程，配置快照只存预设标识、模型、API 格式及脱敏端点。原生 pi 使用 Harbor 内置适配器。amagi-pi 复用同一适配器，在沙箱安装固定的 pi 和选定的 Amagi 源码包，校验包摘要、Node 版本与扩展加载指纹。对照默认使用 Amagi 的 inherit 配置，记录所有实际参与的模型。自定义端点需验证 Leader 和子进程都能使用沙箱内的配置，特别是指向本机代理的地址。[上游 pi 适配器](https://github.com/harbor-framework/harbor/blob/main/src/harbor/agents/installed/pi.py)

## 启动、实时进度与恢复

1. **启动一次。** 前端提交选项与一次性请求 ID。后端解析题目清单和资源要求，把版本、题目摘要、模型和重复次数冻结成运行清单，分配 `runId` 并持久化后再启动。相同请求 ID 返回原运行。对照模式下一个运行关联两个独立 Harbor job，各自在全新的任务环境执行。
2. **让任务独立于窗口。** WSL 内的后台运行进程持有 Harbor 子进程及其进程组，在 Linux 文件系统保存运行清单、进程启动标识、退出记录和两个 job 各自的产物。Go 服务接收进度并索引历史。关闭窗口或退出 CodeBox 后，运行可在 WSL 仍存活时继续；重新打开时核对运行标识和产物再接回。
3. **显示已经发生的事。** 在已验证的 Harbor 版本接入只观察的生命周期钩子，将阶段事件写入带序号的本地事件流。同步读取已落盘的日志和 trial 结果，通过 Wails 事件通知前端。建议目标为本机新事件两秒内可见。事件缺号、刷新或重连时取快照后从游标续读。未提供阶段事件的版本只显示可证实的状态和最近输出。部分轨迹要到 trial 结束才生成，页面标出「待生成」。[官方插件入口](https://github.com/harbor-framework/harbor/blob/main/src/harbor/cli/job_plugins.py) · [Trial 产物目录](https://github.com/harbor-framework/harbor/blob/main/src/harbor/models/trial/paths.py)
4. **按官方结果结算。** Harbor 的 trial 结果给出 reward、异常和计时，job 结果给出最终汇总。运行中只显示已判分数量及对应分母。区分正常零分、超时、环境错误、取消和缺失结果；最终分数沿用当前官方指标对这些情况的处理。官方结果未生成时显示「部分结果」。Amagi 子进程成本须与 Leader 去重核对，覆盖不全显示「部分用量」，缺失显示「未提供」。[Trial 结果模型](https://github.com/harbor-framework/harbor/blob/main/src/harbor/models/trial/result.py)
5. **停止和中断。** 用户停止后先记录请求，对本次 job 的进程组发送正常终止信号，核实进程及所属容器退出后显示「已停止」。WSL 关闭、进程消失且没有退出记录时显示「中断」，保留已完成题目。重开页面只恢复观察。用户选择续跑时，先核对固定版本的 Harbor 恢复语义和未完成列表，并明确还将调用哪些模型。

建议 App facade 提供预检、同步题库、生成计划、启动、停止、列出历史、按游标读快照与日志八类操作。运行事件只含运行 ID、序号、trial 标识及变化字段；日志按需分段读取。前端传产物标识，由后端在该 run 目录内解析。后台持久化前统一处理敏感日志，原始 Harbor 目录作为本地受限产物管理。

## 持续同步

| 对象 | 更新来源与触发 | 生效规则 |
|---|---|---|
| 官方题集、题目和 verifier | 通过 Harbor 官方 registry/Hub 能力读取 Terminal-Bench 发布记录。进入页面读取缓存，应用运行期间每日检查一次，提供「立即同步」 | 显示新增、变更、撤回及其 revision。下载并校验可用官方摘要，成功后原子切换目录缓存。断网显示最后成功同步时间，所需资源都已缓存的题目仍可运行 |
| Harbor 执行器 | 检查官方稳定发行版，显示已安装版与候选版。按版本并行安装 | 候选版通过 CLI/schema 检查、固定 Oracle 和结果解析回归后，供新运行选择；失败保留旧默认版，并显示失败项。筛题、网络和容器能力按版本探测 |
| pi 与 Amagi 适配器 | pi 版本、Amagi 提交、源码包摘要和适配器版本单独记录。适配器随 CodeBox 受控更新 | 在候选 Harbor 上验证原生 pi 和 Amagi 安装、配置与轨迹兼容性。新建评测可用新版本，历史和运行中的任务继续引用原快照 |

每次启动保存请求的版本别名和实际解析的题集 revision、任务清单、verifier 来源、镜像可得摘要、Harbor 版本、适配器和运行参数。用户点「按原配置再跑」时使用记录的版本；资源已撤回且本地无副本时，说明缺失项，并提供用新版另开运行。普通同步只下载元数据和依赖，评测记录保存在本地。官方后续修订判分时，可把新旧 verifier 的结果分别保留并显示来源。[官方修订与重判实例](https://www.tbench.ai/news/terminal-bench-4-1)

## 交付与验收

| 阶段 | 可验收的结果 |
|---|---|
| 1 · 真实单题 | 从启动页选择 `fix-git`，用官方 Oracle 运行一次；任务数为一，页面 reward 与 Harbor 原始 JSON 一致。再制造一次 Docker 不可用，页面定位到所选发行版及原因。[官方题目清单](https://hub.harborframework.com/orgs/terminal-bench/datasets/terminal-bench-2/latest/tasks) |
| 2 · Harness 对照 | 同题同模型运行原生 pi 和 amagi-pi；详情页可查看不同的加载指纹、两个独立结果、各自用时和用量覆盖范围。自定义端点至少验证一次真实子任务调用 |
| 3 · 实时与恢复 | 用两个并行 trial 验证乱序到达和重复事件；刷新、退出重开、取消和 WSL 意外中断后，进度、终态与磁盘产物一致。已完成 trial 数与退出进程数分别校验 |
| 4 · 更新与复现 | 运行途中同步新版题集，旧 job 的题单和判分保持原快照。模拟下载中断、结果 schema 变化和版本撤回，分别验证缓存回退、明确的兼容性提示及历史可读 |

## 桌面实现与使用

打开本机侧栏「Terminal-Bench」，同步题库后先选 Terminal-Bench 2 的 `fix-git` 和 Oracle。运行页的 Docker 状态取自默认 WSL 发行版内的 `docker info`。模型运行使用 Provider Center 的 OpenAI 类终端预设及启用了 harness 同步的 Anthropic 预设。

选择 amagi-pi 或对照模式后，页面自动读取 CodeBox 已启用的 Pi 插件安装目录和 Git 版本。若 Windows 未找到可用安装，继续检查默认 WSL 的 Pi 包配置。需要评测另一份仓库时点「更换目录」。开始评测后，CodeBox 按已识别的提交在本机生成快照，供 Harbor 安装到试跑容器并按原版本复跑。快照只包含该 Git 版本内的文件。此步骤无需创建提交或向外部提交仓库。

首版同步官方 GitHub 仓库内的 2 系列题目，以及 Terminal-Bench 最新正式发布标签下的题目。页面可查完整目录，启动列表只提供当前本机预设支持的软件工程任务。题目和 verifier 按提交读取并逐文件核对 Git 摘要。本地目录为默认 WSL 发行版中的 `~/.local/share/amagi-codebox/terminal-bench/`。首次打开评测页后，桌面在运行期间维护题库缓存，也支持手动同步。

Harbor 基线为 0.28.0。使用「检查执行器更新」可并行安装新的官方稳定版，下一次 Oracle 全部得分为 1 后切换。运行中的后台进程使用原版本。Harbor 插件写入 trial 阶段，详情页每约 1.8 秒读取一次本地快照。重新打开运行详情可以恢复观察；中断的运行保留部分结果，「按此配置再跑」新建完整运行。每轮和每种 Agent 的原始 Harbor 指标各自保留。Amagi 的费用注明子进程覆盖范围，原始轨迹可按需预览。

已验证本机 Windows → WSL 绑定、两版官方目录和样题文件、三种启动配置的 Harbor 解析、控制器回归以及浏览器模拟的双组对照流程。真实模型费用及端到端 Docker 判分仍需在可连接 Docker daemon 的 WSL 环境中验证。
