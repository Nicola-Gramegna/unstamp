// Creazione di una sessione: documento, invitati e bozza dell'invito.
import { useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Card, Field, inputClass, Row } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { hashFile } from "../lib/hash.js";
import { parseInvitees } from "../lib/invitees.js";

export default function NewSessionPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isMedical, setIsMedical] = useState(false);
  const [inviteesText, setInviteesText] = useState("");
  const [file, setFile] = useState(null);
  const [documentHash, setDocumentHash] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleFileChange(event) {
    const chosen = event.target.files[0] ?? null;
    setFile(chosen);
    setDocumentHash(chosen ? await hashFile(chosen) : "");
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const { session } = await api.createSession({
        title,
        description,
        isMedical,
        invitees: parseInvitees(inviteesText),
        documentHash,
        file,
      });
      navigate(`/sessioni/${session.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Nuova sessione di firma">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="Documento" hint="un file PDF, al massimo 10 MB">
          <input type="file" accept="application/pdf" required onChange={handleFileChange} className="text-sm" />
        </Field>
        {documentHash && (
          <dl className="text-sm">
            <Row label="Impronta del documento (SHA-256)" value={documentHash} />
          </dl>
        )}
        <Field label="Titolo">
          <input
            required
            maxLength={120}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Breve descrizione" hint="facoltativa">
          <textarea
            rows={3}
            maxLength={1000}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            className={inputClass}
          />
        </Field>
        <label className="flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            checked={isMedical}
            onChange={(event) => setIsMedical(event.target.checked)}
            className="mt-1"
          />
          <span>
            <span className="font-medium">Documento medico</span>
            <span className="block text-slate-500">
              Se spuntata, all'intelligenza artificiale vanno solo titolo e descrizione, mai il contenuto.
            </span>
          </span>
        </label>
        <Field label="E-mail degli invitati" hint="una per riga, oppure separate da virgole">
          <textarea
            rows={3}
            required
            value={inviteesText}
            onChange={(event) => setInviteesText(event.target.value)}
            className={inputClass}
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy || !documentHash}>
          Crea la sessione
        </Button>
      </form>
    </Card>
  );
}
