# Couch: Architecture Design Document

**Date**: 2026-03-16
**Status**: Draft / MVP Design
**Author**: Tech Lead

---

## 1. System Overview

Couch is a mobile-first remote session manager for AI coding agents (e.g., Claude Code, OpenCode). It consists of a server daemon running on the user's development machine and a Progressive Web App (PWA) that provides a terminal-like interface accessible from a phone or tablet.

### Component Diagram

```
┌──────────────────────────────────────────────────────────┐
│                    User's Dev Machine                    │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │                    couch-server                    │  │
│  │                                                    │  │
│  │  ┌──────────┐  ┌──────────────┐  ┌──────────────┐  │  │
│  │  │ HTTP API │  │ WebSocket    │  │  Session     │  │  │
│  │  │ (Hono)   │  │  Server      │  │ Manager      │  │  │
│  │  │          │  │              │  │              │  │  │
│  │  │ - Auth   │  │ - Terminal   │  │ - Spawn      │  │  │
│  │  │ - CRUD   │  │   streaming  │  │ - Resume     │  │  │
│  │  │ - Static │  │ - Input      │  │ - List       │  │  │
│  │  │   assets │  │   relay      │  │ - Kill       │  │  │
│  │  └────┬─────┘  └──────┬───────┘  └──────┬───────┘  │  │
│  │       │               │                 │          │  │
│  │       └───────────────┼─────────────────┘          │  │
│  │                       │                            │  │
│  │              ┌────────┴────────┐                   │  │
│  │              │   PTY Manager   │                   │  │
│  │              │                 │                   │  │
│  │              │  node-pty forks │                   │  │
│  │              │  per session    │                   │  │
│  │              └────────┬────────┘                   │  │
│  │                       │                            │  │
│  │         ┌─────────────┼─────────────┐              │  │
│  │         │             │             │              │  │
│  │    ┌────┴────┐  ┌────┴────┐  ┌────┴────┐           │  │
│  │    │ claude  │  │ claude  │  │ claude  │           │  │
│  │    │ code    │  │ code    │  │ code    │           │  │
│  │    │ (pty 1) │  │ (pty 2) │  │ (pty N) │           │  │
│  │    └─────────┘  └─────────┘  └─────────┘           │  │
│  └────────────────────────────────────────────────────┘  │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │  SQLite (sessions.db)                              │  │
│  │  - Session metadata, scrollback, auth tokens       │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
                             │
                        HTTPS + WSS
                    (via tunnel or LAN)
                             │
┌─────────────────────────────┴────────────────────────────┐
│                      Mobile Device                       │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │               PWA (React + xterm.js)               │  │
│  │                                                    │  │
│  │  ┌──────────┐  ┌──────────────┐  ┌──────────────┐  │  │
│  │  │ Session  │  │ Terminal     │  │ Mobile       │  │  │
│  │  │ List     │  │ View         │  │ Input        │  │  │
│  │  │          │  │ (xterm.js)   │  │ Bar          │  │  │
│  │  └──────────┘  └──────────────┘  └──────────────┘  │  │
│  │                                                    │  │
│  │  ┌──────────┐  ┌──────────────┐                    │  │
│  │  │ Auth     │  │  WS Client   │                    │  │
│  │  │ Screen   │  │  + Reconnect │                    │  │
│  │  └──────────┘  └──────────────┘                    │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
```

### Data Flow

```
User types on phone
    → PWA captures keystroke
    → WebSocket sends input frame
    → Server relays to PTY stdin
    → Claude Code processes
    → PTY stdout emits output
    → Server streams output frame over WebSocket
    → PWA renders in xterm.js
```

---

## 2. Tech Stack

### Server

| Technology | Purpose | Justification |
|---|---|---|
| **Node.js 22+** | Runtime | Required for `node-pty` native addon. Bun cannot run node-pty reliably. |
| **Hono** | HTTP framework | Lightweight (14KB), fast, works on Node.js. Better than Express for new projects — typed routes, middleware composition, no legacy baggage. |
| **ws** | WebSocket server | Battle-tested, zero-dependency WebSocket implementation. Hono's built-in WS adapter can wrap this. |
| **node-pty** | PTY spawning | The standard for terminal emulation in Node.js. Spawns real pseudo-terminals so Claude Code behaves exactly as in a real terminal. |
| **better-sqlite3** | Session persistence | Synchronous SQLite bindings. Perfect for single-user local daemon — no DB server needed, fast, zero-config. |
| **zod** | Schema validation | Runtime validation for API inputs, config, and WebSocket messages. |
| **crypto.randomUUID** | ID generation | Native Node.js UUID v4 — required by Claude Code's `--session-id` flag. |
| **@node-rs/argon2** | Password hashing | For hashing the auth token/passphrase at rest. Rust-based, faster than the `argon2` npm package. |

### Client (PWA)

| Technology | Purpose | Justification |
|---|---|---|
| **Vite** | Build tool | Fast HMR, excellent PWA plugin ecosystem, simple config. |
| **React 19** | UI framework | Component model fits the multi-view PWA structure. Familiar ecosystem. |
| **xterm.js** | Terminal rendering | Industry standard terminal emulator for the browser. Used by VS Code, Coder, and every web terminal product. Renders ANSI escape sequences correctly. |
| **@xterm/addon-fit** | Terminal sizing | Auto-fits terminal to container dimensions — critical for mobile. |
| **@xterm/addon-webgl** | Terminal rendering | WebGL renderer for smooth scrolling and better performance on mobile. |
| **vite-plugin-pwa** | PWA support | Service worker generation, manifest, offline caching. |
| **Tailwind CSS 4** | Styling | Utility-first, good for mobile-responsive layouts. Minimal CSS to ship. |

### Shared

| Technology | Purpose |
|---|---|
| **TypeScript 5.7+** | Type safety across server and client |
| **zod** | Shared schema definitions for API contracts |
| **tsup** | Server bundling (fast esbuild-based) |

### Why Not...

- **Bun runtime for server**: `node-pty` is a native N-API addon that requires Node.js. Bun's Node compatibility layer has known issues with native addons that manage file descriptors (PTY). Use Bun only as package manager if desired.
- **Socket.IO**: Over-engineered for this use case. Raw `ws` + a thin message protocol is simpler and gives full control over the binary/text framing.
- **Electron/Tauri**: This is a web app, not a native app. PWA gives installability without app store overhead.
- **tRPC**: Adds complexity for what is essentially 4-5 REST endpoints. Hono's typed routes + zod is sufficient.
- **MongoDB/Postgres**: Overkill. Single-user daemon with a handful of session records — SQLite is the correct choice.

---

## 3. Server Architecture

### 3.1 Process Model

The server runs as a single Node.js process (daemon) that:

1. Serves the PWA static assets
2. Handles REST API requests for session management
3. Manages WebSocket connections for terminal streaming
4. Spawns and manages child PTY processes

```
couch-server (Node.js process)
    ├── HTTP server (Hono) on port 3400
    │   ├── /api/* — REST endpoints
    │   ├── /ws/:sessionId — WebSocket upgrade
    │   └── /* — static PWA assets
    ├── SessionManager (in-memory + SQLite)
    │   ├── Map<sessionId, ManagedSession>
    │   └── SQLite for persistence across daemon restarts
    └── PTY processes (child processes via node-pty)
        ├── claude --resume <uuid> (resumed sessions)
        └── claude (new sessions)
```

### 3.2 Session Manager

```typescript
// Fixed-size ring buffer for scrollback. Wraps around when full, so only the
// most recent N bytes are retained. toBuffer() returns the contents in order.
class ScrollbackRingBuffer {
  private buf: Uint8Array;
  private head = 0;
  private full = false;
  constructor(private capacity = 100 * 1024) { this.buf = new Uint8Array(capacity); }
  write(data: Uint8Array): void { /* append, advance head, set full flag */ }
  toBuffer(): Buffer { /* return contents in write order */ }
}

interface ManagedSession {
  id: string;                        // UUID — used for both --session-id and --resume
  name: string;
  status: "running" | "stopped" | "restarting" | "error";
  pty: IPty | null;                 // null if stopped
  scrollbackBuffer: ScrollbackRingBuffer; // capped ring buffer of raw PTY output for reconnection
  connectedClients: Set<WebSocket>;
  workingDirectory: string;
  createdAt: number;
  lastActiveAt: number;
}
```

