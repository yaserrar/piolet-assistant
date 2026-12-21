# Piolet assistant

WhatsApp ordering assistant for PIOLET (building materials). A site manager sends a text or a voice note on
WhatsApp; the assistant understands it (Gemini), looks up the catalogue, computes quantities, checks stock,
sends quotes and reserves the stock once the customer confirms.

| Piece                                                                   | Where                                                               | Status                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| Database schema and seed                                                | `prisma/`                                                           | done                                                        |
| Business rules (quotes, stock, orders)                                  | `src/server/domain/`                                                | done, tested                                                |
| WhatsApp webhook and client                                             | `src/app/api/whatsapp/webhook/`, `src/server/whatsapp/`             | done: receives, stores once, replies, reads voice notes     |
| Gemini agent and tools                                                  | `src/server/agent/`                                                 | done: transcription, tool loop, per-conversation processing |
| Back-office (login, overview, conversations, quotes, orders, catalogue) | `src/app/(backoffice)/`, `src/app/login/`, `src/server/backoffice/` | done                                                        |
| Live model evaluation                                                   | `scripts/eval.mts`                                                  | done: gemini-2.5-flash 27/27                                |
| Terraform (Google Cloud)                                                | `infra/main.tf`                                                     | to do (proposed, not applied)                               |
| CI/CD                                                                   | `.github/workflows/`                                                | generated, to adapt                                         |

## Back-office

`http://localhost:3000` (the login page comes first). The sales desk follows what the assistant does:

- **Vue d'ensemble**: orders and revenue this month (vs last month), quotes awaiting the customer, active
  customers, the plasterboard yard drawn from live stock (sheets promised in open quotes in orange), recent activity
- **Conversations**: one WhatsApp thread per customer, voice notes with their transcript, quotes shown as slips
  (replaced ones struck through), orders
- **Devis**, **Commandes**: every quote with its state, every order with the boards it reserved
- **Catalogue et stock**: staff add products, edit them (everything but the reference, which quotes already
  show) and correct prices and stock; the assistant reads the catalogue on its next message, keywords included.
  Products are archived, never deleted: an archived product leaves the assistant's catalogue, a quote containing
  it can no longer be validated, and past quotes and orders stay intact

Login: `BACKOFFICE_USER` / `BACKOFFICE_PASSWORD` in `.env`, session in an httpOnly cookie signed with
`BACKOFFICE_SESSION_SECRET` (12 h), checked in `src/proxy.ts` on every page. The WhatsApp webhook and
`/api/health` stay public (Meta authenticates with its signature). Pages are Server Components reading
`src/server/backoffice/queries.ts` directly and saving through Server Actions: the back-office is
server-rendered behind the login, so it has no public API.

## Model choice (measured with `npm run eval -- --runs 3`)

| Model                   | Score                         | Time for the 27 runs |
| ----------------------- | ----------------------------- | -------------------- |
| gemini-2.5-flash (used) | 27/27                         | 59 s                 |
| gemini-3.8-flash        | 27/27                         | 295 s                |
| gemini-2.5-pro          | not available to new API keys |                      |

Same accuracy, five times faster: the customer gets a quote in 2 to 6 seconds.

Configuration lives in `.env` only (template: `.env.example`): the WhatsApp number, its token and the Gemini
key are changed there, without touching the code.

One Next.js 16 app is the whole product: Route Handlers under `src/app/api` are the backend, business logic
lives in server-only services, and the React UI calls the API through a typed client.
TypeScript (strict), Tailwind CSS v4, Prisma 7 + PostgreSQL. Created with forge.

## Run it

```bash
docker compose up -d db  # PostgreSQL on localhost:5432 (or point DATABASE_URL in .env at yours)
npm run db:deploy        # create the database if needed, apply prisma/migrations
npm run db:seed          # load the catalogue (STD, HYD, MINI)
npm run dev              # http://localhost:3000
```

`.env` holds your local values (git-ignored); `.env.example` is the template to commit. Every variable the server reads is validated at startup in `src/server/config/env.ts`.

## Scripts

