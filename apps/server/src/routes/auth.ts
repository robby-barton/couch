import { Hono } from "hono";
import { verifyPreSharedToken, refreshAccessToken, redeemSetupCode } from "../auth/token.js";

const auth = new Hono();

auth.post("/setup", async (c) => {
  const body = await c.req.json();
  const code = body?.code;
  if (typeof code !== "string") {
    return c.json({ error: "Missing setup code" }, 400);
  }

  const result = await redeemSetupCode(code);
  if (!result) {
    return c.json({ error: "Invalid or expired setup code" }, 401);
  }

  return c.json(result);
});

auth.post("/verify", async (c) => {
  const body = await c.req.json();
  const token = body?.token;
  if (typeof token !== "string") {
    return c.json({ error: "Missing token" }, 400);
  }

  const result = await verifyPreSharedToken(token);
  if (!result) {
    return c.json({ error: "Invalid token" }, 401);
  }

  return c.json(result);
});

auth.post("/refresh", async (c) => {
  const body = await c.req.json();
  const refreshToken = body?.refreshToken;
  if (typeof refreshToken !== "string") {
    return c.json({ error: "Missing refresh token" }, 400);
  }

  const accessToken = await refreshAccessToken(refreshToken);
  if (!accessToken) {
    return c.json({ error: "Invalid or expired refresh token" }, 401);
  }

  return c.json({ accessToken });
});

export { auth };
