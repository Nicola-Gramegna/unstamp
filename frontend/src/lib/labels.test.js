import { describe, expect, it } from "vitest";
import { describeEvent } from "./labels.js";

describe("describeEvent", () => {
  it("scrive chi ha fatto l'azione", () => {
    expect(describeEvent({ type: "signed", actorEmail: "anna@esempio.test" })).toBe(
      "anna@esempio.test ha firmato il documento.",
    );
  });

  it("descrive gli eventi del sistema senza autore", () => {
    expect(describeEvent({ type: "registered", actorEmail: null })).toBe(
      "La sessione è stata registrata sulla blockchain.",
    );
  });

  it("mostra cosi' com'e' un tipo di evento che non conosce", () => {
    expect(describeEvent({ type: "evento_nuovo", actorEmail: null })).toBe("evento_nuovo");
  });
});
