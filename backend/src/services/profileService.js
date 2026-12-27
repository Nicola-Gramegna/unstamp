// Controllo simulato del profilo: formati verificati dal codice, confronto affidato al modello.
// Si salva solo l'esito, mai il documento.
import { badRequest } from "../errors.js";
import { toPublicUser } from "./authService.js";

// Il tipo del file si riconosce dai primi byte, non dall'estensione.
const FILE_SIGNATURES = [
  { mimeType: "application/pdf", bytes: Buffer.from("%PDF-") },
  { mimeType: "image/png", bytes: Buffer.from([0x89, 0x50, 0x4e, 0x47]) },
  { mimeType: "image/jpeg", bytes: Buffer.from([0xff, 0xd8, 0xff]) },
];

export const PROFILE_FIELDS = {
  user: [
    { name: "fullName", label: "Nome e cognome", pattern: /^.{3,100}$/ },
    { name: "documentNumber", label: "Numero del documento", pattern: /^[A-Za-z0-9]{5,20}$/ },
  ],
  organization: [
    { name: "companyName", label: "Ragione sociale", pattern: /^.{2,150}$/ },
    { name: "vatNumber", label: "Partita IVA (11 cifre)", pattern: /^[0-9]{11}$/ },
  ],
  professional: [
    { name: "fullName", label: "Nome e cognome", pattern: /^.{3,100}$/ },
    { name: "register", label: "Albo o ordine", pattern: /^.{3,100}$/ },
    { name: "registrationNumber", label: "Numero di iscrizione", pattern: /^[A-Za-z0-9/-]{1,20}$/ },
  ],
};

export function detectMimeType(buffer) {
  const match = FILE_SIGNATURES.find(({ bytes }) => buffer.subarray(0, bytes.length).equals(bytes));
  return match ? match.mimeType : null;
}

export function createProfileService({ userRepository, aiAdapter }) {
  return {
    async verifyProfile(user, { declared, file }) {
      if (declared === null || typeof declared !== "object") {
        throw badRequest("Scrivi i dati del profilo");
      }
      const cleaned = {};
      for (const field of PROFILE_FIELDS[user.profileType]) {
        const value = typeof declared[field.name] === "string" ? declared[field.name].trim() : "";
        if (!field.pattern.test(value)) {
          throw badRequest(`Campo non valido: ${field.label}`);
        }
        cleaned[field.name] = value;
      }
      if (!file || file.buffer.length === 0) {
        throw badRequest("Carica il documento di supporto");
      }
      const mimeType = detectMimeType(file.buffer);
      if (!mimeType) {
        throw badRequest("Il documento deve essere un PDF oppure un'immagine PNG o JPEG");
      }

      const check = await aiAdapter.checkProfileDocument({
        profileType: user.profileType,
        declared: cleaned,
        file: { buffer: file.buffer, mimeType },
      });

      const verification = {
        status: check.matches ? "verified" : "rejected",
        checkedAt: new Date(),
        source: check.source,
      };
      await userRepository.setVerification(user._id, verification);

      return {
        user: toPublicUser({ ...user, verified: check.matches, verification }),
        notes: check.notes,
      };
    },
  };
}
