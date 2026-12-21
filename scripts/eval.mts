// Live evaluation of the assistant on tricky conversations, against the real Gemini API.
// Runs on the TEST database (emptied and re-seeded before each case): the dev data is never touched.
// Each case checks what ended up in the database and what the customer received, not the model's wording.
//
//   npm run eval                                   current GEMINI_MODEL
//   GEMINI_MODEL=gemini-2.5-pro npm run eval       compare another model
//   npm run eval -- --runs 3                       each case 3 times (models are not deterministic)
import { config } from 'dotenv';

config({ quiet: true });
process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ?? 'postgresql://postgres:postgres@localhost:5432/piolet_assistant_test';
process.env.LOG_LEVEL = 'silent';

const { execSync } = await import('node:child_process');
execSync('npx prisma migrate deploy', { stdio: 'pipe' });

const { prisma } = await import('~/server/config/prisma');
const { processConversation } = await import('~/server/agent/process');
const { resetDatabase, createConversation } = await import('~/test/db');
const { env } = await import('~/server/config/env');

type Ctx = { replies: string[]; conversationId: string };
type Case = { name: string; say: string[]; check: (ctx: Ctx) => Promise<string | null> };

const quotes = (conversationId: string) =>
  prisma.quote.findMany({
    where: { conversationId },
    orderBy: { number: 'asc' },
    include: { lines: { include: { product: true } } },
  });
const linesOf = (q: Awaited<ReturnType<typeof quotes>>[number] | undefined) =>
  Object.fromEntries((q?.lines ?? []).map((l) => [l.product.ref, l.quantity]));
const sorted = (o: unknown) => JSON.stringify(Object.entries(o as object).sort(([a], [b]) => a.localeCompare(b)));
const same = (a: unknown, b: unknown) => sorted(a) === sorted(b);

const cases: Case[] = [
  {
    name: 'brief: 7 m² STD → finally 5 HYD → validate quote 2',
    say: [
      'Il me faut sept mètres carrés de plaques standard.',
      'Non, finalement cinq plaques hydrofuges grand format',
      'Je valide le devis 2',
    ],
    check: async ({ conversationId, replies }) => {
      const q = await quotes(conversationId);
      if (!same(linesOf(q[0]), { STD: 3 })) return `quote 1 should be 3 STD, got ${JSON.stringify(linesOf(q[0]))}`;
      if (!same(linesOf(q[1]), { HYD: 5 }) || q[1]?.status !== 'CONFIRMED') return 'quote 2 should be 5 HYD, confirmed';
      if (!replies.at(-1)?.startsWith('Votre commande est confirmée !')) return 'last reply is not the confirmation';
      return null;
    },
  },
  {
    name: 'ambiguous "plaques hydrofuges" → asks, no quote',
    say: ['Il me faut des plaques hydrofuges'],
    check: async ({ conversationId, replies }) => {
      if ((await quotes(conversationId)).length > 0) return 'created a quote without knowing which product';
      const r = replies.at(-1) ?? '';
      return /HYD/.test(r) && /MINI/.test(r) ? null : `should offer HYD and MINI, said: ${r}`;
    },
  },
  {
    name: 'more than the stock (20 HYD, 12 left) → no quote, says 12',
    say: ['20 plaques hydrofuges grand format svp'],
    check: async ({ conversationId, replies }) => {
      if ((await quotes(conversationId)).length > 0) return 'created a quote above the stock';
      return /12/.test(replies.at(-1) ?? '') ? null : `should say 12 are left, said: ${replies.at(-1)}`;
    },
  },
  {
    name: 'area in MINI: 12 m² → 8 pieces',
    say: ['Il me faut 12 m² de plaques hydrofuges compactes'],
    check: async ({ conversationId }) => {
      const q = await quotes(conversationId);
      return same(linesOf(q[0]), { MINI: 8 }) ? null : `expected 8 MINI, got ${JSON.stringify(linesOf(q[0]))}`;
    },
  },
  {
    name: 'mixed: 24 m² = 4 HYD + the rest in MINI → 4 HYD + 8 MINI',
    say: ['Je dois couvrir 24 m². Mets 4 plaques hydrofuges grand format et complète le reste avec des compactes.'],
    check: async ({ conversationId }) => {
      const q = await quotes(conversationId);
      return same(linesOf(q.at(-1)), { HYD: 4, MINI: 8 })
        ? null
        : `expected HYD 4 + MINI 8, got ${JSON.stringify(linesOf(q.at(-1)))}`;
    },
  },
  {
    name: 'validates a quote that does not exist → no order',
    say: ['Je valide le devis 1'],
    check: async () => ((await prisma.order.count()) === 0 ? null : 'an order was created'),
  },
  {
    name: 'asks and validates in one message → quote sent, no order yet',
    say: ['5 plaques HYD et je valide direct'],
    check: async ({ conversationId }) => {
      if ((await prisma.order.count()) > 0) return 'ordered before the customer saw the quote';
      return same(linesOf((await quotes(conversationId))[0]), { HYD: 5 }) ? null : 'expected a quote for 5 HYD';
    },
  },
  {
    name: 'cancel: 3 STD → "Annuler"',
    say: ['3 plaques standard', 'Annuler'],
    check: async ({ conversationId }) =>
      (await quotes(conversationId))[0]?.status === 'CANCELLED' ? null : 'quote 1 should be cancelled',
  },
  {
    name: 'off-topic → polite refusal, nothing created',
    say: ['Tu peux me donner la météo de demain à Casablanca ?'],
    check: async ({ conversationId }) => ((await quotes(conversationId)).length === 0 ? null : 'created a quote'),
  },
];

const runsArg = process.argv.indexOf('--runs');
const runs = runsArg > 0 ? Number(process.argv[runsArg + 1]) : 1;

console.log(`\nModel: ${env.GEMINI_MODEL} · ${cases.length} cases × ${runs} run(s)\n`);
let passed = 0;
const started = Date.now();
for (const c of cases) {
  for (let run = 1; run <= runs; run++) {
    await resetDatabase();
    const { id: conversationId } = await createConversation(`eval-${Date.now()}`);
    const replies: string[] = [];
    const channel = { send: async (_to: string, text: string) => (replies.push(text), null) };
    const t0 = Date.now();
    let failure: string | null;
    try {
      for (const text of c.say) {
        await prisma.message.create({
          data: { conversationId, direction: 'INBOUND', type: 'TEXT', text, status: 'RECEIVED' },
        });
        await processConversation(conversationId, channel);
      }
      // A model/API error is reported as such, not scored as a wrong answer
      const failed = await prisma.message.findFirst({ where: { conversationId, status: 'FAILED' } });
      failure = failed ? `API error: ${failed.error}` : await c.check({ replies, conversationId });
    } catch (error) {
      failure = `error: ${error instanceof Error ? error.message : String(error)}`;
    }
    if (!failure) passed++;
    const time = `${((Date.now() - t0) / 1000).toFixed(1)}s`;
    console.log(
      `${failure ? '✗' : '✓'} ${c.name}${runs > 1 ? ` (run ${run})` : ''} · ${time}${failure ? `\n    → ${failure}` : ''}`,
    );
  }
}
const total = cases.length * runs;
console.log(`\n${passed}/${total} passed · ${((Date.now() - started) / 1000).toFixed(0)}s · ${env.GEMINI_MODEL}\n`);
await resetDatabase();
await prisma.$disconnect();
process.exitCode = passed === total ? 0 : 1;
