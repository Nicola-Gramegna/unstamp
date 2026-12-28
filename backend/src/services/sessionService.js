// Regole delle sessioni di firma: creazione, inviti, firme, annullamento, archivio.
import { createHash, randomBytes } from "node:crypto";
import { isHexString } from "ethers";
import { ACTIONS, buildMessageHash, recoverSigner } from "../blockchain/messages.js";
import { badRequest, HttpError } from "../errors.js";
import { SESSION_EVENT } from "../events/sessionEvents.js";
import { PARTICIPANT_STATUS, SESSION_STATUS } from "../repositories/sessionRepository.js";
import { REGISTER_SESSION } from "../worker/handlers/registerSession.js";
import { SEND_EMAIL } from "../worker/handlers/sendEmail.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const HASH_PATTERN = /^0x[0-9a-f]{64}$/;
const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 1000;
const MAX_INVITEES = 10;
const MAX_INVITE_SUBJECT_LENGTH = 150;
const MAX_INVITE_BODY_LENGTH = 5000;
const MAX_DECLINE_REASON_LENGTH = 500;

export const STATUS_GROUPS = {
  open: [
    SESSION_STATUS.COLLECTING,
    SESSION_STATUS.QUEUED,
    SESSION_STATUS.REVOCATION_PROPOSED,
    SESSION_STATUS.REVOCATION_QUEUED,
  ],
  completed: [SESSION_STATUS.REGISTERED],
  revoked: [SESSION_STATUS.REVOKED],
  closed: [
    SESSION_STATUS.DECLINED,
    SESSION_STATUS.EXPIRED,
    SESSION_STATUS.CANCELLED,
    SESSION_STATUS.FAILED,
    SESSION_STATUS.REVOCATION_FAILED,
  ],
};
const MAX_SEARCH_LENGTH = 100;
const DAY_MS = 24 * 60 * 60 * 1000;

const PDF_SIGNATURE = Buffer.from("%PDF-");

export function computeDocumentHash(buffer) {
  return "0x" + createHash("sha256").update(buffer).digest("hex");
}

function toPublicRevocation(revocation) {
  if (!revocation) return null;
  return {
    proposedBy: revocation.proposedBy,
    proposedAt: revocation.proposedAt,
    reasons: revocation.reasons ?? null,
    reasonsHash: revocation.reasonsHash,
    requiredSigners: revocation.signers,
    confirmedBy: revocation.signatures.map((entry) => entry.email),
    txHash: revocation.txHash ?? null,
    blockNumber: revocation.blockNumber ?? null,
    revokedAt: revocation.revokedAt ?? null,
    error: revocation.error ?? null,
    finalizedAt: revocation.finalizedAt ?? null,
  };
}

export function toPublicSession(session) {
  return {
    id: String(session._id),
    chainSessionId: session.chainSessionId,
    title: session.title,
    description: session.description,
    isMedical: session.isMedical,
    documentHash: session.documentHash,
    fileName: session.fileName,
    fileAvailable: session.fileId !== null,
    status: session.status,
    participants: session.participants.map((participant) => ({
      email: participant.email,
      role: participant.role,
      status: participant.status,
      walletAddress: participant.walletAddress,
      signed: participant.signature !== null,
      signedAt: participant.signedAt,
      declineReason: participant.declineReason ?? null,
    })),
    expiresAt: session.expiresAt ?? null,
    registration: session.registration,
    registrationError: session.registrationError ?? null,
    finalizedAt: session.finalizedAt ?? null,
    revocation: toPublicRevocation(session.revocation),
    createdAt: session.createdAt,
  };
}

