import type { Transport } from "./types";

/** In-memory transport pair for tests. */
export function memoryPipe(): [Transport, Transport] {
  const make = () => {
    const queue: Uint8Array[] = [];
    let waiter: ((v: Uint8Array | null) => void) | null = null;
    let closed = false;
    return {
      push(f: Uint8Array) {
        if (waiter) {
          const w = waiter;
          waiter = null;
          w(f);
        } else queue.push(f);
      },
      end() {
        closed = true;
        waiter?.(null);
        waiter = null;
      },
      pull(): Promise<Uint8Array | null> {
        if (queue.length) return Promise.resolve(queue.shift()!);
        if (closed) return Promise.resolve(null);
        return new Promise((r) => (waiter = r));
      },
    };
  };
  const a = make();
  const b = make();
  return [
    { send: async (f) => b.push(f.slice()), recv: () => a.pull(), close: () => { a.end(); b.end(); } },
    { send: async (f) => a.push(f.slice()), recv: () => b.pull(), close: () => { a.end(); b.end(); } },
  ];
}
