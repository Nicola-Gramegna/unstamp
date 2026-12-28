import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { AI_SOURCE, buildInvitationPrompt, createAiAdapter } from "../src/ai/aiAdapter.js";
import { createRateLimiter } from "../src/ai/rateLimiter.js";

const invitation = {
  title: "Contratto di affitto",
  description: "Affitto dell'appartamento di via Roma 1, da gennaio.",
  creatorName: "Mario Rossi",
};
const SECRET_TEXT = "DIAGNOSI-SEGRETA-12345";

function fakeClient(respond) {
  const requests = [];
  const options = [];
  return {
    requests,
    options,
    interactions: {
      async create(request, requestOptions) {
        requests.push(request);
        options.push(requestOptions);
        return respond(request);
      },
    },
  };
}

function tooManyRequests() {
  const error = new Error("429 Rate limit exceeded");
  error.status = 429;
  return error;
}

const goodAnswer = () => ({
  output_text: JSON.stringify({ summary: "Riassunto.", subject: "Oggetto", body: "Testo." }),
});

describe("rateLimiter", () => {
  it("lascia passare fino al limite e poi blocca, finche' non passa un minuto", () => {
    let time = 0;
    const limiter = createRateLimiter({ maxPerMinute: 2, now: () => time });

    assert.equal(limiter.tryAcquire(), true);
    assert.equal(limiter.tryAcquire(), true);
    assert.equal(limiter.tryAcquire(), false);

    time = 59_000;
    assert.equal(limiter.tryAcquire(), false);
    time = 60_001;
    assert.equal(limiter.tryAcquire(), true);
  });
});

describe("aiAdapter: modalita' finta", () => {
  it("senza chiave risponde con una bozza di esempio e lo dichiara", async () => {
    const adapter = createAiAdapter({ apiKey: "" });
    const draft = await adapter.draftInvitation(invitation);

    assert.equal(adapter.isRealModeAvailable(), false);
    assert.equal(draft.source, AI_SOURCE.MOCK);
    assert.match(draft.mockReason, /chiave/);
    assert.match(draft.subject, /Contratto di affitto/);
    assert.match(draft.body, /Mario Rossi/);
    assert.ok(draft.summary.length > 0);
  });

  it("la bozza di esempio non contiene il testo del documento", async () => {
    const adapter = createAiAdapter({ apiKey: "" });
    const draft = await adapter.draftInvitation({ ...invitation, documentText: SECRET_TEXT });
    assert.ok(!JSON.stringify(draft).includes(SECRET_TEXT));
  });

  it("l'oggetto di esempio non supera 80 caratteri", async () => {
    const adapter = createAiAdapter({ apiKey: "" });
    const draft = await adapter.draftInvitation({ ...invitation, title: "T".repeat(200) });
    assert.ok(draft.subject.length <= 80);
  });
});

