// Database MongoDB temporaneo per ogni file di test.
import { randomBytes } from "node:crypto";
import { connectToDatabase } from "../../src/db/mongo.js";

const MONGO_SERVER = process.env.TEST_MONGO_SERVER ?? "mongodb://localhost:27017";

export async function openTestDatabase() {
  const name = `unstamp_test_${randomBytes(6).toString("hex")}`;
  let connection;
  try {
    connection = await connectToDatabase(`${MONGO_SERVER}/${name}`);
  } catch (err) {
    throw new Error(
      `MongoDB non raggiungibile su ${MONGO_SERVER}. Avvialo con: docker compose up -d mongo`,
      { cause: err },
    );
  }
  const { client, db } = connection;
  return {
    db,
    async close() {
      await db.dropDatabase();
      await client.close();
    },
  };
}
