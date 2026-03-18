import { useState, type FormEvent } from "react";

interface AuthScreenProps {
  onLogin: (token: string) => Promise<void>;
  error?: string | null;
}

export default function AuthScreen({ onLogin, error: externalError }: AuthScreenProps) {
  const [token, setToken] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(externalError ?? null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token.trim()) return;

    setLoading(true);
    setError(null);
    try {
      await onLogin(token.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        height: "100%",
        gap: "16px",
        padding: "20px",
      }}
    >
      <h1 style={{ fontSize: "1.5rem", margin: 0 }}>Couch</h1>
      <p style={{ color: "#565f89", margin: 0, textAlign: "center" }}>
        Enter your auth token to connect, or scan the QR code from your terminal.
      </p>
      {error && (
        <p style={{ color: "#f7768e", margin: 0, fontSize: "14px" }}>{error}</p>
      )}
      <form
        onSubmit={handleSubmit}
        style={{ display: "flex", gap: "8px", width: "100%", maxWidth: "400px" }}
      >
        <input
          type="password"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          placeholder="Auth token"
          autoFocus
          disabled={loading}
          style={{
            flex: 1,
            padding: "12px 16px",
            background: "#16161e",
            color: "#a9b1d6",
            border: "1px solid #292e42",
            borderRadius: "8px",
            fontSize: "16px",
            outline: "none",
            opacity: loading ? 0.6 : 1,
          }}
        />
        <button
          type="submit"
          disabled={loading}
          style={{
            padding: "12px 20px",
            background: loading ? "#565f89" : "#7aa2f7",
            color: "#1a1b26",
            border: "none",
            borderRadius: "8px",
            fontWeight: "bold",
            fontSize: "16px",
            cursor: loading ? "default" : "pointer",
          }}
        >
          {loading ? "..." : "Connect"}
        </button>
      </form>
    </div>
  );
}
