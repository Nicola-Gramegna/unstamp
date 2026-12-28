// Componenti grafici comuni.
import { BadgeCheck, CircleAlert, CircleCheck, Info, LoaderCircle, TriangleAlert, Upload } from "lucide-react";

export function Eyebrow({ children, className = "" }) {
  return (
    <p className={`font-mono text-[0.7rem] font-medium tracking-[0.18em] text-inchiostro-3 uppercase ${className}`}>
      {children}
    </p>
  );
}

export function PageHeader({ eyebrow, title, description, actions, children }) {
  return (
    <header className="flex animate-entra flex-wrap items-end justify-between gap-4 border-b border-dashed border-riga pb-6">
      <div className="max-w-2xl min-w-0">
        {eyebrow && <Eyebrow>{eyebrow}</Eyebrow>}
        <h2 className="mt-1 font-display text-3xl leading-tight font-semibold tracking-tight break-words sm:text-4xl">
          {title}
        </h2>
        {description && <p className="mt-2 text-inchiostro-2">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-3">{actions}</div>}
    </header>
  );
}

export function Card({ title, icon: Icon, children, className = "" }) {
  return (
    <section
      className={`animate-entra rounded-2xl border border-riga bg-foglio p-5 shadow-[0_1px_0_rgb(21_19_26/0.04),0_12px_32px_-20px_rgb(21_19_26/0.25)] sm:p-6 ${className}`}
    >
      {title && (
        <h3 className="mb-4 flex items-center gap-2.5 font-display text-xl font-semibold tracking-tight">
          {Icon && (
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-timbro-chiaro text-timbro">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
          )}
          {title}
        </h3>
      )}
      {children}
    </section>
  );
}

const BUTTON_BASE =
  "inline-flex items-center justify-center gap-2 rounded-full px-5 py-2.5 text-sm font-semibold transition duration-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 disabled:active:scale-100";
const BUTTON_VARIANTS = {
  primary: "bg-inchiostro text-foglio hover:bg-timbro",
  confirm: "bg-timbro text-foglio shadow-[0_8px_20px_-8px_var(--color-timbro)] hover:bg-timbro-scuro",
  secondary: "border border-inchiostro/25 text-inchiostro hover:border-inchiostro hover:bg-inchiostro/5",
  danger: "border border-errore/40 text-errore hover:bg-errore-chiaro",
  link: "!px-0 !py-0 rounded-none text-timbro underline decoration-timbro/40 underline-offset-4 hover:decoration-timbro",
};

export function buttonClass(variant = "primary", className = "") {
  return `${BUTTON_BASE} ${BUTTON_VARIANTS[variant]} ${className}`;
}

export function Button({ variant = "primary", icon: Icon, loading = false, className = "", children, ...props }) {
  return (
    <button type="button" className={buttonClass(variant, className)} {...props}>
      {loading ? (
        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
      ) : (
        Icon && <Icon className="h-4 w-4" aria-hidden="true" />
      )}
      {children}
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block text-sm">
      <span className="font-semibold">{label}</span>
      {hint && <span className="ml-2 text-inchiostro-3">{hint}</span>}
      <div className="mt-1.5">{children}</div>
    </label>
  );
}

export const inputClass =
  "w-full rounded-xl border border-riga bg-white px-3.5 py-2.5 text-sm text-inchiostro transition placeholder:text-inchiostro-3 hover:border-inchiostro-3 focus:border-timbro focus:ring-4 focus:ring-timbro/15 focus:outline-none";

export function FilePicker({ fileName, placeholder = "Scegli un file", ...inputProps }) {
  return (
    <div className="group relative flex items-center gap-4 rounded-xl border-2 border-dashed border-riga bg-white px-4 py-4 transition focus-within:border-timbro focus-within:ring-4 focus-within:ring-timbro/15 hover:border-timbro hover:bg-timbro-chiaro/30">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-carta text-inchiostro-2 transition group-hover:bg-timbro group-hover:text-foglio">
        <Upload className="h-5 w-5" aria-hidden="true" />
      </span>
      <span className="min-w-0 text-sm">
        <span className="block truncate font-semibold">{fileName ?? placeholder}</span>
        <span className="block text-inchiostro-3">
          {fileName ? "Clicca per sceglierne un altro" : "Clicca, oppure trascina il file su questa zona"}
        </span>
      </span>
      <input type="file" className="absolute inset-0 h-full w-full cursor-pointer opacity-0" {...inputProps} />
    </div>
  );
}

const ALERT_STYLES = {
  error: { colors: "border-errore/30 bg-errore-chiaro text-errore", icon: CircleAlert },
  warning: { colors: "border-avviso/30 bg-avviso-chiaro text-avviso", icon: TriangleAlert },
  success: { colors: "border-ok/30 bg-ok-chiaro text-ok", icon: CircleCheck },
  info: { colors: "border-riga bg-carta-scura/60 text-inchiostro-2", icon: Info },
};

export function Alert({ kind = "error", children }) {
  const { colors, icon: Icon } = ALERT_STYLES[kind];
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`flex animate-entra items-start gap-3 rounded-xl border p-3.5 text-sm ${colors}`}
    >
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      <p className="min-w-0 leading-relaxed text-inchiostro [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-4">
        {children}
      </p>
    </div>
  );
}