**Key behaviors**:

- **Spawn**: Generates a UUID and passes it to Claude Code via `claude --session-id <uuid>`, so the session ID is known at creation time (no output parsing needed). Forks via `node-pty.spawn()` in the specified working directory.
- **Resume**: On daemon restart, reads session metadata from SQLite. When a client connects to a previously-running session, re-spawns with `claude --resume <uuid>` (same UUID from the original spawn).
- **Startup reconciliation**: On daemon start: (1) all sessions with `status = 'running'` in SQLite are marked `stopped` — PTY processes do not survive a daemon restart; (2) kill any orphaned bwrap wrapper processes from a previous crash by scanning `/proc/*/environ` for `COUCH_DAEMON_PID=<previous-pid>` (same-UID, readable without root) and sending SIGTERM/SIGKILL to matched PIDs. The daemon PID is read from `~/.couch/daemon.json` before overwriting it. Using the specific daemon PID in the env var (instead of a generic marker) prevents killing processes from a concurrent daemon instance or unrelated sessions. Killing the bwrap wrapper also kills its sandboxed children (claude and any subprocesses). Note: bwrap's `--die-with-parent` watches the immediate parent (the node-pty helper process), not the Node.js server, so orphaned bwrap/claude processes can survive a server crash.
- **Scrollback buffer**: Maintains a `ScrollbackRingBuffer` (default 100KB) of recent PTY output per session. The ring buffer uses a fixed-size `Uint8Array` with a write pointer that wraps around, so only the most recent output is retained. When a client connects or reconnects, the buffer contents are replayed in write order. On persist to SQLite, `toBuffer()` linearizes the ring contents in write order and the result is zlib-compressed. On load, the compressed blob is decompressed and written sequentially into a fresh `ScrollbackRingBuffer` — no attempt is made to restore the original head pointer or wrap state. If the buffer capacity was changed between persist and load, the data is truncated naturally by the ring buffer's wrap-around behavior. On replay (via `SCROLLBACK` frame), a full terminal reset sequence (`\x1bc` — RIS, Reset to Initial State) is prepended to clear all terminal state (colors, cursor position, alternate screen, bracketed paste, scroll region, etc.) from a potentially split ANSI escape sequence at the wrap point. Known limitation: RIS clears terminal modes that Claude Code may have set (e.g., application cursor keys) — these are re-established on the next interaction.
- **Max session cap**: The daemon enforces a configurable `maxSessions` limit (default 10). Creating a session beyond this limit returns an error. This prevents runaway resource consumption.
- **Cleanup**: Sessions where the Claude Code process has exited are marked `stopped`. Stopped sessions can be resumed. Sessions older than 30 days are pruned. Expired/used setup codes, expired refresh tokens, and excess refresh tokens (keep only the 10 most recent per "forever" mode to prevent unbounded accumulation from repeated manual logins) are also pruned during the same cleanup pass.
- **Hot-reload sandbox paths**: Bwrap namespaces are immutable after creation, so adding a new path requires a session restart. The session manager handles this transparently:

  ```
  PATCH /paths request received
      → Server sends STATE frame { status: "restarting" } to all connected clients
      → Client shows "Restarting session..." overlay (terminal stays visible underneath)
      → Server saves current scrollback buffer
      → Server sends SIGTERM to PTY, waits up to 5s, then SIGKILL if needed
      → Server updates session's additionalPaths in SQLite
      → Server respawns with updated bwrap args + claude --resume <uuid>
      → Server replays saved scrollback to all connected clients via SCROLLBACK frame
      → Server sends STATE frame { status: "running" }
      → Client hides overlay, session continues
  ```

  From the user's perspective on the phone: a ~2-3 second pause with a "Restarting session..." message, then back to where they were with the new path available.

### 3.3 PTY Management & Sandboxing

Each Claude Code session is spawned inside a **Bubblewrap (`bwrap`)** sandbox. The sandbox makes the base filesystem read-only and only grants read-write access to the project directory and explicitly allowed paths. Sandboxing is **always-on by default** with a `--no-sandbox` escape hatch via config.

#### Why Bubblewrap

- **Unprivileged** — no root required, uses Linux user namespaces
- **Zero-config** — single static binary, no daemon
- **Transparent** — wraps the `claude` command as a prefix, integrates cleanly with `node-pty`
- **Battle-tested** — powers every Flatpak application's sandbox

#### Sandbox Filesystem Layout

```
Read-only (base):
  /              — entire root filesystem (binaries, libs, system tools)

Read-write (always included, not removable):
  ~/.claude      — Claude Code session state and config
  /tmp           — temporary files
  ~/.npm         — npm cache
  ~/.cache       — general cache (node, yarn, etc.)

Note: ~/.gitconfig and ~/.ssh are already covered by the base read-only
mount (--ro-bind / /) and do not need separate mounts.

Read-write (per-session):
  workingDirectory    — the project directory (required)
  additionalPaths     — extra paths requested at session creation

Special mounts:
  /dev           — device nodes (required for PTY)
  /proc          — process information
```

#### Path Resolution

The server merges three sources to build the final sandbox mounts:

1. **Built-in defaults** — always included, not configurable (see above)
2. **Global config** — `sandbox.allowedPaths` from server config, applied to all sessions
3. **Per-session** — `additionalPaths` from the session creation request

```typescript
interface SandboxConfig {
  enabled: boolean;                  // default: true
  allowedPaths: SandboxPath[];       // global extra paths
}

interface SandboxPath {
  path: string;                      // absolute path
  writable: boolean;                 // read-write or read-only
}
```

**Configuration**:

```
couch config set sandbox.enabled true                          # default
couch config set sandbox.enabled false                         # escape hatch
couch config add sandbox.allowedPaths /home/robby/.cargo       # add global path (read-write)
couch config add sandbox.allowedPaths /home/robby/.rustup:ro   # add global path (read-only)
couch config remove sandbox.allowedPaths /home/robby/.cargo    # remove global path
couch config list sandbox.allowedPaths                         # list all configured paths
```

#### Path Validation

All paths (global and per-session) are validated before being passed to bwrap:

- **Must be absolute** — no relative paths
- **Must exist** — non-existent paths are rejected with a clear error
- **Must be under approved roots** — by default, only paths under `$HOME` and `/tmp` are allowed. This prevents a stolen token from being used to bind-mount sensitive system directories like `/etc/shadow`. Approved roots are configurable via `sandbox.approvedRoots`.
- **No symlink traversal** — paths are resolved with `realpath` and the **resolved** path is what gets passed to bwrap's `--bind` arguments. This means even if a symlink target changes after validation, bwrap mounts the path that was resolved at validation time, not the original symlink. **Residual TOCTOU risk**: the contents within a validated directory could theoretically change between validation and spawn (e.g., directory remount). This is an accepted risk for a single-user tool — the validation prevents category errors (binding `/etc`), not adversarial races on a machine you already control.

```typescript
function validateSandboxPath(requestedPath: string, approvedRoots: string[]): string {
  // Validate input before resolving
  if (!path.isAbsolute(requestedPath)) {
    throw new Error(`Sandbox path must be absolute: ${requestedPath}`);
  }

  if (!fs.existsSync(requestedPath)) {
    throw new Error(`Sandbox path does not exist: ${requestedPath}`);
  }

  // Resolve symlinks after confirming the path exists
  const resolved = fs.realpathSync(requestedPath);

  const isUnderApprovedRoot = approvedRoots.some(root =>
    resolved.startsWith(root + "/") || resolved === root
  );

  if (!isUnderApprovedRoot) {
    throw new Error(
      `Sandbox path ${resolved} is not under an approved root. ` +
      `Approved: ${approvedRoots.join(", ")}`
    );
  }

  // Reject overly broad paths — binding $HOME itself undermines the sandbox
  const HOME = os.homedir();
  const tooBroad = [HOME, "/", "/home", "/tmp", "/var"];
  if (tooBroad.includes(resolved)) {
    throw new Error(`Sandbox path too broad: ${resolved}. Bind specific subdirectories instead.`);
  }

  return resolved;
}
```

