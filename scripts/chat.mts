// Talk to the assistant from the terminal, without WhatsApp: same storage, history, agent, tools and database
// (the dev one, from .env). Replies are printed instead of sent.
//
//   npm run chat                                   interactive, new conversation
//   npm run chat -- "message 1" "message 2" …      sends each message in turn, then exits
import { config } from 'dotenv';

config({ quiet: true });

const { createInterface } = await import('node:readline/promises');
const { prisma } = await import('~/server/config/prisma');
const { processConversation } = await import('~/server/agent/process');

const conversation = await prisma.conversation.create({
  data: { waId: `terminal-${Date.now()}`, profileName: 'Terminal' },
});

const channel = {
  send: async (_to: string, text: string) => {
    console.log(`\n\x1b[32mPIOLET ›\x1b[0m ${text}\n`);
    return null;
  },
};

async function say(text: string) {
  console.log(`\x1b[36mClient ›\x1b[0m ${text}`);
  await prisma.message.create({
    data: { conversationId: conversation.id, direction: 'INBOUND', type: 'TEXT', text, status: 'RECEIVED' },
  });
  await processConversation(conversation.id, channel);
}

const scripted = process.argv.slice(2);
if (scripted.length > 0) {
  for (const text of scripted) await say(text);
} else {
  const rl = createInterface({ input: process.stdin, output: process.stdout });
  console.log('Conversation de test (Ctrl+C pour quitter)\n');
  for (;;) {
    const text = (await rl.question('')).trim();
    if (text) await say(text);
  }
}
await prisma.$disconnect();
