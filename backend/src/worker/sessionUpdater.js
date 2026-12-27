// Aggiorna la sessione in base all'esito dei lavori di registrazione e revoca.
import { SESSION_EVENT } from "../events/sessionEvents.js";
import { REGISTER_SESSION } from "./handlers/registerSession.js";
import { REVOKE_SESSION } from "./handlers/revokeSession.js";

export function attachSessionUpdater({ events, sessionRepository, eventBus }) {
  function logError(err) {
    console.error("[worker] impossibile aggiornare la sessione:", err.message);
  }

  async function onRegistered({ job, result }) {
    const session = await sessionRepository.markRegistered(job.payload.sessionId, {
      txHash: result.txHash ?? null,
      blockNumber: result.blockNumber ?? null,
      completedAt: new Date(result.completedAt * 1000),
      chainId: result.chainId,
      contractAddress: result.contractAddress,
    });
    if (session) await eventBus.publish({ type: SESSION_EVENT.REGISTERED, session });
  }

  async function onFailed({ job, error }) {
    const session = await sessionRepository.markRegistrationFailed(job.payload.sessionId, error);
    if (session) await eventBus.publish({ type: SESSION_EVENT.REGISTRATION_FAILED, session });
  }

  async function onRevoked({ job, result }) {
    const session = await sessionRepository.markRevoked(job.payload.sessionId, {
      txHash: result.txHash ?? null,
      blockNumber: result.blockNumber ?? null,
      revokedAt: new Date(result.revokedAt * 1000),
      chainId: result.chainId,
      contractAddress: result.contractAddress,
    });
    if (session) await eventBus.publish({ type: SESSION_EVENT.REVOKED, session });
  }

  async function onRevocationFailed({ job, error }) {
    const session = await sessionRepository.markRevocationFailed(job.payload.sessionId, error);
    if (session) await eventBus.publish({ type: SESSION_EVENT.REVOCATION_FAILED, session });
  }

  events.on("job:done", (info) => {
    if (info.job.type === REGISTER_SESSION) onRegistered(info).catch(logError);
    if (info.job.type === REVOKE_SESSION) onRevoked(info).catch(logError);
  });
  events.on("job:failed", (info) => {
    if (info.job.type === REGISTER_SESSION) onFailed(info).catch(logError);
    if (info.job.type === REVOKE_SESSION) onRevocationFailed(info).catch(logError);
  });
}
