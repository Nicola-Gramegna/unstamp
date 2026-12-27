// Lavoro register_session: registra sulla blockchain una sessione firmata da tutti.
import { getAddress, isAddress, isHexString } from "ethers";
import { ACTIONS, buildMessageHash, recoverSigner } from "../../blockchain/messages.js";
import { ContractRejectedError, RECORD_STATUS } from "../../blockchain/registryGateway.js";
import { PermanentJobError } from "../jobRunner.js";

export const REGISTER_SESSION = "register_session";

export function createRegisterSessionHandler({ registryGateway, chainId, contractAddress }) {
  function checkPayload({ sessionId, documentHash, signers, signatures }) {
    if (!isHexString(sessionId, 32) || !isHexString(documentHash, 32)) {
      throw new PermanentJobError("sessionId o documentHash non validi");
    }
    if (!Array.isArray(signers) || !Array.isArray(signatures) || signers.length === 0) {
      throw new PermanentJobError("Elenco dei firmatari o delle firme mancante");
    }
    if (signers.length !== signatures.length) {
      throw new PermanentJobError("Firmatari e firme non sono in numero uguale");
    }
    if (!signers.every((signer) => isAddress(signer))) {
      throw new PermanentJobError("Un indirizzo dei firmatari non e' valido");
    }
  }

  function checkSignatures({ sessionId, documentHash, signers, signatures }) {
    const messageHash = buildMessageHash({
      action: ACTIONS.SIGN,
      sessionId,
      documentHash,
      chainId,
      contractAddress,
    });
    signers.forEach((signer, index) => {
      let recovered;
      try {
        recovered = recoverSigner(messageHash, signatures[index]);
      } catch {
        throw new PermanentJobError(`La firma numero ${index + 1} non e' leggibile`);
      }
      if (getAddress(recovered) !== getAddress(signer)) {
        throw new PermanentJobError(`La firma numero ${index + 1} non e' di ${signer}`);
      }
    });
  }

  return async function registerSession(payload) {
    const { sessionId, documentHash, signers, signatures } = payload;

    checkPayload(payload);
    checkSignatures(payload);

    // Se la sessione è già sulla blockchain non si invia una nuova transazione.
    const existing = await registryGateway.getRecord(sessionId);
    if (existing.status === RECORD_STATUS.REVOKED) {
      throw new PermanentJobError("La sessione risulta revocata: non si puo' piu' registrare");
    }
    if (existing.status !== RECORD_STATUS.NONE) {
      if (existing.documentHash !== documentHash) {
        throw new PermanentJobError("La sessione e' gia' registrata con un altro documento");
      }
      return { alreadyRegistered: true, completedAt: existing.completedAt, chainId, contractAddress };
    }

    try {
      const { txHash, blockNumber } = await registryGateway.register({
        sessionId,
        documentHash,
        signers,
        signatures,
      });
      const record = await registryGateway.getRecord(sessionId);
      return { txHash, blockNumber, completedAt: record.completedAt, chainId, contractAddress };
    } catch (err) {
      if (err instanceof ContractRejectedError) {
        throw new PermanentJobError(err.message);
      }
      throw err;
    }
  };
}
