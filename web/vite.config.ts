import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The page at /app. `npm run build:web` writes web/dist, which the app serves. `ask-us-web` runs it with hot reload, beside `ask-us-app`.
const app = "http://localhost:3000";
export default defineConfig({
  root: import.meta.dirname,
  base: "/app/",
  plugins: [react()],
  build: { outDir: "dist", emptyOutDir: true },
  server: { proxy: { "/app/api": app, "/favicon.svg": app } },
});
