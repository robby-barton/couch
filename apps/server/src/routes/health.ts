import { Hono } from "hono";

const health = new Hono();

health.get("/", (c) => {
  return c.json({
    status: "ok",
    version: "0.0.1",
    uptime: process.uptime(),
  });
});

export { health };
