import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { Wallet } from "ethers";
import request from "supertest";
import { bearer, openTestApp, registerTestUser } from "./helpers/testApp.js";

describe("collegamento del wallet", () => {
  let testApp;
  let app;

  before(async () => {
    testApp = await openTestApp();
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
  });

  function challenge(token, address) {
    return request(app).post("/api/wallet/challenge").set(bearer(token)).send({ address });
  }

  function link(token, address, signature) {
    return request(app).post("/api/wallet/link").set(bearer(token)).send({ address, signature });
  }

  it("collega il wallet dopo la firma del messaggio", async () => {
    const { token, user } = await registerTestUser(app);
    const wallet = Wallet.createRandom();

    const { body } = await challenge(token, wallet.address).expect(200);
    assert.match(body.message, /Unstamp/);
    assert.ok(body.message.includes(user.email));
    assert.ok(body.message.includes(wallet.address));

    const signature = await wallet.signMessage(body.message);
    const linked = await link(token, wallet.address, signature).expect(200);
    assert.equal(linked.body.user.walletAddress, wallet.address);

    const me = await request(app).get("/api/me").set(bearer(token)).expect(200);
    assert.equal(me.body.user.walletAddress, wallet.address);
  });

  it("rifiuta la firma fatta con un altro wallet", async () => {
    const { token } = await registerTestUser(app);
    const wallet = Wallet.createRandom();
    const other = Wallet.createRandom();

    const { body } = await challenge(token, wallet.address).expect(200);
    const signature = await other.signMessage(body.message);

    const res = await link(token, wallet.address, signature).expect(400);
    assert.match(res.body.error, /firma/);
  });

  it("rifiuta una firma vecchia: il codice cambia a ogni richiesta", async () => {
    const { token } = await registerTestUser(app);
    const wallet = Wallet.createRandom();

    const first = await challenge(token, wallet.address).expect(200);
    const oldSignature = await wallet.signMessage(first.body.message);
    const second = await challenge(token, wallet.address).expect(200);
    assert.notEqual(first.body.message, second.body.message);

    await link(token, wallet.address, oldSignature).expect(400);
  });

  it("rifiuta il collegamento se non e' stato chiesto il messaggio", async () => {
    const { token } = await registerTestUser(app);
    const wallet = Wallet.createRandom();
    const signature = await wallet.signMessage("un messaggio qualsiasi");
    await link(token, wallet.address, signature).expect(400);
  });

  it("lo stesso wallet non puo' essere collegato a due account", async () => {
    const wallet = Wallet.createRandom();
    for (const expectedStatus of [200, 409]) {
      const { token } = await registerTestUser(app);
      const { body } = await challenge(token, wallet.address).expect(200);
      const signature = await wallet.signMessage(body.message);
      await link(token, wallet.address, signature).expect(expectedStatus);
    }
  });

  it("un account con il wallet gia' collegato non puo' collegarne un altro", async () => {
    const { token } = await registerTestUser(app);
    const wallet = Wallet.createRandom();
    const { body } = await challenge(token, wallet.address).expect(200);
    await link(token, wallet.address, await wallet.signMessage(body.message)).expect(200);

    await challenge(token, Wallet.createRandom().address).expect(409);
  });

  it("risponde 400 per un indirizzo non valido e 401 senza login", async () => {
    const { token } = await registerTestUser(app);
    await challenge(token, "non-un-indirizzo").expect(400);
    await request(app).post("/api/wallet/challenge").send({}).expect(401);
  });
});
