import { afterEach, describe, expect, it, vi } from 'vitest';

async function loadEnv(vars: Record<string, string>) {
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', 'postgresql://test@localhost/test');
  for (const [key, value] of Object.entries(vars)) vi.stubEnv(key, value);
  return import('./env');
}

describe('env', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('returns a configured value', async () => {
    const { requireEnv } = await loadEnv({ WHATSAPP_PHONE_NUMBER_ID: '123456' });
    expect(requireEnv('WHATSAPP_PHONE_NUMBER_ID')).toBe('123456');
  });

  it('treats an empty value as missing and names it', async () => {
    const { requireEnv } = await loadEnv({ GEMINI_API_KEY: '' });
    expect(() => requireEnv('GEMINI_API_KEY')).toThrow('GEMINI_API_KEY is not set');
  });

  it('defaults the Graph API version and the Gemini model', async () => {
    const { env } = await loadEnv({ WHATSAPP_GRAPH_VERSION: '', GEMINI_MODEL: '' });
    expect(env.WHATSAPP_GRAPH_VERSION).toBeTruthy();
    expect(env.GEMINI_MODEL).toBeTruthy();
  });
});
