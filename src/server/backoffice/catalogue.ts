import 'server-only';
import { z } from 'zod';
import { prisma } from '~/server/config/prisma';

/** What staff can change from the back-office. The assistant reads the catalogue live, so it applies at once. */
export const productUpdateSchema = z.object({
  ref: z.string().min(1),
  /** "9,20" or "9.20" (euros) */
  price: z
    .string()
    .trim()
    .regex(/^\d{1,5}([.,]\d{1,2})?$/, 'Prix invalide : par exemple 9,20')
    .transform((v) => Math.round(Number(v.replace(',', '.')) * 100)),
  stock: z.coerce
    .number({ error: 'Stock invalide' })
    .int('Stock invalide : un nombre entier')
    .min(0, 'Le stock ne peut pas être négatif')
    .max(100_000),
});

export async function updateProduct(input: z.output<typeof productUpdateSchema>) {
  return prisma.product.update({
    where: { ref: input.ref },
    data: { priceCents: input.price, stock: input.stock },
  });
}
