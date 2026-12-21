import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createJobRepository, JOB_STATUS } from "../src/repositories/jobRepository.js";
import { openTestDatabase } from "./helpers/testDatabase.js";

describe("jobRepository", () => {
  let testDb;
  let jobRepository;

  const t0 = new Date("2026-11-12T10:00:00Z");
  const minutesAfterT0 = (minutes) => new Date(t0.getTime() + minutes * 60_000);

  before(async () => {
    testDb = await openTestDatabase();
    jobRepository = createJobRepository({ db: testDb.db });
    await jobRepository.ensureIndexes();
  });

  after(async () => {
    await testDb.close();
  });

  beforeEach(async () => {
    await testDb.db.collection("jobs").deleteMany({});
  });

  it("un lavoro appena inserito e' in attesa, con zero tentativi", async () => {
    const job = await jobRepository.enqueue({ type: "prova", payload: { n: 1 }, now: t0 });
    const saved = await jobRepository.findById(job._id);

    assert.equal(saved.status, JOB_STATUS.PENDING);
    assert.equal(saved.attempts, 0);
    assert.equal(saved.maxAttempts, 5);
    assert.equal(saved.lastError, null);
    assert.deepEqual(saved.payload, { n: 1 });
    assert.deepEqual(saved.nextAttemptAt, t0);
  });

  it("claimNext prende il lavoro, lo segna in corso e conta il tentativo", async () => {
    await jobRepository.enqueue({ type: "prova", payload: {}, now: t0 });
    const claimed = await jobRepository.claimNext(minutesAfterT0(1));

    assert.equal(claimed.status, JOB_STATUS.PROCESSING);
    assert.equal(claimed.attempts, 1);
    assert.deepEqual(claimed.lockedAt, minutesAfterT0(1));
  });

  it("claimNext restituisce null se la coda e' vuota", async () => {
    assert.equal(await jobRepository.claimNext(t0), null);
  });

  it("lo stesso lavoro non viene preso due volte", async () => {
    await jobRepository.enqueue({ type: "prova", payload: {}, now: t0 });
    const [first, second] = await Promise.all([jobRepository.claimNext(t0), jobRepository.claimNext(t0)]);
    const claimed = [first, second].filter((job) => job !== null);
    assert.equal(claimed.length, 1);
  });

  it("i lavori vengono presi in ordine, dal piu' vecchio", async () => {
    await jobRepository.enqueue({ type: "secondo", payload: {}, now: minutesAfterT0(2) });
    await jobRepository.enqueue({ type: "primo", payload: {}, now: minutesAfterT0(1) });

    assert.equal((await jobRepository.claimNext(minutesAfterT0(5))).type, "primo");
    assert.equal((await jobRepository.claimNext(minutesAfterT0(5))).type, "secondo");
  });

  it("un lavoro rimandato non viene preso prima del suo orario", async () => {
    const job = await jobRepository.enqueue({ type: "prova", payload: {}, now: t0 });
    await jobRepository.claimNext(t0);
    await jobRepository.markForRetry(job._id, "rete non disponibile", minutesAfterT0(10), t0);

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.PENDING);
    assert.equal(saved.lastError, "rete non disponibile");

    assert.equal(await jobRepository.claimNext(minutesAfterT0(9)), null);
    const retried = await jobRepository.claimNext(minutesAfterT0(10));
    assert.equal(retried.attempts, 2);
  });

  it("markDone salva il risultato e il lavoro non viene piu' preso", async () => {
    const job = await jobRepository.enqueue({ type: "prova", payload: {}, now: t0 });
    await jobRepository.claimNext(t0);
    await jobRepository.markDone(job._id, { txHash: "0xabc" }, t0);

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.DONE);
    assert.deepEqual(saved.result, { txHash: "0xabc" });
    assert.equal(await jobRepository.claimNext(minutesAfterT0(60)), null);
  });

  it("markFailed segna l'errore e il lavoro non viene piu' preso", async () => {
    const job = await jobRepository.enqueue({ type: "prova", payload: {}, now: t0 });
    await jobRepository.claimNext(t0);
    await jobRepository.markFailed(job._id, "firma non valida", t0);

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.FAILED);
    assert.equal(saved.lastError, "firma non valida");
    assert.equal(await jobRepository.claimNext(minutesAfterT0(60)), null);
  });

  it("releaseStuck rimette in attesa solo i lavori bloccati da troppo tempo", async () => {
    const oldJob = await jobRepository.enqueue({ type: "vecchio", payload: {}, now: t0 });
    await jobRepository.claimNext(t0);
    const recentJob = await jobRepository.enqueue({ type: "recente", payload: {}, now: minutesAfterT0(20) });
    await jobRepository.claimNext(minutesAfterT0(20));

    const released = await jobRepository.releaseStuck(minutesAfterT0(11), minutesAfterT0(21));

    assert.equal(released, 1);
    assert.equal((await jobRepository.findById(oldJob._id)).status, JOB_STATUS.PENDING);
    assert.equal((await jobRepository.findById(recentJob._id)).status, JOB_STATUS.PROCESSING);
  });
});
