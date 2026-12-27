// Repository della collection events (cronologia delle sessioni).
export function createEventRepository({ db }) {
  const events = db.collection("events");

  return {
    async ensureIndexes() {
      await events.createIndex({ sessionId: 1, at: 1 });
    },

    async add({ sessionId, type, actorEmail, at }) {
      await events.insertOne({ sessionId, type, actorEmail, at });
    },

    findBySession(sessionId) {
      return events.find({ sessionId }).sort({ at: 1, _id: 1 }).toArray();
    },
  };
}
