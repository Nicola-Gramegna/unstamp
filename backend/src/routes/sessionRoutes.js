// Rotte /api/sessions.
import { Router } from "express";
import multer from "multer";

export function createSessionRoutes({ sessionController, requireAuth, maxUploadBytes }) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadBytes, files: 1 },
    defParamCharset: "utf8",
  });

  const router = Router();
  router.use(requireAuth);
  router.post("/", upload.single("document"), sessionController.create);
  router.get("/", sessionController.list);
  router.get("/:id", sessionController.get);
  router.get("/:id/document", sessionController.document);
  router.post("/:id/accept", sessionController.accept);
  router.post("/:id/sign", sessionController.sign);
  return router;
}
