// Pubblica UnstampRegistry sulla rete locale e salva indirizzo e ABI per back end e worker.
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { network } from "hardhat";

const connection = await network.create();
const { ethers, networkName } = connection;

const folder = path.join(import.meta.dirname, "..", "deployments");
const file = path.join(folder, `${networkName}.json`);

async function alreadyDeployed() {
  if (process.env.FORCE_DEPLOY === "true" || !existsSync(file)) return null;
  const saved = JSON.parse(await readFile(file, "utf8"));
  const code = await ethers.provider.getCode(saved.address);
  return code !== "0x" ? saved.address : null;
}

const existing = await alreadyDeployed();
if (existing) {
  console.log(`Rete: ${networkName}`);
  console.log(`UnstampRegistry e' gia' pubblicato all'indirizzo: ${existing} (nessuna nuova pubblicazione)`);
} else {
  const [deployer] = await ethers.getSigners();
  console.log(`Rete: ${networkName}`);
  console.log(`Account che distribuisce: ${deployer.address}`);

  const registry = await ethers.deployContract("UnstampRegistry");
  await registry.waitForDeployment();

  const address = await registry.getAddress();
  const { chainId } = await ethers.provider.getNetwork();
  const receipt = await registry.deploymentTransaction().wait();

  console.log(`UnstampRegistry distribuito all'indirizzo: ${address}`);

  const info = {
    contract: "UnstampRegistry",
    address,
    chainId: Number(chainId),
    blockNumber: receipt.blockNumber,
    abi: JSON.parse(registry.interface.formatJson()),
  };

  await mkdir(folder, { recursive: true });
  await writeFile(file, JSON.stringify(info, null, 2) + "\n");
  console.log(`Informazioni salvate in: ${file}`);
}
