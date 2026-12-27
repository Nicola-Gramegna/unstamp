// Punto di avvio del worker: esegue i lavori della coda e controlla le scadenze.
import { setTimeout as sleep } from "node:timers/promises";
import { createAiAdapter } from "./ai/aiAdapter.js";
import { createRegistryGateway } from "./blockchain/registryGateway.js";
import { loadConfig } from "./config.js";
import { connectToDatabase } from "./db/mongo.js";
import { attachEventLogger } from "./events/eventLogger.js";
import { attachNotifier } from "./events/notifier.js";
import { createSessionEventBus } from "./events/sessionEvents.js";
import { createMailer } from "./mail/mailer.js";
import { createEventRepository } from "./repositories/eventRepository.js";
import { createJobRepository } from "./repositories/jobRepository.js";
import { createNotificationRepository } from "./repositories/notificationRepository.js";
import { createSessionRepository } from "./repositories/sessionRepository.js";
import { createFileStore } from "./storage/fileStore.js";
import { createRegisterSessionHandler, REGISTER_SESSION } from "./worker/handlers/registerSession.js";
import { createRevokeSessionHandler, REVOKE_SESSION } from "./worker/handlers/revokeSession.js";
import { createSendEmailHandler, SEND_EMAIL } from "./worker/handlers/sendEmail.js";
import { createDeadlineScheduler } from "./worker/deadlineScheduler.js";
import { attachFinalizationTrigger } from "./worker/finalizationTrigger.js";
import { createFinalizeRevocationHandler, FINALIZE_REVOCATION } from "./worker/handlers/finalizeRevocation.js";
import { createFinalizeSessionHandler, FINALIZE_SESSION } from "./worker/handlers/finalizeSession.js";
import { createJobRunner } from "./worker/jobRunner.js";
import { attachSessionUpdater } from "./worker/sessionUpdater.js";

const config = loadConfig();
if (!config.contractAbi) {
  throw new Error("ABI del contratto mancante: esegui il deploy (npm run deploy:localhost in blockchain/)");
}
if (!config.workerPrivateKey && config.chainId !== 31337) {
  throw new Error("WORKER_PRIVATE_KEY e' obbligatoria fuori dalla rete locale di prova");
}

const { client, db } = await connectToDatabase(config.mongoUri);
const jobRepository = createJobRepository({ db });
await jobRepository.ensureIndexes();
const sessionRepository = createSessionRepository({ db });
await sessionRepository.ensureIndexes();

const registryGateway = createRegistryGateway({
  rpcUrl: config.rpcUrl,
  chainId: config.chainId,
  contractAddress: config.contractAddress,
  abi: config.contractAbi,
  privateKey: config.workerPrivateKey,
});

const mailer = createMailer(config.mail);

const eventRepository = createEventRepository({ db });
await eventRepository.ensureIndexes();
const notificationRepository = createNotificationRepository({ db });
await notificationRepository.ensureIndexes();
const eventBus = createSessionEventBus();
attachEventLogger({ bus: eventBus, eventRepository });
attachNotifier({ bus: eventBus, notificationRepository });
attachFinalizationTrigger({ bus: eventBus, jobRepository });

const fileStore = createFileStore({ directory: config.uploadDir });
const aiAdapter = createAiAdapter(config.ai);

const runner = createJobRunner({
  jobRepository,
  baseDelayMs: config.worker.baseDelayMs,
  handlers: {
    [REGISTER_SESSION]: createRegisterSessionHandler({
      registryGateway,
      chainId: config.chainId,
      contractAddress: config.contractAddress,
    }),
    [REVOKE_SESSION]: createRevokeSessionHandler({
      registryGateway,
      chainId: config.chainId,
      contractAddress: config.contractAddress,
    }),
    [SEND_EMAIL]: createSendEmailHandler({ mailer }),
    [FINALIZE_REVOCATION]: createFinalizeRevocationHandler({
      sessionRepository,
      eventRepository,
      fileStore,
      aiAdapter,
      mailer,
      eventBus,
      webBaseUrl: config.webBaseUrl,
    }),
    [FINALIZE_SESSION]: createFinalizeSessionHandler({
      sessionRepository,
      eventRepository,
      fileStore,
      aiAdapter,
      mailer,
      eventBus,
      webBaseUrl: config.webBaseUrl,
    }),
  },
});

attachSessionUpdater({ events: runner.events, sessionRepository, eventBus });
runner.events.on("job:done", ({ job }) => {
  if (job.type === SEND_EMAIL) {
    jobRepository
      .eraseEmailContent(job._id)
      .catch((err) => console.error("[worker] testo dell'e-mail non cancellato:", err.message));
  }
});
runner.events.on("job:done", ({ job }) => console.log(`[worker] lavoro ${job._id} (${job.type}) completato`));
runner.events.on("job:retry", ({ job, error, nextAttemptAt }) =>
  console.warn(
    `[worker] lavoro ${job._id} fallito (tentativo ${job.attempts}/${job.maxAttempts}): ${error}. ` +
      `Nuovo tentativo dalle ${nextAttemptAt.toISOString()}`,
  ),
);
runner.events.on("job:failed", ({ job, error }) =>
  console.error(`[worker] lavoro ${job._id} fallito definitivamente: ${error}`),
);

const deadlineScheduler = createDeadlineScheduler({
  sessionRepository,
  jobRepository,
  fileStore,
  eventBus,
  reminderBeforeMs: config.deadlines.reminderBeforeHours * 60 * 60 * 1000,
  webBaseUrl: config.webBaseUrl,
});

let running = true;
function stop() {
  console.log("[worker] arresto richiesto, termino il lavoro in corso...");
  running = false;
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

console.log(`[worker] avviato. Rete ${config.chainId}, contratto ${config.contractAddress}`);

let lastStuckCheck = 0;
let lastDeadlineCheck = 0;
while (running) {
  try {
    if (Date.now() - lastDeadlineCheck > config.deadlines.checkIntervalMs) {
      const { expired, reminded } = await deadlineScheduler.runOnce();
      if (expired > 0) console.log(`[worker] chiuse ${expired} sessioni scadute`);
      if (reminded > 0) console.log(`[worker] promemoria per ${reminded} sessioni`);
      lastDeadlineCheck = Date.now();
    }

    if (Date.now() - lastStuckCheck > config.worker.stuckAfterMs) {
      const released = await jobRepository.releaseStuck(new Date(Date.now() - config.worker.stuckAfterMs));
      if (released > 0) console.warn(`[worker] rimessi in coda ${released} lavori interrotti`);
      lastStuckCheck = Date.now();
    }

    const worked = await runner.runOnce();
    if (!worked) await sleep(config.worker.pollIntervalMs);
  } catch (err) {
    console.error("[worker] errore nel ciclo principale:", err.message);
    await sleep(config.worker.pollIntervalMs);
  }
}

mailer.close();
await client.close();
console.log("[worker] fermato.");
