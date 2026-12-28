// Logo di Unstamp.
export function Seal({ className = "h-8 w-8", spin = false }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" className={className} aria-hidden="true">
      <circle
        cx="24"
        cy="24"
        r="21"
        strokeWidth="2.5"
        strokeDasharray="2.2 3.4"
        className={spin ? "origin-center animate-gira-lento" : ""}
      />
      <circle cx="24" cy="24" r="13.5" strokeWidth="2.5" />
      <path d="M15 33 33 15" strokeWidth="3.5" strokeLinecap="round" />
    </svg>
  );
}

export default function Logo({ light = false, className = "" }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${light ? "text-foglio" : "text-inchiostro"} ${className}`}>
      <Seal className={`h-8 w-8 ${light ? "text-timbro-chiaro" : "text-timbro"}`} />
      <span className="font-display text-2xl leading-none font-semibold tracking-tight">
        <em className="font-normal">Un</em>stamp
      </span>
    </span>
  );
}
