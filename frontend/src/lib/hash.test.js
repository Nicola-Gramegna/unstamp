import { describe, expect, it } from "vitest";
import { hashFile, sha256Hex } from "./hash.js";

describe("sha256Hex", () => {
  it("calcola lo SHA-256 del testo 'abc' (valore noto, lo stesso del test del backend)", async () => {
    const bytes = new TextEncoder().encode("abc");
    expect(await sha256Hex(bytes.buffer)).toBe(
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("due contenuti diversi hanno impronte diverse", async () => {
    const first = await sha256Hex(new TextEncoder().encode("contratto").buffer);
    const second = await sha256Hex(new TextEncoder().encode("contratto.").buffer);
    expect(first).not.toBe(second);
  });

  it("calcola l'impronta di un file", async () => {
    const file = new Blob(["abc"]);
    expect(await hashFile(file)).toBe(
      "0xba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });
});
