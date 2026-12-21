import type { Metadata } from 'next';
import { BoardStack } from '~/components/backoffice/board-stack';
import { Logo } from '~/components/backoffice/logo';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Connexion' };

// Illustration only: nothing about the real stock is shown before signing in
const YARD = [
  { kind: 'standard', stock: 26, pending: 0, areaM2: 3 },
  { kind: 'hydro', stock: 14, pending: 3, areaM2: 3 },
  { kind: 'hydro', stock: 19, pending: 0, areaM2: 1.5 },
] as const;

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next } = await searchParams;

  return (
    <main id="main" className="grid min-h-dvh lg:grid-cols-[minmax(440px,1fr)_1.15fr]">
      <div className="flex flex-col px-6 py-8 sm:px-12">
        <Logo />
        <div className="mx-auto flex w-full max-w-[360px] flex-1 flex-col justify-center gap-8 py-16">
          <div className="flex flex-col gap-2">
            <h1 className="text-[28px] leading-tight font-normal">Back-office commandes</h1>
            <p className="text-[15px] text-subtle-foreground">
              Devis, commandes et stock des plaques, tels que l’assistant WhatsApp les traite
            </p>
          </div>
          <LoginForm next={typeof next === 'string' ? next : undefined} />
        </div>
        <p className="text-xs text-muted-foreground">Accès réservé à l’équipe commerciale PIOLET</p>
      </div>

      <div
        aria-hidden="true"
        className="hidden border-l bg-muted/60 lg:flex lg:items-center lg:justify-center lg:px-16"
      >
        <div className="w-full max-w-[760px]">
          <div className="grid grid-cols-[1fr_1fr_0.72fr] items-end gap-10 text-foreground">
            {YARD.map((pile, i) => (
              <BoardStack key={i} maxStock={28} {...pile} />
            ))}
          </div>
          <div className="mt-6 h-px bg-border" />
          <p className="mt-4 font-mono text-xs text-muted-foreground">Parc à plaques · STD · HYD · MINI</p>
        </div>
      </div>
    </main>
  );
}
