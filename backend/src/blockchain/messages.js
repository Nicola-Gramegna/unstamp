// Messaggi da firmare (EIP-191) e verifica delle firme fuori dalla blockchain.
// Deve calcolare gli stessi valori di signMessageHash e revokeMessageHash del contratto.
import { AbiCoder, getBytes, keccak256, sha256, toUtf8Bytes, verifyMessage } from "ethers";

export const ACTIONS = {
  SIGN: "SIGN",
  REVOKE: "REVOKE",
};

export function buildMessageHash({ action, sessionId, documentHash, chainId, contractAddress }) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "uint256", "address"],
    [action, sessionId, documentHash, chainId, contractAddress],
  );
  return keccak256(encoded);
}

// Il wallet firma i 32 byte dell'hash (EIP-191), non la stringa esadecimale.
export function recoverSigner(messageHash, signature) {
  return verifyMessage(getBytes(messageHash), signature);
}

export function computeReasonsHash(reasons) {
  return sha256(toUtf8Bytes(reasons));
}

export function buildRevokeMessageHash({ sessionId, documentHash, reasonsHash, chainId, contractAddress }) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "bytes32", "uint256", "address"],
    [ACTIONS.REVOKE, sessionId, documentHash, reasonsHash, chainId, contractAddress],
  );
  return keccak256(encoded);
}
