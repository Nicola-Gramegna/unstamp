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
  REVOCATION_PROPOSED: "revocation_proposed",
  REVOCATION_QUEUED: "revocation_queued",
  REVOKED: "revoked",
  REVOCATION_FAILED: "revocation_failed",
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

    findByParticipantEmail(email, { text, statuses, role, from, to } = {}) {
      const query = { participants: { $elemMatch: role ? { email, role } : { email } } };
      if (statuses) query.status = { $in: statuses };
      if (text) {
        const literal = text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        const contains = { $regex: literal, $options: "i" };
        query.$or = [{ title: contains }, { fileName: contains }];
      }
      if (from || to) {
        query.createdAt = {};
        if (from) query.createdAt.$gte = from;
        if (to) query.createdAt.$lt = to;
      }
      return sessions.find(query).sort({ createdAt: -1 }).toArray();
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

    proposeRevocation(session, revocation, now = new Date()) {
      return sessions.findOneAndUpdate(
        { _id: session._id, status: session.status, updatedAt: session.updatedAt },
        { $set: { status: SESSION_STATUS.REVOCATION_PROPOSED, revocation, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    addRevocationSignature(id, entry, now = new Date()) {
      return sessions.findOneAndUpdate(
        {
          _id: id,
          status: SESSION_STATUS.REVOCATION_PROPOSED,
          "revocation.signatures.email": { $ne: entry.email },
        },
        { $push: { "revocation.signatures": entry }, $set: { updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    markRevocationQueued(id, now = new Date()) {
      return sessions.findOneAndUpdate(
        { _id: id, status: SESSION_STATUS.REVOCATION_PROPOSED },
        { $set: { status: SESSION_STATUS.REVOCATION_QUEUED, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    withdrawRevocation(id, previousStatus, now = new Date()) {
      return sessions.findOneAndUpdate(
        { _id: id, status: SESSION_STATUS.REVOCATION_PROPOSED },
        { $set: { status: previousStatus, updatedAt: now }, $unset: { revocation: "" } },
        { returnDocument: "after" },
      );
    },

    markRevoked(chainSessionId, reference, now = new Date()) {
      return sessions.findOneAndUpdate(
        { chainSessionId, status: SESSION_STATUS.REVOCATION_QUEUED },
        {
          $set: {
            status: SESSION_STATUS.REVOKED,
            "revocation.txHash": reference.txHash,
            "revocation.blockNumber": reference.blockNumber,
            "revocation.revokedAt": reference.revokedAt,
            "revocation.chainId": reference.chainId,
            "revocation.contractAddress": reference.contractAddress,
            updatedAt: now,
          },
        },
        { returnDocument: "after" },
      );
    },

    markRevocationFailed(chainSessionId, error, now = new Date()) {
      return sessions.findOneAndUpdate(
        { chainSessionId, status: SESSION_STATUS.REVOCATION_QUEUED },
        { $set: { status: SESSION_STATUS.REVOCATION_FAILED, "revocation.error": error, updatedAt: now } },
        { returnDocument: "after" },
      );
    },

    async addRevocationEmailRecipient(id, email) {
      await sessions.updateOne({ _id: id }, { $addToSet: { "revocation.emailSentTo": email } });
    },

    finalizeRevocation(id, now = new Date()) {
      return sessions.findOneAndUpdate(
        { _id: id },
        { $set: { fileId: null, "revocation.finalizedAt": now, updatedAt: now }, $unset: { "revocation.reasons": "" } },
        { returnDocument: "after" },
      );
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
