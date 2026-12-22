// Rotte /api/wallet.
import { Router } from "express";

export function createWalletRoutes({ walletController, requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.post("/challenge", walletController.challenge);
  router.post("/link", walletController.link);
  return router;
}
