/**
 * Guess metres-per-unit for an imported room scan from its longest side.
 * A room is roughly 2–30 m across: up to ~35 means metres, up to ~3000 means centimetres,
 * and beyond that millimetres. Ambiguous cases are corrected with the Longest side field.
 */
export function guessScanScale(longestSide: number): number {
  return longestSide > 3000 ? 0.001 : longestSide > 35 ? 0.01 : 1;
}

/** Scale that makes a scan's longest side equal `realMetres`, given the current scale and measured length. */
export function rescaleToLength(currentScale: number, currentLongestMetres: number, realMetres: number): number {
  return currentScale * (realMetres / currentLongestMetres);
}

export type ScanFormat = 'glb' | 'obj' | 'usdz';

/** Pick the importer from the file name: .obj, .usdz/.usd/.usdc/.usda, otherwise glTF. */
export function scanFormatOf(fileName: string): ScanFormat {
  if (/\.obj$/i.test(fileName)) return 'obj';
  if (/\.(usdz|usdc|usda|usd)$/i.test(fileName)) return 'usdz';
  return 'glb';
}
