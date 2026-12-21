import 'server-only';
import type { Content, GenerateContentParameters, GenerateContentResponse } from '@google/genai';
import { logger } from '~/server/config/logger';
import { gemini, geminiModel } from './gemini';
import { systemInstruction } from './prompt';
import { runTool, toolDeclarations, type ToolResult } from './tools';

const log = logger.child({ module: 'agent' });

/** A model call. Production: Gemini. Tests: a scripted fake. */
export type Generate = (params: GenerateContentParameters) => Promise<GenerateContentResponse>;
const geminiGenerate: Generate = (params) => gemini().models.generateContent(params);

const MAX_STEPS = 6; // model ↔ tools round trips for one customer turn

export const FALLBACK_REPLY =
  'Désolé, je n’ai pas pu traiter votre demande. Pouvez-vous reformuler, en précisant le produit et la quantité ?';

/** WhatsApp formatting: *bold*, not Markdown's **bold**; no # headings. */
export function toWhatsAppText(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    .replace(/^#{1,6}\s+/gm, '')
    .trim();
}

export type AgentTurn = {
  conversationId: string;
  customerName: string | null;
  /** Earlier exchanges, oldest first (user = customer, model = assistant) */
  history: Content[];
  /** What the customer just said (text, or the transcript of a voice note) */
  userText: string;
};

export type AgentResult = {
  reply: string;
  toolCalls: { name: string; args: unknown; result: ToolResult }[];
};

/**
 * One customer turn: the model reads the conversation, calls tools until it can answer, then answers.
 *
 * The reply sent on WhatsApp is decided here, not left to the model: when a tool produced a customer message
 * (a quote, an order confirmation, a cancellation), that exact text is sent; otherwise the model's own text
 * (a question, an explanation).
 */
export async function runAgent(turn: AgentTurn, generate: Generate = geminiGenerate): Promise<AgentResult> {
  const contents: Content[] = [...turn.history, { role: 'user', parts: [{ text: turn.userText }] }];
  const toolCalls: AgentResult['toolCalls'] = [];
  const customerMessages: string[] = [];
  const ctx = { conversationId: turn.conversationId, quotesCreatedThisTurn: new Set<number>() };

  for (let step = 0; step < MAX_STEPS; step++) {
    const response = await generate({
      model: geminiModel(),
      contents,
      config: {
        systemInstruction: systemInstruction(turn.customerName),
        tools: [{ functionDeclarations: toolDeclarations }],
        automaticFunctionCalling: { disable: true },
        temperature: 0.2,
      },
    });

    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      const text = response.text?.trim();
      return { reply: customerMessages.at(-1) ?? (text ? toWhatsAppText(text) : FALLBACK_REPLY), toolCalls };
    }

    // Keep the model's turn as returned (it may carry thought signatures the next call needs).
    const modelContent = response.candidates?.[0]?.content;
    contents.push(modelContent ?? { role: 'model', parts: calls.map((functionCall) => ({ functionCall })) });

    const responses = [];
    for (const call of calls) {
      const name = call.name ?? '';
      const result = await runTool(name, call.args, ctx);
      log.info({ tool: name, args: call.args, error: result.error }, 'tool call');
      toolCalls.push({ name, args: call.args, result });
      if (typeof result.customerMessage === 'string') customerMessages.push(result.customerMessage);
      responses.push({ functionResponse: { id: call.id, name, response: result } });
    }
    contents.push({ role: 'user', parts: responses });
  }

  log.warn({ conversationId: turn.conversationId, toolCalls: toolCalls.length }, 'agent stopped: too many steps');
  return { reply: customerMessages.at(-1) ?? FALLBACK_REPLY, toolCalls };
}
