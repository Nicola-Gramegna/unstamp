// Pubblica UnstampRegistry sulla rete locale e salva indirizzo e ABI per back end e worker.
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { network } from "hardhat";

const connection = await network.create();
const { ethers, networkName } = connection;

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

const folder = path.join(import.meta.dirname, "..", "deployments");
const file = path.join(folder, `${networkName}.json`);
await mkdir(folder, { recursive: true });
await writeFile(file, JSON.stringify(info, null, 2) + "\n");
console.log(`Informazioni salvate in: ${file}`);
