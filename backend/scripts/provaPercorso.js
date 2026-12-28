// Prova del percorso completo sull'app avviata con Docker Compose.
import { createHash } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { AbiCoder, getBytes, keccak256, Wallet } from "ethers";

const SITE = process.env.SITE_URL ?? "http://localhost:5173";
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

const PDF = Buffer.from(`%PDF-1.4\nDocumento di prova creato il ${new Date().toISOString()}\n%%EOF\n`);

let step = 0;
function done(text) {
  step += 1;
  console.log(`${String(step).padStart(2)}. ${text}`);
}

async function api(path, { method = "GET", token, json, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (json) headers["Content-Type"] = "application/json";
  const response = await fetch(`${SITE}/api${path}`, { method, headers, body: json ? JSON.stringify(json) : form });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(`${method} ${path} -> ${response.status}: ${body.error ?? "errore"}`);
  return body;
}

async function newPerson(name) {
  const email = `${name.toLowerCase()}-${Date.now()}@esempio.test`;
  const { token } = await api("/auth/register", {
    method: "POST",
    json: { name: `${name} Di Prova`, email, password: "password-di-prova", profileType: "user" },
  });
  const wallet = Wallet.createRandom();
  const { message } = await api("/wallet/challenge", { method: "POST", token, json: { address: wallet.address } });
  await api("/wallet/link", {
    method: "POST",
    token,
    json: { address: wallet.address, signature: await wallet.signMessage(message) },
  });
  return { email, token, wallet };
}

async function waitFor(person, sessionId, isReady, what) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const { session } = await api(`/sessions/${sessionId}`, { token: person.token });
    if (isReady(session)) return session;
    await sleep(500);
  }
  throw new Error(`Tempo scaduto aspettando: ${what}. Il worker e' acceso?`);
}

try {
  await api("/health");
  const config = await api("/config");
  done(`Il sito risponde e raggiunge l'API (contratto ${config.contractAddress})`);

  const anna = await newPerson("Anna");
  const bruno = await newPerson("Bruno");
  done(`Registrati due account con il wallet collegato: ${anna.email}, ${bruno.email}`);

  const documentHash = "0x" + createHash("sha256").update(PDF).digest("hex");
  const form = new FormData();
  form.append("title", "Prova del percorso completo");
  form.append("description", "Creata dallo script di prova");
  form.append("isMedical", "false");
  form.append("invitees", JSON.stringify([bruno.email]));
  form.append("documentHash", documentHash);
  form.append("document", new Blob([PDF], { type: "application/pdf" }), "prova.pdf");
  const { session } = await api("/sessions", { method: "POST", token: anna.token, form });
  done(`Sessione creata con il PDF (impronta ${documentHash.slice(0, 18)}...)`);

  await api(`/sessions/${session.id}/accept`, { method: "POST", token: bruno.token });
  const messageHash = keccak256(
    AbiCoder.defaultAbiCoder().encode(
      ["string", "bytes32", "bytes32", "uint256", "address"],
      ["SIGN", session.chainSessionId, session.documentHash, config.chainId, config.contractAddress],
    ),
  );
  for (const person of [anna, bruno]) {
    await api(`/sessions/${session.id}/sign`, {
      method: "POST",
      token: person.token,
      json: { signature: await person.wallet.signMessage(getBytes(messageHash)) },
    });
  }
  done("Invito accettato; hanno firmato entrambi");

  const registered = await waitFor(
    anna,
    session.id,
    (current) => current.status !== "queued",
    "la registrazione sulla blockchain",
  );
  if (registered.status !== "registered") {
    throw new Error(`Registrazione non riuscita: ${registered.registrationError}`);
  }
  done(`Il worker ha registrato la sessione sulla blockchain (transazione ${registered.registration.txHash.slice(0, 18)}...)`);

  await waitFor(anna, session.id, (current) => current.finalizedAt, "l'e-mail finale");
  const search = await fetch(`${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:${bruno.email}`)}`);
  const subjects = (await search.json()).messages.map((message) => message.Subject);
  if (!subjects.some((subject) => subject.startsWith("Documento firmato e registrato"))) {
    throw new Error(`E-mail finale non trovata in Mailpit. Trovate: ${subjects.join(" | ")}`);
  }
  done(`E-mail arrivate in Mailpit a ${bruno.email}: ${subjects.length} (invito ed e-mail finale); PDF cancellato dal server`);

  const verified = await api(`/verify/${documentHash}`);
  const publicStatus = await api(`/verify/session/${session.chainSessionId}`);
  if (!verified.registered || publicStatus.status !== "completed") {
    throw new Error("La verifica pubblica non trova la registrazione");
  }
  done(`Verifica pubblica riuscita: ${publicStatus.signers.join(", ")}`);

  console.log("\nTutto funziona. Pagina pubblica della registrazione:");
  console.log(`${SITE}/verifica/${session.chainSessionId}`);
} catch (err) {
  console.error(`\nLa prova si e' fermata dopo il passo ${step}: ${err.message}`);
  process.exitCode = 1;
}
