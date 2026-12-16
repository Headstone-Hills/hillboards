/** Aimed lights point at a spot on the floor; these turn that into the two angles people think in. */
type Vec2 = [number, number];
export const MIN_TILT = 5;

/** `turn`: compass direction on the floor, 0..360 (0 = +z). `tilt`: degrees below level, 90 = straight down. */
export function aimAngles(pos: Vec2, height: number, aim: Vec2): { turn: number; tilt: number } {
  const dx = aim[0] - pos[0], dz = aim[1] - pos[1];
  const turn = (Math.atan2(dx, dz) * 180) / Math.PI;
  return { turn: (turn + 360) % 360, tilt: (Math.atan2(height, Math.hypot(dx, dz)) * 180) / Math.PI };
}

export function aimPoint(pos: Vec2, height: number, turn: number, tilt: number): Vec2 {
  // a hair off vertical, so the direction is remembered when pointing straight down
  const t = (Math.max(MIN_TILT, Math.min(89.9, tilt)) * Math.PI) / 180, a = (turn * Math.PI) / 180;
  const d = height / Math.tan(t);
  return [pos[0] + Math.sin(a) * d, pos[1] + Math.cos(a) * d];
}
