import { formatEuros } from './money';
import type { OrderDto, QuoteDto, QuoteLineDto } from './types';

/**
 * The texts the customer receives for quotes and orders. Written by code, not by the model: amounts, numbers
 * and the confirmation phrase must be exact, every time. Wording follows the brief:
 * "Devis 2 • Remplace le devis 1. Plaque hydrofuge grand format (HYD), 5 pièces à 14,80 € chacune. Total à
 * payer 74,00 €. Pour commander, écrivez ou dites « Je valide le devis 2 ». …"
 */

/** 7 → "7", 1.5 → "1,5" */
const formatArea = (m2: number) => m2.toLocaleString('fr-FR', { maximumFractionDigits: 2 }).replace(/\s/g, ' ');

function describeLine(line: QuoteLineDto): string {
  const pieces =
    line.quantity > 1
      ? `${line.quantity} pièces à ${formatEuros(line.unitPriceCents)} chacune`
      : `1 pièce à ${formatEuros(line.unitPriceCents)}`;
  const area =
    line.requestedAreaM2 === null
      ? ''
      : `, pour couvrir ${formatArea(line.requestedAreaM2)} m² (${formatArea(line.pieceAreaM2)} m² par pièce)`;
  return `${line.name} (${line.ref}), ${pieces}${area}`;
}

/** The validation phrase for a quote, also what the agent recognises when the customer says it. */
export const validationPhrase = (number: number) => `Je valide le devis ${number}`;

export function quoteMessage(quote: QuoteDto): string {
  const header = quote.replacesNumber
    ? `Devis ${quote.number} • Remplace le devis ${quote.replacesNumber}.`
    : `Devis ${quote.number} •`;
  const lines =
    quote.lines.length === 1
      ? ` ${describeLine(quote.lines[0]!)}.`
      : `\n${quote.lines.map((line) => `- ${describeLine(line)}`).join('\n')}\n`;
  return (
    `${header}${lines} Total à payer ${formatEuros(quote.totalCents)}. ` +
    `Pour commander, écrivez ou dites « ${validationPhrase(quote.number)} ». ` +
    `Vous pouvez aussi modifier la demande ou répondre « Annuler ».`
  ).replace(/\n /g, '\n');
}

export function orderConfirmedMessage(order: OrderDto): string {
  const items = order.lines.map((line) => `${line.name} (${line.ref}) × ${line.quantity}`).join(', ');
  return (
    `Votre commande est confirmée ! Référence ${order.reference} : ${items}. ` +
    `Total ${formatEuros(order.totalCents)}. Le stock est réservé à votre nom.`
  );
}

export function alreadyConfirmedMessage(order: OrderDto): string {
  return `Le devis ${order.quoteNumber} est déjà validé : votre commande ${order.reference} est confirmée.`;
}

export function quoteCancelledMessage(quote: QuoteDto): string {
  return `Le devis ${quote.number} est annulé. Envoyez une nouvelle demande quand vous voulez.`;
}
