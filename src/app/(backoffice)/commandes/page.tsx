import Link from 'next/link';
import { EmptyState, PageHeader } from '~/components/backoffice/page-header';
import { RefStamp } from '~/components/backoffice/ref-stamp';
import { dateFormatters, formatEuros, formatPhone, orderRef } from '~/lib/format';
import { listOrders } from '~/server/backoffice/queries';
import { env } from '~/server/config/env';

export const metadata = { title: 'Commandes' };

export default async function OrdersPage() {
  const orders = await listOrders();
  const dates = dateFormatters(env.BACKOFFICE_TIMEZONE);
  const total = orders.reduce((s, o) => s + o.totalCents, 0);

  return (
    <>
      <PageHeader
        title="Commandes"
        meta={`${orders.length} ${orders.length > 1 ? 'commandes confirmées' : 'commande confirmée'} · ${formatEuros(total)} · stock réservé à la validation`}
      />
      <div className="overflow-x-auto rounded-xl border bg-card">
        {orders.length === 0 ? (
          <EmptyState>Aucune commande : elles apparaissent dès qu’un client valide un devis</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="h-10 border-b text-left text-xs text-muted-foreground">
                <th className="pl-5 font-normal">Commande</th>
                <th className="pl-4 font-normal">Client</th>
                <th className="pl-4 font-normal">Plaques réservées</th>
                <th className="pl-4 font-normal">Devis</th>
                <th className="pl-4 text-right font-normal">Total</th>
                <th className="pr-5 pl-4 text-right font-normal">Confirmée</th>
              </tr>
            </thead>
            <tbody>
              {orders.map((o) => (
                <tr key={o.id} className="relative h-14 border-b last:border-0 hover:bg-muted/50">
                  <td className="pl-5">
                    <Link
                      href={`/conversations/${o.conversation.id}`}
                      className="outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/40"
                    >
                      <RefStamp tone="confirmed">{orderRef(o.number)}</RefStamp>
                    </Link>
                  </td>
                  <td className="pl-4">
                    <span className="block">{o.conversation.profileName ?? formatPhone(o.conversation.waId)}</span>
                    <span className="tabular font-mono text-xs text-muted-foreground">
                      {formatPhone(o.conversation.waId)}
                    </span>
                  </td>
                  <td className="pl-4 text-subtle-foreground">
                    {o.reservations.map((r) => `${r.quantity} × ${r.product.name}`).join(', ')}
                  </td>
                  <td className="pl-4">
                    <RefStamp>Devis {o.quote.number}</RefStamp>
                  </td>
                  <td className="tabular pl-4 text-right font-medium">{formatEuros(o.totalCents)}</td>
                  <td className="tabular pr-5 pl-4 text-right font-mono text-xs whitespace-nowrap text-muted-foreground">
                    {dates.when(o.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </>
  );
}
