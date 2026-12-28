// Archivio delle sessioni con ricerca e filtri.
import { ChevronRight, FileText, FolderOpen, Plus, Search, SearchX, X } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router";
import StatusBadge from "../components/StatusBadge.jsx";
import { Alert, Button, buttonClass, EmptyState, Field, inputClass, PageHeader, SkeletonList } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { formatDateTime } from "../lib/labels.js";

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
    <div className="space-y-6">
      <PageHeader
        eyebrow="Archivio"
        title="I miei documenti"
        description="Le sessioni di firma che hai creato e quelle a cui sei stato invitato."
        actions={
          <Link to="/sessioni/nuova" className={buttonClass("primary")}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nuova sessione
          </Link>
        }
      />

      <section className="animate-entra rounded-2xl border border-riga bg-foglio p-4 sm:p-5">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="sm:col-span-2 lg:col-span-4">
            <Field label="Cerca" hint="nel titolo o nel nome del file">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-inchiostro-3"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  maxLength={100}
                  value={filters.q}
                  onChange={(event) => setFilter("q", event.target.value)}
                  className={`${inputClass} !pl-10`}
                />
              </div>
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
          <Button variant="link" icon={X} onClick={() => setFilters(NO_FILTERS)} className="mt-4">
            Togli tutti i filtri
          </Button>
        )}
      </section>

      {error && <Alert>{error}</Alert>}
      {sessions === null && !error && <SkeletonList rows={3} />}
      {sessions?.length === 0 && !filtering && (
        <EmptyState
          icon={FolderOpen}
          title="Ancora nessun documento"
          action={
            <Link to="/sessioni/nuova" className={buttonClass("confirm")}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              Nuova sessione
            </Link>
          }
        >
          Non partecipi ancora a nessuna sessione. Creane una, oppure aspetta un invito.
        </EmptyState>
      )}
      {sessions?.length === 0 && filtering && (
        <EmptyState icon={SearchX} title="Nessun risultato">
          Nessun documento corrisponde alla ricerca.
        </EmptyState>
      )}
      {sessions?.length > 0 && (
        <p className="font-mono text-xs tracking-wider text-inchiostro-3 uppercase">
          {sessions.length === 1 ? "1 documento" : `${sessions.length} documenti`}
        </p>
      )}

      <ul className="space-y-3">
        {sessions?.map((session) => {
          const me = session.participants.find((participant) => participant.email === user.email);
          const signedCount = session.participants.filter((participant) => participant.signed).length;
          return (
            <li key={session.id}>
              <Link
                to={`/sessioni/${session.id}`}
                className="group flex animate-entra items-start gap-4 rounded-2xl border border-riga bg-foglio p-4 transition duration-200 hover:-translate-y-0.5 hover:border-timbro hover:shadow-[0_18px_30px_-22px_var(--color-timbro)] sm:p-5"
              >
                <span className="hidden h-12 w-12 shrink-0 place-items-center rounded-xl bg-carta text-inchiostro-2 transition group-hover:bg-timbro group-hover:text-foglio sm:grid">
                  <FileText className="h-5 w-5" aria-hidden="true" />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                    <p className="font-display text-xl leading-snug font-semibold break-words">{session.title}</p>
                    <StatusBadge status={session.status} />
                  </div>
                  <p className="mt-1.5 text-sm text-inchiostro-2">
                    {session.fileName} · creata il {formatDateTime(session.createdAt)} ·{" "}
                    {me.role === "creator" ? "l'hai creata tu" : "sei stato invitato"}
                    {session.status === "collecting" && session.expiresAt
                      ? ` · scade il ${formatDateTime(session.expiresAt)}`
                      : ""}
                  </p>
                  {session.registration && (
                    <p className="mt-1 text-xs break-all text-inchiostro-3">
                      Registrata il {formatDateTime(session.registration.completedAt)} · transazione{" "}
                      <span className="font-mono">{session.registration.txHash ?? "non disponibile"}</span>
                    </p>
                  )}
                  {session.revocation?.revokedAt && (
                    <p className="mt-1 text-xs text-inchiostro-3">
                      Revocata il {formatDateTime(session.revocation.revokedAt)}
                    </p>
                  )}

                  <div className="mt-3 flex items-center gap-3">
                    <div className="h-1.5 w-28 overflow-hidden rounded-full bg-carta-scura">
                      <div
                        className="h-full rounded-full bg-timbro transition-all duration-500"
                        style={{ width: `${(signedCount / session.participants.length) * 100}%` }}
                      />
                    </div>
                    <span className="font-mono text-xs text-inchiostro-3">
                      {signedCount} firme su {session.participants.length}
                    </span>
                  </div>
                </div>

                <ChevronRight
                  className="mt-1 h-5 w-5 shrink-0 text-inchiostro-3 transition group-hover:translate-x-1 group-hover:text-timbro"
                  aria-hidden="true"
                />
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
