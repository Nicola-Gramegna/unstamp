import { describe, expect, it } from "vitest";
import { buildMessageHash } from "./messages.js";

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
