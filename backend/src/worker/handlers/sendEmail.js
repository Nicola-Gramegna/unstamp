// Lavoro send_email: invia una e-mail.
import { PermanentJobError } from "../jobRunner.js";

export const SEND_EMAIL = "send_email";

export function createSendEmailHandler({ mailer }) {
  return async function sendEmail({ to, subject, text }) {
    const fields = [to, subject, text];
    if (!fields.every((field) => typeof field === "string" && field.trim() !== "")) {
      throw new PermanentJobError("E-mail incompleta: servono destinatario, oggetto e testo");
    }

    const { messageId } = await mailer.send({ to, subject, text });
    return { messageId };
  };
}
