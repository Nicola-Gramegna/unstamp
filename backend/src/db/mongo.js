// Connessione a MongoDB, condivisa da API e worker.
import { MongoClient } from "mongodb";

export async function connectToDatabase(mongoUri) {
  const client = new MongoClient(mongoUri, {
    serverSelectionTimeoutMS: 5000,
  });
  await client.connect();
  return { client, db: client.db() };
}
