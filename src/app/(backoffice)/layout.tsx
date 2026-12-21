import { Logo } from '~/components/backoffice/logo';
import { Nav } from '~/components/backoffice/nav';
import { ThemeToggle } from '~/components/layout/theme-toggle';
import { env } from '~/server/config/env';
import { prisma } from '~/server/config/prisma';
import { logout } from '../login/actions';

// Every page reads live data from the database: render on each request, never at build time
export const dynamic = 'force-dynamic';

export default async function BackofficeLayout({ children }: LayoutProps<'/'>) {
  const [conversations, quotes] = await Promise.all([
    prisma.conversation.count(),
    prisma.quote.count({ where: { status: 'ACTIVE' } }),
  ]);

  return (
    <div className="flex min-h-dvh">
      <aside className="sticky top-0 hidden h-dvh w-[248px] shrink-0 flex-col border-r bg-muted/50 px-3 py-5 md:flex">
        <div className="flex h-9 items-center px-2.5">
          <Logo />
        </div>
        <div className="mt-8">
          <Nav counts={{ conversations, quotes }} />
        </div>
        <div className="mt-auto flex flex-col gap-3 border-t pt-4">
          <div className="flex flex-col gap-1 px-2.5">
            <span className="text-xs text-subtle-foreground">Assistant WhatsApp</span>
            <span className="font-mono text-xs text-muted-foreground">{env.GEMINI_MODEL}</span>
          </div>
          <div className="flex items-center justify-between px-1">
            <form action={logout}>
              <button
                type="submit"
                className="h-8 rounded-lg px-1.5 text-sm text-subtle-foreground transition-colors duration-150 ease-out-quint hover:bg-card hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/40 focus-visible:outline-none"
              >
                Se déconnecter
              </button>
            </form>
            <ThemeToggle />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Small screens: the logo and the sections as a scrollable row */}
        <div className="flex flex-col gap-3 border-b px-4 pt-4 pb-3 md:hidden">
          <div className="flex items-center justify-between">
            <Logo />
            <ThemeToggle />
          </div>
          <div className="-mx-4 [scrollbar-width:none] overflow-x-auto px-4">
            <Nav counts={{ conversations, quotes }} layout="row" />
          </div>
        </div>
        <main id="main" className="mx-auto w-full max-w-[1440px] flex-1 px-6 py-8 lg:px-10 lg:py-10">
          {children}
        </main>
      </div>
    </div>
  );
}
