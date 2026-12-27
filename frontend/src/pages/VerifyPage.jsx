// Verifica pubblica di un documento tramite la sua impronta.
import { useState } from "react";
import { Link } from "react-router";
import { Alert, Card, Field, Row } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { hashFile } from "../lib/hash.js";
import { formatDateTime } from "../lib/labels.js";

export default function VerifyPage() {
  const [documentHash, setDocumentHash] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleFileChange(event) {
    const file = event.target.files[0];
    setResult(null);
    setError("");
    setDocumentHash("");
    if (!file) return;

    setBusy(true);
    try {
      const hash = await hashFile(file);
      setDocumentHash(hash);
      setResult(await api.verifyDocument(hash));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const registrations = result?.registrations ?? [];
  const hasValid = registrations.some((registration) => registration.status === "completed");

  return (
    <div className="space-y-4">
      <Card title="Verifica un documento">
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Scegli il PDF che hai ricevuto. Il file resta sul tuo computer: viene calcolata la sua impronta e
            si controlla se è registrata sulla blockchain.
          </p>
          <Field label="Documento PDF">
            <input type="file" accept="application/pdf" onChange={handleFileChange} className="text-sm" />
          </Field>
          {documentHash && (
            <dl className="text-sm">
              <Row label="Impronta del documento (SHA-256)" value={documentHash} />
            </dl>
          )}
          {busy && <p className="text-sm text-slate-500">Controllo in corso…</p>}
        </div>
      </Card>

      {error && <Alert>{error}</Alert>}

      {result?.registered && hasValid && (
        <Alert kind="success">
          Documento integro: la sua impronta è registrata sulla blockchain. Il file è identico a quello
          firmato.
        </Alert>
      )}
      {result?.registered && !hasValid && (
        <Alert kind="warning">
          Il file è identico a quello firmato, ma la firma è stata <strong>revocata</strong> con l'accordo di
          tutti i firmatari: il documento non è più valido.
        </Alert>
      )}

      {registrations.map((registration) => (
        <Card
          key={registration.chainSessionId}
          title={registration.status === "revoked" ? "Registrazione revocata" : "Registrazione"}
        >
          <dl className="space-y-1 text-sm">
            <Row label="Stato" value={registration.status === "revoked" ? "Revocata" : "Completata"} />
            {registration.completedAt && (
              <Row label="Registrata il" value={formatDateTime(registration.completedAt)} />
            )}
            {registration.revokedAt && <Row label="Revocata il" value={formatDateTime(registration.revokedAt)} />}
            <Row label="Firmatari" value={registration.signers.join(", ")} />
            <Row label="Id della sessione" value={registration.chainSessionId} />
            {registration.txHash && <Row label="Transazione di registrazione" value={registration.txHash} />}
            {registration.revokeTxHash && (
              <Row label="Transazione di revoca" value={registration.revokeTxHash} />
            )}
            {registration.reasonsHash && (
              <Row label="Impronta dei motivi della revoca" value={registration.reasonsHash} />
            )}
            <Row label="Contratto" value={result.contractAddress} />
            <Row label="Rete (chainId)" value={String(result.chainId)} />
          </dl>
          <p className="mt-2 text-sm">
            <Link to={`/verifica/${registration.chainSessionId}`} className="underline">
              Apri la pagina pubblica di questa registrazione
            </Link>
          </p>
        </Card>
      ))}

      {result && !result.registered && result.missingFromChain && (
        <Alert kind="warning">
          Questo documento risulta firmato nell'archivio di Unstamp, ma la registrazione non si trova sulla
          blockchain. In questo progetto didattico succede quando la rete locale di prova viene azzerata.
        </Alert>
      )}

      {result && !result.registered && !result.missingFromChain && (
        <Alert>
          Nessuna registrazione trovata per questo file. O non è mai stato firmato con Unstamp, oppure è
          stato modificato dopo la firma (anche un solo carattere cambia l'impronta).
        </Alert>
      )}
    </div>
  );
}
