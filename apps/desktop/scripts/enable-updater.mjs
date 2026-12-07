#!/usr/bin/env node
// Turns on signed auto-update artifacts for a release build (ADR-007).
//
// Merges `src-tauri/tauri.updater.conf.json` (committed, holds the PUBLIC key) into
// `src-tauri/tauri.conf.json` in the CI workspace only. It refuses to run while the public key is
// still the placeholder, so a release can never ship an updater that cannot verify anything.
//
//   node apps/desktop/scripts/enable-updater.mjs            # merge in place (CI)
//   node apps/desktop/scripts/enable-updater.mjs --check     # validate only
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const confDir = join(here, "..", "src-tauri");

/** Same rule as `pubkey_configured` in src-tauri/src/app_update.rs. */
export function isRealPublicKey(key) {
  const k = String(key ?? "").trim();
  return k.length >= 40 && !/replace/i.test(k) && /^[A-Za-z0-9+/=\r\n]+$/.test(k);
}

function isPlainObject(v) {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}

/** JSON-merge-patch style deep merge: objects merge, everything else is replaced. Inputs are not mutated. */
export function mergeConfig(base, overlay) {
  const out = { ...base };
  for (const [k, v] of Object.entries(overlay)) {
    out[k] = isPlainObject(v) && isPlainObject(out[k]) ? mergeConfig(out[k], v) : v;
  }
  return out;
}

export function buildUpdaterConfig(base, overlay) {
  const merged = mergeConfig(base, overlay);
  const key = merged?.plugins?.updater?.pubkey;
  if (!isRealPublicKey(key)) {
    throw new Error(
      "plugins.updater.pubkey in src-tauri/tauri.updater.conf.json is still the placeholder. " +
        "Run `npx tauri signer generate`, paste the PUBLIC key there, and store the private key as the " +
        "TAURI_SIGNING_PRIVATE_KEY secret."
    );
  }
  if (merged?.bundle?.createUpdaterArtifacts !== true) {
    throw new Error("bundle.createUpdaterArtifacts must be true in the updater overlay.");
  }
  if (!Array.isArray(merged?.plugins?.updater?.endpoints) || merged.plugins.updater.endpoints.length === 0) {
    throw new Error("plugins.updater.endpoints is missing.");
  }
  return merged;
}

function main() {
  const confPath = join(confDir, "tauri.conf.json");
  const base = JSON.parse(readFileSync(confPath, "utf8"));
  const overlay = JSON.parse(readFileSync(join(confDir, "tauri.updater.conf.json"), "utf8"));
  const merged = buildUpdaterConfig(base, overlay);
  if (process.argv.includes("--check")) {
    console.log("Updater configuration is valid.");
    return;
  }
  writeFileSync(confPath, JSON.stringify(merged, null, 2) + "\n");
  console.log("Updater artifacts enabled in tauri.conf.json (workspace copy).");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(`::error::${e.message}`);
    process.exit(1);
  }
}
