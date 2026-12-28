// Pagina di registrazione.
import { Briefcase, Building2, UserPlus, UserRound } from "lucide-react";
import { useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import AuthFrame from "../components/AuthFrame.jsx";
import { Alert, Button, Field, inputClass } from "../components/ui.jsx";
import { useAuth } from "../lib/auth.jsx";
import { PROFILE_TYPE_LABELS } from "../lib/labels.js";

const PROFILE_TYPE_ICONS = { user: UserRound, organization: Building2, professional: Briefcase };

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
    <AuthFrame
      eyebrow="Nuovo account"
      title="Crea un account"
      description="Tre passi: i tuoi dati, il collegamento del wallet e sei pronto a firmare."
      quote="Al posto del timbro, una prova che chiunque può controllare."
      points={[
        "Scegli il tipo di profilo: utente, organizzazione o professionista.",
        "Subito dopo colleghi MetaMask con una firma di prova.",
        "Se sei stato invitato, l'invito ti aspetta nella tua area.",
      ]}
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <Alert kind="info">
          Questo è un progetto didattico: usa solo dati inventati, non quelli veri.
        </Alert>
        <Field label="Nome">
          <input
            required
            autoComplete="name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            className={inputClass}
          />
        </Field>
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
        <Field label="Password" hint="almeno 8 caratteri">
          <input
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={inputClass}
          />
        </Field>

        <fieldset>
          <legend className="text-sm font-semibold">Tipo di profilo</legend>
          <div className="mt-1.5 grid gap-2 sm:grid-cols-3">
            {Object.entries(PROFILE_TYPE_LABELS).map(([value, label]) => {
              const Icon = PROFILE_TYPE_ICONS[value];
              return (
                <label
                  key={value}
                  className="flex cursor-pointer flex-col gap-2 rounded-xl border border-riga bg-white p-3 text-sm transition hover:border-inchiostro-3 has-[:checked]:border-timbro has-[:checked]:bg-timbro-chiaro/50 has-[:checked]:ring-4 has-[:checked]:ring-timbro/15 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-timbro"
                >
                  <input
                    type="radio"
                    name="profileType"
                    value={value}
                    checked={profileType === value}
                    onChange={(event) => setProfileType(event.target.value)}
                    className="sr-only"
                  />
                  <Icon className="h-5 w-5 text-timbro" aria-hidden="true" />
                  <span className="font-medium">{label}</span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {error && <Alert>{error}</Alert>}
        <Button type="submit" icon={UserPlus} loading={busy} disabled={busy} className="w-full !py-3">
          Registrati
        </Button>
        <p className="border-t border-dashed border-riga pt-5 text-sm text-inchiostro-2">
          Hai già un account?{" "}
          <Link to="/login" state={location.state} className="font-semibold text-timbro underline underline-offset-4">
            Accedi
          </Link>
        </p>
      </form>
    </AuthFrame>
  );
}
