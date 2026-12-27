// Archivio delle sessioni con ricerca e filtri.
import { useEffect, useState } from "react";
import { Link } from "react-router";
import { Alert, Card } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { formatDateTime, SESSION_STATUS_LABELS } from "../lib/labels.js";

export default function SessionsPage() {
  const { user } = useAuth();
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .listSessions()
      .then((data) => setSessions(data.sessions))
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Le mie sessioni</h2>
        <Link to="/sessioni/nuova" className="rounded bg-slate-900 px-4 py-2 text-sm font-medium text-white">
          Nuova sessione
        </Link>
      </div>

      {error && <Alert>{error}</Alert>}
      {sessions === null && !error && <p className="text-sm text-slate-500">Caricamento…</p>}
      {sessions?.length === 0 && (
        <Alert kind="info">Non partecipi ancora a nessuna sessione. Creane una, oppure aspetta un invito.</Alert>
      )}

      {sessions?.map((session) => {
        const me = session.participants.find((participant) => participant.email === user.email);
        return (
          <Card key={session.id}>
            <Link to={`/sessioni/${session.id}`} className="block">
              <p className="font-medium underline">{session.title}</p>
              <p className="text-sm text-slate-600">{SESSION_STATUS_LABELS[session.status]}</p>
              <p className="text-xs text-slate-500">
                Creata il {formatDateTime(session.createdAt)} ·{" "}
                {me.role === "creator" ? "l'hai creata tu" : "sei stato invitato"} ·{" "}
                {session.participants.filter((participant) => participant.signed).length} firme su{" "}
                {session.participants.length}
                {session.status === "collecting" && session.expiresAt
                  ? ` · scade il ${formatDateTime(session.expiresAt)}`
                  : ""}
              </p>
            </Link>
          </Card>
        );
      })}
    </div>
  );
}
