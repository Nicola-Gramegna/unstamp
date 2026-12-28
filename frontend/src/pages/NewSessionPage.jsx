// Creazione di una sessione: documento, invitati e bozza dell'invito.
import { useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Card, Field, inputClass, Row } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { hashFile } from "../lib/hash.js";
import { parseInvitees } from "../lib/invitees.js";
import { isImageFile, photoToPdfFile } from "../lib/photoToPdf.js";

export default function NewSessionPage() {
  const navigate = useNavigate();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [isMedical, setIsMedical] = useState(false);
  const [inviteesText, setInviteesText] = useState("");
  const [file, setFile] = useState(null);
  const [documentHash, setDocumentHash] = useState("");
  const [fromPhoto, setFromPhoto] = useState(false);
  const [draft, setDraft] = useState(null);
  const [inviteSubject, setInviteSubject] = useState("");
  const [inviteBody, setInviteBody] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleFileChange(event) {
    const chosen = event.target.files[0] ?? null;
    setError("");
    setFile(null);
    setDocumentHash("");
    setFromPhoto(false);
    if (!chosen) return;
    try {
      const isPhoto = isImageFile(chosen);
      const pdfFile = isPhoto ? await photoToPdfFile(chosen) : chosen;
      setFile(pdfFile);
      setFromPhoto(isPhoto);
      setDocumentHash(await hashFile(pdfFile));
    } catch (err) {
      setError(err.message);
    }
  }

  async function handleDraft(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result = await api.draftInvitation({ title, description, isMedical, file });
      setDraft(result);
      setInviteSubject(result.subject);
      setInviteBody(result.body);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCreate(event) {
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
        inviteSubject,
        inviteBody,
      });
      navigate(`/sessioni/${session.id}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <div className={draft ? "hidden" : ""}>
        <Card title="Nuova sessione di firma (passo 1 di 2)">
          <form onSubmit={handleDraft} className="space-y-4">
            <Field label="Documento" hint="un PDF (al massimo 10 MB) oppure una foto del documento">
              <input
                type="file"
                accept="application/pdf,image/*"
                required
                onChange={handleFileChange}
                className="text-sm"
              />
            </Field>
            {fromPhoto && file && (
              <Alert kind="info">
                La foto è stata convertita in PDF qui nel browser ({file.name}, {Math.ceil(file.size / 1024)} kB):
                al server arriva solo il PDF, la foto resta sul tuo dispositivo. È questo PDF il documento che
                verrà firmato.
              </Alert>
            )}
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
            <p className="text-sm text-slate-500">
              Al passo successivo un modello di intelligenza artificiale (Gemini) propone il testo dell'invito.
              {isMedical
                ? " Riceverà solo titolo e descrizione."
                : " Riceverà titolo, descrizione e testo del documento: usa solo documenti con dati inventati."}
            </p>
            {!draft && error && <Alert>{error}</Alert>}
            <Button type="submit" disabled={busy || !documentHash}>
              {busy ? "Preparo l'invito…" : "Prepara l'invito"}
            </Button>
          </form>
        </Card>
      </div>

      {draft && (
        <Card title="Rivedi l'invito (passo 2 di 2)">
          <form onSubmit={handleCreate} className="space-y-4">
            {draft.source === "gemini" ? (
              <Alert kind="info">
                Testi proposti dall'intelligenza artificiale: leggili e correggili prima di inviare.
              </Alert>
            ) : (
              <Alert kind="warning">
                L'intelligenza artificiale non è disponibile ({draft.mockReason}): questi sono testi di esempio.
                Puoi modificarli liberamente.
              </Alert>
            )}
            <div className="text-sm">
              <p className="font-medium">Riassunto del documento</p>
              <p className="mt-1 whitespace-pre-line text-slate-700">{draft.summary}</p>
            </div>
            <Field label="Oggetto dell'e-mail">
              <input
                required
                maxLength={150}
                value={inviteSubject}
                onChange={(event) => setInviteSubject(event.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Testo dell'e-mail" hint="il link alla sessione viene aggiunto in fondo">
              <textarea
                rows={8}
                required
                maxLength={5000}
                value={inviteBody}
                onChange={(event) => setInviteBody(event.target.value)}
                className={inputClass}
              />
            </Field>
            <p className="text-sm text-slate-600">Invitati: {parseInvitees(inviteesText).join(", ")}</p>
            {error && <Alert>{error}</Alert>}
            <div className="flex flex-wrap gap-3">
              <Button type="submit" variant="confirm" disabled={busy}>
                Conferma e invia gli inviti
              </Button>
              <button
                type="button"
                onClick={() => {
                  setDraft(null);
                  setError("");
                }}
                disabled={busy}
                className="text-sm underline"
              >
                Torna ai dati della sessione
              </button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}
