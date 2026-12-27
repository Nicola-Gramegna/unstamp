import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { getBytes } from "ethers";
import request from "supertest";
import { createAiAdapter } from "../src/ai/aiAdapter.js";
import { buildMessageHash, buildRevokeMessageHash, computeReasonsHash } from "../src/blockchain/messages.js";
import { createRegistryGateway, RECORD_STATUS } from "../src/blockchain/registryGateway.js";
import { attachEventLogger } from "../src/events/eventLogger.js";
import { attachNotifier } from "../src/events/notifier.js";
import { createSessionEventBus } from "../src/events/sessionEvents.js";
import { createEventRepository } from "../src/repositories/eventRepository.js";
import { createJobRepository } from "../src/repositories/jobRepository.js";
import { createNotificationRepository } from "../src/repositories/notificationRepository.js";
import { createSessionRepository } from "../src/repositories/sessionRepository.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { createFileStore } from "../src/storage/fileStore.js";
import { attachFinalizationTrigger } from "../src/worker/finalizationTrigger.js";
import { createFinalizeRevocationHandler, FINALIZE_REVOCATION } from "../src/worker/handlers/finalizeRevocation.js";
import { createFinalizeSessionHandler, FINALIZE_SESSION } from "../src/worker/handlers/finalizeSession.js";
import { createRegisterSessionHandler, REGISTER_SESSION } from "../src/worker/handlers/registerSession.js";
import { createRevokeSessionHandler, REVOKE_SESSION } from "../src/worker/handlers/revokeSession.js";
import { createSendEmailHandler, SEND_EMAIL } from "../src/worker/handlers/sendEmail.js";
import { createJobRunner } from "../src/worker/jobRunner.js";
import { attachSessionUpdater } from "../src/worker/sessionUpdater.js";
import { bearer, openTestApp, registerTestUserWithWallet } from "./helpers/testApp.js";
import { deployTestRegistry, TEST_CHAIN_ID, TEST_RPC_URL } from "./helpers/testChain.js";
import { makePdf } from "./helpers/testPdf.js";

const PDF = makePdf("Documento di prova da revocare");
const REASONS = "Il documento riportava una data sbagliata (motivo inventato).";

