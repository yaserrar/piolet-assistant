'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import type { z } from 'zod';
import {
  CatalogueError,
  createProduct,
  editProduct,
  productCreateSchema,
  productEditSchema,
  productUpdateSchema,
  setProductActive,
  updateProduct,
} from '~/server/backoffice/catalogue';
import { logger } from '~/server/config/logger';

export type ProductFormState = { status: 'idle' | 'saved' | 'error'; message: string | null };

/** Quick edit from the table: price and stock */
export async function saveProduct(_previous: ProductFormState, form: FormData): Promise<ProductFormState> {
  const parsed = productUpdateSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { status: 'error', message: parsed.error.issues[0]?.message ?? 'Valeurs invalides' };
  await updateProduct(parsed.data);
  logger.info({ ref: parsed.data.ref, priceCents: parsed.data.price, stock: parsed.data.stock }, 'product updated');
  revalidatePath('/', 'layout');
  return { status: 'saved', message: 'Enregistré' };
}

export type EditorState = {
  message: string | null;
  fieldErrors: Partial<Record<'ref' | 'name' | 'area' | 'price' | 'stock' | 'keywords', string>>;
  values: Record<string, string>;
};

const fieldErrors = (error: z.ZodError): EditorState['fieldErrors'] =>
  Object.fromEntries(error.issues.map((i) => [String(i.path[0]), i.message]).reverse()); // first issue per field wins

const formValues = (form: FormData) =>
  Object.fromEntries([...form.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : '']));

/** Add a product: the assistant offers it from the next customer message */
export async function createProductAction(_previous: EditorState, form: FormData): Promise<EditorState> {
  const values = formValues(form);
  const parsed = productCreateSchema.safeParse(values);
  if (!parsed.success)
    return { message: 'Corrigez les champs signalés', fieldErrors: fieldErrors(parsed.error), values };
  try {
    await createProduct(parsed.data);
  } catch (error) {
    if (error instanceof CatalogueError) return { message: error.message, fieldErrors: { ref: error.message }, values };
    throw error;
  }
  logger.info({ ref: parsed.data.ref }, 'product created');
  revalidatePath('/', 'layout');
  redirect('/catalogue');
}

/** Edit everything but the reference */
export async function editProductAction(_previous: EditorState, form: FormData): Promise<EditorState> {
  const values = formValues(form);
  const parsed = productEditSchema.safeParse(values);
  if (!parsed.success)
    return { message: 'Corrigez les champs signalés', fieldErrors: fieldErrors(parsed.error), values };
  await editProduct(parsed.data);
  logger.info({ ref: parsed.data.ref }, 'product edited');
  revalidatePath('/', 'layout');
  redirect('/catalogue');
}

/** Archive or restore: archived products leave the assistant's catalogue, their history stays */
export async function setActiveAction(form: FormData) {
  const ref = String(form.get('ref') ?? '');
  const active = form.get('active') === 'true';
  if (!ref) return;
  await setProductActive(ref, active);
  logger.info({ ref, active }, active ? 'product restored' : 'product archived');
  revalidatePath('/', 'layout');
  redirect('/catalogue');
}
