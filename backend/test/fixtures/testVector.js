// Vettore di prova condiviso da contratto, back end e client web.
export const TEST_VECTOR = {
  input: {
    action: "SIGN",
    sessionId: "0xdd8ee8dd010701c7a0b85554b3602282076364ae5fc021a5fe4fb4f5c2ce1280",
    documentHash: "0x13af1ea7b00084eecc1f13099114ed2da86ff9bba4a3141e797057231b3eff7e",
    chainId: 31337,
    contractAddress: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
  },
  expectedMessageHash: "0xa7c2b093a9e8776c6119a522865d1ad5f1371c041e147803cb827072d9aaa02e",
};

export const REVOKE_TEST_VECTOR = {
  reasons: "Motivi di prova",
  expectedReasonsHash: "0x2877255e0de330c6ca3622812792a2c871c8335671603e7ea3959563d1f8abac",
  input: {
    sessionId: TEST_VECTOR.input.sessionId,
    documentHash: TEST_VECTOR.input.documentHash,
    reasonsHash: "0x2877255e0de330c6ca3622812792a2c871c8335671603e7ea3959563d1f8abac",
    chainId: TEST_VECTOR.input.chainId,
    contractAddress: TEST_VECTOR.input.contractAddress,
  },
  expectedMessageHash: "0x850a50598b29f17199b2eb8951a896da7e1bf9bb46b90919c11998f8d786cbdd",
};