#### PTY Spawn

```typescript
import * as pty from "node-pty";
import os from "os";

const HOME = os.homedir();

// Built-in read-write paths that are always included.
// Note: ~/.gitconfig and ~/.ssh are already covered by --ro-bind / / and don't need separate mounts.
const BUILTIN_RW_PATHS = [`${HOME}/.claude`, "/tmp", `${HOME}/.npm`, `${HOME}/.cache`];

function spawnSession(
  workingDir: string,
  sessionId: string,           // UUID — used for both --session-id and --resume
  resume: boolean,             // true = resuming an existing session
  additionalPaths?: SandboxPath[],
): IPty {
  // First spawn: --session-id <uuid> sets the internal session ID
  // Resume: --resume <uuid> restores the session using that same ID
  // NOTE: Phase 1 must verify this round-trip works — if --resume expects
  // a different identifier than what --session-id sets, resume will silently
  // start a fresh conversation instead.
  // Fallback if --session-id doesn't exist: parse the session ID from Claude
  // Code's startup output, or read it from ~/.claude session state files.
  const claudeArgs = resume
    ? ["--resume", sessionId]
    : ["--session-id", sessionId];
  const config = getSandboxConfig();

  // If sandboxing is disabled, spawn directly
  if (!config.enabled) {
    return pty.spawn("claude", claudeArgs, {
      name: "xterm-256color",
      cols: 80,
      rows: 24,
      cwd: workingDir,
      env: { ...process.env, TERM: "xterm-256color", COUCH_DAEMON_PID: process.pid.toString() },
    });
  }

  // Build bwrap arguments
  const bwrapArgs: string[] = [
    // Base filesystem read-only
    "--ro-bind", "/", "/",
    // Device and process mounts
    "--dev", "/dev",
    "--proc", "/proc",
    // Kill child if server dies (watches immediate parent = node-pty helper)
    "--die-with-parent",
    // Clear inherited env to avoid leaking server secrets (API keys, DB paths, etc.)
    // into sandboxed sessions. Only forward what claude needs.
    "--clearenv",
    "--setenv", "HOME", HOME,
    "--setenv", "PATH", process.env.PATH ?? "/usr/local/bin:/usr/bin:/bin",
    "--setenv", "TERM", "xterm-256color",
    "--setenv", "SHELL", process.env.SHELL ?? "/bin/bash",
    "--setenv", "USER", process.env.USER ?? "user",
    "--setenv", "LANG", process.env.LANG ?? "en_US.UTF-8",
    "--setenv", "COUCH_DAEMON_PID", process.pid.toString(),
    // Forward API keys that Claude Code needs for authentication.
    // Only specific known variables are forwarded — not the full env.
    ...(process.env.ANTHROPIC_API_KEY ? ["--setenv", "ANTHROPIC_API_KEY", process.env.ANTHROPIC_API_KEY] : []),
  ];

  // --bind (read-write) mounts MUST come after --ro-bind / / to override it.
  // Built-in read-write paths (filter to existing)
  for (const p of BUILTIN_RW_PATHS) {
    if (fs.existsSync(p)) {
      bwrapArgs.push("--bind", p, p);
    }
  }

  // Project directory — always read-write, validated against approved roots
  const resolvedWorkingDir = validateSandboxPath(workingDir, config.approvedRoots);
  bwrapArgs.push("--bind", resolvedWorkingDir, resolvedWorkingDir);

  // Global config paths
  for (const sp of config.allowedPaths) {
    const resolved = validateSandboxPath(sp.path, config.approvedRoots);
    bwrapArgs.push(sp.writable ? "--bind" : "--ro-bind", resolved, resolved);
  }

  // Per-session additional paths
  for (const sp of additionalPaths ?? []) {
    const resolved = validateSandboxPath(sp.path, config.approvedRoots);
    bwrapArgs.push(sp.writable ? "--bind" : "--ro-bind", resolved, resolved);
  }

  // Set working directory inside the namespace
  bwrapArgs.push("--chdir", resolvedWorkingDir);

  // Separator + actual command
  bwrapArgs.push("--", "claude", ...claudeArgs);

  // The env here is for the bwrap process itself (node-pty's outer spawn).
  // The inner claude process gets its env from --clearenv + --setenv above.
  // COUCH_DAEMON_PID on the outer process lets pgrep find orphaned bwrap wrappers.
  return pty.spawn("bwrap", bwrapArgs, {
    name: "xterm-256color",
    cols: 80,
    rows: 24,
    cwd: resolvedWorkingDir,  // must match the bind-mount path inside the namespace (same as host path since we bind to the same location)
    env: { TERM: "xterm-256color", COUCH_DAEMON_PID: process.pid.toString(), PATH: process.env.PATH ?? "" },
  });
}
```

**Terminal resize**: The client sends resize events over WebSocket. The server calls `pty.resize(cols, rows)` to propagate terminal dimensions. This is critical for mobile where the viewport changes with keyboard show/hide.

### 3.4 WebSocket Protocol

Binary framing over WebSocket for efficiency. Each message is prefixed with a 1-byte type tag. The server sets `maxPayload: 64 * 1024` (64KB) on the WebSocket to prevent memory exhaustion from oversized INPUT frames:

```
Message Types (client → server):
  0x01  INPUT       — raw terminal input bytes
  0x02  RESIZE      — 4 bytes: cols(u16) + rows(u16)
  0x03  PING        — keepalive

Message Types (server → client):
  0x01  OUTPUT      — raw terminal output bytes
  0x02  STATE       — JSON: session state change
  0x03  PONG        — keepalive response
  0x04  SCROLLBACK  — initial scrollback replay on connect
```

Using binary frames avoids base64 overhead for terminal data. The `xterm.js` `write()` API accepts `Uint8Array` directly.

### 3.5 Daemon Lifecycle

```
couch start          # start daemon (background)
couch stop           # graceful shutdown
couch status         # show running sessions
couch token          # display pre-shared auth token
couch token --setup  # generate a new one-time QR code (5 min expiry)
couch token --rotate # rotate pre-shared token, invalidate all sessions
couch config set refresh_token_lifetime forever   # never expire (default: 90 days)
couch config set refresh_token_lifetime 30        # expire after 30 days
couch config set maxSessions 10                    # max concurrent sessions (default: 10)
couch config set trustProxy false                  # default: use socket IP directly
couch config set trustProxy cloudflare            # trust cf-connecting-ip header
couch config set trustProxy proxy                 # trust x-forwarded-for header
couch config set sandbox.enabled true             # enable sandboxing (default)
couch config set sandbox.enabled false            # disable sandboxing
couch config add sandbox.allowedPaths /path       # add global read-write path
couch config add sandbox.allowedPaths /path:ro    # add global read-only path
couch config remove sandbox.allowedPaths /path    # remove global path
```

The daemon writes its PID and port to `~/.couch/daemon.json` for the CLI to locate it. On start, it checks for an existing process and refuses to double-start.

- **Startup checks**: On startup, the daemon verifies that `claude` is in PATH (required) and `bwrap` is in PATH (required if sandboxing is enabled). If either is missing, the daemon fails fast with a clear error message describing what to install.

**Graceful shutdown** (`couch stop`):

1. Save each session's scrollback buffer to SQLite
2. Update all session statuses to `stopped` in SQLite
3. Send SIGTERM to all PTY processes, wait up to 5s, then SIGKILL
4. Close all WebSocket connections with a `1001 Going Away` code
5. Exit

On next `couch start`, stopped sessions appear in the session list and can be resumed — Claude Code's `--resume` restores the full conversation context. Only the in-flight operation (if any) at the moment of shutdown is lost.

---

## 4. Mobile Client Architecture

### 4.1 PWA Structure

The client is a single-page React app with three views:

