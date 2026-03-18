import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { spawn } from "node:child_process";

const couchDir = join(homedir(), ".couch");
const daemonPath = join(couchDir, "daemon.json");

function getDaemonInfo(): { pid: number; port: number } | null {
  if (!existsSync(daemonPath)) return null;
  try {
    const info = JSON.parse(readFileSync(daemonPath, "utf-8"));
    // Check if process is running
    try {
      process.kill(info.pid, 0);
      return info;
    } catch {
      return null;
    }
  } catch {
    return null;
  }
}

function printUsage() {
  console.log(`Usage: couch <command>

Commands:
  start       Start the Couch daemon
  stop        Stop the Couch daemon
  status      Show daemon and session status
  token       Display the auth token
  config      Manage configuration`);
}

async function main() {
  const [command, ...args] = process.argv.slice(2);

  switch (command) {
    case "start": {
      const daemon = getDaemonInfo();
      if (daemon) {
        console.log(`Daemon already running (PID ${daemon.pid}, port ${daemon.port})`);
        process.exit(1);
      }
      // Start the server as the main process
      // In a real deployment, this would fork/detach
      console.log("Starting Couch daemon...");
      const { fileURLToPath } = await import("node:url");
      const serverEntry = join(fileURLToPath(import.meta.url), "..", "index.js");
      const portArg = args.includes("--port") ? args[args.indexOf("--port") + 1] : "3400";
      const child = spawn("node", [serverEntry, "--port", portArg], {
        stdio: "inherit",
        detached: false,
      });
      child.on("exit", (code) => process.exit(code ?? 0));
      break;
    }

    case "stop": {
      const daemon = getDaemonInfo();
      if (!daemon) {
        console.log("No running daemon found.");
        process.exit(1);
      }
      console.log(`Stopping daemon (PID ${daemon.pid})...`);
      process.kill(daemon.pid, "SIGTERM");
      console.log("Sent SIGTERM.");
      break;
    }

    case "status": {
      const daemon = getDaemonInfo();
      if (!daemon) {
        console.log("Daemon is not running.");
        process.exit(0);
      }
      console.log(`Daemon running: PID ${daemon.pid}, port ${daemon.port}`);

      // Fetch sessions from the API
      try {
        const res = await fetch(`http://127.0.0.1:${daemon.port}/api/v1/health`);
        const data = await res.json();
        console.log(`Health: ${data.status}, uptime: ${Math.round(data.uptime)}s`);
      } catch {
        console.log("Could not reach daemon API.");
      }
      break;
    }

    case "token": {
      const daemon = getDaemonInfo();
      if (!daemon) {
        console.log("Daemon is not running. Start it first with: couch start");
        process.exit(1);
      }
      // The token is printed at startup. For now, direct to the console output.
      console.log("Token is printed to the daemon's console output on startup.");
      console.log(`Daemon is running on port ${daemon.port}.`);
      break;
    }

    case "config": {
      console.log("Config management: not yet implemented.");
      console.log("Available keys: refresh_token_lifetime, maxSessions, trustProxy, sandbox.enabled, sandbox.allowedPaths");
      break;
    }

    default:
      printUsage();
      break;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
