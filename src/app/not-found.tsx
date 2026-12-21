import Link from 'next/link';

export default function NotFound() {
  return (
    <main
      id="main"
      className="mx-auto flex w-full max-w-xl flex-1 flex-col items-start justify-center gap-3 px-6 py-24"
    >
      <p className="font-mono text-sm text-muted-foreground">404</p>
      <h1 className="text-2xl font-normal">Cette page n’existe pas</h1>
      <p className="text-subtle-foreground">Le lien est peut-être incomplet, ou l’élément a été supprimé.</p>
      <Link
        href="/"
        className="mt-4 inline-flex h-9 items-center rounded-lg border border-input bg-card px-4 text-sm transition-colors duration-150 ease-out-quint hover:bg-muted"
      >
        Retour à la vue d’ensemble
      </Link>
    </main>
  );
}
