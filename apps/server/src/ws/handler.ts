import { WebSocketServer, WebSocket } from "ws";
import type { Server } from "node:http";
import type { IncomingMessage } from "node:http";
import {
  decodeFrame,
  encodeFrame,
  decodeResize,
  CLIENT_INPUT,
  CLIENT_RESIZE,
  CLIENT_PING,
  SERVER_PONG,
} from "@couch/shared";
import { validateToken } from "../auth/token.js";
import { resizePty } from "../session/pty.js";
import type { SessionManager } from "../session/manager.js";

export function attachWebSocket(server: Server, sessionManager: SessionManager): void {
  const wss = new WebSocketServer({
    server,
    path: "/ws",
    maxPayload: 64 * 1024,
  });

  wss.on("connection", (ws: WebSocket, req: IncomingMessage) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host}`);
    const token = url.searchParams.get("token");
    const sessionId = url.searchParams.get("sessionId");

    if (!token || !validateToken(token)) {
      ws.close(4001, "Unauthorized");
      return;
    }

    if (!sessionId) {
      ws.close(4003, "Missing sessionId parameter");
      return;
    }

    const session = sessionManager.get(sessionId);
    if (!session) {
      ws.close(4004, "Session not found");
      return;
    }

    // Add client to session
    session.connectedClients.add(ws);

    // Send initial state (scrollback + session status)
    sessionManager.sendInitialState(session, ws);

    // WebSocket → PTY
    ws.on("message", (data: Buffer) => {
      try {
        const frame = decodeFrame(new Uint8Array(data));

        switch (frame.type) {
          case CLIENT_INPUT:
            if (session.pty) {
              session.pty.write(new TextDecoder().decode(frame.payload));
            }
            break;

          case CLIENT_RESIZE: {
            const { cols, rows } = decodeResize(frame.payload);
            if (session.pty) {
              resizePty(session.pty, cols, rows);
            }
            break;
          }

          case CLIENT_PING:
            ws.send(encodeFrame(SERVER_PONG, new Uint8Array(0)));
            break;
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on("close", () => {
      session.connectedClients.delete(ws);
      // Don't kill PTY on disconnect — session stays alive
    });
  });
}
