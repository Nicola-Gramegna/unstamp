// Middleware delle rotte riservate: legge il token e carica l'utente.
import { HttpError } from "../errors.js";

export function createRequireAuth({ tokenService, userRepository }) {
  return async function requireAuth(req, res, next) {
    const header = req.get("Authorization") ?? "";
    const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : null;

    const userId = token ? tokenService.verify(token) : null;
    const user = userId ? await userRepository.findById(userId) : null;
    if (!user) {
      throw new HttpError(401, "Devi fare il login");
    }

    req.user = user;
    next();
  };
}
