// Esito di una verifica mostrato come timbro.
import { Check, TriangleAlert, Undo2, X } from "lucide-react";

const KINDS = {
  success: { colors: "border-ok/40 bg-ok-chiaro", stamp: "border-ok text-ok", icon: Check },
  revoked: { colors: "border-avviso/40 bg-avviso-chiaro", stamp: "border-avviso text-avviso", icon: Undo2 },
  warning: { colors: "border-avviso/40 bg-avviso-chiaro", stamp: "border-avviso text-avviso", icon: TriangleAlert },
  error: { colors: "border-errore/40 bg-errore-chiaro", stamp: "border-errore text-errore", icon: X },
};

export default function Verdict({ kind, title, children }) {
  const { colors, stamp, icon: Icon } = KINDS[kind];
  return (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`flex animate-entra flex-col items-start gap-5 rounded-2xl border p-6 sm:flex-row sm:items-center sm:p-7 ${colors}`}
    >
      <span
        className={`grid h-20 w-20 shrink-0 animate-timbra place-items-center rounded-full border-2 border-dashed [animation-delay:150ms] ${stamp}`}
        aria-hidden="true"
      >
        <span className={`grid h-14 w-14 place-items-center rounded-full border-2 ${stamp}`}>
          <Icon className="h-7 w-7" strokeWidth={2.5} />
        </span>
      </span>
      <div className="min-w-0">
        <p className="font-display text-2xl leading-tight font-semibold tracking-tight">{title}</p>
        <p className="mt-1.5 text-sm leading-relaxed text-inchiostro-2">{children}</p>
      </div>
    </div>
  );
}
