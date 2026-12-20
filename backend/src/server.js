// Punto di avvio del server API.
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const app = createApp({ config });

app.listen(config.port, () => {
  console.log(`API di Unstamp in ascolto su http://localhost:${config.port}`);
  console.log(`Rete ${config.chainId}, contratto ${config.contractAddress}`);
});
