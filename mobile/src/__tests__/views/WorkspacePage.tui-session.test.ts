import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent, nextTick } from 'vue';

// --- FakeWsClient（记录 input 帧，供 sendRaw 载荷断言） ---

interface FakeClientOptions {
  sessionId: string;
  getLastSeq: () => number | undefined;
  onEvent: (event: unknown) => void;
  onStateChange: (change: { state: string; attempt: number; nextDelayMs: number | null; terminalReason: string | null }) => void;
}

const { FakeWsClient } = vi.hoisted(() => {
  class FakeWsClient {
    static instances: FakeWsClient[] = [];
    opts: FakeClientOptions;
    sentInputFrames: { id: string; requestId: string; data: string }[] = [];
    disposed = false;
    constructor(opts: FakeClientOptions) {
      this.opts = opts;
      FakeWsClient.instances.push(this);
    }
    connect(): void {}
    dispose(): void {
      this.disposed = true;
    }
    forceReconnect(): void {}
    sendInput(): boolean {
      return true;
    }
    sendInputFrame(frame: { id: string; requestId: string; data: string }): boolean {
      this.sentInputFrames.push({ id: frame.id, requestId: frame.requestId, data: frame.data });
      return true;
    }
    sendResize(): boolean {
      return true;
    }
    requestBackfill(): string {
      return 'req-bf';
    }
  }
  return { FakeWsClient };
});



vi.mock('../../../src/lib/ws', () => {
  // 真实 UTF-8 → base64（载荷断言依赖正确编码，不用恒等替身）。
  const encode = (s: string): string => {
    const bytes = new TextEncoder().encode(s);
    let bin = '';
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return btoa(bin);
  };
  return {
    SessionWsClient: FakeWsClient,
    createOutputChunkDecoder: () => {
      let decoder = new TextDecoder('utf-8');
      return {
        decode: (b64: string) => {
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          return decoder.decode(bytes, { stream: true });
        },
        flush: () => decoder.decode(),
        reset: () => {
          decoder = new TextDecoder('utf-8');
        },
      };
    },
    encodeUtf8ToBase64: encode,
  };
});

import { useWorkspaceStore } from '../../../src/stores/workspace';
import WorkspacePage from '../../../src/views/WorkspacePage.vue';
import AndroidTerminal from '../../../src/components/workspace/AndroidTerminal.vue';

const Stub = defineComponent({ template: '<div />' });
const AppShell = defineComponent({ template: '<router-view />' });
// 跨用例卫生：登记当前已挂载 wrapper，afterEach 统一卸载——否则每个用例泄漏
// 一个完整存活 app（轮询定时器/store/WS 回调），与后续用例交叉干扰
// （满负载间歇性抖动根源，webplane 同套件已实证）。
let activeWrapper: VueWrapper | null = null;

function mockFetch(detail: Record<string, unknown>, webui?: Record<string, unknown>) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      if (webui && String(url).includes('/webui')) {
        return { ok: true, status: 200, json: async () => webui } as Response;
      }
      return { ok: true, status: 200, json: async () => detail } as Response;
    }),
  );
}

function attachedEvent(over: Record<string, unknown> = {}) {
  return {
    type: 'session.attached',
    requestId: 'req-a',
    apiVersion: 'v1',
    sessionId: 'sess-1',
    history: [],
    earliestSeq: 0,
    latestSeq: 0,
    snapshot: {
      connection: { state: 'connected' },
      auth: { state: 'authorized' },
      session: { state: 'running' },
      control: { state: 'you' },
      history: { state: 'continuous' },
    },
    inputAckMode: 'session-window-v1',
    ...over,
  };
}

async function mountWithRoute(
  pinia: Pinia,
  detail: Record<string, unknown>,
  initialQuery: Record<string, string> = {},
  webui?: Record<string, unknown>,
) {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', redirect: '/lobby' },
      { path: '/lobby', name: 'lobby', component: Stub },
      { path: '/connect', name: 'connect', component: Stub },
      { path: '/workspace/:sessionId', name: 'workspace', component: WorkspacePage },
    ],
  });
  mockFetch(detail, webui);
  const wrapper = mount(AppShell, { global: { plugins: [pinia, router], stubs: { RawTerminalView: true } } });
  activeWrapper = wrapper;
  await router.push({ name: 'workspace', params: { sessionId: 'sess-1' }, query: initialQuery });
  await router.isReady();
  await flushPromises();
  const store = useWorkspaceStore();
  const client = FakeWsClient.instances[FakeWsClient.instances.length - 1];
  if (client) {
    client.opts.onEvent(attachedEvent());
    client.opts.onStateChange({ state: 'attached', attempt: 0, nextDelayMs: null, terminalReason: null });
    await flushPromises();
  }
  return { wrapper, store, router, client };
}

