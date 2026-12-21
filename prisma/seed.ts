// Initial catalogue from the brief. Safe to run again: existing products get their name, area, price and
// keywords updated, but their stock is left alone (orders may have used it). `npm run db:reset` starts over.
import { PrismaPg } from '@prisma/adapter-pg';
import { config } from 'dotenv';
import { PrismaClient } from '../src/generated/prisma/client';

config({ quiet: true });

const catalogue = [
  {
    ref: 'STD',
    name: 'Plaque standard',
    areaM2: '3',
    priceCents: 920,
    stock: 40,
    keywords: ['standard', 'plaque standard', 'plaque de plâtre', 'BA13'],
  },
  {
    ref: 'HYD',
    name: 'Plaque hydrofuge grand format',
    areaM2: '3',
    priceCents: 1480,
    stock: 12,
    keywords: ['hydrofuge', 'grand format', 'plaque verte', 'salle de bain', 'pièce humide'],
  },
  {
    ref: 'MINI',
    name: 'Plaque hydrofuge compacte',
    areaM2: '1.5',
    priceCents: 890,
    stock: 20,
    keywords: ['hydrofuge', 'compacte', 'petit format', 'mini'],
  },
];

const url = process.env['DATABASE_URL'];
if (!url) throw new Error('DATABASE_URL is not set: add it to .env (see .env.example)');

const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });

async function main() {
  for (const { stock, ...product } of catalogue) {
    await prisma.product.upsert({
      where: { ref: product.ref },
      create: { ...product, stock },
      update: product,
    });
  }
  const products = await prisma.product.findMany({ orderBy: { ref: 'asc' } });
  console.table(
    products.map((p) => ({
      ref: p.ref,
      name: p.name,
      'area (m²)': p.areaM2.toString(),
      price: `${(p.priceCents / 100).toFixed(2)} €`,
      stock: p.stock,
    })),
  );
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
