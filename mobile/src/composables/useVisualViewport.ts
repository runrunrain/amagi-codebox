/** 可见区域的高度和上下偏移由会话容器和弹层共用。旧版 WebView 回退到窗口高度。 */
import { onBeforeUnmount, onMounted } from 'vue';

let listenerCount = 0;
let frame = 0;
let settle = 0;

function resetVars() {
  const root = document.documentElement;
  for (const key of ['--vvh', '--vv-offset', '--vv-bottom']) root.style.removeProperty(key);
  delete root.dataset.compactViewport;
}

function writeVars(): void {
  const vv = window.visualViewport;
  const root = document.documentElement;
  // During an intentional pinch zoom, let the browser pan over the layout;
  // anchoring the workspace to each offset would make it chase the gesture.
  if (vv && vv.scale > 1.01) {
    resetVars();
    return;
  }
  // Native adjustResize and the visual viewport can update in different frames.
  // Intersect them so a stale IME offset cannot move the shell past the WebView.
  const layout = root.clientHeight || window.innerHeight;
  const height = Math.min(layout, Math.round(vv?.height || layout));
  if (height <= 0) return;
  const top = Math.min(layout - height, Math.max(0, Math.round(vv?.offsetTop || 0)));
  root.style.setProperty('--vvh', `${height}px`);
  root.style.setProperty('--vv-offset', `${top}px`);
  root.style.setProperty('--vv-bottom', `${layout - height - top}px`);
  root.toggleAttribute('data-compact-viewport', height < 340);
}

function refresh() {
  if (!frame) frame = window.requestAnimationFrame(() => {
    frame = 0;
    writeVars();
  });
  // Some WebViews omit the final viewport event after the IME animation.
  window.clearTimeout(settle);
  settle = window.setTimeout(writeVars, 320);
}

const events = ['resize', 'orientationchange', 'pageshow', 'focusin', 'focusout'] as const;

export function useVisualViewport(): void {
  onMounted(() => {
    listenerCount += 1;
    if (listenerCount > 1) return;
    writeVars();
    for (const event of events) window.addEventListener(event, refresh);
    window.visualViewport?.addEventListener('resize', refresh);
    window.visualViewport?.addEventListener('scroll', refresh);
  });

  onBeforeUnmount(() => {
    listenerCount = Math.max(0, listenerCount - 1);
    if (listenerCount === 0) {
      for (const event of events) window.removeEventListener(event, refresh);
      window.visualViewport?.removeEventListener('resize', refresh);
      window.visualViewport?.removeEventListener('scroll', refresh);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(settle);
      frame = 0;
      resetVars();
    }
  });
}
