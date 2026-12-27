import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { AbiCoder, getBytes, keccak256, sha256, toUtf8Bytes, Wallet } from "ethers";
import { connectToDatabase } from "../src/db/mongo.js";
import { deployTestRegistry, TEST_CHAIN_ID, TEST_RPC_URL } from "./helpers/testChain.js";
import { readMailbox, TEST_SMTP, uniqueAddress } from "./helpers/testMailbox.js";

const BACKEND_DIR = path.join(import.meta.dirname, "..");
const MONGO_URI = `${process.env.TEST_MONGO_SERVER ?? "mongodb://localhost:27017"}/unstamp_e2e_${randomBytes(6).toString("hex")}`;

const PDF = Buffer.from("%PDF-1.4\nContratto di prova tra Anna Finta e Bruno Inventato\n%%EOF\n");

function findFreePort() {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

describe("scheletro funzionante: percorso completo con i processi veri", () => {
  let chain;
  let tempDir;
  let baseUrl;
  const processes = [];
  const logs = [];

  function start(script, env) {
    const child = spawn(process.execPath, [script], {
      cwd: BACKEND_DIR,
      env: { ...process.env, ...env },
    });
    child.stdout.on("data", (data) => logs.push(`[${script}] ${data}`));
    child.stderr.on("data", (data) => logs.push(`[${script}] ${data}`));
    processes.push(child);
  }

  async function api(pathname, { method = "GET", token, json, form } = {}) {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (json) headers["Content-Type"] = "application/json";
    const response = await fetch(`${baseUrl}${pathname}`, {
      method,
      headers,
      body: json ? JSON.stringify(json) : form,
    });
    const isJson = response.headers.get("content-type")?.includes("application/json");
    const body = isJson ? await response.json() : Buffer.from(await response.arrayBuffer());
    return { status: response.status, body };
  }

  before(async () => {
    chain = await deployTestRegistry();
    tempDir = await mkdtemp(path.join(os.tmpdir(), "unstamp-e2e-"));
    const deploymentFile = path.join(tempDir, "deployment.json");
    await writeFile(deploymentFile, JSON.stringify({ address: chain.contractAddress, abi: chain.abi }));

    const port = await findFreePort();
    baseUrl = `http://localhost:${port}`;
    const env = {
      API_PORT: String(port),
      MONGO_URI,
      RPC_URL: TEST_RPC_URL,
      CHAIN_ID: String(TEST_CHAIN_ID),
      CONTRACT_ADDRESS: "",
      DEPLOYMENT_FILE: deploymentFile,
      AUTH_SECRET: "segreto-usato-solo-nel-test-e2e",
      UPLOAD_DIR: path.join(tempDir, "uploads"),
      WORKER_PRIVATE_KEY: "",
      WORKER_POLL_INTERVAL_MS: "200",
      SMTP_HOST: TEST_SMTP.host,
      SMTP_PORT: String(TEST_SMTP.port),
      WEB_BASE_URL: "http://sito.test",
      GEMINI_API_KEY: "",
    };
    start("src/server.js", env);
    start("src/worker.js", env);

    for (let attempt = 0; attempt < 100; attempt += 1) {
      try {
        const health = await fetch(`${baseUrl}/api/health`);
        if (health.ok) return;
      } catch {
      }
      await sleep(200);
    }
    throw new Error(`L'API non e' partita:\n${logs.join("")}`);
  });

  after(async () => {
    for (const child of processes) child.kill();
    chain?.close();
    const { client, db } = await connectToDatabase(MONGO_URI);
    await db.dropDatabase();
    await client.close();
    await rm(tempDir, { recursive: true, force: true });
  });

  async function newUserWithWallet(name, email) {
    const registered = await api("/api/auth/register", {
      method: "POST",
      json: { name, email, password: "password-di-prova", profileType: "user" },
    });
    assert.equal(registered.status, 201);
    const { token } = registered.body;

    const wallet = Wallet.createRandom();
    const challenge = await api("/api/wallet/challenge", {
      method: "POST",
      token,
      json: { address: wallet.address },
    });
    const linked = await api("/api/wallet/link", {
      method: "POST",
      token,
      json: { address: wallet.address, signature: await wallet.signMessage(challenge.body.message) },
    });
    assert.equal(linked.status, 200);
    return { token, wallet, email };
  }

  it("dalla registrazione alla verifica del PDF", async () => {
    try {
      const anna = await newUserWithWallet("Anna Finta", uniqueAddress("anna"));
      const bruno = await newUserWithWallet("Bruno Inventato", uniqueAddress("bruno"));

      const documentHash = "0x" + createHash("sha256").update(PDF).digest("hex");
      const form = new FormData();
      form.append("title", "Contratto di prova");
      form.append("description", "Percorso completo");
      form.append("isMedical", "false");
      form.append("invitees", JSON.stringify([bruno.email]));
      form.append("documentHash", documentHash);
      form.append("inviteSubject", "Firmiamo il contratto di prova");
      form.append("inviteBody", "Ciao Bruno,\nti invito a firmare il contratto.");
      form.append("document", new Blob([PDF], { type: "application/pdf" }), "contratto.pdf");
      const created = await api("/api/sessions", { method: "POST", token: anna.token, form });
      assert.equal(created.status, 201, JSON.stringify(created.body));
      const { session } = created.body;

      const [invitation] = await readMailbox(bruno.email);
      assert.ok(invitation, "l'e-mail di invito e' arrivata");
      assert.equal(invitation.subject, "Firmiamo il contratto di prova");
      assert.ok(invitation.text.includes(`http://sito.test/sessioni/${session.id}`));

      const brunoList = await api("/api/sessions", { token: bruno.token });
      assert.equal(brunoList.body.sessions[0].id, session.id);
      const downloaded = await api(`/api/sessions/${session.id}/document`, { token: bruno.token });
      assert.ok(downloaded.body.equals(PDF), "il PDF scaricato e' identico a quello caricato");
      const accepted = await api(`/api/sessions/${session.id}/accept`, { method: "POST", token: bruno.token });
      assert.equal(accepted.status, 200);

      const { body: config } = await api("/api/config");
      const messageHash = keccak256(
        AbiCoder.defaultAbiCoder().encode(
          ["string", "bytes32", "bytes32", "uint256", "address"],
          ["SIGN", session.chainSessionId, session.documentHash, config.chainId, config.contractAddress],
        ),
      );
      for (const person of [anna, bruno]) {
        const signed = await api(`/api/sessions/${session.id}/sign`, {
          method: "POST",
          token: person.token,
          json: { signature: await person.wallet.signMessage(getBytes(messageHash)) },
        });
        assert.equal(signed.status, 200, JSON.stringify(signed.body));
      }

      let current;
      for (let attempt = 0; attempt < 150; attempt += 1) {
        current = (await api(`/api/sessions/${session.id}`, { token: anna.token })).body.session;
        if (current.status !== "queued") break;
        await sleep(200);
      }
      assert.equal(current.status, "registered", current.registrationError ?? "");
      assert.match(current.registration.txHash, /^0x[0-9a-f]{64}$/);

      const verified = await api(`/api/verify/${documentHash}`);
      assert.equal(verified.status, 200);
      assert.equal(verified.body.registered, true);
      assert.equal(verified.body.registrations[0].chainSessionId, session.chainSessionId);
      assert.equal(verified.body.registrations[0].txHash, current.registration.txHash);
      assert.equal(verified.body.registrations[0].signers.length, 2);
      const publicText = JSON.stringify(verified.body);
      assert.ok(!publicText.includes("esempio.test"));
      assert.ok(!publicText.includes(anna.wallet.address));

      const tampered = Buffer.from(PDF.toString().replace("Anna", "Anno"));
      const tamperedHash = "0x" + createHash("sha256").update(tampered).digest("hex");
      const notFound = await api(`/api/verify/${tamperedHash}`);
      assert.equal(notFound.body.registered, false);

      for (let attempt = 0; attempt < 150; attempt += 1) {
        current = (await api(`/api/sessions/${session.id}`, { token: anna.token })).body.session;
        if (current.finalizedAt) break;
        await sleep(200);
      }
      assert.ok(current.finalizedAt, "la sessione e' stata chiusa");

      for (const person of [anna, bruno]) {
        const messages = await readMailbox(person.email, { atLeast: person === bruno ? 2 : 1 });
        const finalEmail = messages.find((message) => message.subject.startsWith("Documento firmato e registrato"));
        assert.ok(finalEmail, `e-mail finale arrivata a ${person.email}`);
        assert.deepEqual(finalEmail.attachments, ["contratto.pdf", "attestato-unstamp.pdf"]);
        assert.ok(finalEmail.text.includes(current.registration.txHash));
      }

      assert.equal(current.fileAvailable, false);
      const gone = await api(`/api/sessions/${session.id}/document`, { token: anna.token });
      assert.equal(gone.status, 410);
      assert.equal((await api(`/api/verify/${documentHash}`)).body.registered, true);

      const feed = await api(`/api/sessions/${session.id}/events`, { token: bruno.token });
      assert.equal(feed.body.events.at(-1).type, "final_email_sent");

      const { client, db } = await connectToDatabase(MONGO_URI);
      try {
        let withText = 1;
        for (let attempt = 0; attempt < 25 && withText > 0; attempt += 1) {
          withText = await db
            .collection("jobs")
            .countDocuments({ type: "send_email", status: "done", "payload.text": { $exists: true } });
          if (withText > 0) await sleep(200);
        }
        assert.equal(withText, 0);
      } finally {
        await client.close();
      }

      const reasons = "Il contratto riportava un importo sbagliato (motivo inventato).";
      const reasonsHash = sha256(toUtf8Bytes(reasons));
      const revokeMessageHash = keccak256(
        AbiCoder.defaultAbiCoder().encode(
          ["string", "bytes32", "bytes32", "bytes32", "uint256", "address"],
          ["REVOKE", session.chainSessionId, session.documentHash, reasonsHash, config.chainId, config.contractAddress],
        ),
      );
      const proposed = await api(`/api/sessions/${session.id}/revocation`, {
        method: "POST",
        token: anna.token,
        json: { reasons, signature: await anna.wallet.signMessage(getBytes(revokeMessageHash)) },
      });
      assert.equal(proposed.status, 201, JSON.stringify(proposed.body));
      assert.equal(proposed.body.session.status, "revocation_proposed");
      const confirmedRevocation = await api(`/api/sessions/${session.id}/revocation/confirm`, {
        method: "POST",
        token: bruno.token,
        json: { signature: await bruno.wallet.signMessage(getBytes(revokeMessageHash)) },
      });
      assert.equal(confirmedRevocation.status, 200, JSON.stringify(confirmedRevocation.body));

      for (let attempt = 0; attempt < 150; attempt += 1) {
        current = (await api(`/api/sessions/${session.id}`, { token: bruno.token })).body.session;
        if (current.revocation?.finalizedAt || current.status === "revocation_failed") break;
        await sleep(200);
      }
      assert.equal(current.status, "revoked", current.revocation?.error ?? "");
      assert.match(current.revocation.txHash, /^0x[0-9a-f]{64}$/);
      assert.equal(current.revocation.reasons, null);
      assert.equal(current.revocation.reasonsHash, reasonsHash);

      const publicStatus = await api(`/api/verify/session/${session.chainSessionId}`);
      assert.equal(publicStatus.body.status, "revoked");
      assert.equal(publicStatus.body.reasonsHash, reasonsHash);
      const verifiedAgain = await api(`/api/verify/${documentHash}`);
      assert.equal(verifiedAgain.body.registrations[0].status, "revoked");

      for (const person of [anna, bruno]) {
        const messages = await readMailbox(person.email, { atLeast: person === bruno ? 4 : 2 });
        const revocationEmail = messages.find((message) => message.subject.startsWith("Sessione revocata"));
        assert.ok(revocationEmail, `e-mail di revoca arrivata a ${person.email}`);
        assert.ok(revocationEmail.text.includes(reasons));
      }
    } catch (err) {
      console.error(logs.join(""));
      throw err;
    }
  });
});
