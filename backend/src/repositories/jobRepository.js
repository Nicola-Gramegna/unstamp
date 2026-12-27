// Repository della collection jobs: la coda dei lavori tra API e worker.
import { ObjectId } from "mongodb";

export const JOB_STATUS = {
  PENDING: "pending",
  PROCESSING: "processing",
  DONE: "done",
  FAILED: "failed",
};

export function createJobRepository({ db }) {
  const jobs = db.collection("jobs");

  return {
    async ensureIndexes() {
      await jobs.createIndex({ status: 1, nextAttemptAt: 1 });
    },

    async enqueue({ type, payload, maxAttempts = 5, now = new Date() }) {
      const job = {
        type,
        payload,
        status: JOB_STATUS.PENDING,
        attempts: 0,
        maxAttempts,
        lastError: null,
        nextAttemptAt: now,
        lockedAt: null,
        result: null,
        createdAt: now,
        updatedAt: now,
      };
      const { insertedId } = await jobs.insertOne(job);
      return { ...job, _id: insertedId };
    },

    // Prende e blocca il prossimo lavoro in un solo passo atomico:
    // due worker non possono prendere lo stesso lavoro.
    async claimNext(now = new Date()) {
      return jobs.findOneAndUpdate(
        { status: JOB_STATUS.PENDING, nextAttemptAt: { $lte: now } },
        {
          $set: { status: JOB_STATUS.PROCESSING, lockedAt: now, updatedAt: now },
          $inc: { attempts: 1 },
        },
        { sort: { nextAttemptAt: 1 }, returnDocument: "after" },
      );
    },

    async markDone(id, result, now = new Date()) {
      await jobs.updateOne(
        { _id: id },
        { $set: { status: JOB_STATUS.DONE, result, lastError: null, lockedAt: null, updatedAt: now } },
      );
    },

    async markForRetry(id, errorMessage, nextAttemptAt, now = new Date()) {
      await jobs.updateOne(
        { _id: id },
        {
          $set: {
            status: JOB_STATUS.PENDING,
            lastError: errorMessage,
            nextAttemptAt,
            lockedAt: null,
            updatedAt: now,
          },
        },
      );
    },

    async markFailed(id, errorMessage, now = new Date()) {
      await jobs.updateOne(
        { _id: id },
        { $set: { status: JOB_STATUS.FAILED, lastError: errorMessage, lockedAt: null, updatedAt: now } },
      );
    },

    // Rimette in coda i lavori rimasti in corso dopo un arresto improvviso del worker.
    async releaseStuck(lockedBefore, now = new Date()) {
      const { modifiedCount } = await jobs.updateMany(
        { status: JOB_STATUS.PROCESSING, lockedAt: { $lt: lockedBefore } },
        {
          $set: {
            status: JOB_STATUS.PENDING,
            lastError: "Lavoro interrotto: il worker si e' fermato durante l'esecuzione",
            nextAttemptAt: now,
            lockedAt: null,
            updatedAt: now,
          },
        },
      );
      return modifiedCount;
    },

    async eraseEmailContent(id) {
      await jobs.updateOne({ _id: id }, { $unset: { "payload.subject": "", "payload.text": "" } });
    },

    async findById(id) {
      return jobs.findOne({ _id: new ObjectId(id) });
    },
  };
}
