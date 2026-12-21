import { Add, Edit2 } from 'iconsax-react';
import Link from 'next/link';
import { BoardStack } from '~/components/backoffice/board-stack';
import { PageHeader } from '~/components/backoffice/page-header';
import { RefStamp } from '~/components/backoffice/ref-stamp';
import { Icon } from '~/components/icon';
import { formatEuros } from '~/lib/format';
import { getStock, type StockRow } from '~/server/backoffice/queries';
import { setActiveAction } from './actions';
import { ProductForm } from './product-form';

export const metadata = { title: 'Catalogue et stock' };

const formatM2 = (m2: number) => `${String(m2).replace('.', ',')} m² par pièce`;

export default async function CataloguePage() {
  const products = await getStock();
  const active = products.filter((p) => p.active);
  const archived = products.filter((p) => !p.active);
  const maxStock = Math.max(...active.map((p) => p.stock), 1);

  return (
    <>
      <PageHeader
        title="Catalogue et stock"
        meta="L’assistant lit le catalogue à chaque message : un produit ajouté, un prix ou un stock corrigé ici vaut pour le devis suivant"
      >
        <Link
          href="/catalogue/nouveau"
          className="flex h-10 items-center gap-2 rounded-lg bg-brand px-4 text-[15px] font-medium text-brand-foreground transition-[background-color,transform] duration-150 ease-out-quint hover:bg-brand/90 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none active:scale-[0.98]"
        >
          <Icon as={Add} variant="Linear" size={18} />
          Ajouter un produit
        </Link>
      </PageHeader>

      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="h-10 border-b text-left text-xs text-muted-foreground">
              <th className="pl-5 font-normal">Produit</th>
              <th className="pl-4 font-normal">Format</th>
              <th
                className="hidden pl-4 font-normal md:table-cell"
                title="Pièces promises dans des devis pas encore validés"
              >
                En devis
              </th>
              <th className="hidden pl-4 font-normal md:table-cell">Réservées</th>
              <th className="pl-4 text-right font-normal">Prix unitaire et stock</th>
              <th className="w-12 pr-3" aria-label="Modifier" />
            </tr>
          </thead>
          <tbody>
            {active.length === 0 && (
              <tr>
                <td colSpan={6} className="px-5 py-12 text-center text-muted-foreground">
                  Aucun produit au catalogue : l’assistant ne peut rien proposer
                </td>
              </tr>
            )}
            {active.map((p) => (
              <tr key={p.id} className="h-20 border-b last:border-0">
                <td className="pl-5">
                  <ProductCell product={p} maxStock={maxStock} />
                </td>
                <td className="tabular pl-4 whitespace-nowrap text-subtle-foreground">{formatM2(p.areaM2)}</td>
                <td
                  className={`tabular hidden pl-4 md:table-cell ${p.inPendingQuotes ? 'text-brand' : 'text-muted-foreground'}`}
                >
                  {p.inPendingQuotes}
                </td>
                <td className="tabular hidden pl-4 text-muted-foreground md:table-cell">{p.reserved}</td>
                <td className="pl-4">
                  <ProductForm
                    refCode={p.ref}
                    price={(p.priceCents / 100).toFixed(2).replace('.', ',')}
                    stock={p.stock}
                  />
                </td>
                <td className="pr-3">
                  <Link
                    href={`/catalogue/${encodeURIComponent(p.ref)}`}
                    aria-label={`Modifier ${p.name}`}
                    title="Modifier"
                    className="grid size-9 place-items-center rounded-lg text-muted-foreground transition-colors duration-150 ease-out-quint hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
                  >
                    <Icon as={Edit2} variant="Linear" size={18} />
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {archived.length > 0 && (
        <section className="mt-10">
          <div className="flex items-baseline justify-between gap-4 pb-3">
            <h2 className="text-[15px] font-medium">Archivés</h2>
            <span className="text-xs text-muted-foreground">
              hors catalogue de l’assistant · devis et commandes passés conservés
            </span>
          </div>
          <ul className="overflow-hidden rounded-xl border bg-card">
            {archived.map((p) => (
              <li key={p.id} className="flex h-14 items-center gap-4 border-b px-5 last:border-0">
                <RefStamp tone="void">{p.ref}</RefStamp>
                <Link
                  href={`/catalogue/${encodeURIComponent(p.ref)}`}
                  className="flex-1 truncate text-subtle-foreground hover:text-foreground"
                >
                  {p.name}
                </Link>
                <span className="tabular hidden text-xs text-muted-foreground sm:block">
                  {formatEuros(p.priceCents)} · {p.stock} en stock
                </span>
                <form action={setActiveAction}>
                  <input type="hidden" name="ref" value={p.ref} />
                  <input type="hidden" name="active" value="true" />
                  <button
                    type="submit"
                    className="h-8 rounded-lg border border-input bg-card px-3 text-sm transition-colors duration-150 ease-out-quint hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
                  >
                    Restaurer
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function ProductCell({ product: p, maxStock }: { product: StockRow; maxStock: number }) {
  return (
    <div className="flex items-center gap-4">
      <BoardStack
        stock={p.stock}
        pending={p.inPendingQuotes}
        maxStock={maxStock}
        areaM2={p.areaM2}
        kind={p.kind}
        className="w-16 shrink-0 text-foreground"
      />
      <div className="flex flex-col gap-1">
        <RefStamp className="self-start">{p.ref}</RefStamp>
        <Link
          href={`/catalogue/${encodeURIComponent(p.ref)}`}
          className="whitespace-nowrap hover:underline hover:decoration-border hover:underline-offset-4"
        >
          {p.name}
        </Link>
      </div>
    </div>
  );
}
