import { beforeEach, describe, expect, it } from 'vitest';
import { createConversation, resetDatabase, stockOf } from '~/test/db';
import { prisma } from '~/server/config/prisma';
import { DomainError, type DomainErrorCode } from './errors';
import { orderConfirmedMessage, quoteMessage } from './messages';
import { cancelQuote, confirmQuote, createQuote, getActiveQuote } from './quotes';

/** Runs `fn`, expects a DomainError with this code, returns it for further checks. */
async function domainError(fn: () => Promise<unknown>, code: DomainErrorCode) {
  const error = await fn().then(
    () => null,
    (e: unknown) => e,
  );
  expect(error).toBeInstanceOf(DomainError);
  expect((error as DomainError).code).toBe(code);
  return error as DomainError;
}

let conversationId: string;

beforeEach(async () => {
  await resetDatabase();
  conversationId = (await createConversation()).id;
});

describe('the scenario from the brief', () => {
  it('7 m² of standard plates, then 5 large moisture-resistant plates, then "Je valide le devis 2"', async () => {
    // « Il me faut sept mètres carrés de plaques standard. »
    const quote1 = await createQuote(conversationId, [{ ref: 'STD', areaM2: 7 }]);
    expect(quote1).toMatchObject({ number: 1, status: 'ACTIVE', totalCents: 2760, replacesNumber: null });
    expect(quote1.lines[0]).toMatchObject({ ref: 'STD', quantity: 3, unitPriceCents: 920, requestedAreaM2: 7 });

    // « Non, finalement cinq plaques hydrofuges grand format. »
    const quote2 = await createQuote(conversationId, [{ ref: 'HYD', quantity: 5 }]);
    expect(quote2).toMatchObject({ number: 2, status: 'ACTIVE', totalCents: 7400, replacesNumber: 1 });
    expect(quoteMessage(quote2)).toBe(
      'Devis 2 • Remplace le devis 1. Plaque hydrofuge grand format (HYD), 5 pièces à 14,80 € chacune. ' +
        'Total à payer 74,00 €. Pour commander, écrivez ou dites « Je valide le devis 2 ». ' +
        'Vous pouvez aussi modifier la demande ou répondre « Annuler ».',
    );
    // The first quote is void
    expect((await prisma.quote.findFirstOrThrow({ where: { conversationId, number: 1 } })).status).toBe('SUPERSEDED');

    // « Je valide le devis 2 »
    const { order, alreadyConfirmed } = await confirmQuote(conversationId, 2);
    expect(alreadyConfirmed).toBe(false);
    expect(order).toMatchObject({ reference: 'CMD-0001', quoteNumber: 2, totalCents: 7400 });
    expect(orderConfirmedMessage(order).startsWith('Votre commande est confirmée !')).toBe(true);

    // Stock is reserved: HYD 12 → 7, STD untouched (quote 1 was never confirmed)
    expect(await stockOf('HYD')).toBe(7);
    expect(await stockOf('STD')).toBe(40);
    expect(await prisma.reservation.findMany({ select: { quantity: true } })).toEqual([{ quantity: 5 }]);
    expect(await getActiveQuote(conversationId)).toBeNull();
  });
});

describe('createQuote', () => {
  it('prices several products in one quote', async () => {
    const quote = await createQuote(conversationId, [
      { ref: 'std', quantity: 2 },
      { ref: 'MINI', areaM2: 4.5 },
    ]);
    expect(quote.lines.map((l) => [l.ref, l.quantity, l.lineTotalCents])).toEqual([
      ['MINI', 3, 2670],
      ['STD', 2, 1840],
    ]);
    expect(quote.totalCents).toBe(4510);
  });

  it('refuses more than the stock and says how much is left', async () => {
    const error = await domainError(
      () => createQuote(conversationId, [{ ref: 'HYD', quantity: 13 }]),
      'INSUFFICIENT_STOCK',
    );
    expect(error.details).toEqual({ shortages: [{ ref: 'HYD', requested: 13, available: 12 }] });
    expect(await getActiveQuote(conversationId)).toBeNull();
  });

  it('accepts exactly the stock', async () => {
    await expect(createQuote(conversationId, [{ ref: 'HYD', quantity: 12 }])).resolves.toMatchObject({ number: 1 });
  });

  it('refuses an unknown product and lists the known ones', async () => {
    const error = await domainError(
      () => createQuote(conversationId, [{ ref: 'CIMENT', quantity: 1 }]),
      'UNKNOWN_PRODUCT',
    );
    expect(error.details).toEqual({ unknown: ['CIMENT'], available: ['HYD', 'MINI', 'STD'] });
  });

  it('refuses a line with both or neither of quantity and area, and the same product twice', async () => {
    await domainError(() => createQuote(conversationId, [{ ref: 'STD' }]), 'INVALID_REQUEST');
    await domainError(() => createQuote(conversationId, [{ ref: 'STD', quantity: 1, areaM2: 3 }]), 'INVALID_REQUEST');
    await domainError(() => createQuote(conversationId, [{ ref: 'STD', quantity: 0 }]), 'INVALID_REQUEST');
    await domainError(() => createQuote(conversationId, []), 'INVALID_REQUEST');
    await domainError(
      () =>
        createQuote(conversationId, [
          { ref: 'STD', quantity: 1 },
          { ref: 'std', quantity: 2 },
        ]),
      'INVALID_REQUEST',
    );
  });

  it('keeps the old quote active when the new request is refused', async () => {
    await createQuote(conversationId, [{ ref: 'STD', quantity: 1 }]);
    await domainError(() => createQuote(conversationId, [{ ref: 'HYD', quantity: 99 }]), 'INSUFFICIENT_STOCK');
    expect(await getActiveQuote(conversationId)).toMatchObject({ number: 1, status: 'ACTIVE' });
  });

  it('numbers quotes per conversation', async () => {
    const other = await createConversation('212600000002');
    await createQuote(conversationId, [{ ref: 'STD', quantity: 1 }]);
    await createQuote(conversationId, [{ ref: 'STD', quantity: 2 }]);
    expect(await createQuote(other.id, [{ ref: 'STD', quantity: 1 }])).toMatchObject({
      number: 1,
      replacesNumber: null,
    });
  });

  it('keeps the price of the quote when the catalogue price changes later', async () => {
    await createQuote(conversationId, [{ ref: 'STD', quantity: 2 }]);
    await prisma.product.update({ where: { ref: 'STD' }, data: { priceCents: 1000 } });
    expect(await getActiveQuote(conversationId)).toMatchObject({ totalCents: 1840 });
  });
});

