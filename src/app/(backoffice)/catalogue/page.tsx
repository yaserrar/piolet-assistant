import { BoardStack } from '~/components/backoffice/board-stack';
import { PageHeader } from '~/components/backoffice/page-header';
import { RefStamp } from '~/components/backoffice/ref-stamp';
import { getStock } from '~/server/backoffice/queries';
import { ProductForm } from './product-form';

export const metadata = { title: 'Catalogue et stock' };

export default async function CataloguePage() {
  const products = await getStock();
  const maxStock = Math.max(...products.map((p) => p.stock), 1);

  return (
    <>
      <PageHeader
        title="Catalogue et stock"
        meta="L’assistant lit ces valeurs à chaque message : un prix ou un stock corrigé ici s’applique au devis suivant. « En devis » : pièces promises dans des devis pas encore validés"
      />
      <div className="overflow-x-auto rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead>
            <tr className="h-10 border-b text-left text-xs text-muted-foreground">
              <th className="pl-5 font-normal">Produit</th>
              <th className="pl-4 font-normal">Format</th>
              <th className="hidden pl-4 font-normal md:table-cell">En devis</th>
              <th className="hidden pl-4 font-normal md:table-cell">Réservées</th>
              <th className="pr-5 pl-4 text-right font-normal">Prix unitaire et stock</th>
            </tr>
          </thead>
          <tbody>
            {products.map((p) => (
              <tr key={p.id} className="h-20 border-b last:border-0">
                <td className="pl-5">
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
                      <span className="whitespace-nowrap">{p.name}</span>
                    </div>
                  </div>
                </td>
                <td className="tabular pl-4 whitespace-nowrap text-subtle-foreground">
                  {String(p.areaM2).replace('.', ',')} m² par pièce
                </td>
                <td
                  className={`tabular hidden pl-4 md:table-cell ${p.inPendingQuotes ? 'text-brand' : 'text-muted-foreground'}`}
                >
                  {p.inPendingQuotes}
                </td>
                <td className="tabular hidden pl-4 text-muted-foreground md:table-cell">{p.reserved}</td>
                <td className="pr-5 pl-4">
                  <ProductForm
                    refCode={p.ref}
                    price={(p.priceCents / 100).toFixed(2).replace('.', ',')}
                    stock={p.stock}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
