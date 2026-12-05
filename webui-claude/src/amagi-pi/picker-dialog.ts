// Touching the quick slider while typing keeps the draft focused. Keyboards
// and the advanced sheet use the native dialog's modal focus management.
export function pickerDialog(trigger: HTMLButtonElement, panel: HTMLDialogElement, dismiss: () => void) {
  let editor: HTMLTextAreaElement | null = null
  const quick = () => panel.hasAttribute('popover') && panel.matches(':popover-open')
  const prepare = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' || !document.documentElement.classList.contains('mobile-session') ||
        !(document.activeElement instanceof HTMLTextAreaElement) || typeof panel.showPopover !== 'function') return
    editor = document.activeElement
    e.preventDefault()
  }
  const outside = (e: PointerEvent) => {
    if (quick() && e.target instanceof Node && !panel.contains(e.target) && !trigger.contains(e.target)) dismiss()
  }
  const escape = (e: KeyboardEvent) => {
    if (quick() && e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss() }
  }
  const clear = () => {
    if (quick()) panel.hidePopover()
    panel.removeAttribute('popover')
  }
  trigger.addEventListener('pointerdown', prepare)
  document.addEventListener('pointerdown', outside, true)
  document.addEventListener('keydown', escape, true)
  return {
    quick,
    show() {
      if (editor && editor === document.activeElement) {
        panel.popover = 'manual'
        panel.open = true
        panel.showPopover()
        editor.focus({ preventScroll: true })
      } else panel.showModal()
    },
    advanced() {
      if (!quick()) return
      clear()
      panel.open = false
      editor = null
      panel.showModal()
    },
    closed() {
      clear()
      const target = editor || trigger
      target.focus({ preventScroll: true })
      editor = null
    },
    dispose() {
      trigger.removeEventListener('pointerdown', prepare)
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape, true)
    },
  }
}
