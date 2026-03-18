import { Hono } from "hono";
import { serveStatic } from "@hono/node-server/serve-static";
import { health } from "./routes/health.js";
import { auth } from "./routes/auth.js";
import { createSessionRoutes } from "./routes/sessions.js";
import { authMiddleware } from "./auth/middleware.js";
import { authRateLimit, refreshRateLimit, apiRateLimit } from "./middleware/rate-limit.js";
import type { SessionManager } from "./session/manager.js";
import { resolve } from "node:path";

export function createApp(sessionManager: SessionManager) {
  const app = new Hono();

  // Public routes
  app.route("/api/v1/health", health);

  // Auth routes (public, rate-limited)
  app.use("/api/v1/auth/setup", authRateLimit);
  app.use("/api/v1/auth/verify", authRateLimit);
  app.use("/api/v1/auth/refresh", refreshRateLimit);
  app.route("/api/v1/auth", auth);

  // Protected routes
  app.use("/api/v1/sessions/*", apiRateLimit);
  app.use("/api/v1/sessions/*", authMiddleware);
  app.route("/api/v1/sessions", createSessionRoutes(sessionManager));

  // Serve static files from web client build
  const webDistPath = resolve(import.meta.dirname, "../../web/dist");
  app.use("/*", serveStatic({ root: webDistPath, rewriteRequestPath: (path) => path }));
  // SPA fallback — serve index.html for non-file routes
  app.get("/*", async (c) => {
    const { readFile } = await import("node:fs/promises");
    const html = await readFile(resolve(webDistPath, "index.html"), "utf-8");
    return c.html(html);
  });

  return app;
}
