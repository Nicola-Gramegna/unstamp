// Iscritto agli eventi: scrive la cronologia della sessione.
export function attachEventLogger({ bus, eventRepository }) {
  bus.subscribe(({ type, session, actorEmail, at }) =>
    eventRepository.add({ sessionId: session._id, type, actorEmail, at }),
  );
}
