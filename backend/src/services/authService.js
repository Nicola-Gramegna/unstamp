// Servizio di registrazione e accesso.
import { hashPassword, verifyPassword } from "../auth/passwords.js";
import { badRequest, HttpError } from "../errors.js";
import { isDuplicateKeyError } from "../repositories/userRepository.js";

export const PROFILE_TYPES = ["user", "organization", "professional"];

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8;

export function toPublicUser(user) {
  return {
    id: String(user._id),
    email: user.email,
    name: user.name,
    profileType: user.profileType,
    walletAddress: user.walletAddress,
    verified: user.verified,
    verification: user.verification ?? null,
  };
}

export function createAuthService({ userRepository, tokenService }) {
  return {
    async register({ email, password, name, profileType }) {
      if (typeof email !== "string" || !EMAIL_PATTERN.test(email.trim())) {
        throw badRequest("Indirizzo e-mail non valido");
      }
      if (typeof password !== "string" || password.length < MIN_PASSWORD_LENGTH) {
        throw badRequest(`La password deve avere almeno ${MIN_PASSWORD_LENGTH} caratteri`);
      }
      if (typeof name !== "string" || name.trim() === "") {
        throw badRequest("Il nome e' obbligatorio");
      }
      if (!PROFILE_TYPES.includes(profileType)) {
        throw badRequest("Tipo di profilo non valido");
      }

      try {
        const user = await userRepository.create({
          email: email.trim().toLowerCase(),
          passwordHash: await hashPassword(password),
          name: name.trim(),
          profileType,
        });
        return { token: tokenService.issue(user._id), user: toPublicUser(user) };
      } catch (err) {
        if (isDuplicateKeyError(err)) {
          throw new HttpError(409, "Esiste gia' un account con questa e-mail");
        }
        throw err;
      }
    },

    async login({ email, password }) {
      const wrong = new HttpError(401, "E-mail o password non corretti");
      if (typeof email !== "string" || typeof password !== "string") throw wrong;

      const user = await userRepository.findByEmail(email.trim().toLowerCase());
      if (!user) throw wrong;
      if (!(await verifyPassword(password, user.passwordHash))) throw wrong;

      return { token: tokenService.issue(user._id), user: toPublicUser(user) };
    },
  };
}
