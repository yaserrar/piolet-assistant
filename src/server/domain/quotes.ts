import 'server-only';
import { z } from 'zod';
import type { Prisma } from '~/generated/prisma/client';
import { prisma } from '~/server/config/prisma';
import { DomainError } from './errors';
import { piecesForArea } from './quantity';
import type { OrderDto, QuoteDto } from './types';

// ─── Input ──────────────────────────────────────────────────────────────────

/** One line of a customer request: a product and either a number of pieces or an area to cover. */
export const quoteItemSchema = z
  .object({
    ref: z.string().trim().min(1).toUpperCase(),
    quantity: z.number().int().positive().max(10_000).optional(),
    areaM2: z.number().positive().max(100_000).optional(),
  })
  .refine((item) => (item.quantity === undefined) !== (item.areaM2 === undefined), {
    message: 'Give either quantity (pieces) or areaM2 (m² to cover), not both.',
  });

export const quoteItemsSchema = z.array(quoteItemSchema).min(1).max(20);

export type QuoteItemInput = z.input<typeof quoteItemSchema>;

// ─── Presenters ─────────────────────────────────────────────────────────────

const quoteInclude = {
  lines: { include: { product: true }, orderBy: { product: { ref: 'asc' } } },
  replaces: { select: { number: true } },
} satisfies Prisma.QuoteInclude;

type QuoteRow = Prisma.QuoteGetPayload<{ include: typeof quoteInclude }>;

function toQuoteDto(quote: QuoteRow): QuoteDto {
  return {
    id: quote.id,
    number: quote.number,
    status: quote.status,
    totalCents: quote.totalCents,
    replacesNumber: quote.replaces?.number ?? null,
    lines: quote.lines.map((line) => ({
      ref: line.product.ref,
      name: line.product.name,
      quantity: line.quantity,
      unitPriceCents: line.unitPriceCents,
      lineTotalCents: line.lineTotalCents,
      requestedAreaM2: line.requestedAreaM2 === null ? null : Number(line.requestedAreaM2),
      pieceAreaM2: Number(line.product.areaM2),
    })),
    createdAt: quote.createdAt.toISOString(),
  };
}

const orderInclude = {
  quote: { select: { number: true } },
  reservations: { include: { product: true }, orderBy: { product: { ref: 'asc' } } },
} satisfies Prisma.OrderInclude;

type OrderRow = Prisma.OrderGetPayload<{ include: typeof orderInclude }>;

export const orderReference = (number: number) => `CMD-${String(number).padStart(4, '0')}`;

function toOrderDto(order: OrderRow): OrderDto {
  return {
    id: order.id,
    reference: orderReference(order.number),
    quoteNumber: order.quote.number,
    totalCents: order.totalCents,
    lines: order.reservations.map((r) => ({ ref: r.product.ref, name: r.product.name, quantity: r.quantity })),
    createdAt: order.createdAt.toISOString(),
  };
}

// ─── Queries ────────────────────────────────────────────────────────────────

export async function getActiveQuote(conversationId: string): Promise<QuoteDto | null> {
  const quote = await prisma.quote.findFirst({
    where: { conversationId, status: 'ACTIVE' },
    include: quoteInclude,
  });
  return quote ? toQuoteDto(quote) : null;
}

// ─── Commands ───────────────────────────────────────────────────────────────

/**
 * Prices a request and makes it the conversation's current quote. The previous active quote, if any, becomes
 * SUPERSEDED ("Devis 2 • Remplace le devis 1"). Refuses unknown products and quantities above the stock.
 *
 * Messages of one conversation are processed one at a time (lock in the agent), so two quotes are never
 * created concurrently for the same conversation; the (conversationId, number) unique index backs that up.
 */
export async function createQuote(conversationId: string, items: QuoteItemInput[]): Promise<QuoteDto> {
  const request = quoteItemsSchema.safeParse(items);
  if (!request.success) {
    throw new DomainError('INVALID_REQUEST', request.error.issues[0]?.message ?? 'Demande invalide.', {
      issues: request.error.issues.map((i) => i.message),
    });
  }

  const refs = request.data.map((item) => item.ref);
  if (new Set(refs).size !== refs.length) {
    throw new DomainError('INVALID_REQUEST', 'Chaque produit ne doit apparaître qu’une fois dans la demande.', {
      refs,
    });
  }

  return prisma.$transaction(async (tx) => {
    const products = await tx.product.findMany({ where: { ref: { in: refs }, active: true } });
    const unknown = refs.filter((ref) => !products.some((p) => p.ref === ref));
    if (unknown.length > 0) {
      const available = await tx.product.findMany({
        where: { active: true },
        select: { ref: true },
        orderBy: { ref: 'asc' },
      });
      throw new DomainError('UNKNOWN_PRODUCT', `Produit inconnu : ${unknown.join(', ')}.`, {
        unknown,
        available: available.map((p) => p.ref),
      });
    }

    const lines = request.data.map((item) => {
      const product = products.find((p) => p.ref === item.ref)!;
      const quantity = item.quantity ?? piecesForArea(item.areaM2!, product.areaM2.toString());
      return {
        product,
        quantity,
        unitPriceCents: product.priceCents,
        lineTotalCents: quantity * product.priceCents,
        requestedAreaM2: item.areaM2 ?? null,
      };
    });

    const shortages = lines
      .filter((line) => line.quantity > line.product.stock)
      .map((line) => ({ ref: line.product.ref, requested: line.quantity, available: line.product.stock }));
    if (shortages.length > 0) {
      throw new DomainError(
        'INSUFFICIENT_STOCK',
        shortages.map((s) => `${s.ref} : ${s.requested} demandées, ${s.available} en stock`).join(' ; '),
        { shortages },
      );
    }

    const previous = await tx.quote.findFirst({ where: { conversationId, status: 'ACTIVE' } });
    if (previous) await tx.quote.update({ where: { id: previous.id }, data: { status: 'SUPERSEDED' } });

    const last = await tx.quote.aggregate({ where: { conversationId }, _max: { number: true } });

    const quote = await tx.quote.create({
      data: {
        conversationId,
        number: (last._max.number ?? 0) + 1,
        totalCents: lines.reduce((sum, line) => sum + line.lineTotalCents, 0),
        replacesId: previous?.id ?? null,
        lines: {
          create: lines.map((line) => ({
            productId: line.product.id,
            quantity: line.quantity,
            unitPriceCents: line.unitPriceCents,
            lineTotalCents: line.lineTotalCents,
            requestedAreaM2: line.requestedAreaM2,
          })),
        },
      },
      include: quoteInclude,
    });
    return toQuoteDto(quote);
  });
}

