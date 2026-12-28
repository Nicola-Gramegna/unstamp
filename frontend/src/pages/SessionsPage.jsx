// Archivio delle sessioni con ricerca e filtri.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert, Card, Field, inputClass } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { formatDateTime, SESSION_STATUS_LABELS } from "../lib/labels.js";

const NO_FILTERS = { q: "", group: "", role: "", from: "", to: "" };

export default function SessionsPage() {
  const { user } = useAuth();
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api
        .listSessions(filters)
        .then((data) => {
          if (cancelled) return;
          setSessions(data.sessions);
          setError("");
        })
        .catch((err) => !cancelled && setError(err.message));
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [filters]);

  function setFilter(name, value) {
    setFilters({ ...filters, [name]: value });
  }

  const filtering = Object.values(filters).some((value) => value !== "");

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">I miei documenti</h2>
        <Link to="/sessioni/nuova" className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white">
          Nuova sessione
        </Link>
      </div>

      <Card>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Field label="Cerca" hint="nel titolo o nel nome del file">
              <input
                type="search"
                maxLength={100}
                value={filters.q}
                onChange={(event) => setFilter("q", event.target.value)}
                className={inputClass}
              />
            </Field>
          </div>
          <Field label="Stato">
            <select value={filters.group} onChange={(event) => setFilter("group", event.target.value)} className={inputClass}>
              <option value="">Tutti</option>
              <option value="open">In corso</option>
              <option value="completed">Registrate sulla blockchain</option>
              <option value="revoked">Revocate</option>
              <option value="closed">Chiuse senza registrazione</option>
            </select>
          </Field>
          <Field label="Ruolo">
            <select value={filters.role} onChange={(event) => setFilter("role", event.target.value)} className={inputClass}>
              <option value="">Tutte</option>
              <option value="creator">Create da me</option>
              <option value="invitee">Ricevute (sono stato invitato)</option>
            </select>
          </Field>
          <Field label="Create dal">
            <input
              type="date"
              value={filters.from}
              onChange={(event) => setFilter("from", event.target.value)}
              className={inputClass}
            />
          </Field>
          <Field label="Create fino al">
            <input
              type="date"
              value={filters.to}
              onChange={(event) => setFilter("to", event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        {filtering && (
          <button type="button" onClick={() => setFilters(NO_FILTERS)} className="mt-3 text-sm underline">
            Togli tutti i filtri
          </button>
        )}
      </Card>

      {error && <Alert>{error}</Alert>}
      {sessions === null && !error && <p className="text-sm text-slate-500">Caricamento…</p>}
      {sessions?.length === 0 && !filtering && (
        <Alert kind="info">Non partecipi ancora a nessuna sessione. Creane una, oppure aspetta un invito.</Alert>
      )}
      {sessions?.length === 0 && filtering && (
        <Alert kind="info">Nessun documento corrisponde alla ricerca.</Alert>
      )}
      {sessions?.length > 0 && (
        <p className="text-sm text-slate-500">
          {sessions.length === 1 ? "1 documento" : `${sessions.length} documenti`}
        </p>
      )}

      {sessions?.map((session) => {
        const me = session.participants.find((participant) => participant.email === user.email);
        return (
          <Card key={session.id}>
            <Link to={`/sessioni/${session.id}`} className="block">
              <p className="font-medium underline">{session.title}</p>
              <p className="text-sm text-slate-600">{SESSION_STATUS_LABELS[session.status]}</p>
              <p className="text-xs text-slate-500">
                {session.fileName} · creata il {formatDateTime(session.createdAt)} ·{" "}
                {me.role === "creator" ? "l'hai creata tu" : "sei stato invitato"} ·{" "}
                {session.participants.filter((participant) => participant.signed).length} firme su{" "}
                {session.participants.length}
                {session.status === "collecting" && session.expiresAt
                  ? ` · scade il ${formatDateTime(session.expiresAt)}`
                  : ""}
              </p>
              {session.registration && (
                <p className="break-all text-xs text-slate-500">
                  Registrata il {formatDateTime(session.registration.completedAt)} · transazione{" "}
                  <span className="font-mono">{session.registration.txHash ?? "non disponibile"}</span>
                </p>
              )}
              {session.revocation?.revokedAt && (
                <p className="text-xs text-slate-500">Revocata il {formatDateTime(session.revocation.revokedAt)}</p>
              )}
            </Link>
          </Card>
        );
      })}
    </div>
  );
}
