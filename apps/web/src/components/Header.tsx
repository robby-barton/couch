interface HeaderProps {
  title: string;
  connected?: boolean;
  onBack?: () => void;
}

export default function Header({ title, connected, onBack }: HeaderProps) {
  return (
    <div
      style={{
        padding: "8px 16px",
        background: "#16161e",
        borderBottom: "1px solid #292e42",
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        flexShrink: 0,
        height: "40px",
        boxSizing: "border-box",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
        {onBack && (
          <button
            onClick={onBack}
            style={{
              background: "none",
              border: "none",
              color: "#7aa2f7",
              fontSize: "16px",
              cursor: "pointer",
              padding: "0 4px",
            }}
          >
            &larr;
          </button>
        )}
        <span style={{ fontWeight: "bold", fontSize: "15px" }}>{title}</span>
      </div>
      {connected !== undefined && (
        <span
          style={{
            fontSize: "12px",
            color: connected ? "#9ece6a" : "#f7768e",
          }}
        >
          {connected ? "Connected" : "Disconnected"}
        </span>
      )}
    </div>
  );
}
