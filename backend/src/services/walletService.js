// Collegamento del wallet all'account tramite la firma di un codice usa e getta.
import { randomBytes } from "node:crypto";
import { getAddress, isAddress, isHexString, verifyMessage } from "ethers";
import { badRequest, HttpError } from "../errors.js";
import { isDuplicateKeyError } from "../repositories/userRepository.js";
import { toPublicUser } from "./authService.js";

export function buildWalletLinkMessage({ email, address, nonce }) {
  return [
    "Unstamp: collego questo wallet al mio account.",
    `Account: ${email}`,
    `Indirizzo: ${address}`,
    `Codice: ${nonce}`,
  ].join("\n");
}

export function createWalletService({ userRepository }) {
  function checkAddress(address) {
    if (typeof address !== "string" || !isAddress(address)) {
      throw badRequest("address non e' un indirizzo Ethereum valido");
    }
    return getAddress(address);
  }

  function checkNotLinked(user) {
    if (user.walletAddress) {
      throw new HttpError(409, "Hai gia' collegato un wallet a questo account");
    }
  }

  return {
    async createChallenge(user, { address }) {
      checkNotLinked(user);
      const walletAddress = checkAddress(address);
      const nonce = randomBytes(16).toString("hex");
      await userRepository.setWalletNonce(user._id, nonce);
      return { message: buildWalletLinkMessage({ email: user.email, address: walletAddress, nonce }) };
    },

    async linkWallet(user, { address, signature }) {
      checkNotLinked(user);
      const walletAddress = checkAddress(address);
      if (!isHexString(signature, 65)) {
        throw badRequest("signature deve essere un valore esadecimale di 65 byte");
      }
      if (!user.walletNonce) {
        throw badRequest("Chiedi prima il messaggio da firmare");
      }

      const message = buildWalletLinkMessage({
        email: user.email,
        address: walletAddress,
        nonce: user.walletNonce,
      });
      let recovered;
      try {
        recovered = verifyMessage(message, signature);
      } catch {
        recovered = null;
      }
      if (recovered !== walletAddress) {
        throw badRequest("La firma non corrisponde all'indirizzo indicato");
      }

      try {
        await userRepository.setWalletAddress(user._id, walletAddress);
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new HttpError(409, "Questo wallet e' gia' collegato a un altro account");
        }
        throw err;
      }
      return { user: toPublicUser({ ...user, walletAddress }) };
    },
  };
}
