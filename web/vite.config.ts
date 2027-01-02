import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Support's page. `npm run build:web` writes dist/page, which src/page.ts serves at any address: so its files' addresses
// are relative, and made whole there. `ask-us-web` runs it with hot reload, beside `ask-us-app`.
const app = "http://localhost:3000";
export default defineConfig(({ command }) => ({
  root: import.meta.dirname,
  base: command === "build" ? "./" : "/app/",
  plugins: [react()],
  build: { outDir: "../dist/page", emptyOutDir: true },
  server: { proxy: { "/app/api": app, "/favicon.svg": app } },
}));
