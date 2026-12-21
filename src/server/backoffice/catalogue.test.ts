import { beforeEach, describe, expect, it } from 'vitest';
import { createConversation, resetDatabase } from '~/test/db';
import { prisma } from '~/server/config/prisma';
import { searchProducts } from '~/server/domain/catalogue';
import { DomainError } from '~/server/domain/errors';
import { confirmQuote, createQuote } from '~/server/domain/quotes';
import {
  CatalogueError,
  createProduct,
  editProduct,
  productCreateSchema,
  productEditSchema,
  setProductActive,
} from './catalogue';

const rail = {
  ref: 'r48',
  name: 'Rail métallique 48 mm',
  area: '0,5',
  price: '3,40',
  stock: '30',
  keywords: 'rail, rail 48,\nossature, rail',
};

beforeEach(resetDatabase);

describe('product forms', () => {
  it('normalises what staff type: uppercase ref, French decimals, cents, deduplicated keywords', () => {
    expect(productCreateSchema.parse(rail)).toEqual({
      ref: 'R48',
      name: 'Rail métallique 48 mm',
      area: 0.5,
      price: 340,
      stock: 30,
      keywords: ['rail', 'rail 48', 'ossature'],
    });
  });

  it('says which fields are missing', () => {
    const result = productCreateSchema.safeParse({ ref: '', name: '', area: '', price: '', stock: '0' });
    const first = new Map<unknown, string>();
    for (const issue of result.error!.issues) if (!first.has(issue.path[0])) first.set(issue.path[0], issue.message);
    expect(Object.fromEntries(first)).toEqual({
      ref: 'Référence requise',
      name: 'Nom requis',
      area: 'Surface requise',
      price: 'Prix requis',
    });
  });

  it('explains every invalid field in French', () => {
    const result = productCreateSchema.safeParse({ ref: 'r 48!', name: 'R', area: '0', price: '0', stock: '-1' });
    expect(result.success).toBe(false);
    const messages = Object.fromEntries(result.error!.issues.map((i) => [i.path[0], i.message]));
    expect(messages).toMatchObject({
      ref: expect.stringContaining('Référence'),
      name: 'Nom trop court',
      area: 'La surface doit être supérieure à zéro',
      price: 'Le prix doit être supérieur à zéro',
      stock: 'Le stock ne peut pas être négatif',
    });
  });
});

describe('catalogue management', () => {
  it('a new product is found by the assistant and can be quoted at once', async () => {
    await createProduct(productCreateSchema.parse(rail));
    expect((await searchProducts('du rail pour une ossature')).bestMatch).toBe('R48');
    const { id } = await createConversation();
    const quote = await createQuote(id, [{ ref: 'R48', areaM2: 7 }]);
    expect(quote.lines[0]).toMatchObject({ ref: 'R48', quantity: 14, lineTotalCents: 14 * 340 });
  });

  it('refuses a reference that already exists', async () => {
    await expect(createProduct(productCreateSchema.parse({ ...rail, ref: 'std' }))).rejects.toBeInstanceOf(
      CatalogueError,
    );
  });

  it('edits everything but the reference', async () => {
    await editProduct(productEditSchema.parse({ ...rail, ref: 'STD', name: 'Plaque standard BA13', price: '9,90' }));
    expect(await prisma.product.findUniqueOrThrow({ where: { ref: 'STD' } })).toMatchObject({
      name: 'Plaque standard BA13',
      priceCents: 990,
      keywords: ['rail', 'rail 48', 'ossature'],
    });
  });

  it('an archived product leaves the assistant’s catalogue but keeps its history', async () => {
    const { id } = await createConversation();
    await createQuote(id, [{ ref: 'MINI', quantity: 2 }]);
    await confirmQuote(id, 1);
    await setProductActive('MINI', false);

    expect((await searchProducts('plaques hydrofuges compactes')).products.map((p) => p.ref)).not.toContain('MINI');
    await expect(createQuote(id, [{ ref: 'MINI', quantity: 1 }])).rejects.toMatchObject({ code: 'UNKNOWN_PRODUCT' });
    // The order placed before the archive is untouched
    expect(await prisma.reservation.count({ where: { product: { ref: 'MINI' } } })).toBe(1);

    await setProductActive('MINI', true);
    expect((await searchProducts('mini')).bestMatch).toBe('MINI');
  });

  it('a quote cannot be validated once one of its products is archived', async () => {
    const { id } = await createConversation();
    await createQuote(id, [{ ref: 'HYD', quantity: 5 }]);
    await setProductActive('HYD', false);
    const error = await confirmQuote(id, 1).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({ code: 'UNKNOWN_PRODUCT', details: { unknown: ['HYD'], number: 1 } });
    expect(await prisma.order.count()).toBe(0);
    expect((await prisma.product.findUniqueOrThrow({ where: { ref: 'HYD' } })).stock).toBe(12);
  });
});
