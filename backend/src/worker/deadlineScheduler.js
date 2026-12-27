// Controllo periodico delle scadenze e dei promemoria.
import { SESSION_EVENT } from "../events/sessionEvents.js";
import { SEND_EMAIL } from "./handlers/sendEmail.js";

export function createDeadlineScheduler({
  sessionRepository,
  jobRepository,
  fileStore,
  eventBus,
  reminderBeforeMs,
  webBaseUrl,
  now = () => new Date(),
}) {
  function sessionLink(session) {
    return `${webBaseUrl}/sessioni/${session._id}`;
  }

  function queueEmail({ to, subject, text }) {
    return jobRepository.enqueue({ type: SEND_EMAIL, payload: { to, subject, text } });
  }

  function formatDate(date) {
    return date.toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Rome" });
  }

  async function expireSessions() {
    let count = 0;
    for (;;) {
      const session = await sessionRepository.expireNext(now());
      if (!session) return count;
      count += 1;
      if (session.fileId) {
        await fileStore.remove(session.fileId);
        await sessionRepository.clearFile(session._id);
      }
      await eventBus.publish({ type: SESSION_EVENT.EXPIRED, session, at: now() });
      for (const participant of session.participants) {
        await queueEmail({
          to: participant.email,
          subject: `Sessione scaduta: ${session.title}`,
          text: [
            `Il termine per firmare "${session.title}" e' passato senza le firme di tutti i partecipanti.`,
            "La sessione e' stata chiusa: sulla blockchain non e' stato scritto nulla.",
            "Per riprovare, il creatore puo' aprire una nuova sessione.",
            "",
            `Dettagli: ${sessionLink(session)}`,
          ].join("\n"),
        });
      }
    }
  }

  async function sendReminders() {
    let count = 0;
    for (;;) {
      const current = now();
      const session = await sessionRepository.claimNextReminder(
        current,
        new Date(current.getTime() + reminderBeforeMs),
      );
      if (!session) return count;
      count += 1;
      await eventBus.publish({ type: SESSION_EVENT.REMINDER_SENT, session, at: current });
      const waiting = session.participants.filter((participant) => participant.signature === null);
      for (const participant of waiting) {
        await queueEmail({
          to: participant.email,
          subject: `Promemoria: "${session.title}" scade presto`,
          text: [
            `Manca la tua firma sul documento "${session.title}".`,
            `Il termine e' il ${formatDate(session.expiresAt)}: dopo, la sessione verra' chiusa.`,
            "",
            `Apri la sessione: ${sessionLink(session)}`,
          ].join("\n"),
        });
      }
    }
  }

  return {
    async runOnce() {
      const expired = await expireSessions();
      const reminded = await sendReminders();
      return { expired, reminded };
    },
  };
}
