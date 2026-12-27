// Repository della collection notifications.
import { ObjectId } from "mongodb";

export function createNotificationRepository({ db }) {
  const notifications = db.collection("notifications");

  return {
    async ensureIndexes() {
      await notifications.createIndex({ email: 1, createdAt: -1 });
    },

    async addMany(list) {
      if (list.length === 0) return;
      await notifications.insertMany(list.map((notification) => ({ ...notification, read: false })));
    },

    findByEmail(email, limit = 50) {
      return notifications.find({ email }).sort({ createdAt: -1, _id: -1 }).limit(limit).toArray();
    },

    countUnread(email) {
      return notifications.countDocuments({ email, read: false });
    },

    async markRead(id, email) {
      if (!ObjectId.isValid(id)) return false;
      const { matchedCount } = await notifications.updateOne(
        { _id: new ObjectId(id), email },
        { $set: { read: true } },
      );
      return matchedCount === 1;
    },

    async markAllRead(email) {
      await notifications.updateMany({ email, read: false }, { $set: { read: true } });
    },
  };
}
