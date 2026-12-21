import { Microphone2 } from 'iconsax-react';
import Link from 'next/link';
import { EmptyState, PageHeader } from '~/components/backoffice/page-header';
import { RefStamp } from '~/components/backoffice/ref-stamp';
import { Icon } from '~/components/icon';
import { dateFormatters, formatEuros, formatPhone, orderRef } from '~/lib/format';
import { listConversations } from '~/server/backoffice/queries';
import { env } from '~/server/config/env';

export const metadata = { title: 'Conversations' };

export default async function ConversationsPage() {
  const conversations = await listConversations();
  const dates = dateFormatters(env.BACKOFFICE_TIMEZONE);

  return (
    <>
      <PageHeader
        title="Conversations"
        meta={`${conversations.length} ${conversations.length > 1 ? 'clients' : 'client'} · un fil WhatsApp par client, de la demande à la commande`}
      />
      <div className="overflow-hidden rounded-xl border bg-card">
        {conversations.length === 0 ? (
          <EmptyState>Aucune conversation : écrivez au numéro WhatsApp de l’assistant pour en démarrer une</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="h-10 border-b text-left text-xs text-muted-foreground">
                <th className="pl-5 font-normal">Client</th>
                <th className="pl-4 font-normal">Dernier message</th>
                <th className="hidden pl-4 font-normal lg:table-cell">Devis en attente</th>
                <th className="hidden pl-4 font-normal lg:table-cell">Dernière commande</th>
                <th className="pr-5 pl-4 text-right font-normal">Activité</th>
              </tr>
            </thead>
            <tbody>
              {conversations.map((c) => {
                const last = c.lastMessage;
                const preview = last ? (last.transcript ?? last.text ?? '') : '';
                return (
                  <tr key={c.id} className="group relative h-16 border-b last:border-0 hover:bg-muted/50">
                    <td className="pl-5">
                      <Link
                        href={`/conversations/${c.id}`}
                        className="flex flex-col gap-0.5 outline-none after:absolute after:inset-0 focus-visible:after:ring-3 focus-visible:after:ring-ring/40"
                      >
                        <span>{c.customer}</span>
                        <span className="tabular font-mono text-xs text-muted-foreground">{formatPhone(c.waId)}</span>
                      </Link>
                    </td>
                    <td className="max-w-[420px] pl-4">
                      <span className="flex items-center gap-2 text-subtle-foreground">
                        {last?.direction === 'OUTBOUND' && (
                          <span className="shrink-0 text-muted-foreground">Assistant :</span>
                        )}
                        {last?.type === 'AUDIO' && (
                          <Icon
                            as={Microphone2}
                            variant="Linear"
                            size={16}
                            className="shrink-0 text-muted-foreground"
                          />
                        )}
                        <span className="truncate">{preview || '—'}</span>
                      </span>
                    </td>
                    <td className="hidden pl-4 lg:table-cell">
                      {c.activeQuote ? (
                        <span className="flex items-center gap-2">
                          <RefStamp tone="active">Devis {c.activeQuote.number}</RefStamp>
                          <span className="tabular text-xs text-subtle-foreground">
                            {formatEuros(c.activeQuote.totalCents)}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="hidden pl-4 lg:table-cell">
                      {c.lastOrder ? (
                        <RefStamp tone="confirmed">{orderRef(c.lastOrder)}</RefStamp>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="tabular pr-5 pl-4 text-right font-mono text-xs whitespace-nowrap text-muted-foreground">
                      {dates.when(c.lastActivity)}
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
