// Rotte pubbliche /api/verify.
import { Router } from "express";

export function createVerificationRoutes({ verificationController }) {
  const router = Router();
  router.get("/session/:chainSessionId", verificationController.publicStatus);
  router.get("/:documentHash", verificationController.verify);
  return router;
}
