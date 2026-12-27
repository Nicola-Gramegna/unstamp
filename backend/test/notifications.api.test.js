import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes } from "ethers";
import request from "supertest";
import { buildMessageHash } from "../src/blockchain/messages.js";
import { describeNotification } from "../src/events/notifier.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUser, registerTestUserWithWallet, TEST_CONFIG } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nDocumento di prova per le notifiche\n%%EOF\n");

describe("chi viene avvisato, e con quale frase", () => {
  const session = {
    title: "Contratto",
    participants: [
      { email: "creatore@esempio.test", role: "creator", signature: "0xfirma" },
      { email: "invitato@esempio.test", role: "invitee", signature: null },
    ],
  };

  it("invito: solo gli invitati", () => {
    const result = describeNotification({ type: "session_created", session, actorEmail: "creatore@esempio.test" });
    assert.deepEqual(result.recipients, ["invitato@esempio.test"]);
    assert.equal(result.text, 'Sei stato invitato a firmare "Contratto".');
  });

  it("accettazione: solo il creatore", () => {
    const result = describeNotification({ type: "invitation_accepted", session, actorEmail: "invitato@esempio.test" });
    assert.deepEqual(result.recipients, ["creatore@esempio.test"]);
    assert.match(result.text, /invitato@esempio.test ha accettato/);
  });

  it("firma e rifiuto: tutti tranne chi ha agito", () => {
    for (const type of ["signed", "invitation_declined"]) {
      const result = describeNotification({ type, session, actorEmail: "invitato@esempio.test" });
      assert.deepEqual(result.recipients, ["creatore@esempio.test"]);
    }
  });

  it("registrazione, fallimento, scadenza: tutti", () => {
    for (const type of ["registered", "registration_failed", "expired"]) {
      const result = describeNotification({ type, session, actorEmail: null });
      assert.deepEqual(result.recipients, ["creatore@esempio.test", "invitato@esempio.test"]);
    }
  });

  it("promemoria: solo chi non ha firmato", () => {
    const result = describeNotification({ type: "reminder_sent", session, actorEmail: null });
    assert.deepEqual(result.recipients, ["invitato@esempio.test"]);
  });

  it("'in attesa di registrazione' non genera notifiche", () => {
    assert.equal(describeNotification({ type: "registration_queued", session, actorEmail: null }), null);
  });
});

describe("notifiche in-app", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  async function openSession(inviteeEmails) {
    const creator = await registerTestUserWithWallet(app);
    const res = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Accordo")
      .field("invitees", JSON.stringify(inviteeEmails))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "accordo.pdf")
      .expect(201);
    return { creator, session: res.body.session };
  }

  async function notificationsOf(token) {
    const { body } = await request(app).get("/api/notifications").set(bearer(token)).expect(200);
    return body;
  }

  it("l'invitato riceve la notifica dell'invito, con il collegamento alla sessione", async () => {
    const invitee = await registerTestUserWithWallet(app);
    const { creator, session } = await openSession([invitee.user.email]);

    const mine = await notificationsOf(invitee.token);
    assert.equal(mine.unread, 1);
    assert.equal(mine.notifications.length, 1);
    const [notification] = mine.notifications;
    assert.equal(notification.text, 'Sei stato invitato a firmare "Accordo".');
    assert.equal(notification.sessionId, session.id);
    assert.equal(notification.type, "session_created");
    assert.equal(notification.read, false);

    assert.equal((await notificationsOf(creator.token)).unread, 0);
  });

  it("chi si registra dopo l'invito trova la notifica ad aspettarlo", async () => {
    const email = `ritardatario-${Date.now()}@esempio.test`;
    await openSession([email]);
    const late = await registerTestUser(app, { email });
    assert.equal((await notificationsOf(late.token)).unread, 1);
  });

  it("accettazione e firma avvisano gli altri; le piu' recenti stanno in cima", async () => {
    const invitee = await registerTestUserWithWallet(app);
    const { creator, session } = await openSession([invitee.user.email]);

    await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(200);
    const messageHash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      chainId: TEST_CONFIG.chainId,
      contractAddress: TEST_CONFIG.contractAddress,
    });
    await request(app)
      .post(`/api/sessions/${session.id}/sign`)
      .set(bearer(invitee.token))
      .send({ signature: await invitee.wallet.signMessage(getBytes(messageHash)) })
      .expect(200);

    const mine = await notificationsOf(creator.token);
    assert.deepEqual(
      mine.notifications.map((notification) => notification.type),
      ["signed", "invitation_accepted"],
    );
    assert.equal(mine.unread, 2);
  });

  it("si segna come letta una notifica, oppure tutte", async () => {
    const invitee = await registerTestUserWithWallet(app);
    await openSession([invitee.user.email]);
    await openSession([invitee.user.email]);
    const before = await notificationsOf(invitee.token);
    assert.equal(before.unread, 2);

    const one = await request(app)
      .post(`/api/notifications/${before.notifications[0].id}/read`)
      .set(bearer(invitee.token))
      .expect(200);
    assert.equal(one.body.unread, 1);

    const all = await request(app).post("/api/notifications/read-all").set(bearer(invitee.token)).expect(200);
    assert.equal(all.body.unread, 0);

    const after = await notificationsOf(invitee.token);
    assert.ok(after.notifications.every((notification) => notification.read));
  });

  it("non si possono leggere ne' segnare le notifiche di un altro", async () => {
    const invitee = await registerTestUserWithWallet(app);
    const stranger = await registerTestUserWithWallet(app);
    await openSession([invitee.user.email]);
    const [notification] = (await notificationsOf(invitee.token)).notifications;

    assert.deepEqual((await notificationsOf(stranger.token)).notifications, []);
    await request(app).post(`/api/notifications/${notification.id}/read`).set(bearer(stranger.token)).expect(404);
    assert.equal((await notificationsOf(invitee.token)).unread, 1);
  });

  it("risponde 404 per un id inesistente e 401 senza login", async () => {
    const user = await registerTestUserWithWallet(app);
    await request(app).post("/api/notifications/non-un-id/read").set(bearer(user.token)).expect(404);
    await request(app).get("/api/notifications").expect(401);
  });
});
