import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { getBytes, Wallet } from "ethers";
import {
  buildMessageHash,
  buildRevokeMessageHash,
  computeReasonsHash,
  recoverSigner,
} from "../src/blockchain/messages.js";
import { REVOKE_TEST_VECTOR, TEST_VECTOR } from "./fixtures/testVector.js";

describe("buildMessageHash", () => {
  it("produce il valore atteso del vettore di prova (lo stesso del contratto)", () => {
    assert.equal(buildMessageHash(TEST_VECTOR.input), TEST_VECTOR.expectedMessageHash);
  });

  const changes = {
    action: "REVOKE",
    sessionId: "0x" + "11".repeat(32),
    documentHash: "0x" + "22".repeat(32),
    chainId: 11155111,
    contractAddress: "0x" + "33".repeat(20),
  };
  for (const [field, value] of Object.entries(changes)) {
    it(`cambia se cambia ${field}`, () => {
      const hash = buildMessageHash({ ...TEST_VECTOR.input, [field]: value });
      assert.notEqual(hash, TEST_VECTOR.expectedMessageHash);
    });
  }
});

describe("recoverSigner", () => {
  const wallet = Wallet.createRandom();
  const messageHash = TEST_VECTOR.expectedMessageHash;

  it("ricava l'indirizzo di chi ha firmato i 32 byte", async () => {
    const signature = await wallet.signMessage(getBytes(messageHash));
    assert.equal(recoverSigner(messageHash, signature), wallet.address);
  });

  it("ricava un indirizzo diverso se e' stata firmata la stringa esadecimale", async () => {
    const signature = await wallet.signMessage(messageHash);
    assert.notEqual(recoverSigner(messageHash, signature), wallet.address);
  });
});

describe("messaggio di revoca", () => {
  it("l'impronta dei motivi e' lo SHA-256 del testo", () => {
    assert.equal(computeReasonsHash(REVOKE_TEST_VECTOR.reasons), REVOKE_TEST_VECTOR.expectedReasonsHash);
    assert.notEqual(computeReasonsHash("Motivi di prova."), REVOKE_TEST_VECTOR.expectedReasonsHash);
  });

  it("produce il valore atteso del vettore di prova (lo stesso del contratto)", () => {
    assert.equal(buildRevokeMessageHash(REVOKE_TEST_VECTOR.input), REVOKE_TEST_VECTOR.expectedMessageHash);
  });

  it("e' diverso dal messaggio di approvazione e cambia con i motivi", () => {
    assert.notEqual(buildRevokeMessageHash(REVOKE_TEST_VECTOR.input), TEST_VECTOR.expectedMessageHash);
    const otherReasons = { ...REVOKE_TEST_VECTOR.input, reasonsHash: computeReasonsHash("altri motivi") };
    assert.notEqual(buildRevokeMessageHash(otherReasons), REVOKE_TEST_VECTOR.expectedMessageHash);
  });
});
