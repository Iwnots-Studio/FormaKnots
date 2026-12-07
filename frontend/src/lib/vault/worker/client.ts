"use client";

import type { VaultService } from "./vaultService";
import { VaultRpcError, type VaultMethod, type VaultResponse } from "./protocol";

type Result<M extends VaultMethod> = Awaited<ReturnType<VaultService[M]>>;

/** Main-thread handle to the vault worker. Creating it is cheap; the worker starts on first call. */
export class VaultClient {
  private worker: Worker | null = null;
  private seq = 0;
  private pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

  constructor(private readonly factory: () => Worker = defaultWorkerFactory) {}

  private ensure(): Worker {
    if (this.worker) return this.worker;
    const w = this.factory();
    w.onmessage = (event: MessageEvent<VaultResponse>) => {
      const msg = event.data;
      const p = this.pending.get(msg.id);
      if (!p) return;
      this.pending.delete(msg.id);
      if (msg.ok) p.resolve(msg.result);
      else p.reject(new VaultRpcError(msg.error.code, msg.error.message, msg.error.field, msg.error.reason, msg.error.limit));
    };
    w.onerror = () => this.failAll("The vault engine stopped unexpectedly.");
    this.worker = w;
    return w;
  }

  call<M extends VaultMethod>(method: M, ...args: Parameters<VaultService[M]>): Promise<Result<M>> {
    const worker = this.ensure();
    const id = ++this.seq;
    return new Promise<Result<M>>((resolve, reject) => {
      this.pending.set(id, { resolve: resolve as (v: unknown) => void, reject });
      worker.postMessage({ id, method, args });
    });
  }

  /** Lock = destroy the worker. Key material goes with its heap. */
  terminate(): void {
    this.worker?.terminate();
    this.worker = null;
    this.failAll("The vault was locked.");
  }

  private failAll(message: string): void {
    for (const p of this.pending.values()) p.reject(new VaultRpcError("locked", message));
    this.pending.clear();
  }
}

function defaultWorkerFactory(): Worker {
  return new Worker(new URL("./vault.worker.ts", import.meta.url), { type: "module", name: "formaknot-vault" });
}
