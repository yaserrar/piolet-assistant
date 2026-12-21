import { DomainError } from './errors';

/**
 * Areas are compared in hundredths of m² (integers), so the division never suffers from floating point:
 * 4,5 m² of 1,5 m² pieces is exactly 3 pieces, not 3.0000000000000004 rounded up to 4.
 */
export function toHundredths(areaM2: number | string): number {
  const value = typeof areaM2 === 'string' ? Number(areaM2.trim().replace(',', '.')) : areaM2;
  if (!Number.isFinite(value) || value <= 0) {
    throw new DomainError('INVALID_REQUEST', `La surface doit être un nombre positif (reçu : ${String(areaM2)}).`);
  }
  return Math.round(value * 100);
}

/** Number of pieces needed to cover an area: always rounded up (7 m² of 3 m² plates → 3 plates). */
export function piecesForArea(areaM2: number | string, pieceAreaM2: number | string): number {
  const needed = toHundredths(areaM2);
  const perPiece = toHundredths(pieceAreaM2);
  return Math.ceil(needed / perPiece);
}
