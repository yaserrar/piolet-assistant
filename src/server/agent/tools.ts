import 'server-only';
import type { FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import { prisma } from '~/server/config/prisma';
import { getProduct, listProducts, searchProducts } from '~/server/domain/catalogue';
import { DomainError } from '~/server/domain/errors';
import {
  alreadyConfirmedMessage,
  orderConfirmedMessage,
  quoteCancelledMessage,
  quoteMessage,
} from '~/server/domain/messages';
import { formatEuros } from '~/server/domain/money';
import { piecesForArea } from '~/server/domain/quantity';
import { cancelQuote, confirmQuote, createQuote, getActiveQuote } from '~/server/domain/quotes';
import type { ProductDto } from '~/server/domain/types';

/**
 * The agent's tools. Each one is a zod schema (validated on every call, sent to Gemini as JSON Schema) and a
 * thin call into the domain. Business rules live in the domain, never here and never in the model.
 *
 * Tools that produce a quote, an order or a cancellation return `customerMessage`: the exact text, written by
 * code, that is sent to the customer. The model never rewrites prices or quote numbers.
 */

const formatM2 = (m2: number) => `${String(m2).replace('.', ',')} m²`;

const productView = (p: ProductDto) => ({
  ref: p.ref,
  name: p.name,
  areaPerPiece: formatM2(p.areaM2),
  unitPrice: formatEuros(p.priceCents),
  inStock: p.stock,
});

const tools = {
  search_catalogue: {
    description:
      'Cherche dans le catalogue PIOLET les produits qui correspondent à ce que le client a écrit (ex. "plaques ' +
      'hydrofuges compactes"), avec surface par pièce, prix et stock. bestMatch = la référence que les mots du ' +
      'client désignent clairement : utilise-la. bestMatch null avec plusieurs produits = demande ambiguë : ' +
      'demande au client lequel. Avec une requête vide, renvoie tout le catalogue.',
    input: z.object({ query: z.string().describe('Les mots du client qui désignent le produit, ou "" pour tout') }),
    run: async ({ query }: { query: string }) => {
      if (!query.trim()) return { products: (await listProducts()).map(productView), bestMatch: null };
      const { products, bestMatch } = await searchProducts(query);
      return {
        products: products.map(productView),
        bestMatch,
        ...(products.length === 0 && { catalogue: (await listProducts()).map(productView) }),
      };
    },
  },

  compute_quantity: {
    description:
      'Calcule combien de pièces d’un produit couvrent une surface (arrondi au-dessus), avec le prix. À utiliser ' +
      'pour tout calcul de quantité ou d’équivalence entre produits : ne calcule jamais toi-même.',
    input: z.object({
      ref: z.string().describe('Référence du produit'),
      areaM2: z.number().positive().describe('Surface à couvrir en m²'),
    }),
    run: async ({ ref, areaM2 }: { ref: string; areaM2: number }) => {
      const product = await getProduct(ref);
      const pieces = piecesForArea(areaM2, product.areaM2);
      return {
        ref: product.ref,
        pieces,
        covers: formatM2(Number((pieces * product.areaM2).toFixed(2))),
        total: formatEuros(pieces * product.priceCents),
        inStock: product.stock,
      };
    },
  },

  get_current_quote: {
    description:
      'Renvoie le devis en cours (numéro, lignes, total). S’il n’y en a pas, renvoie quote: null et lastQuote : ' +
      'le dernier devis de la conversation et son statut (validé, annulé…), ou null si aucun devis n’a été fait.',
    input: z.object({}),
    run: async (_: object, ctx: ToolContext) => {
      const quote = await getActiveQuote(ctx.conversationId);
      if (quote) return { quote };
      const last = await prisma.quote.findFirst({
        where: { conversationId: ctx.conversationId },
        orderBy: { number: 'desc' },
        select: { number: true, status: true },
      });
      return { quote: null, lastQuote: last };
    },
  },

  create_quote: {
    description:
      'Crée le devis pour la demande COMPLÈTE du client. Il remplace automatiquement le devis en cours. Pour une ' +
      'modification ("finalement…", "ajoute…"), repasse toute la demande à jour. Chaque ligne : ref et SOIT ' +
      'quantity (nombre de pièces) SOIT areaM2 (surface à couvrir en m², la quantité est calculée et arrondie ' +
      'au-dessus). Vérifie le stock. Renvoie customerMessage, le texte exact à envoyer au client.',
    input: z.object({
      items: z
        .array(
          z.object({
            ref: z.string().describe('Référence du produit : STD, HYD, MINI…'),
            quantity: z
              .number()
              .int()
              .positive()
              .optional()
              .describe('Nombre de pièces, si le client compte en pièces'),
            areaM2: z.number().positive().optional().describe('Surface en m², si le client parle en m²'),
          }),
        )
        .min(1),
    }),
    run: async ({ items }: { items: { ref: string; quantity?: number; areaM2?: number }[] }, ctx: ToolContext) => {
      const quote = await createQuote(ctx.conversationId, items);
      ctx.quotesCreatedThisTurn.add(quote.number);
      return { quote, customerMessage: quoteMessage(quote) };
    },
  },

  confirm_quote: {
    description:
      'Valide le devis et passe la commande (réserve le stock). À appeler UNIQUEMENT quand le client valide ' +
      'explicitement un devis ("je valide le devis 2", "ok je commande", "oui je confirme"). Jamais de ta propre ' +
      'initiative. Renvoie customerMessage, le texte exact à envoyer.',
    input: z.object({ number: z.number().int().positive().describe('Numéro du devis validé par le client') }),
    run: async ({ number }: { number: number }, ctx: ToolContext) => {
      // The customer can only validate a quote they have read: one sent in an earlier message, never one made in
      // this same turn (the model must not create and confirm an order the customer has not seen).
      if (ctx.quotesCreatedThisTurn.has(number)) {
        return {
          error: 'QUOTE_NOT_SEEN_YET',
          message:
            `Le devis ${number} vient d’être créé : le client ne l’a pas encore vu. ` +
            'Il lui sera envoyé ; attends qu’il le valide dans un prochain message.',
        };
      }
      const { order, alreadyConfirmed } = await confirmQuote(ctx.conversationId, number);
      return {
        order,
        customerMessage: alreadyConfirmed ? alreadyConfirmedMessage(order) : orderConfirmedMessage(order),
      };
    },
  },

  cancel_quote: {
    description:
      'Annule le devis en cours, quand le client le demande ("Annuler", "laisse tomber"). Renvoie customerMessage.',
    input: z.object({}),
    run: async (_: object, ctx: ToolContext) => {
      const quote = await cancelQuote(ctx.conversationId);
      return { quote, customerMessage: quoteCancelledMessage(quote) };
    },
  },
} as const;

export type ToolName = keyof typeof tools;
export type ToolContext = {
  conversationId: string;
  /** Quote numbers created during the current customer turn: not seen by the customer yet */
  quotesCreatedThisTurn: Set<number>;
};
export type ToolResult = Record<string, unknown> & { customerMessage?: string };

export const toolDeclarations: FunctionDeclaration[] = Object.entries(tools).map(([name, tool]) => {
  const schema = z.toJSONSchema(tool.input) as Record<string, unknown>;
  delete schema.$schema; // Gemini takes the schema body only
  return { name, description: tool.description, parametersJsonSchema: schema };
});

/**
 * Runs one tool call from the model. Never throws for expected failures: unknown tool, invalid arguments and
 * business-rule refusals come back as `{ error, message, details }` so the model can explain or ask again.
 */
export async function runTool(name: string, args: unknown, ctx: ToolContext): Promise<ToolResult> {
  const tool = tools[name as ToolName];
  if (!tool) return { error: 'UNKNOWN_TOOL', message: `Outil inconnu : ${name}` };

  const parsed = tool.input.safeParse(args ?? {});
  if (!parsed.success) {
    return { error: 'INVALID_ARGUMENTS', message: parsed.error.issues.map((i) => i.message).join(' ; ') };
  }
  try {
    return await (tool.run as (input: unknown, ctx: ToolContext) => Promise<ToolResult>)(parsed.data, ctx);
  } catch (error) {
    if (error instanceof DomainError) {
      return { error: error.code, message: error.message, ...(error.details && { details: error.details }) };
    }
    throw error;
  }
}
