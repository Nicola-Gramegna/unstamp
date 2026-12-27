import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import request from "supertest";
import { extractPdfText } from "../src/storage/pdfText.js";
import { bearer, openTestApp, registerTestUserWithWallet } from "./helpers/testApp.js";
import { makePdf } from "./helpers/testPdf.js";

const DOCUMENT_TEXT = "Il locatore Mario Finto affitta a Luigi Inventato";
const PDF = makePdf(DOCUMENT_TEXT);

describe("estrazione del testo dal PDF", () => {
  it("legge il testo di un PDF", async () => {
    assert.equal(await extractPdfText(PDF), DOCUMENT_TEXT);
  });

  it("restituisce una stringa vuota se il PDF non si puo' leggere", async () => {
    assert.equal(await extractPdfText(Buffer.from("%PDF-1.4 file rovinato")), "");
  });
});

describe("bozza dell'invito", () => {
  let testApp;
  let app;
  let creator;
  let requests;

  before(async () => {
    const spyAdapter = {
      async draftInvitation(input) {
        requests.push(input);
        return {
          summary: "Riassunto di prova",
          subject: `Invito: ${input.title}`,
          body: "Testo di prova",
          source: "gemini",
          mockReason: null,
        };
      },
    };
    testApp = await openTestApp({ deps: { aiAdapter: spyAdapter } });
    app = testApp.app;
    creator = await registerTestUserWithWallet(app, { name: "Mario Finto" });
  });

  beforeEach(() => {
    requests = [];
  });

  after(async () => {
    await testApp.close();
  });

  function draft(fields = {}, file = PDF) {
    let req = request(app).post("/api/sessions/invitation-draft").set(bearer(creator.token));
    const all = { title: "Contratto di affitto", description: "Appartamento di prova", isMedical: "false", ...fields };
    for (const [name, value] of Object.entries(all)) req = req.field(name, value);
    if (file) req = req.attach("document", file, "contratto.pdf");
    return req;
  }

  it("restituisce riassunto, oggetto e testo proposti dall'AI", async () => {
    const { body } = await draft().expect(200);
    assert.deepEqual(body, {
      summary: "Riassunto di prova",
      subject: "Invito: Contratto di affitto",
      body: "Testo di prova",
      source: "gemini",
      mockReason: null,
    });
  });

  it("passa all'AI titolo, descrizione, nome del creatore e testo del documento", async () => {
    await draft().expect(200);
    assert.deepEqual(requests, [
      {
        title: "Contratto di affitto",
        description: "Appartamento di prova",
        documentText: DOCUMENT_TEXT,
        isMedical: false,
        creatorName: "Mario Finto",
      },
    ]);
  });

  it("documento medico: il testo del documento NON viene passato all'AI", async () => {
    await draft({ isMedical: "true" }).expect(200);
    assert.equal(requests[0].isMedical, true);
    assert.equal(requests[0].documentText, "");
    assert.ok(!JSON.stringify(requests).includes("Luigi Inventato"));
  });

  it("non salva nulla: nessuna sessione viene creata", async () => {
    await draft().expect(200);
    assert.equal(await testApp.db.collection("sessions").countDocuments(), 0);
  });

  it("rifiuta la richiesta senza titolo, senza file o senza login", async () => {
    await draft({ title: "" }).expect(400);
    await draft({}, null).expect(400);
    await draft({}, Buffer.from("non sono un pdf")).expect(400);
    await request(app).post("/api/sessions/invitation-draft").expect(401);
    assert.deepEqual(requests, []);
  });

  it("senza chiave di Gemini risponde la modalita' finta, e lo dichiara", async () => {
    const mockApp = await openTestApp();
    try {
      const user = await registerTestUserWithWallet(mockApp.app);
      const { body } = await request(mockApp.app)
        .post("/api/sessions/invitation-draft")
        .set(bearer(user.token))
        .field("title", "Contratto di affitto")
        .attach("document", PDF, "contratto.pdf")
        .expect(200);
      assert.equal(body.source, "finta");
      assert.ok(body.subject.length > 0);
      assert.ok(body.body.length > 0);
    } finally {
      await mockApp.close();
    }
  });
});
