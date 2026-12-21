import { z } from 'zod';

/**
 * The parts of Meta's webhook payload this app reads. Everything else is ignored (`z.object` strips unknown
 * keys), so a new field from Meta never breaks parsing.
 * Docs: https://developers.facebook.com/docs/whatsapp/cloud-api/webhooks/payload-examples
 */
const messageSchema = z.object({
  id: z.string(), // wamid
  from: z.string(), // customer's WhatsApp ID (phone number, digits only)
  timestamp: z.string(),
  type: z.string(), // text, audio, image, interactive…
  text: z.object({ body: z.string() }).optional(),
  audio: z.object({ id: z.string(), mime_type: z.string().optional(), voice: z.boolean().optional() }).optional(),
});

const valueSchema = z.object({
  messaging_product: z.literal('whatsapp').optional(),
  metadata: z.object({ phone_number_id: z.string(), display_phone_number: z.string().optional() }),
  contacts: z.array(z.object({ wa_id: z.string(), profile: z.object({ name: z.string() }).optional() })).optional(),
  messages: z.array(messageSchema).optional(),
  statuses: z.array(z.object({ id: z.string(), status: z.string(), recipient_id: z.string().optional() })).optional(),
});

export const webhookPayloadSchema = z.object({
  object: z.string(),
  entry: z.array(
    z.object({
      id: z.string(),
      changes: z.array(z.object({ field: z.string(), value: valueSchema.optional() })),
    }),
  ),
});

export type WebhookPayload = z.infer<typeof webhookPayloadSchema>;

export type InboundMessage = {
  wamid: string;
  from: string;
  profileName: string | null;
  /** The bot number that received it: lets us ignore events for another number on the same app */
  phoneNumberId: string;
  type: 'TEXT' | 'AUDIO' | 'OTHER';
  text: string | null;
  mediaId: string | null;
  timestamp: Date;
};

/** Flattens a webhook into the customer messages it carries (delivery/read statuses are skipped). */
export function extractMessages(payload: WebhookPayload): InboundMessage[] {
  const result: InboundMessage[] = [];
  for (const entry of payload.entry) {
    for (const change of entry.changes) {
      const value = change.value;
      if (change.field !== 'messages' || !value?.messages) continue;
      for (const m of value.messages) {
        const contact = value.contacts?.find((c) => c.wa_id === m.from);
        const type = m.type === 'text' ? 'TEXT' : m.type === 'audio' ? 'AUDIO' : 'OTHER';
        result.push({
          wamid: m.id,
          from: m.from,
          profileName: contact?.profile?.name ?? null,
          phoneNumberId: value.metadata.phone_number_id,
          type,
          text: m.text?.body ?? null,
          mediaId: m.audio?.id ?? null,
          timestamp: new Date(Number(m.timestamp) * 1000),
        });
      }
    }
  }
  return result;
}
