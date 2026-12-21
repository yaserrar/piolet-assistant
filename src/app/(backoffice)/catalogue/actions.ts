'use server';

import { revalidatePath } from 'next/cache';
import { productUpdateSchema, updateProduct } from '~/server/backoffice/catalogue';
import { logger } from '~/server/config/logger';

export type ProductFormState = { status: 'idle' | 'saved' | 'error'; message: string | null };

export async function saveProduct(_previous: ProductFormState, form: FormData): Promise<ProductFormState> {
  const parsed = productUpdateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Valeurs invalides' };
  await updateProduct(parsed.data);
  logger.info(
    { ref: parsed.data.ref, priceCents: parsed.data.price, stock: parsed.data.stock },
    'product updated from back-office',
  );
  revalidatePath('/', 'layout');
  return { status: 'saved', message: 'Enregistré' };
}
