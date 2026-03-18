import { useState, useCallback, type FormEvent, type KeyboardEvent } from "react";

interface InputBarProps {
  onSubmit: (text: string) => void;
}

export default function InputBar({ onSubmit }: InputBarProps) {
  const [value, setValue] = useState("");

  const handleSubmit = useCallback(
    (e: FormEvent) => {
      e.preventDefault();
      onSubmit(value);
      setValue("");
    },
    [value, onSubmit],
  );

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        onSubmit(value);
        setValue("");
      }
    },
    [value, onSubmit],
  );

  return (
    <div
      style={{
        display: "flex",
        gap: "8px",
        padding: "8px",
        background: "#16161e",
        borderTop: "1px solid #292e42",
        flexShrink: 0,
      }}
    >
      <form onSubmit={handleSubmit} style={{ display: "flex", flex: 1, gap: "8px" }}>
        <input
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a command..."
          autoComplete="off"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
          style={{
            flex: 1,
            padding: "10px 14px",
            background: "#1a1b26",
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
            padding: "8px 16px",
            background: "#7aa2f7",
            color: "#1a1b26",
            border: "none",
            borderRadius: "8px",
            fontWeight: "bold",
            fontSize: "16px",
            cursor: "pointer",
            flexShrink: 0,
          }}
        >
          ⏎
        </button>
      </form>
    </div>
  );
}
