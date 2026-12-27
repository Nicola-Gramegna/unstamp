// Cronologia degli eventi di una sessione.
import { describeEvent, formatDateTime } from "../lib/labels.js";
import { Card } from "./ui.jsx";

export default function SessionFeed({ events }) {
  return (
    <Card title="Cronologia">
      {events.length === 0 ? (
        <p className="text-sm text-slate-500">Nessun evento.</p>
      ) : (
        <ol className="space-y-2 text-sm">
          {events.map((event, index) => (
            <li key={index} className="border-l-2 border-slate-300 pl-3">
              <span className="block text-xs text-slate-500">{formatDateTime(event.at)}</span>
              {describeEvent(event)}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
