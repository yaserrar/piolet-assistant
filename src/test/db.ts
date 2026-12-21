import { initialCatalogue } from '../../prisma/catalogue';
import { prisma } from '~/server/config/prisma';

/** Refuses to wipe anything but a database whose name ends in _test. */
function assertTestDatabase() {
  const name = new URL(process.env.DATABASE_URL ?? '').pathname.slice(1);
  if (!name.endsWith('_test')) throw new Error(`Refusing to reset "${name}": tests only run on a *_test database`);
}

/** Empty every table and load the brief's catalogue: each test starts from STD 40, HYD 12, MINI 20. */
export async function resetDatabase() {
  assertTestDatabase();
  await prisma.$executeRawUnsafe(
    'TRUNCATE reservations, orders, quote_lines, quotes, messages, conversations, products RESTART IDENTITY CASCADE',
  );
  await prisma.product.createMany({ data: initialCatalogue });
}

export async function createConversation(waId = '212600000001') {
  return prisma.conversation.create({ data: { waId } });
}

export async function stockOf(ref: string) {
  return (await prisma.product.findUniqueOrThrow({ where: { ref } })).stock;
}
