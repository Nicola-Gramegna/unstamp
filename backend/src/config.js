// Configurazione letta dalle variabili d'ambiente, con valori predefiniti per lo sviluppo locale.
import { randomBytes } from "node:crypto";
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

  let authSecret = env.AUTH_SECRET;
  if (!authSecret) {
    authSecret = randomBytes(32).toString("hex");
    console.warn("AUTH_SECRET non impostato: uso un segreto casuale valido fino al riavvio.");
  }

  return {
    port: Number(env.API_PORT ?? 3000),
    authSecret,

    uploadDir: env.UPLOAD_DIR || path.join(import.meta.dirname, "..", "uploads"),
    maxUploadBytes: Number(env.MAX_UPLOAD_MB || 10) * 1024 * 1024,

    mongoUri: env.MONGO_URI ?? "mongodb://localhost:27017/unstamp",

    mail: {
      host: env.SMTP_HOST || "localhost",
      port: Number(env.SMTP_PORT || 1025),
      from: env.MAIL_FROM || "Unstamp <noreply@unstamp.local>",
    },
    webBaseUrl: env.WEB_BASE_URL || "http://localhost:5173",

    deadlines: {
      inviteExpiryDays: Number(env.INVITE_EXPIRY_DAYS || 7),
      reminderBeforeHours: Number(env.REMINDER_BEFORE_HOURS || 24),
      checkIntervalMs: Number(env.DEADLINE_CHECK_INTERVAL_MS || 60_000),
    },

    rpcUrl: env.RPC_URL ?? "http://localhost:8545",
    chainId: Number(env.CHAIN_ID ?? 31337),
    contractAddress,
    contractAbi: deployment?.abi ?? null,
    workerPrivateKey: env.WORKER_PRIVATE_KEY || null,

    ai: {
      apiKey: env.GEMINI_API_KEY || null,
      model: env.GEMINI_MODEL || "gemini-3.8-flash",
      fallbackModel: env.GEMINI_FALLBACK_MODEL || "gemini-3.5-flash-lite",
      maxRequestsPerMinute: Number(env.AI_MAX_REQUESTS_PER_MINUTE || 10),
    },

    worker: {
      pollIntervalMs: Number(env.WORKER_POLL_INTERVAL_MS ?? 2000),
      baseDelayMs: Number(env.WORKER_RETRY_BASE_DELAY_MS ?? 5000),
      stuckAfterMs: Number(env.WORKER_STUCK_AFTER_MS ?? 5 * 60_000),
    },
  };
}
