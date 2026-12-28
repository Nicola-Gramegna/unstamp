// Pannello della revoca nella pagina della sessione.
import { Check, Clock, Undo2 } from "lucide-react";
import { useState } from "react";
import * as api from "../lib/api.js";
import { formatDateTime } from "../lib/labels.js";
import { buildRevokeMessageHash, computeReasonsHash } from "../lib/messages.js";
import { connectWallet, isWalletAvailable, readableWalletError, signMessageHash } from "../lib/wallet.js";
import { Alert, Button, Card, dataListClass, Field, inputClass, Row } from "./ui.jsx";

export default function RevocationPanel({ session, user, config, onChanged }) {
  const [reasons, setReasons] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const me = session.participants.find((participant) => participant.email === user.email);
  const someoneSigned = session.participants.some((participant) => participant.signed);
  const { revocation } = session;

  const canPropose =
    me.signed && ((session.status === "collecting" && someoneSigned) || session.status === "registered");

  async function signRevocation(reasonsHash) {
    const address = await connectWallet();
    if (address !== user.walletAddress) {
      throw new Error(
        `In MetaMask è selezionato un altro account (${address}). Seleziona quello collegato al tuo profilo: ${user.walletAddress}`,
      );
    }
    const messageHash = buildRevokeMessageHash({
      sessionId: session.chainSessionId,
      documentHash: session.documentHash,
      reasonsHash,
      chainId: config.chainId,
      contractAddress: config.contractAddress,
    });
    return signMessageHash(messageHash);
  }

  async function run(action) {
    setError("");
    setBusy(true);
    try {
      await action();
      await onChanged();
    } catch (err) {
      setError(readableWalletError(err));
    } finally {
      setBusy(false);
    }
  }

  function handlePropose(event) {
    event.preventDefault();
    run(async () => {
      const text = reasons.trim();
      const signature = await signRevocation(computeReasonsHash(text));
      await api.proposeRevocation(session.id, { reasons: text, signature });
      setReasons("");
    });
  }

  function handleConfirm() {
    run(async () => {
      const signature = await signRevocation(revocation.reasonsHash);
      await api.confirmRevocation(session.id, signature);
    });
  }

  function handleWithdraw() {
    run(() => api.withdrawRevocation(session.id));
  }

  if (!revocation) {
    if (!canPropose || !config) return null;
    return (
      <Card title="Revoca" icon={Undo2}>
        <form onSubmit={handlePropose} className="space-y-4">
          <p className="text-sm leading-relaxed text-inchiostro-2">
            Dopo una firma la sessione non si può più annullare: si può <strong>revocare</strong>, se sono
            d'accordo tutti quelli che hanno firmato. Scrivi i motivi: gli altri firmatari li leggeranno e
            dovranno confermare con il loro wallet. Sulla blockchain andrà solo l'impronta dei motivi, non il
            testo.
          </p>
          <Field label="Motivi della revoca">
            <textarea
              rows={3}
              required
              maxLength={2000}
              value={reasons}
              onChange={(event) => setReasons(event.target.value)}
              className={inputClass}
            />
          </Field>
          {error && <Alert>{error}</Alert>}
          <Button
            type="submit"
            variant="danger"
            icon={Undo2}
            loading={busy}
            disabled={busy || reasons.trim() === "" || !isWalletAvailable()}
          >
            Proponi la revoca e firma con MetaMask
          </Button>
        </form>
      </Card>
    );
  }

  const iMustConfirm =
    session.status === "revocation_proposed" &&
    revocation.requiredSigners.includes(user.email) &&
    !revocation.confirmedBy.includes(user.email);
  const iProposed = session.status === "revocation_proposed" && revocation.proposedBy === user.email;
  const reasonsMatch = revocation.reasons === null || computeReasonsHash(revocation.reasons) === revocation.reasonsHash;

  return (
    <Card title="Revoca" icon={Undo2} className="!border-avviso/40">
      <div className="space-y-5 text-sm">
        {session.status === "revocation_proposed" && (
          <Alert kind="warning">
            È stata proposta la revoca di questa sessione. Avviene solo se la confermano tutti i firmatari.
          </Alert>
        )}
        {session.status === "revocation_queued" && (
          <Alert kind="info">
            Tutti i firmatari hanno confermato. La revoca sta per essere registrata sulla blockchain: la
            pagina si aggiorna da sola.
          </Alert>
        )}
        {session.status === "revoked" && (
          <Alert kind="warning">
            La sessione è stata revocata con la conferma di tutti i firmatari. La revoca è registrata sulla
            blockchain.
          </Alert>
        )}
        {session.status === "revocation_failed" && (
          <Alert>La registrazione della revoca sulla blockchain non è riuscita: {revocation.error}</Alert>
        )}

        <dl className={dataListClass}>
          <Row label="Proposta da" value={revocation.proposedBy} />
          <Row label="Proposta il" value={formatDateTime(revocation.proposedAt)} />
          <Row label="Impronta dei motivi (SHA-256)" value={revocation.reasonsHash} />
          {revocation.revokedAt && <Row label="Revocata il" value={formatDateTime(revocation.revokedAt)} />}
          {revocation.txHash && <Row label="Transazione di revoca" value={revocation.txHash} />}
        </dl>

        <div>
          <p className="font-semibold">Motivi</p>
          {revocation.reasons === null ? (
            <p className="mt-1.5 text-inchiostro-2">
              Il testo dei motivi è stato cancellato dal server dopo l'e-mail di revoca: resta la sua impronta.
            </p>
          ) : (
            <p className="mt-1.5 rounded-r-xl border-l-4 border-avviso bg-avviso-chiaro/50 px-4 py-3 leading-relaxed whitespace-pre-line text-inchiostro">
              {revocation.reasons}
            </p>
          )}
        </div>

        <div>
          <p className="font-semibold">Conferme dei firmatari</p>
          <ul className="mt-1.5 space-y-1.5">
            {revocation.requiredSigners.map((email) => {
              const confirmed = revocation.confirmedBy.includes(email);
              return (
                <li key={email} className="flex items-center gap-2 rounded-lg bg-carta px-3 py-2">
                  {confirmed ? (
                    <Check className="h-4 w-4 shrink-0 text-ok" aria-hidden="true" />
                  ) : (
                    <Clock className="h-4 w-4 shrink-0 text-inchiostro-3" aria-hidden="true" />
                  )}
                  <span className="min-w-0 break-all">
                    {email}: {confirmed ? "ha confermato" : "in attesa"}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>

        {!reasonsMatch && <Alert>Attenzione: i motivi mostrati NON corrispondono all'impronta. Non confermare.</Alert>}
        {error && <Alert>{error}</Alert>}

        {(iMustConfirm || iProposed) && (
          <div className="flex flex-wrap items-center gap-5 border-t border-dashed border-riga pt-5">
            {iMustConfirm && (
              <Button
                variant="confirm"
                icon={Check}
                loading={busy}
                onClick={handleConfirm}
                disabled={busy || !config || !reasonsMatch || !isWalletAvailable()}
              >
                Conferma la revoca con MetaMask
              </Button>
            )}
            {iProposed && (
              <Button variant="link" onClick={handleWithdraw} disabled={busy}>
                Ritira la proposta di revoca
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
