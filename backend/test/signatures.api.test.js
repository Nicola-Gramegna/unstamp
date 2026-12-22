import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { getBytes, Wallet } from "ethers";
import request from "supertest";
import { TEST_VECTOR } from "./fixtures/testVector.js";
import { openTestApp } from "./helpers/testApp.js";

const { sessionId, documentHash, chainId, contractAddress } = TEST_VECTOR.input;
let testApp;
let app;
before(async () => {
  testApp = await openTestApp();
  app = testApp.app;
});
after(async () => {
  await testApp.close();
});

const alice = Wallet.createRandom();
const bob = Wallet.createRandom();

function sign(wallet, messageHash) {
  return wallet.signMessage(getBytes(messageHash));
}

describe("GET /api/health e /api/config", () => {
  it("risponde che l'API e' accesa", async () => {
    const res = await request(app).get("/api/health").expect(200);
    assert.deepEqual(res.body, { status: "ok" });
  });

  it("restituisce rete e contratto", async () => {
    const res = await request(app).get("/api/config").expect(200);
    assert.deepEqual(res.body, { chainId, contractAddress });
  });

  it("risponde 404 per un indirizzo inesistente", async () => {
    await request(app).get("/api/non-esiste").expect(404);
  });
});

describe("GET /api/signatures/message", () => {
  it("restituisce il messaggio da firmare", async () => {
    const res = await request(app)
      .get("/api/signatures/message")
      .query({ sessionId, documentHash })
      .expect(200);
    assert.equal(res.body.messageHash, TEST_VECTOR.expectedMessageHash);
  });

  it("risponde 400 se sessionId non e' di 32 byte", async () => {
    const res = await request(app)
      .get("/api/signatures/message")
      .query({ sessionId: "0x1234", documentHash })
      .expect(400);
    assert.match(res.body.error, /sessionId/);
  });
});

describe("POST /api/signatures/verify", () => {
  function verify(body) {
    return request(app).post("/api/signatures/verify").send(body);
  }

  it("accetta una firma valida", async () => {
    const signature = await sign(alice, TEST_VECTOR.expectedMessageHash);
    const res = await verify({ sessionId, documentHash, address: alice.address, signature }).expect(200);
    assert.equal(res.body.valid, true);
    assert.equal(res.body.recovered, alice.address);
  });

  it("accetta l'indirizzo anche scritto tutto in minuscolo", async () => {
    const signature = await sign(alice, TEST_VECTOR.expectedMessageHash);
    const address = alice.address.toLowerCase();
    const res = await verify({ sessionId, documentHash, address, signature }).expect(200);
    assert.equal(res.body.valid, true);
  });

  it("rifiuta la firma di un altro account", async () => {
    const signature = await sign(bob, TEST_VECTOR.expectedMessageHash);
    const res = await verify({ sessionId, documentHash, address: alice.address, signature }).expect(200);
    assert.equal(res.body.valid, false);
    assert.equal(res.body.recovered, bob.address);
  });

  it("rifiuta una firma fatta per un altro documento", async () => {
    const signature = await sign(alice, TEST_VECTOR.expectedMessageHash);
    const otherDocument = "0x" + "ab".repeat(32);
    const res = await verify({
      sessionId,
      documentHash: otherDocument,
      address: alice.address,
      signature,
    }).expect(200);
    assert.equal(res.body.valid, false);
  });

  it("rifiuta se e' stata firmata la stringa esadecimale invece dei 32 byte", async () => {
    const signature = await alice.signMessage(TEST_VECTOR.expectedMessageHash);
    const res = await verify({ sessionId, documentHash, address: alice.address, signature }).expect(200);
    assert.equal(res.body.valid, false);
  });

  it("risponde valid:false per una firma lunga 65 byte ma senza senso", async () => {
    const signature = "0x" + "00".repeat(65);
    const res = await verify({ sessionId, documentHash, address: alice.address, signature }).expect(200);
    assert.equal(res.body.valid, false);
  });

  it("risponde 400 se l'indirizzo non e' valido", async () => {
    const signature = await sign(alice, TEST_VECTOR.expectedMessageHash);
    const res = await verify({ sessionId, documentHash, address: "ciao", signature }).expect(400);
    assert.match(res.body.error, /address/);
  });

  it("risponde 400 se la firma ha la lunghezza sbagliata", async () => {
    const res = await verify({ sessionId, documentHash, address: alice.address, signature: "0x12" }).expect(400);
    assert.match(res.body.error, /signature/);
  });

  it("risponde 400 se il corpo e' vuoto o non e' JSON", async () => {
    await verify({}).expect(400);
    await request(app)
      .post("/api/signatures/verify")
      .set("Content-Type", "application/json")
      .send("{non json")
      .expect(400);
  });
});
