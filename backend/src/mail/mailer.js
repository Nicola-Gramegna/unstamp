// Invio delle e-mail tramite SMTP: unico modulo che usa Nodemailer.
import nodemailer from "nodemailer";

export function createMailer({ host, port, from }) {
  const transport = nodemailer.createTransport({ host, port, secure: false });

  return {
    async send({ to, subject, text, attachments = [] }) {
      const info = await transport.sendMail({ from, to, subject, text, attachments });
      return { messageId: info.messageId };
    },

    close() {
      transport.close();
    },
  };
}
