import { defineConfig } from "vite";
import solid from "@solidjs/vite-plugin";
import { createApi } from "./server/api.mjs";

// base './' keeps every URL relative, so the build works from any folder.
export default defineConfig({
  base: "./",
  plugins: [
    solid(),
    {
      // The storage API the production server has (server/server.mjs), so progress is kept in dev too.
      name: "map-api",
      configureServer(server) {
        const api = createApi("data");
        server.middlewares.use((req, res, next) => {
          const at = req.url?.indexOf("/api/") ?? -1;
          if (at < 0) return next();
          void api(req, res, req.url!.slice(at + 5).split("?")[0]);
        });
      },
    },
  ],
  build: { target: "es2022" },
});
