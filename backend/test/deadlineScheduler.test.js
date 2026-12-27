import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { attachEventLogger } from "../src/events/eventLogger.js";
import { createSessionEventBus } from "../src/events/sessionEvents.js";
import { createEventRepository } from "../src/repositories/eventRepository.js";
import { createJobRepository } from "../src/repositories/jobRepository.js";
import { createSessionRepository } from "../src/repositories/sessionRepository.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { createFileStore } from "../src/storage/fileStore.js";
import { createDeadlineScheduler } from "../src/worker/deadlineScheduler.js";
import { bearer, openTestApp, registerTestUserWithWallet } from "./helpers/testApp.js";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const PDF = Buffer.from("%PDF-1.4\nDocumento di prova per le scadenze\n%%EOF\n");

describe("scheduler delle scadenze", () => {
  let testApp;
  let sessionRepository;
  let jobs;
  let clock;
  let scheduler;

  before(async () => {
    testApp = await openTestApp();
    sessionRepository = createSessionRepository({ db: testApp.db });
    jobs = testApp.db.collection("jobs");
    const eventBus = createSessionEventBus();
    attachEventLogger({ bus: eventBus, eventRepository: createEventRepository({ db: testApp.db }) });
    scheduler = createDeadlineScheduler({
      sessionRepository,
      fileStore: createFileStore({ directory: testApp.config.uploadDir }),
      eventBus,
      jobRepository: createJobRepository({ db: testApp.db }),
      reminderBeforeMs: 24 * HOUR,
      webBaseUrl: "http://sito.test",
      now: () => clock,
    });
  });

  after(async () => {
    await testApp.close();
  });

  async function insertSession({ expiresAt, status = "collecting", creatorSigned = false }) {
    const tag = randomBytes(4).toString("hex");
    const participant = (email, role, participantStatus, signature) => ({
      email,
      role,
      status: participantStatus,
      walletAddress: null,
      signature,
      signedAt: null,
    });
    const creator = `creatore-${tag}@esempio.test`;
    const invitee = `invitato-${tag}@esempio.test`;
    const session = await sessionRepository.create({
      chainSessionId: "0x" + randomBytes(32).toString("hex"),
      title: `Sessione ${tag}`,
      documentHash: "0x" + randomBytes(32).toString("hex"),
      status,
      participants: [
        participant(creator, "creator", "accepted", creatorSigned ? "0xfirma" : null),
        participant(invitee, "invitee", "invited", null),
      ],
      expiresAt,
      reminderSentAt: null,
      createdAt: new Date(),
    });
    return { session, creator, invitee };
  }

  function emailsTo(address) {
    return jobs.find({ type: "send_email", "payload.to": address }).toArray();
  }

  async function statusOf(session) {
    return (await sessionRepository.findById(String(session._id))).status;
  }

  it("chiude la sessione scaduta e avvisa tutti i partecipanti", async () => {
    clock = new Date("2026-12-10T10:00:00Z");
    const { session, creator, invitee } = await insertSession({ expiresAt: new Date(clock.getTime() - 1000) });

    const result = await scheduler.runOnce();

    assert.ok(result.expired >= 1);
    assert.equal(await statusOf(session), "expired");
    for (const address of [creator, invitee]) {
      const [job] = await emailsTo(address);
      assert.match(job.payload.subject, /Sessione scaduta/);
      assert.ok(job.payload.text.includes(`http://sito.test/sessioni/${session._id}`));
    }
  });

  it("non tocca le sessioni non ancora scadute ne' quelle gia' concluse", async () => {
    clock = new Date("2026-12-10T10:00:00Z");
    const future = await insertSession({ expiresAt: new Date(clock.getTime() + 5 * DAY) });
    const registered = await insertSession({ expiresAt: new Date(clock.getTime() - DAY), status: "registered" });
    const queued = await insertSession({ expiresAt: new Date(clock.getTime() - DAY), status: "queued" });

    await scheduler.runOnce();

    assert.equal(await statusOf(future.session), "collecting");
    assert.equal(await statusOf(registered.session), "registered");
    assert.equal(await statusOf(queued.session), "queued");
    assert.deepEqual(await emailsTo(future.invitee), []);
    assert.deepEqual(await emailsTo(registered.invitee), []);
  });

  it("manda il promemoria solo a chi non ha firmato, quando la scadenza e' vicina", async () => {
    clock = new Date("2026-12-10T10:00:00Z");
    const { session, creator, invitee } = await insertSession({
      expiresAt: new Date(clock.getTime() + 12 * HOUR),
      creatorSigned: true,
    });

    const result = await scheduler.runOnce();

    assert.ok(result.reminded >= 1);
    assert.equal(await statusOf(session), "collecting");
    assert.deepEqual(await emailsTo(creator), []);
    const [job] = await emailsTo(invitee);
    assert.match(job.payload.subject, /Promemoria/);
    assert.match(job.payload.text, /Manca la tua firma/);
  });

  it("il promemoria parte una volta sola, anche se il controllo si ripete", async () => {
    clock = new Date("2026-12-10T10:00:00Z");
    const { invitee } = await insertSession({ expiresAt: new Date(clock.getTime() + 2 * HOUR) });

    await scheduler.runOnce();
    clock = new Date(clock.getTime() + 60_000);
    await scheduler.runOnce();

    assert.equal((await emailsTo(invitee)).length, 1);
  });

  it("niente promemoria se alla scadenza manca ancora molto", async () => {
    clock = new Date("2026-12-10T10:00:00Z");
    const { invitee } = await insertSession({ expiresAt: new Date(clock.getTime() + 3 * DAY) });
    await scheduler.runOnce();
    assert.deepEqual(await emailsTo(invitee), []);
  });

  it("prima il promemoria, poi alla scadenza la chiusura", async () => {
    clock = new Date("2026-12-10T10:00:00Z");
    const { session, invitee } = await insertSession({ expiresAt: new Date(clock.getTime() + HOUR) });

    await scheduler.runOnce();
    assert.equal(await statusOf(session), "collecting");

    clock = new Date(clock.getTime() + 2 * HOUR);
    await scheduler.runOnce();
    assert.equal(await statusOf(session), "expired");

    const events = await testApp.db.collection("events").find({ sessionId: session._id }).sort({ at: 1 }).toArray();
    assert.deepEqual(
      events.map((event) => event.type),
      ["reminder_sent", "expired"],
    );

    const subjects = (await emailsTo(invitee)).map((job) => job.payload.subject);
    assert.equal(subjects.length, 2);
    assert.match(subjects[0], /Promemoria/);
    assert.match(subjects[1], /scaduta/);
  });

  describe("con le sessioni create dall'API", () => {
    it("la sessione nasce con la scadenza a 7 giorni; dopo la scadenza non si puo' piu' rispondere", async () => {
      const creator = await registerTestUserWithWallet(testApp.app);
      const invitee = await registerTestUserWithWallet(testApp.app);
      const before = Date.now();
      const created = await request(testApp.app)
        .post("/api/sessions")
        .set(bearer(creator.token))
        .field("title", "Con scadenza")
        .field("invitees", JSON.stringify([invitee.user.email]))
        .field("documentHash", computeDocumentHash(PDF))
        .attach("document", PDF, "documento.pdf")
        .expect(201);
      const { session } = created.body;

      const expiresAt = Date.parse(session.expiresAt);
      assert.ok(expiresAt >= before + 7 * DAY && expiresAt <= Date.now() + 7 * DAY);

      clock = new Date(Date.now() + 8 * DAY);
      await scheduler.runOnce();

      const seen = await request(testApp.app).get(`/api/sessions/${session.id}`).set(bearer(invitee.token)).expect(200);
      assert.equal(seen.body.session.status, "expired");
      assert.equal(seen.body.session.fileAvailable, false);
      await request(testApp.app).get(`/api/sessions/${session.id}/document`).set(bearer(invitee.token)).expect(410);
      await request(testApp.app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(409);
    });
  });
});
