// Configurazione di Vite: plugin React e Tailwind, proxy verso l'API.
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const apiTarget = process.env.API_TARGET ?? "http://localhost:3000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      "/api": apiTarget,
    },
    watch: {
      usePolling: process.env.VITE_USE_POLLING === "true",
    },
  },
});
