// Costruisce l'app per i test con un database di prova e un modello finto.
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Wallet } from "ethers";
import request from "supertest";
import { createAiAdapter } from "../../src/ai/aiAdapter.js";
import { createApp } from "../../src/app.js";
import { TEST_VECTOR } from "../fixtures/testVector.js";
import { openTestDatabase } from "./testDatabase.js";

export const TEST_CONFIG = {
  chainId: TEST_VECTOR.input.chainId,
  contractAddress: TEST_VECTOR.input.contractAddress,
  authSecret: "segreto-usato-solo-nei-test",
  maxUploadBytes: 1024 * 1024,
  webBaseUrl: "http://sito.test",
  deadlines: { inviteExpiryDays: 7 },
};

export async function openTestApp(overrides = {}) {
  const testDb = await openTestDatabase();
  const uploadDir = await mkdtemp(path.join(os.tmpdir(), "unstamp-test-"));
  const config = { ...TEST_CONFIG, uploadDir, ...overrides.config };
  const aiAdapter = createAiAdapter({ apiKey: null });
  const app = await createApp({ config, db: testDb.db, aiAdapter, ...overrides.deps });
  return {
    app,
    db: testDb.db,
    config,
    async close() {
      await rm(uploadDir, { recursive: true, force: true });
      await testDb.close();
    },
  };
}

let counter = 0;
export async function registerTestUser(app, fields = {}) {
  counter += 1;
  const res = await request(app)
    .post("/api/auth/register")
    .send({
      email: `utente${counter}@esempio.test`,
      password: "password-di-prova",
      name: `Utente ${counter}`,
      profileType: "user",
      ...fields,
    })
    .expect(201);
  return res.body;
}

export async function registerTestUserWithWallet(app, fields = {}) {
  const { token } = await registerTestUser(app, fields);
  const wallet = Wallet.createRandom();
  const challenge = await request(app)
    .post("/api/wallet/challenge")
    .set(bearer(token))
    .send({ address: wallet.address })
    .expect(200);
  const linked = await request(app)
    .post("/api/wallet/link")
    .set(bearer(token))
    .send({ address: wallet.address, signature: await wallet.signMessage(challenge.body.message) })
    .expect(200);
  return { token, user: linked.body.user, wallet };
}

export function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}
