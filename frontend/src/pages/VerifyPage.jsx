// Verifica pubblica di un documento tramite la sua impronta.
import { ArrowRight, Blocks, Fingerprint, ShieldCheck } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import Verdict from "../components/Verdict.jsx";
import {
  Alert,
  Card,
  dataListClass,
  Eyebrow,
  Field,
  FilePicker,
  Loading,
  PageHeader,
  Row,
} from "../components/ui.jsx";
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
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader
        eyebrow="Verifica pubblica"
        title="Verifica un documento"
        description="Scegli il PDF che hai ricevuto. Il file resta sul tuo computer: viene calcolata la sua impronta e si controlla se è registrata sulla blockchain."
      />

      <Card>
        <div className="space-y-5">
          <Field label="Documento PDF">
            <FilePicker placeholder="Scegli il PDF da controllare" accept="application/pdf" onChange={handleFileChange} />
          </Field>
          <p className="flex items-center gap-2 text-xs text-inchiostro-3">
            <ShieldCheck className="h-4 w-4 shrink-0 text-timbro" aria-hidden="true" />
            Il file non viene inviato: dal browser esce solo l'impronta.
          </p>
          {documentHash && (
            <div className="flex animate-entra items-start gap-3 rounded-xl border border-timbro/30 bg-timbro-chiaro/40 p-4">
              <Fingerprint className="mt-0.5 h-5 w-5 shrink-0 text-timbro" aria-hidden="true" />
              <div className="min-w-0">
                <Eyebrow className="!text-timbro-scuro">Impronta del documento (SHA-256)</Eyebrow>
                <p className="mt-1 font-mono text-xs leading-relaxed break-all">{documentHash}</p>
              </div>
            </div>
          )}
          {busy && <Loading>Controllo in corso…</Loading>}
        </div>
      </Card>

      {error && <Alert>{error}</Alert>}

      {result?.registered && hasValid && (
        <Verdict kind="success" title="Documento integro">
          Documento integro: la sua impronta è registrata sulla blockchain. Il file è identico a quello
          firmato.
        </Verdict>
      )}
      {result?.registered && !hasValid && (
        <Verdict kind="revoked" title="Firma revocata">
          Il file è identico a quello firmato, ma la firma è stata <strong>revocata</strong> con l'accordo di
          tutti i firmatari: il documento non è più valido.
        </Verdict>
      )}

      {registrations.map((registration) => (
        <Card
          key={registration.chainSessionId}
          icon={Blocks}
          title={registration.status === "revoked" ? "Registrazione revocata" : "Registrazione"}
        >
          <dl className={dataListClass}>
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
          <p className="mt-4 border-t border-dashed border-riga pt-4 text-sm">
            <Link
              to={`/verifica/${registration.chainSessionId}`}
              className="inline-flex items-center gap-1.5 font-semibold text-timbro underline decoration-timbro/40 underline-offset-4 hover:decoration-timbro"
            >
              Apri la pagina pubblica di questa registrazione
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </p>
        </Card>
      ))}

      {result && !result.registered && result.missingFromChain && (
        <Verdict kind="warning" title="Registrazione non trovata sulla blockchain">
          Questo documento risulta firmato nell'archivio di Unstamp, ma la registrazione non si trova sulla
          blockchain. In questo progetto didattico succede quando la rete locale di prova viene azzerata.
        </Verdict>
      )}

      {result && !result.registered && !result.missingFromChain && (
        <Verdict kind="error" title="Nessuna registrazione">
          Nessuna registrazione trovata per questo file. O non è mai stato firmato con Unstamp, oppure è
          stato modificato dopo la firma (anche un solo carattere cambia l'impronta).
        </Verdict>
      )}
    </div>
  );
}