1. **Auth screen** — passphrase entry (shown once, token stored in localStorage)
2. **Session list** — shows all sessions with status, allows create/resume/delete
3. **Terminal view** — full-screen xterm.js terminal for an active session

### 4.2 Terminal Rendering

```typescript
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { WebglAddon } from "@xterm/addon-webgl";

function createTerminal(container: HTMLElement): Terminal {
  const term = new Terminal({
    cursorBlink: true,
    fontSize: 14,
    fontFamily: "'JetBrains Mono', 'Fira Code', monospace",
    theme: {
      background: "#1a1b26",  // tokyo-night inspired
      foreground: "#a9b1d6",
    },
    allowTransparency: false,
    scrollback: 10000,
    // Mobile-critical settings:
    touchScrollSensitivity: 3,
    smoothScrollDuration: 100,
  });

  const fitAddon = new FitAddon();
  term.loadAddon(fitAddon);
  term.open(container);

  // WebGL renderer for performance
  try {
    term.loadAddon(new WebglAddon());
  } catch {
    // Falls back to canvas renderer automatically
  }

  fitAddon.fit();
  return term;
}
```

### 4.3 Mobile Input Handling

This is the hardest UX problem. Phone keyboards are not designed for terminal input. The approach:

**Primary input: custom input bar**

A fixed-position input bar at the bottom of the screen with:

```
┌─────────────────────────────────────────────┐
│  [Tab] [Ctrl] [↑] [↓]  [  text input  ] [⏎] │
└─────────────────────────────────────────────┘
```

- **Text input field**: Standard `<input>` element. On submit (Enter), sends the text + newline to the PTY. This handles 90% of interactions with Claude Code (typing prompts, answering y/n, etc.).
- **Modifier keys**: Toggle buttons for Ctrl, Alt. Ctrl+C (interrupt) is the most important — gets a dedicated button.
- **Arrow keys**: For command history navigation.
- **Tab**: For autocomplete.
- **Quick actions**: Swipe-up drawer with common commands: `/y`, `/n`, `Ctrl+C`, `Ctrl+D`, `Ctrl+Z`.

**Why not just use xterm.js keyboard handling?**

On mobile, xterm.js's `textarea`-based input triggers the system keyboard but provides a poor experience — no autocorrect framing, awkward cursor behavior, and modifier keys are inaccessible. A custom input bar gives us full control.

**Implementation**:

```typescript
// The input bar captures text and sends it as terminal input
function onInputSubmit(text: string) {
  const data = encoder.encode(text + "\n");
  ws.send(createFrame(0x01, data));
}

// Modifier buttons set state that wraps the next keystroke
function onCtrlC() {
  ws.send(createFrame(0x01, new Uint8Array([0x03]))); // ETX
}
```

### 4.4 Responsive Layout

```
Portrait mode (primary):
┌──────────────────┐
│ ≡  Session Name  │  ← header (40px, tap for session list)
├──────────────────┤
│                  │
│                  │
│   Terminal View  │  ← xterm.js (flex-grow, fills available space)
│   (xterm.js)     │
│                  │
│                  │
├──────────────────┤
│ [^C][Tab][↑][↓]  │  ← modifier bar (44px)
├──────────────────┤
│ [  input field ⏎]│  ← text input (48px)
└──────────────────┘

Landscape mode:
┌──────────────────────────────────┐
│ ≡ Session Name      [^C][Tab]   │
├──────────────────────────────────┤
│                                  │
│         Terminal View            │
│                                  │
├──────────────────────────────────┤
│ [↑][↓] [     input field     ⏎] │
└──────────────────────────────────┘
```

The terminal re-fits on every resize event (orientation change, keyboard show/hide). A `ResizeObserver` on the terminal container triggers `fitAddon.fit()`, which then sends a resize frame to the server.

### 4.5 PWA Configuration

```json
{
  "name": "Couch",
  "short_name": "Couch",
  "display": "standalone",
  "orientation": "any",
  "theme_color": "#1a1b26",
  "background_color": "#1a1b26",
  "start_url": "/",
  "scope": "/"
}
```

Key PWA behaviors:
- **Standalone display**: No browser chrome, feels like a native app.
- **Service worker**: Caches the app shell. Terminal data is always live (no offline mode for sessions — that makes no sense).
- **Add to Home Screen**: Full-screen launch from home screen icon.

---

## 5. API Design

### 5.1 REST API

Base path: `/api/v1`

**Authentication**: All endpoints require `Authorization: Bearer <token>` header, except `/api/v1/health` (unauthenticated, for monitoring/tunnel health checks) and the `/api/v1/auth/*` endpoints (which handle authentication itself).

```
POST   /api/v1/auth/setup
  Request:  { "code": "one-time-setup-code" }
  Response: { "accessToken": "eyJ...", "refreshToken": "abc123..." }
  Notes:    Exchanges a one-time setup code for tokens. Code is invalidated after use.
            Returns 401 if code is expired, already used, or invalid.
            No Authorization header required (this IS the auth step).

POST   /api/v1/auth/verify
  Request:  { "token": "user-passphrase-or-token" }
  Response: { "accessToken": "eyJ...", "refreshToken": "abc123..." }
  Notes:    Exchanges pre-shared token for tokens. Fallback for manual login.
            No Authorization header required.

POST   /api/v1/auth/refresh
  Request:  { "refreshToken": "abc123..." }
  Response: { "accessToken": "eyJ..." }
  Notes:    Exchanges a valid refresh token for a new access JWT. Called transparently by the client.

GET    /api/v1/sessions
  Response: {
    "sessions": [
      {
        "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890",
        "name": "refactor auth module",
        "status": "running",
        "workingDirectory": "/home/user/project",
        "createdAt": "2026-03-16T10:00:00Z",
        "lastActiveAt": "2026-03-16T14:30:00Z"
      }
    ]
  }

POST   /api/v1/sessions
  Request:  {
    "name": "refactor auth module",
    "workingDirectory": "/home/user/project",
    "additionalPaths": [                              // optional
      { "path": "/home/user/.cargo", "writable": true },
      { "path": "/home/user/.rustup", "writable": false }
    ]
  }
  Response: { "session": { "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890", ... } }

POST   /api/v1/sessions/:id/resume
  Response: { "session": { "id": "a1b2c3d4-e5f6-7890-abcd-ef1234567890", "status": "running" } }
  Notes:    Re-spawns the Claude Code process with --resume if it was stopped.

DELETE /api/v1/sessions/:id
  Response: { "ok": true }
  Notes:    Kills PTY process if running, removes session metadata.

GET    /api/v1/sessions/:id
  Response: { "session": { ... } }

PATCH  /api/v1/sessions/:id/paths
  Request:  {
    "add": [
      { "path": "/home/user/.cargo", "writable": true }
    ],
    "remove": ["/home/user/.old-sdk"]
  }
  Response: { "session": { ... }, "restarted": true }
  Notes:    Updates the session's sandbox paths. Triggers a transparent restart:
            the PTY is gracefully stopped, respawned with updated bwrap args +
            --resume, and scrollback is replayed to connected clients.
            Built-in paths (e.g. ~/.claude) cannot be removed.

POST   /api/v1/sessions/:id/rename
  Request:  { "name": "new name" }
  Response: { "session": { ... } }

GET    /api/v1/health
  Response: { "status": "ok", "version": "0.1.0", "uptime": 3600 }
```

### 5.2 WebSocket Endpoint

```
GET /ws/:sessionId?token=<jwt>
  Upgrade:  websocket
```

**Versioning note**: The WebSocket endpoint is outside the `/api/v1` namespace because it uses a different protocol (binary framing, not REST). If the WebSocket protocol changes in the future, add a `/ws/v2/` path convention rather than breaking existing clients.

**Note**: The JWT is passed as a query parameter because the browser `WebSocket` API (`new WebSocket(url)`) does not support setting custom headers. The short-lived JWT (15 min) limits exposure. HTTPS (via tunnel) encrypts the URL in transit, but query parameters may appear in reverse proxy logs, tunnel service logs (e.g., Cloudflare dashboard), and browser history. Mitigations: the server must not log the `token` query parameter, and the 15-minute JWT expiry limits the window if a token is extracted from logs.

