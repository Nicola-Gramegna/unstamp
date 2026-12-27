import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { getBytes, hexlify, sha256, Wallet } from "ethers";
import request from "supertest";
import {
  ACTIONS,
  buildMessageHash,
  buildRevokeMessageHash,
  computeReasonsHash,
} from "../src/blockchain/messages.js";
import { createRegistryGateway, RECORD_STATUS } from "../src/blockchain/registryGateway.js";
import { createRegisterSessionHandler } from "../src/worker/handlers/registerSession.js";
import { createRevokeSessionHandler } from "../src/worker/handlers/revokeSession.js";
import { PermanentJobError } from "../src/worker/jobRunner.js";
import { openTestApp } from "./helpers/testApp.js";
import { deployTestRegistry, TEST_CHAIN_ID, TEST_RPC_URL } from "./helpers/testChain.js";

describe("revoca di una sessione sulla blockchain", () => {
  let chain;
  let testApp;
  let registryGateway;
  let revokeHandler;
  let registerHandler;

  const alice = Wallet.createRandom();
  const bob = Wallet.createRandom();
  const reasonsHash = computeReasonsHash("Il documento conteneva un errore (motivo inventato)");

  before(async () => {
    chain = await deployTestRegistry();
    registryGateway = createRegistryGateway({
      rpcUrl: TEST_RPC_URL,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
      abi: chain.abi,
    });
    const settings = { registryGateway, chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress };
    revokeHandler = createRevokeSessionHandler(settings);
    registerHandler = createRegisterSessionHandler(settings);
    testApp = await openTestApp({
      config: { chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress },
      deps: { registryGateway },
    });
  });

  after(async () => {
    await testApp.close();
    chain.close();
  });

  function newSession() {
    return { sessionId: hexlify(randomBytes(32)), documentHash: sha256(randomBytes(100)) };
  }

  const settings = () => ({ chainId: TEST_CHAIN_ID, contractAddress: chain.contractAddress });

  function approvals(session, wallets) {
    const hash = buildMessageHash({ action: ACTIONS.SIGN, ...session, ...settings() });
    return Promise.all(wallets.map((wallet) => wallet.signMessage(getBytes(hash))));
  }

  function revocations(session, wallets, usedReasonsHash = reasonsHash) {
    const hash = buildRevokeMessageHash({ ...session, reasonsHash: usedReasonsHash, ...settings() });
    return Promise.all(wallets.map((wallet) => wallet.signMessage(getBytes(hash))));
  }

  async function registerCompleted(session, wallets) {
    await registerHandler({
      ...session,
      signers: wallets.map((wallet) => wallet.address),
      signatures: await approvals(session, wallets),
    });
  }

  async function revokePayload(session, wallets) {
    return {
      ...session,
      reasonsHash,
      signers: wallets.map((wallet) => wallet.address),
      signatures: await revocations(session, wallets),
    };
  }

  it("revoca una sessione completata", async () => {
    const session = newSession();
    await registerCompleted(session, [alice, bob]);

    const result = await revokeHandler(await revokePayload(session, [alice, bob]));

    assert.match(result.txHash, /^0x[0-9a-f]{64}$/);
    assert.ok(result.revokedAt > 0);
    const record = await registryGateway.getRecord(session.sessionId);
    assert.equal(record.status, RECORD_STATUS.REVOKED);
    assert.equal(record.reasonsHash, reasonsHash);
    assert.ok(record.completedAt > 0);
  });

  it("revoca una sessione mai registrata (non avevano firmato tutti)", async () => {
    const session = newSession();

    await revokeHandler(await revokePayload(session, [alice]));

    const record = await registryGateway.getRecord(session.sessionId);
    assert.equal(record.status, RECORD_STATUS.REVOKED);
    assert.equal(record.completedAt, 0);
    assert.deepEqual(record.signers, [alice.address]);
  });

  it("una firma di approvazione non vale come firma di revoca", async () => {
    const session = newSession();
    const payload = {
      ...session,
      reasonsHash,
      signers: [alice.address],
      signatures: await approvals(session, [alice]),
    };
    await assert.rejects(() => revokeHandler(payload), PermanentJobError);
    assert.equal((await registryGateway.getRecord(session.sessionId)).status, RECORD_STATUS.NONE);
  });

  it("il contratto rifiuta la revoca se non firmano tutti i firmatari registrati", async () => {
    const session = newSession();
    await registerCompleted(session, [alice, bob]);

    await assert.rejects(
      async () => revokeHandler(await revokePayload(session, [alice])),
      (err) => err instanceof PermanentJobError && /SignersMismatch/.test(err.message),
    );
    assert.equal((await registryGateway.getRecord(session.sessionId)).status, RECORD_STATUS.COMPLETED);
  });

  it("eseguito due volte non invia una seconda transazione", async () => {
    const session = newSession();
    const payload = await revokePayload(session, [alice]);
    await revokeHandler(payload);
    const second = await revokeHandler(payload);
    assert.equal(second.alreadyRevoked, true);
  });

  it("una sessione revocata non si puo' piu' registrare", async () => {
    const session = newSession();
    await revokeHandler(await revokePayload(session, [alice]));
    await assert.rejects(() => registerCompleted(session, [alice]), PermanentJobError);
  });

  it("rifiuta i dati scritti male", async () => {
    const session = newSession();
    const good = await revokePayload(session, [alice]);
    await assert.rejects(() => revokeHandler({ ...good, reasonsHash: "0x12" }), PermanentJobError);
    await assert.rejects(() => revokeHandler({ ...good, signers: [] }), PermanentJobError);
    await assert.rejects(() => revokeHandler({ ...good, signatures: [] }), PermanentJobError);
  });

  describe("la verifica pubblica mostra la revoca", () => {
    it("per impronta: la sessione completata e poi revocata risulta revocata", async () => {
      const session = newSession();
      await registerCompleted(session, [alice, bob]);
      await revokeHandler(await revokePayload(session, [alice, bob]));

      const { body } = await request(testApp.app).get(`/api/verify/${session.documentHash}`).expect(200);
      assert.equal(body.registrations.length, 1);
      const [registration] = body.registrations;
      assert.equal(registration.status, "revoked");
      assert.equal(registration.reasonsHash, reasonsHash);
      assert.ok(registration.txHash);
      assert.ok(registration.revokeTxHash);
      assert.ok(Date.parse(registration.revokedAt) >= Date.parse(registration.completedAt));
    });

    it("per impronta: si trova anche la sessione revocata senza essere mai stata completata", async () => {
      const session = newSession();
      await revokeHandler(await revokePayload(session, [alice]));

      const { body } = await request(testApp.app).get(`/api/verify/${session.documentHash}`).expect(200);
      const [registration] = body.registrations;
      assert.equal(registration.status, "revoked");
      assert.equal(registration.completedAt, null);
      assert.equal(registration.txHash, null);
    });

    it("per id della sessione (pagina del QR)", async () => {
      const session = newSession();
      await registerCompleted(session, [alice]);
      const before = await request(testApp.app).get(`/api/verify/session/${session.sessionId}`).expect(200);
      assert.equal(before.body.status, "completed");
      assert.equal(before.body.revokedAt, null);
      assert.equal(before.body.reasonsHash, null);

      await revokeHandler(await revokePayload(session, [alice]));

      const after = await request(testApp.app).get(`/api/verify/session/${session.sessionId}`).expect(200);
      assert.equal(after.body.status, "revoked");
      assert.equal(after.body.reasonsHash, reasonsHash);
      assert.ok(!JSON.stringify(after.body).includes("errore"));
    });
  });
});