describe("revoca: dall'API alla blockchain", () => {
  let chain;
  let testApp;
  let app;
  let registryGateway;
  let runner;
  let sentEmails;

  before(async () => {
    chain = await deployTestRegistry();
    registryGateway = createRegistryGateway({
      rpcUrl: TEST_RPC_URL,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
      abi: chain.abi,
    });
    testApp = await openTestApp({
      config: { chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress },
      deps: { registryGateway },
    });
    app = testApp.app;

    const { db } = testApp;
    const sessionRepository = createSessionRepository({ db });
    const eventRepository = createEventRepository({ db });
    const jobRepository = createJobRepository({ db });
    const eventBus = createSessionEventBus();
    attachEventLogger({ bus: eventBus, eventRepository });
    attachNotifier({ bus: eventBus, notificationRepository: createNotificationRepository({ db }) });
    attachFinalizationTrigger({ bus: eventBus, jobRepository });

    sentEmails = [];
    const mailer = { send: async (message) => (sentEmails.push(message), { messageId: "prova" }) };
    const onChain = { registryGateway, chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress };
    const closing = {
      sessionRepository,
      eventRepository,
      fileStore: createFileStore({ directory: testApp.config.uploadDir }),
      aiAdapter: createAiAdapter({ apiKey: null }),
      mailer,
      eventBus,
      webBaseUrl: "http://sito.test",
    };
    runner = createJobRunner({
      jobRepository,
      handlers: {
        [REGISTER_SESSION]: createRegisterSessionHandler(onChain),
        [REVOKE_SESSION]: createRevokeSessionHandler(onChain),
        [SEND_EMAIL]: createSendEmailHandler({ mailer }),
        [FINALIZE_SESSION]: createFinalizeSessionHandler(closing),
        [FINALIZE_REVOCATION]: createFinalizeRevocationHandler(closing),
      },
    });
    attachSessionUpdater({ events: runner.events, sessionRepository, eventBus });
  });

  after(async () => {
    await testApp.close();
    chain.close();
  });

  async function runWorkerUntilIdle() {
    let emptyChecks = 0;
    while (emptyChecks < 3) {
      if (await runner.runOnce()) {
        emptyChecks = 0;
      } else {
        emptyChecks += 1;
        await sleep(150);
      }
    }
  }

  function post(person, path, body) {
    return request(app).post(path).set(bearer(person.token)).send(body);
  }

  async function sessionAs(person, id) {
    const { body } = await request(app).get(`/api/sessions/${id}`).set(bearer(person.token)).expect(200);
    return body.session;
  }

  const onChainSettings = () => ({ chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress });

  function signDocument(person, session) {
    const hash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      ...onChainSettings(),
    });
    return person.wallet.signMessage(getBytes(hash));
  }

  function signRevocation(person, session) {
    const hash = buildRevokeMessageHash({
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      reasonsHash: computeReasonsHash(REASONS),
      ...onChainSettings(),
    });
    return person.wallet.signMessage(getBytes(hash));
  }

  async function openSession(whoSigns) {
    const creator = await registerTestUserWithWallet(app);
    const invitee = await registerTestUserWithWallet(app);
    const created = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Documento da revocare")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "documento.pdf")
      .expect(201);
    const { session } = created.body;
    await post(invitee, `/api/sessions/${session.id}/accept`).expect(200);
    const people = { creator, invitee };
    for (const name of whoSigns) {
      await post(people[name], `/api/sessions/${session.id}/sign`, {
        signature: await signDocument(people[name], session),
      }).expect(200);
    }
    return { creator, invitee, session };
  }

  const emailsTo = (person, subjectStart) =>
    sentEmails.filter((message) => message.to === person.user.email && message.subject.startsWith(subjectStart));

  it("sessione completata e chiusa: i due firmatari la revocano", async () => {
    const { creator, invitee, session } = await openSession(["creator", "invitee"]);
    await runWorkerUntilIdle();
    const closed = await sessionAs(creator, session.id);
    assert.equal(closed.status, "registered");
    assert.ok(closed.finalizedAt);
    assert.equal(closed.fileAvailable, false);

    await post(creator, `/api/sessions/${session.id}/revocation`, {
      reasons: REASONS,
      signature: await signRevocation(creator, session),
    }).expect(201);
    await post(invitee, `/api/sessions/${session.id}/revocation/confirm`, {
      signature: await signRevocation(invitee, session),
    }).expect(200);
    await runWorkerUntilIdle();

    const revoked = await sessionAs(invitee, session.id);
    assert.equal(revoked.status, "revoked");
    assert.match(revoked.revocation.txHash, /^0x[0-9a-f]{64}$/);
    assert.ok(revoked.revocation.revokedAt);
    assert.ok(revoked.revocation.finalizedAt);
    assert.equal(revoked.revocation.reasons, null);
    assert.equal(revoked.revocation.reasonsHash, computeReasonsHash(REASONS));
    assert.equal(revoked.registration.txHash, closed.registration.txHash);
    const stored = await testApp.db.collection("sessions").findOne({ chainSessionId: session.chainSessionId });
    assert.ok(!JSON.stringify(stored).includes("data sbagliata"));

    const record = await registryGateway.getRecord(session.chainSessionId);
    assert.equal(record.status, RECORD_STATUS.REVOKED);
    assert.equal(record.reasonsHash, computeReasonsHash(REASONS));

    for (const person of [creator, invitee]) {
      const [message] = emailsTo(person, "Sessione revocata");
      assert.ok(message.text.includes(REASONS));
      assert.ok(message.text.includes(revoked.revocation.txHash));
      assert.deepEqual(message.attachments, []);
    }

    const feed = await request(app).get(`/api/sessions/${session.id}/events`).set(bearer(creator.token)).expect(200);
    assert.deepEqual(
      feed.body.events.slice(-4).map((event) => event.type),
      ["revocation_proposed", "revocation_confirmed", "revoked", "final_email_sent"],
    );
    const publicStatus = await request(app).get(`/api/verify/session/${session.chainSessionId}`).expect(200);
    assert.equal(publicStatus.body.status, "revoked");
  });

  it("sessione mai completata: revoca chi aveva firmato, e il PDF viaggia con l'e-mail prima di sparire", async () => {
    const { creator, invitee, session } = await openSession(["creator"]);

    const proposed = await post(creator, `/api/sessions/${session.id}/revocation`, {
      reasons: REASONS,
      signature: await signRevocation(creator, session),
    }).expect(201);
    assert.equal(proposed.body.session.status, "revocation_queued");
    await runWorkerUntilIdle();

    const revoked = await sessionAs(creator, session.id);
    assert.equal(revoked.status, "revoked");
    assert.equal(revoked.registration, null);
    assert.equal(revoked.fileAvailable, false);

    const record = await registryGateway.getRecord(session.chainSessionId);
    assert.equal(record.status, RECORD_STATUS.REVOKED);
    assert.equal(record.completedAt, 0);
    assert.deepEqual(record.signers, [creator.wallet.address]);

    for (const person of [creator, invitee]) {
      const [message] = emailsTo(person, "Sessione revocata");
      assert.equal(message.attachments.length, 1);
      assert.ok(message.attachments[0].content.equals(PDF));
    }
  });

  it("se la revoca fallisce per sempre, la sessione lo segnala", async () => {
    const { creator, session } = await openSession(["creator"]);
    await post(creator, `/api/sessions/${session.id}/revocation`, {
      reasons: REASONS,
      signature: await signRevocation(creator, session),
    }).expect(201);

    await testApp.db
      .collection("jobs")
      .updateOne(
        { type: "revoke_session", "payload.sessionId": session.chainSessionId },
        { $set: { "payload.reasonsHash": computeReasonsHash("altri motivi") } },
      );
    await runWorkerUntilIdle();

    const failed = await sessionAs(creator, session.id);
    assert.equal(failed.status, "revocation_failed");
    assert.match(failed.revocation.error, /firma di revoca numero 1/);
    assert.equal((await registryGateway.getRecord(session.chainSessionId)).status, RECORD_STATUS.NONE);
  });
});
