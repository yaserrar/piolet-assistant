import type { FunctionCall, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { beforeEach, expect, it } from 'vitest';
import { createConversation, resetDatabase, stockOf } from '~/test/db';
import { prisma } from '~/server/config/prisma';
import type { Generate } from './agent';
import { processConversation, type Channel } from './process';

/**
 * The journey from the brief, end to end through the real processing path (storage, history, tools, domain,
 * database), with the model and WhatsApp replaced by fakes. The fake model reacts to the customer's last
 * message the way Gemini did in the live run; everything the customer receives is checked word for word.
 */

function fakeGemini(): Generate {
  return async (params: GenerateContentParameters) => {
    const contents = params.contents as { role: string; parts: { text?: string; functionResponse?: unknown }[] }[];
    const last = contents.at(-1)!;
    const reply = (calls: FunctionCall[] | null, text?: string) =>
      ({
        functionCalls: calls ?? undefined,
        text,
        candidates: [
          { content: { role: 'model', parts: calls ? calls.map((c) => ({ functionCall: c })) : [{ text }] } },
        ],
      }) as unknown as GenerateContentResponse;

    if (last.parts.some((p) => p.functionResponse)) return reply(null, 'ok'); // after tools: done
    const said = last.parts
      .map((p) => p.text ?? '')
      .join(' ')
      .toLowerCase();
    if (said.includes('sept mètres carrés')) {
      return reply([{ name: 'create_quote', args: { items: [{ ref: 'STD', areaM2: 7 }] } }]);
    }
    if (said.includes('cinq plaques hydrofuges grand format')) {
      return reply([{ name: 'create_quote', args: { items: [{ ref: 'HYD', quantity: 5 }] } }]);
    }
    if (said.includes('je valide le devis 2')) return reply([{ name: 'confirm_quote', args: { number: 2 } }]);
    return reply(null, 'Pouvez-vous préciser ?');
  };
}

let conversationId: string;
const received: string[] = [];

const channel: Channel = {
  send: async (_to, text) => {
    received.push(text);
    return `wamid.out.${received.length}`;
  },
  // The customer validates by voice note: the transcription step returns what they said
  readVoiceNote: async () => 'Je valide le devis 2',
  generate: fakeGemini(),
};

async function customerSays(message: { text: string } | { voiceNote: string }) {
  await prisma.message.create({
    data:
      'text' in message
        ? { conversationId, direction: 'INBOUND', status: 'RECEIVED', type: 'TEXT', text: message.text }
        : { conversationId, direction: 'INBOUND', status: 'RECEIVED', type: 'AUDIO', mediaId: message.voiceNote },
  });
  await processConversation(conversationId, channel);
  return received.at(-1);
}

beforeEach(async () => {
  await resetDatabase();
  conversationId = (await createConversation('212600000042')).id;
  received.length = 0;
});

it('reproduces the journey from the brief, message by message', async () => {
  expect(await customerSays({ text: 'Il me faut sept mètres carrés de plaques standard.' })).toBe(
    'Devis 1 • Plaque standard (STD), 3 pièces à 9,20 € chacune, pour couvrir 7 m² (3 m² par pièce). ' +
      'Total à payer 27,60 €. Pour commander, écrivez ou dites « Je valide le devis 1 ». ' +
      'Vous pouvez aussi modifier la demande ou répondre « Annuler ».',
  );

  expect(await customerSays({ text: 'Non, finalement cinq plaques hydrofuges grand format' })).toBe(
    'Devis 2 • Remplace le devis 1. Plaque hydrofuge grand format (HYD), 5 pièces à 14,80 € chacune. ' +
      'Total à payer 74,00 €. Pour commander, écrivez ou dites « Je valide le devis 2 ». ' +
      'Vous pouvez aussi modifier la demande ou répondre « Annuler ».',
  );

  expect(await customerSays({ voiceNote: 'MEDIA-VOICE-1' })).toBe(
    'Votre commande est confirmée ! Référence CMD-0001 : Plaque hydrofuge grand format (HYD) × 5. ' +
      'Total 74,00 €. Le stock est réservé à votre nom.',
  );

  // One thread, three answers, nothing pending; stock reserved for the confirmed quote only
  expect(received).toHaveLength(3);
  expect(await prisma.message.count({ where: { direction: 'INBOUND', status: { not: 'PROCESSED' } } })).toBe(0);
  expect(await prisma.message.findFirst({ where: { type: 'AUDIO' } })).toMatchObject({
    transcript: 'Je valide le devis 2',
  });
  expect(await prisma.quote.findMany({ orderBy: { number: 'asc' }, select: { number: true, status: true } })).toEqual([
    { number: 1, status: 'SUPERSEDED' },
    { number: 2, status: 'CONFIRMED' },
  ]);
  expect(await stockOf('HYD')).toBe(7);
  expect(await stockOf('STD')).toBe(40);
});
