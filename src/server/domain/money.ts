/**
 * Euro amounts are integers in cents everywhere; this is the only place they become text.
 * French format with plain spaces (WhatsApp renders them everywhere): 7400 → "74,00 €", 123450 → "1 234,50 €".
 */
export function formatEuros(cents: number): string {
  if (!Number.isInteger(cents)) throw new Error(`Amount in cents must be an integer, got ${cents}`);
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const euros = Math.floor(abs / 100)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const rest = (abs % 100).toString().padStart(2, '0');
  return `${sign}${euros},${rest} €`;
}
