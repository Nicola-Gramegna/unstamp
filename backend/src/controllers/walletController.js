// Controller del collegamento del wallet.
export function createWalletController({ walletService }) {
  return {
    async challenge(req, res) {
      const { address } = req.body ?? {};
      res.json(await walletService.createChallenge(req.user, { address }));
    },

    async link(req, res) {
      const { address, signature } = req.body ?? {};
      res.json(await walletService.linkWallet(req.user, { address, signature }));
    },
  };
}
