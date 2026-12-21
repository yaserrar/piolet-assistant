import Link from 'next/link';
import { EmptyState, PageHeader } from '~/components/backoffice/page-header';
import { RefStamp, quoteStatusLabel, quoteTone } from '~/components/backoffice/ref-stamp';
import { dateFormatters, formatEuros, formatPhone, orderRef } from '~/lib/format';
import { cn } from '~/lib/utils';
import { listQuotes } from '~/server/backoffice/queries';
import { env } from '~/server/config/env';

export const metadata = { title: 'Devis' };

export default async function QuotesPage() {
  const quotes = await listQuotes();
  const dates = dateFormatters(env.BACKOFFICE_TIMEZONE);
  const waiting = quotes.filter((q) => q.status === 'ACTIVE');

  return (
    <>
      <PageHeader
        title="Devis"
        meta={`${waiting.length} en attente du client · ${formatEuros(waiting.reduce((s, q) => s + q.totalCents, 0))} à valider`}
      />
      <div className="overflow-x-auto rounded-xl border bg-card">
        {quotes.length === 0 ? (
          <EmptyState>Aucun devis pour l’instant</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="h-10 border-b text-left text-xs text-muted-foreground">
                <th className="pl-5 font-normal">Devis</th>
                <th className="pl-4 font-normal">Client</th>
                <th className="pl-4 font-normal">Contenu</th>
                <th className="pl-4 font-normal">État</th>
                <th className="pl-4 text-right font-normal">Total</th>
                <th className="pr-5 pl-4 text-right font-normal">Créé</th>
              </tr>
            </thead>
            <tbody>
              {quotes.map((q) => {
                const voided = q.status === 'SUPERSEDED' || q.status === 'CANCELLED';
                return (
                  <tr key={q.id} className="relative h-14 border-b last:border-0 hover:bg-muted/50">
                    <td className="pl-5">
                      <Link
                        href={`/conversations/${q.conversation.id}`}
                        className="outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/40"
                      >
                        <RefStamp tone={quoteTone(q.status)}>Devis {q.number}</RefStamp>
                      </Link>
                    </td>
                    <td className="pl-4">
                      <span className="block">{q.conversation.profileName ?? formatPhone(q.conversation.waId)}</span>
                    </td>
                    <td className="tabular pl-4 font-mono text-xs text-subtle-foreground">
                      {q.lines.map((l) => `${l.quantity} ${l.product.ref}`).join(' + ')}
                    </td>
                    <td className="pl-4 text-xs">
                      <span className={cn(q.status === 'ACTIVE' ? 'text-brand' : 'text-subtle-foreground')}>
                        {quoteStatusLabel[q.status]}
                        {q.replacedBy && ` par le devis ${q.replacedBy.number}`}
                      </span>
                      {q.order && (
                        <RefStamp tone="confirmed" className="ml-2">
                          {orderRef(q.order.number)}
                        </RefStamp>
                      )}
                    </td>
                    <td
                      className={cn(
                        'tabular pl-4 text-right',
                        voided && 'text-muted-foreground line-through decoration-1',
                      )}
                    >
                      {formatEuros(q.totalCents)}
                    </td>
                    <td className="tabular pr-5 pl-4 text-right font-mono text-xs whitespace-nowrap text-muted-foreground">
                      {dates.when(q.createdAt)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
