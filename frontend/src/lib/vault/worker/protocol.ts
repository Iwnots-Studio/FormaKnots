import { VaultCryptoError } from "../crypto/bytes";
import { VaultValidationError } from "../domain/validate";
import type { VaultService } from "./vaultService";
import { VaultStateError } from "./vaultService";

/** Typed request/response envelope between the UI and vault.worker.ts. */

export type VaultMethod = keyof VaultService;

export const VAULT_METHODS: readonly VaultMethod[] = [
  "status", "create", "unlock", "unlockWithRecovery", "resetPasswordWithRecovery", "lock", "list", "audit", "getSecret", "getItem", "getAttachment",
  "quickStatus", "enrollQuick", "unlockWithQuick", "revokeQuick", "totp", "upsert", "remove", "markRotated", "verifyPassword", "changePassword", "rotateRecovery",
  "exportBackup", "importBackup", "importCsv", "exportPlain", "destroy",
] as const;

export interface VaultRequest<M extends VaultMethod = VaultMethod> {
  id: number;
  method: M;
  args: Parameters<VaultService[M]>;
}

export type VaultErrorCode =
  | VaultCryptoError["code"]
  | VaultStateError["code"]
  | "validation"
  | "internal";

export interface SerializedVaultError {
  code: VaultErrorCode;
  message: string;
  field?: string;
  /** Validation only: structured cause + limit for localised UI text. */
  reason?: string;
  limit?: number;
}

export type VaultResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: SerializedVaultError };

export function serializeError(err: unknown): SerializedVaultError {
  if (err instanceof VaultCryptoError || err instanceof VaultStateError) {
    return { code: err.code, message: err.message };
  }
  if (err instanceof VaultValidationError) {
    return { code: "validation", message: err.message, field: err.field, reason: err.reason, limit: err.limit };
  }
  // Never echo raw internal errors: they could include fragments of user data.
  return { code: "internal", message: err instanceof Error && err.name === "Error" ? err.message : "Unexpected vault error." };
}

export class VaultRpcError extends Error {
  constructor(
    public readonly code: VaultErrorCode,
    message: string,
    public readonly field?: string,
    public readonly reason?: string,
    public readonly limit?: number,
  ) {
    super(message);
    this.name = "VaultRpcError";
  }
}

export function isVaultMethod(name: unknown): name is VaultMethod {
  return typeof name === "string" && (VAULT_METHODS as readonly string[]).includes(name);
}
