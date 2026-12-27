// Punto di avvio del server API.
import { createAiAdapter } from "./ai/aiAdapter.js";
import { createApp } from "./app.js";
import { createRegistryGateway } from "./blockchain/registryGateway.js";
import { loadConfig } from "./config.js";
import { connectToDatabase } from "./db/mongo.js";

const config = loadConfig();
const { db } = await connectToDatabase(config.mongoUri);

let registryGateway = null;
if (config.contractAbi) {
  registryGateway = createRegistryGateway({
    rpcUrl: config.rpcUrl,
    chainId: config.chainId,
    contractAddress: config.contractAddress,
    abi: config.contractAbi,
  });
} else {
  console.warn("ABI del contratto mancante: la verifica pubblica non sara' disponibile.");
}

const aiAdapter = createAiAdapter(config.ai);
if (!aiAdapter.isRealModeAvailable()) {
  console.warn("GEMINI_API_KEY non impostata: l'intelligenza artificiale risponde in modalita' finta.");
}

const app = await createApp({ config, db, aiAdapter, registryGateway });

app.listen(config.port, () => {
  console.log(`API di Unstamp in ascolto su http://localhost:${config.port}`);
  console.log(`Rete ${config.chainId}, contratto ${config.contractAddress}`);
});
