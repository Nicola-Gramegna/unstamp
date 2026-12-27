// Pannello della revoca nella pagina della sessione.
import { useState } from "react";
import * as api from "../lib/api.js";
import { formatDateTime } from "../lib/labels.js";
import { buildRevokeMessageHash, computeReasonsHash } from "../lib/messages.js";
import { connectWallet, isWalletAvailable, readableWalletError, signMessageHash } from "../lib/wallet.js";
import { Alert, Button, Card, Field, inputClass, Row } from "./ui.jsx";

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
      <Card title="Revoca">
        <form onSubmit={handlePropose} className="space-y-3">
          <p className="text-sm">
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
          <button
            type="submit"
            disabled={busy || reasons.trim() === "" || !isWalletAvailable()}
            className="rounded border border-red-300 px-4 py-2 text-sm font-medium text-red-800 disabled:opacity-50"
          >
            Proponi la revoca e firma con MetaMask
          </button>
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
    <Card title="Revoca">
      <div className="space-y-3 text-sm">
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

        <dl className="space-y-1">
          <Row label="Proposta da" value={revocation.proposedBy} />
          <Row label="Proposta il" value={formatDateTime(revocation.proposedAt)} />
          <Row label="Impronta dei motivi (SHA-256)" value={revocation.reasonsHash} />
          {revocation.revokedAt && <Row label="Revocata il" value={formatDateTime(revocation.revokedAt)} />}
          {revocation.txHash && <Row label="Transazione di revoca" value={revocation.txHash} />}
        </dl>

        <div>
          <p className="font-medium">Motivi</p>
          {revocation.reasons === null ? (
            <p className="text-slate-600">
              Il testo dei motivi è stato cancellato dal server dopo l'e-mail di revoca: resta la sua impronta.
            </p>
          ) : (
            <p className="whitespace-pre-line text-slate-700">{revocation.reasons}</p>
          )}
        </div>

        <div>
          <p className="font-medium">Conferme dei firmatari</p>
          <ul>
            {revocation.requiredSigners.map((email) => (
              <li key={email}>
                {email}: {revocation.confirmedBy.includes(email) ? "ha confermato" : "in attesa"}
              </li>
            ))}
          </ul>
        </div>

        {!reasonsMatch && <Alert>Attenzione: i motivi mostrati NON corrispondono all'impronta. Non confermare.</Alert>}
        {error && <Alert>{error}</Alert>}

        {iMustConfirm && (
          <Button
            variant="confirm"
            onClick={handleConfirm}
            disabled={busy || !config || !reasonsMatch || !isWalletAvailable()}
          >
            Conferma la revoca con MetaMask
          </Button>
        )}
        {iProposed && (
          <button type="button" onClick={handleWithdraw} disabled={busy} className="block underline">
            Ritira la proposta di revoca
          </button>
        )}
      </div>
    </Card>
  );
}
