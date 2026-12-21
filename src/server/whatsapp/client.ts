import 'server-only';
import { env, requireEnv } from '~/server/config/env';
import { logger } from '~/server/config/logger';

/** WhatsApp Cloud API calls (Graph API). The bot's number and token come from .env only. */

const log = logger.child({ module: 'whatsapp-client' });
const MAX_TEXT_LENGTH = 4096; // WhatsApp's limit for a text message

const graphUrl = (path: string) => `https://graph.facebook.com/${env.WHATSAPP_GRAPH_VERSION}/${path}`;
const authHeaders = () => ({ Authorization: `Bearer ${requireEnv('WHATSAPP_ACCESS_TOKEN')}` });

export class WhatsAppApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public body: unknown,
  ) {
    super(message);
    this.name = 'WhatsAppApiError';
  }
}

async function graph<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(graphUrl(path), {
    ...init,
    headers: { ...authHeaders(), 'content-type': 'application/json', ...init?.headers },
    signal: AbortSignal.timeout(15_000),
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const message = (body as { error?: { message?: string } } | null)?.error?.message ?? response.statusText;
    throw new WhatsAppApiError(`WhatsApp API ${response.status}: ${message}`, response.status, body);
  }
  return body as T;
}

/** Sends a text message and returns its wamid. */
export async function sendText(to: string, body: string): Promise<string> {
  const text = body.length > MAX_TEXT_LENGTH ? `${body.slice(0, MAX_TEXT_LENGTH - 1)}…` : body;
  const result = await graph<{ messages: { id: string }[] }>(`${requireEnv('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
    method: 'POST',
    body: JSON.stringify({
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to,
      type: 'text',
      text: { body: text, preview_url: false },
    }),
  });
  const wamid = result.messages[0]?.id;
  if (!wamid) throw new WhatsAppApiError('WhatsApp API returned no message id', 200, result);
  return wamid;
}

/**
 * Blue ticks + "typing…" while the assistant works on the answer. Purely cosmetic: a failure is logged, never
 * thrown (the indicator disappears by itself when the reply arrives or after about 25 seconds).
 */
export async function markReadAndTyping(wamid: string): Promise<void> {
  try {
    await graph(`${requireEnv('WHATSAPP_PHONE_NUMBER_ID')}/messages`, {
      method: 'POST',
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: wamid,
        typing_indicator: { type: 'text' },
      }),
    });
  } catch (error) {
    log.warn({ err: error, wamid }, 'could not mark the message as read');
  }
}

/** Downloads a media (voice note): first its short-lived URL, then the bytes, both with the access token. */
export async function downloadMedia(mediaId: string): Promise<{ data: Buffer; mimeType: string }> {
  const media = await graph<{ url: string; mime_type: string }>(mediaId);
  const response = await fetch(media.url, { headers: authHeaders(), signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new WhatsAppApiError(`Media download failed: ${response.status}`, response.status, null);
  return { data: Buffer.from(await response.arrayBuffer()), mimeType: media.mime_type };
}
