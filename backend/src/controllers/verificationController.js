// Controller della verifica pubblica (senza login).
export function createVerificationController({ verificationService }) {
  return {
    async verify(req, res) {
      res.json(await verificationService.verifyDocument({ documentHash: req.params.documentHash }));
    },
  };
}
