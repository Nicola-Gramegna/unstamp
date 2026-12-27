// Controller della revoca: proposta, conferma e ritiro.
export function createRevocationController({ revocationService }) {
  return {
    async propose(req, res) {
      const { reasons, signature } = req.body ?? {};
      res.status(201).json(await revocationService.proposeRevocation(req.user, req.params.id, { reasons, signature }));
    },

    async confirm(req, res) {
      const { signature } = req.body ?? {};
      res.json(await revocationService.confirmRevocation(req.user, req.params.id, { signature }));
    },

    async withdraw(req, res) {
      res.json(await revocationService.withdrawRevocation(req.user, req.params.id));
    },
  };
}
