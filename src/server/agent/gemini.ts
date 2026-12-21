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
 * The vocabulary of the conversation, so that short or noisy voice notes are heard right: without it, "je valide
 * le devis 2" came back as "je valide de V2". Product names and references come from the live catalogue, so a
 * product added in the back-office is recognised too. The context helps recognise words; it never adds words.
 */
export function transcriptionPrompt(products: { ref: string; name: string }[]): string {
  const catalogue = products.map((p) => `${p.name} (${p.ref})`).join(' ; ');
  return `Transcris mot pour mot ce message vocal d'un client (chef de chantier) qui commande des matériaux à PIOLET sur WhatsApp, dans sa langue.

Contexte, pour reconnaître les mots (ne l'ajoute jamais s'il n'est pas prononcé) :
- produits du catalogue : ${catalogue || 'aucun'}
- mots fréquents : devis, numéro de devis, mètres carrés (m²), pièces, plaques, stock, commande, annuler
- phrases fréquentes : « je valide le devis 2 », « finalement… », « il me faut… »

Écris les nombres en chiffres (« devis 2 », « 7 m² », « 5 plaques »). Réponds uniquement avec la transcription, sans commentaire ni guillemets. Si l'audio est vide ou incompréhensible, réponds exactement : [inaudible]`;
}

/**
 * Voice note → text, word for word. WhatsApp voice notes are OGG/Opus ("audio/ogg; codecs=opus"); Gemini takes
 * the bare MIME type. The transcript is stored with the message, so the agent and the back-office read text.
 */
export async function transcribe(
  audio: { data: Buffer; mimeType: string },
  products: { ref: string; name: string }[],
): Promise<string> {
  const response = await gemini().models.generateContent({
    model: geminiModel(),
    contents: [
      {
        role: 'user',
        parts: [
          { inlineData: { mimeType: audio.mimeType.split(';')[0]!.trim(), data: audio.data.toString('base64') } },
          {
            text: transcriptionPrompt(products),
          },
        ],
      },
    ],
    config: { temperature: 0 },
  });
  return response.text?.trim() || '[inaudible]';
}
