// Controller delle sessioni di firma: traduce le richieste HTTP per il servizio.
import { badRequest } from "../errors.js";

export function createSessionController({ sessionService }) {
  return {
    async create(req, res) {
      const { title, description = "", isMedical, invitees, documentHash, inviteSubject, inviteBody } =
        req.body ?? {};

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
        inviteSubject,
        inviteBody,
        file: req.file ? { buffer: req.file.buffer, name: req.file.originalname } : null,
      });
      res.status(201).json(result);
    },

    async draftInvitation(req, res) {
      const { title, description = "", isMedical } = req.body ?? {};
      const draft = await sessionService.draftInvitation(req.user, {
        title,
        description,
        isMedical: isMedical === "true",
        file: req.file ? { buffer: req.file.buffer, name: req.file.originalname } : null,
      });
      res.json(draft);
    },

    async list(req, res) {
      const { q, group, role, from, to } = req.query;
      res.json(await sessionService.listSessions(req.user, { q, group, role, from, to }));
    },

    async get(req, res) {
      res.json(await sessionService.getSession(req.user, req.params.id));
    },

    async accept(req, res) {
      res.json(await sessionService.acceptInvitation(req.user, req.params.id));
    },

    async decline(req, res) {
      const { reason } = req.body ?? {};
      res.json(await sessionService.declineInvitation(req.user, req.params.id, { reason }));
    },

    async cancel(req, res) {
      res.json(await sessionService.cancelSession(req.user, req.params.id));
    },

    async sign(req, res) {
      const { signature } = req.body ?? {};
      res.json(await sessionService.signSession(req.user, req.params.id, { signature }));
    },

    async events(req, res) {
      res.json(await sessionService.getEvents(req.user, req.params.id));
    },

    async document(req, res) {
      const { buffer } = await sessionService.getDocument(req.user, req.params.id);
      res.type("application/pdf").send(buffer);
    },
  };
}
