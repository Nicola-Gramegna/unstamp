// Punto di avvio del server API.
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { connectToDatabase } from "./db/mongo.js";

const config = loadConfig();
const { db } = await connectToDatabase(config.mongoUri);
const app = await createApp({ config, db });

app.listen(config.port, () => {
  console.log(`API di Unstamp in ascolto su http://localhost:${config.port}`);
  console.log(`Rete ${config.chainId}, contratto ${config.contractAddress}`);
});
