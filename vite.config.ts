import { signaling } from "./server/signals.mjs";
import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  plugins: [
    {
      name: "planning-poker-signals",
      configureServer(server) {
        server.middlewares.use(signaling());
      },
      configurePreviewServer(server) {
        server.middlewares.use(signaling());
      },
    },
  ],
  server: { host: "127.0.0.1", port: 3000 },
  preview: { host: "127.0.0.1", port: 3000 },
});
