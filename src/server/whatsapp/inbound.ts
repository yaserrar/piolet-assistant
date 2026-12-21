import 'server-only';
import { Prisma } from '~/generated/prisma/client';
import { prisma } from '~/server/config/prisma';
import type { InboundMessage } from './payload';

/**
 * Stores an inbound message in its customer's conversation. Returns null when this wamid was already stored:
 * Meta retries webhooks, and a retried message must not be answered twice.
 */
export async function recordInbound(message: InboundMessage) {
  const conversation = await prisma.conversation.upsert({
    where: { waId: message.from },
    create: { waId: message.from, profileName: message.profileName },
    update: message.profileName ? { profileName: message.profileName } : {},
  });

  try {
    const stored = await prisma.message.create({
      data: {
        conversationId: conversation.id,
        wamid: message.wamid,
        direction: 'INBOUND',
        type: message.type,
        text: message.text,
        mediaId: message.mediaId,
        status: 'RECEIVED',
        createdAt: message.timestamp,
      },
    });
    return { conversation, message: stored };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return null;
    throw error;
  }
}
