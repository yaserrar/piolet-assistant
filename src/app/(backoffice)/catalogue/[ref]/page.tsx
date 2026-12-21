import { notFound } from 'next/navigation';
import { PageHeader } from '~/components/backoffice/page-header';
import { RefStamp } from '~/components/backoffice/ref-stamp';
import { getProductForEdit } from '~/server/backoffice/catalogue';
import { setActiveAction } from '../actions';
import { BackLink } from '../back-link';
import { ProductEditor } from '../product-editor';

export const metadata = { title: 'Modifier un produit' };

export default async function EditProductPage({ params }: PageProps<'/catalogue/[ref]'>) {
  const { ref } = await params;
  const product = await getProductForEdit(decodeURIComponent(ref).toUpperCase());
  if (!product) notFound();
  const used = product._count.quoteLines + product._count.reservations;

  return (
    <div className="max-w-[760px]">
      <BackLink />
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {product.name}
            {!product.active && <span className="text-base text-muted-foreground">archivé</span>}
          </span>
        }
        meta={
          <span className="flex items-center gap-2">
            <RefStamp>{product.ref}</RefStamp>
            {used > 0
              ? `utilisé dans ${product._count.quoteLines} ligne${product._count.quoteLines > 1 ? 's' : ''} de devis`
              : 'jamais utilisé dans un devis'}
          </span>
        }
      />

      <div className="rounded-xl border bg-card p-6">
        <ProductEditor
          mode="edit"
          initial={{
            ref: product.ref,
            name: product.name,
            area: String(Number(product.areaM2)).replace('.', ','),
            price: (product.priceCents / 100).toFixed(2).replace('.', ','),
            stock: String(product.stock),
            keywords: product.keywords.join(', '),
          }}
        />
      </div>

      <section className="mt-6 flex flex-wrap items-center justify-between gap-4 rounded-xl border bg-card p-6">
        <div className="flex max-w-[460px] flex-col gap-1">
          <h2 className="text-[15px] font-medium">{product.active ? 'Archiver ce produit' : 'Produit archivé'}</h2>
          <p className="text-sm text-subtle-foreground">
            {product.active
              ? 'L’assistant ne le proposera plus et ne pourra plus valider de devis qui le contient. Les devis et commandes passés restent intacts. Réversible à tout moment.'
              : 'L’assistant ne le propose plus. Restaurez-le pour le remettre au catalogue avec son stock actuel.'}
          </p>
        </div>
        <form action={setActiveAction}>
          <input type="hidden" name="ref" value={product.ref} />
          <input type="hidden" name="active" value={product.active ? 'false' : 'true'} />
          <button
            type="submit"
            className={
              product.active
                ? 'h-10 rounded-lg border border-danger/30 px-4 text-[15px] text-danger transition-colors duration-150 ease-out-quint hover:bg-danger-soft focus-visible:ring-3 focus-visible:ring-danger/30 focus-visible:outline-none'
                : 'h-10 rounded-lg border border-input bg-card px-4 text-[15px] transition-colors duration-150 ease-out-quint hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none'
            }
          >
            {product.active ? 'Archiver' : 'Restaurer'}
          </button>
        </form>
      </section>
    </div>
  );
}
