import { IdbVaultRepository } from "../idbVaultRepository";
import { createVaultService } from "./vaultService";
import { isVaultMethod, serializeError, type VaultRequest, type VaultResponse } from "./protocol";

/**
 * Dedicated worker that owns the Vault Key. The main thread terminates this worker on lock, which
 * is the most reliable way to drop key material from memory in a browser engine.
 */

interface WorkerScope {
  onmessage: ((event: MessageEvent<VaultRequest>) => void) | null;
  postMessage(message: VaultResponse): void;
}

const scope = self as unknown as WorkerScope;
const service = createVaultService(new IdbVaultRepository());

// Requests are processed strictly in order so a lock/upsert can never interleave with an unlock.
let queue: Promise<void> = Promise.resolve();

scope.onmessage = (event) => {
  const { id, method, args } = event.data ?? {};
  queue = queue.then(async () => {
    if (typeof id !== "number" || !isVaultMethod(method) || !Array.isArray(args)) {
      scope.postMessage({ id: typeof id === "number" ? id : -1, ok: false, error: { code: "internal", message: "Malformed vault request." } });
      return;
    }
    try {
      const fn = service[method] as (...a: unknown[]) => unknown;
      const result = await fn(...args);
      scope.postMessage({ id, ok: true, result });
    } catch (err) {
      scope.postMessage({ id, ok: false, error: serializeError(err) });
    }
  });
};
