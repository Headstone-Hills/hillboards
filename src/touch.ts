/**
 * Fingers on the 3D view. A mouse acts the moment it is pressed; a finger may turn out to be the start of a
 * drag or a pinch, so anything that creates something waits until the finger lifts without having moved.
 */
export interface PointerHooks {
  /** Would pressing here create or change something? Then a finger's press waits for a clean tap. */
  waits(e: PointerEvent): boolean;
  move(e: PointerEvent): void;
  press(e: PointerEvent): void;
  /** A second finger arrived or the system took the touch: put back whatever the first one was dragging. */
  abort(): void;
  /** Two fingers: where their middle is, how much they spread since last time and how far the middle moved. */
  pinch(x: number, y: number, ratio: number, dx: number, dy: number): void;
  pinchEnd(): void;
}

const SLOP = 10; // pixels a finger may wander and still count as a tap

export function bindPointer(canvas: HTMLElement, h: PointerHooks): void {
  const fingers = new Map<number, { x: number; y: number }>();
  let tap: { id: number; x: number; y: number } | null = null;
  let pair: { d: number; x: number; y: number } | null = null;
  let pinched = false; // stays set until every finger is up

  const measure = () => {
    const [a, b] = [...fingers.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.pointerType !== 'touch') return h.press(e);
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (fingers.size === 2) { tap = null; pinched = true; h.abort(); pair = measure(); return; }
    if (pinched) return;
    if (h.waits(e)) { tap = { id: e.pointerId, x: e.clientX, y: e.clientY }; return; }
    h.move(e);
    h.press(e);
  });

  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'touch') return h.move(e);
    if (!fingers.has(e.pointerId)) return;
    fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinched) {
      if (fingers.size < 2 || !pair) return;
      const now = measure();
      h.pinch(now.x, now.y, pair.d > 0 ? now.d / pair.d : 1, now.x - pair.x, now.y - pair.y);
      pair = now;
      return;
    }
    if (tap) { if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > SLOP) tap = null; return; }
    h.move(e);
  });

  // Capture phase: this runs before the handlers that finish drags.
  const lift = (e: PointerEvent) => {
    if (e.pointerType !== 'touch' || !fingers.delete(e.pointerId)) return;
    if (e.type === 'pointercancel') { tap = null; h.abort(); }
    if (tap?.id === e.pointerId) { tap = null; h.move(e); h.press(e); }
    if (fingers.size < 2 && pair) { pair = null; h.pinchEnd(); }
    if (!fingers.size) pinched = false;
  };
  window.addEventListener('pointerup', lift, true);
  window.addEventListener('pointercancel', lift, true);
}

/** Sets `touch`, `phone` and `landscape` on <body>, which the styles key off. */
export function watchLayout(onChange: () => void): void {
  const coarse = matchMedia('(pointer: coarse)');
  const apply = () => {
    const phone = coarse.matches ? Math.min(innerWidth, innerHeight) <= 600 : innerWidth <= 600;
    document.body.classList.toggle('touch', coarse.matches || phone);
    document.body.classList.toggle('phone', phone);
    document.body.classList.toggle('landscape', innerWidth > innerHeight);
    onChange();
  };
  addEventListener('resize', apply);
  coarse.addEventListener('change', apply);
  apply();
}
