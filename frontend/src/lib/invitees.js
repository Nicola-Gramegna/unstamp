// Lettura dell'elenco degli invitati scritto dall'utente.
export function parseInvitees(text) {
  return text.split(/[\s,;]+/).filter((email) => email !== "");
}
