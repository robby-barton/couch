# Couch

Couch is a remote session manager that lets you interact with [Claude Code](https://docs.anthropic.com/en/docs/claude-code) from your phone or tablet. It runs a daemon on your dev machine that spawns and manages Claude Code instances inside pseudo-terminals, then streams I/O over WebSockets to a browser-based terminal UI.

You type on your phone. Claude Code runs on your workstation. The connection is authenticated and (optionally) sandboxed.

## Why

Claude Code is a terminal application. If you're away from your desk but want to kick off a task, check on a running session, or respond to a clarification question, you need terminal access to your machine. Couch gives you that through a lightweight web app optimized for mobile input.

## How it works

```
Phone (browser)                     Dev machine (daemon)
┌──────────────┐     WebSocket      ┌──────────────────────┐
│  xterm.js    │◄──── binary ──────►│  WebSocket server    │
│  Input bar   │     frames         │         │            │
│  Session list│                    │    Session Manager   │
└──────────────┘                    │    ┌────┴────┐       │
                                    │    │ node-pty │       │
                                    │    │ (PTY)    │       │
                                    │    └────┬────┘       │
                                    │         │            │
                                    │    claude code       │
                                    │    (or any CLI)      │
                                    └──────────────────────┘
```

1. The server spawns Claude Code in a PTY using `node-pty`
2. PTY output is broadcast to all connected WebSocket clients as binary frames
3. Client input is relayed from the WebSocket to the PTY's stdin
4. Sessions persist across disconnects — scrollback is stored in a ring buffer and replayed on reconnect
5. Sessions survive daemon restarts — metadata and compressed scrollback are persisted to SQLite

## Features

- **Multiple sessions** — create, resume, rename, and delete independent Claude Code sessions (default cap: 10)
- **Scrollback replay** — reconnect to a session and see what happened while you were away (100KB ring buffer, deflate-compressed in SQLite)
- **Mobile-optimized input** — dedicated input bar so the on-screen keyboard doesn't fight with xterm.js
- **Modifier keys** — Ctrl+C, Tab, arrow keys, and a Ctrl toggle for terminal shortcuts
- **Token authentication** — ephemeral token generated at startup; JWT infrastructure (setup codes, pre-shared tokens, refresh tokens) exists server-side but the REST middleware currently validates ephemeral tokens only
- **Bubblewrap sandboxing** — optional `bwrap` namespace isolation for Claude Code processes (auto-enabled when `bwrap` is in PATH)
- **Rate limiting** — per-endpoint rate limits on auth, session, and WebSocket routes
- **Binary WebSocket protocol** — minimal overhead 1-byte-tag framing for input, output, resize, state, and ping/pong
- **Daemon lifecycle** — PID file tracking, graceful shutdown with scrollback persistence, orphan cleanup on restart

## Prerequisites

- **Node.js 22+** (native addon compilation for `node-pty` and `better-sqlite3`)
- **Claude Code** installed and available as `claude` on PATH
- **npm 10+**
- **Linux** (for `bwrap` sandboxing support; the server runs without sandboxing on other platforms)
- **bwrap** (optional) — install `bubblewrap` from your package manager for process sandboxing

## Getting started

```bash
# Clone and install
git clone <repo-url> couch
cd couch
npm install

# Build everything (shared → server → web)
npm run build

# Start the server
node apps/server/dist/index.js
```

The server prints:

```
Couch server listening on http://0.0.0.0:3400
Sandbox: enabled
Auth token: <ephemeral-token>
Pre-shared token: <pre-shared-token>
Setup URL: http://localhost:3400/#code=<setup-code>
```

Copy the auth token and paste it into the web UI's login screen. The setup URL and pre-shared token are printed for future use once JWT auth is fully wired into the middleware.

### CLI flags

| Flag | Default | Description |
|------|---------|-------------|
| `--port <n>` | `3400` | HTTP/WS listen port |
| `--bind <addr>` | `0.0.0.0` | Bind address |
| `--no-sandbox` | — | Disable bwrap sandboxing |

### CLI commands

The server also ships a `couch` CLI (via the `bin` field in `apps/server/package.json`):

```bash
couch start              # Start the daemon
couch stop               # Send SIGTERM to the running daemon
couch status             # Show PID, port, health
couch token              # Display auth info
couch config             # (placeholder) Manage configuration
```

## Development

```bash
# Start both server and web client in watch mode
npm run dev

# Or run them individually:
cd apps/server && npm run dev   # Rebuilds + restarts on change (port 3400)
cd apps/web && npm run dev      # Vite dev server with HMR (port 5173, proxies to 3400)
```

The Vite dev server proxies `/api` and `/ws` to `localhost:3400`, so you can develop the frontend on port 5173 with hot reload while the server runs on 3400. In production, the server serves the built web client as static files from `apps/web/dist/`.

## Project structure

```
couch/
├── packages/
│   └── shared/                 # @couch/shared — types + binary protocol
│       └── src/
│           ├── types.ts        # Zod schemas (Session, CreateSession, SandboxPath, etc.)
│           └── protocol.ts     # Binary frame encode/decode, message type constants
├── apps/
│   ├── server/                 # @couch/server — Node.js daemon
│   │   └── src/
│   │       ├── index.ts        # Entry point: arg parsing, DB init, server startup
│   │       ├── server.ts       # Hono app: route mounting, static file serving
│   │       ├── cli/index.ts    # couch start/stop/status commands
│   │       ├── auth/
│   │       │   ├── token.ts    # JWT signing, argon2 hashing, setup codes
│   │       │   └── middleware.ts  # Bearer token verification middleware
│   │       ├── db/
│   │       │   ├── client.ts   # better-sqlite3 init (WAL mode, ~/.couch/sessions.db)
│   │       │   └── migrations.ts  # Schema: sessions, setup_codes, refresh_tokens, config
│   │       ├── routes/
│   │       │   ├── health.ts   # GET /api/v1/health
│   │       │   ├── sessions.ts # CRUD: list, create, get, resume, rename, delete
│   │       │   └── auth.ts     # POST setup, verify, refresh
│   │       ├── session/
│   │       │   ├── manager.ts  # SessionManager: lifecycle, persistence, client broadcast
│   │       │   ├── pty.ts      # node-pty spawn (direct or via bwrap)
│   │       │   ├── scrollback.ts  # 100KB ring buffer with deflate compression
│   │       │   └── sandbox.ts  # bwrap arg builder, path validation
│   │       ├── ws/
│   │       │   └── handler.ts  # WebSocket upgrade, binary frame relay, auth
│   │       └── middleware/
│   │           └── rate-limit.ts  # Per-endpoint rate limiting
│   └── web/                    # @couch/web — React SPA
│       ├── src/
│       │   ├── App.tsx         # View routing (auth → list → terminal), WS lifecycle
│       │   ├── main.tsx        # React DOM mount (no StrictMode — xterm.js compat)
│       │   ├── components/
│       │   │   ├── Terminal.tsx    # xterm.js wrapper with forwardRef
│       │   │   ├── InputBar.tsx    # Mobile text input + submit
│       │   │   ├── ModifierKeys.tsx # Ctrl+C, Tab, arrows, Ctrl toggle
│       │   │   ├── SessionList.tsx # Session cards with create/delete
│       │   │   ├── SessionCard.tsx # Individual session display
│       │   │   ├── AuthScreen.tsx  # Manual token input (unused — auth is inline in App.tsx)
│       │   │   ├── Header.tsx      # Back button, session name
│       │   │   └── ConnectionStatus.tsx # Reconnection overlay
│       │   ├── hooks/
│       │   │   ├── useWebSocket.ts # Binary WS connection, reconnect with backoff
│       │   │   ├── useSession.ts   # Session list fetching
│       │   │   └── useAuth.ts      # Token storage, auto-refresh, fetchWithAuth
│       │   └── lib/
│       │       ├── terminal.ts  # xterm.js config (Tokyo Night theme, WebGL addon)
│       │       └── api.ts       # REST client with 401 handling
│       └── vite.config.ts      # Proxy config for dev
├── turbo.json                  # Build pipeline (shared → server, web)
├── tsconfig.base.json          # Strict, ES2022, NodeNext
├── .nvmrc                      # lts/*
└── ARCHITECTURE.md             # Full design document
```

## API

All endpoints except health and auth require a Bearer token in the `Authorization` header. Currently the middleware validates the ephemeral token printed at startup.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/v1/health` | Health check (no auth) |
| `POST` | `/api/v1/auth/setup` | Redeem setup code → JWT pair |
| `POST` | `/api/v1/auth/verify` | Verify pre-shared token → JWT pair |
| `POST` | `/api/v1/auth/refresh` | Refresh access token |
| `GET` | `/api/v1/sessions` | List all sessions |
| `POST` | `/api/v1/sessions` | Create session (`{ workingDirectory, name?, additionalPaths? }`) |
| `GET` | `/api/v1/sessions/:id` | Get session details |
| `POST` | `/api/v1/sessions/:id/resume` | Resume a stopped session |
| `POST` | `/api/v1/sessions/:id/rename` | Rename session (`{ name }`) |
| `DELETE` | `/api/v1/sessions/:id` | Stop and delete session |

### WebSocket

Connect to `/ws?token=<token>&sessionId=<id>`. Messages are binary frames: 1 byte type tag followed by payload. Note that client→server and server→client tag namespaces are independent (e.g., `0x01` is INPUT from client but OUTPUT from server).

**Client → Server:**
- `0x01` INPUT — raw terminal bytes
- `0x02` RESIZE — `cols` (u16) + `rows` (u16)
- `0x03` PING

**Server → Client:**
- `0x01` OUTPUT — PTY output bytes
- `0x02` STATE — session status JSON
- `0x03` PONG
- `0x04` SCROLLBACK — terminal reset + buffered history on connect

## Sandboxing

When `bwrap` is available, each Claude Code process runs in a Bubblewrap namespace with:

- Read-only bind of `/` (the entire filesystem)
- Read-write bind of the entire `$HOME` directory (needed for dotfiles like `.claude.json.lock`, `.npmrc`, etc.)
- Read-write binds for the session's working directory and built-in paths (`~/.claude`, `/tmp`, `~/.npm`, `~/.cache`, `~/.local`)
- `--dev-bind /dev /dev` — host device tree (required for PTY allocation via `/dev/pts`)
- `--proc /proc` — procfs mount
- `--die-with-parent` to clean up on daemon exit
- Additional per-session paths can be granted via the API

To disable: pass `--no-sandbox` or run on a system without `bwrap`.

## Data storage

Everything lives in `~/.couch/`:

| File | Contents |
|------|----------|
| `sessions.db` | SQLite database (WAL mode) — sessions, scrollback, auth tokens, config |
| `daemon.json` | PID and port of the running daemon |

## Not yet implemented

These features are designed in `ARCHITECTURE.md` but not yet wired up:

- **JWT-based REST auth** — the server can issue and verify JWTs, but the auth middleware only checks the ephemeral token. JWTs work for WebSocket auth via the `validateJwt` async path but not for REST endpoints.
- **QR code auto-redeem** — setup codes are generated and the server-side redeem flow works, but the web client doesn't read the URL fragment or auto-redeem. Auth is manual token paste only.
- **PWA** — no service worker, no manifest, no offline support. The app works in a browser tab but isn't installable.
- **`couch config`** — CLI subcommand is a placeholder.

## Architecture

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full design document covering security model, protocol specification, data flow, and implementation rationale.
