/**
 * Session Launch Composable
 *
 * 抽取自 SidebarNormal.vue 与 SessionSettingsView.vue 的共用会话启动逻辑，
 * 消除两处 launchFromSettings / resolveShellPath 的 ~60 行重复实现。
 *
 * 职责：
 *   - canLaunchFromSettings(dashState)：宽松启动前置校验（仅字段非空）
 *   - launchFromSettings(dashState, opts)：多引擎统一启动 + 按 mode 决定是否跳 /terminal
 *   - resolveShellPath(dashState, platformCaps)：按当前引擎解析 Shell 路径
 *
 * 行为契约：
 *   1. 启动成功后按 mode 决定跳转：
 *      - embedded 模式 → /terminal；Pi 先显示启动进度，再挂载真实会话
 *      - external/webui/newWindow 等外部模式 → 不跳转，留在当前页（外部窗口/web 已开，
 *        跳 /terminal 会显示空终端，造成 UX 困惑）
 *   2. 启动失败 showError；Pi 已进入进度页且用户未离开时退回原页
 *   3. OpenCode 必须有 workDir；preset 为空表示用全局 opencode.json 配置，给予友好提示
 *   4. 启动锁（launching）可选：调用方通过 opts.launchingRef 传入响应式 ref 即启用防重入
 *   5. canLaunchFromSettings 是"宽松校验"——仅检查字段非空，不校验 preset 是否在列表中
 *      （SessionSettingsView 的严格 canLaunch computed 是设置页特有逻辑，仍保留在组件内）
 *
 * 使用方式：
 *   const { canLaunchFromSettings, launchFromSettings, resolveShellPath } = useSessionLaunch()
 *
 *   // 调用方需自备：dashState（useDashboardState）、platformCaps、sessionStore、refresh、router、toast
 *   if (canLaunchFromSettings(dashState)) {
 *     await launchFromSettings(dashState, { launchingRef, platformCaps, sessionStore, refresh, router, showSuccess, showError, persistDefaults })
 *   }
 */

import { ref, type Ref } from 'vue'
import type { Router } from 'vue-router'
import * as sessionApi from '../api/session'
import { EventsOn } from '../../wailsjs/runtime/runtime'
import type { useDashboardState } from './useDashboardState'
import type { usePlatformCapabilities } from './usePlatformCapabilities'
import type { useSessionStore } from '../stores/session'

/**
 * WSL 启动进度阶段（稳定枚举）。
 * 与后端 control_wiring.go launch:progress 负载的 stage 枚举一一对应，两端同步修改。
 */
export type LaunchProgressStage = 'preflight' | 'supply' | 'pty'

/**
 * 阶段 → 启动按钮文案映射。未知/缺事件阶段不映射（调用方维持现状文案）。
 */
export const LAUNCH_STAGE_TEXT: Record<LaunchProgressStage, string> = {
  preflight: '正在唤醒 WSL 发行版…',
  supply: '正在准备共享配置…',
  pty: '正在启动终端…',
}

/** launch:progress 事件负载形状（后端 emitLaunchProgress：{stage, message, appType}） */
interface LaunchProgressPayload {
  stage?: unknown
  message?: unknown
  appType?: unknown
}

/** 仪表盘 state 类型（从 useDashboardState 推导，避免重复定义） */
type DashState = ReturnType<typeof useDashboardState>['state']

/** platformCaps 句柄类型 */
type PlatformCaps = ReturnType<typeof usePlatformCapabilities>

/** sessionStore 句柄类型 */
type SessionStore = ReturnType<typeof useSessionStore>

