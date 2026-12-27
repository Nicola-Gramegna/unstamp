// Costruisce l'applicazione Express a livelli (rotte/controller, servizi, repository) senza avviarla.
import express from "express";
import multer from "multer";
import { createTokenService } from "./auth/tokens.js";
import { createAuthController } from "./controllers/authController.js";
import { createNotificationController } from "./controllers/notificationController.js";
import { createProfileController } from "./controllers/profileController.js";
import { createRevocationController } from "./controllers/revocationController.js";
import { createSessionController } from "./controllers/sessionController.js";
import { createSignatureController } from "./controllers/signatureController.js";
import { createVerificationController } from "./controllers/verificationController.js";
import { createWalletController } from "./controllers/walletController.js";
import { HttpError } from "./errors.js";
import { attachEventLogger } from "./events/eventLogger.js";
import { attachNotifier } from "./events/notifier.js";
import { createSessionEventBus } from "./events/sessionEvents.js";
import { createRequireAuth } from "./middleware/requireAuth.js";
import { createEventRepository } from "./repositories/eventRepository.js";
import { createJobRepository } from "./repositories/jobRepository.js";
import { createNotificationRepository } from "./repositories/notificationRepository.js";
import { createSessionRepository } from "./repositories/sessionRepository.js";
import { createUserRepository } from "./repositories/userRepository.js";
import { createAuthRoutes } from "./routes/authRoutes.js";
import { createNotificationRoutes } from "./routes/notificationRoutes.js";
import { createProfileRoutes } from "./routes/profileRoutes.js";
import { createSessionRoutes } from "./routes/sessionRoutes.js";
import { createSignatureRoutes } from "./routes/signatureRoutes.js";
import { createVerificationRoutes } from "./routes/verificationRoutes.js";
import { createWalletRoutes } from "./routes/walletRoutes.js";
import { createAuthService } from "./services/authService.js";
import { createNotificationService } from "./services/notificationService.js";
import { createProfileService } from "./services/profileService.js";
import { createRevocationService } from "./services/revocationService.js";
import { createSessionService } from "./services/sessionService.js";
import { createSignatureService } from "./services/signatureService.js";
import { createVerificationService } from "./services/verificationService.js";
import { createWalletService } from "./services/walletService.js";
import { createFileStore } from "./storage/fileStore.js";
import { extractPdfText } from "./storage/pdfText.js";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function createApp({ config, db, aiAdapter, registryGateway = null }) {
  const userRepository = createUserRepository({ db });
  await userRepository.ensureIndexes();
  const sessionRepository = createSessionRepository({ db });
  await sessionRepository.ensureIndexes();
  const jobRepository = createJobRepository({ db });
  await jobRepository.ensureIndexes();
  const fileStore = createFileStore({ directory: config.uploadDir });

  const eventRepository = createEventRepository({ db });
  await eventRepository.ensureIndexes();
  const notificationRepository = createNotificationRepository({ db });
  await notificationRepository.ensureIndexes();
  const eventBus = createSessionEventBus();
  attachEventLogger({ bus: eventBus, eventRepository });
  attachNotifier({ bus: eventBus, notificationRepository });

  const tokenService = createTokenService({ secret: config.authSecret });
  const authService = createAuthService({ userRepository, tokenService });
  const walletService = createWalletService({ userRepository });
  const sessionService = createSessionService({
    sessionRepository,
    jobRepository,
    userRepository,
    eventRepository,
    eventBus,
    fileStore,
    aiAdapter,
    extractPdfText,
    chainId: config.chainId,
    contractAddress: config.contractAddress,
    webBaseUrl: config.webBaseUrl,
    inviteExpiryMs: config.deadlines.inviteExpiryDays * DAY_MS,
  });
  const revocationService = createRevocationService({
    sessionRepository,
    jobRepository,
    eventBus,
    chainId: config.chainId,
    contractAddress: config.contractAddress,
    webBaseUrl: config.webBaseUrl,
  });
  const notificationService = createNotificationService({ notificationRepository });
  const profileService = createProfileService({ userRepository, aiAdapter });
  const verificationService = createVerificationService({
    registryGateway,
    sessionRepository,
    chainId: config.chainId,
    contractAddress: config.contractAddress,
  });
  const signatureService = createSignatureService({
    chainId: config.chainId,
    contractAddress: config.contractAddress,
  });

  const authController = createAuthController({ authService });
  const walletController = createWalletController({ walletService });
  const sessionController = createSessionController({ sessionService });
  const revocationController = createRevocationController({ revocationService });
  const notificationController = createNotificationController({ notificationService });
  const profileController = createProfileController({ profileService });
  const signatureController = createSignatureController({ signatureService });
  const verificationController = createVerificationController({ verificationService });
  const requireAuth = createRequireAuth({ tokenService, userRepository });

  const app = express();
  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/config", (req, res) => {
    res.json({ chainId: config.chainId, contractAddress: config.contractAddress });
  });

  app.use("/api/auth", createAuthRoutes({ authController }));
  app.get("/api/me", requireAuth, authController.me);
  app.use("/api/wallet", createWalletRoutes({ walletController, requireAuth }));
  app.use(
    "/api/sessions",
    createSessionRoutes({
      sessionController,
      revocationController,
      requireAuth,
      maxUploadBytes: config.maxUploadBytes,
    }),
  );
  app.use("/api/profile", createProfileRoutes({ profileController, requireAuth }));
  app.use("/api/notifications", createNotificationRoutes({ notificationController, requireAuth }));
  app.use("/api/verify", createVerificationRoutes({ verificationController }));
  app.use("/api/signatures", createSignatureRoutes({ signatureController }));

  app.use((req, res) => {
    res.status(404).json({ error: "Risorsa non trovata" });
  });

  app.use((err, req, res, next) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message });
    }
    if (err.type === "entity.parse.failed") {
      return res.status(400).json({ error: "Il corpo della richiesta non e' JSON valido" });
    }
    if (err instanceof multer.MulterError) {
      const tooLarge = err.code === "LIMIT_FILE_SIZE";
      return res
        .status(tooLarge ? 413 : 400)
        .json({ error: tooLarge ? "Il file e' troppo grande" : "Caricamento del file non valido" });
    }
    console.error(err);
    res.status(500).json({ error: "Errore interno del server" });
  });

  return app;
}
