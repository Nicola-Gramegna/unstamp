// Lettura delle e-mail ricevute da Mailpit nei test.
import { setTimeout as sleep } from "node:timers/promises";

export const TEST_SMTP = {
  host: process.env.TEST_SMTP_HOST ?? "localhost",
  port: Number(process.env.TEST_SMTP_PORT ?? 1025),
  from: "Unstamp <noreply@unstamp.local>",
};

const MAILPIT_URL = process.env.TEST_MAILPIT_URL ?? "http://localhost:8025";

export async function readMailbox(address, { atLeast = 1 } = {}) {
  let summaries = [];
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const response = await fetch(`${MAILPIT_URL}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`);
    summaries = (await response.json()).messages;
    if (summaries.length >= atLeast) break;
    await sleep(100);
  }
  return Promise.all(
    summaries.map(async (summary) => {
      const response = await fetch(`${MAILPIT_URL}/api/v1/message/${summary.ID}`);
      const message = await response.json();
      return {
        to: message.To.map((recipient) => recipient.Address),
        from: message.From.Address,
        subject: message.Subject,
        text: message.Text,
        attachments: message.Attachments.map((attachment) => attachment.FileName),
      };
    }),
  );
}

let counter = 0;
export function uniqueAddress(name = "posta") {
  counter += 1;
  return `${name}-${Date.now()}-${counter}@esempio.test`;
}
