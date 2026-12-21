import 'server-only';
import type { Content } from '@google/genai';
import type { Message } from '~/generated/prisma/client';
import { logger } from '~/server/config/logger';
import { prisma } from '~/server/config/prisma';
import { downloadMedia, markReadAndTyping, sendText } from '~/server/whatsapp/client';
import { FALLBACK_REPLY, runAgent, type Generate } from './agent';
import { listProducts } from '~/server/domain/catalogue';
import { transcribe } from './gemini';

const log = logger.child({ module: 'process' });

const HISTORY_MESSAGES = 30;
const TECHNICAL_ERROR_REPLY =
  'Désolé, un problème technique m’empêche de répondre pour le moment. Réessayez dans quelques minutes.';

/** How a turn reaches the customer and how voice notes are read. WhatsApp + Gemini in production. */
export type Channel = {
  send: (to: string, text: string) => Promise<string | null>; // returns the outbound wamid, if any
  beforeTurn?: (lastInboundWamid: string) => Promise<void>;
  readVoiceNote?: (mediaId: string) => Promise<string>;
  generate?: Generate;
};

export const whatsappChannel: Channel = {
  send: sendText,
  beforeTurn: markReadAndTyping,
  readVoiceNote: async (mediaId) => {
    const [audio, products] = await Promise.all([downloadMedia(mediaId), listProducts()]);
    return transcribe(audio, products);
  },
};

// One conversation is processed by one worker at a time (this process runs as a single instance; with several
// instances this would become a Postgres advisory lock or a queue keyed by conversation).
const queues = new Map<string, Promise<void>>();

/**
 * Answers every message of the conversation that has not been answered yet. Safe to call many times: calls for
 * the same conversation wait for each other, and each run picks up whatever is still RECEIVED. Messages left
 * RECEIVED by a crash are answered the next time this conversation is processed.
 */
export function processConversation(conversationId: string, channel: Channel = whatsappChannel): Promise<void> {
  const previous = queues.get(conversationId) ?? Promise.resolve();
  const next = previous
    .then(() => drain(conversationId, channel))
    .catch((error: unknown) => log.error({ err: error, conversationId }, 'processing failed'))
    .finally(() => {
      if (queues.get(conversationId) === next) queues.delete(conversationId);
    });
  queues.set(conversationId, next);
  return next;
}

async function drain(conversationId: string, channel: Channel) {
  // Loop: messages that arrive while the assistant is answering are answered right after, together.
  for (;;) {
    const pending = await prisma.message.findMany({
      where: { conversationId, direction: 'INBOUND', status: 'RECEIVED' },
      orderBy: { createdAt: 'asc' },
    });
    if (pending.length === 0) return;
    await answer(conversationId, pending, channel);
  }
}

async function answer(conversationId: string, pending: Message[], channel: Channel) {
  const conversation = await prisma.conversation.findUniqueOrThrow({ where: { id: conversationId } });
  const ids = pending.map((m) => m.id);
  const lastWamid = pending.at(-1)?.wamid;
  if (lastWamid) await channel.beforeTurn?.(lastWamid);

  try {
    const texts: string[] = [];
    for (const message of pending) texts.push(await readMessage(message, channel));

    const result = await runAgent(
      {
        conversationId,
        customerName: conversation.profileName,
        history: await loadHistory(conversationId, ids),
        userText: texts.join('\n'),
      },
      channel.generate,
    );

    await reply(conversationId, conversation.waId, result.reply, channel);
    await prisma.message.updateMany({ where: { id: { in: ids } }, data: { status: 'PROCESSED' } });
    log.info({ conversationId, messages: ids.length, tools: result.toolCalls.map((c) => c.name) }, 'turn answered');
  } catch (error) {
    log.error({ err: error, conversationId }, 'turn failed');
    await prisma.message.updateMany({
      where: { id: { in: ids } },
      data: { status: 'FAILED', error: error instanceof Error ? error.message.slice(0, 500) : String(error) },
    });
    await reply(conversationId, conversation.waId, TECHNICAL_ERROR_REPLY, channel).catch(() => undefined);
  }
}

/** The text the agent reads for one inbound message. Voice notes are transcribed once and the transcript kept. */
async function readMessage(message: Message, channel: Channel): Promise<string> {
  if (message.type === 'TEXT') return message.text ?? '';
  if (message.type === 'AUDIO') {
    if (message.transcript) return message.transcript;
    if (!message.mediaId || !channel.readVoiceNote) return '[note vocale impossible à lire]';
    const transcript = await channel.readVoiceNote(message.mediaId);
    await prisma.message.update({ where: { id: message.id }, data: { transcript } });
    log.info({ messageId: message.id, transcript }, 'voice note transcribed');
    return transcript;
  }
  return '[le client a envoyé un message qui n’est ni du texte ni une note vocale]';
}

async function reply(conversationId: string, to: string, text: string, channel: Channel) {
  let wamid: string | null = null;
  try {
    wamid = await channel.send(to, text);
  } catch (error) {
    await prisma.message.create({
      data: {
        conversationId,
        direction: 'OUTBOUND',
        type: 'TEXT',
        text,
        status: 'FAILED',
        error: error instanceof Error ? error.message.slice(0, 500) : String(error),
      },
    });
    throw error;
  }
  await prisma.message.create({
    data: { conversationId, wamid, direction: 'OUTBOUND', type: 'TEXT', text, status: 'SENT' },
  });
}

/**
 * The last exchanges of the conversation as Gemini contents, oldest first. Only messages that were part of a
 * completed exchange (answered inbound, sent outbound); consecutive messages of one side are merged.
 */
export async function loadHistory(conversationId: string, excludeIds: string[] = []): Promise<Content[]> {
  const messages = await prisma.message.findMany({
    where: {
      conversationId,
      id: { notIn: excludeIds },
      OR: [
        { direction: 'INBOUND', status: 'PROCESSED' },
        { direction: 'OUTBOUND', status: 'SENT' },
      ],
    },
    orderBy: { createdAt: 'desc' },
    take: HISTORY_MESSAGES,
  });

  const contents: Content[] = [];
  for (const message of messages.reverse()) {
    const role = message.direction === 'INBOUND' ? 'user' : 'model';
    const text = (message.direction === 'INBOUND' ? (message.transcript ?? message.text) : message.text) ?? '';
    if (!text) continue;
    const last = contents.at(-1);
    if (last?.role === role) last.parts!.push({ text });
    else contents.push({ role, parts: [{ text }] });
  }
  // A conversation sent to the model starts with the customer
  while (contents[0]?.role === 'model') contents.shift();
  return contents;
}

export { FALLBACK_REPLY };
