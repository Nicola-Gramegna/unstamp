// Verifica pubblica di un documento tramite la sua impronta.
import { useState } from "react";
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

      {result?.registered && (
        <>
          <Alert kind="success">
            Documento integro: la sua impronta è registrata sulla blockchain. Il file è identico a quello
            firmato.
          </Alert>
          {result.registrations.map((registration) => (
            <Card key={registration.chainSessionId} title="Registrazione">
              <dl className="space-y-1 text-sm">
                <Row label="Registrata il" value={formatDateTime(registration.completedAt)} />
                <Row label="Firmatari" value={registration.signers.join(", ")} />
                <Row label="Id della sessione" value={registration.chainSessionId} />
                <Row label="Transazione" value={registration.txHash} />
                <Row label="Contratto" value={result.contractAddress} />
                <Row label="Rete (chainId)" value={String(result.chainId)} />
              </dl>
            </Card>
          ))}
        </>
      )}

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
