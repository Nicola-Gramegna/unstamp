// Unico modulo del client web che usa MetaMask.
import { BrowserProvider, getBytes } from "ethers";

export function isWalletAvailable() {
  return typeof window !== "undefined" && Boolean(window.ethereum);
}

export async function connectWallet() {
  if (!isWalletAvailable()) {
    throw new Error("MetaMask non trovato: installa l'estensione e ricarica la pagina.");
  }
  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return signer.getAddress();
}

export async function signText(text) {
  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return signer.signMessage(text);
}

export function readableWalletError(err) {
  if (err?.code === "ACTION_REJECTED") {
    return "Hai annullato la richiesta in MetaMask.";
  }
  return err?.message ?? "Errore sconosciuto";
}

// Si firmano i 32 byte dell'hash, come si aspetta il contratto.
export async function signMessageHash(messageHash) {
  const provider = new BrowserProvider(window.ethereum);
  const signer = await provider.getSigner();
  return signer.signMessage(getBytes(messageHash));
}
