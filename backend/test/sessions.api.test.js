import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUser, registerTestUserWithWallet } from "./helpers/testApp.js";

const PDF = Buffer.from("%PDF-1.4\nContratto di prova tra persone inventate\n%%EOF\n");
const PDF_HASH = computeDocumentHash(PDF);

describe("sessioni di firma", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  function createSession(token, fields = {}, file = PDF) {
    const all = {
      title: "Contratto di affitto",
      description: "Appartamento di prova",
      isMedical: "false",
      invitees: JSON.stringify(["invitato@esempio.test"]),
      documentHash: PDF_HASH,
      ...fields,
    };
    let req = request(app).post("/api/sessions").set(bearer(token));
    for (const [name, value] of Object.entries(all)) {
      if (value !== undefined) req = req.field(name, value);
    }
    if (file) req = req.attach("document", file, "contratto.pdf");
    return req;
  }

  it("l'impronta e' lo SHA-256 del file, scritto come 0x + 64 cifre", () => {
    assert.equal(
      computeDocumentHash(Buffer.from("abc")),
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("crea la sessione con creatore e invitati", async () => {
    const creator = await registerTestUserWithWallet(app);
    const { body } = await createSession(creator.token, {
      invitees: JSON.stringify(["  Anna@Esempio.test ", "bruno@esempio.test"]),
    }).expect(201);

    const { session } = body;
    assert.equal(session.title, "Contratto di affitto");
    assert.equal(session.documentHash, PDF_HASH);
    assert.equal(session.fileName, "contratto.pdf");
    assert.equal(session.status, "collecting");
    assert.equal(session.isMedical, false);
    assert.match(session.chainSessionId, /^0x[0-9a-f]{64}$/);
    assert.equal(session.registration, null);

    assert.deepEqual(
      session.participants.map((p) => [p.email, p.role, p.status, p.signed]),
      [
        [creator.user.email, "creator", "accepted", false],
        ["anna@esempio.test", "invitee", "invited", false],
        ["bruno@esempio.test", "invitee", "invited", false],
      ],
    );
  });

  it("ricorda la casella 'documento medico'", async () => {
    const creator = await registerTestUserWithWallet(app);
    const { body } = await createSession(creator.token, { isMedical: "true" }).expect(201);
    assert.equal(body.session.isMedical, true);
  });

  it("non fa uscire le firme ne' il nome del file sul disco", async () => {
    const creator = await registerTestUserWithWallet(app);
    const { body } = await createSession(creator.token).expect(201);
    assert.equal("fileId" in body.session, false);
    assert.equal("signature" in body.session.participants[0], false);
  });

  it("chi non ha collegato il wallet non puo' creare sessioni", async () => {
    const { token } = await registerTestUser(app);
    const res = await createSession(token).expect(409);
    assert.match(res.body.error, /wallet/);
  });

  it("rifiuta i campi sbagliati", async () => {
    const creator = await registerTestUserWithWallet(app);
    const wrong = [
      { title: "  " },
      { title: "x".repeat(121) },
      { invitees: "[]" },
      { invitees: "non e' json" },
      { invitees: JSON.stringify(["senza-chiocciola"]) },
      { invitees: JSON.stringify([creator.user.email]) },
      { invitees: JSON.stringify(["a@esempio.test", "A@esempio.test"]) },
      { invitees: JSON.stringify(Array.from({ length: 11 }, (_, i) => `p${i}@esempio.test`)) },
      { documentHash: undefined },
      { documentHash: "0x1234" },
    ];
    for (const fields of wrong) {
      const res = await createSession(creator.token, fields);
      assert.equal(res.status, 400, `doveva essere rifiutato: ${JSON.stringify(fields)}`);
    }
  });

  it("rifiuta la richiesta senza file e il file che non e' un PDF", async () => {
    const creator = await registerTestUserWithWallet(app);
    await createSession(creator.token, {}, null).expect(400);

    const notPdf = Buffer.from("questo e' un file di testo");
    const res = await createSession(creator.token, { documentHash: computeDocumentHash(notPdf) }, notPdf).expect(400);
    assert.match(res.body.error, /PDF/);
  });

  it("rifiuta l'impronta che non corrisponde al file", async () => {
    const creator = await registerTestUserWithWallet(app);
    const otherHash = computeDocumentHash(Buffer.from("%PDF-1.4 un altro documento"));
    const res = await createSession(creator.token, { documentHash: otherHash }).expect(400);
    assert.match(res.body.error, /impronta/);
  });

  it("rifiuta il file troppo grande", async () => {
    const creator = await registerTestUserWithWallet(app);
    const big = Buffer.concat([Buffer.from("%PDF-1.4\n"), Buffer.alloc(2 * 1024 * 1024)]);
    await createSession(creator.token, { documentHash: computeDocumentHash(big) }, big).expect(413);
  });

  it("creatore e invitato vedono la sessione e leggono il PDF", async () => {
    const creator = await registerTestUserWithWallet(app);
    const invitee = await registerTestUserWithWallet(app);
    const created = await createSession(creator.token, {
      invitees: JSON.stringify([invitee.user.email]),
    }).expect(201);
    const { id } = created.body.session;

    for (const { token } of [creator, invitee]) {
      const list = await request(app).get("/api/sessions").set(bearer(token)).expect(200);
      assert.deepEqual(
        list.body.sessions.map((s) => s.id),
        [id],
      );

      const detail = await request(app).get(`/api/sessions/${id}`).set(bearer(token)).expect(200);
      assert.equal(detail.body.session.id, id);

      const pdf = await request(app)
        .get(`/api/sessions/${id}/document`)
        .set(bearer(token))
        .buffer(true)
        .parse((res, done) => {
          const chunks = [];
          res.on("data", (chunk) => chunks.push(chunk));
          res.on("end", () => done(null, Buffer.concat(chunks)));
        })
        .expect(200)
        .expect("Content-Type", /application\/pdf/);
      assert.equal(computeDocumentHash(pdf.body), PDF_HASH);
    }
  });

  it("l'invitato vede la sessione anche se si registra dopo l'invito", async () => {
    const creator = await registerTestUserWithWallet(app);
    const email = "arriva-dopo@esempio.test";
    const created = await createSession(creator.token, { invitees: JSON.stringify([email]) }).expect(201);

    const late = await registerTestUser(app, { email });
    const list = await request(app).get("/api/sessions").set(bearer(late.token)).expect(200);
    assert.equal(list.body.sessions[0].id, created.body.session.id);
  });

  it("un estraneo non vede ne' la sessione ne' il PDF", async () => {
    const creator = await registerTestUserWithWallet(app);
    const stranger = await registerTestUserWithWallet(app);
    const created = await createSession(creator.token).expect(201);
    const { id } = created.body.session;

    const list = await request(app).get("/api/sessions").set(bearer(stranger.token)).expect(200);
    assert.deepEqual(list.body.sessions, []);
    await request(app).get(`/api/sessions/${id}`).set(bearer(stranger.token)).expect(404);
    await request(app).get(`/api/sessions/${id}/document`).set(bearer(stranger.token)).expect(404);
  });

  it("risponde 404 per un id inesistente e 401 senza login", async () => {
    const creator = await registerTestUserWithWallet(app);
    await request(app).get("/api/sessions/non-un-id").set(bearer(creator.token)).expect(404);
    await request(app).get("/api/sessions/64b7f0c2a1b2c3d4e5f60718").set(bearer(creator.token)).expect(404);
    await request(app).get("/api/sessions").expect(401);
    await request(app).post("/api/sessions").expect(401);
  });
});
