// Profilo e controllo simulato con badge verificato.
import { useState } from "react";
import { Alert, Button, Card, Field, inputClass, Row, VerifiedBadge } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { formatDateTime, PROFILE_TYPE_LABELS } from "../lib/labels.js";

const PROFILE_FORMS = {
  user: {
    document: "un documento d'identità",
    fields: [
      { name: "fullName", label: "Nome e cognome" },
      { name: "documentNumber", label: "Numero del documento", hint: "da 5 a 20 lettere o cifre" },
    ],
  },
  organization: {
    document: "la visura camerale",
    fields: [
      { name: "companyName", label: "Ragione sociale" },
      { name: "vatNumber", label: "Partita IVA", hint: "11 cifre" },
    ],
  },
  professional: {
    document: "il certificato di iscrizione all'albo",
    fields: [
      { name: "fullName", label: "Nome e cognome" },
      { name: "register", label: "Albo o ordine" },
      { name: "registrationNumber", label: "Numero di iscrizione" },
    ],
  },
};

export default function ProfilePage() {
  const { user, setUser } = useAuth();
  const form = PROFILE_FORMS[user.profileType];
  const [declared, setDeclared] = useState({});
  const [file, setFile] = useState(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setNotes("");
    setBusy(true);
    try {
      const result = await api.verifyProfile({ declared, file });
      setUser(result.user);
      setNotes(result.notes);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const { verification } = user;

  return (
    <div className="space-y-4">
      <Card title="Il mio profilo">
        <dl className="space-y-1 text-sm">
          <Row label="Nome" value={user.name} />
          <Row label="E-mail" value={user.email} />
          <Row label="Tipo di profilo" value={PROFILE_TYPE_LABELS[user.profileType]} />
          <Row label="Wallet" value={user.walletAddress ?? "non collegato"} />
        </dl>
        <p className="mt-3 text-sm">
          {user.verified ? (
            <VerifiedBadge />
          ) : (
            <span className="text-slate-600">Profilo non ancora verificato.</span>
          )}
        </p>
        {verification && (
          <p className="mt-1 text-xs text-slate-500">
            Ultimo controllo: {formatDateTime(verification.checkedAt)}, esito{" "}
            {verification.status === "verified" ? "positivo" : "negativo"}
            {verification.source === "finta"
              ? " (controllo simulato: l'intelligenza artificiale non era disponibile)"
              : " (controllo fatto dall'intelligenza artificiale)"}
            .
          </p>
        )}
      </Card>

      <Card title="Controllo del profilo">
        <form onSubmit={handleSubmit} className="space-y-4">
          <Alert kind="warning">
            Progetto didattico: carica solo <strong>documenti finti</strong>, mai quelli veri. Il controllo è simulato:
            serve a distinguere i ruoli, non verifica l'identità reale. Se l'intelligenza artificiale è
            attiva, il documento viene inviato a Gemini (Google) per il confronto. Il server non conserva
            né il documento né i dati che scrivi qui: salva soltanto l'esito.
          </Alert>
          <p className="text-sm">
            Carica {form.document} e scrivi gli stessi dati che vi compaiono.
          </p>
          {form.fields.map((field) => (
            <Field key={field.name} label={field.label} hint={field.hint}>
              <input
                required
                value={declared[field.name] ?? ""}
                onChange={(event) => setDeclared({ ...declared, [field.name]: event.target.value })}
                className={inputClass}
              />
            </Field>
          ))}
          <Field label="Documento di supporto" hint="PDF, PNG o JPEG, al massimo 5 MB">
            <input
              type="file"
              accept="application/pdf,image/png,image/jpeg"
              required
              onChange={(event) => setFile(event.target.files[0] ?? null)}
              className="text-sm"
            />
          </Field>
          {error && <Alert>{error}</Alert>}
          {notes && <Alert kind={user.verified ? "success" : "warning"}>Esito: {notes}</Alert>}
          <Button type="submit" disabled={busy || !file}>
            {busy ? "Controllo in corso…" : "Fai controllare il profilo"}
          </Button>
        </form>
      </Card>
    </div>
  );
}
