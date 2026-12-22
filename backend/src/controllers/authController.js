// Controller di registrazione e accesso.
import { toPublicUser } from "../services/authService.js";

export function createAuthController({ authService }) {
  return {
    async register(req, res) {
      const { email, password, name, profileType } = req.body ?? {};
      res.status(201).json(await authService.register({ email, password, name, profileType }));
    },

    async login(req, res) {
      const { email, password } = req.body ?? {};
      res.json(await authService.login({ email, password }));
    },

    me(req, res) {
      res.json({ user: toPublicUser(req.user) });
    },
  };
}
