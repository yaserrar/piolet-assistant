import type { NextRequest } from 'next/server';
import { env, requireEnv } from '~/server/config/env';
import { logger } from '~/server/config/logger';
import { recordInbound } from '~/server/whatsapp/inbound';
import { extractMessages, webhookPayloadSchema } from '~/server/whatsapp/payload';
import { isValidSignature } from '~/server/whatsapp/signature';

const log = logger.child({ module: 'whatsapp-webhook' });

/**
 * Meta's verification handshake, done once when the webhook URL is saved in the Meta dashboard:
 * GET ?hub.mode=subscribe&hub.verify_token=<ours>&hub.challenge=<random> → answer the challenge as plain text.
 */
export function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const mode = params.get('hub.mode');
  const token = params.get('hub.verify_token');
  const challenge = params.get('hub.challenge');

  if (mode === 'subscribe' && token === requireEnv('WHATSAPP_VERIFY_TOKEN') && challenge) {
    log.info('webhook verified by Meta');
    return new Response(challenge, { status: 200, headers: { 'content-type': 'text/plain' } });
  }
  log.warn({ mode, tokenMatches: token === env.WHATSAPP_VERIFY_TOKEN }, 'webhook verification refused');
  return new Response('Forbidden', { status: 403 });
}

/**
 * Incoming messages and delivery statuses. Checked (signature), stored once per wamid, then answered with 200
 * straight away: Meta retries when the answer is slow or not 2xx.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  if (!isValidSignature(rawBody, req.headers.get('x-hub-signature-256'), requireEnv('WHATSAPP_APP_SECRET'))) {
    log.warn('webhook refused: bad or missing signature');
    return new Response('Invalid signature', { status: 401 });
  }

  const parsed = webhookPayloadSchema.safeParse(JSON.parse(rawBody));
  if (!parsed.success) {
    // Acknowledge anyway: a payload we can't read won't become readable on retry.
    log.warn({ issues: parsed.error.issues.slice(0, 3) }, 'webhook payload not understood');
    return new Response('OK', { status: 200 });
  }

  const ourNumber = requireEnv('WHATSAPP_PHONE_NUMBER_ID');
  for (const message of extractMessages(parsed.data)) {
    if (message.phoneNumberId !== ourNumber) continue; // another number on the same Meta app
    const stored = await recordInbound(message);
    if (!stored) {
      log.info({ wamid: message.wamid }, 'duplicate message ignored');
      continue;
    }
    log.info(
      { wamid: message.wamid, from: message.from, type: message.type, conversationId: stored.conversation.id },
      'message received',
    );
    // Phase 4/5: hand the message to the assistant here (in the background) and reply on WhatsApp.
  }

  return new Response('OK', { status: 200 });
}
