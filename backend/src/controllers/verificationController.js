// Controller della verifica pubblica (senza login).
export function createVerificationController({ verificationService }) {
  return {
    async publicStatus(req, res) {
      res.json(await verificationService.getPublicStatus({ chainSessionId: req.params.chainSessionId }));
    },

    async verify(req, res) {
      res.json(await verificationService.verifyDocument({ documentHash: req.params.documentHash }));
    },
  };
}
