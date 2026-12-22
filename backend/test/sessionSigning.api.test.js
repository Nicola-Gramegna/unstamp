import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes, Wallet } from "ethers";
import request from "supertest";
import { buildMessageHash, recoverSigner } from "../src/blockchain/messages.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUserWithWallet, TEST_CONFIG } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nAccordo di prova tra persone inventate\n%%EOF\n");

describe("accettazione dell'invito e firma", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  async function openSession() {
    const creator = await registerTestUserWithWallet(app);
    const invitee = await registerTestUserWithWallet(app);
    const res = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Accordo di prova")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "accordo.pdf")
      .expect(201);
    return { creator, invitee, session: res.body.session };
  }

  function signFor(wallet, session, changes = {}) {
    const messageHash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      chainId: TEST_CONFIG.chainId,
      contractAddress: TEST_CONFIG.contractAddress,
      ...changes,
    });
    return wallet.signMessage(getBytes(messageHash));
  }

  function accept(token, id) {
    return request(app).post(`/api/sessions/${id}/accept`).set(bearer(token));
  }

  function sign(token, id, signature) {
    return request(app).post(`/api/sessions/${id}/sign`).set(bearer(token)).send({ signature });
  }

  function jobsOf(session) {
    return testApp.db.collection("jobs").find({ "payload.sessionId": session.chainSessionId }).toArray();
  }

  describe("accettazione", () => {
    it("l'invitato accetta l'invito", async () => {
      const { invitee, session } = await openSession();
      const { body } = await accept(invitee.token, session.id).expect(200);
      assert.equal(body.session.participants[1].status, "accepted");
    });

    it("non si puo' accettare due volte, e il creatore non ha nulla da accettare", async () => {
      const { creator, invitee, session } = await openSession();
      await accept(invitee.token, session.id).expect(200);
      await accept(invitee.token, session.id).expect(409);
      await accept(creator.token, session.id).expect(409);
    });

    it("un estraneo riceve 404", async () => {
      const { session } = await openSession();
      const stranger = await registerTestUserWithWallet(app);
      await accept(stranger.token, session.id).expect(404);
    });
  });

  describe("firma", () => {
    it("il creatore firma: la sessione resta in raccolta firme", async () => {
      const { creator, session } = await openSession();
      const signature = await signFor(creator.wallet, session);
      const { body } = await sign(creator.token, session.id, signature).expect(200);

      assert.equal(body.session.status, "collecting");
      assert.equal(body.session.participants[0].signed, true);
      assert.equal(body.session.participants[0].walletAddress, creator.wallet.address);
      assert.equal(body.session.participants[1].signed, false);
      assert.deepEqual(await jobsOf(session), []);
    });

    it("quando hanno firmato tutti, la registrazione va in coda una volta sola", async () => {
      const { creator, invitee, session } = await openSession();
      await accept(invitee.token, session.id).expect(200);
      await sign(creator.token, session.id, await signFor(creator.wallet, session)).expect(200);
      const { body } = await sign(invitee.token, session.id, await signFor(invitee.wallet, session)).expect(200);

      assert.equal(body.session.status, "queued");

      const jobs = await jobsOf(session);
      assert.equal(jobs.length, 1);
      const [job] = jobs;
      assert.equal(job.type, "register_session");
      assert.equal(job.status, "pending");
      assert.equal(job.payload.documentHash, session.documentHash);
      assert.deepEqual(job.payload.signers, [creator.wallet.address, invitee.wallet.address]);

      const messageHash = buildMessageHash({
        action: "SIGN",
        sessionId: session.chainSessionId,
        documentHash: session.documentHash,
        chainId: TEST_CONFIG.chainId,
        contractAddress: TEST_CONFIG.contractAddress,
      });
      assert.deepEqual(
        job.payload.signatures.map((signature) => recoverSigner(messageHash, signature)),
        job.payload.signers,
      );

      await sign(invitee.token, session.id, await signFor(invitee.wallet, session)).expect(409);
    });

    it("l'invitato deve accettare prima di firmare", async () => {
      const { invitee, session } = await openSession();
      const res = await sign(invitee.token, session.id, await signFor(invitee.wallet, session)).expect(409);
      assert.match(res.body.error, /Accetta/);
    });

    it("non si puo' firmare due volte", async () => {
      const { creator, session } = await openSession();
      const signature = await signFor(creator.wallet, session);
      await sign(creator.token, session.id, signature).expect(200);
      await sign(creator.token, session.id, signature).expect(409);
    });

    it("rifiuta la firma fatta con un wallet diverso da quello collegato", async () => {
      const { creator, session } = await openSession();
      const signature = await signFor(Wallet.createRandom(), session);
      await sign(creator.token, session.id, signature).expect(400);
    });

    it("rifiuta la firma di un altro partecipante", async () => {
      const { creator, invitee, session } = await openSession();
      const signature = await signFor(invitee.wallet, session);
      await sign(creator.token, session.id, signature).expect(400);
    });

    it("rifiuta una firma fatta per un'altra sessione, documento, azione, rete o contratto", async () => {
      const { creator, session } = await openSession();
      const other = await openSession();
      const changes = [
        { sessionId: other.session.chainSessionId },
        { documentHash: computeDocumentHash(Buffer.from("%PDF-1.4 altro")) },
        { action: "REVOKE" },
        { chainId: 1 },
        { contractAddress: Wallet.createRandom().address },
      ];
      for (const change of changes) {
        const signature = await signFor(creator.wallet, session, change);
        const res = await sign(creator.token, session.id, signature);
        assert.equal(res.status, 400, `doveva essere rifiutata: ${JSON.stringify(change)}`);
      }
    });

    it("rifiuta se e' stata firmata la stringa esadecimale invece dei 32 byte", async () => {
      const { creator, session } = await openSession();
      const messageHash = buildMessageHash({
        action: "SIGN",
        sessionId: session.chainSessionId,
        documentHash: session.documentHash,
        chainId: TEST_CONFIG.chainId,
        contractAddress: TEST_CONFIG.contractAddress,
      });
      const signature = await creator.wallet.signMessage(messageHash);
      await sign(creator.token, session.id, signature).expect(400);
    });

    it("risponde 400 per una firma scritta male e 404 a un estraneo", async () => {
      const { creator, session } = await openSession();
      await sign(creator.token, session.id, "0x1234").expect(400);
      await sign(creator.token, session.id, undefined).expect(400);

      const stranger = await registerTestUserWithWallet(app);
      await sign(stranger.token, session.id, await signFor(stranger.wallet, session)).expect(404);
    });

    it("due firme arrivate insieme mettono in coda un solo lavoro", async () => {
      const { creator, invitee, session } = await openSession();
      await accept(invitee.token, session.id).expect(200);
      const [first, second] = await Promise.all([
        sign(creator.token, session.id, await signFor(creator.wallet, session)),
        sign(invitee.token, session.id, await signFor(invitee.wallet, session)),
      ]);
      assert.equal(first.status, 200);
      assert.equal(second.status, 200);
      assert.equal((await jobsOf(session)).length, 1);
    });
  });
});
