// Cronologia degli eventi di una sessione.
import { History } from "lucide-react";
import { describeEvent, formatDateTime } from "../lib/labels.js";
import { Card } from "./ui.jsx";

export default function SessionFeed({ events }) {
  return (
    <Card title="Cronologia" icon={History}>
      {events.length === 0 ? (
        <p className="text-sm text-inchiostro-3">Nessun evento.</p>
      ) : (
        <ol className="text-sm">
          {events.map((event, index) => {
            const isLast = index === events.length - 1;
            return (
              <li key={index} className="relative flex gap-3.5 pb-5 last:pb-0">
                {!isLast && <span className="absolute top-3 left-[0.3125rem] h-full w-px bg-riga" aria-hidden="true" />}
                <span
                  aria-hidden="true"
                  className={`relative mt-1.5 h-[0.6875rem] w-[0.6875rem] shrink-0 rounded-full border-2 ${
                    isLast ? "border-timbro bg-timbro ring-4 ring-timbro/15" : "border-inchiostro-3 bg-foglio"
                  }`}
                />
                <div className="min-w-0">
                  <span className="block font-mono text-xs text-inchiostro-3">{formatDateTime(event.at)}</span>
                  <span className={`break-words ${isLast ? "font-medium" : "text-inchiostro-2"}`}>
                    {describeEvent(event)}
                  </span>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </Card>
  );
}
