import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { getBytes, hexlify, sha256, Wallet } from "ethers";
import request from "supertest";
import { ACTIONS, buildMessageHash } from "../src/blockchain/messages.js";
import { createRegistryGateway } from "../src/blockchain/registryGateway.js";
import { shortAddress } from "../src/services/verificationService.js";
import { openTestApp } from "./helpers/testApp.js";
import { deployTestRegistry, TEST_CHAIN_ID, TEST_RPC_URL } from "./helpers/testChain.js";

describe("verifica pubblica di un documento", () => {
  let chain;
  let testApp;
  let app;
  let registryGateway;

  const alice = Wallet.createRandom();
  const bob = Wallet.createRandom();

  before(async () => {
    chain = await deployTestRegistry();
    registryGateway = createRegistryGateway({
      rpcUrl: TEST_RPC_URL,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
      abi: chain.abi,
    });
    testApp = await openTestApp({
      config: { chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress },
      deps: { registryGateway },
    });
    app = testApp.app;
  });

  after(async () => {
    await testApp.close();
    chain.close();
  });

  function randomDocumentHash() {
    return sha256(randomBytes(100));
  }

  async function registerOnChain(documentHash, wallets) {
    const sessionId = hexlify(randomBytes(32));
    const messageHash = buildMessageHash({
      action: ACTIONS.SIGN,
      sessionId,
      documentHash,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
    });
    const signatures = await Promise.all(wallets.map((wallet) => wallet.signMessage(getBytes(messageHash))));
    const signers = wallets.map((wallet) => wallet.address);
    const { txHash } = await registryGateway.register({ sessionId, documentHash, signers, signatures });
    return { sessionId, txHash };
  }

  it("abbrevia gli indirizzi", () => {
    assert.equal(shortAddress("0x5FbDB2315678afecb367f032d93F642f64180aa3"), "0x5FbD…0aa3");
  });

  it("trova un documento registrato, senza bisogno di login", async () => {
    const documentHash = randomDocumentHash();
    const { sessionId, txHash } = await registerOnChain(documentHash, [alice, bob]);

    const { body } = await request(app).get(`/api/verify/${documentHash}`).expect(200);

    assert.equal(body.registered, true);
    assert.equal(body.missingFromChain, false);
    assert.equal(body.documentHash, documentHash);
    assert.equal(body.contractAddress, chain.contractAddress);
    assert.equal(body.registrations.length, 1);

    const [registration] = body.registrations;
    assert.equal(registration.chainSessionId, sessionId);
    assert.equal(registration.txHash, txHash);
    assert.deepEqual(registration.signers, [shortAddress(alice.address), shortAddress(bob.address)]);
    const completedAt = Date.parse(registration.completedAt);
    assert.ok(completedAt > Date.parse("2020-01-01"));
  });

  it("accetta l'impronta scritta in maiuscolo", async () => {
    const documentHash = randomDocumentHash();
    await registerOnChain(documentHash, [alice]);
    const upper = "0x" + documentHash.slice(2).toUpperCase();
    const { body } = await request(app).get(`/api/verify/${upper}`).expect(200);
    assert.equal(body.registered, true);
  });

  it("mostra tutte le sessioni in cui lo stesso documento e' stato registrato", async () => {
    const documentHash = randomDocumentHash();
    await registerOnChain(documentHash, [alice]);
    await registerOnChain(documentHash, [bob]);
    const { body } = await request(app).get(`/api/verify/${documentHash}`).expect(200);
    assert.equal(body.registrations.length, 2);
  });

  it("un documento mai registrato (o modificato) non risulta", async () => {
    const { body } = await request(app).get(`/api/verify/${randomDocumentHash()}`).expect(200);
    assert.equal(body.registered, false);
    assert.deepEqual(body.registrations, []);
    assert.equal(body.missingFromChain, false);
  });

  it("segnala se il database ricorda una registrazione che la blockchain non ha", async () => {
    const documentHash = randomDocumentHash();
    await testApp.db.collection("sessions").insertOne({
      chainSessionId: hexlify(randomBytes(32)),
      documentHash,
      status: "registered",
      participants: [],
    });
    const { body } = await request(app).get(`/api/verify/${documentHash}`).expect(200);
    assert.equal(body.registered, false);
    assert.equal(body.missingFromChain, true);
  });

  describe("stato pubblico di una sessione (pagina del QR)", () => {
    it("mostra stato, data, impronta e firmatari abbreviati, senza login", async () => {
      const documentHash = randomDocumentHash();
      const { sessionId } = await registerOnChain(documentHash, [alice, bob]);

      const { body } = await request(app).get(`/api/verify/session/${sessionId}`).expect(200);

      assert.equal(body.registered, true);
      assert.equal(body.status, "completed");
      assert.equal(body.documentHash, documentHash);
      assert.equal(body.contractAddress, chain.contractAddress);
      assert.deepEqual(body.signers, [shortAddress(alice.address), shortAddress(bob.address)]);
      assert.ok(Date.parse(body.completedAt) > Date.parse("2020-01-01"));
      assert.ok(!JSON.stringify(body).includes(alice.address));
    });

    it("una sessione mai registrata non risulta", async () => {
      const unknown = hexlify(randomBytes(32));
      const { body } = await request(app).get(`/api/verify/session/${unknown}`).expect(200);
      assert.equal(body.registered, false);
      assert.equal(body.missingFromChain, false);
      assert.equal("documentHash" in body, false);
    });

    it("segnala se il database ricorda la sessione ma la blockchain no", async () => {
      const chainSessionId = hexlify(randomBytes(32));
      await testApp.db.collection("sessions").insertOne({
        chainSessionId,
        documentHash: randomDocumentHash(),
        status: "registered",
        participants: [],
      });
      const { body } = await request(app).get(`/api/verify/session/${chainSessionId}`).expect(200);
      assert.equal(body.registered, false);
      assert.equal(body.missingFromChain, true);
    });

    it("risponde 400 se l'id e' scritto male", async () => {
      await request(app).get("/api/verify/session/0x1234").expect(400);
      await request(app).get("/api/verify/session/ciao").expect(400);
    });
  });

  it("risponde 400 se l'impronta e' scritta male", async () => {
    await request(app).get("/api/verify/0x1234").expect(400);
    await request(app).get("/api/verify/ciao").expect(400);
  });

  it("risponde 503 se l'API e' stata avviata senza accesso alla blockchain", async () => {
    const withoutChain = await openTestApp();
    try {
      await request(withoutChain.app).get(`/api/verify/${randomDocumentHash()}`).expect(503);
    } finally {
      await withoutChain.close();
    }
  });
});
