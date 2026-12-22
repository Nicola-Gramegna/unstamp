// Costruisce l'app per i test con un database di prova e un modello finto.
import request from "supertest";
import { createApp } from "../../src/app.js";
import { TEST_VECTOR } from "../fixtures/testVector.js";
import { openTestDatabase } from "./testDatabase.js";

export const TEST_CONFIG = {
  chainId: TEST_VECTOR.input.chainId,
  contractAddress: TEST_VECTOR.input.contractAddress,
  authSecret: "segreto-usato-solo-nei-test",
};

export async function openTestApp(overrides = {}) {
  const testDb = await openTestDatabase();
  const config = { ...TEST_CONFIG, ...overrides.config };
  const app = await createApp({ config, db: testDb.db, ...overrides.deps });
  return { app, db: testDb.db, config, close: () => testDb.close() };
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

export function bearer(token) {
  return { Authorization: `Bearer ${token}` };
}