On connection:
1. Server validates JWT from the `token` query parameter
2. Server sends `SCROLLBACK` frame with buffered recent output
3. Server sends `STATE` frame with current session state
4. Bidirectional streaming begins

On disconnection:
- Session continues running (PTY is not killed)
- Client is removed from `connectedClients` set
- On reconnect, scrollback is replayed again

### 5.3 Shared Types (used by both server and client)

```typescript
// packages/shared/types.ts

import { z } from "zod";

export const SessionStatus = z.enum(["running", "stopped", "restarting", "error"]);

// API-facing schema — timestamps are ISO 8601 strings.
// SQLite stores integer timestamps (ms). The server converts when serializing:
//   new Date(row.created_at).toISOString()
export const SessionSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  status: SessionStatus,
  workingDirectory: z.string(),
  createdAt: z.string().datetime(),
  lastActiveAt: z.string().datetime(),
});

export const SandboxPathSchema = z.object({
  path: z.string().min(1),
  writable: z.boolean().default(true),
});

export const CreateSessionSchema = z.object({
  name: z.string().min(1).max(200),
  workingDirectory: z.string().min(1).max(4096).refine(p => p.startsWith("/"), "Must be an absolute path"),
  additionalPaths: z.array(SandboxPathSchema).optional(),
});

export const ResizePayload = z.object({
  cols: z.number().int().min(1).max(500),
  rows: z.number().int().min(1).max(200),
});

export type Session = z.infer<typeof SessionSchema>;
export type CreateSessionInput = z.infer<typeof CreateSessionSchema>;
```

---

## 6. Authentication

### Approach: Pre-shared Token + JWT with Refresh Tokens

This is a single-user system (your own dev machine), so the auth model is simple:

1. **Setup (one-time QR scan)**:
   - On first run (or `couch token --setup`), the server generates two things:
     - A **persistent pre-shared token** (256-bit, stored hashed) — the long-lived secret, usable for manual login.
     - A **one-time setup code** (separate token, short-lived) — embedded in the QR code URL for frictionless first-time setup.
   - The terminal displays a QR code encoding a URL like: `http://<host>:3400/setup#code=<one-time-setup-code>`
   - **LAN security note**: On LAN without a tunnel, this URL is HTTP (no TLS). The one-time code is in the fragment (never sent over HTTP), but the subsequent `POST /api/v1/auth/setup` request body and the returned JWT/refresh tokens travel in plaintext. The 5-minute expiry and one-time use limit the window, but for untrusted networks, use Cloudflare Tunnel or Tailscale to get HTTPS.
   - **Security properties of the setup code**:
     - **One-time use**: Invalidated immediately after successful redemption. A second scan does nothing.
     - **Short-lived**: Expires after 5 minutes. After that, `couch token --setup` generates a fresh one. Generating a new setup code invalidates (marks as used) all existing unredeemed codes, so at most one valid code exists at a time.
     - **Fragment-only**: The code is in the URL fragment (`#code=...`), not a query parameter (`?code=...`). Fragments are never sent to the server in HTTP requests, so they don't appear in server logs, proxy logs, or browser history as part of the URL path. The client reads it via `window.location.hash` and sends it in the POST body.
     - **Stored hashed**: The setup code is stored as an argon2 hash server-side, same as the pre-shared token.
   - **Setup flow on phone**:
     1. Scan QR → browser opens the URL
     2. PWA reads the setup code from the URL fragment
     3. PWA calls `POST /api/v1/auth/setup` with the code in the request body
     4. Server validates (one-time, not expired, hash matches) → returns access JWT + refresh token
     5. PWA strips the fragment from the URL via `history.replaceState`
     6. PWA prompts "Add to Home Screen" for PWA installation
     7. Done — fully authenticated, no manual token entry
   - **Fallback**: If the setup code has expired or already been used, the PWA falls back to the manual auth screen where the user can enter the pre-shared token directly.

2. **Manual login**: The mobile client can also send the pre-shared token to `/api/v1/auth/verify` directly (e.g., if re-authenticating after a token rotation). Returns:
   - A short-lived **access JWT** (15-minute expiry) — used for API and WebSocket auth.
   - A long-lived **refresh token** (opaque, stored server-side) — used to silently obtain new access JWTs. Lifetime is configurable: 90 days (default) or "forever" (no expiry — only invalidated by explicit token rotation).
3. **API calls**: All REST and WebSocket requests use the access JWT in the `Authorization` header.
4. **Silent renewal**: When the access JWT expires (or is about to), the client calls `/api/v1/auth/refresh` with the refresh token to get a new access JWT. This happens transparently — the user never sees a login screen after the initial QR scan.
5. **WebSocket re-auth**: When a WebSocket connection detects an auth error, the client refreshes the JWT and reconnects automatically without dropping the session.
6. **Token rotation**: `couch token --rotate` generates a new pre-shared token, regenerates the JWT signing secret (instantly invalidating all outstanding access JWTs), and invalidates all refresh tokens and setup codes, forcing immediate re-authentication.

```typescript
// Server-side auth setup
import { hash, verify } from "@node-rs/argon2";
import { createHash, randomBytes } from "crypto";
import { SignJWT, jwtVerify } from "jose";

// Load or generate JWT secret from the SQLite config table.
// Generated once on first run, persisted and loaded on subsequent starts.
function getJwtSecret(db: Database): Uint8Array {
  const row = db.prepare("SELECT value FROM config WHERE key = 'jwt_secret'").get();
  if (row) {
    return Buffer.from(row.value, "base64");
  }
  const secret = crypto.getRandomValues(new Uint8Array(32));
  db.prepare("INSERT INTO config (key, value) VALUES ('jwt_secret', ?)").run(
    Buffer.from(secret).toString("base64")
  );
  return secret;
}
const JWT_SECRET = getJwtSecret(db);

interface AuthResult {
  accessToken: string;   // short-lived JWT (15 min)
  refreshToken: string;  // opaque token, lifetime depends on config
}

// Config: "forever" means refresh token never expires (only dies on token --rotate)
type RefreshTokenLifetime = { days: number } | "forever";

function parseRefreshTokenLifetime(): RefreshTokenLifetime {
  const raw = getConfig("refresh_token_lifetime"); // returns string | undefined from SQLite
  if (!raw) return { days: 90 };                   // default
  if (raw === "forever") return "forever";
  const days = parseInt(raw, 10);
  if (isNaN(days) || days <= 0) throw new Error(`Invalid refresh_token_lifetime: "${raw}"`);
  return { days };
}

// NOTE: Config is read once at startup. Changes via `couch config set` require
// a daemon restart to take effect. This is acceptable for a single-user daemon —
// config changes are rare and a restart is cheap.
const REFRESH_TOKEN_LIFETIME = parseRefreshTokenLifetime();

// Shared token issuance — single source of truth for JWT + refresh token creation.
// Called by verifyToken, redeemSetupCode, and any future auth path.
async function issueTokenPair(): Promise<AuthResult> {
  const accessToken = await new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("15m")
    .sign(JWT_SECRET);

  const refreshToken = randomBytes(48).toString("base64url");
  const expiresAt = REFRESH_TOKEN_LIFETIME === "forever"
    ? null  // NULL = never expires
    : Date.now() + REFRESH_TOKEN_LIFETIME.days * 24 * 60 * 60 * 1000;

  // Store both a SHA-256 lookup hash (for indexed queries) and an argon2 hash (for verification)
  const lookupHash = createHash("sha256").update(refreshToken).digest("hex");
  const tokenHash = await hash(refreshToken);
  db.prepare(
    "INSERT INTO refresh_tokens (lookup_hash, token_hash, expires_at) VALUES (?, ?, ?)"
  ).run(lookupHash, tokenHash, expiresAt);

  return { accessToken, refreshToken };
}

async function verifyToken(token: string, storedHash: string): Promise<AuthResult | null> {
  const valid = await verify(storedHash, token);
  if (!valid) return null;
  return issueTokenPair();
}

async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  // Look up by SHA-256 hash of the submitted token (indexed, fast)
  const lookupHash = createHash("sha256").update(refreshToken).digest("hex");
  // expires_at IS NULL means "forever" — always valid until rotated
  const row = db.prepare(
    "SELECT token_hash, expires_at FROM refresh_tokens WHERE lookup_hash = ? AND (expires_at IS NULL OR expires_at > ?)"
  ).get(lookupHash, Date.now());

  if (!row || !(await verify(row.token_hash, refreshToken))) return null;

  return new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("15m")
    .sign(JWT_SECRET);
}

async function redeemSetupCode(code: string): Promise<AuthResult | null> {
  // Find the valid (unused, non-expired) setup code. At most 1 exists because
  // generating a new code invalidates all previous ones. LIMIT 1 as a safety net.
  const rows = db.prepare(
    "SELECT id, code_hash FROM setup_codes WHERE used = 0 AND expires_at > ? LIMIT 1"
  ).all(Date.now());
  for (const row of rows) {
    if (await verify(row.code_hash, code)) {
      // Atomically mark as used — prevents two concurrent requests from both
      // redeeming the same code. Note: concurrent requests may still each run
      // argon2 verify (wasted compute), but the rate limiter (5/min) bounds this.
      const result = db.prepare("UPDATE setup_codes SET used = 1 WHERE id = ? AND used = 0").run(row.id);
      if (result.changes === 0) return null; // already redeemed by another request

      return issueTokenPair();
    }
  }

  return null; // no matching code found
}
```

