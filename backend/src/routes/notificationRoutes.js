// Rotte /api/notifications.
import { Router } from "express";

export function createNotificationRoutes({ notificationController, requireAuth }) {
  const router = Router();
  router.use(requireAuth);
  router.get("/", notificationController.list);
  router.post("/read-all", notificationController.markAllRead);
  router.post("/:id/read", notificationController.markRead);
  return router;
}
