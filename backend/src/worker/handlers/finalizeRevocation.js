// Lavoro finalize_revocation: e-mail di revoca e cancellazione dei dati temporanei.
import { describeEventLine, formatDateTime } from "../../events/eventTexts.js";
import { SESSION_EVENT } from "../../events/sessionEvents.js";
import { SESSION_STATUS } from "../../repositories/sessionRepository.js";
import { PermanentJobError } from "../jobRunner.js";

export const FINALIZE_REVOCATION = "finalize_revocation";

export function createFinalizeRevocationHandler({
  sessionRepository,
  eventRepository,
  fileStore,
  aiAdapter,
  mailer,
  eventBus,
  webBaseUrl,
}) {
  return async function finalizeRevocation({ sessionDbId }) {
    const session = await sessionRepository.findById(sessionDbId);
    if (!session) throw new PermanentJobError("Sessione non trovata");
    if (session.status !== SESSION_STATUS.REVOKED) {
      throw new PermanentJobError("La sessione non e' revocata");
    }
    const { revocation } = session;
    if (revocation.finalizedAt) return { alreadyFinalized: true };

    const events = await eventRepository.findBySession(session._id);
    const { summary } = await aiAdapter.summarizeEvents({
      title: session.title,
      eventLines: events.map(describeEventLine),
    });

    const pdf = session.fileId ? await fileStore.read(session.fileId) : null;

    const text = [
      `La sessione di firma "${session.title}" e' stata REVOCATA il ${formatDateTime(revocation.revokedAt)} con la conferma di tutti i firmatari.`,
      "",
      "Motivi della revoca:",
      revocation.reasons,
      "",
      "Riassunto:",
      summary,
      "",
      `Stato pubblico della registrazione: ${webBaseUrl}/verifica/${session.chainSessionId}`,
      `Transazione di revoca: ${revocation.txHash ?? "non disponibile"}`,
      `Impronta dei motivi registrata sulla blockchain: ${revocation.reasonsHash}`,
      "",
      pdf
        ? "In allegato trovi il documento. Dopo questa e-mail Unstamp lo cancella dai propri server, insieme al testo dei motivi."
        : "Dopo questa e-mail Unstamp cancella dai propri server il testo dei motivi: conserva questa e-mail.",
    ].join("\n");

    const alreadySent = revocation.emailSentTo ?? [];
    for (const participant of session.participants) {
      if (alreadySent.includes(participant.email)) continue;
      await mailer.send({
        to: participant.email,
        subject: `Sessione revocata: ${session.title}`,
        text,
        attachments: pdf ? [{ filename: session.fileName, content: pdf }] : [],
      });
      await sessionRepository.addRevocationEmailRecipient(session._id, participant.email);
    }

    if (session.fileId) await fileStore.remove(session.fileId);
    const finalized = await sessionRepository.finalizeRevocation(session._id);
    await eventBus.publish({ type: SESSION_EVENT.FINALIZED, session: finalized });

    return { emails: session.participants.length };
  };
}
