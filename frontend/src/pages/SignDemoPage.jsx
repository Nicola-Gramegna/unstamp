// Pagina di prova della firma con MetaMask.
import { useEffect, useState } from "react";
import { getConfig, verifySignature } from "../lib/api.js";
import { buildMessageHash } from "../lib/messages.js";
import { connectWallet, isWalletAvailable, signMessageHash } from "../lib/wallet.js";

const DEMO_SESSION_ID = "0xdd8ee8dd010701c7a0b85554b3602282076364ae5fc021a5fe4fb4f5c2ce1280";
const DEMO_DOCUMENT_HASH = "0x13af1ea7b00084eecc1f13099114ed2da86ff9bba4a3141e797057231b3eff7e";

export default function SignDemoPage() {
  const [config, setConfig] = useState(null);
  const [address, setAddress] = useState("");
  const [signature, setSignature] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    getConfig()
      .then(setConfig)
      .catch(() => setError("L'API non risponde: controlla che il backend sia avviato."));
  }, []);

  const messageHash = config
    ? buildMessageHash({
        action: "SIGN",
        sessionId: DEMO_SESSION_ID,
        documentHash: DEMO_DOCUMENT_HASH,
        chainId: config.chainId,
        contractAddress: config.contractAddress,
      })
    : "";

  async function handleConnect() {
    setError("");
    setBusy(true);
    try {
      setAddress(await connectWallet());
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  }

  async function handleSign() {
    setError("");
    setResult(null);
    setBusy(true);
    try {
      const newSignature = await signMessageHash(messageHash);
      setSignature(newSignature);
      const verification = await verifySignature({
        sessionId: DEMO_SESSION_ID,
        documentHash: DEMO_DOCUMENT_HASH,
        address,
        signature: newSignature,
      });
      setResult(verification);
    } catch (err) {
      setError(readableError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Prova della firma</h2>
        <p className="text-sm text-slate-600">
          Collega MetaMask e firma un messaggio di esempio. Firmare è gratuito: non parte nessuna
          transazione e non servono fondi.
        </p>
      </div>

      {!isWalletAvailable() && (
        <p className="rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
          MetaMask non trovato. Installa l'estensione nel browser e ricarica la pagina.
        </p>
      )}

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="font-medium">1. Collega il wallet</h3>
        {address ? (
          <p className="mt-2 text-sm">
            Collegato: <code className="break-all">{address}</code>
          </p>
        ) : (
          <button
            type="button"
            onClick={handleConnect}
            disabled={busy || !isWalletAvailable()}
            className="mt-3 rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            Collega MetaMask
          </button>
        )}
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <h3 className="font-medium">2. Firma il messaggio</h3>
        <dl className="mt-2 space-y-1 text-sm">
          <Row label="Azione" value="SIGN (approvo il documento)" />
          <Row label="Sessione" value={DEMO_SESSION_ID} />
          <Row label="Impronta del documento" value={DEMO_DOCUMENT_HASH} />
          <Row label="Rete (chainId)" value={config ? String(config.chainId) : "…"} />
          <Row label="Contratto" value={config?.contractAddress ?? "…"} />
          <Row label="Messaggio da firmare" value={messageHash || "…"} />
        </dl>
        <button
          type="button"
          onClick={handleSign}
          disabled={busy || !address || !messageHash}
          className="mt-3 rounded bg-emerald-700 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          Firma con MetaMask
        </button>
      </div>

      {result && (
        <div
          className={`rounded-lg border p-4 text-sm ${
            result.valid
              ? "border-emerald-300 bg-emerald-50 text-emerald-900"
              : "border-red-300 bg-red-50 text-red-900"
          }`}
        >
          <h3 className="font-medium">
            3. {result.valid ? "Firma valida: l'API l'ha verificata." : "Firma NON valida."}
          </h3>
          <dl className="mt-2 space-y-1">
            <Row label="Indirizzo ricavato dalla firma" value={result.recovered ?? "nessuno"} />
            <Row label="Firma" value={signature} />
          </dl>
        </div>
      )}

      {error && (
        <p role="alert" className="rounded border border-red-300 bg-red-50 p-3 text-sm text-red-900">
          {error}
        </p>
      )}
    </section>
  );
}

function Row({ label, value }) {
  return (
    <div>
      <dt className="inline text-slate-500">{label}: </dt>
      <dd className="inline break-all font-mono text-xs">{value}</dd>
    </div>
  );
}

function readableError(err) {
  if (err?.code === "ACTION_REJECTED") {
    return "Hai annullato la richiesta in MetaMask.";
  }
  return err?.message ?? "Errore sconosciuto";
}
