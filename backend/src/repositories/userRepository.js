// Repository della collection users.
import { ObjectId } from "mongodb";

export function createUserRepository({ db }) {
  const users = db.collection("users");

  return {
    async ensureIndexes() {
      await users.createIndex({ email: 1 }, { unique: true });
      await users.createIndex(
        { walletAddress: 1 },
        { unique: true, partialFilterExpression: { walletAddress: { $type: "string" } } },
      );
    },

    async create({ email, passwordHash, name, profileType, now = new Date() }) {
      const user = {
        email,
        passwordHash,
        name,
        profileType,
        walletAddress: null,
        walletNonce: null,
        verified: false,
        createdAt: now,
      };
      const { insertedId } = await users.insertOne(user);
      return { ...user, _id: insertedId };
    },

    findByEmail(email) {
      return users.findOne({ email });
    },

    findById(id) {
      if (!ObjectId.isValid(id)) return null;
      return users.findOne({ _id: new ObjectId(id) });
    },

    findByWalletAddress(walletAddress) {
      return users.findOne({ walletAddress });
    },

    async setVerification(id, verification) {
      await users.updateOne(
        { _id: id },
        { $set: { verified: verification.status === "verified", verification } },
      );
    },

    async findVerifiedEmails(emails) {
      const found = await users
        .find({ email: { $in: emails }, verified: true })
        .project({ email: 1 })
        .toArray();
      return found.map((user) => user.email);
    },

    async setWalletNonce(id, walletNonce) {
      await users.updateOne({ _id: id }, { $set: { walletNonce } });
    },

    async setWalletAddress(id, walletAddress) {
      await users.updateOne({ _id: id }, { $set: { walletAddress, walletNonce: null } });
    },
  };
}

export function isDuplicateKeyError(err) {
  return err?.code === 11000;
}
