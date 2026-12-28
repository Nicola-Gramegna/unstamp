// Etichetta colorata dello stato di una sessione.
import { Ban, CircleCheck, CircleDashed, LoaderCircle, TriangleAlert, Undo2 } from "lucide-react";
import { SESSION_STATUS_LABELS } from "../lib/labels.js";

const TONES = {
  open: { colors: "bg-timbro-chiaro text-timbro-scuro", icon: CircleDashed },
  working: { colors: "bg-avviso-chiaro text-avviso", icon: LoaderCircle, spin: true },
  done: { colors: "bg-ok-chiaro text-ok", icon: CircleCheck },
  closed: { colors: "bg-carta-scura text-inchiostro-2", icon: Ban },
  revoked: { colors: "bg-inchiostro text-foglio", icon: Undo2 },
  failed: { colors: "bg-errore-chiaro text-errore", icon: TriangleAlert },
};

const STATUS_TONES = {
  collecting: "open",
  queued: "working",
  registered: "done",
  failed: "failed",
  declined: "closed",
  expired: "closed",
  cancelled: "closed",
  revocation_proposed: "open",
  revocation_queued: "working",
  revoked: "revoked",
  revocation_failed: "failed",
};

export default function StatusBadge({ status }) {
  const tone = TONES[STATUS_TONES[status] ?? "closed"];
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${tone.colors}`}>
      <tone.icon className={`h-3.5 w-3.5 shrink-0 ${tone.spin ? "animate-spin" : ""}`} aria-hidden="true" />
      {SESSION_STATUS_LABELS[status] ?? status}
    </span>
  );
}
