// Unico modulo del client web che chiama l'API.
const TOKEN_KEY = "unstamp.token";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

async function send(path, { method = "GET", body } = {}) {
  const headers = {};
  const token = getToken();
  if (token) headers.Authorization = `Bearer ${token}`;

  const isForm = body instanceof FormData;
  if (body !== undefined && !isForm) headers["Content-Type"] = "application/json";

  const response = await fetch(`/api${path}`, {
    method,
    headers,
    body: body === undefined || isForm ? body : JSON.stringify(body),
  });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    const error = new Error(data.error ?? `Errore ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return response;
}

async function request(path, options) {
  const response = await send(path, options);
  return response.json();
}

export function getConfig() {
  return request("/config");
}

export function register({ email, password, name, profileType }) {
  return request("/auth/register", { method: "POST", body: { email, password, name, profileType } });
}

export function login({ email, password }) {
  return request("/auth/login", { method: "POST", body: { email, password } });
}

export function getMe() {
  return request("/me");
}

export function verifyProfile({ declared, file }) {
  const form = new FormData();
  form.append("declared", JSON.stringify(declared));
  form.append("document", file);
  return request("/profile/verification", { method: "POST", body: form });
}

export function requestWalletChallenge(address) {
  return request("/wallet/challenge", { method: "POST", body: { address } });
}

export function linkWallet({ address, signature }) {
  return request("/wallet/link", { method: "POST", body: { address, signature } });
}

export function draftInvitation({ title, description, isMedical, file }) {
  const form = new FormData();
  form.append("title", title);
  form.append("description", description);
  form.append("isMedical", String(isMedical));
  form.append("document", file);
  return request("/sessions/invitation-draft", { method: "POST", body: form });
}

export function createSession({
  title,
  description,
  isMedical,
  invitees,
  documentHash,
  file,
  inviteSubject,
  inviteBody,
}) {
  const form = new FormData();
  form.append("title", title);
  form.append("description", description);
  form.append("isMedical", String(isMedical));
  form.append("invitees", JSON.stringify(invitees));
  form.append("documentHash", documentHash);
  form.append("inviteSubject", inviteSubject);
  form.append("inviteBody", inviteBody);
  form.append("document", file);
  return request("/sessions", { method: "POST", body: form });
}

export function listSessions(filters = {}) {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(filters)) {
    if (value) params.set(name, value);
  }
  const query = params.toString();
  return request(query ? `/sessions?${query}` : "/sessions");
}

export function getSession(id) {
  return request(`/sessions/${id}`);
}

export function getSessionEvents(id) {
  return request(`/sessions/${id}/events`);
}

export async function getSessionDocument(id) {
  const response = await send(`/sessions/${id}/document`);
  return response.blob();
}

export function acceptInvitation(id) {
  return request(`/sessions/${id}/accept`, { method: "POST" });
}

export function declineInvitation(id, reason) {
  return request(`/sessions/${id}/decline`, { method: "POST", body: { reason } });
}

export function cancelSession(id) {
  return request(`/sessions/${id}/cancel`, { method: "POST" });
}

export function proposeRevocation(id, { reasons, signature }) {
  return request(`/sessions/${id}/revocation`, { method: "POST", body: { reasons, signature } });
}

export function confirmRevocation(id, signature) {
  return request(`/sessions/${id}/revocation/confirm`, { method: "POST", body: { signature } });
}

export function withdrawRevocation(id) {
  return request(`/sessions/${id}/revocation`, { method: "DELETE" });
}

export function signSession(id, signature) {
  return request(`/sessions/${id}/sign`, { method: "POST", body: { signature } });
}

export function listNotifications() {
  return request("/notifications");
}

export function markNotificationRead(id) {
  return request(`/notifications/${id}/read`, { method: "POST" });
}

export function markAllNotificationsRead() {
  return request("/notifications/read-all", { method: "POST" });
}

export function getPublicStatus(chainSessionId) {
  return request(`/verify/session/${chainSessionId}`);
}

export function verifyDocument(documentHash) {
  return request(`/verify/${documentHash}`);
}

export function verifySignature({ sessionId, documentHash, address, signature }) {
  return request("/signatures/verify", {
    method: "POST",
    body: { sessionId, documentHash, address, signature },
  });
}
