import { randomBytes, createHash } from "node:crypto";
import { hash, verify } from "@node-rs/argon2";
import { SignJWT, jwtVerify } from "jose";
import type Database from "better-sqlite3";

let db: Database.Database;
let jwtSecret: Uint8Array;
let preSharedTokenHash: string | null = null;

// Ephemeral token for Phase 1 compatibility
let ephemeralToken: string | null = null;

export function initAuth(database: Database.Database): void {
  db = database;

  // Load or generate JWT secret
  const row = db.prepare("SELECT value FROM config WHERE key = 'jwt_secret'").get() as
    | { value: string }
    | undefined;

  if (row) {
    jwtSecret = Buffer.from(row.value, "base64");
  } else {
    jwtSecret = crypto.getRandomValues(new Uint8Array(32));
    db.prepare("INSERT INTO config (key, value) VALUES ('jwt_secret', ?)").run(
      Buffer.from(jwtSecret).toString("base64"),
    );
  }

  // Load pre-shared token hash
  const tokenRow = db.prepare("SELECT value FROM config WHERE key = 'preshared_token_hash'").get() as
    | { value: string }
    | undefined;
  preSharedTokenHash = tokenRow?.value ?? null;
}

/** Generate and store a new pre-shared token. Returns the plaintext token. */
export async function generatePreSharedToken(): Promise<string> {
  const token = randomBytes(32).toString("hex");
  preSharedTokenHash = await hash(token);
  db.prepare(
    "INSERT OR REPLACE INTO config (key, value) VALUES ('preshared_token_hash', ?)",
  ).run(preSharedTokenHash);
  return token;
}

/** For Phase 1 backward compat: generate ephemeral token */
export function generateToken(): string {
  ephemeralToken = randomBytes(32).toString("hex");
  return ephemeralToken;
}

export function getToken(): string {
  if (!ephemeralToken) throw new Error("Token not initialized");
  return ephemeralToken;
}

/** Validate ephemeral token (Phase 1) OR JWT */
export function validateToken(token: string): boolean {
  if (ephemeralToken && token === ephemeralToken) return true;
  // Try JWT verification synchronously is not possible with jose,
  // so for WS auth we do a sync check on ephemeral token only
  return false;
}

/** Async JWT validation */
export async function validateJwt(token: string): Promise<boolean> {
  try {
    await jwtVerify(token, jwtSecret);
    return true;
  } catch {
    return false;
  }
}

function getRefreshTokenLifetime(): { days: number } | "forever" {
  const row = db.prepare("SELECT value FROM config WHERE key = 'refresh_token_lifetime'").get() as
    | { value: string }
    | undefined;
  const raw = row?.value;
  if (!raw) return { days: 90 };
  if (raw === "forever") return "forever";
  const days = parseInt(raw, 10);
  if (isNaN(days) || days <= 0) return { days: 90 };
  return { days };
}

export interface AuthResult {
  accessToken: string;
  refreshToken: string;
}

async function issueTokenPair(): Promise<AuthResult> {
  const accessToken = await new SignJWT({ sub: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setExpirationTime("15m")
    .sign(jwtSecret);

  const refreshToken = randomBytes(48).toString("base64url");
  const lifetime = getRefreshTokenLifetime();
  const expiresAt =
    lifetime === "forever" ? null : Date.now() + lifetime.days * 24 * 60 * 60 * 1000;

  const lookupHash = createHash("sha256").update(refreshToken).digest("hex");
  const tokenHash = await hash(refreshToken);

  db.prepare(
    "INSERT INTO refresh_tokens (token_hash, created_at, expires_at, last_used_at) VALUES (?, ?, ?, ?)",
  ).run(lookupHash + ":" + tokenHash, Date.now(), expiresAt, Date.now());

  return { accessToken, refreshToken };
}

export async function verifyPreSharedToken(token: string): Promise<AuthResult | null> {
  if (!preSharedTokenHash) return null;
  const valid = await verify(preSharedTokenHash, token);
  if (!valid) return null;
  return issueTokenPair();
}

export async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  const lookupHash = createHash("sha256").update(refreshToken).digest("hex");

  // Find any non-expired refresh token that starts with this lookup hash
  const rows = db
    .prepare(
      "SELECT token_hash, expires_at FROM refresh_tokens WHERE token_hash LIKE ? AND (expires_at IS NULL OR expires_at > ?)",
    )
    .all(`${lookupHash}:%`, Date.now()) as Array<{ token_hash: string; expires_at: number | null }>;

  for (const row of rows) {
    const storedArgon2Hash = row.token_hash.split(":").slice(1).join(":");
    if (await verify(storedArgon2Hash, refreshToken)) {
      // Update last_used_at
      db.prepare("UPDATE refresh_tokens SET last_used_at = ? WHERE token_hash = ?").run(
        Date.now(),
        row.token_hash,
      );

      return new SignJWT({ sub: "owner" })
        .setProtectedHeader({ alg: "HS256" })
        .setExpirationTime("15m")
        .sign(jwtSecret);
    }
  }

  return null;
}

export async function generateSetupCode(): Promise<string> {
  // Invalidate all existing unused codes
  db.prepare("UPDATE setup_codes SET used = 1 WHERE used = 0").run();

  const code = randomBytes(32).toString("base64url");
  const codeHash = await hash(code);
  const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes

  db.prepare("INSERT INTO setup_codes (code, created_at, expires_at, used) VALUES (?, ?, ?, 0)").run(
    codeHash,
    Date.now(),
    expiresAt,
  );

  return code;
}

export async function redeemSetupCode(code: string): Promise<AuthResult | null> {
  const rows = db
    .prepare("SELECT code, rowid FROM setup_codes WHERE used = 0 AND expires_at > ?")
    .all(Date.now()) as Array<{ code: string; rowid: number }>;

  for (const row of rows) {
    if (await verify(row.code, code)) {
      const result = db
        .prepare("UPDATE setup_codes SET used = 1 WHERE rowid = ? AND used = 0")
        .run(row.rowid);
      if (result.changes === 0) return null;
      return issueTokenPair();
    }
  }

  return null;
}

/** Rotate token: new pre-shared token, new JWT secret, invalidate everything */
export async function rotateToken(): Promise<string> {
  // New JWT secret (invalidates all JWTs)
  jwtSecret = crypto.getRandomValues(new Uint8Array(32));
  db.prepare("INSERT OR REPLACE INTO config (key, value) VALUES ('jwt_secret', ?)").run(
    Buffer.from(jwtSecret).toString("base64"),
  );

  // Invalidate all refresh tokens
  db.prepare("DELETE FROM refresh_tokens").run();

  // Invalidate all setup codes
  db.prepare("UPDATE setup_codes SET used = 1 WHERE used = 0").run();

  // New pre-shared token
  return generatePreSharedToken();
}
