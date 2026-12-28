// Cornice delle pagine di accesso e registrazione.
import { Seal } from "./Logo.jsx";
import { Eyebrow } from "./ui.jsx";

export default function AuthFrame({ eyebrow, title, description, quote, points = [], children }) {
  return (
    <div className="mx-auto grid w-full max-w-5xl animate-entra overflow-hidden rounded-3xl border border-riga bg-foglio shadow-[0_40px_80px_-50px_rgb(21_19_26/0.45)] lg:grid-cols-[1fr_1.15fr]">
      <aside className="relative hidden overflow-hidden bg-inchiostro p-10 text-foglio lg:flex lg:flex-col lg:justify-between">
        <Seal spin className="pointer-events-none absolute -right-20 -bottom-20 h-80 w-80 text-foglio/[0.07]" />
        <Seal className="h-12 w-12 text-timbro-chiaro" />
        <div className="relative">
          <p className="font-display text-4xl leading-[1.1] font-semibold tracking-tight">{quote}</p>
          <ul className="mt-8 space-y-3 text-sm text-foglio/65">
            {points.map((point) => (
              <li key={point} className="flex gap-3">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-timbro-chiaro" />
                {point}
              </li>
            ))}
          </ul>
        </div>
      </aside>

      <div className="p-7 sm:p-10">
        <Eyebrow>{eyebrow}</Eyebrow>
        <h2 className="mt-2 font-display text-4xl font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-2 text-sm leading-relaxed text-inchiostro-2">{description}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </div>
  );
}
