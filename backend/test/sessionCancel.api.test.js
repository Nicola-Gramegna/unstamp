import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes } from "ethers";
import request from "supertest";
import { buildMessageHash } from "../src/blockchain/messages.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUserWithWallet, TEST_CONFIG } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nDocumento di prova per l'annullamento\n%%EOF\n");

describe("annullamento della sessione", () => {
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
      .field("title", "Accordo da annullare")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "accordo.pdf")
      .expect(201);
    return { creator, invitee, session: res.body.session };
  }

  function cancel(token, id) {
    return request(app).post(`/api/sessions/${id}/cancel`).set(bearer(token));
  }

  async function signAs(person, session) {
    const messageHash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      chainId: TEST_CONFIG.chainId,
      contractAddress: TEST_CONFIG.contractAddress,
    });
    const signature = await person.wallet.signMessage(getBytes(messageHash));
    return request(app).post(`/api/sessions/${session.id}/sign`).set(bearer(person.token)).send({ signature });
  }

  it("il creatore annulla: sessione chiusa, PDF cancellato, invitato avvisato, niente per la blockchain", async () => {
    const { creator, invitee, session } = await openSession();
    await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(200);

    const { body } = await cancel(creator.token, session.id).expect(200);

    assert.equal(body.session.status, "cancelled");
    assert.equal(body.session.fileAvailable, false);
    await request(app).get(`/api/sessions/${session.id}/document`).set(bearer(creator.token)).expect(410);

    const feed = await request(app).get(`/api/sessions/${session.id}/events`).set(bearer(invitee.token)).expect(200);
    assert.deepEqual(feed.body.events.at(-1).type, "session_cancelled");
    const notifications = await request(app).get("/api/notifications").set(bearer(invitee.token)).expect(200);
    assert.match(notifications.body.notifications[0].text, /ha annullato la sessione/);
    const emails = await testApp.db
      .collection("jobs")
      .find({ type: "send_email", "payload.to": invitee.user.email, "payload.subject": /annullata/ })
      .toArray();
    assert.equal(emails.length, 1);

    const chainJobs = await testApp.db
      .collection("jobs")
      .countDocuments({ type: "register_session", "payload.sessionId": session.chainSessionId });
    assert.equal(chainJobs, 0);
  });

  it("dopo l'annullamento non si puo' piu' accettare, firmare o annullare di nuovo", async () => {
    const { creator, invitee, session } = await openSession();
    await cancel(creator.token, session.id).expect(200);

    await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(409);
    assert.equal((await signAs(creator, session)).status, 409);
    await cancel(creator.token, session.id).expect(409);
  });

  it("dopo una firma non si puo' annullare: serve la revoca", async () => {
    const { creator, session } = await openSession();
    assert.equal((await signAs(creator, session)).status, 200);

    const res = await cancel(creator.token, session.id).expect(409);
    assert.match(res.body.error, /revoca/);
    const seen = await request(app).get(`/api/sessions/${session.id}`).set(bearer(creator.token)).expect(200);
    assert.equal(seen.body.session.status, "collecting");
    assert.equal(seen.body.session.fileAvailable, true);
  });

  it("solo il creatore puo' annullare", async () => {
    const { invitee, session } = await openSession();
    await cancel(invitee.token, session.id).expect(403);

    const stranger = await registerTestUserWithWallet(app);
    await cancel(stranger.token, session.id).expect(404);
    await request(app).post(`/api/sessions/${session.id}/cancel`).expect(401);
  });
});
