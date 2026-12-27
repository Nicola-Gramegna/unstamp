import assert from "node:assert/strict";
import { readdir } from "node:fs/promises";
import { after, before, beforeEach, describe, it } from "node:test";
import request from "supertest";
import { createAiAdapter } from "../src/ai/aiAdapter.js";
import { detectMimeType } from "../src/services/profileService.js";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUser, registerTestUserWithWallet } from "./helpers/testApp.js";

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from("immagine finta")]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from("foto finta")]);
const PDF = Buffer.from("%PDF-1.4\nVisura finta\n%%EOF\n");

describe("riconoscimento del tipo di file", () => {
  it("riconosce PDF, PNG e JPEG dai primi byte", () => {
    assert.equal(detectMimeType(PDF), "application/pdf");
    assert.equal(detectMimeType(PNG), "image/png");
    assert.equal(detectMimeType(JPEG), "image/jpeg");
    assert.equal(detectMimeType(Buffer.from("un file di testo")), null);
  });
});

describe("adattatore AI: controllo del profilo", () => {
  const input = {
    profileType: "user",
    declared: { fullName: "Anna Finta", documentNumber: "AB1234567" },
    file: { buffer: PNG, mimeType: "image/png" },
  };

  it("senza chiave l'esito e' simulato, e lo dichiara", async () => {
    const result = await createAiAdapter({ apiKey: null }).checkProfileDocument(input);
    assert.equal(result.matches, true);
    assert.equal(result.source, "finta");
    assert.match(result.notes, /simulato/);
  });

  it("con Gemini invia il testo e il documento, e restituisce l'esito del modello", async () => {
    const requests = [];
    const client = {
      interactions: {
        async create(sent) {
          requests.push(sent);
          return { output_text: JSON.stringify({ matches: false, notes: "Il nome non compare." }) };
        },
      },
    };
    const adapter = createAiAdapter({ client });

    const result = await adapter.checkProfileDocument(input);
    assert.deepEqual(result, { matches: false, notes: "Il nome non compare.", source: "gemini", mockReason: null });

    const [sent] = requests;
    assert.equal(sent.store, false);
    assert.equal(sent.input[0].type, "text");
    assert.match(sent.input[0].text, /documento d'identita'/);
    assert.match(sent.input[0].text, /Anna Finta/);
    assert.deepEqual(sent.input[1], { type: "image", data: PNG.toString("base64"), mime_type: "image/png" });

    await adapter.checkProfileDocument({ ...input, file: { buffer: PDF, mimeType: "application/pdf" } });
    assert.equal(requests[1].input[1].type, "document");
  });
});

