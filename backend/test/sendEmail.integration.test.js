import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { createMailer } from "../src/mail/mailer.js";
import { createJobRepository, JOB_STATUS } from "../src/repositories/jobRepository.js";
import { createSendEmailHandler, SEND_EMAIL } from "../src/worker/handlers/sendEmail.js";
import { createJobRunner } from "../src/worker/jobRunner.js";
import { openTestDatabase } from "./helpers/testDatabase.js";
import { readMailbox, TEST_SMTP, uniqueAddress } from "./helpers/testMailbox.js";

describe("lavoro send_email", () => {
  let testDb;
  let jobRepository;
  let mailer;

  before(async () => {
    testDb = await openTestDatabase();
    jobRepository = createJobRepository({ db: testDb.db });
    mailer = createMailer(TEST_SMTP);
  });

  after(async () => {
    mailer.close();
    await testDb.close();
  });

  function runnerWith(usedMailer) {
    return createJobRunner({
      jobRepository,
      handlers: { [SEND_EMAIL]: createSendEmailHandler({ mailer: usedMailer }) },
    });
  }

  it("il worker invia l'e-mail messa in coda", async () => {
    const to = uniqueAddress();
    const job = await jobRepository.enqueue({
      type: SEND_EMAIL,
      payload: { to, subject: "Sei stato invitato", text: "Apri il link per leggere il documento." },
    });

    assert.equal(await runnerWith(mailer).runOnce(), true);

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.DONE);
    assert.ok(saved.result.messageId);
    const [message] = await readMailbox(to);
    assert.equal(message.subject, "Sei stato invitato");
  });

  it("se il server di posta non risponde, il lavoro verra' riprovato", async () => {
    const broken = createMailer({ ...TEST_SMTP, port: 1 });
    const job = await jobRepository.enqueue({
      type: SEND_EMAIL,
      payload: { to: uniqueAddress(), subject: "x", text: "x" },
    });

    await runnerWith(broken).runOnce();
    broken.close();

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.PENDING);
    assert.equal(saved.attempts, 1);
    assert.ok(saved.lastError);
    await jobRepository.markFailed(job._id, "tolto dal test");
  });

  it("una e-mail incompleta fallisce subito, senza altri tentativi", async () => {
    const job = await jobRepository.enqueue({
      type: SEND_EMAIL,
      payload: { to: uniqueAddress(), subject: "", text: "manca l'oggetto" },
    });

    await runnerWith(mailer).runOnce();

    const saved = await jobRepository.findById(job._id);
    assert.equal(saved.status, JOB_STATUS.FAILED);
    assert.match(saved.lastError, /incompleta/);
  });
});
