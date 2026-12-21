// Collegamento al nodo locale e pubblicazione del contratto per i test.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { ContractFactory, JsonRpcProvider } from "ethers";

export const TEST_RPC_URL = process.env.TEST_RPC_URL ?? "http://localhost:8545";
export const TEST_CHAIN_ID = 31337;

const ARTIFACT_FILE = path.join(
  import.meta.dirname,
  "..",
  "..",
  "..",
  "blockchain",
  "artifacts",
  "contracts",
  "UnstampRegistry.sol",
  "UnstampRegistry.json",
);

export async function deployTestRegistry() {
  if (!existsSync(ARTIFACT_FILE)) {
    throw new Error("Contratto non compilato: esegui 'npx hardhat compile' nella cartella blockchain/");
  }
  const artifact = JSON.parse(readFileSync(ARTIFACT_FILE, "utf8"));

  const provider = new JsonRpcProvider(TEST_RPC_URL, TEST_CHAIN_ID, { staticNetwork: true });
  let deployer;
  try {
    deployer = await provider.getSigner(0);
  } catch (err) {
    throw new Error(
      `Nodo Hardhat non raggiungibile su ${TEST_RPC_URL}. Avvialo con: docker compose up -d hardhat`,
      { cause: err },
    );
  }

  const factory = new ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const contract = await factory.deploy();
  await contract.waitForDeployment();

  return {
    abi: artifact.abi,
    contractAddress: await contract.getAddress(),
    close: () => provider.destroy(),
  };
}
