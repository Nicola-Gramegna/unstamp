// Pagina di registrazione.
import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import { Alert, Button, Card, Field, inputClass } from "../components/ui.jsx";
import { useAuth } from "../lib/auth.jsx";
import { PROFILE_TYPE_LABELS } from "../lib/labels.js";

export default function RegisterPage() {
  const { user, register } = useAuth();
  const location = useLocation();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [profileType, setProfileType] = useState("user");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={location.state?.from ?? "/sessioni"} replace />;

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await register({ name, email, password, profileType });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card title="Crea un account">
      <form onSubmit={handleSubmit} className="space-y-4">
        <Alert kind="info">
          Questo è un progetto didattico: usa solo dati inventati, non quelli veri.
        </Alert>
        <Field label="Nome">
          <input
            required
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="E-mail">
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Password" hint="almeno 8 caratteri">
          <input
            type="password"
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Tipo di profilo">
          <select
            value={profileType}
            onChange={(event) => setProfileType(event.target.value)}
            className={inputClass}
          >
            {Object.entries(PROFILE_TYPE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </Field>
        {error && <Alert>{error}</Alert>}
        <Button type="submit" disabled={busy}>
          Registrati
        </Button>
        <p className="text-sm text-slate-600">
          Hai già un account?{" "}
          <Link to="/login" state={location.state} className="underline">
            Accedi
          </Link>
        </p>
      </form>
    </Card>
  );
}
