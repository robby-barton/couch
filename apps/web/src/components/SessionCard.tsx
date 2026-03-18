import type { Session } from "@couch/shared";

interface SessionCardProps {
  session: Session;
  onSelect: (id: string) => void;
  onResume: (id: string) => void;
  onDelete: (id: string) => void;
}

const statusColors: Record<string, string> = {
  running: "#9ece6a",
  stopped: "#f7768e",
  restarting: "#e0af68",
  error: "#f7768e",
};

export default function SessionCard({ session, onSelect, onResume, onDelete }: SessionCardProps) {
  return (
    <div
      style={{
        padding: "14px 16px",
        background: "#16161e",
        borderRadius: "10px",
        border: "1px solid #292e42",
        display: "flex",
        flexDirection: "column",
        gap: "8px",
      }}
    >
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", cursor: "pointer" }}
        onClick={() => session.status === "running" ? onSelect(session.id) : onResume(session.id)}
      >
        <div>
          <div style={{ fontWeight: "bold", fontSize: "15px" }}>{session.name}</div>
          <div style={{ fontSize: "12px", color: "#565f89", marginTop: "2px" }}>
            {session.workingDirectory}
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: statusColors[session.status] ?? "#565f89",
              display: "inline-block",
            }}
          />
          <span style={{ fontSize: "12px", color: "#565f89" }}>{session.status}</span>
        </div>
      </div>
      <div style={{ display: "flex", gap: "8px", justifyContent: "flex-end" }}>
        {session.status === "stopped" && (
          <button
            onClick={() => onResume(session.id)}
            style={{
              padding: "6px 12px",
              background: "#7aa2f7",
              color: "#1a1b26",
              border: "none",
              borderRadius: "6px",
              fontSize: "13px",
              fontWeight: "bold",
              cursor: "pointer",
            }}
          >
            Resume
          </button>
        )}
        <button
          onClick={() => onDelete(session.id)}
          style={{
            padding: "6px 12px",
            background: "transparent",
            color: "#f7768e",
            border: "1px solid #f7768e",
            borderRadius: "6px",
            fontSize: "13px",
            cursor: "pointer",
          }}
        >
          Delete
        </button>
      </div>
    </div>
  );
}
