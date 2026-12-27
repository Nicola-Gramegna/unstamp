// Frasi della cronologia usate nel riassunto e nell'attestato.
import { SESSION_EVENT } from "./sessionEvents.js";

const TEXTS = {
  [SESSION_EVENT.CREATED]: (who) => `${who} ha creato la sessione e inviato gli inviti.`,
  [SESSION_EVENT.ACCEPTED]: (who) => `${who} ha accettato l'invito.`,
  [SESSION_EVENT.DECLINED]: (who) => `${who} ha rifiutato l'invito.`,
  [SESSION_EVENT.CANCELLED]: (who) => `${who} ha annullato la sessione.`,
  [SESSION_EVENT.SIGNED]: (who) => `${who} ha firmato il documento.`,
  [SESSION_EVENT.QUEUED]: () => "Hanno firmato tutti: registrazione sulla blockchain richiesta.",
  [SESSION_EVENT.REGISTERED]: () => "La sessione e' stata registrata sulla blockchain.",
  [SESSION_EVENT.REGISTRATION_FAILED]: () => "La registrazione sulla blockchain non e' riuscita.",
  [SESSION_EVENT.EXPIRED]: () => "La sessione e' scaduta senza le firme di tutti.",
  [SESSION_EVENT.REMINDER_SENT]: () => "Inviato un promemoria a chi non aveva ancora firmato.",
  [SESSION_EVENT.REVOCATION_PROPOSED]: (who) => `${who} ha proposto la revoca.`,
  [SESSION_EVENT.REVOCATION_CONFIRMED]: (who) => `${who} ha confermato la revoca.`,
  [SESSION_EVENT.REVOCATION_WITHDRAWN]: (who) => `${who} ha ritirato la proposta di revoca.`,
  [SESSION_EVENT.REVOKED]: () => "La revoca e' stata registrata sulla blockchain.",
  [SESSION_EVENT.REVOCATION_FAILED]: () => "La registrazione della revoca sulla blockchain non e' riuscita.",
  [SESSION_EVENT.FINALIZED]: () => "E-mail finale inviata; documento cancellato dal server.",
};

export function formatDateTime(date) {
  return new Date(date).toLocaleString("it-IT", {
    dateStyle: "short",
    timeStyle: "short",
    timeZone: "Europe/Rome",
  });
}

export function describeEventLine(event) {
  const text = TEXTS[event.type];
  const sentence = text ? text(event.actorEmail ?? "Il sistema") : event.type;
  return `${formatDateTime(event.at)} - ${sentence}`;
}
