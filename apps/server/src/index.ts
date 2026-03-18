import { serve } from "@hono/node-server";
import { createApp } from "./server.js";
import { generateToken, initAuth, generatePreSharedToken, generateSetupCode } from "./auth/token.js";
import { attachWebSocket } from "./ws/handler.js";
import { initDb, closeDb } from "./db/client.js";
import { SessionManager } from "./session/manager.js";
import { writeFileSync, readFileSync, existsSync, mkdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { getSandboxConfig, setSandboxConfig } from "./session/sandbox.js";

const port = parseInt(process.argv.find((_, i, a) => a[i - 1] === "--port") ?? "3400", 10);
const bind = process.argv.find((_, i, a) => a[i - 1] === "--bind") ?? "0.0.0.0";
const noSandbox = process.argv.includes("--no-sandbox");

if (noSandbox) {
  setSandboxConfig({ enabled: false });
}

// Initialize database
const db = initDb();

// Initialize auth system
initAuth(db);

// Initialize session manager and reconcile state
const sessionManager = new SessionManager({ db });
sessionManager.reconcileOnStartup();

// Generate ephemeral token (Phase 1 compat) and pre-shared token
const ephemeralToken = generateToken();

// Create and start server
const app = createApp(sessionManager);

const server = serve(
  {
    fetch: app.fetch,
    port,
    hostname: bind,
  },
  async (info) => {
    const sandbox = getSandboxConfig();
    console.log(`Couch server listening on http://${bind}:${info.port}`);
    console.log(`Sandbox: ${sandbox.enabled ? "enabled" : "disabled (bwrap not found)"}`);
    console.log(`Auth token: ${ephemeralToken}`);

    // Generate pre-shared token if not yet set
    const preSharedToken = await generatePreSharedToken();
    console.log(`Pre-shared token: ${preSharedToken}`);

    // Generate setup code for QR
    const setupCode = await generateSetupCode();
    const setupUrl = `http://${bind === "0.0.0.0" ? "localhost" : bind}:${info.port}/#code=${setupCode}`;
    console.log(`Setup URL: ${setupUrl}`);
  },
);

attachWebSocket(server, sessionManager);

// Write daemon.json
const couchDir = join(homedir(), ".couch");
mkdirSync(couchDir, { recursive: true });
const daemonPath = join(couchDir, "daemon.json");

// Check for existing daemon
if (existsSync(daemonPath)) {
  try {
    const existing = JSON.parse(readFileSync(daemonPath, "utf-8"));
    try {
      process.kill(existing.pid, 0);
      console.error(`Another daemon is already running (PID ${existing.pid})`);
      process.exit(1);
    } catch {
      // Process not running, safe to overwrite
    }
  } catch {
    // Invalid daemon.json, overwrite
  }
}

writeFileSync(daemonPath, JSON.stringify({ pid: process.pid, port }, null, 2));

// Graceful shutdown
function shutdown() {
  console.log("\nShutting down...");
  sessionManager.persistAll();
  closeDb();

  try {
    unlinkSync(daemonPath);
  } catch {
    // Ignore
  }

  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
