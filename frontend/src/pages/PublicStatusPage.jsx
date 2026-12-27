// Pagina pubblica raggiunta dal codice QR dell'attestato.
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import { Alert, Card, Field, Row } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { hashFile } from "../lib/hash.js";
import { formatDateTime } from "../lib/labels.js";

export default function PublicStatusPage() {
  const { chainSessionId } = useParams();
  const [status, setStatus] = useState(null);
  const [error, setError] = useState("");
  const [fileMatches, setFileMatches] = useState(null);

  useEffect(() => {
    setStatus(null);
    setError("");
    api
      .getPublicStatus(chainSessionId)
      .then(setStatus)
      .catch((err) => setError(err.message));
  }, [chainSessionId]);

  async function handleFileChange(event) {
    const file = event.target.files[0];
    if (!file) {
      setFileMatches(null);
      return;
    }
    setFileMatches((await hashFile(file)) === status.documentHash);
  }

  if (error) return <Alert>{error}</Alert>;
  if (!status) return <p className="text-sm text-slate-500">Controllo sulla blockchain…</p>;

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold">Stato della registrazione</h2>

      {status.registered && (
        <>
          {status.status === "revoked" ? (
            <Alert kind="warning">
              Questa sessione di firma è stata <strong>revocata</strong> con l'accordo di tutti i firmatari
              indicati: il documento con l'impronta riportata qui sotto non è più valido.
            </Alert>
          ) : (
            <Alert kind="success">
              Questa sessione di firma è registrata sulla blockchain: tutti i firmatari indicati hanno
              firmato il documento con l'impronta riportata qui sotto.
            </Alert>
          )}
          <Card title="Dati pubblici">
            <dl className="space-y-1 text-sm">
              <Row label="Stato" value={status.status === "revoked" ? "Revocata" : "Completata"} />
              {status.completedAt && <Row label="Registrata il" value={formatDateTime(status.completedAt)} />}
              {status.revokedAt && <Row label="Revocata il" value={formatDateTime(status.revokedAt)} />}
              {status.reasonsHash && <Row label="Impronta dei motivi della revoca" value={status.reasonsHash} />}
              <Row label="Firmatari" value={status.signers.join(", ")} />
              <Row label="Impronta del documento (SHA-256)" value={status.documentHash} />
              <Row label="Id della sessione" value={status.chainSessionId} />
              <Row label="Contratto" value={status.contractAddress} />
              <Row label="Rete (chainId)" value={String(status.chainId)} />
            </dl>
          </Card>
          <Card title="Hai il documento? Controllalo">
            <div className="space-y-3">
              <p className="text-sm text-slate-600">
                Scegli il PDF: il file resta sul tuo computer, viene solo calcolata la sua impronta.
              </p>
              <Field label="Documento PDF">
                <input type="file" accept="application/pdf" onChange={handleFileChange} className="text-sm" />
              </Field>
              {fileMatches === true && (
                <Alert kind="success">Il file è identico a quello firmato: l'impronta corrisponde.</Alert>
              )}
              {fileMatches === false && (
                <Alert>
                  Il file NON corrisponde: è un altro documento, oppure è stato modificato dopo la firma.
                </Alert>
              )}
            </div>
          </Card>
        </>
      )}

      {!status.registered && status.missingFromChain && (
        <Alert kind="warning">
          Questa sessione risulta nell'archivio di Unstamp, ma la registrazione non si trova sulla
          blockchain. In questo progetto didattico succede quando la rete locale di prova viene azzerata.
        </Alert>
      )}

      {!status.registered && !status.missingFromChain && (
        <Alert>Nessuna registrazione trovata con questo codice. Controlla di aver aperto l'indirizzo completo.</Alert>
      )}

      <p className="text-sm">
        <Link to="/verifica" className="underline">
          Verifica un altro documento caricando il PDF
        </Link>
      </p>
    </div>
  );
}
