import { describe, expect, it } from "vitest";
import { isVaultSupportedFor } from "@/lib/vault/featureFlag";

describe("vault feature flag (ADR-004: off on web)", () => {
  it("is on for native shells", () => {
    expect(isVaultSupportedFor("tauri", { nodeEnv: "production" })).toBe(true);
    expect(isVaultSupportedFor("capacitor", { nodeEnv: "production" })).toBe(true);
  });
  it("is off for web, including PWA", () => {
    expect(isVaultSupportedFor("web", { nodeEnv: "production" })).toBe(false);
  });
  it("dev flag only works in development builds", () => {
    expect(isVaultSupportedFor("web", { nodeEnv: "development", vaultDevFlag: "1" })).toBe(true);
    expect(isVaultSupportedFor("web", { nodeEnv: "production", vaultDevFlag: "1" })).toBe(false);
    expect(isVaultSupportedFor("web", { nodeEnv: "development" })).toBe(false);
  });
});
