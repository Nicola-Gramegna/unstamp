// Controller della verifica di una firma.
export function createSignatureController({ signatureService }) {
  return {
    getMessage(req, res) {
      const { sessionId, documentHash } = req.query;
      res.json(signatureService.getSignMessage({ sessionId, documentHash }));
    },

    verify(req, res) {
      const { sessionId, documentHash, address, signature } = req.body ?? {};
      res.json(signatureService.verifySignature({ sessionId, documentHash, address, signature }));
    },
  };
}
