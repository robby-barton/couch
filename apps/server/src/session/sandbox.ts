import { existsSync, realpathSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import type { SandboxPath } from "@couch/shared";

const HOME = homedir();

const BUILTIN_RW_PATHS = [`${HOME}/.claude`, "/tmp", `${HOME}/.npm`, `${HOME}/.cache`, `${HOME}/.local`];

function isBwrapAvailable(): boolean {
  try {
    execFileSync("which", ["bwrap"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

export interface SandboxConfig {
  enabled: boolean;
  allowedPaths: SandboxPath[];
  approvedRoots: string[];
}

const bwrapAvailable = isBwrapAvailable();

const DEFAULT_CONFIG: SandboxConfig = {
  enabled: bwrapAvailable,
  allowedPaths: [],
  approvedRoots: [HOME, "/tmp"],
};

let config: SandboxConfig = { ...DEFAULT_CONFIG };

export function getSandboxConfig(): SandboxConfig {
  return config;
}

export function setSandboxConfig(newConfig: Partial<SandboxConfig>): void {
  config = { ...config, ...newConfig };
}

export function validateSandboxPath(requestedPath: string, approvedRoots?: string[]): string {
  const roots = approvedRoots ?? config.approvedRoots;

  if (!path.isAbsolute(requestedPath)) {
    throw new Error(`Sandbox path must be absolute: ${requestedPath}`);
  }

  if (!existsSync(requestedPath)) {
    throw new Error(`Sandbox path does not exist: ${requestedPath}`);
  }

  const resolved = realpathSync(requestedPath);

  const isUnderApprovedRoot = roots.some(
    (root) => resolved.startsWith(root + "/") || resolved === root,
  );

  if (!isUnderApprovedRoot) {
    throw new Error(
      `Sandbox path ${resolved} is not under an approved root. Approved: ${roots.join(", ")}`,
    );
  }

  // Reject overly broad paths
  const tooBroad = [HOME, "/", "/home", "/tmp", "/var"];
  if (tooBroad.includes(resolved)) {
    throw new Error(`Sandbox path too broad: ${resolved}. Bind specific subdirectories instead.`);
  }

  return resolved;
}

export function buildBwrapArgs(
  workingDir: string,
  additionalPaths?: SandboxPath[],
): string[] {
  const bwrapArgs: string[] = [
    "--ro-bind", "/", "/",
    // Home directory needs RW for dotfiles like .claude.json.lock
    "--bind", HOME, HOME,
    "--dev-bind", "/dev", "/dev",
    "--proc", "/proc",
    "--die-with-parent",
    "--setenv", "TERM", "xterm-256color",
    "--setenv", "COUCH_DAEMON_PID", process.pid.toString(),
  ];

  // Built-in read-write paths
  for (const p of BUILTIN_RW_PATHS) {
    if (existsSync(p)) {
      bwrapArgs.push("--bind", p, p);
    }
  }

  // Working directory
  const resolvedWorkingDir = validateSandboxPath(workingDir);
  bwrapArgs.push("--bind", resolvedWorkingDir, resolvedWorkingDir);

  // Global config paths
  for (const sp of config.allowedPaths) {
    const resolved = validateSandboxPath(sp.path);
    bwrapArgs.push(sp.writable ? "--bind" : "--ro-bind", resolved, resolved);
  }

  // Per-session additional paths
  for (const sp of additionalPaths ?? []) {
    const resolved = validateSandboxPath(sp.path);
    bwrapArgs.push(sp.writable ? "--bind" : "--ro-bind", resolved, resolved);
  }

  // Set working directory inside namespace
  bwrapArgs.push("--chdir", resolvedWorkingDir);

  return bwrapArgs;
}
