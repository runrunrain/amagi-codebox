/**
 * 轻量 UI 状态存储（方案 §展示内核：UiStore 原样迁出 + delete）。
 *
 * - 内存态（sandbox iframe 无 localStorage，硬约束 §七.1）；不落任何持久化。
 * - get/set/version 契约与原 render.ts 内实现一致（UiStoreLike boolean 契约不变）。
 * - delete(k)：作用域退出清理用——实际删到键才推进 version（未命中不制造无效调度信号）。
 * - 视图维护自己创建的键清单，不引入第二种状态存储。
 */

export interface UiStoreLike {
  get: (k: string) => boolean | undefined
  set: (k: string, v: boolean) => void
}

export class UiStore implements UiStoreLike {
  private map = new Map<string, boolean>()
  /** 任何折叠态变化都会 +1；工具卡签名引用它以在嵌套展开后重建子树 */
  version = 0
  get(k: string): boolean | undefined {
    return this.map.get(k)
  }
  set(k: string, v: boolean): void {
    this.map.set(k, v)
    this.version++
  }
  /** 删除键；实际删除才推进 version。返回是否存在。 */
  delete(k: string): boolean {
    const had = this.map.delete(k)
    if (had) this.version++
    return had
  }
}
