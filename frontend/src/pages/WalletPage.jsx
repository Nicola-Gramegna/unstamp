// Collegamento del wallet all'account.
import { Wallet } from "lucide-react";
import { useState } from "react";
import { Navigate, useLocation } from "react-router";
import AuthFrame from "../components/AuthFrame.jsx";
import { Alert, Button, dataListClass, Row } from "../components/ui.jsx";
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
    <AuthFrame
      eyebrow="Ultimo passo"
      title="Collega il tuo wallet"
      quote="La tua firma è una chiave che hai solo tu."
      points={[
        "MetaMask ti mostra un breve messaggio da firmare.",
        "La firma prova che l'indirizzo è tuo.",
        "Nessuna transazione, nessun costo.",
      ]}
    >
      <div className="space-y-5 text-sm">
        <p className="leading-relaxed text-inchiostro-2">
          Per firmare i documenti serve un wallet (MetaMask). Collegalo ora: MetaMask ti chiederà di
          firmare un breve messaggio che prova che l'indirizzo è tuo. È gratuito: non parte nessuna
          transazione e non servono fondi.
        </p>
        <dl className={`rounded-xl border border-riga bg-white px-4 ${dataListClass}`}>
          <Row label="Account" value={user.email} />
        </dl>
        {!isWalletAvailable() && (
          <Alert kind="warning">
            MetaMask non trovato. Installa l'estensione nel browser e ricarica la pagina.
          </Alert>
        )}
        {error && <Alert>{error}</Alert>}
        <Button
          variant="confirm"
          icon={Wallet}
          loading={busy}
          onClick={handleLink}
          disabled={busy || !isWalletAvailable()}
          className="w-full !py-3"
        >
          Collega MetaMask
        </Button>
      </div>
    </AuthFrame>
  );
}
