import 'server-only';
import { prisma } from '~/server/config/prisma';

/**
 * Read models for the back-office pages. Server Components call these directly: the back-office is server
 * rendered behind the login in src/proxy.ts, so there is no public API to go through.
 * Month boundaries are UTC months, close enough for a sales overview.
 */

const startOfMonth = (date: Date, offset = 0) =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + offset, 1));
const DAY = 86_400_000;

export async function getOverview(now = new Date()) {
  const month = startOfMonth(now);
  const previousMonth = startOfMonth(now, -1);
  const week = new Date(now.getTime() - 7 * DAY);

  const [ordersThisMonth, ordersLastMonth, activeQuotes, activeConversations, voiceNotes, stock, activity] =
    await Promise.all([
      prisma.order.aggregate({ where: { createdAt: { gte: month } }, _count: true, _sum: { totalCents: true } }),
      prisma.order.aggregate({
        where: { createdAt: { gte: previousMonth, lt: month } },
        _count: true,
        _sum: { totalCents: true },
      }),
      prisma.quote.aggregate({ where: { status: 'ACTIVE' }, _count: true, _sum: { totalCents: true } }),
      prisma.conversation.count({ where: { messages: { some: { createdAt: { gte: week } } } } }),
      prisma.message.count({ where: { type: 'AUDIO', createdAt: { gte: week } } }),
      getStock(month).then((rows) => rows.filter((p) => p.active)),
      getActivity(10),
    ]);

  return {
    month,
    orders: {
      count: ordersThisMonth._count,
      totalCents: ordersThisMonth._sum.totalCents ?? 0,
      previousCount: ordersLastMonth._count,
      previousTotalCents: ordersLastMonth._sum.totalCents ?? 0,
    },
    activeQuotes: { count: activeQuotes._count, totalCents: activeQuotes._sum.totalCents ?? 0 },
    activeConversations,
    voiceNotes,
    stock,
    activity,
  };
}

export type StockRow = Awaited<ReturnType<typeof getStock>>[number];

/** Each product with what is available, what sits in quotes not yet validated, and what was reserved. */
export async function getStock(reservedSince?: Date) {
  const [products, pending, reserved] = await Promise.all([
    prisma.product.findMany({ orderBy: { ref: 'asc' } }),
    prisma.quoteLine.groupBy({ by: ['productId'], where: { quote: { status: 'ACTIVE' } }, _sum: { quantity: true } }),
    prisma.reservation.groupBy({
      by: ['productId'],
      where: reservedSince ? { createdAt: { gte: reservedSince } } : {},
      _sum: { quantity: true },
    }),
  ]);
  return products.map((p) => ({
    id: p.id,
    ref: p.ref,
    name: p.name,
    areaM2: Number(p.areaM2),
    priceCents: p.priceCents,
    stock: p.stock,
    active: p.active,
    inPendingQuotes: pending.find((x) => x.productId === p.id)?._sum.quantity ?? 0,
    reserved: reserved.find((x) => x.productId === p.id)?._sum.quantity ?? 0,
    /** Moisture-resistant boards are green in the drawing, like the real thing */
    kind: /hydrofuge/i.test(p.name) ? ('hydro' as const) : ('standard' as const),
  }));
}

export type ActivityItem =
  | { kind: 'order'; at: Date; conversationId: string; customer: string; number: number; totalCents: number }
  | {
      kind: 'quote';
      at: Date;
      conversationId: string;
      customer: string;
      number: number;
      totalCents: number;
      replaces: number | null;
      status: string;
    }
  | { kind: 'voice'; at: Date; conversationId: string; customer: string; transcript: string | null }
  | { kind: 'failed'; at: Date; conversationId: string; customer: string; error: string | null };

const customerName = (c: { profileName: string | null; waId: string }) => c.profileName ?? c.waId;

