// Messaggi da firmare calcolati nel browser: stessi valori del contratto e del back end.
import { AbiCoder, keccak256 } from "ethers";

export function buildMessageHash({ action, sessionId, documentHash, chainId, contractAddress }) {
  const encoded = AbiCoder.defaultAbiCoder().encode(
    ["string", "bytes32", "bytes32", "uint256", "address"],
    [action, sessionId, documentHash, chainId, contractAddress],
  );
  return keccak256(encoded);
}
