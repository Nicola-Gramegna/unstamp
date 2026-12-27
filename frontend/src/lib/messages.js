// Messaggi da firmare calcolati nel browser: stessi valori del contratto e del back end.
import { AbiCoder, keccak256, sha256, toUtf8Bytes } from "ethers";

export function buildMessageHash({ action, sessionId, documentHash, chainId, contractAddress }) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "uint256", "address"],
    [action, sessionId, documentHash, chainId, contractAddress],
  );
  return keccak256(encoded);
}

export function computeReasonsHash(reasons) {
  return sha256(toUtf8Bytes(reasons));
}

export function buildRevokeMessageHash({ sessionId, documentHash, reasonsHash, chainId, contractAddress }) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "bytes32", "uint256", "address"],
    ["REVOKE", sessionId, documentHash, reasonsHash, chainId, contractAddress],
  );
  return keccak256(encoded);
}