/** launchFromSettings 调用参数 */
export interface LaunchOptions {
  /** 可选启动锁 ref。传入则启用防重入（锁占用时直接 return）；不传则不锁 */
  launchingRef?: Ref<boolean>
  /** 平台能力句柄（用于 resolveShellPath） */
  platformCaps: PlatformCaps
  /** 会话 store（用于 setActiveSession） */
  sessionStore: SessionStore
  /** 会话列表刷新函数（来自 useSessionList.refresh） */
  refresh: () => Promise<void> | void
  /** 路由句柄（用于跳 /terminal） */
  router: Router
  /** 持久化默认值函数（来自 useDashboardState.persistDefaults） */
  persistDefaults: () => Promise<void> | void
  /** toast 成功提示 */
  showSuccess: (msg: string) => void
  /** toast 错误提示 */
  showError: (msg: string) => void
}

export function useSessionLaunch() {
  /**
   * 当前启动阶段文案（响应式）。null = 无事件/非 WSL 启动 → 调用方维持现状文案。
   * 每次启动开始时重置，启动结束（成功/失败/异常）在 finally 一并清空。
   */
  const launchStageText = ref<string | null>(null)

  /**
   * 订阅后端 launch:progress 事件（best-effort）：非 Wails/单测环境 EventsOn
   * 不可用时降级为不订阅（文案恒为 null），不影响启动流程。
   * 返回注销函数（EventsOn 的 dispose fn）。
   */
  function subscribeLaunchProgress(sessionStore: SessionStore, showPiProgress: boolean): () => void {
    launchStageText.value = null
    try {
      return EventsOn('launch:progress', (payload: unknown) => {
        const p = payload as LaunchProgressPayload | null
        if (!p || typeof p.stage !== 'string') return
        if (showPiProgress && p.appType !== 'pi') return
        const text = LAUNCH_STAGE_TEXT[p.stage as LaunchProgressStage]
        if (text) {
          launchStageText.value = text
          if (showPiProgress) sessionStore.piLaunchMessage = text
        }
      })
    } catch (err) {
      // 非 Wails 环境（单测）：进度桥不可用，维持现状文案。
      console.error('[useSessionLaunch] launch progress bridge unavailable:', err)
      return () => {}
    }
  }

  /**
   * 宽松启动前置校验：仅检查字段非空，不校验 preset 是否实际存在于后端列表。
   * 用于侧栏"新建会话"按钮做"直接启动 vs 跳设置页补全"决策。
   *
   * 引擎规则：
   *   - claudecode: provider + preset 均非空
   *   - codex: codexProvider + codexModel 均非空
   *   - opencode: workDir 非空（preset 空表示用全局配置，仍可启动）
   */
  function canLaunchFromSettings(dashState: DashState): boolean {
    if (dashState.engine === 'claudecode') {
      return !!(dashState.provider && dashState.preset)
    }
    if (dashState.engine === 'codex') {
      return !!(dashState.codexProvider && dashState.codexModel)
    }
    if (dashState.engine === 'pi') {
      return !!(dashState.piProvider && dashState.piModel) && !dashState.piLoginStale
    }
    if (dashState.engine === 'agy') {
      return !dashState.agyProvider || !!dashState.agyModel
    }
    // OpenCode: "使用全局配置"时 preset 为空（openCodePresetKey），仍可启动
    // 只要有工作目录即可启动（provider 可为空，用全局配置）
    return !!dashState.workDir
  }

  /**
   * 按当前引擎解析 Shell 路径。
   *
   * 规则：
   *   - shell === ''         → 直接启动（返回空，后端用默认）
   *   - shell === '__custom__' → 返回 customPath
   *   - 其他                  → 通过 platformCaps.resolveShellPath 解析内置 key
   */
  function resolveShellPath(
    dashState: DashState,
    platformCaps: PlatformCaps,
  ): string {
    const shell = dashState.engine === 'claudecode' ? dashState.claudeShell
      : dashState.engine === 'opencode' ? dashState.openCodeShell
      : dashState.engine === 'pi' ? dashState.piShell
      : dashState.engine === 'agy' ? dashState.agyShell
      : dashState.codexShell
    const custom = dashState.engine === 'claudecode' ? dashState.claudeCustomShellPath
      : dashState.engine === 'opencode' ? dashState.openCodeCustomShellPath
      : dashState.engine === 'pi' ? dashState.piCustomShellPath
      : dashState.engine === 'agy' ? dashState.agyCustomShellPath
      : dashState.codexCustomShellPath

    if (shell === '') return ''
    if (shell === '__custom__') return custom.trim()
    return platformCaps.resolveShellPath(shell, custom)
  }

  /**
   * 三引擎统一启动会话。
   *
   * 流程：
   *   1. 启动锁检查（如传入 launchingRef 且占用中则 return）
   *   2. OpenCode workDir 必填校验
   *   3. 按 engine 调对应 sessionApi.launch*Session，embedded mode 传 shellPath
   *   4. 更新真实会话列表并选中；Pi 保存默认值不阻塞页面
   *   5. showSuccess（OpenCode 用全局配置时额外提示；外部 mode 额外提示会话已在外部启动）
   *   6. 按 mode 决定跳转：embedded 跳 /terminal；外部模式（external/webui/newWindow 等）留在当前页
   *   7. 异常 showError；finally 释放锁
   */
  async function launchFromSettings(
    dashState: DashState,
    opts: LaunchOptions,
  ): Promise<void> {
    const {
      launchingRef,
      platformCaps,
      sessionStore,
      refresh,
      router,
      persistDefaults,
      showSuccess,
      showError,
    } = opts

    if (!canLaunchFromSettings(dashState)) return
    // 启动锁防重入（可选）
    if (launchingRef && launchingRef.value) return
    const embeddedPi = dashState.engine === 'pi' && dashState.piMode === 'embedded'
    // Switching host can remount the sidebar while the original RPC is pending.
    if (embeddedPi && sessionStore.piLaunchMessage) return

    // OpenCode 必须有工作目录
    if (dashState.engine === 'opencode' && !dashState.workDir) {
      showError('请先设置工作目录')
      return
    }

    if (launchingRef) launchingRef.value = true
    const previousRoute = embeddedPi ? router.currentRoute.value.fullPath : ''
    const onPiProgressRoute = () => router.currentRoute.value.path === '/terminal' &&
      router.currentRoute.value.query.starting === 'pi'
    let piNavigation: Promise<unknown> | undefined
    // launching 期间订阅启动进度事件；finally 所有路径（成功/失败/异常）注销，不泄漏。
    const unsubscribeLaunchProgress = subscribeLaunchProgress(sessionStore, embeddedPi)
    try {
      let sessionId = ''
      if (dashState.engine === 'claudecode') {
        sessionId = await sessionApi.launchClaudeSession({
          providerName: dashState.provider,
          presetName: dashState.preset,
          mode: dashState.claudeMode,
          workDir: dashState.workDir,
          shellPath: dashState.claudeMode === 'embedded' ? resolveShellPath(dashState, platformCaps) : '',
        })
      } else if (dashState.engine === 'opencode') {
        // 空预设表示使用全局配置，给予友好提示
        if (!dashState.openCodePresetKey) {
          showSuccess('使用全局 opencode.json 配置启动')
        }
        sessionId = await sessionApi.launchOpenCodeSession({
          providerName: '',
          presetName: dashState.openCodePresetKey || '',
          mode: dashState.openCodeMode,
          workDir: dashState.workDir,
          shellPath: dashState.openCodeMode === 'embedded' ? resolveShellPath(dashState, platformCaps) : '',
        })
      } else if (dashState.engine === 'codex') {
        sessionId = await sessionApi.launchCodexSession({
          modelName: dashState.codexModel,
          providerID: dashState.codexProvider,
          mode: dashState.codexMode,
          workDir: dashState.workDir,
          shellPath: dashState.codexMode === 'embedded' ? resolveShellPath(dashState, platformCaps) : '',
        })
      } else if (dashState.engine === 'pi') {
        // R4：登录选择失效时禁启并显式报错，绝不静默改用公共 API 预设。
        if (dashState.piLoginStale) {
          showError('所选 Pi 登录认证已失效，请刷新登录状态或显式选择其它服务提供商')
          return
        }
        if (embeddedPi) {
          sessionStore.piLaunchMessage = '正在启动 Pi 会话…'
          // Load the lazy terminal route alongside backend preparation. The
          // progress page is not a running session and has no PTY identity.
          piNavigation = router.push({ path: '/terminal', query: { starting: 'pi' } }).catch((err) => {
            console.error('[useSessionLaunch] terminal navigation failed:', err)
          })
        }
        sessionId = await sessionApi.launchPiSession({
          modelName: dashState.piModel,
          providerID: dashState.piProvider,
          mode: dashState.piMode,
          workDir: dashState.workDir,
          shellPath: dashState.piMode === 'embedded' ? resolveShellPath(dashState, platformCaps) : '',
        })
      } else if (dashState.engine === 'agy') {
        sessionId = await sessionApi.launchAgySession({
          modelName: dashState.agyModel,
          providerID: dashState.agyProvider,
          mode: dashState.agyMode,
          workDir: dashState.workDir,
          shellPath: dashState.agyMode === 'embedded' ? resolveShellPath(dashState, platformCaps) : '',
        })
      }

      if (embeddedPi) {
        // Saving preferences is independent of the already-committed run.
        const refreshed = refresh()
        void Promise.resolve().then(persistDefaults).catch((err) => {
          console.error('[useSessionLaunch] persist defaults failed:', err)
        })
        await refreshed
        await piNavigation
        // A switch to another session or route during cold startup wins.
        if (onPiProgressRoute()) {
          sessionStore.setActiveSession(sessionId)
          await router.replace('/terminal')
        }
        showSuccess('Pi 终端已启动')
        return
      }

      await persistDefaults()
      await refresh()

      sessionStore.setActiveSession(sessionId)

      const engineLabel = dashState.engine === 'claudecode' ? 'ClaudeCode'
        : dashState.engine === 'opencode' ? 'OpenCode'
        : dashState.engine === 'pi' ? 'Pi'
        : dashState.engine === 'agy' ? 'Antigravity CLI' : 'Codex'

      // 按当前引擎取对应 mode，决定是否跳 /terminal：
      //   - embedded：内嵌终端显示该会话，跳 /terminal
      //   - external/webui/newWindow 等外部模式：外部窗口或 web 界面已开，
      //     跳 /terminal 会显示空终端，UX 困惑，故留在当前页并给提示
      const launchMode = dashState.engine === 'claudecode' ? dashState.claudeMode
        : dashState.engine === 'opencode' ? dashState.openCodeMode
        : dashState.engine === 'pi' ? dashState.piMode
        : dashState.engine === 'agy' ? dashState.agyMode
        : dashState.codexMode

      if (launchMode === 'embedded') {
        showSuccess(`${engineLabel} 会话启动成功`)
        router.push('/terminal')
      } else {
        // 外部模式：外部窗口/web 已开，不跳终端页
        showSuccess(`${engineLabel} 会话已在外部启动`)
      }
    } catch (err) {
      console.error('Launch failed:', err)
      showError('启动失败: ' + err)
      if (embeddedPi) {
        await piNavigation
        if (onPiProgressRoute()) {
          await router.replace(previousRoute).catch((navErr) => {
            console.error('[useSessionLaunch] restore route failed:', navErr)
          })
        }
      }
    } finally {
      unsubscribeLaunchProgress()
      if (embeddedPi) sessionStore.piLaunchMessage = null
      launchStageText.value = null
      if (launchingRef) launchingRef.value = false
    }
  }

  return {
    canLaunchFromSettings,
    launchFromSettings,
    resolveShellPath,
    launchStageText,
  }
}
