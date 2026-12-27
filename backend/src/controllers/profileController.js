// Controller del controllo del profilo.
import { badRequest } from "../errors.js";

export function createProfileController({ profileService }) {
  return {
    async verify(req, res) {
      let declared;
      try {
        declared = JSON.parse(req.body?.declared ?? "null");
      } catch {
        throw badRequest("declared deve essere in formato JSON");
      }
      const result = await profileService.verifyProfile(req.user, {
        declared,
        file: req.file ? { buffer: req.file.buffer } : null,
      });
      res.json(result);
    },
  };
}
