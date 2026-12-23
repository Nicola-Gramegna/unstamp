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

  return {
    async register({ sessionId, documentHash, signers, signatures }) {
      try {
        const contract = await getWriteContract();
        const tx = await contract.register(sessionId, documentHash, signers, signatures);
        const receipt = await tx.wait();
        return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
      } catch (err) {
        if (err.code === "CALL_EXCEPTION") {
          throw new ContractRejectedError(revertReason(err));
        }
        throw err;
      }
    },

    async findRegistrationsByDocumentHash(documentHash) {
      const filter = readContract.filters.SessionCompleted(null, documentHash);
      const logs = await readContract.queryFilter(filter);
      return logs.map((log) => ({ sessionId: log.args.sessionId, txHash: log.transactionHash }));
    },

    async getRecord(sessionId) {
      const record = await readContract.getRecord(sessionId);
      return {
        documentHash: record.documentHash,
        status: Number(record.status),
        completedAt: Number(record.completedAt),
        signers: [...record.signers],
      };
    },
  };
}
