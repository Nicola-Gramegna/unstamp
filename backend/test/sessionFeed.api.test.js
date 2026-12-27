import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes } from "ethers";
import request from "supertest";
import { buildMessageHash } from "../src/blockchain/messages.js";
import { createSessionEventBus } from "../src/events/sessionEvents.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUserWithWallet, TEST_CONFIG } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nDocumento di prova per il feed\n%%EOF\n");

describe("bus degli eventi (Observer)", () => {
  it("avvisa tutti gli iscritti, nell'ordine di iscrizione, e li aspetta", async () => {
    const bus = createSessionEventBus();
    const calls = [];
    bus.subscribe(async (event) => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      calls.push(`primo:${event.type}`);
    });
    bus.subscribe((event) => calls.push(`secondo:${event.type}`));

    await bus.publish({ type: "signed", session: { _id: 1 }, actorEmail: "a@esempio.test" });

    assert.deepEqual(calls, ["primo:signed", "secondo:signed"]);
  });

  it("se un iscritto sbaglia, gli altri vengono avvisati lo stesso e publish non fallisce", async () => {
    const bus = createSessionEventBus();
    const calls = [];
    bus.subscribe(() => {
      throw new Error("iscritto rotto (errore voluto dal test)");
    });
    bus.subscribe((event) => calls.push(event.type));

    await bus.publish({ type: "signed", session: { _id: 1 } });

    assert.deepEqual(calls, ["signed"]);
  });
});

describe("feed della sessione", () => {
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
      .field("title", "Documento con feed")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(PDF))
      .attach("document", PDF, "documento.pdf")
      .expect(201);
    return { creator, invitee, session: res.body.session };
  }

  function signFor(wallet, session) {
    const messageHash = buildMessageHash({
      action: "SIGN",
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      chainId: TEST_CONFIG.chainId,
      contractAddress: TEST_CONFIG.contractAddress,
    });
    return wallet.signMessage(getBytes(messageHash));
  }

  async function feedOf(token, id) {
    const { body } = await request(app).get(`/api/sessions/${id}/events`).set(bearer(token)).expect(200);
    return body.events;
  }

  const brief = (events) => events.map((event) => [event.type, event.actorEmail]);

  it("racconta in ordine: creata, accettata, firme, in attesa di registrazione", async () => {
    const { creator, invitee, session } = await openSession();
    await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(200);
    for (const person of [creator, invitee]) {
      await request(app)
        .post(`/api/sessions/${session.id}/sign`)
        .set(bearer(person.token))
        .send({ signature: await signFor(person.wallet, session) })
        .expect(200);
    }

    const events = await feedOf(invitee.token, session.id);

    assert.deepEqual(brief(events), [
      ["session_created", creator.user.email],
      ["invitation_accepted", invitee.user.email],
      ["signed", creator.user.email],
      ["signed", invitee.user.email],
      ["registration_queued", null],
    ]);
    const times = events.map((event) => Date.parse(event.at));
    assert.ok(times.every((time, index) => index === 0 || time >= times[index - 1]));
  });

  it("registra il rifiuto, ma non il motivo ne' altri contenuti", async () => {
    const { creator, invitee, session } = await openSession();
    await request(app)
      .post(`/api/sessions/${session.id}/decline`)
      .set(bearer(invitee.token))
      .send({ reason: "motivo-riservato" })
      .expect(200);

    const events = await feedOf(creator.token, session.id);
    assert.deepEqual(brief(events), [
      ["session_created", creator.user.email],
      ["invitation_declined", invitee.user.email],
    ]);
    const stored = await testApp.db.collection("events").find().toArray();
    assert.ok(!JSON.stringify(stored).includes("motivo-riservato"));
    assert.deepEqual(Object.keys(events[0]).sort(), ["actorEmail", "at", "type"]);
  });

  it("un'azione rifiutata non lascia eventi", async () => {
    const { creator, session } = await openSession();
    await request(app)
      .post(`/api/sessions/${session.id}/sign`)
      .set(bearer(creator.token))
      .send({ signature: "0x1234" })
      .expect(400);
    assert.deepEqual(brief(await feedOf(creator.token, session.id)), [["session_created", creator.user.email]]);
  });

  it("solo i partecipanti leggono il feed", async () => {
    const { session } = await openSession();
    const stranger = await registerTestUserWithWallet(app);
    await request(app).get(`/api/sessions/${session.id}/events`).set(bearer(stranger.token)).expect(404);
    await request(app).get(`/api/sessions/${session.id}/events`).expect(401);
  });
});
