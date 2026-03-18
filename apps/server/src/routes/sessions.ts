import { Hono } from "hono";
import { CreateSessionSchema } from "@couch/shared";
import type { SessionManager } from "../session/manager.js";

export function createSessionRoutes(sessionManager: SessionManager) {
  const sessions = new Hono();

  // List all sessions
  sessions.get("/", (c) => {
    return c.json(sessionManager.list());
  });

  // Create a new session
  sessions.post("/", async (c) => {
    const body = await c.req.json();
    const parsed = CreateSessionSchema.safeParse(body);
    if (!parsed.success) {
      return c.json({ error: "Invalid request", details: parsed.error.issues }, 400);
    }

    try {
      const session = sessionManager.create(parsed.data);
      return c.json(
        {
          id: session.id,
          name: session.name,
          status: session.status,
          workingDirectory: session.workingDirectory,
          createdAt: session.createdAt,
          lastActiveAt: session.lastActiveAt,
        },
        201,
      );
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Failed to create session" },
        400,
      );
    }
  });

  // Get a single session
  sessions.get("/:id", (c) => {
    const session = sessionManager.get(c.req.param("id"));
    if (!session) {
      return c.json({ error: "Session not found" }, 404);
    }
    return c.json({
      id: session.id,
      name: session.name,
      status: session.status,
      workingDirectory: session.workingDirectory,
      additionalPaths: session.additionalPaths,
      createdAt: session.createdAt,
      lastActiveAt: session.lastActiveAt,
    });
  });

  // Resume a stopped session
  sessions.post("/:id/resume", (c) => {
    try {
      const session = sessionManager.resume(c.req.param("id"));
      return c.json({
        id: session.id,
        name: session.name,
        status: session.status,
      });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Failed to resume session" },
        400,
      );
    }
  });

  // Rename a session
  sessions.post("/:id/rename", async (c) => {
    const body = await c.req.json();
    const name = body?.name;
    if (typeof name !== "string" || name.length < 1 || name.length > 100) {
      return c.json({ error: "Invalid name" }, 400);
    }

    try {
      sessionManager.rename(c.req.param("id"), name);
      return c.json({ ok: true });
    } catch (err) {
      return c.json(
        { error: err instanceof Error ? err.message : "Failed to rename session" },
        400,
      );
    }
  });

  // Delete a session
  sessions.delete("/:id", (c) => {
    sessionManager.delete(c.req.param("id"));
    return c.json({ ok: true });
  });

  return sessions;
}
