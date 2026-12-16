/** Plain surfaces that fill the gaps left in a scanned room once its objects are removed. */
import type { WallPlane } from './segment.ts';

export type P2 = [number, number];
export interface Footprint {
  /** Corners of the floor, in order. */
  floor: P2[];
  /** Each wall's run, stretched to meet its neighbours, in the same order as the walls given. */
  walls: [P2, P2][];
}

const REACH = 1.8; // how far a wall may be stretched to meet the next one, metres
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** How far a point is from a run (not from the endless line through it). */
function offRun(p: P2, [a, b]: [P2, P2]): number {
  const dx = b[0] - a[0], dz = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1)));
  return dist(p, [a[0] + t * dx, a[1] + t * dz]);
}

/** Where the lines through two runs cross, or null if they are close to parallel. */
function crossing(a: [P2, P2], b: [P2, P2]): P2 | null {
  const r = [a[1][0] - a[0][0], a[1][1] - a[0][1]], s = [b[1][0] - b[0][0], b[1][1] - b[0][1]];
  const d = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(d) < 0.35 * Math.hypot(r[0], r[1]) * Math.hypot(s[0], s[1])) return null;
  const t = ((b[0][0] - a[0][0]) * s[1] - (b[0][1] - a[0][1]) * s[0]) / d;
  return [a[0][0] + t * r[0], a[0][1] + t * r[1]];
}

/** Join the detected walls, taken in turn around the room, into one outline. */
export function footprint(walls: Pick<WallPlane, 'a' | 'b' | 'outward'>[]): Footprint {
  const runs = walls.map((w) => [[...w.a], [...w.b]] as [P2, P2]);
  const order = walls.map((_, i) => i).sort((i, j) => Math.atan2(walls[i].outward[1], walls[i].outward[0]) - Math.atan2(walls[j].outward[1], walls[j].outward[0]));
  // corner k is where wall order[k] meets the next one, if they come close enough to share one
  const corners = order.map((i, k) => {
    const j = order[(k + 1) % order.length];
    const p = i === j ? null : crossing(runs[i], runs[j]);
    return p && offRun(p, runs[i]) < REACH && offRun(p, runs[j]) < REACH ? p : null;
  });
  const floor: P2[] = [];
  const trimmed = runs.map((r) => [...r] as [P2, P2]);
  order.forEach((i, k) => {
    const before = corners[(k + order.length - 1) % order.length], after = corners[k];
    // run each wall from corner to corner: that stretches short ones and trims ones that carry on through a doorway
    let start = before, end = after;
    const farFrom = (p: P2) => (dist(runs[i][0], p) > dist(runs[i][1], p) ? runs[i][0] : runs[i][1]);
    if (!start && !end) [start, end] = runs[i];
    start ??= farFrom(end!);
    end ??= farFrom(start);
    trimmed[i] = [[...start], [...end]];
    floor.push([...start]);
    if (!after) floor.push([...end]);
  });
  return { floor, walls: trimmed };
}

/** The typical colour (0–255 each) of a set of samples: the median, so a few stray objects don't tint it. */
export function medianColour(samples: ArrayLike<number>[]): [number, number, number] {
  if (!samples.length) return [160, 160, 160];
  const mid = (c: number) => samples.map((s) => s[c]).sort((a, b) => a - b)[samples.length >> 1];
  return [mid(0), mid(1), mid(2)];
}