export function VerifiedBadge() {
  return (
    <span
      title="Profilo verificato (controllo simulato del progetto didattico)"
      className="inline-flex items-center gap-1 rounded-full bg-timbro-chiaro px-2 py-0.5 text-xs font-semibold text-timbro-scuro"
    >
      <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
      verificato
    </span>
  );
}

export function Row({ label, value }) {
  const isCode = typeof value === "string" && value.startsWith("0x");
  return (
    <div className="grid gap-0.5 py-2.5 @lg:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] @lg:gap-4">
      <dt className="text-xs font-medium tracking-wide text-inchiostro-3 uppercase @lg:pt-0.5">{label}</dt>
      <dd className={`break-all text-inchiostro ${isCode ? "font-mono text-xs leading-relaxed" : "text-sm"}`}>
        {value}
      </dd>
    </div>
  );
}

export const dataListClass = "@container divide-y divide-dashed divide-riga";

export function Loading({ children = "Caricamento…" }) {
  return (
    <p role="status" className="flex items-center gap-2.5 py-2 text-sm text-inchiostro-3">
      <LoaderCircle className="h-4 w-4 animate-spin text-timbro" aria-hidden="true" />
      {children}
    </p>
  );
}

export function SkeletonList({ rows = 3 }) {
  return (
    <div role="status" aria-label="Caricamento…" className="space-y-3">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="rounded-2xl border border-riga bg-foglio p-5">
          <div className="segnaposto h-5 w-2/5" />
          <div className="segnaposto mt-3 h-3 w-4/5" />
          <div className="segnaposto mt-2 h-3 w-3/5" />
        </div>
      ))}
    </div>
  );
}

export function EmptyState({ icon: Icon, title, children, action }) {
  return (
    <div
      role="status"
      className="flex animate-entra flex-col items-center rounded-2xl border-2 border-dashed border-riga px-6 py-14 text-center"
    >
      <span className="grid h-14 w-14 place-items-center rounded-full bg-carta-scura text-inchiostro-2">
        <Icon className="h-6 w-6" aria-hidden="true" />
      </span>
      {title && <p className="mt-4 font-display text-xl font-semibold">{title}</p>}
      <p className="mt-1 max-w-md text-sm text-inchiostro-2">{children}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Avatar({ name, className = "h-9 w-9 text-sm" }) {
  return (
    <span
      aria-hidden="true"
      className={`grid shrink-0 place-items-center rounded-full bg-inchiostro font-display font-semibold text-foglio uppercase ${className}`}
    >
      {name.slice(0, 1)}
    </span>
  );
}
