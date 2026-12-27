import { describe, expect, it } from "vitest";
import { buildMessageHash, buildRevokeMessageHash, computeReasonsHash } from "./messages.js";

describe("buildMessageHash", () => {
  it("produce lo stesso valore di contratto e backend", () => {
    const hash = buildMessageHash({
      action: "SIGN",
      sessionId: "0xdd8ee8dd010701c7a0b85554b3602282076364ae5fc021a5fe4fb4f5c2ce1280",
      documentHash: "0x13af1ea7b00084eecc1f13099114ed2da86ff9bba4a3141e797057231b3eff7e",
      chainId: 31337,
      contractAddress: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    });
    expect(hash).toBe("0xa7c2b093a9e8776c6119a522865d1ad5f1371c041e147803cb827072d9aaa02e");
  });
});

describe("messaggio di revoca", () => {
  it("l'impronta dei motivi e' lo SHA-256 del testo", () => {
    expect(computeReasonsHash("Motivi di prova")).toBe(
      "0x2877255e0de330c6ca3622812792a2c871c8335671603e7ea3959563d1f8abac",
    );
  });

  it("produce lo stesso valore di contratto e backend", () => {
    const hash = buildRevokeMessageHash({
      sessionId: "0xdd8ee8dd010701c7a0b85554b3602282076364ae5fc021a5fe4fb4f5c2ce1280",
      documentHash: "0x13af1ea7b00084eecc1f13099114ed2da86ff9bba4a3141e797057231b3eff7e",
      reasonsHash: "0x2877255e0de330c6ca3622812792a2c871c8335671603e7ea3959563d1f8abac",
      chainId: 31337,
      contractAddress: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    });
    expect(hash).toBe("0x850a50598b29f17199b2eb8951a896da7e1bf9bb46b90919c11998f8d786cbdd");
  });
});
