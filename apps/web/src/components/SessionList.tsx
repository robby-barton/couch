import { useState } from "react";
import type { Session } from "@couch/shared";
import SessionCard from "./SessionCard.js";

interface SessionListProps {
  sessions: Session[];
  loading: boolean;
  error: string | null;
  onSelect: (id: string) => void;
  onResume: (id: string) => void;
  onDelete: (id: string) => void;
  onCreate: (workingDirectory: string, name?: string) => Promise<void>;
}

export default function SessionList({
  sessions,
  loading,
  error,
  onSelect,
  onResume,
  onDelete,
  onCreate,
}: SessionListProps) {
  const [newDir, setNewDir] = useState("");
  const [createError, setCreateError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", overflow: "hidden" }}>
      <div
        style={{
          padding: "12px 16px",
          background: "#16161e",
          borderBottom: "1px solid #292e42",
          flexShrink: 0,
        }}
      >
        <h1 style={{ margin: 0, fontSize: "1.2rem" }}>Couch Sessions</h1>
      </div>

      <div style={{ flex: 1, overflow: "auto", padding: "12px 16px" }}>
        {loading && <p style={{ color: "#565f89" }}>Loading...</p>}
        {error && <p style={{ color: "#f7768e" }}>{error}</p>}
        {!loading && !error && sessions.length === 0 && (
          <p style={{ color: "#565f89" }}>No sessions yet. Create one below.</p>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
          {sessions.map((s) => (
            <SessionCard
              key={s.id}
              session={s}
              onSelect={onSelect}
              onResume={onResume}
              onDelete={onDelete}
            />
          ))}
        </div>
      </div>

      <div
        style={{
          padding: "12px 16px",
          background: "#16161e",
          borderTop: "1px solid #292e42",
          flexShrink: 0,
        }}
      >
        {createError && (
          <p style={{ color: "#f7768e", margin: "0 0 8px 0", fontSize: "13px" }}>{createError}</p>
        )}
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!newDir || creating) return;
            setCreating(true);
            setCreateError(null);
            try {
              await onCreate(newDir);
              setNewDir("");
            } catch (err) {
              setCreateError(err instanceof Error ? err.message : "Failed to create session");
            } finally {
              setCreating(false);
            }
          }}
          style={{ display: "flex", gap: "8px" }}
        >
          <input
            type="text"
            value={newDir}
            onChange={(e) => setNewDir(e.target.value)}
            placeholder="Working directory (e.g. /home/user/project)"
            disabled={creating}
            style={{
              flex: 1,
              padding: "10px 14px",
              background: "#1a1b26",
              color: "#a9b1d6",
              border: "1px solid #292e42",
              borderRadius: "8px",
              fontSize: "14px",
              outline: "none",
              opacity: creating ? 0.6 : 1,
            }}
          />
          <button
            type="submit"
            disabled={creating}
            style={{
              padding: "10px 18px",
              background: creating ? "#565f89" : "#9ece6a",
              color: "#1a1b26",
              border: "none",
              borderRadius: "8px",
              fontWeight: "bold",
              fontSize: "14px",
              cursor: creating ? "default" : "pointer",
              flexShrink: 0,
            }}
          >
            {creating ? "..." : "New"}
          </button>
        </form>
      </div>
    </div>
  );
}
