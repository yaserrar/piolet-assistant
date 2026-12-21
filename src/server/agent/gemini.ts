import 'server-only';
import { GoogleGenAI } from '@google/genai';
import { env, requireEnv } from '~/server/config/env';

let client: GoogleGenAI | undefined;

/** Gemini through an AI Studio API key. Switching to Vertex AI is a constructor change: `{ vertexai: true, project, location }`. */
export function gemini(): GoogleGenAI {
  client ??= new GoogleGenAI({ apiKey: requireEnv('GEMINI_API_KEY') });
  return client;
}

export const geminiModel = () => env.GEMINI_MODEL;

/**
 * Voice note → text, word for word. WhatsApp voice notes are OGG/Opus ("audio/ogg; codecs=opus"); Gemini takes
 * the bare MIME type. The transcript is stored with the message, so the agent and the back-office read text.
 */
export async function transcribe(audio: { data: Buffer; mimeType: string }): Promise<string> {
  const response = await gemini().models.generateContent({
    model: geminiModel(),
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: audio.mimeType.split(';')[0]!.trim(), data: audio.data.toString('base64') } },
          {
            text:
              'Transcris mot pour mot ce message vocal d’un client (chef de chantier), dans sa langue. ' +
              'Écris les nombres en chiffres. Réponds uniquement avec la transcription, sans commentaire. ' +
              'Si l’audio est vide ou incompréhensible, réponds exactement : [inaudible]',
          },
        ],
      },
    ],
    config: { temperature: 0 },
  });
  return response.text?.trim() || '[inaudible]';
}
