// Collegamento del wallet all'account.
import { useState } from "react";
import { Navigate, useLocation } from "react-router";
import { Alert, Button, Card, Row } from "../components/ui.jsx";
import * as api from "../lib/api.js";
import { useAuth } from "../lib/auth.jsx";
import { connectWallet, isWalletAvailable, readableWalletError, signText } from "../lib/wallet.js";

export default function WalletPage() {
  const { user, setUser } = useAuth();
  const location = useLocation();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user.walletAddress) {
    return <Navigate to={location.state?.from ?? "/sessioni"} replace />;
  }

  async function handleLink() {
    setError("");
    setBusy(true);
    try {
      const address = await connectWallet();
      const { message } = await api.requestWalletChallenge(address);
      const signature = await signText(message);
      const result = await api.linkWallet({ address, signature });
      setUser(result.user);
    } catch (err) {
      setError(readableWalletError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Collega il tuo wallet">
      <div className="space-y-4 text-sm">
        <p>
          Per firmare i documenti serve un wallet (MetaMask). Collegalo ora: MetaMask ti chiederà di
          firmare un breve messaggio che prova che l'indirizzo è tuo. È gratuito: non parte nessuna
          transazione e non servono fondi.
        </p>
        <dl>
          <Row label="Account" value={user.email} />
        </dl>
        {!isWalletAvailable() && (
          <Alert kind="warning">
            MetaMask non trovato. Installa l'estensione nel browser e ricarica la pagina.
          </Alert>
        )}
        {error && <Alert>{error}</Alert>}
        <Button onClick={handleLink} disabled={busy || !isWalletAvailable()}>
          Collega MetaMask
        </Button>
      </div>
    </Card>
  );
}
