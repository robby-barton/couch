import { Hono } from "hono";
import { health } from "./routes/health.js";
import { auth } from "./routes/auth.js";
import { createSessionRoutes } from "./routes/sessions.js";
import { authMiddleware } from "./auth/middleware.js";
import { authRateLimit, refreshRateLimit, apiRateLimit } from "./middleware/rate-limit.js";
import type { SessionManager } from "./session/manager.js";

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

  return app;
}
