import { RefStamp, quoteStatusLabel, quoteTone } from '~/components/backoffice/ref-stamp';
import { formatEuros, orderRef } from '~/lib/format';
import { cn } from '~/lib/utils';

export type SlipQuote = {
  number: number;
  status: string;
  totalCents: number;
  replaces: { number: number } | null;
  replacedBy: { number: number } | null;
  order: { number: number } | null;
  lines: {
    quantity: number;
    unitPriceCents: number;
    lineTotalCents: number;
    requestedAreaM2: unknown;
    product: { ref: string; name: string };
  }[];
};

/**
 * A quote as the customer received it, printed like a slip: lines, total, and what happened to it since
 * (validated, replaced, cancelled). Voided slips fade back and are struck, the way paper copies get crossed out.
 */
export function QuoteSlip({ quote, className }: { quote: SlipQuote; className?: string }) {
  const voided = quote.status === 'SUPERSEDED' || quote.status === 'CANCELLED';
  return (
    <div className={cn('rounded-xl border bg-card', voided && 'opacity-70', className)}>
      <div className="flex items-center justify-between gap-3 border-b border-dashed px-4 py-3">
        <div className="flex items-center gap-2">
          <RefStamp tone={quoteTone(quote.status)}>Devis {quote.number}</RefStamp>
          {quote.replaces && (
            <span className="text-xs text-muted-foreground">remplace le devis {quote.replaces.number}</span>
          )}
        </div>
        <span className={cn('text-xs', quote.status === 'ACTIVE' ? 'text-brand' : 'text-muted-foreground')}>
          {quoteStatusLabel[quote.status]}
          {quote.replacedBy && ` par le devis ${quote.replacedBy.number}`}
        </span>
      </div>
      <table className="tabular w-full text-sm">
        <tbody>
          {quote.lines.map((line) => (
            <tr key={line.product.ref} className="align-baseline">
              <td className="py-2 pl-4 font-mono text-xs text-muted-foreground">{line.product.ref}</td>
              <td className="py-2 pl-3">
                <span className={cn(voided && 'line-through decoration-1')}>{line.product.name}</span>
                {line.requestedAreaM2 !== null && (
                  <span className="block text-xs text-muted-foreground">
                    pour {String(Number(line.requestedAreaM2)).replace('.', ',')} m²
                  </span>
                )}
              </td>
              <td className="py-2 pl-3 text-right whitespace-nowrap text-subtle-foreground">
                {line.quantity} × {formatEuros(line.unitPriceCents)}
              </td>
              <td className="py-2 pr-4 pl-3 text-right whitespace-nowrap">{formatEuros(line.lineTotalCents)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="flex items-center justify-between gap-3 border-t px-4 py-3">
        {quote.order ? (
          <RefStamp tone="confirmed">{orderRef(quote.order.number)}</RefStamp>
        ) : (
          <span className="text-xs text-muted-foreground">Total à payer</span>
        )}
        <span className={cn('tabular text-[15px] font-medium', voided && 'line-through decoration-1')}>
          {formatEuros(quote.totalCents)}
        </span>
      </div>
    </div>
  );
}