**Client-side renewal logic**:

```typescript
// Both tokens are persisted so the user stays logged in across app restarts.
// accessToken: short-lived JWT (15 min) — used for API/WS auth
// refreshToken: long-lived opaque token — used to silently renew accessToken
let accessToken = localStorage.getItem("access_token");
let refreshToken = localStorage.getItem("refresh_token");

// Called after initial auth (QR scan or manual login) to persist both tokens
function saveTokens(tokens: { accessToken: string; refreshToken: string }) {
  accessToken = tokens.accessToken;
  refreshToken = tokens.refreshToken;
  localStorage.setItem("access_token", accessToken);
  localStorage.setItem("refresh_token", refreshToken);
}

// Transparent token refresh — the user scans the QR code once and stays logged in.
// NOTE: Refresh tokens are intentionally long-lived and reusable (not rotated per use).
// Multiple concurrent 401→refresh flows are safe because they all use the same valid token.
// If rotation is ever added, this needs a refresh mutex to prevent one call from
// invalidating another's token.
async function fetchWithAuth(url: string, options: RequestInit = {}): Promise<Response> {
  let res = await fetch(url, {
    ...options,
    headers: { ...options.headers, Authorization: `Bearer ${accessToken}` },
  });

  if (res.status === 401 && refreshToken) {
    const refreshRes = await fetch("/api/v1/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    if (refreshRes.ok) {
      const { accessToken: newToken } = await refreshRes.json();
      accessToken = newToken;
      localStorage.setItem("access_token", accessToken);
      res = await fetch(url, {
        ...options,
        headers: { ...options.headers, Authorization: `Bearer ${accessToken}` },
      });
    }
  }

  return res;
}
```

### Rate Limiting

Server-side rate limiting protects against brute-force attacks and resource exhaustion, especially when the server is exposed via a public tunnel.

**Implementation**: Hono middleware using an in-memory sliding window counter per IP.

| Scope | Limit | Window | Why |
|---|---|---|---|
| `/api/v1/auth/setup` | 5 req per IP | 1 min | One-time codes — no reason for rapid retries |
| `/api/v1/auth/verify` | 5 req per IP | 1 min | Prevents brute-forcing the pre-shared token |
| `/api/v1/auth/refresh` | 10 req per IP | 1 min | Slightly higher — client may retry on transient failures |
| All other `/api/*` | 60 req per IP | 1 min | General protection against flooding |
| WebSocket connections | 10 new connections per IP | 1 min | Allows for flaky mobile network reconnections |

**Behavior on rate limit**:
- Returns `429 Too Many Requests` with `Retry-After` header indicating when the sliding window resets
- All limits use `hono-rate-limiter`'s sliding window counter — after the window passes, the client gets fresh attempts
- Rate limit events are logged with timestamp and IP for monitoring

```typescript
import { rateLimiter } from "hono-rate-limiter";
import { getConnInfo } from "@hono/node-server";

// Only trust proxy headers (x-forwarded-for, cf-connecting-ip) when explicitly
// configured. Default: use socket remote address directly.
const trustProxy = getConfig("trustProxy") ?? false; // set to "cloudflare" | "proxy" | false

function getClientIp(c: Context): string {
  const connInfo = getConnInfo(c);
  const socketIp = connInfo.remote.address ?? "unknown";

  if (trustProxy === "cloudflare") {
    return c.req.header("cf-connecting-ip") ?? socketIp;
  }
  if (trustProxy === "proxy") {
    const xff = c.req.header("x-forwarded-for");
    return xff ? xff.split(",")[0].trim() : socketIp;
  }
  // Default: never trust proxy headers — use the actual socket address
  return socketIp;
}

// Auth endpoints — strict limits
const authLimiter = rateLimiter({
  windowMs: 60 * 1000,       // 1 minute window
  limit: 5,                   // 5 attempts per window
  standardHeaders: "draft-7", // RateLimit-* headers
  keyGenerator: (c) => getClientIp(c),
  handler: (c) => c.json({ error: "Too many attempts. Try again later." }, 429),
});

// General API — relaxed limits
const apiLimiter = rateLimiter({
  windowMs: 60 * 1000,
  limit: 60,
  keyGenerator: (c) => getClientIp(c),
});

// WebSocket connections — separate limiter since /ws is outside /api.
// 10/min allows for flaky mobile networks (WiFi↔cellular transitions) without
// locking the user out. Client reconnection backoff must start at ≥6s to stay
// within budget.
const wsLimiter = rateLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (c) => getClientIp(c),
  // Note: browser WebSocket API does not expose HTTP response bodies on upgrade
  // failure — the client just sees a failed connection. The client's reconnection
  // backoff (starting at ≥6s) inherently stays within the 10/min budget.
  handler: (c) => c.json({ error: "Too many connections. Try again later." }, 429),
});

// Auth refresh — higher limit since client retries transparently
const authRefreshLimiter = rateLimiter({
  windowMs: 60 * 1000,
  limit: 10,
  keyGenerator: (c) => getClientIp(c),
  handler: (c) => c.json({ error: "Too many refresh attempts. Try again later." }, 429),
});

// Apply to routes — each endpoint gets exactly one rate limiter to avoid double-counting.
// Do NOT use wildcard "/api/v1/auth/*" as it would also match /auth/refresh.
app.use("/api/v1/auth/setup", authLimiter);            // 5 req/min
app.use("/api/v1/auth/verify", authLimiter);           // 5 req/min
app.use("/api/v1/auth/refresh", authRefreshLimiter);   // 10 req/min
app.use("/api/v1/sessions/*", apiLimiter);             // 60 req/min
app.use("/api/v1/health", apiLimiter);                 // 60 req/min
app.use("/ws/*", wsLimiter);                           // 10 connections/min
```

**Note on IP detection**: The rate limiter defaults to the socket remote address, which is safe on LAN where there is no proxy. Proxy headers (`x-forwarded-for`, `cf-connecting-ip`) are only trusted when `trustProxy` is explicitly configured — otherwise they are ignored, preventing IP spoofing by LAN clients. Set `couch config set trustProxy cloudflare` when behind Cloudflare Tunnel, or `couch config set trustProxy proxy` behind a generic reverse proxy.

### Why not OAuth / passkeys / etc.?

- This is **not** a multi-user SaaS product. It is a personal dev tool running on your own machine.
- A pre-shared token is the simplest scheme that provides meaningful security.
- The refresh token flow means you authenticate once (QR scan) and stay logged in for months.
- The short-lived access JWT limits exposure if a token is intercepted over the network.
- For users who expose this over the internet (via tunnel), HTTPS is assumed. The token prevents unauthorized access.

### CSRF Protection

