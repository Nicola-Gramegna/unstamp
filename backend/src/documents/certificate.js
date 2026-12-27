// Generazione dell'attestato PDF con codice QR allegato all'e-mail finale.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import QRCode from "qrcode";

const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const MARGIN = 50;
const MAX_LINE_CHARS = 95;

export function wrapText(text, maxChars = MAX_LINE_CHARS) {
  const lines = [];
  let current = "";
  for (const word of text.split(" ")) {
    if (current !== "" && `${current} ${word}`.length > maxChars) {
      lines.push(current);
      current = word;
    } else {
      current = current === "" ? word : `${current} ${word}`;
    }
  }
  if (current !== "") lines.push(current);
  return lines;
}

export async function createCertificatePdf({
  title,
  documentHash,
  chainSessionId,
  registration,
  signers,
  eventLines,
  verifyUrl,
  completedText,
}) {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Attestato Unstamp - ${title}`);
  const regular = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const mono = await pdf.embedFont(StandardFonts.Courier);

  let page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let y = PAGE_HEIGHT - MARGIN;

  function line(text, { font = regular, size = 10, gap = 5 } = {}) {
    if (y < MARGIN + size) {
      page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
      y = PAGE_HEIGHT - MARGIN;
    }
    page.drawText(text, { x: MARGIN, y: y - size, size, font, color: rgb(0.1, 0.1, 0.15) });
    y -= size + gap;
  }

  function field(label, value, { valueFont = regular } = {}) {
    line(label, { font: bold, size: 9, gap: 2 });
    for (const part of wrapText(String(value))) line(part, { font: valueFont, size: 9 });
    y -= 4;
  }

  line("Unstamp", { font: bold, size: 20, gap: 4 });
  line("Attestato di registrazione sulla blockchain", { size: 13, gap: 16 });

  field("Documento", title);
  field("Impronta del documento (SHA-256)", documentHash, { valueFont: mono });
  field("Registrato il", completedText);
  field("Id della sessione", chainSessionId, { valueFont: mono });
  field("Transazione", registration.txHash ?? "non disponibile", { valueFont: mono });
  field("Blocco", registration.blockNumber ?? "non disponibile");
  field("Contratto", registration.contractAddress, { valueFont: mono });
  field("Rete (chainId)", registration.chainId);

  line("Firmatari (indirizzi dei wallet)", { font: bold, size: 9, gap: 2 });
  for (const signer of signers) line(signer, { font: mono, size: 9 });
  y -= 8;

  const qrPng = await QRCode.toBuffer(verifyUrl, { type: "png", margin: 1, width: 300 });
  const qrImage = await pdf.embedPng(qrPng);
  const qrSize = 120;
  if (y < MARGIN + qrSize + 30) {
    page = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    y = PAGE_HEIGHT - MARGIN;
  }
  line("Verifica (inquadra il codice oppure apri l'indirizzo)", { font: bold, size: 9, gap: 4 });
  page.drawImage(qrImage, { x: MARGIN, y: y - qrSize, width: qrSize, height: qrSize });
  y -= qrSize + 6;
  for (const part of wrapText(verifyUrl)) line(part, { font: mono, size: 8 });
  y -= 8;

  line("Cronologia", { font: bold, size: 9, gap: 2 });
  for (const eventLine of eventLines) {
    for (const part of wrapText(eventLine)) line(part, { size: 9, gap: 3 });
  }
  y -= 8;

  for (const part of wrapText(
    "Questo attestato non sostituisce il documento: lo accompagna. Chi possiede il PDF originale puo' " +
      "ricalcolarne l'impronta nella pagina di verifica e confrontarla con quella registrata. " +
      "Progetto didattico: la blockchain e' una rete locale di prova.",
  )) {
    line(part, { size: 8, gap: 3 });
  }

  return Buffer.from(await pdf.save());
}
