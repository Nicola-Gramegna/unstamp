// Adattatore del modello linguistico: unico modulo che usa Gemini.
// Applica le regole del progetto (documenti medici, nessuna conservazione, testo di esempio se il modello non è disponibile).
import { GoogleGenAI } from "@google/genai";
import { createRateLimiter } from "./rateLimiter.js";

export const AI_SOURCE = {
  GEMINI: "gemini",
  MOCK: "finta",
};

const INVITATION_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "Riassunto del documento in due o tre frasi." },
    subject: { type: "string", description: "Oggetto dell'e-mail di invito, massimo 80 caratteri." },
    body: { type: "string", description: "Testo dell'e-mail di invito, cortese e breve." },
  },
  required: ["summary", "subject", "body"],
};

const SUMMARY_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "Riassunto di cio' che e' successo, in poche frasi." },
  },
  required: ["summary"],
};

const PROFILE_CHECK_SCHEMA = {
  type: "object",
  properties: {
    matches: { type: "boolean", description: "true se il documento e' coerente con i dati dichiarati." },
    notes: { type: "string", description: "Una frase che spiega l'esito, senza ripetere dati personali." },
  },
  required: ["matches", "notes"],
};

const PROFILE_DOCUMENTS = {
  user: "un documento d'identita'",
  organization: "una visura camerale",
  professional: "un certificato di iscrizione a un albo professionale",
};

const SYSTEM_INSTRUCTION =
  "Sei l'assistente di Unstamp, una web app per firmare documenti insieme. " +
  "Scrivi in italiano, in modo chiaro e cortese. Non inventare dati che non ti vengono forniti. " +
  "Non dare consigli legali o medici.";

const MAX_DOCUMENT_CHARS = 8000;

export function createAiAdapter({
  apiKey,
  model = "gemini-3.8-flash",
  fallbackModel = "gemini-3.5-flash-lite",
  maxRequestsPerMinute = 10,
  timeoutMs = 20_000,
  client = null,
  now = () => Date.now(),
}) {
  const rateLimiter = createRateLimiter({ maxPerMinute: maxRequestsPerMinute, now });

  const geminiClient = client ?? (apiKey ? new GoogleGenAI({ apiKey }) : null);

  async function askGeminiForJson({ modelName, prompt, schema, attachments = [] }) {
    const request = geminiClient.interactions.create(
      {
        model: modelName,
        input: attachments.length === 0 ? prompt : [{ type: "text", text: prompt }, ...attachments],
        system_instruction: SYSTEM_INSTRUCTION,
        response_format: { type: "text", mime_type: "application/json", schema },
        store: false,
      },
      // Nessun tentativo automatico della libreria: gli errori li gestisce l'adattatore.
      { maxRetries: 0 },
    );
    const timeout = new Promise((resolve, reject) => {
      setTimeout(() => reject(new Error("Gemini non ha risposto in tempo")), timeoutMs).unref();
    });
    const interaction = await Promise.race([request, timeout]);
    return JSON.parse(interaction.output_text);
  }

  async function askOrFallback({ prompt, schema, attachments, isValid, buildMock }) {
    const mock = (reason) => ({ ...buildMock(), source: AI_SOURCE.MOCK, mockReason: reason });

    if (!geminiClient) return mock("chiave di Gemini non configurata");
    if (!rateLimiter.tryAcquire()) return mock("limite di richieste al minuto raggiunto");

    const modelNames = [...new Set([model, fallbackModel].filter(Boolean))];

    for (const modelName of modelNames) {
      try {
        const answer = await askGeminiForJson({ modelName, prompt, schema, attachments });
        if (!isValid(answer)) return mock("risposta di Gemini incompleta");
        return { ...answer, source: AI_SOURCE.GEMINI, mockReason: null };
      } catch (err) {
        console.warn(`[ai] Gemini (${modelName}) non disponibile: ${err.message}`);
        // 429: quota del modello esaurita, si prova il modello di riserva.
        if (err.status !== 429) return mock("errore del servizio Gemini");
      }
    }
    return mock("limite di richieste gratuite di Gemini raggiunto: riprova piu' tardi");
  }

  return {
    isRealModeAvailable() {
      return geminiClient !== null;
    },

    async draftInvitation({ title, description, documentText = "", isMedical = false, creatorName }) {
      const prompt = buildInvitationPrompt({ title, description, documentText, isMedical, creatorName });
      return askOrFallback({
        prompt,
        schema: INVITATION_SCHEMA,
        isValid: (answer) =>
          ["summary", "subject", "body"].every(
            (field) => typeof answer?.[field] === "string" && answer[field].trim() !== "",
          ),
        buildMock: () => mockInvitation({ title, description, creatorName }),
      });
    },

    async checkProfileDocument({ profileType, declared, file }) {
      const isPdf = file.mimeType === "application/pdf";
      return askOrFallback({
        prompt: buildProfileCheckPrompt({ profileType, declared }),
        schema: PROFILE_CHECK_SCHEMA,
        attachments: [
          { type: isPdf ? "document" : "image", data: file.buffer.toString("base64"), mime_type: file.mimeType },
        ],
        isValid: (answer) => typeof answer?.matches === "boolean" && typeof answer?.notes === "string",
        buildMock: () => ({
          matches: true,
          notes: "Controllo simulato: il documento non e' stato esaminato dall'intelligenza artificiale.",
        }),
      });
    },

    async summarizeEvents({ title, eventLines }) {
      return askOrFallback({
        prompt: buildSummaryPrompt({ title, eventLines }),
        schema: SUMMARY_SCHEMA,
        isValid: (answer) => typeof answer?.summary === "string" && answer.summary.trim() !== "",
        buildMock: () => mockSummary({ title, eventLines }),
      });
    },
  };
}

