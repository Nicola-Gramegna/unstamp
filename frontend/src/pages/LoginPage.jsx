// Pagina di accesso.
import { LogIn } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import AuthFrame from "../components/AuthFrame.jsx";
import { Alert, Button, Field, inputClass } from "../components/ui.jsx";
import { useAuth } from "../lib/auth.jsx";

export default function LoginPage() {
  const { user, login } = useAuth();
  const location = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from ?? "/sessioni"} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await login({ email, password });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthFrame
      eyebrow="Bentornato"
      title="Accedi"
      description="Entra con e-mail e password. Il wallet serve solo dopo, per firmare."
      quote="Le formalità, senza la burocrazia."
      points={[
        "Il documento non va mai sulla blockchain.",
        "Firmare è gratuito: si firma un messaggio, non una transazione.",
        "Alla fine il server cancella i file.",
      ]}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Field label="E-mail">
          <input
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Password">
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" icon={LogIn} loading={busy} disabled={busy} className="w-full !py-3">
          Accedi
        </Button>
        <p className="border-t border-dashed border-riga pt-5 text-sm text-inchiostro-2">
          Non hai un account?{" "}
          <Link
            to="/registrazione"
            state={location.state}
            className="font-semibold text-timbro underline underline-offset-4"
          >
            Registrati
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
