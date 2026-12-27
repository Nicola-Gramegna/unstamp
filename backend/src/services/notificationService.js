// Servizio delle notifiche nell'applicazione.
import { HttpError } from "../errors.js";

export function createNotificationService({ notificationRepository }) {
  return {
    async list(user) {
      const [notifications, unread] = await Promise.all([
        notificationRepository.findByEmail(user.email),
        notificationRepository.countUnread(user.email),
      ]);
      return {
        unread,
        notifications: notifications.map((notification) => ({
          id: String(notification._id),
          sessionId: String(notification.sessionId),
          type: notification.type,
          text: notification.text,
          read: notification.read,
          createdAt: notification.createdAt,
        })),
      };
    },

    async markRead(user, notificationId) {
      const found = await notificationRepository.markRead(notificationId, user.email);
      if (!found) throw new HttpError(404, "Notifica non trovata");
      return { unread: await notificationRepository.countUnread(user.email) };
    },

    async markAllRead(user) {
      await notificationRepository.markAllRead(user.email);
      return { unread: 0 };
    },
  };
}
