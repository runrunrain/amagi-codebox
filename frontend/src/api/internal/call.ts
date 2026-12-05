/**
 * API 调用共享包装器（仅 frontend/src/api 内部使用，勿向 views/stores 暴露）
 *
 * "log + rethrow" 错误处理语义：失败时打印带 `[api.<module>.<fn>]`
 * 操作上下文的日志，然后原样 rethrow——调用方拿到的 rejection 与直接调用
 * wails 绑定完全一致（不包装、不替换错误对象）。
 *
 */
export async function callApi<T>(context: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (error) {
    console.error(context, error);
    throw error;
  }
}
