export type Vec2 = [number, number];

export interface WallLike {
  a: Vec2;
  b: Vec2;
}

/** Round a value to the nearest grid step (metres). */
export function snapToGrid(v: number, step: number): number {
  return Math.round(v / step) * step;
}

/**
 * Snap a point: existing wall endpoints win (within `radius`), then the grid.
 * Priority order follows the Home3D idea: corner/endpoint before grid.
 */
export function snapPoint(
  p: Vec2,
  walls: WallLike[],
  step: number,
  radius = 0.25,
  useGrid = true,
): Vec2 {
  let best: Vec2 | null = null;
  let bestD = radius;
  for (const w of walls) {
    for (const e of [w.a, w.b]) {
      const d = Math.hypot(e[0] - p[0], e[1] - p[1]);
      if (d <= bestD) {
        bestD = d;
        best = e;
      }
    }
  }
  if (best) return [best[0], best[1]];
  if (!useGrid) return [p[0], p[1]];
  return [snapToGrid(p[0], step), snapToGrid(p[1], step)];
}
