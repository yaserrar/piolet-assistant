import { ArrowLeft2, Microphone2 } from 'iconsax-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Panel } from '~/components/backoffice/page-header';
import { QuoteSlip } from '~/components/backoffice/quote-slip';
import { RefStamp, quoteTone } from '~/components/backoffice/ref-stamp';
import { Icon } from '~/components/icon';
import { dateFormatters, formatEuros, formatPhone, orderRef } from '~/lib/format';
import { cn } from '~/lib/utils';
import { getConversation, type ConversationDetail } from '~/server/backoffice/queries';
import { env } from '~/server/config/env';

export const metadata = { title: 'Conversation' };

type Message = ConversationDetail['messages'][number];

export default async function ConversationPage({ params }: PageProps<'/conversations/[id]'>) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const conversation = await getConversation(id);
  if (!conversation) notFound();

  const dates = dateFormatters(env.BACKOFFICE_TIMEZONE);
  const customer = conversation.profileName ?? formatPhone(conversation.waId);

  // The assistant's quote and order messages are shown as slips, built from the database
  const quoteFor = (m: Message) => {
    const n = m.direction === 'OUTBOUND' ? /^Devis (\d+) •/.exec(m.text ?? '')?.[1] : undefined;
    return n ? conversation.quotes.find((q) => q.number === Number(n)) : undefined;
  };
  const orderFor = (m: Message) => {
    const n = m.direction === 'OUTBOUND' ? /Référence CMD-(\d+)/.exec(m.text ?? '')?.[1] : undefined;
    return n ? conversation.orders.find((o) => o.number === Number(n)) : undefined;
  };

  return (
    <>
      <Link
        href="/conversations"
        className="mb-6 inline-flex h-8 items-center gap-1.5 rounded-lg pr-2 text-sm text-subtle-foreground transition-colors duration-150 ease-out-quint hover:text-foreground"
      >
        <Icon as={ArrowLeft2} variant="Linear" size={16} /> Conversations
      </Link>

      <header className="flex flex-wrap items-end justify-between gap-4 pb-8">
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl leading-tight font-normal">{customer}</h1>
          <p className="tabular font-mono text-sm text-muted-foreground">
            {formatPhone(conversation.waId)} · premier message {dates.when(conversation.createdAt)}
          </p>
        </div>
      </header>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <section aria-label="Fil WhatsApp" className="flex flex-col gap-4 rounded-xl border bg-muted/40 p-5">
          {conversation.messages.map((m) => {
            const quote = quoteFor(m);
            const order = orderFor(m);
            const outbound = m.direction === 'OUTBOUND';
            return (
              <div key={m.id} className={cn('flex flex-col gap-1.5', outbound ? 'items-end' : 'items-start')}>
                <span className="px-1 text-xs text-muted-foreground">
                  {outbound ? 'Assistant' : customer} ·{' '}
                  <span className="tabular font-mono">{dates.time(m.createdAt)}</span>
                </span>
                {quote ? (
                  <QuoteSlip
                    quote={{ ...quote, replaces: quote.replaces, replacedBy: quote.replacedBy, order: quote.order }}
                    className="w-full max-w-[520px]"
                  />
                ) : order ? (
                  <div className="flex w-full max-w-[520px] items-center justify-between gap-3 rounded-xl border border-success/30 bg-card px-4 py-3">
                    <span className="flex items-center gap-2 text-sm">
                      <RefStamp tone="confirmed">{orderRef(order.number)}</RefStamp>
                      Commande confirmée, devis {order.quote.number}
                    </span>
                    <span className="tabular text-[15px] font-medium">{formatEuros(order.totalCents)}</span>
                  </div>
                ) : (
                  <Bubble message={m} outbound={outbound} />
                )}
                {m.status === 'FAILED' && (
                  <span className="max-w-[520px] px-1 text-xs text-danger">
                    {outbound ? 'Non remis' : 'Réponse impossible'} · {m.error}
                  </span>
                )}
              </div>
            );
          })}
        </section>

        <aside className="flex flex-col gap-6">
          <Panel title="Devis" meta={`${conversation.quotes.length}`}>
            <ul className="flex flex-col py-2">
              {conversation.quotes.length === 0 && (
                <li className="px-5 py-3 text-sm text-muted-foreground">Aucun devis</li>
              )}
              {[...conversation.quotes].reverse().map((q) => (
                <li key={q.id} className="flex h-11 items-center justify-between gap-3 px-5">
                  <RefStamp tone={quoteTone(q.status)}>Devis {q.number}</RefStamp>
                  <span className="truncate text-xs text-muted-foreground">
                    {q.lines.map((l) => `${l.quantity} ${l.product.ref}`).join(' + ')}
                  </span>
                  <span
                    className={cn(
                      'tabular text-sm',
                      q.status !== 'ACTIVE' && q.status !== 'CONFIRMED' && 'text-muted-foreground line-through',
                    )}
                  >
                    {formatEuros(q.totalCents)}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Commandes" meta={`${conversation.orders.length}`}>
            <ul className="flex flex-col py-2">
              {conversation.orders.length === 0 && (
                <li className="px-5 py-3 text-sm text-muted-foreground">Aucune commande</li>
              )}
              {conversation.orders.map((o) => (
                <li key={o.id} className="flex h-11 items-center justify-between gap-3 px-5">
                  <RefStamp tone="confirmed">{orderRef(o.number)}</RefStamp>
                  <span className="tabular font-mono text-xs text-muted-foreground">{dates.when(o.createdAt)}</span>
                  <span className="tabular text-sm">{formatEuros(o.totalCents)}</span>
                </li>
              ))}
            </ul>
          </Panel>
        </aside>
      </div>
    </>
  );
}

function Bubble({ message, outbound }: { message: Message; outbound: boolean }) {
  const base = 'max-w-[520px] rounded-xl px-4 py-2.5 text-[15px] leading-[22px] whitespace-pre-line';
  if (message.type === 'AUDIO') {
    return (
      <div className={cn(base, 'border bg-card')}>
        <span className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Icon as={Microphone2} variant="Linear" size={16} /> Note vocale, transcrite
        </span>
        <span>{message.transcript ? `« ${message.transcript} »` : 'Transcription en attente'}</span>
      </div>
    );
  }
  if (message.type === 'OTHER') {
    return <div className={cn(base, 'border bg-card text-muted-foreground')}>Pièce jointe non prise en charge</div>;
  }
  return (
    <div className={cn(base, outbound ? 'bg-foreground/[0.06]' : 'border bg-card')}>
      {message.text?.replace(/\*([^*\n]+)\*/g, '$1')}
    </div>
  );
}