describe('confirmQuote', () => {
  it('confirms the active quote when no number is given', async () => {
    await createQuote(conversationId, [{ ref: 'MINI', quantity: 4 }]);
    const { order } = await confirmQuote(conversationId);
    expect(order.quoteNumber).toBe(1);
    expect(await stockOf('MINI')).toBe(16);
  });

  it('validating the same quote twice returns the same order and takes the stock once', async () => {
    await createQuote(conversationId, [{ ref: 'HYD', quantity: 5 }]);
    const first = await confirmQuote(conversationId, 1);
    const second = await confirmQuote(conversationId, 1);
    expect(second.alreadyConfirmed).toBe(true);
    expect(second.order.id).toBe(first.order.id);
    expect(await prisma.order.count()).toBe(1);
    expect(await stockOf('HYD')).toBe(7);
  });

  it('two simultaneous validations create one order', async () => {
    await createQuote(conversationId, [{ ref: 'HYD', quantity: 5 }]);
    const results = await Promise.allSettled([confirmQuote(conversationId, 1), confirmQuote(conversationId, 1)]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
    expect(await prisma.order.count()).toBe(1);
    expect(await stockOf('HYD')).toBe(7);
  });

  it('refuses a replaced quote and names the current one', async () => {
    await createQuote(conversationId, [{ ref: 'STD', areaM2: 7 }]);
    await createQuote(conversationId, [{ ref: 'HYD', quantity: 5 }]);
    const error = await domainError(() => confirmQuote(conversationId, 1), 'QUOTE_SUPERSEDED');
    expect(error.details).toEqual({ number: 1, activeNumber: 2 });
    expect(await stockOf('STD')).toBe(40);
  });

  it('refuses a cancelled, a missing, or no quote at all', async () => {
    await domainError(() => confirmQuote(conversationId), 'NO_ACTIVE_QUOTE');
    await domainError(() => confirmQuote(conversationId, 7), 'QUOTE_NOT_FOUND');
    await createQuote(conversationId, [{ ref: 'STD', quantity: 1 }]);
    await cancelQuote(conversationId);
    await domainError(() => confirmQuote(conversationId, 1), 'QUOTE_CANCELLED');
  });

  it('cannot confirm another customer’s quote', async () => {
    await createQuote(conversationId, [{ ref: 'STD', quantity: 1 }]);
    const stranger = await createConversation('212600000099');
    await domainError(() => confirmQuote(stranger.id, 1), 'QUOTE_NOT_FOUND');
    expect(await stockOf('STD')).toBe(40);
  });

  it('rolls everything back when the stock ran out since the quote was made', async () => {
    const other = await createConversation('212600000002');
    await createQuote(conversationId, [{ ref: 'HYD', quantity: 8 }]);
    await createQuote(other.id, [{ ref: 'HYD', quantity: 8 }]);
    await confirmQuote(other.id, 1); // HYD 12 → 4

    const error = await domainError(() => confirmQuote(conversationId, 1), 'INSUFFICIENT_STOCK');
    expect(error.details).toMatchObject({ shortages: [{ ref: 'HYD', requested: 8, available: 4 }] });
    expect(await stockOf('HYD')).toBe(4);
    expect(await getActiveQuote(conversationId)).toMatchObject({ number: 1, status: 'ACTIVE' });
    expect(await prisma.order.count()).toBe(1);
  });

  it('takes every product of a multi-line quote, or none', async () => {
    await createQuote(conversationId, [
      { ref: 'STD', quantity: 10 },
      { ref: 'HYD', quantity: 6 },
    ]);
    await prisma.product.update({ where: { ref: 'HYD' }, data: { stock: 2 } });
    await domainError(() => confirmQuote(conversationId), 'INSUFFICIENT_STOCK');
    expect(await stockOf('STD')).toBe(40);
    expect(await prisma.reservation.count()).toBe(0);
  });
});

describe('cancelQuote', () => {
  it('cancels the active quote and leaves the stock alone', async () => {
    await createQuote(conversationId, [{ ref: 'STD', quantity: 3 }]);
    expect(await cancelQuote(conversationId)).toMatchObject({ number: 1, status: 'CANCELLED' });
    expect(await getActiveQuote(conversationId)).toBeNull();
    expect(await stockOf('STD')).toBe(40);
  });

  it('says when there is nothing to cancel', async () => {
    await domainError(() => cancelQuote(conversationId), 'NO_ACTIVE_QUOTE');
  });

  it('a new request after a cancellation starts a new quote that replaces nothing', async () => {
    await createQuote(conversationId, [{ ref: 'STD', quantity: 3 }]);
    await cancelQuote(conversationId);
    expect(await createQuote(conversationId, [{ ref: 'MINI', quantity: 1 }])).toMatchObject({
      number: 2,
      replacesNumber: null,
    });
  });
});