describe("controllo del profilo", () => {
  let testApp;
  let app;
  let answer;
  let asked;

  before(async () => {
    const spyAdapter = {
      async checkProfileDocument(input) {
        asked.push(input);
        return { ...answer, source: "gemini", mockReason: null };
      },
    };
    testApp = await openTestApp({ deps: { aiAdapter: spyAdapter } });
    app = testApp.app;
  });

  beforeEach(() => {
    answer = { matches: true, notes: "Documento coerente." };
    asked = [];
  });

  after(async () => {
    await testApp.close();
  });

  function verify(token, declared, file = PNG) {
    let req = request(app).post("/api/profile/verification").set(bearer(token));
    if (declared !== undefined) req = req.field("declared", JSON.stringify(declared));
    if (file) req = req.attach("document", file, "documento.png");
    return req;
  }

  const USER_DATA = { fullName: "Anna Finta", documentNumber: "AB1234567" };

  it("esito positivo: il profilo diventa verificato e resta tale", async () => {
    const { token } = await registerTestUser(app);

    const { body } = await verify(token, USER_DATA).expect(200);
    assert.equal(body.user.verified, true);
    assert.equal(body.user.verification.status, "verified");
    assert.equal(body.user.verification.source, "gemini");
    assert.equal(body.notes, "Documento coerente.");

    const me = await request(app).get("/api/me").set(bearer(token)).expect(200);
    assert.equal(me.body.user.verified, true);
  });

  it("esito negativo: nessun badge, ma l'esito resta annotato", async () => {
    const { token } = await registerTestUser(app);
    answer = { matches: false, notes: "Il nome non compare." };

    const { body } = await verify(token, USER_DATA).expect(200);
    assert.equal(body.user.verified, false);
    assert.equal(body.user.verification.status, "rejected");
  });

  it("all'AI vanno i dati ripuliti e il documento con il suo tipo", async () => {
    const { token } = await registerTestUser(app);
    await verify(token, { fullName: "  Anna Finta ", documentNumber: "AB1234567", altro: "ignorato" }, JPEG).expect(200);

    assert.equal(asked.length, 1);
    assert.equal(asked[0].profileType, "user");
    assert.deepEqual(asked[0].declared, USER_DATA);
    assert.equal(asked[0].file.mimeType, "image/jpeg");
    assert.ok(asked[0].file.buffer.equals(JPEG));
  });

  it("si conserva solo l'esito: ne' il documento ne' i dati dichiarati", async () => {
    const { token, user } = await registerTestUser(app);
    await verify(token, USER_DATA).expect(200);

    const stored = await testApp.db.collection("users").findOne({ email: user.email });
    assert.deepEqual(Object.keys(stored.verification).sort(), ["checkedAt", "source", "status"]);
    assert.ok(!JSON.stringify(stored).includes("AB1234567"));
    assert.deepEqual(await readdir(testApp.config.uploadDir), []);
  });

  it("ogni tipo di profilo ha i suoi dati e i suoi controlli di formato", async () => {
    const organization = await registerTestUser(app, { profileType: "organization" });
    await verify(organization.token, { companyName: "Banca Finta S.p.A.", vatNumber: "12345678901" }, PDF).expect(200);
    await verify(organization.token, { companyName: "Banca Finta S.p.A.", vatNumber: "123" }, PDF).expect(400);
    await verify(organization.token, USER_DATA, PDF).expect(400);

    const professional = await registerTestUser(app, { profileType: "professional" });
    const good = { fullName: "Carlo Inventato", register: "Ordine dei Notai di Bari", registrationNumber: "N-1234" };
    await verify(professional.token, good).expect(200);
    await verify(professional.token, { ...good, registrationNumber: "" }).expect(400);
  });

  it("rifiuta dati mancanti, file mancante, file di tipo sbagliato; senza login 401", async () => {
    const { token } = await registerTestUser(app);
    await verify(token, { fullName: "Anna Finta" }).expect(400);
    await verify(token, { ...USER_DATA, documentNumber: "A B" }).expect(400);
    await verify(token, undefined).expect(400);
    await verify(token, USER_DATA, null).expect(400);
    const wrongType = await verify(token, USER_DATA, Buffer.from("non sono un'immagine")).expect(400);
    assert.match(wrongType.body.error, /PDF/);
    await request(app).post("/api/profile/verification").expect(401);
    assert.deepEqual(asked, []);
  });

  it("la sessione dice quali partecipanti hanno il profilo verificato", async () => {
    const creator = await registerTestUserWithWallet(app);
    const invitee = await registerTestUserWithWallet(app);
    await verify(creator.token, USER_DATA).expect(200);
    const sessionPdf = Buffer.from("%PDF-1.4\nDocumento\n%%EOF\n");
    const created = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", "Con badge")
      .field("invitees", JSON.stringify([invitee.user.email]))
      .field("documentHash", computeDocumentHash(sessionPdf))
      .attach("document", sessionPdf, "documento.pdf")
      .expect(201);

    const { body } = await request(app)
      .get(`/api/sessions/${created.body.session.id}`)
      .set(bearer(invitee.token))
      .expect(200);
    assert.deepEqual(body.verifiedEmails, [creator.user.email]);
  });
});

describe("controllo del profilo senza chiave di Gemini", () => {
  it("l'esito e' positivo ma dichiarato come simulato", async () => {
    const testApp = await openTestApp();
    try {
      const { token } = await registerTestUser(testApp.app);
      const { body } = await request(testApp.app)
        .post("/api/profile/verification")
        .set(bearer(token))
        .field("declared", JSON.stringify({ fullName: "Anna Finta", documentNumber: "AB1234567" }))
        .attach("document", PNG, "documento.png")
        .expect(200);
      assert.equal(body.user.verified, true);
      assert.equal(body.user.verification.source, "finta");
      assert.match(body.notes, /simulato/);
    } finally {
      await testApp.close();
    }
  });
});
