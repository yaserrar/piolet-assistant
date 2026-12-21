import type { FunctionCall, GenerateContentResponse } from '@google/genai';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createConversation, resetDatabase, stockOf } from '~/test/db';
import { prisma } from '~/server/config/prisma';
import { runAgent, toWhatsAppText, type Generate } from './agent';
import { processConversation, type Channel } from './process';

/** A fake model: each call returns the next scripted step (tool calls, or a final text). */
type Step = { calls: FunctionCall[] } | { text: string };
function scripted(...steps: Step[]): Generate & { requests: unknown[] } {
  const requests: unknown[] = [];
  const generate = vi.fn(async (params: unknown) => {
    requests.push(structuredClone(params)); // the agent keeps appending to the same contents array
    const step = steps.shift();
    if (!step) throw new Error('the fake model has no more scripted steps');
    const parts = 'calls' in step ? step.calls.map((functionCall) => ({ functionCall })) : [{ text: step.text }];
    return {
      functionCalls: 'calls' in step ? step.calls : undefined,
      text: 'text' in step ? step.text : undefined,
      candidates: [{ content: { role: 'model', parts } }],
    } as unknown as GenerateContentResponse;
  });
  return Object.assign(generate, { requests });
}

const call = (name: string, args: Record<string, unknown> = {}): FunctionCall => ({ name, args });

let conversationId: string;

beforeEach(async () => {
  await resetDatabase();
  conversationId = (await createConversation()).id;
});

const turn = (userText: string) => ({ conversationId, customerName: null, history: [], userText });

describe('runAgent', () => {
  it('sends the quote text written by code, not the model’s paraphrase', async () => {
    const model = scripted(
      { calls: [call('create_quote', { items: [{ ref: 'HYD', quantity: 5 }] })] },
      { text: 'Voici votre devis pour 5 plaques, soit environ 74 €.' },
    );
    const { reply } = await runAgent(turn('cinq plaques hydrofuges grand format'), model);
    expect(reply).toBe(
      'Devis 1 • Plaque hydrofuge grand format (HYD), 5 pièces à 14,80 € chacune. Total à payer 74,00 €. ' +
        'Pour commander, écrivez ou dites « Je valide le devis 1 ». Vous pouvez aussi modifier la demande ou ' +
        'répondre « Annuler ».',
    );
  });

  it('refuses to confirm a quote created in the same turn: the customer has not seen it', async () => {
    const model = scripted(
      { calls: [call('create_quote', { items: [{ ref: 'HYD', quantity: 5 }] })] },
      { calls: [call('confirm_quote', { number: 1 })] },
      { text: 'Voici le devis.' },
    );
    const { reply, toolCalls } = await runAgent(turn('5 HYD et je valide'), model);
    expect(toolCalls[1]?.result.error).toBe('QUOTE_NOT_SEEN_YET');
    expect(reply.startsWith('Devis 1 •')).toBe(true);
    expect(await prisma.order.count()).toBe(0);
    expect(await stockOf('HYD')).toBe(12);
  });

  it('confirms a quote sent in an earlier turn', async () => {
    await runAgent(
      turn('5 HYD'),
      scripted({ calls: [call('create_quote', { items: [{ ref: 'HYD', quantity: 5 }] })] }, { text: 'ok' }),
    );
    const { reply } = await runAgent(
      turn('Je valide le devis 1'),
      scripted({ calls: [call('confirm_quote', { number: 1 })] }, { text: 'ok' }),
    );
    expect(reply.startsWith('Votre commande est confirmée !')).toBe(true);
    expect(await stockOf('HYD')).toBe(7);
  });

  it('hands business refusals and bad arguments back to the model, which explains them', async () => {
    const model = scripted(
      {
        calls: [call('create_quote', { items: [{ ref: 'HYD', quantity: 20 }] }), call('create_quote', { items: 'x' })],
      },
      { text: 'Il ne reste que 12 plaques **HYD**.' },
    );
    const { reply, toolCalls } = await runAgent(turn('20 HYD'), model);
    expect(toolCalls.map((c) => c.result.error)).toEqual(['INSUFFICIENT_STOCK', 'INVALID_ARGUMENTS']);
    expect(toolCalls[0]?.result.details).toEqual({ shortages: [{ ref: 'HYD', requested: 20, available: 12 }] });
    expect(reply).toBe('Il ne reste que 12 plaques *HYD*.');
  });

  it('declares every tool to the model, with JSON Schema parameters', async () => {
    const model = scripted({ text: 'Bonjour !' });
    await runAgent(turn('bonjour'), model);
    const request = model.requests[0] as { config: { tools: { functionDeclarations: { name: string }[] }[] } };
    expect(request.config.tools[0]?.functionDeclarations.map((d) => d.name)).toEqual([
      'search_catalogue',
      'compute_quantity',
      'get_current_quote',
      'create_quote',
      'confirm_quote',
      'cancel_quote',
    ]);
  });
});

