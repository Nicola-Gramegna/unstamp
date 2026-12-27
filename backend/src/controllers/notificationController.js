// Controller delle notifiche.
export function createNotificationController({ notificationService }) {
  return {
    async list(req, res) {
      res.json(await notificationService.list(req.user));
    },

    async markRead(req, res) {
      res.json(await notificationService.markRead(req.user, req.params.id));
    },

    async markAllRead(req, res) {
      res.json(await notificationService.markAllRead(req.user));
    },
  };
}
