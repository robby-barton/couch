/**
 * Binary frame protocol for WebSocket communication.
 * Each frame: 1-byte type tag + payload.
 */

// Client → Server message types
export const CLIENT_INPUT = 0x01;
export const CLIENT_RESIZE = 0x02;
export const CLIENT_PING = 0x03;

// Server → Client message types
export const SERVER_OUTPUT = 0x01;
export const SERVER_STATE = 0x02;
export const SERVER_PONG = 0x03;
export const SERVER_SCROLLBACK = 0x04;

/**
 * Create a binary frame: [type (1 byte)] [payload (N bytes)]
 */
export function encodeFrame(type: number, payload: Uint8Array): Uint8Array {
  const frame = new Uint8Array(1 + payload.length);
  frame[0] = type;
  frame.set(payload, 1);
  return frame;
}

/**
 * Decode a binary frame into type tag and payload.
 */
export function decodeFrame(data: Uint8Array): { type: number; payload: Uint8Array } {
  if (data.length < 1) {
    throw new Error("Frame too short: must be at least 1 byte");
  }
  return {
    type: data[0],
    payload: data.subarray(1),
  };
}

/**
 * Encode a RESIZE payload: cols (uint16 BE) + rows (uint16 BE) = 4 bytes
 */
export function encodeResize(cols: number, rows: number): Uint8Array {
  const buf = new Uint8Array(4);
  const view = new DataView(buf.buffer);
  view.setUint16(0, cols, false);
  view.setUint16(2, rows, false);
  return buf;
}

/**
 * Decode a RESIZE payload: cols (uint16 BE) + rows (uint16 BE)
 */
export function decodeResize(payload: Uint8Array): { cols: number; rows: number } {
  if (payload.length < 4) {
    throw new Error("RESIZE payload must be 4 bytes");
  }
  const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
  return {
    cols: view.getUint16(0, false),
    rows: view.getUint16(2, false),
  };
}

const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

/**
 * Encode a STATE message (JSON string → Uint8Array)
 */
export function encodeState(state: Record<string, unknown>): Uint8Array {
  return textEncoder.encode(JSON.stringify(state));
}

/**
 * Decode a STATE message (Uint8Array → parsed JSON)
 */
export function decodeState(payload: Uint8Array): Record<string, unknown> {
  return JSON.parse(textDecoder.decode(payload));
}