Authenticated endpoints require `Authorization: Bearer <token>` — browsers do not add custom headers on cross-origin requests without CORS preflight, providing implicit CSRF protection. The auth endpoints (`/auth/setup`, `/auth/verify`) accept JSON POST bodies without an Authorization header, but cross-origin `Content-Type: application/json` requests trigger CORS preflight, which is denied since the server sets no `Access-Control-Allow-Origin` header. **Do not add permissive CORS headers to auth endpoints.**

### Network Access Patterns

For MVP, the server binds to `127.0.0.1:3400` by default (configurable). This prevents LAN exposure of plaintext tokens on shared networks. For phone access on LAN, explicitly set `couch config set bind 0.0.0.0` — the daemon logs a warning when binding to `0.0.0.0` without a tunnel configured, reminding the user that tokens travel in plaintext over HTTP. Access scenarios:

1. **Same LAN**: Phone connects to `http://<machine-ip>:3400`. Works immediately.
2. **Remote via tunnel**: Use Cloudflare Tunnel, Tailscale, or ngrok to expose the port. The tunnel provides HTTPS. This is the recommended production setup. Pair with Cloudflare Access for an additional auth layer at the edge.
3. **Remote via Tailscale**: Encrypted mesh VPN, no port exposure. Access via Tailscale IP or MagicDNS hostname.

The architecture doc does not prescribe a specific tunnel solution — the server is tunnel-agnostic.

**Important**: When using a tunnel, all requests arrive from the tunnel process on localhost. With `trustProxy` defaulting to `false`, rate limiting treats all traffic as a single IP. You **must** configure `couch config set trustProxy cloudflare` (or `proxy`) when using a tunnel, otherwise rate limiting is ineffective. The daemon logs a warning at startup if all connections share the same IP within a short window, suggesting `trustProxy` may need to be configured.

---

## 7. Data Model

### SQLite Schema

```sql
CREATE TABLE sessions (
  id              TEXT PRIMARY KEY,        -- UUID v4, used for both --session-id and --resume
  name            TEXT NOT NULL,
  status          TEXT NOT NULL DEFAULT 'stopped',  -- running | stopped | restarting | error
  working_directory TEXT NOT NULL,
  additional_paths TEXT,                   -- JSON array of {path, writable} objects for per-session sandbox paths
  scrollback      BLOB,                    -- raw PTY output bytes (zlib-compressed when persisted, decompressed on load)
  created_at      INTEGER NOT NULL,        -- unix timestamp ms
  last_active_at  INTEGER NOT NULL,        -- unix timestamp ms
  error_message   TEXT                     -- populated when status = 'error'
);

CREATE INDEX idx_sessions_status ON sessions(status);
CREATE INDEX idx_sessions_last_active ON sessions(last_active_at);

CREATE TABLE setup_codes (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  code_hash   TEXT NOT NULL,              -- argon2 hash of the one-time setup code
  expires_at  INTEGER NOT NULL,           -- unix timestamp ms (5 minutes from creation)
  used        INTEGER NOT NULL DEFAULT 0, -- 1 = already redeemed
  created_at  INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE TABLE refresh_tokens (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  lookup_hash TEXT NOT NULL,              -- SHA-256 hex of the raw token, for indexed lookup
  token_hash  TEXT NOT NULL,              -- argon2 hash of the refresh token, for verification
  expires_at  INTEGER,                    -- unix timestamp ms, NULL = never expires ("forever" mode)
  created_at  INTEGER NOT NULL DEFAULT (unixepoch() * 1000)
);

CREATE INDEX idx_refresh_tokens_lookup ON refresh_tokens(lookup_hash);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens(expires_at);

CREATE TABLE config (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
-- Stores: auth_token_hash, jwt_secret, server_port, etc.
```

### File System Layout (Runtime)

```
~/.couch/
├── daemon.json           # { pid, port, startedAt }
├── sessions.db           # SQLite database
└── logs/
    └── server.log        # daemon log output
```

---

## 8. Project Structure

```
couch/
├── package.json                 # workspace root
├── tsconfig.base.json           # shared TS config
├── turbo.json                   # turborepo config (build orchestration)
│
├── packages/
│   └── shared/                  # shared types and schemas
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── types.ts         # Zod schemas + inferred TypeScript types
│           └── protocol.ts      # WebSocket frame encoding/decoding
│
├── apps/
│   ├── server/                  # Node.js daemon
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts         # entry point, daemon startup
│   │       ├── server.ts        # Hono app setup, route mounting
│   │       ├── routes/
│   │       │   ├── auth.ts      # POST /auth/setup, /auth/verify, /auth/refresh
│   │       │   ├── sessions.ts  # CRUD session endpoints
│   │       │   └── health.ts    # GET /health
│   │       ├── ws/
│   │       │   └── handler.ts   # WebSocket upgrade + message loop
│   │       ├── session/
│   │       │   ├── manager.ts   # SessionManager class
│   │       │   ├── pty.ts       # PTY spawn/resize/kill helpers
│   │       │   └── scrollback.ts # circular buffer implementation
│   │       ├── auth/
│   │       │   ├── token.ts     # token generation, hashing
│   │       │   └── middleware.ts # JWT verification middleware
│   │       ├── db/
│   │       │   ├── client.ts    # better-sqlite3 setup
│   │       │   └── migrations.ts # schema migrations
│   │       └── cli/
│   │           └── index.ts     # CLI commands (start, stop, token)
│   │
│   └── web/                     # React PWA
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       ├── index.html
│       └── src/
│           ├── main.tsx         # React entry point
│           ├── App.tsx          # router, layout
│           ├── components/
│           │   ├── Terminal.tsx       # xterm.js wrapper
│           │   ├── InputBar.tsx       # mobile input bar
│           │   ├── ModifierKeys.tsx   # Ctrl/Tab/Arrow buttons
│           │   ├── SessionList.tsx    # session list view
│           │   ├── SessionCard.tsx    # individual session card
│           │   ├── AuthScreen.tsx     # login screen
│           │   └── Header.tsx         # top bar with session name
│           ├── hooks/
│           │   ├── useWebSocket.ts    # WS connection + reconnect logic
│           │   ├── useSession.ts      # session CRUD API calls
│           │   └── useAuth.ts         # auth state management
│           ├── lib/
│           │   ├── api.ts             # REST API client
│           │   ├── protocol.ts        # WS frame encode/decode (re-export shared)
│           │   └── terminal.ts        # xterm.js setup helpers
│           └── styles/
│               └── globals.css        # Tailwind imports + terminal overrides
│
└── ARCHITECTURE.md              # this document
```

### Build Tool: Turborepo

Turborepo manages the monorepo build graph:

- `packages/shared` builds first (dependency of both apps)
- `apps/server` and `apps/web` build in parallel
- `apps/server` bundles with `tsup` (produces a single Node.js entry)
- `apps/web` bundles with Vite (produces static assets that the server serves)

The server's build step copies the web app's `dist/` output into its own static asset directory, so the final deployable artifact is a single `apps/server/dist/` folder.

---

## 9. MVP Scope

### Phase 1: Walking Skeleton (Week 1)

Goal: Connect phone to a single Claude Code session and interact with it.

