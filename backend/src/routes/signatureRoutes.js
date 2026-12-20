// Rotte /api/signatures.
import { Router } from "express";

export function createSignatureRoutes({ signatureController }) {
  const router = Router();
  router.get("/message", signatureController.getMessage);
  router.post("/verify", signatureController.verify);
  return router;
}
