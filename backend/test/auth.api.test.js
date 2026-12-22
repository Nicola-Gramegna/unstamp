import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import request from "supertest";
import { bearer, openTestApp, registerTestUser } from "./helpers/testApp.js";

describe("account: registrazione e login", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  const validUser = {
    email: "Mario.Rossi@Esempio.test",
    password: "password-sicura",
    name: "Mario Rossi",
    profileType: "professional",
  };

  it("registra un utente e restituisce token e dati pubblici", async () => {
    const res = await request(app).post("/api/auth/register").send(validUser).expect(201);

    assert.ok(res.body.token);
    assert.equal(res.body.user.email, "mario.rossi@esempio.test");
    assert.equal(res.body.user.name, "Mario Rossi");
    assert.equal(res.body.user.profileType, "professional");
    assert.equal(res.body.user.walletAddress, null);
    assert.equal(res.body.user.verified, false);
  });

  it("non restituisce mai la password, e nel database c'e' solo l'hash", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: validUser.email, password: validUser.password })
      .expect(200);
    assert.ok(!JSON.stringify(res.body).includes("password"));

    const saved = await testApp.db.collection("users").findOne({ email: "mario.rossi@esempio.test" });
    assert.notEqual(saved.passwordHash, validUser.password);
    assert.match(saved.passwordHash, /^\$2[aby]\$/);
  });

  it("rifiuta una seconda registrazione con la stessa e-mail (anche con maiuscole diverse)", async () => {
    const res = await request(app)
      .post("/api/auth/register")
      .send({ ...validUser, email: "MARIO.ROSSI@esempio.test" })
      .expect(409);
    assert.match(res.body.error, /gia'/);
  });

  for (const [caso, campi, atteso] of [
    ["e-mail non valida", { email: "non-una-email" }, /e-mail/],
    ["password troppo corta", { password: "corta" }, /password/],
    ["nome mancante", { name: "  " }, /nome/],
    ["tipo di profilo sconosciuto", { profileType: "re" }, /profilo/],
  ]) {
    it(`rifiuta la registrazione con ${caso}`, async () => {
      const res = await request(app)
        .post("/api/auth/register")
        .send({ ...validUser, email: "altro@esempio.test", ...campi })
        .expect(400);
      assert.match(res.body.error, atteso);
    });
  }

  it("fa il login con e-mail e password corrette", async () => {
    const res = await request(app)
      .post("/api/auth/login")
      .send({ email: "mario.rossi@esempio.test", password: validUser.password })
      .expect(200);
    assert.ok(res.body.token);
    assert.equal(res.body.user.name, "Mario Rossi");
  });

  it("rifiuta il login con password sbagliata o e-mail sconosciuta, con lo stesso messaggio", async () => {
    const wrongPassword = await request(app)
      .post("/api/auth/login")
      .send({ email: validUser.email, password: "sbagliata-123" })
      .expect(401);
    const unknownEmail = await request(app)
      .post("/api/auth/login")
      .send({ email: "nessuno@esempio.test", password: validUser.password })
      .expect(401);
    assert.equal(wrongPassword.body.error, unknownEmail.body.error);
  });

  it("GET /api/me restituisce l'utente del token", async () => {
    const { token, user } = await registerTestUser(app);
    const res = await request(app).get("/api/me").set(bearer(token)).expect(200);
    assert.deepEqual(res.body.user, user);
  });

  it("GET /api/me risponde 401 senza token o con un token falso", async () => {
    await request(app).get("/api/me").expect(401);
    await request(app).get("/api/me").set(bearer("token-inventato")).expect(401);
  });
});
