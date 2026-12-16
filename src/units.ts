/** Projects are stored in metres (three.js units); everything the user reads or types is in feet. */
export const FOOT = 0.3048;
export const toFt = (m: number) => m / FOOT;
export const fromFt = (ft: number) => ft * FOOT;
/** A feet value for a number input, to two decimals. */
export const ftValue = (m: number) => Math.round(toFt(m) * 100) / 100;
/** 1.753 → 5′ 9″ */
export function fmtFt(m: number): string {
  const inches = Math.round(toFt(Math.abs(m)) * 12);
  const sign = m < 0 && inches ? '-' : '';
  return `${sign}${Math.floor(inches / 12)}′ ${inches % 12}″`;
}
