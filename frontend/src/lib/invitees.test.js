import { describe, expect, it } from "vitest";
import { parseInvitees } from "./invitees.js";

describe("parseInvitees", () => {
  it("accetta e-mail separate da virgole, punti e virgola, spazi e a capo", () => {
    expect(parseInvitees("a@x.it, b@x.it;c@x.it\n d@x.it  e@x.it")).toEqual([
      "a@x.it",
      "b@x.it",
      "c@x.it",
      "d@x.it",
      "e@x.it",
    ]);
  });

  it("ignora spazi e separatori in piu'", () => {
    expect(parseInvitees("  a@x.it ,, \n\n")).toEqual(["a@x.it"]);
    expect(parseInvitees("   ")).toEqual([]);
  });
});
