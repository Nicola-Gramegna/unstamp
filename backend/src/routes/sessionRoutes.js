// Rotte /api/sessions.
import { Router } from "express";
import multer from "multer";

export function createSessionRoutes({ sessionController, revocationController, requireAuth, maxUploadBytes }) {
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadBytes, files: 1 },
    defParamCharset: "utf8",
  });

  const router = Router();
  router.use(requireAuth);
  router.post("/", upload.single("document"), sessionController.create);
  router.post("/invitation-draft", upload.single("document"), sessionController.draftInvitation);
  router.get("/", sessionController.list);
  router.get("/:id", sessionController.get);
  router.get("/:id/document", sessionController.document);
  router.get("/:id/events", sessionController.events);
  router.post("/:id/accept", sessionController.accept);
  router.post("/:id/decline", sessionController.decline);
  router.post("/:id/cancel", sessionController.cancel);
  router.post("/:id/sign", sessionController.sign);
  router.post("/:id/revocation", revocationController.propose);
  router.post("/:id/revocation/confirm", revocationController.confirm);
  router.delete("/:id/revocation", revocationController.withdraw);
  return router;
}
