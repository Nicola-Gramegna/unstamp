// Iscritto agli eventi: crea le notifiche per i partecipanti interessati.
import { SESSION_EVENT } from "./sessionEvents.js";

export function describeNotification({ type, session, actorEmail }) {
  const title = `"${session.title}"`;
  const everyone = session.participants.map((participant) => participant.email);
  const others = everyone.filter((email) => email !== actorEmail);
  const byRole = (role) =>
    session.participants.filter((participant) => participant.role === role).map((participant) => participant.email);

  switch (type) {
    case SESSION_EVENT.CREATED:
      return { recipients: byRole("invitee"), text: `Sei stato invitato a firmare ${title}.` };
    case SESSION_EVENT.ACCEPTED:
      return { recipients: byRole("creator"), text: `${actorEmail} ha accettato l'invito a firmare ${title}.` };
    case SESSION_EVENT.DECLINED:
      return { recipients: others, text: `${actorEmail} ha rifiutato l'invito: la sessione ${title} e' stata chiusa.` };
    case SESSION_EVENT.CANCELLED:
      return { recipients: others, text: `${actorEmail} ha annullato la sessione ${title}.` };
    case SESSION_EVENT.SIGNED:
      return { recipients: others, text: `${actorEmail} ha firmato ${title}.` };
    case SESSION_EVENT.REGISTERED:
      return { recipients: everyone, text: `Hanno firmato tutti: ${title} e' registrata sulla blockchain.` };
    case SESSION_EVENT.REGISTRATION_FAILED:
      return { recipients: everyone, text: `La registrazione di ${title} sulla blockchain non e' riuscita.` };
    case SESSION_EVENT.EXPIRED:
      return { recipients: everyone, text: `La sessione ${title} e' scaduta senza le firme di tutti.` };
    case SESSION_EVENT.REVOCATION_PROPOSED: {
      const mustConfirm = session.revocation.signers.filter((email) => email !== actorEmail);
      return {
        recipients: mustConfirm,
        text: `${actorEmail} propone di revocare ${title}: serve la tua conferma.`,
      };
    }
    case SESSION_EVENT.REVOCATION_CONFIRMED:
      return { recipients: others, text: `${actorEmail} ha confermato la revoca di ${title}.` };
    case SESSION_EVENT.REVOCATION_WITHDRAWN:
      return { recipients: others, text: `${actorEmail} ha ritirato la proposta di revoca di ${title}.` };
    case SESSION_EVENT.REVOKED:
      return { recipients: everyone, text: `La sessione ${title} e' stata revocata.` };
    case SESSION_EVENT.REVOCATION_FAILED:
      return { recipients: everyone, text: `La registrazione della revoca di ${title} non e' riuscita.` };
    case SESSION_EVENT.REMINDER_SENT: {
      const waiting = session.participants
        .filter((participant) => participant.signature === null)
        .map((participant) => participant.email);
      return { recipients: waiting, text: `${title} scade presto: manca la tua firma.` };
    }
    default:
      return null;
  }
}

export function attachNotifier({ bus, notificationRepository }) {
  bus.subscribe(async (event) => {
    const description = describeNotification(event);
    if (!description) return;
    await notificationRepository.addMany(
      description.recipients.map((email) => ({
        email,
        sessionId: event.session._id,
        type: event.type,
        text: description.text,
        createdAt: event.at,
      })),
    );
  });
}