- [ ] Server: Hono HTTP server + static file serving
- [ ] Server: Single PTY spawn (hardcoded `claude` command)
- [ ] Server: WebSocket endpoint with binary framing (1-byte type prefix + payload — already spec'd and simple)
- [ ] Client: Single-page with xterm.js rendering
- [ ] Client: Basic input bar (text field + enter)
- [ ] Client: Connect to WebSocket, display output
- [ ] Minimal static token auth (default bind `127.0.0.1`, use `--bind 0.0.0.0` for phone testing on LAN; require `Authorization: Bearer <token>` — token generated at startup, printed to console, ephemeral — no SQLite yet). **Note**: Phase 1 auth is intentionally throwaway — it will be replaced entirely by JWT + refresh tokens in Phase 3. Do not over-invest in the static token implementation.
- [ ] No persistence (sessions and token lost on restart — re-auth on next start)
- [ ] Validate `--session-id` / `--resume` round-trip: spawn with `claude --session-id <uuid>`, kill, then `claude --resume <uuid>` — confirm it restores the conversation. This is a core assumption that must be verified early.

**Deliverable**: Type on phone, see Claude Code respond in real time.

### Phase 2: Multi-Session + Persistence (Week 2)

- [ ] Server: SessionManager with create/list/stop
- [ ] Server: SQLite persistence for session metadata
- [ ] Server: Scrollback buffer + replay on reconnect
- [ ] Client: Session list view with create/resume
- [ ] Client: Navigation between session list and terminal view

**Deliverable**: Multiple sessions, survive daemon restarts.

### Phase 3: Polish + PWA (Week 3)

- [ ] PWA manifest + service worker (installable)
- [ ] Mobile input UX refinement (modifier keys, quick actions, Ctrl+C button)
- [ ] Terminal resize handling (orientation change, keyboard show/hide)
- [ ] Reconnection logic with exponential backoff
- [ ] JWT auth flow (token exchange)
- [ ] Session rename, delete
- [ ] Error states and loading states in UI
- [ ] QR code display for easy mobile setup

### Out of MVP Scope (Future)

- Multi-user support
- E2E encryption
- File browser / editor in mobile UI
- Notifications (session completed, waiting for input)
- Session sharing
- Voice input
- Desktop client

---

## 10. Key Technical Decisions and Trade-offs

### Decision 1: node-pty over raw child_process

**Choice**: Use `node-pty` to spawn Claude Code in a real pseudo-terminal.

**Why**: Claude Code detects whether it is running in a TTY. Without a PTY, it may disable colored output, interactive prompts, or behave differently. `node-pty` gives us a real TTY with proper ANSI escape sequence handling, resize support, and signal propagation.

**Trade-off**: `node-pty` is a native addon that requires node-gyp/prebuild compilation. This makes installation slightly harder than a pure-JS solution. Acceptable because this runs on the user's dev machine where build tools are already present.

### Decision 2: WebSocket over SSE for terminal streaming

**Choice**: WebSocket for bidirectional terminal I/O.

**Why**: Terminal interaction is inherently bidirectional — output flows from server to client, input flows from client to server. SSE is unidirectional. Using SSE would require a separate POST endpoint for input, adding latency and complexity. WebSocket gives us a single connection for both directions with lower overhead.

**Trade-off**: WebSocket connections can be harder to proxy through certain corporate firewalls. Since this is a personal dev tool, this is rarely an issue.

### Decision 3: SQLite over filesystem for persistence

**Choice**: SQLite for all structured data (sessions, config, auth).

**Why**: Atomic writes, queryable, single file, no corruption from partial writes. `better-sqlite3` is synchronous which simplifies the session manager code — no async ceremony for simple reads/writes.

**Trade-off**: SQLite adds a native dependency. Acceptable alongside `node-pty` which already requires native compilation.

### Decision 4: PWA over native mobile app

**Choice**: Progressive Web App, not React Native or native iOS/Android.

**Why**: One codebase. No app store approval. Instant updates. The UI is essentially a terminal emulator — xterm.js in a browser is proven technology. A native app would add massive complexity for marginal benefit.

**Trade-off**: PWA has limitations — no push notifications on iOS (partially supported since iOS 16.4), no background execution. These don't matter for an interactive terminal session.

### Decision 5: Custom input bar over native keyboard passthrough

**Choice**: Build a custom input bar rather than relying on xterm.js's built-in mobile keyboard handling.

**Why**: xterm.js's mobile input is notoriously poor. It uses a hidden textarea that fights with mobile browser input handling. A custom input bar gives us: predictable behavior, modifier key buttons, swipe actions, and a consistent experience across iOS and Android.

**Trade-off**: We lose "raw terminal" input (e.g., vim-style single-character input). This is acceptable because Claude Code is a conversational tool — you type prompts and press enter, not individual characters. For the rare case where raw input is needed (e.g., answering a y/n prompt), the modifier key bar includes dedicated buttons.

### Decision 6: Monorepo with Turborepo

**Choice**: Single repo with `packages/shared`, `apps/server`, `apps/web`.

**Why**: Shared types between server and client are critical for type safety on the WebSocket protocol and API contracts. A monorepo with workspace dependencies makes this seamless. Turborepo adds caching and parallel builds with near-zero config.

**Trade-off**: Slightly more complex initial setup vs. a single-package project. Pays for itself immediately when you need to change a shared type and have both sides catch compilation errors.

### Decision 7: Server serves the PWA assets

**Choice**: The Hono server serves the built web app's static files directly, rather than running a separate dev server or CDN.

**Why**: Single port, single process. The user starts `couch start` and gets everything — API, WebSocket, and the web UI — on one port. No CORS issues. Simpler tunnel setup (one URL to expose). The PWA is ~500KB of static assets; Hono serves them efficiently.

**Trade-off**: During development, you want Vite's HMR. The dev setup proxies API/WS requests from Vite's dev server to the Hono server, so both hot reload and backend work simultaneously.

### Decision 8: Bubblewrap sandboxing over Docker/containers

**Choice**: Use Bubblewrap (`bwrap`) to sandbox each Claude Code session with a read-only base filesystem and read-write access only to the project directory and explicitly allowed paths. Always-on by default.

**Why**: Claude Code has powerful filesystem access. When exposing sessions remotely, limiting blast radius is important — a compromised or misbehaving session should not be able to write outside the project directory. Bubblewrap is the lightest-weight option that provides real isolation: no daemon, no images, no root, and it integrates as a simple command prefix to node-pty. Docker would work but adds massive operational overhead (daemon, images, volume mounts, PTY forwarding complexity) for a single-user dev tool.

**Trade-off**: Linux-only (bwrap requires user namespaces). macOS users would need the `--no-sandbox` escape hatch. This is acceptable because the primary deployment target is a Linux dev machine or server. The sandbox is also configurable — additional paths can be granted globally or per-session for tools that need access outside the project directory (e.g., `.cargo`, `.rustup`).

---

## Appendix A: Key Risk Areas

1. **Mobile keyboard handling**: The single biggest UX risk. Plan to iterate on the input bar design based on real device testing (both iOS Safari and Android Chrome). Budget time for this.

2. **PTY lifecycle edge cases**: Claude Code sessions can hang, crash, or produce unexpected control sequences. The session manager needs robust error handling — watchdog timers, graceful cleanup, and clear error states surfaced to the client.

3. **WebSocket reconnection**: Mobile networks are flaky. The client must handle disconnects gracefully — automatic reconnect with exponential backoff, scrollback replay on reconnect, and clear "reconnecting..." UI state.

4. **node-pty installation**: On some systems (especially NixOS, Alpine), building node-pty can be painful. Document the required system dependencies. Consider shipping prebuilt binaries via `prebuild-install`.

5. **Bubblewrap availability**: Requires Linux with user namespaces enabled (most modern distros). Not available on macOS — must fall back to unsandboxed mode. Some hardened systems (certain Docker hosts, WSL1) disable user namespaces. The server should detect this at startup and warn clearly rather than fail cryptically.

## Appendix B: Development Setup

```bash
# Install dependencies
npm install

# Development (runs server + client with HMR)
npm run dev
# → Server on :3400
# → Vite dev server on :5173 (proxies API/WS to :3400)

# Build for production
npm run build
# → Produces apps/server/dist/ with bundled server + static web assets

# Start production daemon
node apps/server/dist/index.js start
# or after global install:
couch start
```

**CORS in dev mode**: The Vite dev server on `:5173` proxies all API and WebSocket requests to the Hono server on `:3400`, so no CORS headers are needed. All requests from the browser must go through Vite's proxy during development — do not make direct requests to `:3400` from the Vite-served frontend. The Vite config (`apps/web/vite.config.ts`) needs proxy rules for `/api` and `/ws`:

```typescript
// apps/web/vite.config.ts (proxy section)
export default defineConfig({
  server: {
    proxy: {
      "/api": "http://localhost:3400",
      "/ws": { target: "ws://localhost:3400", ws: true },
    },
  },
});
```
