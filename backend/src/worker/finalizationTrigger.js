// Iscritto agli eventi (solo worker): accoda la chiusura quando una sessione è registrata o revocata.
import { SESSION_EVENT } from "../events/sessionEvents.js";
import { FINALIZE_SESSION } from "./handlers/finalizeSession.js";

export function attachFinalizationTrigger({ bus, jobRepository }) {
  bus.subscribe(async ({ type, session }) => {
    if (type !== SESSION_EVENT.REGISTERED) return;
    await jobRepository.enqueue({
      type: FINALIZE_SESSION,
      payload: { sessionDbId: String(session._id) },
    });
  });
}
