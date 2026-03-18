import { useState, useCallback, useRef, useEffect } from "react";
import TerminalView, { type TerminalHandle } from "./components/Terminal.js";
import InputBar from "./components/InputBar.js";
import ModifierKeys from "./components/ModifierKeys.js";
import Header from "./components/Header.js";
import SessionList from "./components/SessionList.js";
import ConnectionStatus from "./components/ConnectionStatus.js";
import { useWebSocket } from "./hooks/useWebSocket.js";
import { useSessions } from "./hooks/useSession.js";
import { setOnUnauthorized } from "./lib/api.js";

const textEncoder = new TextEncoder();

type View = "auth" | "list" | "terminal";

export default function App() {
  const [token, setToken] = useState(() => {
    return localStorage.getItem("couch_token") ?? "";
  });
  const [tokenInput, setTokenInput] = useState("");
  const [view, setView] = useState<View>(token ? "list" : "auth");
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [activeSessionName, setActiveSessionName] = useState("Session");

  const terminalRef = useRef<TerminalHandle>(null);

  useEffect(() => {
    setOnUnauthorized(() => {
      localStorage.removeItem("couch_token");
      setToken("");
      setActiveSessionId(null);
      setView("auth");
    });
  }, []);

  // Only fetch sessions when authenticated and on the list view
  const { sessions, loading, error, create, resume, remove } = useSessions(
    view === "list" && !!token,
  );

  const handleOutput = useCallback((data: Uint8Array) => {
    terminalRef.current?.write(data);
  }, []);

  // Only connect WebSocket when we have a token and active session
  const { connected, reconnecting, sendInput, sendResize } = useWebSocket({
    token: view === "terminal" ? token : "",
    sessionId: view === "terminal" ? (activeSessionId ?? undefined) : undefined,
    onOutput: handleOutput,
  });

  const handleSubmit = useCallback(
    (text: string) => {
      sendInput(textEncoder.encode(text + "\r"));
    },
    [sendInput],
  );

  const handleRawSend = useCallback(
    (data: Uint8Array) => {
      sendInput(data);
    },
    [sendInput],
  );

  const handleResize = useCallback(
    (cols: number, rows: number) => {
      sendResize(cols, rows);
    },
    [sendResize],
  );

  // Send terminal dimensions to PTY as soon as WS connects
  useEffect(() => {
    if (connected && terminalRef.current) {
      const dims = terminalRef.current.getDimensions();
      if (dims) {
        sendResize(dims.cols, dims.rows);
      }
    }
  }, [connected, sendResize]);

  const openSession = useCallback(
    (id: string) => {
      const session = sessions.find((s) => s.id === id);
      setActiveSessionId(id);
      setActiveSessionName(session?.name ?? "Session");
      setView("terminal");
    },
    [sessions],
  );

  const handleResume = useCallback(
    async (id: string) => {
      await resume(id);
      openSession(id);
    },
    [resume, openSession],
  );

  const handleCreate = useCallback(
    async (workingDirectory: string, name?: string) => {
      const session = await create(workingDirectory, name);
      openSession(session.id);
    },
    [create, openSession],
  );

  if (view === "auth") {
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
        <p style={{ color: "#565f89", margin: 0 }}>Enter your auth token to connect</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!tokenInput.trim()) return;
            localStorage.setItem("couch_token", tokenInput.trim());
            setToken(tokenInput.trim());
            setView("list");
          }}
          style={{ display: "flex", gap: "8px", width: "100%", maxWidth: "400px" }}
        >
          <input
            type="password"
            value={tokenInput}
            onChange={(e) => setTokenInput(e.target.value)}
            placeholder="Auth token"
            autoFocus
            style={{
              flex: 1,
              padding: "12px 16px",
              background: "#16161e",
              color: "#a9b1d6",
              border: "1px solid #292e42",
              borderRadius: "8px",
              fontSize: "16px",
              outline: "none",
            }}
          />
          <button
            type="submit"
            style={{
              padding: "12px 20px",
              background: "#7aa2f7",
              color: "#1a1b26",
              border: "none",
              borderRadius: "8px",
              fontWeight: "bold",
              fontSize: "16px",
              cursor: "pointer",
            }}
          >
            Connect
          </button>
        </form>
      </div>
    );
  }

  if (view === "list") {
    return (
      <SessionList
        sessions={sessions}
        loading={loading}
        error={error}
        onSelect={openSession}
        onResume={handleResume}
        onDelete={remove}
        onCreate={handleCreate}
      />
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", position: "relative" }}>
      <Header
        title={activeSessionName}
        connected={connected}
        onBack={() => {
          setActiveSessionId(null);
          setView("list");
        }}
      />
      <div style={{ flex: 1, overflow: "hidden", position: "relative" }}>
        <TerminalView ref={terminalRef} onData={handleRawSend} onResize={handleResize} />
        <ConnectionStatus reconnecting={reconnecting} />
      </div>
      <ModifierKeys onSend={handleRawSend} />
      <InputBar onSubmit={handleSubmit} />
    </div>
  );
}
