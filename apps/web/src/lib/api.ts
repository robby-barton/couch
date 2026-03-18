import type { Session } from "@couch/shared";

let onUnauthorized: (() => void) | null = null;

export function setOnUnauthorized(handler: () => void): void {
  onUnauthorized = handler;
}

function getToken(): string {
  return localStorage.getItem("couch_token") ?? "";
}

async function apiFetch(path: string, opts: RequestInit = {}): Promise<Response> {
  const res = await fetch(path, {
    ...opts,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${getToken()}`,
      ...opts.headers,
    },
  });

  if (res.status === 401) {
    localStorage.removeItem("couch_token");
    onUnauthorized?.();
  }

  return res;
}

export async function fetchSessions(): Promise<Session[]> {
  const res = await apiFetch("/api/v1/sessions");
  if (!res.ok) throw new Error("Failed to fetch sessions");
  return res.json();
}

export async function createSession(opts: {
  workingDirectory: string;
  name?: string;
}): Promise<Session> {
  const res = await apiFetch("/api/v1/sessions", {
    method: "POST",
    body: JSON.stringify(opts),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error ?? "Failed to create session");
  }
  return res.json();
}

export async function resumeSession(id: string): Promise<Session> {
  const res = await apiFetch(`/api/v1/sessions/${id}/resume`, {
    method: "POST",
  });
  if (!res.ok) throw new Error("Failed to resume session");
  return res.json();
}

export async function deleteSession(id: string): Promise<void> {
  const res = await apiFetch(`/api/v1/sessions/${id}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("Failed to delete session");
}

export async function renameSession(id: string, name: string): Promise<void> {
  const res = await apiFetch(`/api/v1/sessions/${id}/rename`, {
    method: "POST",
    body: JSON.stringify({ name }),
  });
  if (!res.ok) throw new Error("Failed to rename session");
}
