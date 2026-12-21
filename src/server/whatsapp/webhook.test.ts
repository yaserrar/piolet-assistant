import { createHmac } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { extractMessages, webhookPayloadSchema } from './payload';
import { isValidSignature } from './signature';

const secret = 'test-app-secret';
const sign = (body: string, key = secret) => `sha256=${createHmac('sha256', key).update(body).digest('hex')}`;

describe('isValidSignature', () => {
  const body = '{"object":"whatsapp_business_account"}';

  it('accepts a body signed with the app secret', () => {
    expect(isValidSignature(body, sign(body), secret)).toBe(true);
  });

  it('refuses a wrong secret, a changed body, a missing or malformed header', () => {
    expect(isValidSignature(body, sign(body, 'other-secret'), secret)).toBe(false);
    expect(isValidSignature(`${body} `, sign(body), secret)).toBe(false);
    expect(isValidSignature(body, null, secret)).toBe(false);
    expect(isValidSignature(body, 'sha256=zz', secret)).toBe(false);
    expect(isValidSignature(body, sign(body).replace('sha256=', 'sha1='), secret)).toBe(false);
  });
});

const payload = (value: unknown) => ({
  object: 'whatsapp_business_account',
  entry: [{ id: 'waba', changes: [{ field: 'messages', value }] }],
});

describe('extractMessages', () => {
  it('reads a text message with the sender profile name', () => {
    const parsed = webhookPayloadSchema.parse(
      payload({
        messaging_product: 'whatsapp',
        metadata: { phone_number_id: 'PN1' },
        contacts: [{ wa_id: '212600000000', profile: { name: 'Karim' } }],
        messages: [
          {
            id: 'wamid.1',
            from: '212600000000',
            timestamp: '1766300000',
            type: 'text',
            text: { body: 'Il me faut sept mètres carrés de plaques standard' },
          },
        ],
      }),
    );
    expect(extractMessages(parsed)).toEqual([
      {
        wamid: 'wamid.1',
        from: '212600000000',
        profileName: 'Karim',
        phoneNumberId: 'PN1',
        type: 'TEXT',
        text: 'Il me faut sept mètres carrés de plaques standard',
        mediaId: null,
        timestamp: new Date(1766300000 * 1000),
      },
    ]);
  });

  it('reads a voice note as AUDIO with its media id', () => {
    const parsed = webhookPayloadSchema.parse(
      payload({
        metadata: { phone_number_id: 'PN1' },
        messages: [
          {
            id: 'wamid.2',
            from: '212600000000',
            timestamp: '1766300000',
            type: 'audio',
            audio: { id: 'MEDIA1', mime_type: 'audio/ogg; codecs=opus', voice: true },
          },
        ],
      }),
    );
    expect(extractMessages(parsed)[0]).toMatchObject({
      type: 'AUDIO',
      mediaId: 'MEDIA1',
      text: null,
      profileName: null,
    });
  });

  it('skips delivery statuses', () => {
    const parsed = webhookPayloadSchema.parse(
      payload({ metadata: { phone_number_id: 'PN1' }, statuses: [{ id: 'wamid.3', status: 'delivered' }] }),
    );
    expect(extractMessages(parsed)).toEqual([]);
  });
});
