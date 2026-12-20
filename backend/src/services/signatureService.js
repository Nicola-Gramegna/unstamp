// Verifica di una firma rispetto al messaggio atteso.
import { getAddress, isAddress, isHexString } from "ethers";
import { ACTIONS, buildMessageHash, recoverSigner } from "../blockchain/messages.js";
import { badRequest } from "../errors.js";

export function createSignatureService({ chainId, contractAddress }) {
  function checkSessionData({ sessionId, documentHash }) {
    if (!isHexString(sessionId, 32)) {
      throw badRequest("sessionId deve essere un valore esadecimale di 32 byte (0x + 64 cifre)");
    }
    if (!isHexString(documentHash, 32)) {
      throw badRequest("documentHash deve essere un valore esadecimale di 32 byte (0x + 64 cifre)");
    }
  }

  function getSignMessage({ sessionId, documentHash }) {
    checkSessionData({ sessionId, documentHash });
    const messageHash = buildMessageHash({
      action: ACTIONS.SIGN,
      sessionId,
      documentHash,
      chainId,
      contractAddress,
    });
    return { messageHash, chainId, contractAddress };
  }

  function verifySignature({ sessionId, documentHash, address, signature }) {
    checkSessionData({ sessionId, documentHash });
    if (typeof address !== "string" || !isAddress(address)) {
      throw badRequest("address non e' un indirizzo Ethereum valido");
    }
    if (!isHexString(signature, 65)) {
      throw badRequest("signature deve essere un valore esadecimale di 65 byte");
    }

    const { messageHash } = getSignMessage({ sessionId, documentHash });

    let recovered;
    try {
      recovered = recoverSigner(messageHash, signature);
    } catch {
      return { valid: false, recovered: null, messageHash };
    }

    const valid = getAddress(recovered) === getAddress(address);
    return { valid, recovered, messageHash };
  }

  return { getSignMessage, verifySignature };
}
