// Testi e formati mostrati nelle pagine (stati, eventi, date).
export const SESSION_STATUS_LABELS = {
  collecting: "Raccolta delle firme",
  queued: "In attesa di registrazione sulla blockchain",
  registered: "Registrata sulla blockchain",
  failed: "Registrazione fallita",
  declined: "Chiusa: un invitato ha rifiutato",
  expired: "Scaduta: non hanno firmato tutti entro il termine",
  cancelled: "Annullata dal creatore",
  revocation_proposed: "Revoca proposta: in attesa delle conferme",
  revocation_queued: "Revoca in attesa di registrazione sulla blockchain",
  revoked: "Revocata",
  revocation_failed: "Registrazione della revoca fallita",
};

export const PARTICIPANT_STATUS_LABELS = {
  invited: "Invitato, in attesa di risposta",
  accepted: "Ha accettato",
  declined: "Ha rifiutato",
};

export const PROFILE_TYPE_LABELS = {
  user: "Utente (persona privata)",
  organization: "Organizzazione",
  professional: "Professionista",
};

const EVENT_TEXTS = {
  session_created: (who) => `${who} ha creato la sessione e inviato gli inviti.`,
  invitation_accepted: (who) => `${who} ha accettato l'invito.`,
  invitation_declined: (who) => `${who} ha rifiutato l'invito: la sessione è stata chiusa.`,
  session_cancelled: (who) => `${who} ha annullato la sessione.`,
  signed: (who) => `${who} ha firmato il documento.`,
  registration_queued: () => "Hanno firmato tutti: in attesa di registrazione sulla blockchain.",
  registered: () => "La sessione è stata registrata sulla blockchain.",
  registration_failed: () => "La registrazione sulla blockchain non è riuscita.",
  expired: () => "Il termine è passato senza le firme di tutti: la sessione è scaduta.",
  reminder_sent: () => "Inviato un promemoria a chi non ha ancora firmato.",
  revocation_proposed: (who) => `${who} ha proposto la revoca.`,
  revocation_confirmed: (who) => `${who} ha confermato la revoca.`,
  revocation_withdrawn: (who) => `${who} ha ritirato la proposta di revoca.`,
  revoked: () => "La revoca è stata registrata sulla blockchain.",
  revocation_failed: () => "La registrazione della revoca sulla blockchain non è riuscita.",
  final_email_sent: () =>
    "E-mail finale inviata a tutti i partecipanti; dati temporanei cancellati dal server.",
};

export function describeEvent(event) {
  const text = EVENT_TEXTS[event.type];
  return text ? text(event.actorEmail ?? "Il sistema") : event.type;
}

export function formatDateTime(value) {
  return new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
}
