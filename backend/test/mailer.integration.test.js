import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createMailer } from "../src/mail/mailer.js";
import { readMailbox, TEST_SMTP, uniqueAddress } from "./helpers/testMailbox.js";

describe("servizio di posta", () => {
  let mailer;

  before(() => {
    mailer = createMailer(TEST_SMTP);
  });

  after(() => {
    mailer.close();
  });

  it("consegna una e-mail alla casella di prova", async () => {
    const to = uniqueAddress();
    const { messageId } = await mailer.send({
      to,
      subject: "Invito di prova: àèìòù",
      text: "Buongiorno,\nquesta è una e-mail di prova.",
    });
    assert.ok(messageId);

    const [message] = await readMailbox(to);
    assert.deepEqual(message.to, [to]);
    assert.equal(message.from, "noreply@unstamp.local");
    assert.equal(message.subject, "Invito di prova: àèìòù");
    assert.match(message.text, /questa è una e-mail di prova/);
  });

  it("consegna gli allegati", async () => {
    const to = uniqueAddress();
    await mailer.send({
      to,
      subject: "Con allegato",
      text: "In allegato il documento.",
      attachments: [{ filename: "documento.pdf", content: Buffer.from("%PDF-1.4 prova") }],
    });
    const [message] = await readMailbox(to);
    assert.deepEqual(message.attachments, ["documento.pdf"]);
  });

  it("segnala l'errore se il server di posta non risponde", async () => {
    const broken = createMailer({ ...TEST_SMTP, port: 1 });
    await assert.rejects(() => broken.send({ to: uniqueAddress(), subject: "x", text: "x" }));
    broken.close();
  });
});
