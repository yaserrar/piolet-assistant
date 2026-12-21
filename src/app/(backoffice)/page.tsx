import { CloseCircle, DocumentText, Microphone2, TickCircle, type Icon as IconsaxIcon } from 'iconsax-react';
import Link from 'next/link';
import { BoardStack } from '~/components/backoffice/board-stack';
import { EmptyState, Figure, PageHeader, Panel } from '~/components/backoffice/page-header';
import { RefStamp, quoteTone } from '~/components/backoffice/ref-stamp';
import { Icon } from '~/components/icon';
import { dateFormatters, formatEuros, orderRef } from '~/lib/format';
import { getOverview, type ActivityItem, type StockRow } from '~/server/backoffice/queries';
import { env } from '~/server/config/env';

export const metadata = { title: 'Vue d’ensemble' };

const LOW_STOCK = 6;

function change(current: number, previous: number, unit: (n: number) => string) {
  const diff = current - previous;
  if (previous === 0 && current === 0) return 'aucune le mois dernier';
  if (diff === 0) return 'comme le mois dernier';
  return `${diff > 0 ? '+' : '−'}${unit(Math.abs(diff))} vs mois dernier`;
}

export default async function OverviewPage() {
  const data = await getOverview();
  const dates = dateFormatters(env.BACKOFFICE_TIMEZONE);
  const [month, year] = dates.month(new Date()).split(' ');
  const maxStock = Math.max(...data.stock.map((p) => p.stock + p.reserved), 1);

  return (
    <>
      <PageHeader
        title={
          <>
            {month} <span className="text-muted-foreground">{year}</span>
          </>
        }
        meta="Commandes passées par WhatsApp, devis en attente et état du parc à plaques"
      />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Figure
          label="Commandes confirmées"
          value={data.orders.count}
          note={change(data.orders.count, data.orders.previousCount, (n) => `${n}`)}
        />
        <Figure
          label="Chiffre confirmé"
          value={formatEuros(data.orders.totalCents)}
          note={change(data.orders.totalCents, data.orders.previousTotalCents, formatEuros)}
        />
        <Figure
          label="Devis en attente"
          value={data.activeQuotes.count}
          note={
            data.activeQuotes.count
              ? `${formatEuros(data.activeQuotes.totalCents)} à valider par les clients`
              : 'aucun devis ouvert'
          }
        />
        <Figure
          label="Clients actifs"
          value={data.activeConversations}
          note={`sur 7 jours · ${data.voiceNotes} ${data.voiceNotes > 1 ? 'notes vocales' : 'note vocale'}`}
        />
      </div>

      <div className="mt-6 grid gap-6 xl:grid-cols-[minmax(0,2fr)_minmax(320px,1fr)]">
        <Panel title="Parc à plaques" meta="une plaque dessinée par pièce en stock">
          <div className="grid gap-x-8 gap-y-10 px-5 pt-8 pb-6 sm:grid-cols-3">
            {data.stock.map((product) => (
              <StockPile key={product.id} product={product} maxStock={maxStock} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-t px-5 py-4 text-xs text-muted-foreground">
            <span className="flex items-center gap-2">
              <span className="size-2.5 rounded-[2px] bg-brand" /> Dans un devis en attente de validation
            </span>
            <span className="flex items-center gap-2">
              <span className="size-2.5 rounded-[2px] bg-board-standard ring-1 ring-board-standard-edge" /> Standard
            </span>
            <span className="flex items-center gap-2">
              <span className="size-2.5 rounded-[2px] bg-board-hydro ring-1 ring-board-hydro-edge" /> Hydrofuge
            </span>
          </div>
        </Panel>

        <Panel title="Activité récente">
          {data.activity.length === 0 ? (
            <EmptyState>Rien pour l’instant : les échanges WhatsApp apparaîtront ici</EmptyState>
          ) : (
            <ol className="flex flex-col py-2">
              {data.activity.map((item, i) => (
                <ActivityRow key={i} item={item} when={dates.when(item.at)} />
              ))}
            </ol>
          )}
        </Panel>
      </div>
    </>
  );
}

function StockPile({ product, maxStock }: { product: StockRow; maxStock: number }) {
  const low = product.stock <= LOW_STOCK;
  return (
    <div className="flex flex-col gap-4">
      <BoardStack
        stock={product.stock}
        pending={product.inPendingQuotes}
        maxStock={maxStock}
        areaM2={product.areaM2}
        kind={product.kind}
        className="text-foreground"
      />
      <div className="flex flex-col gap-1.5">
        <div className="flex flex-col items-start gap-1.5">
          <RefStamp>{product.ref}</RefStamp>
          <span className="text-sm">{product.name}</span>
        </div>
        <p className="flex items-baseline gap-2">
          <span className="tabular text-2xl font-medium">{product.stock}</span>
          <span className="text-sm text-subtle-foreground">en stock</span>
          {low && <span className="text-xs text-warning">stock bas</span>}
        </p>
        <dl className="tabular grid grid-cols-[1fr_auto] gap-y-1 text-xs text-muted-foreground">
          <dt>Dans des devis en attente</dt>
          <dd className={product.inPendingQuotes ? 'text-brand' : undefined}>{product.inPendingQuotes}</dd>
          <dt>Réservées ce mois</dt>
          <dd>{product.reserved}</dd>
          <dt>{String(product.areaM2).replace('.', ',')} m² par pièce</dt>
          <dd>{formatEuros(product.priceCents)}</dd>
        </dl>
      </div>
    </div>
  );
}

const activityIcon: Record<ActivityItem['kind'], IconsaxIcon> = {
  order: TickCircle,
  quote: DocumentText,
  voice: Microphone2,
  failed: CloseCircle,
};

function ActivityRow({ item, when }: { item: ActivityItem; when: string }) {
  return (
    <li>
      <Link
        href={`/conversations/${item.conversationId}`}
        className="flex gap-3 px-5 py-2.5 transition-colors duration-150 ease-out-quint hover:bg-muted/60 focus-visible:bg-muted focus-visible:outline-none"
      >
        <Icon
          as={activityIcon[item.kind]}
          variant="Linear"
          size={18}
          className={`mt-0.5 shrink-0 ${item.kind === 'failed' ? 'text-danger' : 'text-muted-foreground'}`}
        />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-baseline justify-between gap-3">
            <span className="truncate text-sm">{item.customer}</span>
            <span className="tabular shrink-0 font-mono text-xs text-muted-foreground">{when}</span>
          </div>
          <ActivityDetail item={item} />
        </div>
      </Link>
    </li>
  );
}

function ActivityDetail({ item }: { item: ActivityItem }) {
  switch (item.kind) {
    case 'order':
      return (
        <span className="flex items-center gap-2 text-xs text-subtle-foreground">
          <RefStamp tone="confirmed">{orderRef(item.number)}</RefStamp>
          Commande confirmée · {formatEuros(item.totalCents)}
        </span>
      );
    case 'quote':
      return (
        <span className="flex items-center gap-2 text-xs text-subtle-foreground">
          <RefStamp tone={quoteTone(item.status)}>Devis {item.number}</RefStamp>
          {formatEuros(item.totalCents)}
          {item.replaces ? ` · remplace le devis ${item.replaces}` : ''}
        </span>
      );
    case 'voice':
      return (
        <span className="truncate text-xs text-subtle-foreground">
          Note vocale · {item.transcript ? `« ${item.transcript} »` : 'en cours de transcription'}
        </span>
      );
    case 'failed':
      return (
        <span className="truncate text-xs text-danger">Réponse impossible · {item.error ?? 'erreur inconnue'}</span>
      );
  }
}
