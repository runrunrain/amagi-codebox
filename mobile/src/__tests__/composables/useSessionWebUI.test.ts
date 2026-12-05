/**
 * __tests__/composables/useSessionWebUI.test.ts — useSessionWebUI 单元测试（C2/C4）
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ref, nextTick } from 'vue';
import {
  useSessionWebUI,
  PROBING_INTERVAL_MS,
  MONITORING_INTERVAL_MS,
  RESURRECT_INTERVAL_MS,
} from '../../composables/useSessionWebUI';
import * as api from '../../lib/api';

describe('useSessionWebUI composable', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('enabled 为 false 时不发起探测，状态为 unknown', () => {
    const getSessionWebUISpy = vi.spyOn(api, 'getSessionWebUI');
    const sessionId = ref('sess-1');
    const enabled = ref(false);

    const { state, url, isProbing, isAvailable } = useSessionWebUI(sessionId, enabled);

    expect(state.value).toBe('unknown');
    expect(url.value).toBeUndefined();
    expect(isProbing.value).toBe(false);
    expect(isAvailable.value).toBe(false);
    expect(getSessionWebUISpy).not.toHaveBeenCalled();
  });

  it('enabled 为 true 时启动探测并进入 probing 状态', async () => {
    vi.spyOn(api, 'getSessionWebUI').mockResolvedValue({
      state: 'probing',
    });

    const sessionId = ref('sess-1');
    const enabled = ref(true);

    const { state, isProbing } = useSessionWebUI(sessionId, enabled);

    expect(state.value).toBe('probing');
    expect(isProbing.value).toBe(true);

    await vi.advanceTimersByTimeAsync(0);
    expect(api.getSessionWebUI).toHaveBeenCalledWith('sess-1');
  });

  it('probing 态下按 800ms 节奏轮询，直到 available', async () => {
    const getSessionWebUISpy = vi.spyOn(api, 'getSessionWebUI')
      .mockResolvedValueOnce({ state: 'probing' })
      .mockResolvedValueOnce({ state: 'probing' })
      .mockResolvedValueOnce({
        state: 'available',
        url: '/webui/sess-1/#/t=tok123',
      });

    const sessionId = ref('sess-1');
    const enabled = ref(true);

    const { state, url, isAvailable } = useSessionWebUI(sessionId, enabled);

    // 第 1 次请求
    await vi.advanceTimersByTimeAsync(0);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(1);
    expect(state.value).toBe('probing');

    // 前进 800ms，触发第 2 次轮询
    await vi.advanceTimersByTimeAsync(PROBING_INTERVAL_MS);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(2);
    expect(state.value).toBe('probing');

    // 再前进 800ms，触发第 3 次轮询（返回 available）
    await vi.advanceTimersByTimeAsync(PROBING_INTERVAL_MS);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(3);
    expect(state.value).toBe('available');
    expect(isAvailable.value).toBe(true);
    expect(url.value).toBe('/webui/sess-1/#/t=tok123');

    // available 后转为 5000ms 低频监测
    await vi.advanceTimersByTimeAsync(MONITORING_INTERVAL_MS);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(4);
  });

  it('状态变为 unavailable 时停止高频轮询，转低频复活探测（晚就绪自愈）', async () => {
    const getSessionWebUISpy = vi.spyOn(api, 'getSessionWebUI')
      .mockResolvedValueOnce({ state: 'probing' })
      .mockResolvedValueOnce({ state: 'unavailable' })
      // 复活轮次：服务晚就绪（WSL 慢启动实测可超 3min 窗口）后恢复
      .mockResolvedValueOnce({ state: 'available', url: '/webui/sess-1/#/t=tok' });

    const sessionId = ref('sess-1');
    const enabled = ref(true);

    const { state } = useSessionWebUI(sessionId, enabled);

    await vi.advanceTimersByTimeAsync(0);
    expect(state.value).toBe('probing');

    await vi.advanceTimersByTimeAsync(PROBING_INTERVAL_MS);
    expect(state.value).toBe('unavailable');

    // 不再高频轮询（复活前无额外请求）
    await vi.advanceTimersByTimeAsync(PROBING_INTERVAL_MS * 5);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(2);

    // 复活节奏 10s 后再探一轮：恢复 available
    await vi.advanceTimersByTimeAsync(RESURRECT_INTERVAL_MS);
    expect(state.value).toBe('available');
  });

  it('会话 ID 切换时重置状态并针对新 ID 重新探测', async () => {
    const getSessionWebUISpy = vi.spyOn(api, 'getSessionWebUI')
      .mockImplementation(async (sid) => {
        if (sid === 'sess-1') return { state: 'available', url: '/webui/sess-1/#/t=1' };
        return { state: 'probing' };
      });

    const sessionId = ref('sess-1');
    const enabled = ref(true);

    const { state, url } = useSessionWebUI(sessionId, enabled);

    await vi.advanceTimersByTimeAsync(0);
    expect(state.value).toBe('available');
    expect(url.value).toBe('/webui/sess-1/#/t=1');

    // 切换 sessionId
    sessionId.value = 'sess-2';
    await vi.advanceTimersByTimeAsync(0);

    expect(state.value).toBe('probing');
    expect(getSessionWebUISpy).toHaveBeenCalledWith('sess-2');
  });

  it('refresh 会立即触发一次轮询', async () => {
    const getSessionWebUISpy = vi.spyOn(api, 'getSessionWebUI').mockResolvedValue({
      state: 'unavailable',
    });

    const sessionId = ref('sess-1');
    const enabled = ref(true);

    const { refresh } = useSessionWebUI(sessionId, enabled);

    await vi.advanceTimersByTimeAsync(0);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(1);

    refresh();
    await vi.advanceTimersByTimeAsync(0);
    expect(getSessionWebUISpy).toHaveBeenCalledTimes(2);
  });

  it('保留瞬断前的网页，在会话重启时只探测一次新的 URL', async () => {
    const request = vi.spyOn(api, 'getSessionWebUI')
      .mockResolvedValueOnce({ state: 'available', url: '/first' })
      .mockRejectedValueOnce(new TypeError('network unavailable'))
      .mockResolvedValueOnce({ state: 'available', url: '/second' });
    const running = ref(true);
    const probe = useSessionWebUI(ref('s'), ref(true), running);
    await vi.advanceTimersByTimeAsync(MONITORING_INTERVAL_MS);
    expect(probe.url.value).toBe('/first');
    expect(probe.state.value).toBe('available');
    running.value = false;
    await vi.advanceTimersByTimeAsync(RESURRECT_INTERVAL_MS);
    expect(probe.state.value).toBe('ended');
    expect(probe.url.value).toBe('/first');
    expect(request).toHaveBeenCalledTimes(2);
    running.value = true;
    await vi.advanceTimersByTimeAsync(0);
    expect(probe.url.value).toBe('/second');
    expect(request).toHaveBeenCalledTimes(3);
    probe.stop();
  });
  it('switches sessions while the old probe is pending and ignores the old reply', async () => {
    let resolveOld!: (value: {state:'available';url:string}) => void;
    const pending = new Promise<{state:'available';url:string}>(resolve => {resolveOld=resolve});
    vi.spyOn(api,'getSessionWebUI').mockReturnValueOnce(pending).mockResolvedValue({state:'available',url:'/new'});
    const sid=ref('old');const enabled=ref(true);const probe=useSessionWebUI(sid,enabled);
    sid.value='new';await nextTick();await Promise.resolve();
    expect(probe.url.value).toBe('/new');resolveOld({state:'available',url:'/old'});await Promise.resolve();
    expect(probe.url.value).toBe('/new');probe.stop();
  });
  it('disabling during a probe cannot restore availability or restart polling',async()=>{
    let resolve!: (value: {state:'available';url:string}) => void;
    vi.spyOn(api,'getSessionWebUI').mockReturnValue(new Promise(r=>{resolve=r}));
    const enabled=ref(true);const probe=useSessionWebUI(ref('a'),enabled);
    enabled.value=false;await nextTick();resolve({state:'available',url:'/late'});await Promise.resolve();
    expect(probe.state.value).toBe('unknown');expect(probe.url.value).toBeUndefined();expect(vi.getTimerCount()).toBe(0);
  });

});