function piDetail(over: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'sess-1',
    title: 'Pi TUI Session',
    cliType: 'pi',
    state: 'running',
    control: { state: 'you' },
    earliestSeq: 0,
    latestSeq: 0,
    ...over,
  };
}

describe('移动网页宿主与原生终端隔离', () => {
  let pinia: Pinia;

  beforeEach(() => {
    pinia = createPinia();
    setActivePinia(pinia);
    FakeWsClient.instances = [];

    localStorage.setItem('amagi.pg03.guide.dismissed', '1');
  });

  afterEach(() => {
    activeWrapper?.unmount();
    activeWrapper = null;
    vi.unstubAllEnvs();
  });

  it('标题已包含引擎和项目名时，副行显示控制状态，不重复原标题', async () => {
    const { wrapper, client } = await mountWithRoute(pinia, piDetail({
      cliType: 'codex', title: 'Codex · amagi-codebox', workdir: 'X:/WorkSpace/amagi-codebox',
    }));
    expect(wrapper.get('.session-meta').text()).toBe('你正在控制');
    client.opts.onEvent({ type: 'control.state', state: 'none', reason: 'released' });
    await nextTick();
    expect(wrapper.get('.session-meta').text()).toBe('已连接');
  });

  it('APK 在网页不可用时可手动打开原生包中的终端，键盘输入与快捷键受控制权约束', async () => {
    vi.stubEnv('MODE', 'android');
    const { wrapper, store, client } = await mountWithRoute(pinia, piDetail(), {}, { state: 'unavailable' });
    const button = wrapper.findAll('button').find(el => el.text() === '打开远程终端' && el.classes().includes('fallback-btn'));
    expect(button).toBeDefined();
    await button!.trigger('click');
    await vi.waitFor(() => expect(wrapper.findComponent(AndroidTerminal).exists()).toBe(true));
    const pane = wrapper.getComponent(AndroidTerminal);
    const raw = pane.getComponent({ name: 'RawTerminalView' });
    raw.vm.$emit('ready');
    await nextTick();
    expect(client.sentInputFrames).toHaveLength(0);
    await pane.get('button[aria-label="向上"]').trigger('click');
    expect(atob(client.sentInputFrames[0].data)).toBe('\x1b[A');
    await pane.get('.composer-input').setValue('未提交');
    client.opts.onEvent({ type: 'control.state', state: 'desktop', reason: 'takeover' });
    await nextTick();
    expect(pane.find('button[aria-label="向上"]').exists()).toBe(false);
    expect(pane.get('.composer-input').attributes('disabled')).toBeDefined();
    const back = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.dispatchEvent(back);
    await nextTick();
    expect(back.defaultPrevented).toBe(true);
    expect(wrapper.findComponent(AndroidTerminal).exists()).toBe(false);
    expect(store.draft).toBe('未提交');
    expect(client.sentInputFrames).toHaveLength(1);
  });

  it.each(['codex', 'opencode', 'agy'])('%s 的手机窗口尺寸变化不调整桌面终端', async cliType => {
    const resize = vi.spyOn(FakeWsClient.prototype, 'sendResize');
    const { wrapper, client } = await mountWithRoute(pinia, piDetail({ cliType }), { view: 'terminal' },
      { state: 'available', url: '/webui/sess-1/#/t=test' });
    expect(wrapper.get('iframe').attributes('src')).toContain('layout=mobile');
    window.dispatchEvent(new Event('resize'));
    await flushPromises();
    expect(resize).not.toHaveBeenCalled();
    expect(client.sentInputFrames).toEqual([]);
    expect(wrapper.find('[data-testid="terminal-host"]').exists()).toBe(false);
    resize.mockRestore();
  });
});
