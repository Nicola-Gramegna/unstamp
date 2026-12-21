import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { after, before, describe, it } from "node:test";
import { getBytes, hexlify, sha256, Wallet } from "ethers";
import { ACTIONS, buildMessageHash } from "../src/blockchain/messages.js";
import {
  ContractRejectedError,
  createRegistryGateway,
  RECORD_STATUS,
} from "../src/blockchain/registryGateway.js";
import { createJobRepository, JOB_STATUS } from "../src/repositories/jobRepository.js";
import { createRegisterSessionHandler, REGISTER_SESSION } from "../src/worker/handlers/registerSession.js";
import { createJobRunner, PermanentJobError } from "../src/worker/jobRunner.js";
import { deployTestRegistry, TEST_CHAIN_ID, TEST_RPC_URL } from "./helpers/testChain.js";
import { openTestDatabase } from "./helpers/testDatabase.js";

describe("registrazione di una sessione sulla blockchain", () => {
  let testDb;
  let chain;
  let registryGateway;
  let handler;
  let jobRepository;

  const alice = Wallet.createRandom();
  const bob = Wallet.createRandom();

  before(async () => {
    testDb = await openTestDatabase();
    chain = await deployTestRegistry();
    registryGateway = createRegistryGateway({
      rpcUrl: TEST_RPC_URL,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
      abi: chain.abi,
    });
    handler = createRegisterSessionHandler({
      registryGateway,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
    });
    jobRepository = createJobRepository({ db: testDb.db });
  });

  after(async () => {
    await testDb.close();
    chain.close();
  });

  async function signedSession(wallets, { contractAddress = chain.contractAddress } = {}) {
    const sessionId = hexlify(randomBytes(32));
    const documentHash = sha256(randomBytes(100));
    const messageHash = buildMessageHash({
      action: ACTIONS.SIGN,
      sessionId,
      documentHash,
      chainId: TEST_CHAIN_ID,
      contractAddress,
    });
    const signatures = await Promise.all(wallets.map((wallet) => wallet.signMessage(getBytes(messageHash))));
    return { sessionId, documentHash, signers: wallets.map((wallet) => wallet.address), signatures };
  }

  it("registra la sessione e la si puo' rileggere dal contratto", async () => {
    const session = await signedSession([alice, bob]);

    const result = await handler(session);

    assert.match(result.txHash, /^0x[0-9a-f]{64}$/);
    assert.ok(result.blockNumber > 0);
    const record = await registryGateway.getRecord(session.sessionId);
    assert.equal(record.status, RECORD_STATUS.COMPLETED);
    assert.equal(record.documentHash, session.documentHash);
    assert.deepEqual(record.signers, [alice.address, bob.address]);
    assert.equal(result.completedAt, record.completedAt);
  });

  it("se la sessione e' gia' registrata non invia una seconda transazione", async () => {
    const session = await signedSession([alice]);
    await handler(session);

    const second = await handler(session);

    assert.equal(second.alreadyRegistered, true);
    assert.equal(second.txHash, undefined);
  });

  it("una sessione mai registrata ha stato NONE", async () => {
    const record = await registryGateway.getRecord(hexlify(randomBytes(32)));
    assert.equal(record.status, RECORD_STATUS.NONE);
    assert.deepEqual(record.signers, []);
  });

  it("una firma sbagliata viene fermata prima di arrivare al contratto", async () => {
    const session = await signedSession([alice, bob]);
    session.signers[1] = Wallet.createRandom().address;

    await assert.rejects(handler(session), (err) => {
      assert.ok(err instanceof PermanentJobError);
      assert.match(err.message, /firma numero 2/);
      return true;
    });
    const record = await registryGateway.getRecord(session.sessionId);
    assert.equal(record.status, RECORD_STATUS.NONE);
  });

  it("anche il contratto rifiuta una firma sbagliata, e l'errore ne riporta il motivo", async () => {
    const session = await signedSession([alice]);
    session.signers[0] = bob.address;

    await assert.rejects(registryGateway.register(session), (err) => {
      assert.ok(err instanceof ContractRejectedError);
      assert.equal(err.reason, "InvalidSignature");
      return true;
    });
  });

  it("se il nodo non e' raggiungibile l'errore e' temporaneo (si riprovera')", async () => {
    const offlineGateway = createRegistryGateway({
      rpcUrl: "http://localhost:8599",
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
      abi: chain.abi,
    });
    const offlineHandler = createRegisterSessionHandler({
      registryGateway: offlineGateway,
      chainId: TEST_CHAIN_ID,
      contractAddress: chain.contractAddress,
    });
    const session = await signedSession([alice]);

    await assert.rejects(offlineHandler(session), (err) => {
      assert.ok(!(err instanceof PermanentJobError));
      return true;
    });
  });

  it("percorso completo: lavoro in coda -> worker -> blockchain -> lavoro fatto", async () => {
    const session = await signedSession([alice, bob]);
    const job = await jobRepository.enqueue({ type: REGISTER_SESSION, payload: session });
    const runner = createJobRunner({ jobRepository, handlers: { [REGISTER_SESSION]: handler } });
    const done = [];
    runner.events.on("job:done", (event) => done.push(event));

    assert.equal(await runner.runOnce(), true);

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.DONE);
    assert.match(saved.result.txHash, /^0x[0-9a-f]{64}$/);
    assert.equal(done.length, 1);
    const record = await registryGateway.getRecord(session.sessionId);
    assert.equal(record.status, RECORD_STATUS.COMPLETED);
  });

  it("percorso completo con firma sbagliata: il lavoro fallisce subito", async () => {
    const session = await signedSession([alice], { contractAddress: Wallet.createRandom().address });
    const job = await jobRepository.enqueue({ type: REGISTER_SESSION, payload: session });
    const runner = createJobRunner({ jobRepository, handlers: { [REGISTER_SESSION]: handler } });

    await runner.runOnce();

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.FAILED);
    assert.equal(saved.attempts, 1);
  });
});
