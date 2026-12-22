// Costruisce l'applicazione Express a livelli (rotte/controller, servizi, repository) senza avviarla.
import express from "express";
import { createTokenService } from "./auth/tokens.js";
import { createAuthController } from "./controllers/authController.js";
import { createSignatureController } from "./controllers/signatureController.js";
import { HttpError } from "./errors.js";
import { createRequireAuth } from "./middleware/requireAuth.js";
import { createUserRepository } from "./repositories/userRepository.js";
import { createAuthRoutes } from "./routes/authRoutes.js";
import { createSignatureRoutes } from "./routes/signatureRoutes.js";
import { createAuthService } from "./services/authService.js";
import { createSignatureService } from "./services/signatureService.js";

export async function createApp({ config, db }) {
  const userRepository = createUserRepository({ db });
  await userRepository.ensureIndexes();

  const tokenService = createTokenService({ secret: config.authSecret });
  const authService = createAuthService({ userRepository, tokenService });
  const signatureService = createSignatureService({
    chainId: config.chainId,
    contractAddress: config.contractAddress,
  });

  const authController = createAuthController({ authService });
  const signatureController = createSignatureController({ signatureService });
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
    console.error(err);
    res.status(500).json({ error: "Errore interno del server" });
  });

  return app;
}
