# Piolet assistant

WhatsApp ordering assistant for PIOLET (building materials). A site manager sends a text or a voice note on
WhatsApp; the assistant understands it (Gemini), looks up the catalogue, computes quantities, checks stock,
sends quotes and reserves the stock once the customer confirms.

- **Demo video:** https://drive.google.com/file/d/1mvmnOmD0F5I0sPjUia0dHFsxsdyaORZX/view (5 min 39, recorded on the
  deployed version: voice note → quote 1 → quote 2 → order, alongside the back-office)
- **Live:** https://piolet.asrar.software · WhatsApp number **+1 555-658-4110** (Meta test number: it answers only
  the numbers added as test recipients)

| Piece                                                                   | Where                                                               | Status                                                      |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------- | ----------------------------------------------------------- |
| Database schema and seed                                                | `prisma/`                                                           | done                                                        |
| Business rules (quotes, stock, orders)                                  | `src/server/domain/`                                                | done, tested                                                |
| WhatsApp webhook and client                                             | `src/app/api/whatsapp/webhook/`, `src/server/whatsapp/`             | done: receives, stores once, replies, reads voice notes     |
| Gemini agent and tools                                                  | `src/server/agent/`                                                 | done: transcription, tool loop, per-conversation processing |
| Back-office (login, overview, conversations, quotes, orders, catalogue) | `src/app/(backoffice)/`, `src/app/login/`, `src/server/backoffice/` | done                                                        |
| Live model evaluation                                                   | `scripts/eval.mts`                                                  | done: gemini-2.5-flash 27/27                                |
| Docker (dev and production)                                             | `Dockerfile`, `docker-compose.yml`, `docker-compose.prod.yml`       | built and running in production                             |
| Terraform (Google Cloud)                                                | `infra/main.tf`                                                     | `terraform validate` passes, never applied                  |
| CI/CD (GitHub Actions)                                                  | `.github/workflows/ci.yml`                                          | checked with actionlint, not run on GitHub                  |
| Live WhatsApp demo                                                      | Meta test number                                                    | done: text and voice note, quote 1 → quote 2 → order        |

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
prisma/                  schema.prisma · migrations/ · seed.ts and catalogue.ts (the brief's catalogue)
scripts/                 chat.mts (terminal conversation) · eval.mts (live Gemini evaluation)
src/
├── app/
│   ├── api/whatsapp/    the webhook (Meta verification, signed messages)
│   ├── (backoffice)/    overview, conversations, quotes, orders, catalogue (Server Components + Actions)
│   └── login/           login page and session actions
├── proxy.ts             session check on every back-office page
├── server/              server-only code
│   ├── domain/          business rules: catalogue search, quantities, quotes, confirmation, messages
│   ├── agent/           Gemini: system prompt, tools, tool loop, voice-note transcription, per-conversation queue
│   ├── whatsapp/        signature, payload parsing, inbound storage, Graph API client
│   ├── backoffice/      read queries and catalogue management for the back-office
│   └── config/          env.ts (validated env), logger.ts (pino), prisma.ts
├── components/          backoffice/ (design pieces), layout/, ui/ (shadcn/ui), icon.tsx
├── lib/                 session signing, formatting, utils
└── test/                test database helpers
```

The model never decides alone what is sold: it calls tools that run the business rules in `src/server/domain/`
(prices in cents, areas in hundredths of m², stock reserved in a transaction), and the customer-facing quote,
order and cancellation texts are written by code, word for word as the brief shows them.

## Delivery: what was run, what is proposed

| Deliverable  | File                       | Run here                                                                      | Proposed (not run)                                                 |
| ------------ | -------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------ |
| App, tests   | `src/`, `npm test`         | yes: 78 tests, lint, typecheck, build; `npm run eval` 27/27 on Gemini         |                                                                    |
| WhatsApp     | Meta test number           | yes, live: the brief's journey in text and voice notes                        |                                                                    |
| CI/CD        | `.github/workflows/ci.yml` | `actionlint` passes                                                           | the workflow itself, on GitHub                                     |
| Docker image | `Dockerfile`               | yes: built on the server, and by the CI `image` job                           |                                                                    |
| Production   | `docker-compose.prod.yml`  | yes: https://piolet.asrar.software, deployed with the commands below          | automatic deploy from CI (needs `DEPLOY_HOST` and the SSH secrets) |
| Google Cloud | `infra/main.tf`            | `terraform fmt -check`, `terraform init -backend=false`, `terraform validate` | `terraform plan` / `apply`                                         |

**CI/CD** (`.github/workflows/ci.yml`). Triggers: pull requests, pushes on `main`, manual runs.

1. `check`: `npm ci`, typecheck, lint, format check, migrations applied to a PostgreSQL service container and
   compared with the schema (`prisma migrate diff --exit-code`), the tests, production build. The live Gemini
   evaluation is not part of CI: it calls a paid API and its results vary; it is run by hand before changing the
   model or the prompt.
2. `image` (needs `check`): builds the production image with the repository's Dockerfile; nothing is pushed.
3. `deploy` (needs `image`, `main` only, and only once the `DEPLOY_HOST` variable is set): over SSH, fast-forwards
   the server to the tested commit and runs `docker compose -f docker-compose.prod.yml up -d --build`
   (migrations run in their own container before the new web container starts), then calls `/api/health` until
   it answers.

Any red step stops everything after it. Pull requests stop after `image`. Deploys never overlap.

**Production (run).** Live at https://piolet.asrar.software. On a server with Traefik and the shared PostgreSQL (`proxy` and `data` networks):

```bash
git clone git@github.com:yaserrar/piolet-assistant.git /root/piolet-assistant && cd /root/piolet-assistant
cp .env.example .env            # production values (APP_URL = the public https URL)
docker compose -f docker-compose.prod.yml up -d --build
docker compose -f docker-compose.prod.yml run --rm seed     # first time: load the catalogue
```

Then set `https://piolet.asrar.software/api/whatsapp/webhook` as the webhook in Meta.

**Google Cloud (proposed, `infra/main.tf`).** Parameters: `project_id`, `region` (default `europe-west9`),
`image`. Declared: the Cloud Run service, its runtime service account (`piolet-assistant-run`) and the link
between them (`template.service_account`), one Secret Manager secret per sensitive variable with read access
granted to that account only, Artifact Registry for the image, public invoker access (Meta must reach the
webhook). Described in comments: Cloud SQL with a private IP, the migration job, the CI identity through Workload
Identity Federation, the domain mapping and monitoring. Cloud Run is pinned to one always-on instance: the
per-conversation queue is in memory, and the answer is computed after the webhook's 200.

TypeScript (strict), Next.js 16, Prisma 7 + PostgreSQL, Gemini (`@google/genai`), zod, pino, vitest. Created with
forge.
