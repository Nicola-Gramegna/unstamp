// Creazione e verifica dei token di accesso firmati.
import jwt from "jsonwebtoken";

const EXPIRES_IN = "8h";

export function createTokenService({ secret }) {
  return {
    issue(userId) {
      return jwt.sign({ sub: String(userId) }, secret, { expiresIn: EXPIRES_IN });
    },

    verify(token) {
      try {
        return jwt.verify(token, secret).sub;
      } catch {
        return null;
      }
    },
  };
}
