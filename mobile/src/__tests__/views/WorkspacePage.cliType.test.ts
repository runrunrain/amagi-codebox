import { describe, expect, it } from 'vitest';
import router from '../../router';

describe('移动工作区的旧书签', () => {
  it.each(['terminal', 'timeline', 'webplane'])('清理 %s 视图参数并保留会话和其余参数', async view => {
    await router.push({ path: '/workspace/sess-1', query: { view, from: 'lobby' } });
    expect(router.currentRoute.value.path).toBe('/workspace/sess-1');
    expect(router.currentRoute.value.query).toEqual({ from: 'lobby' });
  });

  it('旧终端链接直接打开同一会话的网页', async () => {
    await router.push('/terminal/sess-2?view=terminal&from=bookmark');
    expect(router.currentRoute.value.fullPath).toBe('/workspace/sess-2?from=bookmark');
  });
});
