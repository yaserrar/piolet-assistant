import { PageHeader } from '~/components/backoffice/page-header';
import { BackLink } from '../back-link';
import { ProductEditor } from '../product-editor';

export const metadata = { title: 'Nouveau produit' };

export default function NewProductPage() {
  return (
    <div className="max-w-[760px]">
      <BackLink />
      <PageHeader title="Nouveau produit" meta="Disponible pour l’assistant dès le prochain message d’un client" />
      <div className="rounded-xl border bg-card p-6">
        <ProductEditor mode="create" initial={{ ref: '', name: '', area: '', price: '', stock: '0', keywords: '' }} />
      </div>
    </div>
  );
}
