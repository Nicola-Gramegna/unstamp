// Estrazione del testo da un PDF, usata per la bozza dell'invito.
import { extractText, getDocumentProxy } from "unpdf";

const MAX_PAGES = 50;

export async function extractPdfText(buffer) {
  try {
    const pdf = await getDocumentProxy(new Uint8Array(buffer));
    if (pdf.numPages > MAX_PAGES) return "";
    const { text } = await extractText(pdf, { mergePages: true });
    return text.trim();
  } catch (err) {
    console.warn("[pdf] testo non estratto:", err.message);
    return "";
  }
}
