export const FINAL_LOCK_SHEEN_SEC = 0.65;

/**
 * Compute dynamic total AFP layer fabrication duration strictly clamped to [10.0s, 15.0s]:
 * - 8 plies  -> ~10.82s
 * - 16 plies -> ~12.50s
 * - 32 plies -> ~13.46s
 */
export function getFabricationDurationSec(plyCount: number): number {
  const n = Math.max(1, plyCount);
  const raw = 9.7 + n * 0.175 - Math.max(0, n - 16) * 0.115;
  return Number(Math.max(10.0, Math.min(15.0, raw)).toFixed(2));
}
