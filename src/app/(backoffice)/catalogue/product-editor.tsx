'use client';

import Link from 'next/link';
import { useActionState } from 'react';
import { cn } from '~/lib/utils';
import { createProductAction, editProductAction, type EditorState } from './actions';

type Initial = { ref: string; name: string; area: string; price: string; stock: string; keywords: string };

const input =
  'h-10 w-full rounded-lg border border-input bg-card px-3 text-[15px] transition-colors duration-150 ease-out-quint outline-none placeholder:text-muted-foreground focus-visible:border-brand focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-danger disabled:bg-muted disabled:text-muted-foreground';

function Field({
  label,
  hint,
  error,
  children,
  className,
}: {
  label: string;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn('flex flex-col gap-2', className)}>
      <span className="text-sm text-subtle-foreground">{label}</span>
      {children}
      {error ? (
        <span className="text-xs text-danger">{error}</span>
      ) : hint ? (
        <span className="text-xs text-muted-foreground">{hint}</span>
      ) : null}
    </label>
  );
}

/** Add or edit a product. In edit mode the reference is shown but locked: quotes and orders already use it. */
export function ProductEditor({ mode, initial }: { mode: 'create' | 'edit'; initial: Initial }) {
  const [state, action, pending] = useActionState<EditorState, FormData>(
    mode === 'create' ? createProductAction : editProductAction,
    { message: null, fieldErrors: {}, values: initial },
  );
  const v = { ...initial, ...state.values };
  const e = state.fieldErrors;

  return (
    <form action={action} className="flex flex-col gap-6" noValidate>
      {mode === 'edit' && <input type="hidden" name="ref" value={initial.ref} />}
      <div className="grid gap-5 sm:grid-cols-[160px_1fr]">
        <Field
          label="Référence"
          hint={mode === 'edit' ? 'Figée : déjà utilisée sur les devis' : 'Lettres, chiffres, tirets'}
          error={e.ref}
        >
          <input
            name={mode === 'create' ? 'ref' : undefined}
            defaultValue={v.ref}
            disabled={mode === 'edit'}
            autoCapitalize="characters"
            placeholder="R48"
            aria-invalid={Boolean(e.ref)}
            className={cn(input, 'font-mono uppercase')}
          />
        </Field>
        <Field label="Nom" error={e.name}>
          <input
            name="name"
            defaultValue={v.name}
            placeholder="Rail métallique 48 mm"
            aria-invalid={Boolean(e.name)}
            className={input}
          />
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-3">
        <Field label="Surface par pièce" hint="En m², sert au calcul des quantités" error={e.area}>
          <div className="relative">
            <input
              name="area"
              defaultValue={v.area}
              inputMode="decimal"
              placeholder="3"
              aria-invalid={Boolean(e.area)}
              className={cn(input, 'tabular pr-10 text-right')}
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
              m²
            </span>
          </div>
        </Field>
        <Field label="Prix unitaire" error={e.price}>
          <div className="relative">
            <input
              name="price"
              defaultValue={v.price}
              inputMode="decimal"
              placeholder="9,20"
              aria-invalid={Boolean(e.price)}
              className={cn(input, 'tabular pr-8 text-right')}
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
              €
            </span>
          </div>
        </Field>
        <Field label="Stock" error={e.stock}>
          <div className="relative">
            <input
              name="stock"
              defaultValue={v.stock}
              inputMode="numeric"
              placeholder="0"
              aria-invalid={Boolean(e.stock)}
              className={cn(input, 'tabular pr-16 text-right')}
            />
            <span className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-sm text-muted-foreground">
              pièces
            </span>
          </div>
        </Field>
      </div>

      <Field
        label="Mots-clés"
        hint="Les mots que disent les clients pour ce produit, un par ligne ou séparés par des virgules. L’assistant s’en sert pour le reconnaître"
        error={e.keywords}
      >
        <textarea
          name="keywords"
          defaultValue={v.keywords}
          rows={3}
          placeholder="rail, rail 48, ossature"
          aria-invalid={Boolean(e.keywords)}
          className={cn(input, 'h-auto py-2.5 leading-[22px]')}
        />
      </Field>

      <div className="flex flex-wrap items-center gap-3 border-t pt-5">
        <button
          type="submit"
          disabled={pending}
          className="h-10 rounded-lg bg-brand px-5 text-[15px] font-medium text-brand-foreground transition-[background-color,transform] duration-150 ease-out-quint hover:bg-brand/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.98] disabled:opacity-60"
        >
          {pending ? 'Enregistrement…' : mode === 'create' ? 'Ajouter au catalogue' : 'Enregistrer'}
        </button>
        <Link
          href="/catalogue"
          className="flex h-10 items-center rounded-lg px-4 text-[15px] text-subtle-foreground transition-colors duration-150 ease-out-quint hover:bg-muted hover:text-foreground"
        >
          Annuler
        </Link>
        <p role="alert" aria-live="polite" className="text-sm text-danger">
          {state.message}
        </p>
      </div>
    </form>
  );
}
