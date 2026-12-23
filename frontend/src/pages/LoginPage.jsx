// Pagina di accesso.
import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { Alert, Button, Card, Field, inputClass } from "../components/ui.jsx";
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
    <Card title="Accedi">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Field label="E-mail">
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Password">
          <input
            type="password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy}>
          Accedi
        </Button>
        <p className="text-sm text-slate-600">
          Non hai un account?{" "}
          <Link to="/registrazione" state={location.state} className="underline">
            Registrati
          </Link>
        </p>
      </form>
    </Card>
  );
}
