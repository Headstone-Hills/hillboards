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

export const MIN_OPENING = 0.3;

/**
 * Apply a size or position change to a door or window, keeping it inside its wall and clear of its neighbours.
 * It cannot slide past a neighbour; a taller window lowers its sill only if the wall runs out.
 */
export function fitOpening(o: Opening, patch: Partial<Opening>, wallLen: number, wallHeight: number, openings: Opening[], margin = 0.05): Opening {
  const next = { ...o, ...patch };
  let lo = margin, hi = wallLen - margin;
  for (const n of openings) {
    if (n.wallId !== o.wallId || n.id === o.id) continue;
    if (n.t < o.t) lo = Math.max(lo, n.t + n.width / 2); else hi = Math.min(hi, n.t - n.width / 2);
  }
  const width = Math.min(Math.max(next.width, MIN_OPENING), Math.max(hi - lo, 0));
  const t = Math.max(lo + width / 2, Math.min(hi - width / 2, next.t));
  const top = wallHeight - 0.02;
  const height = Math.min(Math.max(next.height, MIN_OPENING), top);
  const sill = Math.max(0, Math.min(next.sill, top - height));
  return { ...next, width, t, height, sill };
}
