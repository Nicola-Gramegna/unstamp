import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import { createJobRepository, JOB_STATUS } from "../src/repositories/jobRepository.js";
import { createJobRunner, PermanentJobError, retryDelayMs } from "../src/worker/jobRunner.js";
import { openTestDatabase } from "./helpers/testDatabase.js";

describe("retryDelayMs", () => {
  it("raddoppia l'attesa a ogni tentativo", () => {
    assert.equal(retryDelayMs(1, 5000), 5000);
    assert.equal(retryDelayMs(2, 5000), 10000);
    assert.equal(retryDelayMs(3, 5000), 20000);
  });
});

describe("jobRunner", () => {
  let testDb;
  let jobRepository;
  let currentTime;

  const now = () => currentTime;
  const advanceSeconds = (seconds) => {
    currentTime = new Date(currentTime.getTime() + seconds * 1000);
  };

  before(async () => {
    testDb = await openTestDatabase();
    jobRepository = createJobRepository({ db: testDb.db });
  });

  after(async () => {
    await testDb.close();
  });

  beforeEach(async () => {
    await testDb.db.collection("jobs").deleteMany({});
    currentTime = new Date("2026-11-12T10:00:00Z");
  });

  function runnerWith(handler) {
    return createJobRunner({ jobRepository, handlers: { prova: handler }, baseDelayMs: 5000, now });
  }

  function enqueue(options = {}) {
    return jobRepository.enqueue({ type: "prova", payload: { n: 7 }, now: now(), ...options });
  }

  it("restituisce false se la coda e' vuota", async () => {
    const runner = runnerWith(async () => "ok");
    assert.equal(await runner.runOnce(), false);
  });

  it("esegue il lavoro, salva il risultato e avvisa chi ascolta", async () => {
    const job = await enqueue();
    const received = [];
    const runner = runnerWith(async (payload) => ({ doppio: payload.n * 2 }));
    runner.events.on("job:done", (event) => received.push(event));

    assert.equal(await runner.runOnce(), true);

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.DONE);
    assert.deepEqual(saved.result, { doppio: 14 });
    assert.equal(received.length, 1);
    assert.deepEqual(received[0].result, { doppio: 14 });
  });

  it("dopo un errore temporaneo rimanda il lavoro e poi lo riprova", async () => {
    const job = await enqueue();
    let calls = 0;
    const runner = runnerWith(async () => {
      calls += 1;
      if (calls === 1) throw new Error("nodo non raggiungibile");
      return "ok";
    });

    await runner.runOnce();
    let saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.PENDING);
    assert.equal(saved.attempts, 1);
    assert.equal(saved.lastError, "nodo non raggiungibile");

    advanceSeconds(4);
    assert.equal(await runner.runOnce(), false);

    advanceSeconds(1);
    assert.equal(await runner.runOnce(), true);
    saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.DONE);
    assert.equal(saved.attempts, 2);
    assert.equal(saved.lastError, null);
  });

  it("si arrende quando i tentativi sono finiti", async () => {
    const job = await enqueue({ maxAttempts: 3 });
    const failed = [];
    const runner = runnerWith(async () => {
      throw new Error("sempre giu'");
    });
    runner.events.on("job:failed", (event) => failed.push(event));

    for (let attempt = 1; attempt <= 3; attempt++) {
      assert.equal(await runner.runOnce(), true);
      advanceSeconds(3600);
    }

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.FAILED);
    assert.equal(saved.attempts, 3);
    assert.equal(saved.lastError, "sempre giu'");
    assert.equal(failed.length, 1);
    assert.equal(await runner.runOnce(), false);
  });

  it("un errore definitivo fa fallire subito, senza altri tentativi", async () => {
    const job = await enqueue();
    const runner = runnerWith(async () => {
      throw new PermanentJobError("firma non valida");
    });

    await runner.runOnce();

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.FAILED);
    assert.equal(saved.attempts, 1);
    assert.equal(saved.lastError, "firma non valida");
  });

  it("un tipo di lavoro sconosciuto fallisce subito", async () => {
    const job = await jobRepository.enqueue({ type: "mai-visto", payload: {}, now: now() });
    const runner = runnerWith(async () => "ok");

    await runner.runOnce();

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.FAILED);
    assert.match(saved.lastError, /sconosciuto/);
  });
});
