// Verifica pubblica di un documento o di una sessione leggendo il contratto.
import { isHexString } from "ethers";
import { RECORD_STATUS } from "../blockchain/registryGateway.js";
import { badRequest, HttpError } from "../errors.js";

export function shortAddress(address) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function createVerificationService({ registryGateway, sessionRepository, chainId, contractAddress }) {
  return {
    async getPublicStatus({ chainSessionId }) {
      if (!isHexString(chainSessionId, 32)) {
        throw badRequest("L'id della sessione deve essere un valore esadecimale di 32 byte (0x + 64 cifre)");
      }
      if (!registryGateway) {
        throw new HttpError(503, "La verifica non e' disponibile: blockchain non configurata");
      }
      const sessionId = chainSessionId.toLowerCase();

      let record;
      try {
        record = await registryGateway.getRecord(sessionId);
      } catch (err) {
        console.error("[verifica] blockchain non raggiungibile:", err.message);
        throw new HttpError(503, "La blockchain non e' raggiungibile in questo momento: riprova tra poco");
      }

      if (record.status === RECORD_STATUS.NONE) {
        const missingFromChain = (await sessionRepository.countRegisteredByChainSessionId(sessionId)) > 0;
        return { chainSessionId: sessionId, chainId, contractAddress, registered: false, missingFromChain };
      }

      return {
        chainSessionId: sessionId,
        chainId,
        contractAddress,
        registered: true,
        missingFromChain: false,
        status: "completed",
        documentHash: record.documentHash,
        completedAt: new Date(record.completedAt * 1000),
        signers: record.signers.map(shortAddress),
      };
    },

    async verifyDocument({ documentHash }) {
      if (!isHexString(documentHash, 32)) {
        throw badRequest("documentHash deve essere un valore esadecimale di 32 byte (0x + 64 cifre)");
      }
      if (!registryGateway) {
        throw new HttpError(503, "La verifica non e' disponibile: blockchain non configurata");
      }
      const hash = documentHash.toLowerCase();

      let registrations;
      try {
        const found = await registryGateway.findRegistrationsByDocumentHash(hash);
        registrations = await Promise.all(
          found.map(async ({ sessionId, txHash }) => {
            const record = await registryGateway.getRecord(sessionId);
            return {
              chainSessionId: sessionId,
              txHash,
              completedAt: new Date(record.completedAt * 1000),
              signers: record.signers.map(shortAddress),
            };
          }),
        );
      } catch (err) {
        console.error("[verifica] blockchain non raggiungibile:", err.message);
        throw new HttpError(503, "La blockchain non e' raggiungibile in questo momento: riprova tra poco");
      }

      let missingFromChain = false;
      if (registrations.length === 0) {
        missingFromChain = (await sessionRepository.countRegisteredByDocumentHash(hash)) > 0;
      }

      return {
        documentHash: hash,
        chainId,
        contractAddress,
        registered: registrations.length > 0,
        registrations,
        missingFromChain,
      };
    },
  };
}
