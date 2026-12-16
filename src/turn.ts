/**
 * A figure's saved position is under its hips, which is not the middle of the pose. To turn it about its middle,
 * the position has to move by the difference. `middle` is the offset from that position before any turning.
 */
type Vec2 = [number, number];

export function turnAbout(pos: Vec2, middle: Vec2, from: number, to: number): Vec2 {
  const rotate = ([x, z]: Vec2, a: number): Vec2 => [x * Math.cos(a) + z * Math.sin(a), -x * Math.sin(a) + z * Math.cos(a)];
  const before = rotate(middle, from), after = rotate(middle, to);
  return [pos[0] + before[0] - after[0], pos[1] + before[1] - after[1]];
}
