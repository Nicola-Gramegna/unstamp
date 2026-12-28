// Esecutore dei lavori: sceglie l'handler per tipo e applica la politica dei tentativi.
import { EventEmitter } from "node:events";

// Errore senza rimedio: il lavoro fallisce subito, senza altri tentativi.
export class PermanentJobError extends Error {}

// Attesa esponenziale tra i tentativi: 5 s, 10 s, 20 s...
export function retryDelayMs(attempts, baseDelayMs) {
  return baseDelayMs * 2 ** (attempts - 1);
}

// Testo dell'errore da salvare nel lavoro. Alcuni errori di rete arrivano senza testo
// (per esempio quando "localhost" ha sia un indirizzo IPv6 sia uno IPv4): si usano allora
// i testi degli errori interni o il codice.
export function describeError(err) {
  if (err?.message) return err.message;
  if (Array.isArray(err?.errors) && err.errors.length > 0) {
    return err.errors.map((inner) => inner?.message || String(inner)).join("; ");
  }
  return err?.code || String(err);
}

export function createJobRunner({ jobRepository, handlers, baseDelayMs = 5000, now = () => new Date() }) {
  const events = new EventEmitter();

  async function runOnce() {
    const job = await jobRepository.claimNext(now());
    if (!job) return false;

    try {
      const handler = handlers[job.type];
      if (!handler) {
        throw new PermanentJobError(`Tipo di lavoro sconosciuto: ${job.type}`);
      }

      const result = await handler(job.payload);
      await jobRepository.markDone(job._id, result, now());
      events.emit("job:done", { job, result });
    } catch (err) {
      await handleFailure(job, err);
    }
    return true;
  }

  async function handleFailure(job, err) {
    const message = describeError(err);
    const noMoreAttempts = job.attempts >= job.maxAttempts;

    if (err instanceof PermanentJobError || noMoreAttempts) {
      await jobRepository.markFailed(job._id, message, now());
      events.emit("job:failed", { job, error: message });
    } else {
      const nextAttemptAt = new Date(now().getTime() + retryDelayMs(job.attempts, baseDelayMs));
      await jobRepository.markForRetry(job._id, message, nextAttemptAt, now());
      events.emit("job:retry", { job, error: message, nextAttemptAt });
    }
  }

  return { runOnce, events };
}
