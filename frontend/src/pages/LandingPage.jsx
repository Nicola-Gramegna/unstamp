// Pagina iniziale pubblica.
import {
  ArrowRight,
  Blocks,
  Briefcase,
  Building2,
  Check,
  FileText,
  Fingerprint,
  Mail,
  PenLine,
  ScanLine,
  Sparkles,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { Link } from "react-router";
import { Seal } from "../components/Logo.jsx";
import { buttonClass, Eyebrow } from "../components/ui.jsx";
import { useAuth } from "../lib/auth.jsx";

const STEPS = [
  {
    icon: Fingerprint,
    title: "Carica il documento",
    text: "Un PDF, o una foto dal telefono. Il browser ne calcola l'impronta SHA-256: una sequenza che cambia se cambia anche un solo carattere.",
  },
  {
    icon: Sparkles,
    title: "Invita chi deve firmare",
    text: "Un modello linguistico riassume il documento e propone l'e-mail di invito. Tu la rileggi, la correggi e decidi se inviarla.",
  },
  {
    icon: PenLine,
    title: "Firmate con il wallet",
    text: "Ognuno legge il PDF nell'app e firma con MetaMask. Si firma un messaggio, non una transazione: è gratuito e non servono fondi.",
  },
  {
    icon: Blocks,
    title: "La blockchain registra",
    text: "Lo smart contract controlla ogni firma e solo allora registra. Tutti ricevono per e-mail il PDF e un attestato con codice QR.",
  },
];

const ON_CHAIN = [
  "L'impronta del documento",
  "Gli indirizzi dei firmatari",
  "Le firme e l'ora",
  "Lo stato: completata o revocata",
];
const OFF_CHAIN = ["Il documento", "Il suo contenuto", "Nomi ed e-mail", "Il testo dei motivi di una revoca"];

const ROLES = [
  { icon: UserRound, title: "Utente", text: "Una persona privata: riceve gli inviti, legge e firma." },
  { icon: Building2, title: "Organizzazione", text: "Per esempio una banca: crea le sessioni di firma e firma." },
  { icon: Briefcase, title: "Professionista", text: "Per esempio un notaio o un medico: crea le sessioni e firma." },
];

export default function LandingPage() {
  const { user } = useAuth();

  return (
    <div className="overflow-x-clip">
      <section className="puntinato border-b border-riga">
        <div className="mx-auto grid max-w-6xl items-center gap-14 px-5 py-16 sm:py-24 lg:grid-cols-[1.15fr_1fr]">
          <div className="animate-entra">
            <Eyebrow className="!text-timbro">Web app · Blockchain · Progetto didattico</Eyebrow>
            <h1 className="mt-5 font-display text-5xl leading-[0.95] font-semibold tracking-tight sm:text-7xl lg:text-[5.5rem]">
              Firma insieme.
              <br />
              <em className="font-normal text-timbro">Senza timbri.</em>
            </h1>
            <p className="mt-7 max-w-xl text-lg leading-relaxed text-inchiostro-2">
              Unstamp fa firmare lo stesso documento a più persone e ne lascia una prova che chiunque può
              controllare. Al posto del timbro c'è una registrazione sulla blockchain. Il documento, invece,
              sulla blockchain non ci va mai.
            </p>
            <div className="mt-9 flex flex-wrap items-center gap-4">
              {user ? (
                <Link to="/sessioni" className={buttonClass("confirm", "!px-7 !py-3.5 !text-base")}>
                  Vai ai miei documenti
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              ) : (
                <Link to="/registrazione" className={buttonClass("confirm", "!px-7 !py-3.5 !text-base")}>
                  Crea un account
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              )}
              <Link to="/verifica" className={buttonClass("secondary", "!px-7 !py-3.5 !text-base")}>
                <ScanLine className="h-4 w-4" aria-hidden="true" />
                Verifica un documento
              </Link>
            </div>
          </div>

          <HeroDocument />
        </div>
      </section>

      <section className="border-b border-riga bg-carta-scura/50">
        <ul className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-8 gap-y-2 px-5 py-4 font-mono text-xs tracking-wider text-inchiostro-2 uppercase">
          {["SHA-256", "EIP-191", "MetaMask", "Solidity", "OpenZeppelin", "Hardhat", "React", "Node.js", "MongoDB", "Docker"].map(
            (name) => (
              <li key={name}>{name}</li>
            ),
          )}
        </ul>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20 sm:py-28">
        <Eyebrow>Come funziona</Eyebrow>
        <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          Dal file alla prova, in quattro passi.
        </h2>
        <ol className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((step, index) => (
            <li
              key={step.title}
              className="group relative rounded-2xl border border-riga bg-foglio p-6 transition duration-300 hover:-translate-y-1 hover:border-timbro hover:shadow-[0_24px_40px_-28px_var(--color-timbro)]"
            >
              <span className="font-mono text-xs text-inchiostro-3">0{index + 1}</span>
              <span className="mt-4 grid h-12 w-12 place-items-center rounded-xl bg-timbro-chiaro text-timbro transition group-hover:bg-timbro group-hover:text-foglio">
                <step.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <h3 className="mt-5 font-display text-xl font-semibold">{step.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-inchiostro-2">{step.text}</p>
            </li>
          ))}
        </ol>
      </section>

      <section className="relative overflow-hidden bg-inchiostro text-foglio">
        <Seal spin className="pointer-events-none absolute -top-24 -right-24 h-96 w-96 text-foglio/[0.06]" />
        <div className="relative mx-auto max-w-6xl px-5 py-20 sm:py-28">
          <Eyebrow className="!text-timbro-chiaro">Riservatezza per progetto</Eyebrow>
          <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
            Sulla blockchain va la prova, <em className="font-normal text-timbro-chiaro">non il documento.</em>
          </h2>
          <div className="mt-12 grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-foglio/15 bg-foglio/5 p-7">
              <h3 className="font-mono text-xs tracking-[0.18em] text-foglio/60 uppercase">Viene registrato</h3>
              <ul className="mt-5 space-y-3.5">
                {ON_CHAIN.map((item) => (
                  <li key={item} className="flex items-center gap-3">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-timbro text-foglio">
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl border border-dashed border-foglio/25 p-7">
              <h3 className="font-mono text-xs tracking-[0.18em] text-foglio/60 uppercase">Non viene mai registrato</h3>
              <ul className="mt-5 space-y-3.5">
                {OFF_CHAIN.map((item) => (
                  <li key={item} className="flex items-center gap-3 text-foglio/70">
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full border border-foglio/30">
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>
          <div className="mt-5 grid gap-5 md:grid-cols-2">
            <p className="flex items-start gap-3 rounded-2xl border border-foglio/15 p-6 text-sm leading-relaxed text-foglio/75">
              <Mail className="mt-0.5 h-5 w-5 shrink-0 text-timbro-chiaro" aria-hidden="true" />
              Alla fine ogni partecipante riceve per e-mail il PDF originale, un attestato con codice QR e il
              riferimento alla registrazione.
            </p>
            <p className="flex items-start gap-3 rounded-2xl border border-foglio/15 p-6 text-sm leading-relaxed text-foglio/75">
              <Trash2 className="mt-0.5 h-5 w-5 shrink-0 text-timbro-chiaro" aria-hidden="true" />
              Subito dopo il server cancella il PDF, le bozze e i testi scritti dall'intelligenza artificiale.
              Conserva solo la cronologia degli eventi.
            </p>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-6xl px-5 py-20 sm:py-28">
        <Eyebrow>Per chi</Eyebrow>
        <h2 className="mt-3 max-w-3xl font-display text-4xl leading-tight font-semibold tracking-tight sm:text-5xl">
          Tre profili, un solo modo di firmare.
        </h2>
        <div className="mt-12 grid gap-5 md:grid-cols-3">
          {ROLES.map((role) => (
            <div key={role.title} className="rounded-2xl border border-riga bg-foglio p-7">
              <role.icon className="h-7 w-7 text-timbro" aria-hidden="true" />
              <h3 className="mt-5 font-display text-2xl font-semibold">{role.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-inchiostro-2">{role.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-5 text-sm text-inchiostro-3">
          Ogni profilo può caricare un documento di supporto e ottenere il badge "verificato". In questo progetto didattico
          questo controllo è simulato: distingue i ruoli, non verifica identità reali.
        </p>
      </section>

      <section className="mx-auto max-w-6xl px-5 pb-20 sm:pb-28">
        <div className="grid gap-5 lg:grid-cols-[1.4fr_1fr]">
          <div className="relative overflow-hidden rounded-3xl bg-timbro p-9 text-foglio sm:p-12">
            <Seal className="pointer-events-none absolute -right-10 -bottom-14 h-64 w-64 text-foglio/10" />
            <h2 className="relative max-w-lg font-display text-4xl leading-tight font-semibold tracking-tight">
              Hai ricevuto un documento firmato con Unstamp?
            </h2>
            <p className="relative mt-4 max-w-lg text-foglio/80">
              Scegli il PDF: il file resta sul tuo computer, dal browser esce solo la sua impronta. In pochi
              secondi sai se è identico a quello firmato e se la firma è ancora valida.
            </p>
            <Link
              to="/verifica"
              className={buttonClass("primary", "relative mt-8 !bg-foglio !px-7 !py-3.5 !text-base !text-inchiostro hover:!bg-inchiostro hover:!text-foglio")}
            >
              Verifica un documento
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>

          <div className="rounded-3xl border-2 border-dashed border-riga p-9">
            <Eyebrow>Detto con chiarezza</Eyebrow>
            <h2 className="mt-3 font-display text-2xl font-semibold">È un progetto didattico.</h2>
            <ul className="mt-5 space-y-3 text-sm leading-relaxed text-inchiostro-2">
              <li>La blockchain è una rete locale di prova (Hardhat), gestita dal gruppo.</li>
              <li>Le e-mail arrivano in una casella di prova, non vengono spedite davvero.</li>
              <li>Si usano solo persone e documenti inventati.</li>
              <li>L'intelligenza artificiale propone soltanto: decide sempre una persona.</li>
            </ul>
          </div>
        </div>
      </section>
    </div>
  );
}

function HeroDocument() {
  return (
    <div className="relative mx-auto w-full max-w-md animate-entra [animation-delay:150ms]" aria-hidden="true">
      <div className="absolute inset-0 translate-x-4 translate-y-4 rotate-3 rounded-2xl border border-riga bg-carta-scura" />
      <div className="relative -rotate-1 rounded-2xl border border-riga bg-white p-7 shadow-[0_40px_60px_-40px_rgb(21_19_26/0.5)]">
        <div className="flex items-center gap-3 border-b border-dashed border-riga pb-4">
          <span className="grid h-10 w-10 place-items-center rounded-lg bg-carta text-inchiostro-2">
            <FileText className="h-5 w-5" />
          </span>
          <div>
            <p className="text-sm font-semibold">Contratto di affitto.pdf</p>
            <p className="font-mono text-[0.65rem] text-inchiostro-3">esempio illustrativo</p>
          </div>
        </div>
        <div className="mt-5 space-y-2.5">
          {["w-full", "w-11/12", "w-4/5", "w-full", "w-2/3"].map((width, index) => (
            <div key={index} className={`h-2 rounded-full bg-carta-scura ${width}`} />
          ))}
        </div>
        <div className="mt-6 space-y-2">
          {["0x7099…79C8", "0x3C44…93BC"].map((address) => (
            <div key={address} className="flex items-center justify-between rounded-lg bg-carta px-3 py-2">
              <span className="font-mono text-xs text-inchiostro-2">{address}</span>
              <span className="flex items-center gap-1 text-xs font-semibold text-ok">
                <Check className="h-3.5 w-3.5" /> ha firmato
              </span>
            </div>
          ))}
        </div>
        <p className="mt-5 truncate rounded-lg border border-riga px-3 py-2 font-mono text-[0.65rem] text-inchiostro-3">
          sha-256 · 0x13af1ea7b00084eecc1f13099114ed2da86ff9bb…
        </p>

        <div className="absolute -top-8 -right-3 animate-timbra [animation-delay:700ms] sm:-right-10">
          <svg viewBox="0 0 120 120" className="h-32 w-32 text-timbro drop-shadow-sm">
            <defs>
              <path id="giro-sigillo" d="M60 60 m-44 0 a44 44 0 1 1 88 0 a44 44 0 1 1 -88 0" />
            </defs>
            <circle cx="60" cy="60" r="57" fill="var(--color-foglio)" stroke="currentColor" strokeWidth="2.5" />
            <circle cx="60" cy="60" r="33" fill="none" stroke="currentColor" strokeWidth="1.5" strokeDasharray="2 3" />
            <text fill="currentColor" fontSize="9.2" fontWeight="600" letterSpacing="2.1" fontFamily="var(--font-mono)">
              <textPath href="#giro-sigillo">REGISTRATO · SULLA · BLOCKCHAIN · UNSTAMP ·</textPath>
            </text>
            <path d="M47 61 56 70 74 51" fill="none" stroke="currentColor" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>
      </div>
    </div>
  );
}
