// Conversione nel browser di una foto in un PDF di una pagina.
import { PDFDocument } from "pdf-lib";

const A4_SHORT = 595;
const A4_LONG = 842;
const MARGIN = 20;
const MAX_SIDE_PIXELS = 2000;

export function isImageFile(file) {
  return file.type.startsWith("image/");
}

export function fitOnPage(imageWidth, imageHeight) {
  const landscape = imageWidth > imageHeight;
  const pageWidth = landscape ? A4_LONG : A4_SHORT;
  const pageHeight = landscape ? A4_SHORT : A4_LONG;
  const scale = Math.min((pageWidth - 2 * MARGIN) / imageWidth, (pageHeight - 2 * MARGIN) / imageHeight);
  const width = imageWidth * scale;
  const height = imageHeight * scale;
  return { pageWidth, pageHeight, width, height, x: (pageWidth - width) / 2, y: (pageHeight - height) / 2 };
}

export async function imageBytesToPdf(bytes, mimeType) {
  const pdf = await PDFDocument.create();
  let image;
  if (mimeType === "image/jpeg") image = await pdf.embedJpg(bytes);
  else if (mimeType === "image/png") image = await pdf.embedPng(bytes);
  else throw new Error("Formato della foto non supportato: usa JPEG o PNG");

  const fit = fitOnPage(image.width, image.height);
  const page = pdf.addPage([fit.pageWidth, fit.pageHeight]);
  page.drawImage(image, { x: fit.x, y: fit.y, width: fit.width, height: fit.height });
  return pdf.save();
}

async function normalizePhoto(file) {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, MAX_SIDE_PIXELS / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d").drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.85));
  if (!blob) throw new Error("Il browser non e' riuscito a leggere la foto");
  return new Uint8Array(await blob.arrayBuffer());
}

export async function photoToPdfFile(file) {
  let jpegBytes;
  try {
    jpegBytes = await normalizePhoto(file);
  } catch {
    throw new Error("Non riesco a leggere questa foto: prova con un'immagine JPEG o PNG.");
  }
  const pdfBytes = await imageBytesToPdf(jpegBytes, "image/jpeg");
  const name = `${file.name.replace(/\.[^.]+$/, "")}.pdf`;
  return new File([pdfBytes], name, { type: "application/pdf" });
}
