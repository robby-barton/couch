import * as pty from "node-pty";
import type { IPty } from "node-pty";
import type { SandboxPath } from "@couch/shared";
import { getSandboxConfig, buildBwrapArgs, validateSandboxPath } from "./sandbox.js";

export interface SpawnPtyOptions {
  sessionId: string;
  workingDir: string;
  cols?: number;
  rows?: number;
  resume?: boolean;
  additionalPaths?: SandboxPath[];
}

export function spawnPty(opts: SpawnPtyOptions): IPty {
  const { sessionId, workingDir, cols = 80, rows = 24, resume = false, additionalPaths } = opts;

  const claudeArgs = resume ? ["--resume", sessionId] : ["--session-id", sessionId];

  const config = getSandboxConfig();

  // If sandboxing is disabled, spawn directly
  if (!config.enabled) {
    return pty.spawn("claude", claudeArgs, {
      name: "xterm-256color",
      cols,
      rows,
      cwd: workingDir,
      env: {
        ...process.env,
        TERM: "xterm-256color",
        COUCH_DAEMON_PID: process.pid.toString(),
      },
    });
  }

  // Build bwrap arguments
  const bwrapArgs = buildBwrapArgs(workingDir, additionalPaths);
  bwrapArgs.push("--", "claude", ...claudeArgs);

  const resolvedWorkingDir = validateSandboxPath(workingDir);

  return pty.spawn("bwrap", bwrapArgs, {
    name: "xterm-256color",
    cols,
    rows,
    cwd: resolvedWorkingDir,
    env: {
      TERM: "xterm-256color",
      COUCH_DAEMON_PID: process.pid.toString(),
      PATH: process.env.PATH ?? "",
    },
  });
}

export function resizePty(ptyProcess: IPty, cols: number, rows: number): void {
  ptyProcess.resize(cols, rows);
}

export function killPty(ptyProcess: IPty): void {
  ptyProcess.kill();
}
