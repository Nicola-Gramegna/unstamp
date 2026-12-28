import { PDFDocument } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { sha256Hex } from "./hash.js";
import { fitOnPage, imageBytesToPdf, isImageFile } from "./photoToPdf.js";

const TINY_PNG = Uint8Array.from(
  atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=="),
  (character) => character.charCodeAt(0),
);

describe("fitOnPage", () => {
  it("foto verticale: foglio A4 verticale, foto centrata dentro i margini", () => {
    const fit = fitOnPage(1000, 2000);
    expect([fit.pageWidth, fit.pageHeight]).toEqual([595, 842]);
    expect(fit.height).toBeCloseTo(802);
    expect(fit.width).toBeCloseTo(401);
    expect(fit.x).toBeCloseTo((595 - 401) / 2);
    expect(fit.y).toBeCloseTo(20);
  });

  it("foto orizzontale: il foglio si gira", () => {
    const fit = fitOnPage(2000, 1000);
    expect([fit.pageWidth, fit.pageHeight]).toEqual([842, 595]);
    expect(fit.width).toBeLessThanOrEqual(842 - 40);
    expect(fit.height).toBeLessThanOrEqual(595 - 40);
    expect(fit.width / fit.height).toBeCloseTo(2);
  });
});

describe("imageBytesToPdf", () => {
  it("produce un PDF di una pagina A4", async () => {
    const pdfBytes = await imageBytesToPdf(TINY_PNG, "image/png");

    expect(new TextDecoder().decode(pdfBytes.slice(0, 5))).toBe("%PDF-");
    const pdf = await PDFDocument.load(pdfBytes);
    expect(pdf.getPageCount()).toBe(1);
    const { width, height } = pdf.getPage(0).getSize();
    expect([width, height]).toEqual([595, 842]);
  });

  it("il PDF ottenuto ha una sua impronta, calcolabile come per ogni documento", async () => {
    const pdfBytes = await imageBytesToPdf(TINY_PNG, "image/png");
    expect(await sha256Hex(pdfBytes.buffer)).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("rifiuta i formati che non conosce", async () => {
    await expect(imageBytesToPdf(TINY_PNG, "image/gif")).rejects.toThrow(/non supportato/);
  });
});

describe("isImageFile", () => {
  it("distingue le immagini dai PDF", () => {
    expect(isImageFile({ type: "image/jpeg" })).toBe(true);
    expect(isImageFile({ type: "application/pdf" })).toBe(false);
  });
});
