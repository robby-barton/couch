interface ConnectionStatusProps {
  reconnecting: boolean;
}

export default function ConnectionStatus({ reconnecting }: ConnectionStatusProps) {
  if (!reconnecting) return null;

  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        right: 0,
        bottom: 0,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: "rgba(26, 27, 38, 0.85)",
        zIndex: 10,
      }}
    >
      <div
        style={{
          padding: "16px 24px",
          background: "#24283b",
          borderRadius: "10px",
          border: "1px solid #292e42",
          color: "#e0af68",
          fontWeight: "bold",
          fontSize: "15px",
        }}
      >
        Reconnecting...
      </div>
    </div>
  );
}