- `npm run dev`: dev server (Turbopack) on port 3000
- `npm run build` / `npm run start`: production build and server
- `npm run typecheck`: route types (`next typegen`), then `tsc --noEmit`
- `npm run lint`: ESLint (`eslint-config-next`: core web vitals + TypeScript)
- `npm run format` / `npm run format:check`: Prettier, with Tailwind class sorting
- `npm run chat`: talk to the assistant in the terminal, without WhatsApp (same agent, tools and dev database). `npm run chat -- "message 1" "message 2"` plays a scripted conversation
- `npm run eval`: live evaluation against Gemini on 9 tricky conversations, scored on the database state (test database, never the dev one). `GEMINI_MODEL=<model> npm run eval -- --runs 3` compares models
- `npm run test`: Vitest. Database tests run on a separate `piolet_assistant_test` database (migrated automatically, emptied before each test; override with `TEST_DATABASE_URL`)
- `npm run db:migrate -- --name <change>`: after a change to `prisma/schema.prisma`, create and apply a migration (read the SQL before committing it)
- `npm run db:deploy`: apply pending migrations (production, CI)
- `npm run db:seed`: load the catalogue from the brief (STD, HYD, MINI). Safe to re-run: it updates names, areas and prices, never the stock
- `npm run db:reset`: drop the database, re-apply the migrations and seed (dev only: it deletes every quote and order)
- `npm run db:generate`: regenerate the client in `src/generated/prisma` (also runs after every install)
- `npm run db:studio`: browse the data

## Structure

```
prisma/                  schema.prisma · migrations/
src/
├── app/                 pages, layouts, SEO files (robots, sitemap, Open Graph image)
│   └── api/             route handlers: thin (parse → one service call → JSON)
├── server/              server-only code (every file imports 'server-only')
│   ├── config/          env.ts (validated env), logger.ts (pino), prisma.ts
│   └── http/            route() wrapper, HttpError helpers
├── types/               DTOs the API returns
├── services/api/        the browser's API calls (client.ts is the only fetch)
├── hooks/               data hooks
├── components/          ui/ (shadcn/ui), layout/, icon.tsx (every iconsax icon)
├── lib/                 utils (cn)
└── constants/           site name and description
```

Data flow, never skipping a layer: component → hook → `services/api/*` → `client.ts` → `/api/*` route → service → Prisma.

## Conventions

- Route handlers go through `route()` (`src/server/http/route.ts`): Zod parses params, query and body; errors become `{ message, code, details?, issues? }` with the right status.
- Services hold the business rules and every Prisma call and return DTOs through presenters, never raw rows.
- Client code never imports `src/server/*` (`server-only` makes that a build error).
- Colors come from the tokens in `src/app/globals.css` (`bg-background`, `text-muted-foreground`, `bg-brand`, …): no hex values in components, and every screen works in light and dark.
- Icons: `iconsax-react` through the wrapper in `src/components/icon.tsx`: `<Icon as={Add} className="size-4" />` with `import { Add } from 'iconsax-react'`. It defaults to the Bulk variant, `currentColor` and 24 px (React 19 ignores iconsax's own `defaultProps`, so a bare `<Add />` renders blank); any prop overrides them. Never render an iconsax icon directly, never lucide.
  `npx shadcn@latest add <component>` writes lucide imports (shadcn has no iconsax option, so `components.json` keeps `lucide`): swap them for iconsax Bulk icons through `<Icon as={…} />` (`grep -rn lucide src`), then `npm uninstall lucide-react`.
- Dates: never `<input type="date">` or `type="time"`; use a Popover + Calendar date picker.
- Dialogs fit at 1280, 768 and 375 px (height capped, content scrolls inside).

## Docker

```bash
docker compose up --build        # migrate, then the app on http://localhost:3000
```

One image serves the web container and the one-off `migrate` container (`prisma migrate deploy`). Compose reads `.env` for the secrets (`${...}` in `docker-compose.yml`); on a server, put the production values there.

## CI

`.github/workflows/ci.yml` runs on pushes to `main` and on pull requests: install, typecheck, lint, format check, migrations (applied to a fresh database, then compared with the schema), tests and the production build.
