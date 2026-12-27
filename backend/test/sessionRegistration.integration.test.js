import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { getBytes } from "ethers";
import request from "supertest";
import { buildMessageHash } from "../src/blockchain/messages.js";
import { createRegistryGateway, RECORD_STATUS } from "../src/blockchain/registryGateway.js";
import { attachEventLogger } from "../src/events/eventLogger.js";
import { createSessionEventBus } from "../src/events/sessionEvents.js";
import { createEventRepository } from "../src/repositories/eventRepository.js";
import { createJobRepository } from "../src/repositories/jobRepository.js";
import { createSessionRepository } from "../src/repositories/sessionRepository.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { createRegisterSessionHandler, REGISTER_SESSION } from "../src/worker/handlers/registerSession.js";
import { createSendEmailHandler, SEND_EMAIL } from "../src/worker/handlers/sendEmail.js";
import { createJobRunner } from "../src/worker/jobRunner.js";
import { attachSessionUpdater } from "../src/worker/sessionUpdater.js";
import { bearer, openTestApp, registerTestUserWithWallet } from "./helpers/testApp.js";
import { deployTestRegistry, TEST_CHAIN_ID, TEST_RPC_URL } from "./helpers/testChain.js";

const PDF = Buffer.from("%PDF-1.4\nDocumento di prova per la registrazione\n%%EOF\n");

describe("dalla firma alla registrazione sulla blockchain", () => {
  let chain;
  let testApp;
  let app;
  let registryGateway;
  let runner;

  before(async () => {
    chain = await deployTestRegistry();
    testApp = await openTestApp({
      config: { chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress },
    });
    app = testApp.app;

    const fakeMailer = { send: async () => ({ messageId: "prova" }) };
    registryGateway = createRegistryGateway({
      rpcUrl: TEST_RPC_URL,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
      abi: chain.abi,
    });
    runner = createJobRunner({
      jobRepository: createJobRepository({ db: testApp.db }),
      handlers: {
        [REGISTER_SESSION]: createRegisterSessionHandler({
          registryGateway,
          chainId: TEST_CHAIN_ID,
          contractAddress: chain.contractAddress,
        }),
        [SEND_EMAIL]: createSendEmailHandler({ mailer: fakeMailer }),
      },
    });
    const eventBus = createSessionEventBus();
    attachEventLogger({ bus: eventBus, eventRepository: createEventRepository({ db: testApp.db }) });
    attachSessionUpdater({
      events: runner.events,
      sessionRepository: createSessionRepository({ db: testApp.db }),
      eventBus,
    });
  });

  after(async () => {
    await testApp.close();
    chain.close();
  });

  async function fullySignedSession() {
    const creator = await registerTestUserWithWallet(app);
    const invitee = await registerTestUserWithWallet(app);
    const created = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Documento di prova")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "documento.pdf")
      .expect(201);
    const { session } = created.body;

    await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(200);

    const messageHash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
    });
    for (const { token, wallet } of [creator, invitee]) {
      await request(app)
        .post(`/api/sessions/${session.id}/sign`)
        .set(bearer(token))
        .send({ signature: await wallet.signMessage(getBytes(messageHash)) })
        .expect(200);
    }
    return { creator, invitee, session };
  }

  async function runAllJobs() {
    while (await runner.runOnce()) {
    }
  }

  async function waitForStatusChange(token, sessionId) {
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const { body } = await request(app).get(`/api/sessions/${sessionId}`).set(bearer(token)).expect(200);
      if (body.session.status !== "queued") return body.session;
      await sleep(100);
    }
    throw new Error("La sessione e' rimasta in coda");
  }

  async function waitForLastEvent(token, sessionId, expectedType) {
    let last;
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const { body } = await request(app).get(`/api/sessions/${sessionId}/events`).set(bearer(token)).expect(200);
      last = body.events.at(-1);
      if (last?.type === expectedType) return last;
      await sleep(100);
    }
    throw new Error(`Ultimo evento: ${last?.type}, atteso: ${expectedType}`);
  }

  it("registra la sessione e salva il riferimento", async () => {
    const { creator, invitee, session } = await fullySignedSession();

    await runAllJobs();
    const updated = await waitForStatusChange(creator.token, session.id);

    assert.equal(updated.status, "registered");
    const lastEvent = await waitForLastEvent(creator.token, session.id, "registered");
    assert.equal(lastEvent.actorEmail, null);
    assert.match(updated.registration.txHash, /^0x[0-9a-f]{64}$/);
    assert.equal(updated.registration.chainId, TEST_CHAIN_ID);
    assert.equal(updated.registration.contractAddress, chain.contractAddress);
    assert.ok(updated.registration.blockNumber > 0);
    assert.ok(!Number.isNaN(Date.parse(updated.registration.completedAt)));

    const record = await registryGateway.getRecord(session.chainSessionId);
    assert.equal(record.status, RECORD_STATUS.COMPLETED);
    assert.equal(record.documentHash, session.documentHash);
    assert.deepEqual(record.signers, [creator.wallet.address, invitee.wallet.address]);
  });

  it("se la registrazione fallisce per sempre, la sessione lo segnala", async () => {
    const { creator, session } = await fullySignedSession();

    const jobs = testApp.db.collection("jobs");
    const job = await jobs.findOne({ "payload.sessionId": session.chainSessionId });
    const signatures = [job.payload.signatures[1], job.payload.signatures[1]];
    await jobs.updateOne({ _id: job._id }, { $set: { "payload.signatures": signatures } });

    await runAllJobs();
    const updated = await waitForStatusChange(creator.token, session.id);

    assert.equal(updated.status, "failed");
    await waitForLastEvent(creator.token, session.id, "registration_failed");
    assert.match(updated.registrationError, /firma numero 1/);
    assert.equal(updated.registration, null);

    const record = await registryGateway.getRecord(session.chainSessionId);
    assert.equal(record.status, RECORD_STATUS.NONE);
  });
});
