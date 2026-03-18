import { useEffect, useRef, useCallback, useImperativeHandle, forwardRef } from "react";
import { createTerminal, type TerminalInstance } from "../lib/terminal.js";
import "@xterm/xterm/css/xterm.css";

export interface TerminalHandle {
  write: (data: Uint8Array) => void;
  getDimensions: () => { cols: number; rows: number } | null;
}

interface TerminalProps {
  onData?: (data: Uint8Array) => void;
  onResize?: (cols: number, rows: number) => void;
}

const TerminalView = forwardRef<TerminalHandle, TerminalProps>(
  function TerminalView({ onData, onResize }, ref) {
    const containerRef = useRef<HTMLDivElement>(null);
    const instanceRef = useRef<TerminalInstance | null>(null);
    const resizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useImperativeHandle(ref, () => ({
      write(data: Uint8Array) {
        instanceRef.current?.terminal.write(data);
      },
      getDimensions() {
        if (!instanceRef.current) return null;
        const { terminal } = instanceRef.current;
        return { cols: terminal.cols, rows: terminal.rows };
      },
    }));

    const handleResize = useCallback(() => {
      if (!instanceRef.current) return;
      const { fitAddon, terminal } = instanceRef.current;
      fitAddon.fit();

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

    return (
      <div
        ref={containerRef}
        style={{ width: "100%", height: "100%", overflow: "hidden" }}
      />
    );
  },
);

export default TerminalView;