export type ConfirmResult = { order: OrderDto; quote: QuoteDto; alreadyConfirmed: boolean };

/**
 * The customer validates a quote ("Je valide le devis 2"): the quote becomes CONFIRMED, the stock is taken and
 * an order with its reservations is created, all in one transaction. Without a number, the active quote.
 *
 * - Validating the same quote again returns the existing order (`alreadyConfirmed: true`), never a second one.
 * - A replaced or cancelled quote is refused, naming the current quote if there is one.
 * - Stock is decremented with a conditional update (stock >= quantity): two customers can never both get the
 *   last pieces. If stock ran out since the quote was made, everything rolls back and the quote stays active.
 */
export async function confirmQuote(conversationId: string, number?: number): Promise<ConfirmResult> {
  return prisma.$transaction(async (tx) => {
    const quote = await tx.quote.findFirst({
      where: number === undefined ? { conversationId, status: 'ACTIVE' } : { conversationId, number },
      include: { ...quoteInclude, order: { include: orderInclude } },
    });

    if (!quote) {
      if (number === undefined) throw new DomainError('NO_ACTIVE_QUOTE', 'Aucun devis en cours à valider.');
      throw new DomainError('QUOTE_NOT_FOUND', `Le devis ${number} n’existe pas.`, { number });
    }
    if (quote.status === 'CONFIRMED' && quote.order) {
      return { order: toOrderDto(quote.order), quote: toQuoteDto(quote), alreadyConfirmed: true };
    }
    if (quote.status === 'SUPERSEDED') {
      const active = await tx.quote.findFirst({ where: { conversationId, status: 'ACTIVE' } });
      throw new DomainError('QUOTE_SUPERSEDED', `Le devis ${quote.number} a été remplacé.`, {
        number: quote.number,
        activeNumber: active?.number ?? null,
      });
    }
    if (quote.status === 'CANCELLED') {
      throw new DomainError('QUOTE_CANCELLED', `Le devis ${quote.number} a été annulé.`, { number: quote.number });
    }

    // Claim the quote: only one transaction can move it from ACTIVE to CONFIRMED (row lock + condition).
    const claimed = await tx.quote.updateMany({
      where: { id: quote.id, status: 'ACTIVE' },
      data: { status: 'CONFIRMED' },
    });
    if (claimed.count === 0) {
      // Another request confirmed it a moment ago: answer with that order.
      const order = await tx.order.findUnique({ where: { quoteId: quote.id }, include: orderInclude });
      if (order) return { order: toOrderDto(order), quote: toQuoteDto(quote), alreadyConfirmed: true };
      throw new DomainError('NO_ACTIVE_QUOTE', `Le devis ${quote.number} n’est plus en cours.`);
    }

    // A product archived since the quote was made is no longer sold: the customer needs a new quote
    const archived = quote.lines.filter((line) => !line.product.active).map((line) => line.product.ref);
    if (archived.length > 0) {
      throw new DomainError('UNKNOWN_PRODUCT', `Produit plus disponible : ${archived.join(', ')}.`, {
        unknown: archived,
        number: quote.number,
      });
    }

    for (const line of quote.lines) {
      const taken = await tx.product.updateMany({
        where: { id: line.productId, stock: { gte: line.quantity } },
        data: { stock: { decrement: line.quantity } },
      });
      if (taken.count === 0) {
        const product = await tx.product.findUniqueOrThrow({ where: { id: line.productId } });
        const shortages = [{ ref: product.ref, requested: line.quantity, available: product.stock }];
        throw new DomainError(
          'INSUFFICIENT_STOCK',
          `${product.ref} : ${line.quantity} demandées, ${product.stock} en stock`,
          { shortages, number: quote.number },
        );
      }
    }

    const order = await tx.order.create({
      data: {
        conversationId,
        quoteId: quote.id,
        totalCents: quote.totalCents,
        reservations: {
          create: quote.lines.map((line) => ({ productId: line.productId, quantity: line.quantity })),
        },
      },
      include: orderInclude,
    });

    return { order: toOrderDto(order), quote: toQuoteDto({ ...quote, status: 'CONFIRMED' }), alreadyConfirmed: false };
  });
}

/** The customer says "Annuler": the active quote is cancelled. Stock is untouched (a quote reserves nothing). */
export async function cancelQuote(conversationId: string): Promise<QuoteDto> {
  return prisma.$transaction(async (tx) => {
    const quote = await tx.quote.findFirst({ where: { conversationId, status: 'ACTIVE' } });
    if (!quote) throw new DomainError('NO_ACTIVE_QUOTE', 'Aucun devis en cours à annuler.');
    const cancelled = await tx.quote.update({
      where: { id: quote.id },
      data: { status: 'CANCELLED' },
      include: quoteInclude,
    });
    return toQuoteDto(cancelled);
  });
}
