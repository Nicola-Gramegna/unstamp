// Configurazione letta dalle variabili d'ambiente, con valori predefiniti per lo sviluppo locale.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const DEFAULT_DEPLOYMENT_FILE = path.join(
  import.meta.dirname,
  "..",
  "..",
  "blockchain",
  "deployments",
  "localhost.json",
);

function readDeployment(file) {
  if (!existsSync(file)) return null;
  return JSON.parse(readFileSync(file, "utf8"));
}

export function loadConfig(env = process.env) {
  const deployment = readDeployment(env.DEPLOYMENT_FILE ?? DEFAULT_DEPLOYMENT_FILE);

  const contractAddress = env.CONTRACT_ADDRESS || deployment?.address;
  if (!contractAddress) {
    throw new Error(
      "Indirizzo del contratto mancante: esegui il deploy (npm run deploy:localhost in blockchain/) " +
        "oppure imposta CONTRACT_ADDRESS nel file .env",
    );
  }

  return {
    port: Number(env.API_PORT ?? 3000),
    chainId: Number(env.CHAIN_ID ?? 31337),
    contractAddress,
  };
}
