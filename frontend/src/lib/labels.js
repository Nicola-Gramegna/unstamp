// Testi e formati mostrati nelle pagine (stati, eventi, date).
export const SESSION_STATUS_LABELS = {
  collecting: "Raccolta delle firme",
  queued: "In attesa di registrazione sulla blockchain",
  registered: "Registrata sulla blockchain",
  failed: "Registrazione fallita",
  declined: "Chiusa: un invitato ha rifiutato",
  expired: "Scaduta: non hanno firmato tutti entro il termine",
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

export function formatDateTime(value) {
  return new Date(value).toLocaleString("it-IT", { dateStyle: "short", timeStyle: "short" });
}