describe('toWhatsAppText', () => {
  it('turns Markdown bold and headings into WhatsApp formatting', () => {
    expect(toWhatsAppText('## Devis\nPlaque **HYD** et **MINI**')).toBe('Devis\nPlaque *HYD* et *MINI*');
  });
});

describe('processConversation', () => {
  const inbound = (data: { type?: 'TEXT' | 'AUDIO'; text?: string; mediaId?: string; wamid?: string }) =>
    prisma.message.create({
      data: { conversationId, direction: 'INBOUND', status: 'RECEIVED', type: data.type ?? 'TEXT', ...data },
    });

  const fakeChannel = (generate: Generate, transcript = 'Il me faut sept mètres carrés de plaques standard.') => {
    const sent: string[] = [];
    const readVoiceNote = vi.fn(async () => transcript);
    const channel: Channel = {
      send: async (_to, text) => {
        sent.push(text);
        return `wamid.out.${sent.length}`;
      },
      readVoiceNote,
      generate,
    };
    return { channel, sent, readVoiceNote };
  };

  it('transcribes a voice note once, keeps the transcript and answers it', async () => {
    const voice = await inbound({ type: 'AUDIO', mediaId: 'MEDIA1', wamid: 'wamid.in.1' });
    const model = scripted({ calls: [call('create_quote', { items: [{ ref: 'STD', areaM2: 7 }] })] }, { text: 'ok' });
    const { channel, sent, readVoiceNote } = fakeChannel(model);

    await processConversation(conversationId, channel);

    expect(readVoiceNote).toHaveBeenCalledOnce();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain('Devis 1 • Plaque standard (STD), 3 pièces');
    const stored = await prisma.message.findUniqueOrThrow({ where: { id: voice.id } });
    expect(stored).toMatchObject({
      status: 'PROCESSED',
      transcript: 'Il me faut sept mètres carrés de plaques standard.',
    });
    expect(await prisma.message.count({ where: { direction: 'OUTBOUND', status: 'SENT' } })).toBe(1);
  });

  it('answers messages sent in a row in one turn, and never answers them again', async () => {
    await inbound({ text: 'Bonjour' });
    await inbound({ text: 'il me faut 2 plaques MINI' });
    const model = scripted(
      { calls: [call('create_quote', { items: [{ ref: 'MINI', quantity: 2 }] })] },
      { text: 'ok' },
    );
    const { channel, sent } = fakeChannel(model);

    await processConversation(conversationId, channel);
    await processConversation(conversationId, channel); // nothing left to answer: the fake model is not called

    expect(sent).toHaveLength(1);
    const request = model.requests[0] as { contents: { role: string; parts: { text?: string }[] }[] };
    expect(request.contents.at(-1)?.parts[0]?.text).toBe('Bonjour\nil me faut 2 plaques MINI');
  });

  it('gives the model the earlier exchanges as history', async () => {
    await inbound({ text: '5 HYD' });
    await processConversation(
      conversationId,
      fakeChannel(scripted({ calls: [call('create_quote', { items: [{ ref: 'HYD', quantity: 5 }] })] }, { text: 'ok' }))
        .channel,
    );
    await inbound({ text: 'Je valide le devis 1' });
    const model = scripted({ calls: [call('confirm_quote', { number: 1 })] }, { text: 'ok' });
    const { channel, sent } = fakeChannel(model);
    await processConversation(conversationId, channel);

    const request = model.requests[0] as { contents: { role: string; parts: { text?: string }[] }[] };
    expect(request.contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(request.contents[1]?.parts[0]?.text).toContain('Devis 1 •');
    expect(sent[0]?.startsWith('Votre commande est confirmée !')).toBe(true);
  });

  it('when the model fails, apologises and marks the messages FAILED instead of leaving them pending', async () => {
    const message = await inbound({ text: '5 HYD' });
    const failing: Generate = async () => {
      throw new Error('Gemini unavailable');
    };
    const { channel, sent } = fakeChannel(failing);

    await processConversation(conversationId, channel);

    expect(sent).toEqual([
      'Désolé, un problème technique m’empêche de répondre pour le moment. Réessayez dans quelques minutes.',
    ]);
    expect(await prisma.message.findUniqueOrThrow({ where: { id: message.id } })).toMatchObject({
      status: 'FAILED',
      error: 'Gemini unavailable',
    });
  });
});
