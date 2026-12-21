/** Display helpers shared by the back-office pages. Pure: safe on the server and in the browser. */

export { formatEuros } from '~/server/domain/money';

/** WhatsApp IDs are digits only: 212612345678 → "+212 6 12 34 56 78", 33612345678 → "+33 6 12 34 56 78". */
export function formatPhone(waId: string): string {
  if (!/^\d+$/.test(waId)) return waId;
  const groups = (rest: string) => rest.replace(/^(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/, '$1 $2 $3 $4 $5');
  if (waId.startsWith('212') && waId.length === 12) return `+212 ${groups(waId.slice(3))}`;
  if (waId.startsWith('33') && waId.length === 11) return `+33 ${groups(waId.slice(2))}`;
  if (waId.startsWith('1') && waId.length === 11) return `+1 ${waId.slice(1, 4)} ${waId.slice(4, 7)} ${waId.slice(7)}`;
  return `+${waId}`;
}

export const orderRef = (number: number) => `CMD-${String(number).padStart(4, '0')}`;

export function dateFormatters(timeZone: string) {
  const time = new Intl.DateTimeFormat('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' });
  const day = new Intl.DateTimeFormat('fr-FR', { timeZone, day: 'numeric', month: 'short' });
  const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
  const month = new Intl.DateTimeFormat('fr-FR', { timeZone, month: 'long', year: 'numeric' });

  return {
    /** "14:32" today, "hier 14:32", "19 déc. 14:32" before */
    when(date: Date, now = new Date()) {
      const today = dayKey.format(now);
      const yesterday = dayKey.format(new Date(now.getTime() - 86_400_000));
      const key = dayKey.format(date);
      if (key === today) return time.format(date);
      if (key === yesterday) return `hier ${time.format(date)}`;
      return `${day.format(date)} ${time.format(date)}`;
    },
    time: (date: Date) => time.format(date),
    /** "Décembre 2026" */
    month: (date: Date) => {
      const label = month.format(date);
      return label.charAt(0).toUpperCase() + label.slice(1);
    },
  };
}
