// Repository della collection sessions.
// Ogni cambio di stato è un aggiornamento condizionale atomico.
import { ObjectId } from "mongodb";

export const SESSION_STATUS = {
  COLLECTING: "collecting",
  QUEUED: "queued",
  REGISTERED: "registered",
  FAILED: "failed",
};

export const PARTICIPANT_STATUS = {
  INVITED: "invited",
  ACCEPTED: "accepted",
  DECLINED: "declined",
};

export function createSessionRepository({ db }) {
  const sessions = db.collection("sessions");

  return {
    async ensureIndexes() {
      await sessions.createIndex({ chainSessionId: 1 }, { unique: true });
      await sessions.createIndex({ "participants.email": 1 });
    },

    async create(session) {
      const { insertedId } = await sessions.insertOne(session);
      return { ...session, _id: insertedId };
    },

    findById(id) {
      if (!ObjectId.isValid(id)) return null;
      return sessions.findOne({ _id: new ObjectId(id) });
    },

    findByParticipantEmail(email) {
      return sessions.find({ "participants.email": email }).sort({ createdAt: -1 }).toArray();
    },
  };
}
