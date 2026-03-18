import type { IPty } from "node-pty";
import type Database from "better-sqlite3";
import { WebSocket } from "ws";
import type { SessionStatus, Session, SandboxPath } from "@couch/shared";
import {
  encodeFrame,
  SERVER_OUTPUT,
  SERVER_SCROLLBACK,
  SERVER_STATE,
  encodeState,
} from "@couch/shared";
import { spawnPty, resizePty, killPty } from "./pty.js";
import { ScrollbackRingBuffer } from "./scrollback.js";

const textEncoder = new TextEncoder();

export interface ManagedSession {
  id: string;
  name: string;
  status: SessionStatus;
  pty: IPty | null;
  scrollbackBuffer: ScrollbackRingBuffer;
  connectedClients: Set<WebSocket>;
  workingDirectory: string;
  additionalPaths: SandboxPath[];
  createdAt: number;
  lastActiveAt: number;
}

export interface SessionManagerOptions {
  db: Database.Database;
  maxSessions?: number;
}

export class SessionManager {
  private sessions = new Map<string, ManagedSession>();
  private db: Database.Database;
  private maxSessions: number;

  constructor(opts: SessionManagerOptions) {
    this.db = opts.db;
    this.maxSessions = opts.maxSessions ?? 10;
  }

  create(opts: {
    workingDirectory: string;
    name?: string;
    additionalPaths?: SandboxPath[];
  }): ManagedSession {
    if (this.sessions.size >= this.maxSessions) {
      throw new Error(`Maximum session limit (${this.maxSessions}) reached`);
    }

    const id = crypto.randomUUID();
    const now = Date.now();
    const name = opts.name ?? `Session ${this.sessions.size + 1}`;

    const session: ManagedSession = {
      id,
      name,
      status: "running",
      pty: null,
      scrollbackBuffer: new ScrollbackRingBuffer(),
      connectedClients: new Set(),
      workingDirectory: opts.workingDirectory,
      additionalPaths: opts.additionalPaths ?? [],
      createdAt: now,
      lastActiveAt: now,
    };

    // Spawn the PTY
    const ptyProcess = spawnPty({
      sessionId: id,
      workingDir: opts.workingDirectory,
    });

    session.pty = ptyProcess;
    this.wirePty(session, ptyProcess);

    // Persist to SQLite
    this.db
      .prepare(
        `INSERT INTO sessions (id, name, status, working_directory, additional_paths, created_at, last_active_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        id,
        name,
        "running",
        opts.workingDirectory,
        JSON.stringify(opts.additionalPaths ?? []),
        now,
        now,
      );

    this.sessions.set(id, session);
    return session;
  }

  resume(id: string): ManagedSession {
    const session = this.sessions.get(id);
    if (!session) {
      throw new Error(`Session ${id} not found`);
    }
    if (session.status === "running" && session.pty) {
      return session; // Already running
    }

    const ptyProcess = spawnPty({
      sessionId: id,
      workingDir: session.workingDirectory,
      resume: true,
    });

    session.pty = ptyProcess;
    session.status = "running";
    session.lastActiveAt = Date.now();
    this.wirePty(session, ptyProcess);

    this.db
      .prepare("UPDATE sessions SET status = ?, last_active_at = ? WHERE id = ?")
      .run("running", session.lastActiveAt, id);

    return session;
  }

  list(): Session[] {
    return Array.from(this.sessions.values()).map((s) => this.toSession(s));
  }

  get(id: string): ManagedSession | undefined {
    return this.sessions.get(id);
  }

  stop(id: string): void {
    const session = this.sessions.get(id);
    if (!session) return;

    if (session.pty) {
      killPty(session.pty);
      session.pty = null;
    }
    session.status = "stopped";
    session.lastActiveAt = Date.now();

    this.persistSession(session);
  }

  delete(id: string): void {
    this.stop(id);
    this.sessions.delete(id);
    this.db.prepare("DELETE FROM sessions WHERE id = ?").run(id);
  }

  rename(id: string, name: string): void {
    const session = this.sessions.get(id);
    if (!session) throw new Error(`Session ${id} not found`);
    session.name = name;
    this.db.prepare("UPDATE sessions SET name = ? WHERE id = ?").run(name, id);
  }

  /** Persist all sessions' scrollback to SQLite */
  persistAll(): void {
    for (const session of this.sessions.values()) {
      this.persistSession(session);
    }
  }

  /** On startup: load sessions from SQLite, mark all as stopped */
  reconcileOnStartup(): void {
    const rows = this.db
      .prepare("SELECT * FROM sessions")
      .all() as Array<{
        id: string;
        name: string;
        status: string;
        working_directory: string;
        additional_paths: string;
        scrollback: Buffer | null;
        created_at: number;
        last_active_at: number;
      }>;

    for (const row of rows) {
      const scrollbackBuffer = row.scrollback
        ? ScrollbackRingBuffer.fromCompressed(row.scrollback)
        : new ScrollbackRingBuffer();

      const session: ManagedSession = {
        id: row.id,
        name: row.name,
        status: "stopped",
        pty: null,
        scrollbackBuffer,
        connectedClients: new Set(),
        workingDirectory: row.working_directory,
        additionalPaths: JSON.parse(row.additional_paths || "[]"),
        createdAt: row.created_at,
        lastActiveAt: row.last_active_at,
      };

      this.sessions.set(row.id, session);
    }

    // Mark all running sessions as stopped (PTYs don't survive daemon restart)
    this.db.prepare("UPDATE sessions SET status = 'stopped' WHERE status = 'running'").run();
  }

  private wirePty(session: ManagedSession, ptyProcess: IPty): void {
    ptyProcess.onData((data: string) => {
      const bytes = textEncoder.encode(data);
      session.scrollbackBuffer.write(bytes);
      session.lastActiveAt = Date.now();

      for (const client of session.connectedClients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(encodeFrame(SERVER_OUTPUT, bytes));
        }
      }
    });

    ptyProcess.onExit(() => {
      session.status = "stopped";
      session.pty = null;
      this.persistSession(session);

      // Notify connected clients
      const statePayload = encodeState({ status: "stopped" });
      for (const client of session.connectedClients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(encodeFrame(SERVER_STATE, statePayload));
        }
      }
    });
  }

  private persistSession(session: ManagedSession): void {
    const compressed =
      session.scrollbackBuffer.size > 0 ? session.scrollbackBuffer.toCompressed() : null;

    this.db
      .prepare(
        `UPDATE sessions SET status = ?, scrollback = ?, last_active_at = ? WHERE id = ?`,
      )
      .run(session.status, compressed, session.lastActiveAt, session.id);
  }

  private toSession(s: ManagedSession): Session {
    return {
      id: s.id,
      name: s.name,
      status: s.status,
      workingDirectory: s.workingDirectory,
      additionalPaths: s.additionalPaths,
      createdAt: s.createdAt,
      lastActiveAt: s.lastActiveAt,
    };
  }

  /** Send scrollback + state to a newly connected client */
  sendInitialState(session: ManagedSession, ws: WebSocket): void {
    // Send scrollback with RIS prefix to reset terminal state
    const scrollback = session.scrollbackBuffer.toBuffer();
    if (scrollback.length > 0) {
      const ris = textEncoder.encode("\x1bc");
      const payload = new Uint8Array(ris.length + scrollback.length);
      payload.set(ris);
      payload.set(new Uint8Array(scrollback), ris.length);
      ws.send(encodeFrame(SERVER_SCROLLBACK, payload));
    }

    // Send current state
    const statePayload = encodeState({ status: session.status });
    ws.send(encodeFrame(SERVER_STATE, statePayload));
  }
}
