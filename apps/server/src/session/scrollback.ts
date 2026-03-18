import { deflateSync, inflateSync } from "node:zlib";

const DEFAULT_CAPACITY = 100 * 1024; // 100KB

export class ScrollbackRingBuffer {
  private buf: Uint8Array;
  private head = 0;
  private full = false;

  constructor(private capacity = DEFAULT_CAPACITY) {
    this.buf = new Uint8Array(capacity);
  }

  write(data: Uint8Array): void {
    for (let i = 0; i < data.length; i++) {
      this.buf[this.head] = data[i];
      this.head = (this.head + 1) % this.capacity;
      if (this.head === 0 && i < data.length - 1) {
        this.full = true;
      }
    }
    // If we've written at least capacity bytes total, mark as full
    if (!this.full && data.length >= this.capacity) {
      this.full = true;
    }
  }

  /** Return contents in write order */
  toBuffer(): Buffer {
    if (!this.full) {
      return Buffer.from(this.buf.subarray(0, this.head));
    }
    // Ring has wrapped: [head..capacity] + [0..head]
    const result = new Uint8Array(this.capacity);
    const tailLen = this.capacity - this.head;
    result.set(this.buf.subarray(this.head, this.capacity), 0);
    result.set(this.buf.subarray(0, this.head), tailLen);
    return Buffer.from(result);
  }

  toCompressed(): Buffer {
    return deflateSync(this.toBuffer());
  }

  static fromCompressed(data: Buffer, capacity = DEFAULT_CAPACITY): ScrollbackRingBuffer {
    const decompressed = inflateSync(data);
    const ring = new ScrollbackRingBuffer(capacity);
    ring.write(new Uint8Array(decompressed));
    return ring;
  }

  get size(): number {
    return this.full ? this.capacity : this.head;
  }

  clear(): void {
    this.head = 0;
    this.full = false;
  }
}
