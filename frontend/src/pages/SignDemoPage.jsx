// Pagina di prova della firma con MetaMask.
import { Check, PenLine, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import Verdict from "../components/Verdict.jsx";
import { Alert, Button, Card, dataListClass, PageHeader, Row } from "../components/ui.jsx";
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
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Pagina tecnica · prova della firma"
        title="Prova della firma"
        description="Collega MetaMask e firma un messaggio di esempio. Firmare è gratuito: non parte nessuna transazione e non servono fondi."
      />

      {!isWalletAvailable() && (
        <Alert kind="warning">MetaMask non trovato. Installa l'estensione nel browser e ricarica la pagina.</Alert>
      )}

      <Card title="1. Collega il wallet" icon={Wallet}>
        {address ? (
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-ok-chiaro px-2.5 py-1 text-xs font-semibold text-ok">
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Collegato:
            </span>
            <code className="font-mono text-xs break-all">{address}</code>
          </p>
        ) : (
          <Button icon={Wallet} loading={busy} onClick={handleConnect} disabled={busy || !isWalletAvailable()}>
            Collega MetaMask
          </Button>
        )}
      </Card>

      <Card title="2. Firma il messaggio" icon={PenLine}>
        <dl className={`rounded-xl border border-dashed border-inchiostro/25 bg-carta/70 px-4 ${dataListClass}`}>
          <Row label="Azione" value="SIGN (approvo il documento)" />
          <Row label="Sessione" value={DEMO_SESSION_ID} />
          <Row label="Impronta del documento" value={DEMO_DOCUMENT_HASH} />
          <Row label="Rete (chainId)" value={config ? String(config.chainId) : "…"} />
          <Row label="Contratto" value={config?.contractAddress ?? "…"} />
          <Row label="Messaggio da firmare" value={messageHash || "…"} />
        </dl>
        <Button
          variant="confirm"
          icon={PenLine}
          loading={busy && Boolean(address)}
          onClick={handleSign}
          disabled={busy || !address || !messageHash}
          className="mt-4"
        >
          Firma con MetaMask
        </Button>
      </Card>

      {result && (
        <div className="space-y-4">
          <Verdict
            kind={result.valid ? "success" : "error"}
            title={`3. ${result.valid ? "Firma valida: l'API l'ha verificata." : "Firma NON valida."}`}
          >
            Qui sotto: l'indirizzo ricavato dalla firma e la firma stessa.
          </Verdict>
          <Card>
            <dl className={dataListClass}>
              <Row label="Indirizzo ricavato dalla firma" value={result.recovered ?? "nessuno"} />
              <Row label="Firma" value={signature} />
            </dl>
          </Card>
        </div>
      )}

      {error && <Alert>{error}</Alert>}
    </div>
  );
}

function readableError(err) {
  if (err?.code === "ACTION_REJECTED") {
    return "Hai annullato la richiesta in MetaMask.";
  }
  return err?.message ?? "Errore sconosciuto";
}
