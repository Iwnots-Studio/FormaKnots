import type { TotpConfig } from "../crypto/totp";

export type ItemKind = "login" | "apiKey" | "note";
export type ApiKeyEnvironment = "dev" | "staging" | "prod";

interface BaseItem {
  id: string;
  kind: ItemKind;
  title: string;
  tags: string[];
  favorite: boolean;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LoginItem extends BaseItem {
  kind: "login";
  username: string;
  password: string;
  urls: string[];
  totp?: TotpConfig;
  passwordChangedAt: string;
}

export interface ApiKeyItem extends BaseItem {
  kind: "apiKey";
  provider: string;
  secret: string;
  keyId?: string;
  environment: ApiKeyEnvironment;
  scopes?: string[];
  project?: string;
  expiresAt?: string;
  rotateEveryDays?: number;
  lastRotatedAt?: string;
  envVarName?: string;
}

export interface SecureNoteItem extends BaseItem {
  kind: "note";
  body: string;
}

export type VaultItem = LoginItem | ApiKeyItem | SecureNoteItem;

/** Fields that never leave the worker except through an explicit getSecret() call. */
export type SecretField = "password" | "secret" | "body" | "totp" | "notes";

/** What the UI list/detail receives: no secret values, only safe hints. */
export interface ItemSummary {
  id: string;
  kind: ItemKind;
  title: string;
  subtitle: string;
  tags: string[];
  favorite: boolean;
  updatedAt: string;
  urls?: string[];
  provider?: string;
  environment?: ApiKeyEnvironment;
  /** Last 4 characters of an API key, for recognising it. */
  secretHint?: string;
  expiresAt?: string;
  rotateEveryDays?: number;
  lastRotatedAt?: string;
  passwordChangedAt?: string;
  envVarName?: string;
  project?: string;
  keyId?: string;
  scopes?: string[];
  hasTotp?: boolean;
  hasNotes?: boolean;
}

export type ItemDraft =
  | Omit<LoginItem, "id" | "createdAt" | "updatedAt" | "passwordChangedAt"> & { id?: string }
  | Omit<ApiKeyItem, "id" | "createdAt" | "updatedAt"> & { id?: string }
  | Omit<SecureNoteItem, "id" | "createdAt" | "updatedAt"> & { id?: string };
