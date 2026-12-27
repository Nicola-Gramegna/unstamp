// Repository della collection sessions.
// Ogni cambio di stato è un aggiornamento condizionale atomico.
import { ObjectId } from "mongodb";

export const SESSION_STATUS = {
  COLLECTING: "collecting",
  QUEUED: "queued",
  REGISTERED: "registered",
  FAILED: "failed",
  DECLINED: "declined",
  EXPIRED: "expired",
  CANCELLED: "cancelled",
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
      await sessions.createIndex({ status: 1, expiresAt: 1 });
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

    countRegisteredByDocumentHash(documentHash) {
      return sessions.countDocuments({ documentHash, status: SESSION_STATUS.REGISTERED });
    },

    countRegisteredByChainSessionId(chainSessionId) {
      return sessions.countDocuments({ chainSessionId, status: SESSION_STATUS.REGISTERED });
    },

    setParticipantStatus(id, email, fromStatus, toStatus, now = new Date()) {
      return sessions.findOneAndUpdate(
        {
          _id: id,
          status: SESSION_STATUS.COLLECTING,
          participants: { $elemMatch: { email, status: fromStatus } },
        },
        { $set: { "participants.$.status": toStatus, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    declineInvitation(id, email, declineReason, now = new Date()) {
      return sessions.findOneAndUpdate(
        {
          _id: id,
          status: SESSION_STATUS.COLLECTING,
          participants: { $elemMatch: { email, status: PARTICIPANT_STATUS.INVITED } },
        },
        {
          $set: {
            status: SESSION_STATUS.DECLINED,
            "participants.$.status": PARTICIPANT_STATUS.DECLINED,
            "participants.$.declineReason": declineReason,
            updatedAt: now,
          },
        },
        { returnDocument: "after" },
      );
    },

    cancel(id, now = new Date()) {
      return sessions.findOneAndUpdate(
        {
          _id: id,
          status: SESSION_STATUS.COLLECTING,
          participants: { $not: { $elemMatch: { signature: { $ne: null } } } },
        },
        { $set: { status: SESSION_STATUS.CANCELLED, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    async clearFile(id) {
      await sessions.updateOne({ _id: id }, { $set: { fileId: null } });
    },

    recordSignature(id, email, { walletAddress, signature }, now = new Date()) {
      return sessions.findOneAndUpdate(
        {
          _id: id,
          status: SESSION_STATUS.COLLECTING,
          participants: {
            $elemMatch: { email, status: PARTICIPANT_STATUS.ACCEPTED, signature: null },
          },
        },
        {
          $set: {
            "participants.$.walletAddress": walletAddress,
            "participants.$.signature": signature,
            "participants.$.signedAt": now,
            updatedAt: now,
          },
        },
        { returnDocument: "after" },
      );
    },

    markQueued(id, now = new Date()) {
      return sessions.findOneAndUpdate(
        { _id: id, status: SESSION_STATUS.COLLECTING },
        { $set: { status: SESSION_STATUS.QUEUED, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    async setJobId(id, jobId) {
      await sessions.updateOne({ _id: id }, { $set: { jobId } });
    },

    async addFinalEmailRecipient(id, email) {
      await sessions.updateOne({ _id: id }, { $addToSet: { finalEmailSentTo: email } });
    },

    markFinalized(id, now = new Date()) {
      return sessions.findOneAndUpdate(
        { _id: id },
        { $set: { fileId: null, finalizedAt: now, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    expireNext(now) {
      return sessions.findOneAndUpdate(
        { status: SESSION_STATUS.COLLECTING, expiresAt: { $lte: now } },
        { $set: { status: SESSION_STATUS.EXPIRED, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    claimNextReminder(now, remindBefore) {
      return sessions.findOneAndUpdate(
        {
          status: SESSION_STATUS.COLLECTING,
          reminderSentAt: null,
          expiresAt: { $gt: now, $lte: remindBefore },
        },
        { $set: { reminderSentAt: now, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    markRegistered(chainSessionId, registration, now = new Date()) {
      return sessions.findOneAndUpdate(
        { chainSessionId, status: SESSION_STATUS.QUEUED },
        { $set: { status: SESSION_STATUS.REGISTERED, registration, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    markRegistrationFailed(chainSessionId, registrationError, now = new Date()) {
      return sessions.findOneAndUpdate(
        { chainSessionId, status: SESSION_STATUS.QUEUED },
        { $set: { status: SESSION_STATUS.FAILED, registrationError, updatedAt: now } },
        { returnDocument: "after" },
      );
    },
  };
}
