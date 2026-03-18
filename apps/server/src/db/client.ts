import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { runMigrations } from "./migrations.js";

let db: Database.Database | null = null;

export function getDbPath(): string {
  const couchDir = join(homedir(), ".couch");
  mkdirSync(couchDir, { recursive: true });
  return join(couchDir, "sessions.db");
}

export function initDb(dbPath?: string): Database.Database {
  if (db) return db;

  const path = dbPath ?? getDbPath();
  db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  runMigrations(db);

  return db;
}

export function getDb(): Database.Database {
  if (!db) {
    throw new Error("Database not initialized. Call initDb() first.");
  }
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    db = null;
  }
}
