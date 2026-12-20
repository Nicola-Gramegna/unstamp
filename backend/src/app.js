// Costruisce l'applicazione Express a livelli (rotte/controller, servizi, repository) senza avviarla.
import express from "express";
import { createSignatureController } from "./controllers/signatureController.js";
import { HttpError } from "./errors.js";
import { createSignatureRoutes } from "./routes/signatureRoutes.js";
import { createSignatureService } from "./services/signatureService.js";

export function createApp({ config }) {
  const signatureService = createSignatureService({
    chainId: config.chainId,
    contractAddress: config.contractAddress,
  });

  const signatureController = createSignatureController({ signatureService });

  const app = express();
  app.use(express.json());

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  app.get("/api/config", (req, res) => {
    res.json({ chainId: config.chainId, contractAddress: config.contractAddress });
  });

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