export function buildProfileCheckPrompt({ profileType, declared }) {
  return [
    `Ti viene mostrato un documento che dovrebbe essere ${PROFILE_DOCUMENTS[profileType]}.`,
    "E' un progetto didattico: il documento e' finto. Controlla solo se e' coerente con questi dati dichiarati:",
    ...Object.entries(declared).map(([name, value]) => `- ${name}: ${value}`),
    "Rispondi con matches=true se il tipo di documento e' quello atteso e i dati dichiarati vi compaiono; " +
      "altrimenti matches=false. In notes scrivi una sola frase, senza ripetere i dati personali.",
  ].join("\n");
}

export function buildSummaryPrompt({ title, eventLines }) {
  return [
    `Riassumi in tre o quattro frasi che cosa e' successo nella sessione di firma "${title}" su Unstamp.`,
    "Usa solo i fatti dell'elenco, in ordine, senza aggiungerne altri.",
    "Cronologia:",
    ...eventLines,
  ].join("\n");
}

function mockSummary({ title, eventLines }) {
  return {
    summary: [`Cronologia della sessione "${title}":`, ...eventLines.map((line) => `- ${line}`)].join("\n"),
  };
}

export function buildInvitationPrompt({ title, description, documentText = "", isMedical = false, creatorName }) {
  const lines = [
    "Prepara l'invito a firmare un documento su Unstamp.",
    `Chi invita: ${creatorName}`,
    `Titolo: ${title}`,
    `Descrizione: ${description}`,
  ];

  // Il contenuto dei documenti medici non viene mai inviato al modello.
  if (isMedical) {
    lines.push(
      "Il documento e' di tipo medico e il suo contenuto non ti viene mostrato: " +
        "basati solo su titolo e descrizione e non fare ipotesi sul contenuto.",
    );
  } else if (documentText.trim() !== "") {
    lines.push("Testo del documento (puo' essere tagliato):", documentText.slice(0, MAX_DOCUMENT_CHARS));
  }

  lines.push(
    "Rispondi con: un riassunto di due o tre frasi, l'oggetto dell'e-mail e il testo dell'e-mail. " +
      "Nel testo spiega chi invita, di quale documento si tratta e che si firma dall'app.",
  );
  return lines.join("\n");
}

function mockInvitation({ title, description, creatorName }) {
  return {
    summary: `Documento "${title}". ${description}`.trim(),
    subject: `Invito a firmare: ${title}`.slice(0, 80),
    body:
      `Buongiorno,\n\n${creatorName} ti invita a firmare il documento "${title}" su Unstamp.\n\n` +
      `${description}\n\n` +
      "Apri l'app per leggere il documento e accettare o rifiutare l'invito.\n\n" +
      "Questo testo e' una bozza di esempio: puoi modificarlo prima dell'invio.",
  };
}
