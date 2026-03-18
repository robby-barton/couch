import { useState, useEffect, useCallback } from "react";
import type { Session } from "@couch/shared";
import { fetchSessions, createSession, resumeSession, deleteSession } from "../lib/api.js";

export function useSessions(active: boolean) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await fetchSessions();
      setSessions(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load sessions");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (active) {
      refresh();
    }
  }, [active, refresh]);

  const create = useCallback(
    async (workingDirectory: string, name?: string) => {
      const session = await createSession({ workingDirectory, name });
      await refresh();
      return session;
    },
    [refresh],
  );

  const resume = useCallback(
    async (id: string) => {
      const session = await resumeSession(id);
      await refresh();
      return session;
    },
    [refresh],
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteSession(id);
      await refresh();
    },
    [refresh],
  );

  return { sessions, loading, error, refresh, create, resume, remove };
}
