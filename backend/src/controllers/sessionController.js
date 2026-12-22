// Controller delle sessioni di firma: traduce le richieste HTTP per il servizio.
import { badRequest } from "../errors.js";

export function createSessionController({ sessionService }) {
  return {
    async create(req, res) {
      const { title, description = "", isMedical, invitees, documentHash } = req.body ?? {};

      let inviteeList;
      try {
        inviteeList = JSON.parse(invitees ?? "[]");
      } catch {
        throw badRequest("invitees deve essere un elenco di e-mail in formato JSON");
      }

      const result = await sessionService.createSession(req.user, {
        title,
        description,
        isMedical: isMedical === "true",
        invitees: inviteeList,
        documentHash,
        file: req.file ? { buffer: req.file.buffer, name: req.file.originalname } : null,
      });
      res.status(201).json(result);
    },

    async list(req, res) {
      res.json(await sessionService.listSessions(req.user));
    },

    async get(req, res) {
      res.json(await sessionService.getSession(req.user, req.params.id));
    },

    async accept(req, res) {
      res.json(await sessionService.acceptInvitation(req.user, req.params.id));
    },

    async sign(req, res) {
      const { signature } = req.body ?? {};
      res.json(await sessionService.signSession(req.user, req.params.id, { signature }));
    },

    async document(req, res) {
      const { buffer } = await sessionService.getDocument(req.user, req.params.id);
      res.type("application/pdf").send(buffer);
    },
  };
}
