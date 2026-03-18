import { useState, useCallback } from "react";

interface ModifierKeysProps {
  onSend: (data: Uint8Array) => void;
}

export default function ModifierKeys({ onSend }: ModifierKeysProps) {
  const [ctrlActive, setCtrlActive] = useState(false);

  const sendCtrl = useCallback(
    (char: string) => {
      const code = char.charCodeAt(0) - 64; // Ctrl+A = 0x01, Ctrl+C = 0x03, etc.
      onSend(new Uint8Array([code]));
      setCtrlActive(false);
    },
    [onSend],
  );

  const sendKey = useCallback(
    (key: string) => {
      if (ctrlActive) {
        sendCtrl(key.toUpperCase());
      } else {
        const encoder = new TextEncoder();
        onSend(encoder.encode(key));
      }
    },
    [ctrlActive, sendCtrl, onSend],
  );

  const buttonStyle = (active?: boolean): React.CSSProperties => ({
    padding: "8px 12px",
    background: active ? "#7aa2f7" : "#24283b",
    color: active ? "#1a1b26" : "#a9b1d6",
    border: "1px solid #292e42",
    borderRadius: "6px",
    fontSize: "13px",
    fontWeight: "bold",
    cursor: "pointer",
    minWidth: "40px",
    textAlign: "center",
  });

  return (
    <div
      style={{
        display: "flex",
        gap: "6px",
        padding: "6px 8px",
        background: "#16161e",
        borderTop: "1px solid #292e42",
        overflowX: "auto",
        flexShrink: 0,
      }}
    >
      <button
        type="button"
        onClick={() => onSend(new Uint8Array([0x03]))}
        style={{ ...buttonStyle(), background: "#f7768e", color: "#1a1b26" }}
      >
        ^C
      </button>
      <button
        type="button"
        onClick={() => setCtrlActive(!ctrlActive)}
        style={buttonStyle(ctrlActive)}
      >
        Ctrl
      </button>
      <button type="button" onClick={() => onSend(new Uint8Array([0x09]))} style={buttonStyle()}>
        Tab
      </button>
      <button
        type="button"
        onClick={() => onSend(new TextEncoder().encode("\x1b[A"))}
        style={buttonStyle()}
      >
        &uarr;
      </button>
      <button
        type="button"
        onClick={() => onSend(new TextEncoder().encode("\x1b[B"))}
        style={buttonStyle()}
      >
        &darr;
      </button>
      <button
        type="button"
        onClick={() => onSend(new TextEncoder().encode("\x1b[D"))}
        style={buttonStyle()}
      >
        &larr;
      </button>
      <button
        type="button"
        onClick={() => onSend(new TextEncoder().encode("\x1b[C"))}
        style={buttonStyle()}
      >
        &rarr;
      </button>
      <button type="button" onClick={() => onSend(new Uint8Array([0x04]))} style={buttonStyle()}>
        ^D
      </button>
      <button type="button" onClick={() => onSend(new Uint8Array([0x1a]))} style={buttonStyle()}>
        ^Z
      </button>
    </div>
  );
}
