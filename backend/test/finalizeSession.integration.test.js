import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { Wallet } from "ethers";
import { createAiAdapter } from "../src/ai/aiAdapter.js";
import { createCertificatePdf, wrapText } from "../src/documents/certificate.js";
import { attachEventLogger } from "../src/events/eventLogger.js";
import { createSessionEventBus } from "../src/events/sessionEvents.js";
import { createMailer } from "../src/mail/mailer.js";
import { createEventRepository } from "../src/repositories/eventRepository.js";
import { createJobRepository } from "../src/repositories/jobRepository.js";
import { createSessionRepository } from "../src/repositories/sessionRepository.js";
import { createFileStore } from "../src/storage/fileStore.js";
import { extractPdfText } from "../src/storage/pdfText.js";
import { attachFinalizationTrigger } from "../src/worker/finalizationTrigger.js";
import { createFinalizeSessionHandler } from "../src/worker/handlers/finalizeSession.js";
import { PermanentJobError } from "../src/worker/jobRunner.js";
import { openTestDatabase } from "./helpers/testDatabase.js";
import { readMailbox, TEST_SMTP, uniqueAddress } from "./helpers/testMailbox.js";
import { makePdf } from "./helpers/testPdf.js";

const REGISTRATION = {
  txHash: "0x" + "ab".repeat(32),
  blockNumber: 12,
  completedAt: new Date("2026-11-12T10:30:00Z"),
  chainId: 31337,
  contractAddress: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
};

describe("attestato di registrazione", () => {
  it("va a capo tra le parole", () => {
    assert.deepEqual(wrapText("uno due tre quattro", 8), ["uno due", "tre", "quattro"]);
    assert.deepEqual(wrapText("", 8), []);
  });

  it("e' un PDF che riporta impronta, sessione, transazione, firmatari e cronologia", async () => {
    const documentHash = "0x" + "cd".repeat(32);
    const chainSessionId = "0x" + "ef".repeat(32);
    const signer = Wallet.createRandom().address;
    const pdf = await createCertificatePdf({
      title: "Contratto di prova",
      documentHash,
      chainSessionId,
      registration: REGISTRATION,
      signers: [signer],
      eventLines: ["12/11/26, 11:30 - anna@esempio.test ha firmato il documento."],
      verifyUrl: `http://sito.test/verifica/${chainSessionId}`,
      completedText: "12/11/26, 11:30",
    });

    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    const text = (await extractPdfText(pdf)).replace(/\s+/g, " ");
    for (const expected of [
      "Attestato di registrazione",
      "Contratto di prova",
      documentHash,
      chainSessionId,
      REGISTRATION.txHash,
      signer,
      "anna@esempio.test ha firmato",
    ]) {
      assert.ok(text.includes(expected), `nell'attestato manca: ${expected}`);
    }
  });
});

