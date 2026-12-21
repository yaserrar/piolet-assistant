import 'server-only';
import { z } from 'zod';
import { Prisma } from '~/generated/prisma/client';
import { prisma } from '~/server/config/prisma';

/**
 * Catalogue management from the back-office. The assistant reads the catalogue live (tools, search, quotes),
 * so every change applies to the next customer message. Products are archived, never deleted: quotes, orders
 * and reservations keep pointing at them, and history must stay readable.
 */

/** "9,20" or "9.20" (euros) → cents */
const euros = z
  .string()
  .trim()
  .min(1, 'Prix requis')
  .regex(/^\d{1,5}([.,]\d{1,2})?$/, 'Prix invalide : par exemple 9,20')
  .transform((v) => Math.round(Number(v.replace(',', '.')) * 100))
  .refine((cents) => cents > 0, 'Le prix doit être supérieur à zéro');

const stock = z.coerce
  .number({ error: 'Stock invalide' })
  .int('Stock invalide : un nombre entier')
  .min(0, 'Le stock ne peut pas être négatif')
  .max(100_000, 'Stock trop grand');

/** "3" or "1,5" m² per piece */
const area = z
  .string()
  .trim()
  .min(1, 'Surface requise')
  .regex(/^\d{1,3}([.,]\d{1,2})?$/, 'Surface invalide : par exemple 3 ou 1,5')
  .transform((v) => Number(v.replace(',', '.')))
  .refine((m2) => m2 > 0, 'La surface doit être supérieure à zéro');

/** One per line or comma separated; trimmed, deduplicated */
const keywords = z
  .string()
  .default('')
  .transform((v) => [
    ...new Set(
      v
        .split(/[\n,;]/)
        .map((k) => k.trim())
        .filter(Boolean),
    ),
  ])
  .refine((list) => list.length <= 20, 'Vingt mots-clés au plus')
  .refine((list) => list.every((k) => k.length <= 40), 'Un mot-clé fait 40 caractères au plus');

/** Quick edit from the catalogue table: price and stock only */
export const productUpdateSchema = z.object({ ref: z.string().min(1), price: euros, stock });

const productFields = {
  name: z.string().trim().min(1, 'Nom requis').min(2, 'Nom trop court').max(80, 'Nom trop long'),
  area,
  price: euros,
  stock,
  keywords,
};

export const productCreateSchema = z.object({
  ref: z
    .string()
    .trim()
    .min(1, 'Référence requise')
    .toUpperCase()
    .regex(/^[A-Z0-9-]{2,12}$/, 'Référence : 2 à 12 lettres, chiffres ou tirets, par exemple R48'),
  ...productFields,
});

/** Full edit: everything but the reference, which quotes and orders already show to customers */
export const productEditSchema = z.object({ ref: z.string().min(1), ...productFields });

export type ProductCreate = z.output<typeof productCreateSchema>;
export type ProductEdit = z.output<typeof productEditSchema>;

export class CatalogueError extends Error {
  constructor(
    message: string,
    public field?: string,
  ) {
    super(message);
  }
}

export async function updateProduct(input: z.output<typeof productUpdateSchema>) {
  return prisma.product.update({
    where: { ref: input.ref },
    data: { priceCents: input.price, stock: input.stock },
  });
}

export async function createProduct(input: ProductCreate) {
  try {
    return await prisma.product.create({
      data: {
        ref: input.ref,
        name: input.name,
        areaM2: input.area,
        priceCents: input.price,
        stock: input.stock,
        keywords: input.keywords,
      },
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      throw new CatalogueError(`La référence ${input.ref} existe déjà`, 'ref');
    }
    throw error;
  }
}

export async function editProduct(input: ProductEdit) {
  return prisma.product.update({
    where: { ref: input.ref },
    data: {
      name: input.name,
      areaM2: input.area,
      priceCents: input.price,
      stock: input.stock,
      keywords: input.keywords,
    },
  });
}

/** Archived products leave the assistant's catalogue; their quotes and orders stay as they were. */
export async function setProductActive(ref: string, active: boolean) {
  return prisma.product.update({ where: { ref }, data: { active } });
}

export async function getProductForEdit(ref: string) {
  return prisma.product.findUnique({
    where: { ref },
    include: { _count: { select: { quoteLines: true, reservations: true } } },
  });
}
