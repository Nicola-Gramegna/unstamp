// Gateway verso lo smart contract UnstampRegistry: unico modulo che usa ethers.js lato server.
import { Contract, JsonRpcProvider, Wallet } from "ethers";

export class ContractRejectedError extends Error {
  constructor(reason) {
    super(`Il contratto ha rifiutato la richiesta: ${reason}`);
    this.reason = reason;
  }
}

export const RECORD_STATUS = {
  NONE: 0,
  COMPLETED: 1,
  REVOKED: 2,
};

export function createRegistryGateway({ rpcUrl, chainId, contractAddress, abi, privateKey }) {
  const provider = new JsonRpcProvider(rpcUrl, chainId, { staticNetwork: true });

  const readContract = new Contract(contractAddress, abi, provider);

  async function getWriteContract() {
    const signer = privateKey ? new Wallet(privateKey, provider) : await provider.getSigner(0);
    return new Contract(contractAddress, abi, signer);
  }

  function revertReason(err) {
    try {
      const parsed = err.data ? readContract.interface.parseError(err.data) : null;
      return parsed?.name ?? err.reason ?? "motivo sconosciuto";
    } catch {
      return "motivo sconosciuto";
    }
  }

  async function sendTransaction(call) {
    try {
      const contract = await getWriteContract();
      const tx = await call(contract);
      const receipt = await tx.wait();
      return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
    } catch (err) {
      if (err.code === "CALL_EXCEPTION") {
        throw new ContractRejectedError(revertReason(err));
      }
      throw err;
    }
  }

  return {
    register({ sessionId, documentHash, signers, signatures }) {
      return sendTransaction((contract) => contract.register(sessionId, documentHash, signers, signatures));
    },

    revoke({ sessionId, documentHash, reasonsHash, signers, signatures }) {
      return sendTransaction((contract) =>
        contract.revoke(sessionId, documentHash, reasonsHash, signers, signatures),
      );
    },

    async findRegistrationsByDocumentHash(documentHash) {
      const [completed, revoked] = await Promise.all([
        readContract.queryFilter(readContract.filters.SessionCompleted(null, documentHash)),
        readContract.queryFilter(readContract.filters.SessionRevoked(null, documentHash)),
      ]);
      const bySession = new Map();
      for (const log of completed) {
        bySession.set(log.args.sessionId, { sessionId: log.args.sessionId, txHash: log.transactionHash, revokeTxHash: null });
      }
      for (const log of revoked) {
        const entry = bySession.get(log.args.sessionId) ?? { sessionId: log.args.sessionId, txHash: null };
        bySession.set(log.args.sessionId, { ...entry, revokeTxHash: log.transactionHash });
      }
      return [...bySession.values()];
    },

    async getRecord(sessionId) {
      const [record, revocation] = await Promise.all([
        readContract.getRecord(sessionId),
        readContract.getRevocation(sessionId),
      ]);
      return {
        documentHash: record.documentHash,
        status: Number(record.status),
        completedAt: Number(record.completedAt),
        signers: [...record.signers],
        revokedAt: Number(revocation.revokedAt),
        reasonsHash: revocation.reasonsHash,
      };
    },
  };
}
