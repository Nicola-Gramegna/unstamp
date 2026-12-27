import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes } from "ethers";
import request from "supertest";
import { buildMessageHash } from "../src/blockchain/messages.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUserWithWallet, TEST_CONFIG } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nAccordo di prova per gli inviti\n%%EOF\n");

describe("inviti", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  async function openSession(fields = {}, extraInvitees = []) {
    const creator = await registerTestUserWithWallet(app, { name: "Carla Finta" });
    const invitee = await registerTestUserWithWallet(app);
    let req = request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Accordo di prova")
      .field("invitees", JSON.stringify([invitee.user.email, ...extraInvitees]))
      .field("documentHash", computeDocumentHash(PDF));
    for (const [name, value] of Object.entries(fields)) req = req.field(name, value);
    const res = await req.attach("document", PDF, "accordo.pdf");
    return { creator, invitee, res, session: res.body.session };
  }

  function queuedEmails(to) {
    return testApp.db.collection("jobs").find({ type: "send_email", "payload.to": to }).toArray();
  }

  function decline(token, id, body = {}) {
    return request(app).post(`/api/sessions/${id}/decline`).set(bearer(token)).send(body);
  }

  describe("e-mail di invito", () => {
    it("mette in coda una e-mail per ogni invitato, con il testo rivisto dal creatore e il link", async () => {
      const other = `altro-${Date.now()}@esempio.test`;
      const { invitee, session, res } = await openSession(
        { inviteSubject: "Firmiamo l'accordo", inviteBody: "Ciao,\nti chiedo di firmare l'accordo." },
        [other],
      );
      assert.equal(res.status, 201);

      for (const to of [invitee.user.email, other]) {
        const jobs = await queuedEmails(to);
        assert.equal(jobs.length, 1);
        const { subject, text } = jobs[0].payload;
        assert.equal(subject, "Firmiamo l'accordo");
        assert.ok(text.startsWith("Ciao,\nti chiedo di firmare l'accordo."));
        assert.ok(text.includes(`http://sito.test/sessioni/${session.id}`));
        assert.equal(jobs[0].status, "pending");
      }
    });

    it("il creatore non riceve l'invito", async () => {
      const { creator } = await openSession();
      assert.deepEqual(await queuedEmails(creator.user.email), []);
    });

    it("senza testo dell'invito usa un testo gia' pronto con titolo e nome del creatore", async () => {
      const { invitee } = await openSession();
      const [job] = await queuedEmails(invitee.user.email);
      assert.equal(job.payload.subject, "Invito a firmare: Accordo di prova");
      assert.match(job.payload.text, /Carla Finta ti invita a firmare/);
    });

    it("rifiuta oggetto o testo troppo lunghi, senza creare nulla", async () => {
      const tooLongSubject = await openSession({ inviteSubject: "x".repeat(151) });
      assert.equal(tooLongSubject.res.status, 400);
      const tooLongBody = await openSession({ inviteBody: "x".repeat(5001) });
      assert.equal(tooLongBody.res.status, 400);
      assert.deepEqual(await queuedEmails(tooLongBody.invitee.user.email), []);
    });
  });

  describe("rifiuto dell'invito", () => {
    it("l'invitato rifiuta con un motivo: la sessione si chiude e il creatore viene avvisato", async () => {
      const { creator, invitee, session } = await openSession();
      const { body } = await decline(invitee.token, session.id, { reason: "  Le condizioni non mi convincono " }).expect(200);

      assert.equal(body.session.status, "declined");
      assert.equal(body.session.fileAvailable, false);
      await request(app).get(`/api/sessions/${session.id}/document`).set(bearer(creator.token)).expect(410);
      assert.equal(body.session.participants[1].status, "declined");
      assert.equal(body.session.participants[1].declineReason, "Le condizioni non mi convincono");

      const seen = await request(app).get(`/api/sessions/${session.id}`).set(bearer(creator.token)).expect(200);
      assert.equal(seen.body.session.participants[1].declineReason, "Le condizioni non mi convincono");

      const [job] = await queuedEmails(creator.user.email);
      assert.equal(job.payload.subject, "Invito rifiutato: Accordo di prova");
      assert.ok(job.payload.text.includes(invitee.user.email));
      assert.ok(job.payload.text.includes("Motivo: Le condizioni non mi convincono"));
    });

    it("il motivo e' facoltativo", async () => {
      const { creator, invitee, session } = await openSession();
      const { body } = await decline(invitee.token, session.id).expect(200);
      assert.equal(body.session.participants[1].declineReason, "");
      const [job] = await queuedEmails(creator.user.email);
      assert.match(job.payload.text, /Non ha indicato un motivo/);
    });

    it("dopo un rifiuto nessuno puo' piu' firmare, accettare o rifiutare", async () => {
      const { creator, invitee, session } = await openSession();
      await decline(invitee.token, session.id).expect(200);

      const messageHash = buildMessageHash({
        action: "SIGN",
        sessionId: session.chainSessionId,
        documentHash: session.documentHash,
        chainId: TEST_CONFIG.chainId,
        contractAddress: TEST_CONFIG.contractAddress,
      });
      const signature = await creator.wallet.signMessage(getBytes(messageHash));
      await request(app).post(`/api/sessions/${session.id}/sign`).set(bearer(creator.token)).send({ signature }).expect(409);
      await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(409);
      await decline(invitee.token, session.id).expect(409);
    });

    it("non si puo' rifiutare dopo aver accettato, e il creatore non puo' rifiutare", async () => {
      const { creator, invitee, session } = await openSession();
      await request(app).post(`/api/sessions/${session.id}/accept`).set(bearer(invitee.token)).expect(200);
      await decline(invitee.token, session.id).expect(409);
      await decline(creator.token, session.id).expect(409);
    });

    it("rifiuta un motivo troppo lungo o che non e' un testo; un estraneo riceve 404", async () => {
      const { invitee, session } = await openSession();
      await decline(invitee.token, session.id, { reason: "x".repeat(501) }).expect(400);
      await decline(invitee.token, session.id, { reason: 42 }).expect(400);

      const stranger = await registerTestUserWithWallet(app);
      await decline(stranger.token, session.id).expect(404);
    });
  });
});
