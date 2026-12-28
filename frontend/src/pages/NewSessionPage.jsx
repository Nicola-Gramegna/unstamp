// Creazione di una sessione: documento, invitati e bozza dell'invito.
import { ArrowLeft, Check, Fingerprint, Send, Sparkles, Stethoscope, UsersRound } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Alert, Button, Card, Eyebrow, Field, FilePicker, inputClass, PageHeader } from "../components/ui.jsx";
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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Nuova sessione"
        title="Fai firmare un documento"
        description="Prima il documento e gli invitati, poi rivedi l'invito proposto dall'intelligenza artificiale."
      >
        <StepIndicator current={draft ? 2 : 1} />
      </PageHeader>

      <div className={draft ? "hidden" : ""}>
        <Card title="Nuova sessione di firma (passo 1 di 2)">
          <form onSubmit={handleDraft} className="space-y-6">
            <Field label="Documento" hint="un PDF (al massimo 10 MB) oppure una foto del documento">
              <FilePicker
                fileName={file?.name}
                placeholder="Scegli il PDF o la foto"
                accept="application/pdf,image/*"
                required
                onChange={handleFileChange}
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
              <div className="flex animate-entra items-start gap-3 rounded-xl border border-timbro/30 bg-timbro-chiaro/40 p-4">
                <Fingerprint className="mt-0.5 h-5 w-5 shrink-0 text-timbro" aria-hidden="true" />
                <div className="min-w-0">
                  <Eyebrow className="!text-timbro-scuro">Impronta del documento (SHA-256)</Eyebrow>
                  <p className="mt-1 font-mono text-xs leading-relaxed break-all">{documentHash}</p>
                </div>
              </div>
            )}

            <div className="grid gap-6 border-t border-dashed border-riga pt-6 lg:grid-cols-2">
              <div className="space-y-6">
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
              </div>
              <div className="space-y-6">
                <Field label="E-mail degli invitati" hint="una per riga, oppure separate da virgole">
                  <textarea
                    rows={3}
                    required
                    value={inviteesText}
                    onChange={(event) => setInviteesText(event.target.value)}
                    className={`${inputClass} font-mono !text-xs leading-relaxed`}
                  />
                </Field>
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-riga bg-white p-4 text-sm transition hover:border-inchiostro-3 has-[:checked]:border-timbro has-[:checked]:bg-timbro-chiaro/40">
                  <input
                    type="checkbox"
                    checked={isMedical}
                    onChange={(event) => setIsMedical(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-timbro"
                  />
                  <span>
                    <span className="flex items-center gap-1.5 font-semibold">
                      <Stethoscope className="h-4 w-4 text-timbro" aria-hidden="true" />
                      Documento medico
                    </span>
                    <span className="mt-0.5 block text-inchiostro-2">
                      Se spuntata, all'intelligenza artificiale vanno solo titolo e descrizione, mai il contenuto.
                    </span>
                  </span>
                </label>
              </div>
            </div>

            <p className="flex items-start gap-2.5 rounded-xl bg-carta px-4 py-3 text-sm text-inchiostro-2">
              <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-timbro" aria-hidden="true" />
              <span>
                Al passo successivo un modello di intelligenza artificiale (Gemini) propone il testo dell'invito.
                {isMedical
                  ? " Riceverà solo titolo e descrizione."
                  : " Riceverà titolo, descrizione e testo del documento: usa solo documenti con dati inventati."}
              </span>
            </p>
            {!draft && error && <Alert>{error}</Alert>}
            <Button type="submit" icon={Sparkles} loading={busy} disabled={busy || !documentHash}>
              {busy ? "Preparo l'invito…" : "Prepara l'invito"}
            </Button>
          </form>
        </Card>
      </div>

      {draft && (
        <Card title="Rivedi l'invito (passo 2 di 2)">
          <form onSubmit={handleCreate} className="space-y-6">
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

            <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
              <div className="space-y-5">
                <div className="rounded-xl border border-riga bg-carta/60 p-4 text-sm">
                  <p className="flex items-center gap-2 font-semibold">
                    <Sparkles className="h-4 w-4 text-timbro" aria-hidden="true" />
                    Riassunto del documento
                  </p>
                  <p className="mt-2 leading-relaxed whitespace-pre-line text-inchiostro-2">{draft.summary}</p>
                </div>
                <div className="rounded-xl border border-riga bg-carta/60 p-4 text-sm">
                  <p className="flex items-center gap-2 font-semibold">
                    <UsersRound className="h-4 w-4 text-timbro" aria-hidden="true" />
                    Destinatari
                  </p>
                  <p className="mt-2 font-mono text-xs leading-relaxed break-all text-inchiostro-2">
                    Invitati: {parseInvitees(inviteesText).join(", ")}
                  </p>
                </div>
              </div>

              <div className="space-y-6">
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
                    rows={10}
                    required
                    maxLength={5000}
                    value={inviteBody}
                    onChange={(event) => setInviteBody(event.target.value)}
                    className={`${inputClass} leading-relaxed`}
                  />
                </Field>
              </div>
            </div>

            {error && <Alert>{error}</Alert>}
            <div className="flex flex-wrap items-center gap-5 border-t border-dashed border-riga pt-6">
              <Button type="submit" variant="confirm" icon={Send} loading={busy} disabled={busy}>
                Conferma e invia gli inviti
              </Button>
              <Button
                variant="link"
                icon={ArrowLeft}
                onClick={() => {
                  setDraft(null);
                  setError("");
                }}
                disabled={busy}
              >
                Torna ai dati della sessione
              </Button>
            </div>
          </form>
        </Card>
      )}
    </div>
  );
}

function StepIndicator({ current }) {
  const steps = ["Documento e invitati", "Rivedi l'invito"];
  return (
    <ol className="mt-5 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {steps.map((label, index) => {
        const number = index + 1;
        const done = number < current;
        const active = number === current;
        return (
          <li key={label} className="flex items-center gap-3">
            {index > 0 && <span className={`h-px w-8 ${done || active ? "bg-timbro" : "bg-riga"}`} />}
            <span
              className={`grid h-7 w-7 place-items-center rounded-full font-mono text-xs font-semibold transition ${
                done ? "bg-ok text-foglio" : active ? "bg-timbro text-foglio" : "bg-carta-scura text-inchiostro-3"
              }`}
            >
              {done ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : number}
            </span>
            <span className={active ? "font-semibold" : "text-inchiostro-3"}>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
