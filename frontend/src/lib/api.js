// Unico modulo del client web che chiama l'API.
async function request(path, options = {}) {
  const response = await fetch(`/api${path}`, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error ?? `Errore ${response.status}`);
  }
  return data;
}

export function getConfig() {
  return request("/config");
}

export function verifySignature({ sessionId, documentHash, address, signature }) {
  return request("/signatures/verify", {
    method: "POST",
    body: JSON.stringify({ sessionId, documentHash, address, signature }),
  });
}
