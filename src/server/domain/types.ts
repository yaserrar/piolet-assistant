/** What the domain returns: plain data (no Prisma rows, no Decimal), safe to hand to the agent as JSON. */

export type ProductDto = {
  ref: string;
  name: string;
  /** m² covered by one piece */
  areaM2: number;
  priceCents: number;
  /** Pieces still available */
  stock: number;
};

export type QuoteStatus = 'ACTIVE' | 'SUPERSEDED' | 'CONFIRMED' | 'CANCELLED';

export type QuoteLineDto = {
  ref: string;
  name: string;
  quantity: number;
  unitPriceCents: number;
  lineTotalCents: number;
  /** m² the customer asked for, when they asked by area */
  requestedAreaM2: number | null;
  /** m² covered by one piece, to explain the quantity */
  pieceAreaM2: number;
};

export type QuoteDto = {
  id: string;
  number: number;
  status: QuoteStatus;
  totalCents: number;
  /** Number of the quote this one replaces ("Remplace le devis 1") */
  replacesNumber: number | null;
  lines: QuoteLineDto[];
  createdAt: string;
};

export type OrderDto = {
  id: string;
  /** Human-readable reference: CMD-0001 */
  reference: string;
  quoteNumber: number;
  totalCents: number;
  lines: { ref: string; name: string; quantity: number }[];
  createdAt: string;
};
