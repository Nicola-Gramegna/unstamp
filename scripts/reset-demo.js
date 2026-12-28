// Azzera i dati della demo: database, file caricati e blockchain locale.
import { spawnSync } from "node:child_process";
import path from "node:path";
import { createInterface } from "node:readline/promises";

const PROJECT_DIR = path.join(import.meta.dirname, "..");

function run(command, args) {
  console.log(`\n> ${command} ${args.join(" ")}`);
  const result = spawnSync(command, args, { cwd: PROJECT_DIR, stdio: "inherit" });
  if (result.status !== 0) {
    console.error("\nIl comando non e' riuscito: reset interrotto. Docker Desktop e' avviato?");
    process.exit(1);
  }
}

if (!process.argv.includes("--si")) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  const answer = await terminal.question(
    "Questo cancella TUTTI i dati della demo (account, sessioni, e-mail, blockchain locale).\nScrivi si per continuare: ",
  );
  terminal.close();
  if (answer.trim().toLowerCase() !== "si") {
    console.log("Reset annullato: non e' stato cancellato nulla.");
    process.exit(0);
  }
}

run("docker", ["compose", "down", "-v"]);
run("docker", ["compose", "up", "-d"]);

console.log("\nReset completato. L'app e' vuota e pronta:");
console.log("  sito     http://localhost:5173");
console.log("  posta    http://localhost:8025");
console.log("Gli account vanno creati di nuovo. In MetaMask non serve cambiare nulla.");