export function createSessionService({
  sessionRepository,
  jobRepository,
  userRepository,
  eventRepository,
  eventBus,
  fileStore,
  aiAdapter,
  extractPdfText,
  chainId,
  contractAddress,
  webBaseUrl,
  inviteExpiryMs,
}) {
  function sessionLink(session) {
    return `${webBaseUrl}/sessioni/${session._id}`;
  }

  function queueEmail({ to, subject, text }) {
    return jobRepository.enqueue({ type: SEND_EMAIL, payload: { to, subject, text } });
  }

  function checkInvitation({ inviteSubject, inviteBody }, { title, creatorName }) {
    const subject = typeof inviteSubject === "string" ? inviteSubject.trim() : "";
    const body = typeof inviteBody === "string" ? inviteBody.trim() : "";
    if (subject.length > MAX_INVITE_SUBJECT_LENGTH) {
      throw badRequest(`L'oggetto dell'invito puo' avere al massimo ${MAX_INVITE_SUBJECT_LENGTH} caratteri`);
    }
    if (body.length > MAX_INVITE_BODY_LENGTH) {
      throw badRequest(`Il testo dell'invito puo' avere al massimo ${MAX_INVITE_BODY_LENGTH} caratteri`);
    }
    return {
      subject: subject || `Invito a firmare: ${title}`,
      body: body || `Buongiorno,\n${creatorName} ti invita a firmare il documento "${title}" con Unstamp.`,
    };
  }

  function checkTexts({ title, description }) {
    if (typeof title !== "string" || title.trim() === "") {
      throw badRequest("Il titolo e' obbligatorio");
    }
    if (title.trim().length > MAX_TITLE_LENGTH) {
      throw badRequest(`Il titolo puo' avere al massimo ${MAX_TITLE_LENGTH} caratteri`);
    }
    if (typeof description !== "string" || description.length > MAX_DESCRIPTION_LENGTH) {
      throw badRequest(`La descrizione puo' avere al massimo ${MAX_DESCRIPTION_LENGTH} caratteri`);
    }
  }

  function checkPdf(file) {
    if (!file || file.buffer.length === 0) {
      throw badRequest("Carica il documento in formato PDF");
    }
    if (!file.buffer.subarray(0, PDF_SIGNATURE.length).equals(PDF_SIGNATURE)) {
      throw badRequest("Il file caricato non e' un PDF");
    }
  }

  function checkInvitees(invitees, creatorEmail) {
    if (!Array.isArray(invitees) || invitees.length === 0) {
      throw badRequest("Indica almeno un invitato");
    }
    if (invitees.length > MAX_INVITEES) {
      throw badRequest(`Puoi invitare al massimo ${MAX_INVITEES} persone`);
    }
    const emails = [];
    for (const invitee of invitees) {
      if (typeof invitee !== "string" || !EMAIL_PATTERN.test(invitee.trim())) {
        throw badRequest(`Indirizzo e-mail non valido: ${invitee}`);
      }
      const email = invitee.trim().toLowerCase();
      if (email === creatorEmail) {
        throw badRequest("Non puoi invitare te stesso: partecipi gia' come creatore");
      }
      if (emails.includes(email)) {
        throw badRequest(`Hai indicato due volte ${email}`);
      }
      emails.push(email);
    }
    return emails;
  }

  async function findForParticipant(user, sessionId) {
    const session = await sessionRepository.findById(sessionId);
    const isParticipant = session?.participants.some((participant) => participant.email === user.email);
    if (!isParticipant) {
      throw new HttpError(404, "Sessione non trovata");
    }
    return session;
  }

  function participantOf(session, user) {
    return session.participants.find((participant) => participant.email === user.email);
  }

  function changedMeanwhile() {
    return new HttpError(409, "La sessione e' cambiata nel frattempo: ricarica la pagina e riprova");
  }

  async function deleteDocument(session) {
    if (!session.fileId) return session;
    await fileStore.remove(session.fileId);
    await sessionRepository.clearFile(session._id);
    return { ...session, fileId: null };
  }

  async function queueRegistrationIfComplete(session) {
    const everyoneSigned = session.participants.every((participant) => participant.signature !== null);
    if (!everyoneSigned) return session;

    // markQueued riesce una sola volta, anche con due firme contemporanee.
    const queued = await sessionRepository.markQueued(session._id);
    if (!queued) return session;

    const job = await jobRepository.enqueue({
      type: REGISTER_SESSION,
      payload: {
        sessionId: queued.chainSessionId,
        documentHash: queued.documentHash,
        signers: queued.participants.map((participant) => participant.walletAddress),
        signatures: queued.participants.map((participant) => participant.signature),
      },
    });
    await sessionRepository.setJobId(queued._id, job._id);
    await eventBus.publish({ type: SESSION_EVENT.QUEUED, session: queued });
    return queued;
  }

  return {
    async draftInvitation(user, { title, description, isMedical, file }) {
      checkTexts({ title, description });
      checkPdf(file);

      const documentText = isMedical === true ? "" : await extractPdfText(file.buffer);

      const draft = await aiAdapter.draftInvitation({
        title: title.trim(),
        description: description.trim(),
        documentText,
        isMedical: isMedical === true,
        creatorName: user.name,
      });
      return {
        summary: draft.summary,
        subject: draft.subject,
        body: draft.body,
        source: draft.source,
        mockReason: draft.mockReason,
      };
    },

    async createSession(
      user,
      { title, description, isMedical, invitees, documentHash, file, inviteSubject, inviteBody },
    ) {
      if (!user.walletAddress) {
        throw new HttpError(409, "Collega il wallet prima di creare una sessione");
      }

      checkTexts({ title, description });
      const inviteeEmails = checkInvitees(invitees, user.email);
      const invitation = checkInvitation({ inviteSubject, inviteBody }, { title: title.trim(), creatorName: user.name });

      checkPdf(file);

      if (typeof documentHash !== "string" || !HASH_PATTERN.test(documentHash.toLowerCase())) {
        throw badRequest("documentHash deve essere l'impronta SHA-256 del documento (0x + 64 cifre)");
      }
      const computedHash = computeDocumentHash(file.buffer);
      if (computedHash !== documentHash.toLowerCase()) {
        throw badRequest("L'impronta inviata non corrisponde al file caricato");
      }

      const now = new Date();
      const fileId = await fileStore.save(file.buffer);
      try {
        const session = await sessionRepository.create({
          chainSessionId: "0x" + randomBytes(32).toString("hex"),
          title: title.trim(),
          description: description.trim(),
          isMedical: isMedical === true,
          documentHash: computedHash,
          fileId,
          fileName: String(file.name ?? "documento.pdf").slice(0, 200),
          creatorId: user._id,
          status: SESSION_STATUS.COLLECTING,
          participants: [
            {
              email: user.email,
              role: "creator",
              status: PARTICIPANT_STATUS.ACCEPTED,
              walletAddress: null,
              signature: null,
              signedAt: null,
            },
            ...inviteeEmails.map((email) => ({
              email,
              role: "invitee",
              status: PARTICIPANT_STATUS.INVITED,
              walletAddress: null,
              signature: null,
              signedAt: null,
            })),
          ],
          expiresAt: new Date(now.getTime() + inviteExpiryMs),
          reminderSentAt: null,
          registration: null,
          createdAt: now,
          updatedAt: now,
        });
        const footer = [
          "",
          "---",
          `Per leggere il documento e rispondere all'invito apri: ${sessionLink(session)}`,
          "Se non hai ancora un account, registrati con questo stesso indirizzo e-mail: troverai l'invito nella tua area.",
        ].join("\n");
        for (const email of inviteeEmails) {
          await queueEmail({ to: email, subject: invitation.subject, text: `${invitation.body}\n${footer}` });
        }
        await eventBus.publish({ type: SESSION_EVENT.CREATED, session, actorEmail: user.email });
        return { session: toPublicSession(session) };
      } catch (err) {
        await fileStore.remove(fileId);
        throw err;
      }
    },

    async acceptInvitation(user, sessionId) {
      const session = await findForParticipant(user, sessionId);
      if (session.status !== SESSION_STATUS.COLLECTING) {
        throw new HttpError(409, "La sessione non accetta piu' risposte agli inviti");
      }
      if (participantOf(session, user).status !== PARTICIPANT_STATUS.INVITED) {
        throw new HttpError(409, "Hai gia' risposto a questo invito");
      }

      const updated = await sessionRepository.setParticipantStatus(
        session._id,
        user.email,
        PARTICIPANT_STATUS.INVITED,
        PARTICIPANT_STATUS.ACCEPTED,
      );
      if (!updated) throw changedMeanwhile();
      await eventBus.publish({ type: SESSION_EVENT.ACCEPTED, session: updated, actorEmail: user.email });
      return { session: toPublicSession(updated) };
    },

    async declineInvitation(user, sessionId, { reason }) {
      const session = await findForParticipant(user, sessionId);
      if (session.status !== SESSION_STATUS.COLLECTING) {
        throw new HttpError(409, "La sessione non accetta piu' risposte agli inviti");
      }
      if (participantOf(session, user).status !== PARTICIPANT_STATUS.INVITED) {
        throw new HttpError(409, "Hai gia' risposto a questo invito");
      }
      if (reason !== undefined && typeof reason !== "string") {
        throw badRequest("Il motivo deve essere un testo");
      }
      const declineReason = (reason ?? "").trim();
      if (declineReason.length > MAX_DECLINE_REASON_LENGTH) {
        throw badRequest(`Il motivo puo' avere al massimo ${MAX_DECLINE_REASON_LENGTH} caratteri`);
      }

      const declined = await sessionRepository.declineInvitation(session._id, user.email, declineReason);
      if (!declined) throw changedMeanwhile();
      const updated = await deleteDocument(declined);
      await eventBus.publish({ type: SESSION_EVENT.DECLINED, session: updated, actorEmail: user.email });

      const creator = updated.participants.find((participant) => participant.role === "creator");
      await queueEmail({
        to: creator.email,
        subject: `Invito rifiutato: ${updated.title}`,
        text: [
          `${user.email} ha rifiutato l'invito a firmare "${updated.title}".`,
          declineReason ? `Motivo: ${declineReason}` : "Non ha indicato un motivo.",
          "",
          "La sessione e' stata chiusa: sulla blockchain non e' stato scritto nulla.",
          `Dettagli: ${sessionLink(updated)}`,
        ].join("\n"),
      });
      return { session: toPublicSession(updated) };
    },

    async cancelSession(user, sessionId) {
      const session = await findForParticipant(user, sessionId);
      if (participantOf(session, user).role !== "creator") {
        throw new HttpError(403, "Solo chi ha creato la sessione puo' annullarla");
      }
      if (session.status !== SESSION_STATUS.COLLECTING) {
        throw new HttpError(409, "La sessione non si puo' piu' annullare");
      }
      if (session.participants.some((participant) => participant.signature !== null)) {
        throw new HttpError(409, "Qualcuno ha gia' firmato: la sessione non si puo' annullare, serve la revoca");
      }

      const cancelled = await sessionRepository.cancel(session._id);
      if (!cancelled) throw changedMeanwhile();
      const updated = await deleteDocument(cancelled);
      await eventBus.publish({ type: SESSION_EVENT.CANCELLED, session: updated, actorEmail: user.email });

      for (const participant of updated.participants) {
        if (participant.email === user.email) continue;
        await queueEmail({
          to: participant.email,
          subject: `Sessione annullata: ${updated.title}`,
          text: [
            `${user.email} ha annullato la sessione di firma "${updated.title}".`,
            "Nessuno aveva ancora firmato: sulla blockchain non e' stato scritto nulla e il documento e' stato cancellato dal server.",
          ].join("\n"),
        });
      }
      return { session: toPublicSession(updated) };
    },

    async signSession(user, sessionId, { signature }) {
      const session = await findForParticipant(user, sessionId);
      const participant = participantOf(session, user);

      if (session.status !== SESSION_STATUS.COLLECTING) {
        throw new HttpError(409, "La sessione non accetta piu' firme");
      }
      if (participant.status !== PARTICIPANT_STATUS.ACCEPTED) {
        throw new HttpError(409, "Accetta l'invito prima di firmare");
      }
      if (participant.signature !== null) {
        throw new HttpError(409, "Hai gia' firmato questo documento");
      }
      if (!user.walletAddress) {
        throw new HttpError(409, "Collega il wallet prima di firmare");
      }
      if (!isHexString(signature, 65)) {
        throw badRequest("signature deve essere un valore esadecimale di 65 byte");
      }

      const messageHash = buildMessageHash({
        action: ACTIONS.SIGN,
        sessionId: session.chainSessionId,
        documentHash: session.documentHash,
        chainId,
        contractAddress,
      });
      let recovered;
      try {
        recovered = recoverSigner(messageHash, signature);
      } catch {
        recovered = null;
      }
      if (recovered !== user.walletAddress) {
        throw badRequest("La firma non e' stata fatta con il tuo wallet per questo documento");
      }

      const signed = await sessionRepository.recordSignature(session._id, user.email, {
        walletAddress: user.walletAddress,
        signature,
      });
      if (!signed) throw changedMeanwhile();
      await eventBus.publish({ type: SESSION_EVENT.SIGNED, session: signed, actorEmail: user.email });
      const latest = await queueRegistrationIfComplete(signed);
      return { session: toPublicSession(latest) };
    },

    async listSessions(user, { q, group, role, from, to } = {}) {
      const filters = {};

      if (q !== undefined && q !== "") {
        if (typeof q !== "string" || q.length > MAX_SEARCH_LENGTH) {
          throw badRequest(`Il testo da cercare puo' avere al massimo ${MAX_SEARCH_LENGTH} caratteri`);
        }
        if (q.trim() !== "") filters.text = q.trim();
      }
      if (group !== undefined && group !== "") {
        if (!Object.hasOwn(STATUS_GROUPS, group)) throw badRequest("Filtro sullo stato non valido");
        filters.statuses = STATUS_GROUPS[group];
      }
      if (role !== undefined && role !== "") {
        if (role !== "creator" && role !== "invitee") throw badRequest("Filtro sul ruolo non valido");
        filters.role = role;
      }

      const parseDay = (value, name) => {
        if (value === undefined || value === "") return null;
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(value)) ? new Date(`${value}T00:00:00Z`) : null;
        if (!date || Number.isNaN(date.getTime())) throw badRequest(`Data non valida: ${name}`);
        return date;
      };
      const fromDay = parseDay(from, "dal");
      const toDay = parseDay(to, "al");
      if (fromDay) filters.from = fromDay;
      if (toDay) filters.to = new Date(toDay.getTime() + DAY_MS);

      const sessions = await sessionRepository.findByParticipantEmail(user.email, filters);
      return { sessions: sessions.map(toPublicSession) };
    },

    async getSession(user, sessionId) {
      const session = await findForParticipant(user, sessionId);
      const verifiedEmails = await userRepository.findVerifiedEmails(
        session.participants.map((participant) => participant.email),
      );
      return { session: toPublicSession(session), verifiedEmails };
    },

    async getEvents(user, sessionId) {
      const session = await findForParticipant(user, sessionId);
      const events = await eventRepository.findBySession(session._id);
      return {
        events: events.map((event) => ({ type: event.type, actorEmail: event.actorEmail, at: event.at })),
      };
    },

    async getDocument(user, sessionId) {
      const session = await findForParticipant(user, sessionId);
      const buffer = session.fileId ? await fileStore.read(session.fileId) : null;
      if (!buffer) {
        throw new HttpError(410, "Il documento non e' piu' sul server");
      }
      return { buffer, fileName: session.fileName };
    },
  };
}
