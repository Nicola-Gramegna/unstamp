// Deposito temporaneo dei PDF caricati, identificati da un nome casuale.
import { randomBytes } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// Solo nomi generati da questo modulo: impedisce di uscire dalla cartella dei file.
const FILE_ID_PATTERN = /^[0-9a-f]{32}\.pdf$/;

export function createFileStore({ directory }) {
  function filePath(fileId) {
    if (!FILE_ID_PATTERN.test(fileId)) {
      throw new Error(`Identificativo di file non valido: ${fileId}`);
    }
    return path.join(directory, fileId);
  }

  return {
    async save(buffer) {
      await mkdir(directory, { recursive: true });
      const fileId = `${randomBytes(16).toString("hex")}.pdf`;
      await writeFile(filePath(fileId), buffer);
      return fileId;
    },

    async read(fileId) {
      try {
        return await readFile(filePath(fileId));
      } catch (err) {
        if (err.code === "ENOENT") return null;
        throw err;
      }
    },

    async remove(fileId) {
      await rm(filePath(fileId), { force: true });
    },
  };
}
