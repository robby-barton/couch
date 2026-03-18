import type { MiddlewareHandler } from "hono";
import { validateToken } from "./token.js";

export const authMiddleware: MiddlewareHandler = async (c, next) => {
  const authHeader = c.req.header("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return c.json({ error: "Missing or invalid Authorization header" }, 401);
  }

  const token = authHeader.slice(7);
  if (!validateToken(token)) {
    return c.json({ error: "Invalid token" }, 401);
  }

  await next();
};
