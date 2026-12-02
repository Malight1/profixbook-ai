/// <reference types="vitest/config" />
import { defineConfig, loadEnv, type Plugin, type ViteDevServer } from "vite";
import react from "@vitejs/plugin-react";

// In production the files in /api run as Vercel serverless functions.
// In local dev this plugin serves the same handlers from the Vite server,
// so `npm run dev` gives the full app, Claude routes included.
function localApi(): Plugin {
  return {
    name: "local-api",
    configureServer(server: ViteDevServer) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith("/api/")) return next();
        const name = req.url.slice(5).split("?")[0].replace(/[^a-z-]/g, "");
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const raw = Buffer.concat(chunks).toString("utf8");
          const body = raw ? JSON.parse(raw) : {};
          const mod = await server.ssrLoadModule(`/api/${name}.ts`);
          const shim = {
            statusCode: 200,
            status(code: number) { this.statusCode = code; return this; },
            json(data: unknown) {
              res.statusCode = this.statusCode;
              res.setHeader("Content-Type", "application/json");
              res.end(JSON.stringify(data));
            },
          };
          await mod.default({ method: req.method, body, headers: req.headers }, shim);
        } catch (err) {
          console.error(err);
          res.statusCode = 500;
          res.end(JSON.stringify({ error: "local api failure" }));
        }
      });
    },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ""));
  return {
    plugins: [react(), localApi()],
    test: { environment: "node", include: ["tests/**/*.test.ts"] },
  };
});
