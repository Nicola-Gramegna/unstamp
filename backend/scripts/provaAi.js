// Prova a mano dell'adattatore AI: npm run ai:prova
import { createAiAdapter } from "../src/ai/aiAdapter.js";

const adapter = createAiAdapter({
  apiKey: process.env.GEMINI_API_KEY || null,
  model: process.env.GEMINI_MODEL || undefined,
  fallbackModel: process.env.GEMINI_FALLBACK_MODEL || undefined,
});

console.log(adapter.isRealModeAvailable() ? "Chiave trovata: chiedo a Gemini..." : "Nessuna chiave: modalita' finta.");

const draft = await adapter.draftInvitation({
  title: "Contratto di affitto (dati inventati)",
  description: "Affitto di un appartamento in via Roma 1 a Bari, da gennaio, per un anno.",
  documentText: "Il locatore Mario Rossi concede in affitto a Luigi Bianchi l'appartamento per 500 euro al mese.",
  creatorName: "Mario Rossi",
});

console.log(`\nProvenienza: ${draft.source}${draft.mockReason ? ` (${draft.mockReason})` : ""}`);
console.log(`\nRiassunto:\n${draft.summary}`);
console.log(`\nOggetto:\n${draft.subject}`);
console.log(`\nTesto:\n${draft.body}`);
