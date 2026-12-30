import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/simulate": "http://127.0.0.1:8000",
      "/recommend": "http://127.0.0.1:8000",
      "/monte-carlo": "http://127.0.0.1:8000",
      "/explain": "http://127.0.0.1:8000",
      "/sensitivity": "http://127.0.0.1:8000",
      "/evidence": "http://127.0.0.1:8000",
      "/households": "http://127.0.0.1:8000",
      "/health": "http://127.0.0.1:8000",
      "/docs": "http://127.0.0.1:8000",
      "/openapi.json": "http://127.0.0.1:8000",
    },
  },
});
