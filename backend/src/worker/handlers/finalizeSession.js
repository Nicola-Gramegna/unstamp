// Lavoro finalize_session: riassunto, attestato, e-mail finale e cancellazione del PDF.
import { createCertificatePdf } from "../../documents/certificate.js";
import { describeEventLine, formatDateTime } from "../../events/eventTexts.js";
import { SESSION_EVENT } from "../../events/sessionEvents.js";
import { SESSION_STATUS } from "../../repositories/sessionRepository.js";
import { PermanentJobError } from "../jobRunner.js";

export const FINALIZE_SESSION = "finalize_session";

export function createFinalizeSessionHandler({
  sessionRepository,
  eventRepository,
  fileStore,
  aiAdapter,
  mailer,
  eventBus,
  webBaseUrl,
}) {
  return async function finalizeSession({ sessionDbId }) {
    const session = await sessionRepository.findById(sessionDbId);
    if (!session) throw new PermanentJobError("Sessione non trovata");
    if (session.status !== SESSION_STATUS.REGISTERED) {
      throw new PermanentJobError("La sessione non e' registrata sulla blockchain");
    }
    if (session.finalizedAt) return { alreadyFinalized: true };

    const pdf = session.fileId ? await fileStore.read(session.fileId) : null;
    if (!pdf) throw new PermanentJobError("Il PDF della sessione non e' piu' sul server");

    const events = await eventRepository.findBySession(session._id);
    const eventLines = events.map(describeEventLine);
    const { summary } = await aiAdapter.summarizeEvents({ title: session.title, eventLines });

    const verifyUrl = `${webBaseUrl}/verifica/${session.chainSessionId}`;
    const completedText = formatDateTime(session.registration.completedAt);
    const certificate = await createCertificatePdf({
      title: session.title,
      documentHash: session.documentHash,
      chainSessionId: session.chainSessionId,
      registration: session.registration,
      signers: session.participants.map((participant) => participant.walletAddress),
      eventLines,
      verifyUrl,
      completedText,
    });

    const text = [
      `Il documento "${session.title}" e' stato firmato da tutti i partecipanti e registrato sulla blockchain il ${completedText}.`,
      "",
      "Riassunto:",
      summary,
      "",
      "In allegato trovi:",
      `- ${session.fileName}: il documento firmato, identico all'originale;`,
      "- attestato-unstamp.pdf: l'attestato con il codice QR e il riferimento alla registrazione.",
      "",
      `Stato pubblico della registrazione: ${verifyUrl}`,
      `Transazione: ${session.registration.txHash ?? "non disponibile"}`,
      "",
      "Conserva questa e-mail: dopo l'invio Unstamp cancella il documento dai propri server.",
    ].join("\n");

    // In caso di nuovo tentativo, chi ha già ricevuto l'e-mail non la riceve di nuovo.
    const alreadySent = session.finalEmailSentTo ?? [];
    for (const participant of session.participants) {
      if (alreadySent.includes(participant.email)) continue;
      await mailer.send({
        to: participant.email,
        subject: `Documento firmato e registrato: ${session.title}`,
        text,
        attachments: [
          { filename: session.fileName, content: pdf },
          { filename: "attestato-unstamp.pdf", content: certificate },
        ],
      });
      await sessionRepository.addFinalEmailRecipient(session._id, participant.email);
    }

    await fileStore.remove(session.fileId);
    const finalized = await sessionRepository.markFinalized(session._id);
    await eventBus.publish({ type: SESSION_EVENT.FINALIZED, session: finalized });

    return { emails: session.participants.length };
  };
}
