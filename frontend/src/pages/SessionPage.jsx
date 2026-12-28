// Pagina della sessione: documento, partecipanti, firma, cronologia e revoca.
import { ArrowLeft, Ban, Check, Clock, Download, FileText, Hourglass, MailCheck, MailX, PenLine, Database, UsersRound, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import RevocationPanel from "../components/RevocationPanel.jsx";
import SessionFeed from "../components/SessionFeed.jsx";
import StatusBadge from "../components/StatusBadge.jsx";
import {
  Alert,
  Avatar,
  Button,
  Card,
  dataListClass,
  Field,
  inputClass,
  Loading,
  PageHeader,
  Row,
  SkeletonList,
  VerifiedBadge,
} from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { hashFile } from "../lib/hash.js";
import { formatDateTime, PARTICIPANT_STATUS_LABELS, SESSION_STATUS_LABELS } from "../lib/labels.js";
import { buildMessageHash } from "../lib/messages.js";
import { connectWallet, isWalletAvailable, readableWalletError, signMessageHash } from "../lib/wallet.js";

export default function SessionPage() {
  const { id } = useParams();
  const { user } = useAuth();
  const [session, setSession] = useState(null);
  const [events, setEvents] = useState([]);
  const [verifiedEmails, setVerifiedEmails] = useState([]);
  const [config, setConfig] = useState(null);
  const [pdf, setPdf] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [declineReason, setDeclineReason] = useState("");

  const loadSession = useCallback(async () => {
    const [sessionData, eventsData] = await Promise.all([api.getSession(id), api.getSessionEvents(id)]);
    setSession(sessionData.session);
    setVerifiedEmails(sessionData.verifiedEmails ?? []);
    setEvents(eventsData.events);
  }, [id]);

  useEffect(() => {
    Promise.all([loadSession(), api.getConfig().then(setConfig)]).catch((err) => setError(err.message));
  }, [loadSession]);

  const documentHash = session?.documentHash;
  const fileAvailable = session?.fileAvailable;
  useEffect(() => {
    if (!documentHash || !fileAvailable) return undefined;
    let url = null;
    let cancelled = false;
    api
      .getSessionDocument(id)
      .then(async (blob) => {
        const hashMatches = (await hashFile(blob)) === documentHash;
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setPdf({ url, hashMatches });
      })
      .catch((err) => setError(err.message));
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [id, documentHash, fileAvailable]);

  const status = session?.status;
  const finalizedAt = session?.finalizedAt;
  useEffect(() => {
    const waitingForFinalEmail = status === "registered" && !finalizedAt;
    const revocationInProgress = status === "revocation_proposed" || status === "revocation_queued";
    if (status !== "collecting" && status !== "queued" && !waitingForFinalEmail && !revocationInProgress) {
      return undefined;
    }
    const timer = setInterval(() => loadSession().catch(() => {}), 4000);
    return () => clearInterval(timer);
  }, [status, finalizedAt, loadSession]);

  if (!session) {
    return error ? <Alert>{error}</Alert> : <SkeletonList rows={3} />;
  }

  const me = session.participants.find((participant) => participant.email === user.email);
  const collecting = session.status === "collecting";
  const canAccept = collecting && me.status === "invited";
  const canSign = collecting && me.status === "accepted" && !me.signed;
  const canCancel =
    collecting && me.role === "creator" && session.participants.every((participant) => !participant.signed);

  const messageHash = config
    ? buildMessageHash({
        action: "SIGN",
        sessionId: session.chainSessionId,
        documentHash: session.documentHash,
        chainId: config.chainId,
        contractAddress: config.contractAddress,
      })
    : "";

  async function handleAccept() {
    setError("");
    setBusy(true);
    try {
      await api.acceptInvitation(id);
      await loadSession();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleDecline() {
    setError("");
    setBusy(true);
    try {
      await api.declineInvitation(id, declineReason);
      await loadSession();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleCancel() {
    if (!window.confirm("Annullare la sessione? Gli invitati verranno avvisati e il documento sarà cancellato."))
      return;
    setError("");
    setBusy(true);
    try {
      await api.cancelSession(id);
      await loadSession();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function handleSign() {
    setError("");
    setBusy(true);
    try {
      const address = await connectWallet();
      if (address !== user.walletAddress) {
        throw new Error(
          `In MetaMask è selezionato un altro account (${address}). Seleziona quello collegato al tuo profilo: ${user.walletAddress}`,
        );
      }
      const signature = await signMessageHash(messageHash);
      await api.signSession(id, signature);
      await loadSession();
    } catch (err) {
      setError(readableWalletError(err));
    } finally {
      setBusy(false);
    }
  }

  const signedCount = session.participants.filter((participant) => participant.signed).length;

  return (
    <div className="space-y-6">
      <Link
        to="/sessioni"
        className="inline-flex items-center gap-1.5 text-sm font-medium text-inchiostro-2 transition hover:text-timbro"
      >
        <ArrowLeft className="h-4 w-4" aria-hidden="true" />
        I miei documenti
      </Link>

      <PageHeader eyebrow="Sessione di firma" title={session.title} description={session.description}>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          <StatusBadge status={session.status} />
          <div className="flex items-center gap-2.5">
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
      </PageHeader>

      {session.status === "registered" && (
        <Alert kind="success">
          Hanno firmato tutti e la sessione è registrata sulla blockchain. Chiunque può vederne lo stato
          nella{" "}
          <Link to={`/verifica/${session.chainSessionId}`} className="underline">
            pagina pubblica della registrazione
          </Link>{" "}
          (la stessa del codice QR), e chi ha il PDF può controllarlo lì.
        </Alert>
      )}
      {session.status === "registered" && !session.finalizedAt && (
        <Alert kind="info">
          Sta per partire l'e-mail finale con il documento e l'attestato. Subito dopo il documento verrà
          cancellato dal server.
        </Alert>
      )}
      {session.finalizedAt && (
        <Alert kind="info">
          Il {formatDateTime(session.finalizedAt)} ogni partecipante ha ricevuto per e-mail il documento e
          l'attestato con il codice QR. Il documento è stato cancellato dal server: la copia da conservare è
          quella ricevuta per e-mail.
        </Alert>
      )}
      {session.status === "queued" && (
        <Alert kind="info">
          Hanno firmato tutti. La registrazione sulla blockchain è in corso: la pagina si aggiorna da sola.
        </Alert>
      )}
      {session.status === "declined" && (
        <Alert kind="warning">
          Un invitato ha rifiutato: la sessione è chiusa e sulla blockchain non è stato scritto nulla. Per
          riprovare, il creatore può aprire una nuova sessione.
        </Alert>
      )}
      {session.status === "cancelled" && (
        <Alert kind="warning">
          Il creatore ha annullato la sessione prima che qualcuno firmasse: sulla blockchain non è stato
          scritto nulla e il documento è stato cancellato dal server.
        </Alert>
      )}
      {session.status === "expired" && (
        <Alert kind="warning">
          Il termine per firmare è passato senza le firme di tutti: la sessione è chiusa e sulla blockchain
          non è stato scritto nulla. Per riprovare, il creatore può aprire una nuova sessione.
        </Alert>
      )}
      {session.status === "failed" && (
        <Alert>La registrazione sulla blockchain non è riuscita: {session.registrationError}</Alert>
      )}

      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Card title="Documento" icon={FileText}>
            {!session.fileAvailable && (
              <p className="flex items-center gap-3 rounded-xl border-2 border-dashed border-riga p-5 text-sm text-inchiostro-2">
                <Ban className="h-5 w-5 shrink-0 text-inchiostro-3" aria-hidden="true" />
                Il documento non è più conservato sul server.
              </p>
            )}
            {session.fileAvailable && !pdf && <Loading>Caricamento del PDF…</Loading>}
            {pdf && (
              <div className="space-y-4">
                {pdf.hashMatches ? (
                  <Alert kind="success">
                    L'impronta del file che stai leggendo corrisponde a quella della sessione.
                  </Alert>
                ) : (
                  <Alert>Attenzione: il file ricevuto NON corrisponde all'impronta della sessione. Non firmare.</Alert>
                )}
                <iframe
                  title="Documento da firmare"
                  src={pdf.url}
                  className="h-[36rem] w-full rounded-xl border border-riga bg-white"
                />
                <a
                  href={pdf.url}
                  download={session.fileName}
                  className="inline-flex items-center gap-2 text-sm font-semibold text-timbro underline decoration-timbro/40 underline-offset-4 hover:decoration-timbro"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  Scarica il PDF
                </a>
              </div>
            )}
          </Card>

          {canAccept && (
            <Card title="Invito" icon={MailCheck} className="!border-timbro/50">
              <p className="mb-4 text-sm text-inchiostro-2">
                Sei stato invitato a firmare questo documento. Leggilo qui sopra, poi accetta oppure rifiuta.
              </p>
              <Button variant="confirm" icon={Check} loading={busy} onClick={handleAccept} disabled={busy}>
                Accetta l'invito
              </Button>
              <div className="mt-6 border-t border-dashed border-riga pt-5">
                <Field label="Se rifiuti, puoi scrivere il motivo" hint="facoltativo">
                  <textarea
                    rows={2}
                    maxLength={500}
                    value={declineReason}
                    onChange={(event) => setDeclineReason(event.target.value)}
                    className={inputClass}
                  />
                </Field>
                <Button variant="danger" icon={MailX} onClick={handleDecline} disabled={busy} className="mt-3">
                  Rifiuta l'invito
                </Button>
              </div>
            </Card>
          )}

          {canSign && (
            <Card title="Firma" icon={PenLine} className="!border-timbro/50">
              <p className="text-sm text-inchiostro-2">
                Leggi il documento qui sopra. Firmando approvi esattamente questi dati. Firmare è gratuito: non
                parte nessuna transazione.
              </p>
              <dl className={`my-4 rounded-xl border border-dashed border-inchiostro/25 bg-carta/70 px-4 ${dataListClass}`}>
                <Row label="Azione" value="SIGN (approvo il documento)" />
                <Row label="Sessione" value={session.chainSessionId} />
                <Row label="Impronta del documento" value={session.documentHash} />
                <Row label="Rete (chainId)" value={config ? String(config.chainId) : "…"} />
                <Row label="Contratto" value={config?.contractAddress ?? "…"} />
                <Row label="Messaggio che vedrai in MetaMask" value={messageHash || "…"} />
                <Row label="Il tuo wallet" value={user.walletAddress} />
              </dl>
              {!isWalletAvailable() && (
                <Alert kind="warning">MetaMask non trovato. Installa l'estensione e ricarica la pagina.</Alert>
              )}
              <Button
                variant="confirm"
                icon={PenLine}
                loading={busy}
                onClick={handleSign}
                disabled={busy || !messageHash || !isWalletAvailable() || (pdf && !pdf.hashMatches)}
                className="mt-3 !px-7 !py-3"
              >
                Firma con MetaMask
              </Button>
            </Card>
          )}

          <RevocationPanel session={session} user={user} config={config} onChanged={loadSession} />

          {canCancel && (
            <Card title="Annulla la sessione" icon={X}>
              <p className="mb-4 text-sm text-inchiostro-2">
                Finché nessuno ha firmato puoi annullare la sessione. Dopo la prima firma non sarà più possibile:
                servirà una revoca decisa insieme agli altri firmatari.
              </p>
              <Button variant="danger" icon={X} onClick={handleCancel} disabled={busy}>
                Annulla la sessione
              </Button>
            </Card>
          )}

          {collecting && me.signed && (
            <Alert kind="info">Hai firmato. Si aspettano le firme degli altri partecipanti.</Alert>
          )}

          {error && <Alert>{error}</Alert>}
        </div>

        <div className="space-y-6">
          <Card title="Partecipanti" icon={UsersRound}>
            <ul className="divide-y divide-dashed divide-riga text-sm">
              {session.participants.map((participant) => (
                <li key={participant.email} className="flex items-start gap-3 py-3 first:pt-0 last:pb-0">
                  <Avatar name={participant.email} />
                  <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <span className="font-semibold break-all">{participant.email}</span>
                      {verifiedEmails.includes(participant.email) && <VerifiedBadge />}
                      {participant.role === "creator" && <span className="text-inchiostro-3"> (creatore)</span>}
                      {participant.email === user.email && <span className="text-inchiostro-3"> (tu)</span>}
                    </p>
                    <p
                      className={`mt-1 flex items-center gap-1.5 ${participant.signed ? "font-medium text-ok" : "text-inchiostro-2"}`}
                    >
                      {participant.signed ? (
                        <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                      ) : participant.status === "declined" ? (
                        <X className="h-4 w-4 shrink-0 text-errore" aria-hidden="true" />
                      ) : participant.status === "accepted" ? (
                        <Clock className="h-4 w-4 shrink-0 text-inchiostro-3" aria-hidden="true" />
                      ) : (
                        <Hourglass className="h-4 w-4 shrink-0 text-inchiostro-3" aria-hidden="true" />
                      )}
                      {participant.signed
                        ? `Ha firmato il ${formatDateTime(participant.signedAt)}`
                        : PARTICIPANT_STATUS_LABELS[participant.status]}
                    </p>
                    {participant.declineReason && (
                      <p className="mt-1 rounded-lg bg-carta px-3 py-2 text-inchiostro-2">
                        Motivo: {participant.declineReason}
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </Card>

          <SessionFeed events={events} />

          <Card title="Dati della sessione" icon={Database}>
            <dl className={dataListClass}>
              <Row label="Stato" value={SESSION_STATUS_LABELS[session.status]} />
              <Row label="Creata il" value={formatDateTime(session.createdAt)} />
              {collecting && session.expiresAt && (
                <Row label="Termine per firmare" value={formatDateTime(session.expiresAt)} />
              )}
              <Row label="File" value={session.fileName} />
              <Row label="Documento medico" value={session.isMedical ? "sì" : "no"} />
              <Row label="Impronta del documento (SHA-256)" value={session.documentHash} />
              <Row label="Id della sessione sulla blockchain" value={session.chainSessionId} />
              {session.registration && (
                <>
                  <Row label="Registrata il" value={formatDateTime(session.registration.completedAt)} />
                  <Row label="Transazione" value={session.registration.txHash ?? "non disponibile"} />
                  <Row label="Blocco" value={String(session.registration.blockNumber ?? "non disponibile")} />
                  <Row label="Contratto" value={session.registration.contractAddress} />
                </>
              )}
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}
