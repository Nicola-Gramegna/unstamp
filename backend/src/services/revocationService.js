// Revoca decisa da tutti i firmatari: proposta, conferme, ritiro e messa in coda.
import { isHexString } from "ethers";
import { buildRevokeMessageHash, computeReasonsHash, recoverSigner } from "../blockchain/messages.js";
import { badRequest, HttpError } from "../errors.js";
import { SESSION_EVENT } from "../events/sessionEvents.js";
import { SESSION_STATUS } from "../repositories/sessionRepository.js";
import { FINALIZE_SESSION } from "../worker/handlers/finalizeSession.js";
import { REVOKE_SESSION } from "../worker/handlers/revokeSession.js";
import { SEND_EMAIL } from "../worker/handlers/sendEmail.js";
import { toPublicSession } from "./sessionService.js";

const MAX_REASONS_LENGTH = 2000;

export function createRevocationService({
  sessionRepository,
  jobRepository,
  eventBus,
  chainId,
  contractAddress,
  webBaseUrl,
}) {
  async function findForParticipant(user, sessionId) {
    const session = await sessionRepository.findById(sessionId);
    const isParticipant = session?.participants.some((participant) => participant.email === user.email);
    if (!isParticipant) throw new HttpError(404, "Sessione non trovata");
    return session;
  }

  function changedMeanwhile() {
    return new HttpError(409, "La sessione e' cambiata nel frattempo: ricarica la pagina e riprova");
  }

  function checkRevokeSignature(user, session, reasonsHash, signature) {
    if (!isHexString(signature, 65)) {
      throw badRequest("signature deve essere un valore esadecimale di 65 byte");
    }
    const messageHash = buildRevokeMessageHash({
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      reasonsHash,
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
      throw badRequest("La firma di revoca non e' stata fatta con il tuo wallet per questa sessione e questi motivi");
    }
  }

  async function queueRevocationIfComplete(session) {
    const { revocation } = session;
    if (revocation.signatures.length < revocation.signers.length) return session;

    const queued = await sessionRepository.markRevocationQueued(session._id);
    if (!queued) return session;

    const signatureOf = (email) => queued.revocation.signatures.find((entry) => entry.email === email);
    await jobRepository.enqueue({
      type: REVOKE_SESSION,
      payload: {
        sessionId: queued.chainSessionId,
        documentHash: queued.documentHash,
        reasonsHash: queued.revocation.reasonsHash,
        signers: queued.revocation.signers.map((email) => signatureOf(email).walletAddress),
        signatures: queued.revocation.signers.map((email) => signatureOf(email).signature),
      },
    });
    return queued;
  }

  return {
    async proposeRevocation(user, sessionId, { reasons, signature }) {
      const session = await findForParticipant(user, sessionId);

      if (session.status === SESSION_STATUS.QUEUED) {
        throw new HttpError(409, "La registrazione e' in corso: riprova tra qualche secondo");
      }
      if (![SESSION_STATUS.COLLECTING, SESSION_STATUS.REGISTERED].includes(session.status)) {
        throw new HttpError(409, "Questa sessione non si puo' revocare");
      }
      const signers = session.participants.filter((participant) => participant.signature !== null);
      if (signers.length === 0) {
        throw new HttpError(409, "Nessuno ha ancora firmato: la sessione si puo' annullare, non revocare");
      }
      if (!signers.some((participant) => participant.email === user.email)) {
        throw new HttpError(403, "Solo chi ha firmato il documento puo' proporre la revoca");
      }

      if (typeof reasons !== "string" || reasons.trim() === "") {
        throw badRequest("Scrivi i motivi della revoca");
      }
      const reasonsText = reasons.trim();
      if (reasonsText.length > MAX_REASONS_LENGTH) {
        throw badRequest(`I motivi possono avere al massimo ${MAX_REASONS_LENGTH} caratteri`);
      }
      const reasonsHash = computeReasonsHash(reasonsText);
      checkRevokeSignature(user, session, reasonsHash, signature);

      const now = new Date();
      const proposed = await sessionRepository.proposeRevocation(session, {
        proposedBy: user.email,
        proposedAt: now,
        reasons: reasonsText,
        reasonsHash,
        previousStatus: session.status,
        signers: signers.map((participant) => participant.email),
        signatures: [{ email: user.email, walletAddress: user.walletAddress, signature, signedAt: now }],
      });
      if (!proposed) throw changedMeanwhile();
      await eventBus.publish({ type: SESSION_EVENT.REVOCATION_PROPOSED, session: proposed, actorEmail: user.email });

      for (const participant of signers) {
        if (participant.email === user.email) continue;
        await jobRepository.enqueue({
          type: SEND_EMAIL,
          payload: {
            to: participant.email,
            subject: `Proposta di revoca: ${proposed.title}`,
            text: [
              `${user.email} propone di revocare la sessione di firma "${proposed.title}".`,
              "",
              "Motivi:",
              reasonsText,
              "",
              "La revoca avviene solo se la confermano tutti i firmatari.",
              `Per confermare apri: ${webBaseUrl}/sessioni/${proposed._id}`,
            ].join("\n"),
          },
        });
      }

      const latest = await queueRevocationIfComplete(proposed);
      return { session: toPublicSession(latest) };
    },

    async confirmRevocation(user, sessionId, { signature }) {
      const session = await findForParticipant(user, sessionId);
      if (session.status !== SESSION_STATUS.REVOCATION_PROPOSED) {
        throw new HttpError(409, "Non c'e' una proposta di revoca da confermare");
      }
      const { revocation } = session;
      if (!revocation.signers.includes(user.email)) {
        throw new HttpError(403, "Confermano la revoca solo i partecipanti che avevano firmato il documento");
      }
      if (revocation.signatures.some((entry) => entry.email === user.email)) {
        throw new HttpError(409, "Hai gia' confermato la revoca");
      }
      checkRevokeSignature(user, session, revocation.reasonsHash, signature);

      const confirmed = await sessionRepository.addRevocationSignature(session._id, {
        email: user.email,
        walletAddress: user.walletAddress,
        signature,
        signedAt: new Date(),
      });
      if (!confirmed) throw changedMeanwhile();
      await eventBus.publish({ type: SESSION_EVENT.REVOCATION_CONFIRMED, session: confirmed, actorEmail: user.email });

      const latest = await queueRevocationIfComplete(confirmed);
      return { session: toPublicSession(latest) };
    },

    async withdrawRevocation(user, sessionId) {
      const session = await findForParticipant(user, sessionId);
      if (session.status !== SESSION_STATUS.REVOCATION_PROPOSED) {
        throw new HttpError(409, "Non c'e' una proposta di revoca da ritirare");
      }
      if (session.revocation.proposedBy !== user.email) {
        throw new HttpError(403, "Solo chi ha proposto la revoca puo' ritirarla");
      }

      const restored = await sessionRepository.withdrawRevocation(session._id, session.revocation.previousStatus);
      if (!restored) throw changedMeanwhile();
      await eventBus.publish({ type: SESSION_EVENT.REVOCATION_WITHDRAWN, session: restored, actorEmail: user.email });

      if (restored.status === SESSION_STATUS.REGISTERED && !restored.finalizedAt) {
        await jobRepository.enqueue({ type: FINALIZE_SESSION, payload: { sessionDbId: String(restored._id) } });
      }
      return { session: toPublicSession(restored) };
    },
  };
}
