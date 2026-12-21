'use client';

import { useActionState } from 'react';
import { saveProduct, type ProductFormState } from './actions';

const input =
  'tabular h-9 rounded-lg border border-input bg-card px-3 text-right text-sm transition-colors duration-150 ease-out-quint outline-none focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-danger';

/** One catalogue row's editable fields: price and stock, saved together. */
export function ProductForm({ refCode, price, stock }: { refCode: string; price: string; stock: number }) {
  const [state, action, pending] = useActionState<ProductFormState, FormData>(saveProduct, {
    status: 'idle',
    message: null,
  });
  const invalid = state.status === 'error';

  return (
    <form action={action} className="flex items-center justify-end gap-3">
      <input type="hidden" name="ref" value={refCode} />
      <label className="flex items-center gap-2">
        <span className="sr-only">Prix unitaire en euros</span>
        <input
          name="price"
          defaultValue={price}
          inputMode="decimal"
          aria-invalid={invalid}
          className={`${input} w-24`}
        />
        <span className="text-xs text-muted-foreground">€</span>
      </label>
      <label className="flex items-center gap-2">
        <span className="sr-only">Stock</span>
        <input
          name="stock"
          defaultValue={stock}
          inputMode="numeric"
          aria-invalid={invalid}
          className={`${input} w-20`}
        />
        <span className="text-xs text-muted-foreground">pièces</span>
      </label>
      <button
        type="submit"
        disabled={pending}
        className="h-9 rounded-lg border border-input bg-card px-3 text-sm transition-[background-color,transform] duration-150 ease-out-quint hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none active:scale-[0.98] disabled:opacity-60"
      >
        {pending ? 'Enregistrement…' : 'Enregistrer'}
      </button>
      <span role="status" aria-live="polite" className={`w-20 text-xs ${invalid ? 'text-danger' : 'text-success'}`}>
        {state.message}
      </span>
    </form>
  );
}
