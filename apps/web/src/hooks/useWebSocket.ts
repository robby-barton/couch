import { useEffect, useRef, useCallback, useState } from "react";
import {
  encodeFrame,
  decodeFrame,
  encodeResize,
  CLIENT_INPUT,
  CLIENT_RESIZE,
  CLIENT_PING,
  SERVER_OUTPUT,
  SERVER_PONG,
  SERVER_STATE,
  SERVER_SCROLLBACK,
} from "@couch/shared";

export interface UseWebSocketOptions {
  token: string;
  sessionId?: string;
  onOutput?: (data: Uint8Array) => void;
}

export interface UseWebSocketReturn {
  connected: boolean;
  reconnecting: boolean;
  sendInput: (data: Uint8Array) => void;
  sendResize: (cols: number, rows: number) => void;
  sendPing: () => void;
}

const MIN_RECONNECT_DELAY = 1000;
const MAX_RECONNECT_DELAY = 30000;
const MIN_RECONNECT_INTERVAL = 6000;

export function useWebSocket({ token, sessionId, onOutput }: UseWebSocketOptions): UseWebSocketReturn {
  const wsRef = useRef<WebSocket | null>(null);
  const onOutputRef = useRef(onOutput);
  onOutputRef.current = onOutput;

  const [connected, setConnected] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const reconnectAttempt = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastConnectTime = useRef(0);

  const connect = useCallback(() => {
    if (!token || !sessionId) return;

    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    const params = new URLSearchParams({ token, sessionId });
    const url = `${protocol}//${window.location.host}/ws?${params}`;
    const ws = new WebSocket(url);
    ws.binaryType = "arraybuffer";
    wsRef.current = ws;

    ws.onopen = () => {
      // Only update state if this is still the active WebSocket
      if (wsRef.current !== ws) return;
      setConnected(true);
      setReconnecting(false);
      reconnectAttempt.current = 0;
      lastConnectTime.current = Date.now();
    };

    ws.onclose = (event) => {
      // Only update state if this is still the active WebSocket
      if (wsRef.current !== ws) return;

      setConnected(false);
      wsRef.current = null;

      // Don't reconnect on intentional close or auth failure
      if (event.code === 4001 || event.code === 1000) return;

      // Exponential backoff with jitter
      const attempt = reconnectAttempt.current++;
      const baseDelay = Math.min(MIN_RECONNECT_DELAY * Math.pow(2, attempt), MAX_RECONNECT_DELAY);
      const jitter = baseDelay * 0.3 * Math.random();
      let delay = baseDelay + jitter;

      // Enforce minimum interval between connections
      const timeSinceLastConnect = Date.now() - lastConnectTime.current;
      if (timeSinceLastConnect < MIN_RECONNECT_INTERVAL) {
        delay = Math.max(delay, MIN_RECONNECT_INTERVAL - timeSinceLastConnect);
      }

      setReconnecting(true);
      reconnectTimer.current = setTimeout(connect, delay);
    };

    ws.onerror = () => {
      // onclose will fire after this
    };

    ws.onmessage = (event) => {
      const data = new Uint8Array(event.data as ArrayBuffer);
      const frame = decodeFrame(data);

      switch (frame.type) {
        case SERVER_OUTPUT:
        case SERVER_SCROLLBACK:
          onOutputRef.current?.(frame.payload);
          break;
        case SERVER_STATE:
          break;
        case SERVER_PONG:
          break;
      }
    };
  }, [token, sessionId]);

  useEffect(() => {
    connect();

    return () => {
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      if (wsRef.current) {
        const ws = wsRef.current;
        wsRef.current = null;
        ws.close(1000);
      }
      setConnected(false);
      setReconnecting(false);
      reconnectAttempt.current = 0;
    };
  }, [connect]);

  const sendInput = useCallback((data: Uint8Array) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(encodeFrame(CLIENT_INPUT, data));
    }
  }, []);

  const sendResize = useCallback((cols: number, rows: number) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(encodeFrame(CLIENT_RESIZE, encodeResize(cols, rows)));
    }
  }, []);

  const sendPing = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(encodeFrame(CLIENT_PING, new Uint8Array(0)));
    }
  }, []);

  return { connected, reconnecting, sendInput, sendResize, sendPing };
}
