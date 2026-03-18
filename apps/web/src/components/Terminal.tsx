import { useEffect, useRef, useCallback } from "react";
import { createTerminal, type TerminalInstance } from "../lib/terminal.js";
import "@xterm/xterm/css/xterm.css";

interface TerminalProps {
  onData?: (data: Uint8Array) => void;
  onResize?: (cols: number, rows: number) => void;
  writeData?: Uint8Array | null;
}

export default function TerminalView({ onData, onResize, writeData }: TerminalProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const instanceRef = useRef<TerminalInstance | null>(null);
  const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const handleResize = useCallback(() => {
    if (!instanceRef.current) return;
    const { fitAddon, terminal } = instanceRef.current;
    fitAddon.fit();

    // Debounce resize events (150ms)
    if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
    resizeTimerRef.current = setTimeout(() => {
      onResize?.(terminal.cols, terminal.rows);
    }, 150);
  }, [onResize]);

  useEffect(() => {
    if (!containerRef.current) return;

    const inst = createTerminal(containerRef.current);
    instanceRef.current = inst;

    const encoder = new TextEncoder();
    inst.terminal.onData((data) => {
      onData?.(encoder.encode(data));
    });

    const observer = new ResizeObserver(() => handleResize());
    observer.observe(containerRef.current);

    return () => {
      observer.disconnect();
      if (resizeTimerRef.current) clearTimeout(resizeTimerRef.current);
      inst.terminal.dispose();
      instanceRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (writeData && instanceRef.current) {
      instanceRef.current.terminal.write(writeData);
    }
  }, [writeData]);

  return (
    <div
      ref={containerRef}
      style={{ width: "100%", height: "100%", overflow: "hidden" }}
    />
  );
}
