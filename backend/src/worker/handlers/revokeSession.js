// Lavoro revoke_session: registra la revoca sulla blockchain.
import { getAddress, isAddress, isHexString } from "ethers";
import { buildRevokeMessageHash, recoverSigner } from "../../blockchain/messages.js";
import { ContractRejectedError, RECORD_STATUS } from "../../blockchain/registryGateway.js";
import { PermanentJobError } from "../jobRunner.js";

export const REVOKE_SESSION = "revoke_session";

export function createRevokeSessionHandler({ registryGateway, chainId, contractAddress }) {
  function checkPayload({ sessionId, documentHash, reasonsHash, signers, signatures }) {
    if (![sessionId, documentHash, reasonsHash].every((value) => isHexString(value, 32))) {
      throw new PermanentJobError("sessionId, documentHash o reasonsHash non validi");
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

  function checkSignatures({ sessionId, documentHash, reasonsHash, signers, signatures }) {
    const messageHash = buildRevokeMessageHash({ sessionId, documentHash, reasonsHash, chainId, contractAddress });
    signers.forEach((signer, index) => {
      let recovered;
      try {
        recovered = recoverSigner(messageHash, signatures[index]);
      } catch {
        throw new PermanentJobError(`La firma di revoca numero ${index + 1} non e' leggibile`);
      }
      if (getAddress(recovered) !== getAddress(signer)) {
        throw new PermanentJobError(`La firma di revoca numero ${index + 1} non e' di ${signer}`);
      }
    });
  }

  return async function revokeSession(payload) {
    const { sessionId, documentHash, reasonsHash, signers, signatures } = payload;

    checkPayload(payload);
    checkSignatures(payload);

    const existing = await registryGateway.getRecord(sessionId);
    if (existing.status === RECORD_STATUS.REVOKED) {
      if (existing.reasonsHash !== reasonsHash) {
        throw new PermanentJobError("La sessione e' gia' revocata con altri motivi");
      }
      return { alreadyRevoked: true, revokedAt: existing.revokedAt, chainId, contractAddress };
    }

    try {
      const { txHash, blockNumber } = await registryGateway.revoke({
        sessionId,
        documentHash,
        reasonsHash,
        signers,
        signatures,
      });
      const record = await registryGateway.getRecord(sessionId);
      return { txHash, blockNumber, revokedAt: record.revokedAt, chainId, contractAddress };
    } catch (err) {
      if (err instanceof ContractRejectedError) {
        throw new PermanentJobError(err.message);
      }
      throw err;
    }
  };
}
