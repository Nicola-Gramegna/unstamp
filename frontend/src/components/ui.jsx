// Componenti grafici comuni.
export function Card({ title, children }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      {title && <h3 className="mb-3 font-medium">{title}</h3>}
      {children}
    </section>
  );
}

export function Button({ variant = "primary", className = "", ...props }) {
  const colors = variant === "confirm" ? "bg-emerald-700" : "bg-slate-900";
  return (
    <button
      type="button"
      className={`rounded px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${colors} ${className}`}
      {...props}
    />
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block text-sm">
      <span className="font-medium">{label}</span>
      {hint && <span className="ml-2 text-slate-500">{hint}</span>}
      <div className="mt-1">{children}</div>
    </label>
  );
}

export const inputClass = "w-full rounded border border-slate-300 px-3 py-2 text-sm";

export function Alert({ kind = "error", children }) {
  const colors = {
    error: "border-red-300 bg-red-50 text-red-900",
    warning: "border-amber-300 bg-amber-50 text-amber-900",
    success: "border-emerald-300 bg-emerald-50 text-emerald-900",
    info: "border-slate-300 bg-slate-100 text-slate-800",
  };
  return (
    <p role={kind === "error" ? "alert" : "status"} className={`rounded border p-3 text-sm ${colors[kind]}`}>
      {children}
    </p>
  );
}

export function VerifiedBadge() {
  return (
    <span
      title="Profilo verificato (controllo simulato del progetto didattico)"
      className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
    >
      ✓ verificato
    </span>
  );
}

export function Row({ label, value }) {
  return (
    <div>
      <dt className="inline text-slate-500">{label}: </dt>
      <dd className="inline break-all font-mono text-xs">{value}</dd>
    </div>
  );
}
