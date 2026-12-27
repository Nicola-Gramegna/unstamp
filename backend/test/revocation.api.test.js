import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes } from "ethers";
import { ObjectId } from "mongodb";
import request from "supertest";
import {
  buildMessageHash,
  buildRevokeMessageHash,
  computeReasonsHash,
  recoverSigner,
} from "../src/blockchain/messages.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUserWithWallet, TEST_CONFIG } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nDocumento di prova per la revoca\n%%EOF\n");
const REASONS = "Nel documento c'e' un errore sull'importo (motivo inventato).";
const chain = { chainId: TEST_CONFIG.chainId, contractAddress: TEST_CONFIG.contractAddress };

describe("revoca: proposta, conferme, ritiro", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  function post(token, path, body) {
    return request(app).post(path).set(bearer(token)).send(body);
  }

  function signDocument(person, session) {
    const hash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      ...chain,
    });
    return person.wallet.signMessage(getBytes(hash));
  }

  function signRevocation(person, session, reasons = REASONS) {
    const hash = buildRevokeMessageHash({
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      reasonsHash: computeReasonsHash(reasons),
      ...chain,
    });
    return person.wallet.signMessage(getBytes(hash));
  }

  async function openSession(signedBy) {
    const creator = await registerTestUserWithWallet(app);
    const invitee = await registerTestUserWithWallet(app);
    const created = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Accordo da revocare")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "accordo.pdf")
      .expect(201);
    const { session } = created.body;
    await post(invitee.token, `/api/sessions/${session.id}/accept`).expect(200);

    if (signedBy !== "nessuno") {
      await post(creator.token, `/api/sessions/${session.id}/sign`, {
        signature: await signDocument(creator, session),
      }).expect(200);
    }
    if (signedBy === "tutti") {
      await post(invitee.token, `/api/sessions/${session.id}/sign`, {
        signature: await signDocument(invitee, session),
      }).expect(200);
      await testApp.db
        .collection("sessions")
        .updateOne({ _id: new ObjectId(session.id) }, { $set: { status: "registered" } });
    }
    return { creator, invitee, session };
  }

  async function propose(person, session, { reasons = REASONS, signature } = {}) {
    return post(person.token, `/api/sessions/${session.id}/revocation`, {
      reasons,
      signature: signature ?? (await signRevocation(person, session, reasons)),
    });
  }

  async function confirm(person, session, signature) {
    return post(person.token, `/api/sessions/${session.id}/revocation/confirm`, {
      signature: signature ?? (await signRevocation(person, session)),
    });
  }

  function withdraw(person, session) {
    return request(app).delete(`/api/sessions/${session.id}/revocation`).set(bearer(person.token));
  }

  function jobs(type, filter = {}) {
    return testApp.db.collection("jobs").find({ type, ...filter }).toArray();
  }

  describe("sessione registrata, firmata da due persone", () => {
    it("la proposta resta in attesa della conferma dell'altro firmatario", async () => {
      const { creator, invitee, session } = await openSession("tutti");

      assert.equal((await propose(creator, session)).status, 201);

      const { body } = await request(app).get(`/api/sessions/${session.id}`).set(bearer(invitee.token)).expect(200);
      assert.equal(body.session.status, "revocation_proposed");
      const { revocation } = body.session;
      assert.equal(revocation.proposedBy, creator.user.email);
      assert.equal(revocation.reasons, REASONS);
      assert.equal(revocation.reasonsHash, computeReasonsHash(REASONS));
      assert.deepEqual(revocation.requiredSigners, [creator.user.email, invitee.user.email]);
      assert.deepEqual(revocation.confirmedBy, [creator.user.email]);
      assert.ok(!JSON.stringify(body).includes("signatures"));

      const [email] = await jobs("send_email", { "payload.to": invitee.user.email, "payload.subject": /^Proposta di revoca/ });
      assert.ok(email.payload.text.includes(REASONS));
      assert.ok(email.payload.text.includes(`http://sito.test/sessioni/${session.id}`));
      const notifications = await request(app).get("/api/notifications").set(bearer(invitee.token)).expect(200);
      assert.match(notifications.body.notifications[0].text, /propone di revocare/);
      assert.deepEqual(await jobs("revoke_session", { "payload.sessionId": session.chainSessionId }), []);
    });

    it("con la conferma di tutti la revoca va in coda, con firme valide e nell'ordine dei firmatari", async () => {
      const { creator, invitee, session } = await openSession("tutti");
      assert.equal((await propose(invitee, session)).status, 201);

      const confirmed = await confirm(creator, session);
      assert.equal(confirmed.status, 200);
      assert.equal(confirmed.body.session.status, "revocation_queued");

      const [job] = await jobs("revoke_session", { "payload.sessionId": session.chainSessionId });
      assert.equal(job.payload.documentHash, session.documentHash);
      assert.equal(job.payload.reasonsHash, computeReasonsHash(REASONS));
      assert.deepEqual(job.payload.signers, [creator.wallet.address, invitee.wallet.address]);
      const messageHash = buildRevokeMessageHash({
        sessionId: session.chainSessionId,
        documentHash: session.documentHash,
        reasonsHash: job.payload.reasonsHash,
        ...chain,
      });
      assert.deepEqual(
        job.payload.signatures.map((signature) => recoverSigner(messageHash, signature)),
        job.payload.signers,
      );

      const feed = await request(app).get(`/api/sessions/${session.id}/events`).set(bearer(creator.token)).expect(200);
      assert.deepEqual(
        feed.body.events.slice(-2).map((event) => [event.type, event.actorEmail]),
        [
          ["revocation_proposed", invitee.user.email],
          ["revocation_confirmed", creator.user.email],
        ],
      );
    });

    it("rifiuta le firme sbagliate", async () => {
      const { creator, invitee, session } = await openSession("tutti");

      assert.equal((await propose(creator, session, { signature: await signDocument(creator, session) })).status, 400);
      assert.equal(
        (await propose(creator, session, { signature: await signRevocation(creator, session, "altri motivi") })).status,
        400,
      );
      assert.equal((await propose(creator, session, { signature: "0x1234" })).status, 400);

      assert.equal((await propose(creator, session)).status, 201);
      assert.equal((await confirm(invitee, session, await signRevocation(creator, session))).status, 400);
      assert.equal((await confirm(invitee, session, await signRevocation(invitee, session, "altri motivi"))).status, 400);
      const seen = await request(app).get(`/api/sessions/${session.id}`).set(bearer(creator.token)).expect(200);
      assert.deepEqual(seen.body.session.revocation.confirmedBy, [creator.user.email]);
    });

    it("non si conferma due volte, e senza proposta non c'e' nulla da confermare", async () => {
      const { creator, invitee, session } = await openSession("tutti");
      assert.equal((await confirm(invitee, session)).status, 409);
      assert.equal((await propose(creator, session)).status, 201);
      assert.equal((await confirm(creator, session)).status, 409);
      assert.equal((await propose(invitee, session)).status, 409);
    });

    it("chi ha proposto puo' ritirare: la sessione torna registrata e la chiusura riparte", async () => {
      const { creator, invitee, session } = await openSession("tutti");
      assert.equal((await propose(creator, session)).status, 201);

      await withdraw(invitee, session).expect(403);
      const { body } = await withdraw(creator, session).expect(200);

      assert.equal(body.session.status, "registered");
      assert.equal(body.session.revocation, null);
      assert.equal((await jobs("finalize_session", { "payload.sessionDbId": session.id })).length, 1);
      await withdraw(creator, session).expect(409);
    });

    it("i motivi sono obbligatori e hanno una lunghezza massima", async () => {
      const { creator, session } = await openSession("tutti");
      assert.equal((await propose(creator, session, { reasons: "   " })).status, 400);
      assert.equal((await propose(creator, session, { reasons: "x".repeat(2001) })).status, 400);
      assert.equal(
        (await post(creator.token, `/api/sessions/${session.id}/revocation`, { signature: "0x12" })).status,
        400,
      );
    });
  });

  describe("sessione in raccolta firme, firmata solo dal creatore", () => {
    it("revoca solo chi aveva firmato: con un solo firmatario va subito in coda", async () => {
      const { creator, invitee, session } = await openSession("creatore");

      const res = await propose(creator, session);
      assert.equal(res.status, 201);
      assert.equal(res.body.session.status, "revocation_queued");
      assert.deepEqual(res.body.session.revocation.requiredSigners, [creator.user.email]);

      const [job] = await jobs("revoke_session", { "payload.sessionId": session.chainSessionId });
      assert.deepEqual(job.payload.signers, [creator.wallet.address]);
      assert.deepEqual(await jobs("send_email", { "payload.to": invitee.user.email, "payload.subject": /^Proposta di revoca/ }), []);
    });

    it("chi non ha firmato il documento non puo' proporre ne' confermare", async () => {
      const { creator, invitee, session } = await openSession("creatore");
      assert.equal((await propose(invitee, session)).status, 403);

      const both = await openSession("tutti");
      const outsider = await registerTestUserWithWallet(app);
      assert.equal((await propose(both.creator, both.session)).status, 201);
      assert.equal((await confirm(outsider, both.session)).status, 404);
      assert.equal((await propose(creator, session)).status, 201);
    });
  });

  describe("quando la revoca non e' possibile", () => {
    it("se nessuno ha firmato si annulla, non si revoca", async () => {
      const { creator, session } = await openSession("nessuno");
      const res = await propose(creator, session);
      assert.equal(res.status, 409);
      assert.match(res.body.error, /annullare/);
    });

    it("con una proposta aperta non si firma il documento e non si annulla", async () => {
      const { creator, invitee, session } = await openSession("tutti");
      assert.equal((await propose(creator, session)).status, 201);
      const signed = await post(invitee.token, `/api/sessions/${session.id}/sign`, {
        signature: await signDocument(invitee, session),
      });
      assert.equal(signed.status, 409);
      assert.equal((await post(creator.token, `/api/sessions/${session.id}/cancel`)).status, 409);
    });

    it("non si revoca una sessione annullata, e gli estranei ricevono 404", async () => {
      const { creator, session } = await openSession("nessuno");
      await post(creator.token, `/api/sessions/${session.id}/cancel`).expect(200);
      assert.equal((await propose(creator, session)).status, 409);

      const stranger = await registerTestUserWithWallet(app);
      assert.equal((await propose(stranger, session)).status, 404);
      await request(app).post(`/api/sessions/${session.id}/revocation`).send({}).expect(401);
    });
  });
});
