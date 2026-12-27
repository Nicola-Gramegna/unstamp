// Rotte /api/profile.
import { Router } from "express";
import multer from "multer";

const MAX_PROFILE_DOCUMENT_BYTES = 5 * 1024 * 1024;

export function createProfileRoutes({ profileController, requireAuth }) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PROFILE_DOCUMENT_BYTES, files: 1 },
  });

  const router = Router();
  router.use(requireAuth);
  router.post("/verification", upload.single("document"), profileController.verify);
  return router;
}
