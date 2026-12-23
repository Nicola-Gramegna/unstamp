// Aggiorna la sessione in base all'esito dei lavori di registrazione e revoca.
import { REGISTER_SESSION } from "./handlers/registerSession.js";

export function attachSessionUpdater({ events, sessionRepository }) {
  function logError(err) {
    console.error("[worker] impossibile aggiornare la sessione:", err.message);
  }

  events.on("job:done", ({ job, result }) => {
    if (job.type !== REGISTER_SESSION) return;
    sessionRepository
      .markRegistered(job.payload.sessionId, {
        txHash: result.txHash ?? null,
        blockNumber: result.blockNumber ?? null,
        completedAt: new Date(result.completedAt * 1000),
        chainId: result.chainId,
        contractAddress: result.contractAddress,
      })
      .catch(logError);
  });

  events.on("job:failed", ({ job, error }) => {
    if (job.type !== REGISTER_SESSION) return;
    sessionRepository.markRegistrationFailed(job.payload.sessionId, error).catch(logError);
  });
}
