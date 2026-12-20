import { URL, fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { type Plugin, defineConfig, loadEnv } from "vite";
import { createLocalTriageMiddleware } from "./src/cli/localApi.js";

function localTriagePlugin(): Plugin {
  let mode = "development";
  let root = process.cwd();
  return {
    name: "local-triage-api",
    configResolved(config) {
      mode = config.mode;
      root = config.root;
    },
    configureServer(server) {
      server.middlewares.use(
        createLocalTriageMiddleware({
          root,
          loadEnv: () => ({ ...loadEnv(mode, root, ""), ...process.env }),
        }),
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), localTriagePlugin()],
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  build: { outDir: "dist-web", emptyOutDir: true },
  server: { fs: { allow: [".", "output"] } },
});
