import { afterEach, beforeAll, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import { createPinia, setActivePinia, type Pinia } from 'pinia';
import { createRouter, createMemoryHistory, type Router } from 'vue-router';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { defineComponent } from 'vue';

// --- FakeWsClient ---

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
    sendInputFrame(): boolean {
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
    encodeUtf8ToBase64: (s: string) => s,
  };
});

import { useWorkspaceStore } from '../../../src/stores/workspace';
import WorkspacePage from '../../../src/views/WorkspacePage.vue';
import ComposerBar from '../../../src/components/workspace/ComposerBar.vue';

// jsdom 仅提供 dialog 元素，浏览器端的模态焦点与 Esc 由 Playwright 验证。
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  HTMLDialogElement.prototype.close = function () { this.open = false; };
});

const Stub = defineComponent({ template: '<div />' });
const AppShell = defineComponent({ template: '<router-view />' });
// 跨用例卫生：登记当前已挂载 wrapper，afterEach 统一卸载——否则每个用例泄漏
// 一个完整存活 app（webui 5s 轮询定时器/store/WS 回调），与后续用例的
// vi.stubGlobal fetch mock 交叉干扰（Windows CI/满负载间歇性抖动根源）。
let activeWrapper: VueWrapper | null = null;

function mockEndpoints(options: {
  detail?: Record<string, unknown>;
  webui?: Record<string, unknown> | (() => Record<string, unknown> | Promise<Record<string, unknown>>);
}): Mock {
  const defaultDetail = {
    id: 'sess-1',
    title: 'Pi TUI Session',
    cliType: 'pi',
    state: 'running',
    control: { state: 'you' },
    earliestSeq: 0,
    latestSeq: 0,
    workdir: '/test',
    startedAt: '2026-09-11T00:00:00Z',
    lastActivityAt: '2026-09-11T00:00:00Z',
  };

  const detailData = { ...defaultDetail, ...(options.detail ?? {}) };

  // 返回 fetch mock 实例供「探测是否发起」类断言读取调用记录（§7.4 探测 enable）。
  const fetchMock = vi.fn(async (url: string) => {
    if (url.includes('/webui')) {
      let webuiData: Record<string, unknown>;
      if (typeof options.webui === 'function') {
        webuiData = await options.webui();
      } else {
        webuiData = options.webui ?? { state: 'unavailable' };
      }
      return {
        ok: true,
        status: 200,
        json: async () => webuiData,
      } as Response;
    }
    return {
      ok: true,
      status: 200,
      json: async () => detailData,
    } as Response;
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

function attachedEvent(control: { state: string; deviceName?: string } = { state: 'you' }) {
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
      control,
      history: { state: 'continuous' },
    },
    inputAckMode: 'session-window-v1',
  };
}

async function mountWithRoute(
  pinia: Pinia,
  initialQuery: Record<string, string> = {},
  opts: { attachedControl?: { state: string; deviceName?: string } } = {},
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
  const wrapper = mount(AppShell, { global: { plugins: [pinia, router] } });
  activeWrapper = wrapper;
  await router.push({ name: 'workspace', params: { sessionId: 'sess-1' }, query: initialQuery });
  await router.isReady();
  await flushPromises();
  const store = useWorkspaceStore();
  const client = FakeWsClient.instances[FakeWsClient.instances.length - 1];
  if (client) {
    client.opts.onEvent(attachedEvent(opts.attachedControl));
    client.opts.onStateChange({ state: 'attached', attempt: 0, nextDelayMs: null, terminalReason: null });
    await flushPromises();
  }
  return { wrapper, store, router };
}

describe('WorkspacePage Web会话平面集成（C2/C4）', () => {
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
    vi.restoreAllMocks();
  });

  it.each(['pi', 'claudecode', 'codex', 'opencode', 'agy'])('%s 仅呈现会话网页', async cliType => {
    mockEndpoints({ detail: { cliType }, webui: { state: 'available', url: '/webui/sess-1/#/t=test' } });
    const { wrapper } = await mountWithRoute(pinia);
    expect(wrapper.get('iframe').attributes('src')).toContain('/webui/sess-1/?layout=mobile');
    expect(wrapper.find('.timeline, [data-testid="terminal-host"]').exists()).toBe(false);
    expect(wrapper.findComponent(ComposerBar).exists()).toBe(false);
    await wrapper.get('.menu-btn').trigger('click');
    expect(wrapper.get('dialog').text()).not.toMatch(/切换|时间线|诊断视图|终端仿真/);
    expect(wrapper.get('.back-btn').attributes('aria-label')).toBe('返回会话大厅');
  });

  it.each(['terminal', 'timeline', 'webplane'])('旧视图参数 %s 同样只显示网页', async view => {
    mockEndpoints({ webui: { state: 'available', url: '/webui/sess-1/#/t=test' } });
    const { wrapper } = await mountWithRoute(pinia, { view });
    expect(wrapper.find('iframe').exists()).toBe(true);
    expect(wrapper.find('.timeline, [data-testid="terminal-host"]').exists()).toBe(false);
  });

  it('网页未就绪时可重试，成功后直接进入网页', async () => {
    let ready = false;
    mockEndpoints({ webui: () => ready ? { state: 'available', url: '/webui/sess-1/#/t=test' } : { state: 'unavailable' } });
    const { wrapper } = await mountWithRoute(pinia);
    expect(wrapper.find('[data-testid="terminal-host"]').exists()).toBe(false);
    ready = true;
    await wrapper.get('[data-testid="webplane-unavailable"] button').trigger('click');
    await flushPromises();
    expect(wrapper.find('iframe').exists()).toBe(true);
  });

  it('会话结束后仍显示最后的网页并禁用交互', async () => {
    mockEndpoints({ webui: { state: 'available', url: '/webui/sess-1/#/t=test' } });
    const { wrapper, store } = await mountWithRoute(pinia);
    store.sessionState = 'stopped';
    await flushPromises();
    expect(wrapper.get('[data-testid="webplane-ended-bar"]').text()).toContain('会话已结束');
    expect(wrapper.get('iframe').attributes('inert')).toBeDefined();
  });

  it('Web 平面视图 + control 非 you（desktop）时显示控制权引导条与接管按钮，副行提示桌面端正在控制', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'desktop' } },
      webui: { state: 'available', url: '/webui/sess-1/#/t=token123' },
    });

    const { wrapper } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'desktop' } });

    expect(wrapper.find('[data-testid="webplane-host"]').exists()).toBe(true);
    const hint = wrapper.find('[data-testid="webplane-control-hint"]');
    expect(hint.exists()).toBe(true);
    expect(hint.text()).toContain('Web 平面输入需要会话控制权');
    expect(hint.text()).toContain('桌面端正在控制');
    expect(wrapper.find('[data-testid="webplane-acquire-btn"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="webplane-acquire-btn"]').text()).toBe('接管控制');
  });

  it('control 为 none 态时引导条副行提示当前无人持有控制权', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'none' } },
      webui: { state: 'available', url: '/webui/sess-1/#/t=token123' },
    });

    const { wrapper } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'none' } });

    const hint = wrapper.find('[data-testid="webplane-control-hint"]');
    expect(hint.exists()).toBe(true);
    expect(hint.text()).toContain('当前无人持有控制权');
    expect(wrapper.find('[data-testid="webplane-acquire-btn"]').exists()).toBe(true);
  });

  it('control 为 other 态时引导条副行提示控制权所在设备名', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'other', deviceName: '客厅平板' } },
      webui: { state: 'available', url: '/webui/sess-1/#/t=token123' },
    });

    const { wrapper } = await mountWithRoute(
      pinia,
      { view: 'webplane' },
      { attachedControl: { state: 'other', deviceName: '客厅平板' } },
    );

    const hint = wrapper.find('[data-testid="webplane-control-hint"]');
    expect(hint.exists()).toBe(true);
    expect(hint.text()).toContain('控制权在 客厅平板');
    expect(wrapper.find('[data-testid="webplane-acquire-btn"]').exists()).toBe(true);
  });

  it('点击接管控制按钮调用 store.acquire', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'none' } },
      webui: { state: 'available', url: '/webui/sess-1/#/t=token123' },
    });

    const { wrapper, store } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'none' } });

    const acquireSpy = vi.spyOn(store, 'acquire').mockResolvedValue(true);
    // 引导条渲染链（webui 首轮探测 + detail 水合 + WS 快照）三路异步汇合，
    // 慢速 runner（Windows CI 实测）上可显著晚于 mountWithRoute 内的单次
    // flushPromises；重试窗口内整体执行「重新 find 当前 DOM→点击→断言」。
    // 断言语义为「点击至少触发一次 acquire」：重试循环内可能多次点击落在
    // 就绪后的按钮上，exactly-once 在重试形态下过度指定（曾致假失败）。
    await vi.waitFor(
      () => {
        const btn = wrapper.find('[data-testid="webplane-acquire-btn"]');
        expect(btn.exists()).toBe(true);
        btn.trigger('click');
        expect(acquireSpy.mock.calls.length).toBeGreaterThanOrEqual(1);
      },
      { timeout: 5000, interval: 50 },
    );
  }, 20000);

  it('WS control.state 事件驱动变为 you 后引导条消失', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'desktop' } },
      webui: { state: 'available', url: '/webui/sess-1/#/t=token123' },
    });

    const { wrapper } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'desktop' } });

    // 同文件 acquire 用例：webui 探测+detail 水合+WS 快照异步汇合，慢速 runner
    // 上可晚于单次 flushPromises——改 waitFor 轮询断言。
    await vi.waitFor(
      () => {
        expect(wrapper.find('[data-testid="webplane-control-hint"]').exists()).toBe(true);
      },
      { timeout: 5000, interval: 50 },
    );

    // acquire 成功后由 WS control.state 事件驱动 state==='you'（真实链路）
    const client = FakeWsClient.instances[FakeWsClient.instances.length - 1];
    client.opts.onEvent({ type: 'control.state', state: 'you' });
    await flushPromises();

    await vi.waitFor(
      () => {
        expect(wrapper.find('[data-testid="webplane-control-hint"]').exists()).toBe(false);
      },
      { timeout: 5000, interval: 50 },
    );
  });

  it('webuiUrl 为空（probing 探测中）时不显示引导条', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'desktop' } },
      webui: { state: 'probing' },
    });

    const { wrapper } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'desktop' } });

    expect(wrapper.find('[data-testid="webplane-probing"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="webplane-control-hint"]').exists()).toBe(false);
  });

  it('webui unavailable（无 URL）时不显示引导条', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'desktop' } },
      webui: { state: 'unavailable' },
    });

    const { wrapper } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'desktop' } });

    expect(wrapper.find('[data-testid="webplane-unavailable"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="webplane-control-hint"]').exists()).toBe(false);
  });

  it('会话非 running 时不显示引导条', async () => {
    mockEndpoints({
      detail: { cliType: 'pi', control: { state: 'desktop' } },
      webui: { state: 'available', url: '/webui/sess-1/#/t=token123' },
    });

    const { wrapper } = await mountWithRoute(pinia, { view: 'webplane' }, { attachedControl: { state: 'desktop' } });

    expect(wrapper.find('[data-testid="webplane-control-hint"]').exists()).toBe(true);

    // WS session.state 事件驱动会话离开 running（真实链路）
    const client = FakeWsClient.instances[FakeWsClient.instances.length - 1];
    client.opts.onEvent({ type: 'session.state', state: 'stopped' });
    await flushPromises();

    expect(wrapper.find('[data-testid="webplane-control-hint"]').exists()).toBe(false);
  });

});
