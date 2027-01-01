import { useRef, type MouseEvent, type PointerEvent } from "react";

const START = 12; // px before a press becomes a drag
const ENOUGH = 56; // px that count as a swipe

/**
 * Sideways swipes, as handlers to spread on an element. The drag distance is put on it as
 * `--drag`, and the click a browser sends after a swipe is swallowed. The element needs
 * `touch-action: pan-y`, or the browser takes the gesture for itself.
 */
export function useSwipe(onLeft: () => void, onRight: () => void) {
  const press = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null);
  const swiped = useRef(false);

  const finish = (e: PointerEvent<HTMLElement>, act: boolean) => {
    const from = press.current;
    if (!from || from.id !== e.pointerId) return;
    press.current = null;
    if (!from.dragging) return;
    e.currentTarget.style.removeProperty("--drag");
    delete e.currentTarget.dataset.dragging;
    window.setTimeout(() => (swiped.current = false), 50);
    const dx = e.clientX - from.x;
    if (act && Math.abs(dx) >= ENOUGH) (dx < 0 ? onLeft : onRight)();
  };

  return {
    onPointerDown: (e: PointerEvent<HTMLElement>) => {
      if (!e.isPrimary || e.button !== 0) return;
      swiped.current = false;
      press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, dragging: false };
    },
    onPointerMove: (e: PointerEvent<HTMLElement>) => {
      const from = press.current;
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x;
      if (!from.dragging) {
        if (Math.abs(dx) < START || Math.abs(dx) < Math.abs(e.clientY - from.y) * 1.3) return;
        from.dragging = true;
        swiped.current = true;
        e.currentTarget.dataset.dragging = "";
        // A swipe that began on a button must not leave it focused for the next space bar.
        if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
        // Only now: capturing on press would take plain clicks away from the buttons.
        e.currentTarget.setPointerCapture(e.pointerId);
      }
      e.currentTarget.style.setProperty("--drag", `${dx * 0.5}px`);
    },
    onPointerUp: (e: PointerEvent<HTMLElement>) => finish(e, true),
    onPointerCancel: (e: PointerEvent<HTMLElement>) => finish(e, false),
    onClickCapture: (e: MouseEvent<HTMLElement>) => {
      if (!swiped.current) return;
      swiped.current = false;
      e.stopPropagation();
    },
  };
}
