import type { Opening, Wall } from './store.ts';
import type { Vec2 } from './snap.ts';

export const wallLength = (w: Pick<Wall, 'a' | 'b'>) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);

export interface WallHit {
  wall: Wall;
  /** Distance along the wall from end `a` to the closest point. */
  t: number;
  dist: number;
}

/** Closest wall to a ground point within `maxDist`, with the position along it. */
export function nearestWall(p: Vec2, walls: Wall[], maxDist = 0.6): WallHit | null {
  let best: WallHit | null = null;
  for (const wall of walls) {
    const len = wallLength(wall);
    if (len < 1e-6) continue;
    const ux = (wall.b[0] - wall.a[0]) / len;
    const uz = (wall.b[1] - wall.a[1]) / len;
    const t = Math.max(0, Math.min(len, (p[0] - wall.a[0]) * ux + (p[1] - wall.a[1]) * uz));
    const d = Math.hypot(wall.a[0] + ux * t - p[0], wall.a[1] + uz * t - p[1]);
    if (d <= maxDist && (!best || d < best.dist)) best = { wall, t, dist: d };
  }
  return best;
}

/** Keep an opening of `width` fully inside a wall of `len`; null if it cannot fit. */
export function clampT(t: number, width: number, len: number, margin = 0.05): number | null {
  if (width + margin * 2 > len) return null;
  return Math.max(width / 2 + margin, Math.min(len - width / 2 - margin, t));
}

/** Does an opening at (`t`,`width`) collide with any other opening on the wall? */
export function overlaps(t: number, width: number, wallId: string, openings: Opening[], ignoreId?: string): boolean {
  return openings.some(
    (o) => o.wallId === wallId && o.id !== ignoreId && Math.abs(o.t - t) < (o.width + width) / 2,
  );
}

export const OPENING_DEFAULTS = {
  door: { width: 0.9144, height: 2.032, sill: 0 }, // 3′ × 6′ 8″
  window: { width: 1.2192, height: 1.2192, sill: 0.9144 }, // 4′ × 4′, sill 3′
} as const;