/** What happened lately, newest first: orders, quotes, voice notes and failed turns. */
export async function getActivity(limit: number): Promise<ActivityItem[]> {
  const conversation = { select: { profileName: true, waId: true } } as const;
  const [orders, quotes, voice, failed] = await Promise.all([
    prisma.order.findMany({ orderBy: { createdAt: 'desc' }, take: limit, include: { conversation } }),
    prisma.quote.findMany({
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { conversation, replaces: { select: { number: true } } },
    }),
    prisma.message.findMany({
      where: { type: 'AUDIO' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { conversation },
    }),
    prisma.message.findMany({
      where: { status: 'FAILED' },
      orderBy: { createdAt: 'desc' },
      take: limit,
      include: { conversation },
    }),
  ]);

  const items: ActivityItem[] = [
    ...orders.map((o) => ({
      kind: 'order' as const,
      at: o.createdAt,
      conversationId: o.conversationId,
      customer: customerName(o.conversation),
      number: o.number,
      totalCents: o.totalCents,
    })),
    ...quotes.map((q) => ({
      kind: 'quote' as const,
      at: q.createdAt,
      conversationId: q.conversationId,
      customer: customerName(q.conversation),
      number: q.number,
      totalCents: q.totalCents,
      replaces: q.replaces?.number ?? null,
      status: q.status,
    })),
    ...voice.map((m) => ({
      kind: 'voice' as const,
      at: m.createdAt,
      conversationId: m.conversationId,
      customer: customerName(m.conversation),
      transcript: m.transcript,
    })),
    ...failed.map((m) => ({
      kind: 'failed' as const,
      at: m.createdAt,
      conversationId: m.conversationId,
      customer: customerName(m.conversation),
      error: m.error,
    })),
  ];
  return items.sort((a, b) => b.at.getTime() - a.at.getTime()).slice(0, limit);
}

export async function listConversations() {
  const conversations = await prisma.conversation.findMany({
    include: {
      messages: { orderBy: { createdAt: 'desc' }, take: 1 },
      quotes: { where: { status: 'ACTIVE' }, select: { number: true, totalCents: true } },
      orders: { orderBy: { createdAt: 'desc' }, take: 1, select: { number: true } },
      _count: { select: { messages: true, orders: true } },
    },
  });
  return conversations
    .map((c) => ({
      id: c.id,
      customer: customerName(c),
      waId: c.waId,
      lastMessage: c.messages[0] ?? null,
      lastActivity: c.messages[0]?.createdAt ?? c.createdAt,
      activeQuote: c.quotes[0] ?? null,
      lastOrder: c.orders[0]?.number ?? null,
      messageCount: c._count.messages,
      orderCount: c._count.orders,
    }))
    .sort((a, b) => b.lastActivity.getTime() - a.lastActivity.getTime());
}

export async function getConversation(id: string) {
  return prisma.conversation.findUnique({
    where: { id },
    include: {
      messages: { orderBy: { createdAt: 'asc' } },
      quotes: {
        orderBy: { number: 'asc' },
        include: {
          lines: { include: { product: true }, orderBy: { product: { ref: 'asc' } } },
          replaces: { select: { number: true } },
          replacedBy: { select: { number: true } },
          order: { select: { number: true } },
        },
      },
      orders: { orderBy: { createdAt: 'asc' }, include: { quote: { select: { number: true } } } },
    },
  });
}

export type ConversationDetail = NonNullable<Awaited<ReturnType<typeof getConversation>>>;

export async function listQuotes() {
  return prisma.quote.findMany({
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      conversation: { select: { id: true, profileName: true, waId: true } },
      lines: { include: { product: { select: { ref: true } } }, orderBy: { product: { ref: 'asc' } } },
      replaces: { select: { number: true } },
      replacedBy: { select: { number: true } },
      order: { select: { number: true } },
    },
  });
}

export async function listOrders() {
  return prisma.order.findMany({
    orderBy: { createdAt: 'desc' },
    take: 200,
    include: {
      conversation: { select: { id: true, profileName: true, waId: true } },
      quote: { select: { number: true } },
      reservations: {
        include: { product: { select: { ref: true, name: true } } },
        orderBy: { product: { ref: 'asc' } },
      },
    },
  });
}
