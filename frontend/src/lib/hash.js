// Impronta SHA-256 di un file calcolata nel browser.
export async function sha256Hex(arrayBuffer) {
  const digest = await crypto.subtle.digest("SHA-256", arrayBuffer);
  const bytes = new Uint8Array(digest);
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `0x${hex}`;
}

export async function hashFile(file) {
  return sha256Hex(await file.arrayBuffer());
}
