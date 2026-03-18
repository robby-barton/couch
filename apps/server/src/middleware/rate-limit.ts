import type { MiddlewareHandler, Context } from "hono";

interface RateLimitConfig {
  max: number;
  windowMs: number;
}

interface WindowEntry {
  count: number;
  resetAt: number;
}

export function getClientIp(c: Context, trustProxy: string | false = false): string {
  if (trustProxy === "cloudflare") {
    const cfIp = c.req.header("cf-connecting-ip");
    if (cfIp) return cfIp;
  }
  if (trustProxy === "proxy") {
    const xff = c.req.header("x-forwarded-for");
    if (xff) return xff.split(",")[0].trim();
  }
  // Fall back to socket address
  return c.req.header("x-real-ip") ?? "unknown";
}

export function createRateLimiter(config: RateLimitConfig): MiddlewareHandler {
  const windows = new Map<string, WindowEntry>();

  // Cleanup expired entries periodically
  setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of windows) {
      if (entry.resetAt <= now) {
        windows.delete(key);
      }
    }
  }, 60_000);

  return async (c, next) => {
    const ip = getClientIp(c);
    const now = Date.now();

    let entry = windows.get(ip);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + config.windowMs };
      windows.set(ip, entry);
    }

    entry.count++;

    if (entry.count > config.max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      c.header("Retry-After", String(retryAfter));
      return c.json({ error: "Too many requests" }, 429);
    }

    await next();
  };
}

// Pre-configured limiters
export const authRateLimit = createRateLimiter({ max: 5, windowMs: 60_000 });
export const refreshRateLimit = createRateLimiter({ max: 10, windowMs: 60_000 });
export const apiRateLimit = createRateLimiter({ max: 60, windowMs: 60_000 });
export const wsRateLimit = createRateLimiter({ max: 10, windowMs: 60_000 });
