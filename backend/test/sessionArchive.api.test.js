import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { ObjectId } from "mongodb";
import request from "supertest";
import { computeDocumentHash } from "../src/services/sessionService.js";
import { bearer, openTestApp, registerTestUserWithWallet } from "./helpers/testApp.js";

describe("archivio delle sessioni", () => {
  let testApp;
  let app;
  let anna;
  let bruno;
  const ids = {};

  async function create(creator, inviteeEmail, title, fileName) {
    const pdf = Buffer.from(`%PDF-1.4\n${title}\n%%EOF\n`);
    const res = await request(app)
      .post("/api/sessions")
      .set(bearer(creator.token))
      .field("title", title)
      .field("invitees", JSON.stringify([inviteeEmail]))
      .field("documentHash", computeDocumentHash(pdf))
      .attach("document", pdf, fileName)
      .expect(201);
    return res.body.session;
  }

  function set(id, fields) {
    return testApp.db.collection("sessions").updateOne({ _id: new ObjectId(id) }, { $set: fields });
  }

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
    anna = await registerTestUserWithWallet(app);
    bruno = await registerTestUserWithWallet(app);

    ids.affitto = (await create(anna, bruno.user.email, "Contratto di affitto", "affitto-bari.pdf")).id;
    ids.vendita = (await create(anna, bruno.user.email, "Compravendita auto (usata)", "auto.pdf")).id;
    ids.delega = (await create(anna, bruno.user.email, "Delega condominio", "delega.v2.pdf")).id;
    ids.prestito = (await create(bruno, anna.user.email, "Prestito tra privati", "prestito.pdf")).id;

    await set(ids.affitto, { status: "registered", createdAt: new Date("2026-10-05T10:00:00Z") });
    await set(ids.vendita, { status: "revoked", createdAt: new Date("2026-10-20T23:30:00Z") });
    await set(ids.delega, { status: "expired", createdAt: new Date("2026-11-01T08:00:00Z") });
    await set(ids.prestito, { createdAt: new Date("2026-11-10T09:00:00Z") });
  });

  after(async () => {
    await testApp.close();
  });

  async function search(person, query = {}) {
    const { body } = await request(app).get("/api/sessions").query(query).set(bearer(person.token)).expect(200);
    return body.sessions.map((session) => Object.keys(ids).find((name) => ids[name] === session.id));
  }

  it("senza filtri restituisce tutto, dalla piu' recente", async () => {
    assert.deepEqual(await search(anna), ["prestito", "delega", "vendita", "affitto"]);
  });

  it("cerca nel titolo e nel nome del file, senza distinguere maiuscole e minuscole", async () => {
    assert.deepEqual(await search(anna, { q: "CONTRATTO" }), ["affitto"]);
    assert.deepEqual(await search(anna, { q: "bari" }), ["affitto"]);
    assert.deepEqual(await search(anna, { q: "  auto " }), ["vendita"]);
    assert.deepEqual(await search(anna, { q: "inesistente" }), []);
  });

  it("tratta il testo cercato alla lettera, non come espressione regolare", async () => {
    assert.deepEqual(await search(anna, { q: "(usata)" }), ["vendita"]);
    assert.deepEqual(await search(anna, { q: "delega.v2" }), ["delega"]);
    assert.deepEqual(await search(anna, { q: "delegaxv2" }), []);
    assert.deepEqual(await search(anna, { q: ".*" }), []);
    assert.deepEqual(await search(anna, { q: "[" }), []);
  });

  it("filtra per gruppo di stati", async () => {
    assert.deepEqual(await search(anna, { group: "open" }), ["prestito"]);
    assert.deepEqual(await search(anna, { group: "completed" }), ["affitto"]);
    assert.deepEqual(await search(anna, { group: "revoked" }), ["vendita"]);
    assert.deepEqual(await search(anna, { group: "closed" }), ["delega"]);
  });

  it("filtra per ruolo: create da me oppure ricevute", async () => {
    assert.deepEqual(await search(anna, { role: "creator" }), ["delega", "vendita", "affitto"]);
    assert.deepEqual(await search(anna, { role: "invitee" }), ["prestito"]);
    assert.deepEqual(await search(bruno, { role: "creator" }), ["prestito"]);
  });

  it("filtra per data di creazione, estremi compresi", async () => {
    assert.deepEqual(await search(anna, { from: "2026-11-01" }), ["prestito", "delega"]);
    assert.deepEqual(await search(anna, { to: "2026-10-20" }), ["vendita", "affitto"]);
    assert.deepEqual(await search(anna, { from: "2026-10-06", to: "2026-11-01" }), ["delega", "vendita"]);
  });

  it("combina piu' filtri", async () => {
    assert.deepEqual(await search(anna, { role: "creator", group: "completed", q: "affitto" }), ["affitto"]);
    assert.deepEqual(await search(anna, { role: "invitee", group: "completed" }), []);
  });

  it("ognuno vede solo il proprio archivio, anche cercando", async () => {
    const stranger = await registerTestUserWithWallet(app);
    assert.deepEqual(await search(stranger), []);
    assert.deepEqual(await search(stranger, { q: "affitto" }), []);
  });

  it("i parametri vuoti non filtrano; quelli sbagliati danno 400", async () => {
    assert.equal((await search(anna, { q: "", group: "", role: "", from: "", to: "" })).length, 4);
    const bad = [{ group: "tutte" }, { role: "admin" }, { from: "ieri" }, { to: "2026-13-45" }, { q: "x".repeat(101) }];
    for (const query of bad) {
      const res = await request(app).get("/api/sessions").query(query).set(bearer(anna.token));
      assert.equal(res.status, 400, `doveva essere rifiutato: ${JSON.stringify(query)}`);
    }
  });
});