describe("aiAdapter: con Gemini (client finto)", () => {
  it("restituisce la risposta del modello e lo dichiara", async () => {
    const client = fakeClient(goodAnswer);
    const adapter = createAiAdapter({ client, model: "modello-di-prova" });

    const draft = await adapter.draftInvitation(invitation);

    assert.deepEqual(draft, {
      summary: "Riassunto.",
      subject: "Oggetto",
      body: "Testo.",
      source: AI_SOURCE.GEMINI,
      mockReason: null,
    });
  });

  it("invia modello, formato JSON e richiesta di non conservare i dati", async () => {
    const client = fakeClient(goodAnswer);
    const adapter = createAiAdapter({ client, model: "modello-di-prova" });

    await adapter.draftInvitation(invitation);

    const [request] = client.requests;
    assert.equal(request.model, "modello-di-prova");
    assert.equal(request.store, false);
    assert.equal(request.response_format.mime_type, "application/json");
    assert.match(request.input, /Contratto di affitto/);
  });

  it("documento normale: il testo viene mandato al modello", async () => {
    const client = fakeClient(goodAnswer);
    const adapter = createAiAdapter({ client });
    await adapter.draftInvitation({ ...invitation, documentText: "Clausola 1: il canone e' 500 euro." });
    assert.match(client.requests[0].input, /Clausola 1/);
  });

  it("documento MEDICO: al modello vanno solo titolo e descrizione", async () => {
    const client = fakeClient(goodAnswer);
    const adapter = createAiAdapter({ client });

    await adapter.draftInvitation({ ...invitation, documentText: SECRET_TEXT, isMedical: true });

    const sent = JSON.stringify(client.requests[0]);
    assert.ok(!sent.includes(SECRET_TEXT), "il testo del documento medico non deve partire");
    assert.match(client.requests[0].input, /Contratto di affitto/);
    assert.match(client.requests[0].input, /via Roma/);
  });

  it("se Gemini da' errore usa la bozza di esempio, senza provare altri modelli", async () => {
    const client = fakeClient(() => {
      throw new Error("500 INTERNAL");
    });
    const adapter = createAiAdapter({ client });

    const draft = await adapter.draftInvitation(invitation);

    assert.equal(draft.source, AI_SOURCE.MOCK);
    assert.match(draft.mockReason, /errore/);
    assert.equal(client.requests.length, 1);
  });

  it("chiede alla libreria di non ritentare da sola", async () => {
    const client = fakeClient(goodAnswer);
    await createAiAdapter({ client }).draftInvitation(invitation);
    assert.deepEqual(client.options[0], { maxRetries: 0 });
  });

  it("se il modello principale ha finito le richieste (429) usa il modello di riserva", async () => {
    const client = fakeClient((request) => {
      if (request.model === "principale") throw tooManyRequests();
      return goodAnswer();
    });
    const adapter = createAiAdapter({ client, model: "principale", fallbackModel: "riserva" });

    const draft = await adapter.draftInvitation(invitation);

    assert.equal(draft.source, AI_SOURCE.GEMINI);
    assert.deepEqual(
      client.requests.map((request) => request.model),
      ["principale", "riserva"],
    );
  });

  it("se anche il modello di riserva ha finito le richieste usa la bozza di esempio e dice perche'", async () => {
    const client = fakeClient(() => {
      throw tooManyRequests();
    });
    const adapter = createAiAdapter({ client, model: "principale", fallbackModel: "riserva" });

    const draft = await adapter.draftInvitation(invitation);

    assert.equal(draft.source, AI_SOURCE.MOCK);
    assert.match(draft.mockReason, /limite di richieste gratuite/);
    assert.equal(client.requests.length, 2);
  });

  it("se la risposta non e' JSON valido usa la bozza di esempio", async () => {
    const client = fakeClient(() => ({ output_text: "non sono JSON" }));
    const draft = await createAiAdapter({ client }).draftInvitation(invitation);
    assert.equal(draft.source, AI_SOURCE.MOCK);
  });

  it("se nella risposta manca un campo usa la bozza di esempio", async () => {
    const client = fakeClient(() => ({ output_text: JSON.stringify({ summary: "Solo riassunto" }) }));
    const draft = await createAiAdapter({ client }).draftInvitation(invitation);
    assert.equal(draft.source, AI_SOURCE.MOCK);
    assert.match(draft.mockReason, /incompleta/);
  });

  it("se Gemini non risponde in tempo usa la bozza di esempio", async () => {
    const client = fakeClient(() => new Promise(() => {}));
    const adapter = createAiAdapter({ client, timeoutMs: 20 });
    const draft = await adapter.draftInvitation(invitation);
    assert.equal(draft.source, AI_SOURCE.MOCK);
  });

  it("oltre il limite di richieste al minuto non chiama Gemini", async () => {
    const client = fakeClient(goodAnswer);
    const adapter = createAiAdapter({ client, maxRequestsPerMinute: 2, now: () => 1000 });

    const first = await adapter.draftInvitation(invitation);
    const second = await adapter.draftInvitation(invitation);
    const third = await adapter.draftInvitation(invitation);

    assert.equal(first.source, AI_SOURCE.GEMINI);
    assert.equal(second.source, AI_SOURCE.GEMINI);
    assert.equal(third.source, AI_SOURCE.MOCK);
    assert.match(third.mockReason, /limite/);
    assert.equal(client.requests.length, 2);
  });
});

describe("aiAdapter: riassunto finale", () => {
  const input = {
    title: "Contratto di affitto",
    eventLines: ["12/11/26, 10:00 - anna@esempio.test ha firmato il documento."],
  };

  it("senza chiave restituisce la cronologia come riassunto di esempio", async () => {
    const adapter = createAiAdapter({ apiKey: "" });
    const result = await adapter.summarizeEvents(input);
    assert.equal(result.source, AI_SOURCE.MOCK);
    assert.match(result.summary, /Contratto di affitto/);
    assert.match(result.summary, /anna@esempio.test ha firmato/);
  });

  it("con Gemini restituisce il riassunto del modello", async () => {
    const adapter = createAiAdapter({ client: fakeClient(() => ({ output_text: JSON.stringify({ summary: "Hanno firmato tutti." }) })) });
    const result = await adapter.summarizeEvents(input);
    assert.equal(result.source, AI_SOURCE.GEMINI);
    assert.equal(result.summary, "Hanno firmato tutti.");
  });

  it("se Gemini risponde senza riassunto si usa quello di esempio", async () => {
    const adapter = createAiAdapter({ client: fakeClient(() => ({ output_text: JSON.stringify({ summary: "  " }) })) });
    const result = await adapter.summarizeEvents(input);
    assert.equal(result.source, AI_SOURCE.MOCK);
  });
});

describe("buildInvitationPrompt", () => {
  it("taglia i documenti molto lunghi", () => {
    const prompt = buildInvitationPrompt({ ...invitation, documentText: "x".repeat(50_000) });
    assert.ok(prompt.length < 10_000);
  });

  it("per i documenti medici avvisa il modello di non fare ipotesi", () => {
    const prompt = buildInvitationPrompt({ ...invitation, documentText: SECRET_TEXT, isMedical: true });
    assert.ok(!prompt.includes(SECRET_TEXT));
    assert.match(prompt, /medico/);
  });
});
