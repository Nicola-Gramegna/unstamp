// Bus degli eventi di sessione (pattern Observer): publish attende tutti gli iscritti.
export const SESSION_EVENT = {
  CREATED: "session_created",
  ACCEPTED: "invitation_accepted",
  DECLINED: "invitation_declined",
  CANCELLED: "session_cancelled",
  SIGNED: "signed",
  QUEUED: "registration_queued",
  REGISTERED: "registered",
  REGISTRATION_FAILED: "registration_failed",
  EXPIRED: "expired",
  REMINDER_SENT: "reminder_sent",
  REVOCATION_PROPOSED: "revocation_proposed",
  REVOCATION_CONFIRMED: "revocation_confirmed",
  REVOCATION_WITHDRAWN: "revocation_withdrawn",
  REVOKED: "revoked",
  REVOCATION_FAILED: "revocation_failed",
  FINALIZED: "final_email_sent",
};

export function createSessionEventBus() {
  const subscribers = [];

  return {
    subscribe(handler) {
      subscribers.push(handler);
    },

    // Attende ogni iscritto; l'errore di un iscritto non blocca gli altri né l'azione già compiuta.
    async publish({ type, session, actorEmail = null, at = new Date() }) {
      for (const handler of subscribers) {
        try {
          await handler({ type, session, actorEmail, at });
        } catch (err) {
          console.error(`[eventi] errore di un iscritto per "${type}":`, err.message);
        }
      }
    },
  };
}
