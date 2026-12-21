import { describe, expect, it } from 'vitest';
import { initialCatalogue } from '../../../prisma/catalogue';
import { bestMatch, matchProducts } from './catalogue';
import { DomainError } from './errors';
import { orderConfirmedMessage, quoteCancelledMessage, quoteMessage } from './messages';
import { formatEuros } from './money';
import { piecesForArea } from './quantity';
import type { QuoteDto } from './types';

describe('formatEuros', () => {
  it('formats cents the French way', () => {
    expect(formatEuros(7400)).toBe('74,00 €');
    expect(formatEuros(920)).toBe('9,20 €');
    expect(formatEuros(5)).toBe('0,05 €');
    expect(formatEuros(123450)).toBe('1 234,50 €');
  });

  it('refuses fractional cents', () => {
    expect(() => formatEuros(1.5)).toThrow();
  });
});

describe('piecesForArea', () => {
  it('rounds up to whole pieces (7 m² of 3 m² plates → 3)', () => {
    expect(piecesForArea(7, 3)).toBe(3);
    expect(piecesForArea(6, 3)).toBe(2);
    expect(piecesForArea(6.01, 3)).toBe(3);
  });

  it('is exact on decimal areas (no floating-point extra piece)', () => {
    expect(piecesForArea(4.5, 1.5)).toBe(3);
    expect(piecesForArea('4,5', '1.5')).toBe(3);
    expect(piecesForArea(0.3, 0.1)).toBe(3);
  });

  it('refuses zero, negative and non-numeric areas', () => {
    for (const bad of [0, -2, 'abc', Number.NaN]) {
      expect(() => piecesForArea(bad, 3)).toThrow(DomainError);
    }
  });
});

describe('matchProducts', () => {
  const refsFor = (query: string) => matchProducts(initialCatalogue, query).map((p) => p.ref);

  it('finds the standard plate', () => {
    expect(refsFor('sept mètres carrés de plaques standard')).toEqual(['STD']);
  });

  it('returns both moisture-resistant plates when the customer only says "hydrofuge"', () => {
    expect(refsFor('des plaques hydrofuges').sort()).toEqual(['HYD', 'MINI']);
  });

  it('ranks the large moisture-resistant plate first for "hydrofuges grand format"', () => {
    expect(refsFor('cinq plaques hydrofuges grand format')[0]).toBe('HYD');
  });

  it('matches a reference typed by the customer', () => {
    expect(refsFor('2 mini')).toEqual(['MINI']);
  });

  it('finds nothing for unrelated or empty requests', () => {
    expect(refsFor('du ciment')).toEqual([]);
    expect(refsFor('plaques')).toEqual([]);
  });
});

const quote = (overrides: Partial<QuoteDto>): QuoteDto => ({
  id: 'q',
  number: 1,
  status: 'ACTIVE',
  totalCents: 0,
  replacesNumber: null,
  lines: [],
  createdAt: '2026-12-21T00:00:00.000Z',
  ...overrides,
});

describe('quoteMessage', () => {
  it('matches the brief word for word for the replacement quote', () => {
    const message = quoteMessage(
      quote({
        number: 2,
        replacesNumber: 1,
        totalCents: 7400,
        lines: [
          {
            ref: 'HYD',
            name: 'Plaque hydrofuge grand format',
            quantity: 5,
            unitPriceCents: 1480,
            lineTotalCents: 7400,
            requestedAreaM2: null,
            pieceAreaM2: 3,
          },
        ],
      }),
    );
    expect(message).toBe(
      'Devis 2 • Remplace le devis 1. Plaque hydrofuge grand format (HYD), 5 pièces à 14,80 € chacune. ' +
        'Total à payer 74,00 €. Pour commander, écrivez ou dites « Je valide le devis 2 ». ' +
        'Vous pouvez aussi modifier la demande ou répondre « Annuler ».',
    );
  });

  it('explains the quantity when the customer asked by area', () => {
    const message = quoteMessage(
      quote({
        totalCents: 2760,
        lines: [
          {
            ref: 'STD',
            name: 'Plaque standard',
            quantity: 3,
            unitPriceCents: 920,
            lineTotalCents: 2760,
            requestedAreaM2: 7,
            pieceAreaM2: 3,
          },
        ],
      }),
    );
    expect(message).toContain('Devis 1 • Plaque standard (STD), 3 pièces à 9,20 € chacune');
    expect(message).toContain('pour couvrir 7 m² (3 m² par pièce)');
    expect(message).toContain('Total à payer 27,60 €');
    expect(message).toContain('« Je valide le devis 1 »');
  });

  it('lists several products one per line, and writes "1 pièce" in the singular', () => {
    const message = quoteMessage(
      quote({
        totalCents: 2730,
        lines: [
          {
            ref: 'HYD',
            name: 'Plaque hydrofuge grand format',
            quantity: 1,
            unitPriceCents: 1480,
            lineTotalCents: 1480,
            requestedAreaM2: null,
            pieceAreaM2: 3,
          },
          {
            ref: 'MINI',
            name: 'Plaque hydrofuge compacte',
            quantity: 1,
            unitPriceCents: 890,
            lineTotalCents: 890,
            requestedAreaM2: 1.5,
            pieceAreaM2: 1.5,
          },
        ],
      }),
    );
    expect(message).toBe(
      'Devis 1 •\n' +
        '- Plaque hydrofuge grand format (HYD), 1 pièce à 14,80 €\n' +
        '- Plaque hydrofuge compacte (MINI), 1 pièce à 8,90 €, pour couvrir 1,5 m² (1,5 m² par pièce)\n' +
        'Total à payer 27,30 €. Pour commander, écrivez ou dites « Je valide le devis 1 ». ' +
        'Vous pouvez aussi modifier la demande ou répondre « Annuler ».',
    );
  });
});

describe('order and cancellation messages', () => {
  it('starts with the confirmation sentence from the brief', () => {
    const message = orderConfirmedMessage({
      id: 'o',
      reference: 'CMD-0001',
      quoteNumber: 2,
      totalCents: 7400,
      lines: [{ ref: 'HYD', name: 'Plaque hydrofuge grand format', quantity: 5 }],
      createdAt: '2026-12-21T00:00:00.000Z',
    });
    expect(message.startsWith('Votre commande est confirmée !')).toBe(true);
    expect(message).toContain('CMD-0001');
    expect(message).toContain('74,00 €');
  });

  it('names the cancelled quote', () => {
    expect(quoteCancelledMessage(quote({ number: 3 }))).toContain('Le devis 3 est annulé');
  });
});

describe('bestMatch', () => {
  const best = (query: string) => bestMatch(initialCatalogue, query)?.ref ?? null;

  it('names the product the words clearly point to', () => {
    expect(best('12 m² de plaques hydrofuges compactes')).toBe('MINI');
    expect(best('cinq plaques hydrofuges grand format')).toBe('HYD');
    expect(best('plaques standard')).toBe('STD');
  });

  it('stays null on a tie, so the agent asks', () => {
    expect(best('des plaques hydrofuges')).toBeNull();
    expect(best('du ciment')).toBeNull();
  });
});