describe("lavoro finalize_session", () => {
  let testDb;
  let uploadDir;
  let sessionRepository;
  let eventRepository;
  let fileStore;
  let mailer;
  let eventBus;

  before(async () => {
    testDb = await openTestDatabase();
    uploadDir = await mkdtemp(path.join(os.tmpdir(), "unstamp-test-"));
    sessionRepository = createSessionRepository({ db: testDb.db });
    eventRepository = createEventRepository({ db: testDb.db });
    fileStore = createFileStore({ directory: uploadDir });
    mailer = createMailer(TEST_SMTP);
    eventBus = createSessionEventBus();
    attachEventLogger({ bus: eventBus, eventRepository });
  });

  after(async () => {
    mailer.close();
    await rm(uploadDir, { recursive: true, force: true });
    await testDb.close();
  });

  function handlerWith(usedMailer) {
    return createFinalizeSessionHandler({
      sessionRepository,
      eventRepository,
      fileStore,
      aiAdapter: createAiAdapter({ apiKey: null }),
      mailer: usedMailer,
      eventBus,
      webBaseUrl: "http://sito.test",
    });
  }

  async function registeredSession({ status = "registered" } = {}) {
    const pdf = makePdf("Documento di prova firmato");
    const fileId = await fileStore.save(pdf);
    const emails = [uniqueAddress("anna"), uniqueAddress("bruno")];
    const session = await sessionRepository.create({
      chainSessionId: "0x" + randomBytes(32).toString("hex"),
      title: "Contratto di prova",
      documentHash: "0x" + randomBytes(32).toString("hex"),
      fileId,
      fileName: "contratto.pdf",
      status,
      participants: emails.map((email, index) => ({
        email,
        role: index === 0 ? "creator" : "invitee",
        status: "accepted",
        walletAddress: Wallet.createRandom().address,
        signature: "0xfirma",
        signedAt: new Date(),
      })),
      registration: REGISTRATION,
      createdAt: new Date(),
    });
    await eventRepository.add({ sessionId: session._id, type: "signed", actorEmail: emails[0], at: new Date() });
    return { session, emails, pdf, fileId };
  }

  it("invia a ogni partecipante riassunto, PDF originale e attestato, poi cancella il PDF", async () => {
    const { session, emails, fileId } = await registeredSession();

    const result = await handlerWith(mailer)({ sessionDbId: String(session._id) });
    assert.deepEqual(result, { emails: 2 });

    for (const email of emails) {
      const [message] = await readMailbox(email);
      assert.equal(message.subject, "Documento firmato e registrato: Contratto di prova");
      assert.deepEqual(message.attachments, ["contratto.pdf", "attestato-unstamp.pdf"]);
      assert.ok(message.text.includes(`${emails[0]} ha firmato il documento`));
      assert.ok(message.text.includes(`http://sito.test/verifica/${session.chainSessionId}`));
      assert.ok(message.text.includes(REGISTRATION.txHash));
    }

    assert.equal(await fileStore.read(fileId), null);
    const saved = await sessionRepository.findById(String(session._id));
    assert.equal(saved.fileId, null);
    assert.ok(saved.finalizedAt instanceof Date);
    assert.equal(saved.registration.txHash, REGISTRATION.txHash);
    const events = await eventRepository.findBySession(session._id);
    assert.deepEqual(
      events.map((event) => event.type),
      ["signed", "final_email_sent"],
    );
  });

  it("l'allegato e' il documento originale, byte per byte", async () => {
    const { session, pdf } = await registeredSession();
    const sent = [];
    const recordingMailer = { send: async (message) => sent.push(message) };

    await handlerWith(recordingMailer)({ sessionDbId: String(session._id) });

    assert.ok(sent[0].attachments[0].content.equals(pdf));
    assert.equal(sent[0].attachments[1].content.subarray(0, 5).toString(), "%PDF-");
  });

  it("se la posta si ferma a meta', il nuovo tentativo non scrive due volte a chi ha gia' ricevuto", async () => {
    const { session, emails, fileId } = await registeredSession();
    const delivered = [];
    const flakyMailer = {
      async send(message) {
        if (delivered.length === 1) throw new Error("server di posta non raggiungibile (errore voluto)");
        delivered.push(message.to);
      },
    };

    await assert.rejects(() => handlerWith(flakyMailer)({ sessionDbId: String(session._id) }));
    assert.ok(await fileStore.read(fileId));

    const retried = [];
    await handlerWith({ send: async (message) => retried.push(message.to) })({ sessionDbId: String(session._id) });

    assert.deepEqual(delivered, [emails[0]]);
    assert.deepEqual(retried, [emails[1]]);
    assert.equal(await fileStore.read(fileId), null);
  });

  it("eseguito due volte non rimanda le e-mail", async () => {
    const { session } = await registeredSession();
    const sent = [];
    const handler = handlerWith({ send: async (message) => sent.push(message.to) });

    await handler({ sessionDbId: String(session._id) });
    const second = await handler({ sessionDbId: String(session._id) });

    assert.deepEqual(second, { alreadyFinalized: true });
    assert.equal(sent.length, 2);
  });

  it("rifiuta le sessioni non registrate o inesistenti, senza inviare nulla", async () => {
    const { session, fileId } = await registeredSession({ status: "collecting" });
    const sent = [];
    const handler = handlerWith({ send: async (message) => sent.push(message.to) });

    await assert.rejects(() => handler({ sessionDbId: String(session._id) }), PermanentJobError);
    await assert.rejects(() => handler({ sessionDbId: "64b7f0c2a1b2c3d4e5f60718" }), PermanentJobError);
    assert.deepEqual(sent, []);
    assert.ok(await fileStore.read(fileId));
  });

  it("quando una sessione viene registrata, la chiusura va in coda", async () => {
    const bus = createSessionEventBus();
    attachFinalizationTrigger({ bus, jobRepository: createJobRepository({ db: testDb.db }) });
    const { session } = await registeredSession();

    await bus.publish({ type: "signed", session });
    await bus.publish({ type: "registered", session });

    const jobs = await testDb.db.collection("jobs").find({ "payload.sessionDbId": String(session._id) }).toArray();
    assert.equal(jobs.length, 1);
    assert.equal(jobs[0].type, "finalize_session");
  });
});
