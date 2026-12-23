// Verifica pubblica di un documento o di una sessione leggendo il contratto.
import { isHexString } from "ethers";
import { badRequest, HttpError } from "../errors.js";

export function shortAddress(address) {
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function createVerificationService({ registryGateway, sessionRepository, chainId, contractAddress }) {
  return {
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
