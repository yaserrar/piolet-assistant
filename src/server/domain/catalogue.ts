import 'server-only';
import type { Product } from '~/generated/prisma/client';
import { prisma } from '~/server/config/prisma';
import { DomainError } from './errors';
import type { ProductDto } from './types';

export function toProductDto(p: Product): ProductDto {
  return { ref: p.ref, name: p.name, areaM2: Number(p.areaM2), priceCents: p.priceCents, stock: p.stock };
}

/** Lowercase, no accents, no punctuation: "Plaques Hydrofuges" and "plaque hydrofuge" compare equal. */
export function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

/** "plaques" → "plaque": good enough for French plurals in a building-materials catalogue. */
const stem = (word: string) => (word.length > 3 ? word.replace(/[sx]$/, '') : word);
const words = (text: string) => normalize(text).split(' ').filter(Boolean).map(stem);

/** Words that say nothing about which product is meant. */
const NOISE = new Set(['plaque', 'de', 'des', 'du', 'la', 'le', 'les', 'en', 'un', 'une', 'pour', 'format']);

type Matchable = Pick<Product, 'ref' | 'name' | 'keywords'>;

/**
 * Scores products against what the customer wrote and returns every product that matches, best first.
 * It never picks one for them: "hydrofuge" returns both HYD and MINI, and the agent asks which one.
 */
export function matchProducts<P extends Matchable>(products: P[], query: string): P[] {
  return scoreProducts(products, query).map((s) => s.product);
}

/**
 * The product the customer's words clearly point to: set only when one product outranks every other
 * ("hydrofuges compactes" → MINI). A tie ("hydrofuges": HYD and MINI) gives null, so the agent asks.
 */
export function bestMatch<P extends Matchable>(products: P[], query: string): P | null {
  const [first, second] = scoreProducts(products, query);
  if (!first) return null;
  return !second || first.score > second.score ? first.product : null;
}

function scoreProducts<P extends Matchable>(products: P[], query: string): { product: P; score: number }[] {
  const queryWords = words(query).filter((w) => !NOISE.has(w));
  const normalizedQuery = ` ${words(query).join(' ')} `;
  if (queryWords.length === 0) return [];

  const scored = products.map((product) => {
    let score = 0;
    if (queryWords.includes(stem(normalize(product.ref)))) score += 10;
    for (const phrase of [product.name, ...product.keywords]) {
      const phraseWords = words(phrase);
      // whole keyword phrase present ("grand format", "piece humide")
      if (phraseWords.length > 1 && normalizedQuery.includes(` ${phraseWords.join(' ')} `)) score += 3;
      for (const w of phraseWords) if (!NOISE.has(w) && queryWords.includes(w)) score += 1;
    }
    return { product, score };
  });

  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score);
}

export async function listProducts(): Promise<ProductDto[]> {
  const products = await prisma.product.findMany({ where: { active: true }, orderBy: { ref: 'asc' } });
  return products.map(toProductDto);
}

export async function searchProducts(query: string): Promise<{ products: ProductDto[]; bestMatch: string | null }> {
  const products = await prisma.product.findMany({ where: { active: true } });
  return {
    products: matchProducts(products, query).map(toProductDto),
    bestMatch: bestMatch(products, query)?.ref ?? null,
  };
}

export async function getProduct(ref: string): Promise<ProductDto> {
  const product = await prisma.product.findFirst({ where: { ref: ref.trim().toUpperCase(), active: true } });
  if (!product) throw new DomainError('UNKNOWN_PRODUCT', `Produit inconnu : ${ref}.`, { ref });
  return toProductDto(product);
}
