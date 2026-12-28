// Pagina pubblica raggiunta dal codice QR dell'attestato.
import { ArrowRight, Blocks, ScanLine } from "lucide-react";
import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import Verdict from "../components/Verdict.jsx";
import {
  Alert,
  Card,
  dataListClass,
  Field,
  FilePicker,
  Loading,
  PageHeader,
  Row,
} from "../components/ui.jsx";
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
  if (!status) return <Loading>Controllo sulla blockchain…</Loading>;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Pagina pubblica · dal codice QR"
        title="Stato della registrazione"
        description="Qui c'è solo ciò che è scritto sulla blockchain: nessun nome, nessun titolo, nessun contenuto."
      />

      {status.registered && (
        <>
          {status.status === "revoked" ? (
            <Verdict kind="revoked" title="Sessione revocata">
              Questa sessione di firma è stata <strong>revocata</strong> con l'accordo di tutti i firmatari
              indicati: il documento con l'impronta riportata qui sotto non è più valido.
            </Verdict>
          ) : (
            <Verdict kind="success" title="Registrata sulla blockchain">
              Questa sessione di firma è registrata sulla blockchain: tutti i firmatari indicati hanno
              firmato il documento con l'impronta riportata qui sotto.
            </Verdict>
          )}
          <Card title="Dati pubblici" icon={Blocks}>
            <dl className={dataListClass}>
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
          <Card title="Hai il documento? Controllalo" icon={ScanLine}>
            <div className="space-y-4">
              <p className="text-sm text-inchiostro-2">
                Scegli il PDF: il file resta sul tuo computer, viene solo calcolata la sua impronta.
              </p>
              <Field label="Documento PDF">
                <FilePicker placeholder="Scegli il PDF da confrontare" accept="application/pdf" onChange={handleFileChange} />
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
        <Verdict kind="warning" title="Registrazione non trovata sulla blockchain">
          Questa sessione risulta nell'archivio di Unstamp, ma la registrazione non si trova sulla
          blockchain. In questo progetto didattico succede quando la rete locale di prova viene azzerata.
        </Verdict>
      )}

      {!status.registered && !status.missingFromChain && (
        <Verdict kind="error" title="Nessuna registrazione">
          Nessuna registrazione trovata con questo codice. Controlla di aver aperto l'indirizzo completo.
        </Verdict>
      )}

      <p className="text-sm">
        <Link
          to="/verifica"
          className="inline-flex items-center gap-1.5 font-semibold text-timbro underline decoration-timbro/40 underline-offset-4 hover:decoration-timbro"
        >
          Verifica un altro documento caricando il PDF
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
