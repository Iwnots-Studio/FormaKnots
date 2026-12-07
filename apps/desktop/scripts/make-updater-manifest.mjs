#!/usr/bin/env node
// Builds `latest.json` for the Tauri updater from the signed artifacts of a release build (ADR-007).
//
//   node make-updater-manifest.mjs --dist dist --tag v0.3.1 --repo Iwnots-Studio/FormaKnots --out release-assets/latest.json
//
// - No signed artifact found (signing key not configured): prints a warning, writes nothing, exits 0.
// - Signature whose signed version differs from the tag: exits 1 (the app would refuse that update).
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { pathToFileURL } from "node:url";

/** [platform key used by the updater, pattern of the payload file]. */
export const TARGETS = [
  ["windows-x86_64", /_x64-setup\.exe$/],
  ["darwin-aarch64", /\.app\.tar\.gz$/],
  ["linux-x86_64", /\.AppImage$/],
];

const SAFE_NAME = /^[A-Za-z0-9._-]+$/;
const REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const TAG = /^v\d+\.\d+\.\d+$/;

export function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

/** Returns the `version:` field of a minisign signature's trusted comment, or null. */
export function signedVersionOf(sigFileText) {
  let decoded;
  try {
    decoded = Buffer.from(sigFileText.trim(), "base64").toString("utf8");
  } catch {
    return null;
  }
  const line = decoded.split(/\r?\n/).find((l) => l.startsWith("trusted comment:"));
  if (!line) return null;
  const field = line
    .slice("trusted comment:".length)
    .trim()
    .split("\t")
    .find((f) => f.startsWith("version:"));
  return field ? field.slice("version:".length) : null;
}

export function buildManifest({ files, readText, tag, repo, now = new Date(), requireSignedVersion = true }) {
  const version = tag.replace(/^v/, "");
  const platforms = {};
  const missing = [];
  for (const [key, re] of TARGETS) {
    const payload = files.find((f) => re.test(basename(f)) && !/\.sig$/.test(f));
    const sig = payload && files.find((f) => f === `${payload}.sig`);
    if (!payload || !sig) {
      missing.push(key);
      continue;
    }
    // Only a release that really ships signed artifacts needs a well-formed tag and repository.
    if (!TAG.test(tag)) throw new Error(`Tag must look like v1.2.3, got "${tag}".`);
    if (!REPO.test(repo)) throw new Error(`Invalid repository "${repo}".`);
    const name = basename(payload);
    if (!SAFE_NAME.test(name)) throw new Error(`Asset name "${name}" has characters GitHub would rename.`);
    const signature = readText(sig).trim();
    if (!signature) throw new Error(`Empty signature file for ${name}.`);
    const signed = signedVersionOf(signature);
    if (requireSignedVersion && signed !== version) {
      throw new Error(
        `Signature of ${name} records version "${signed ?? "none"}", expected "${version}". ` +
          "The app (requireSignedVersion) would reject this update."
      );
    }
    platforms[key] = {
      signature,
      url: `https://github.com/${repo}/releases/download/${tag}/${name}`,
    };
  }
  if (Object.keys(platforms).length === 0) return { manifest: null, missing };
  return { manifest: { version, pub_date: now.toISOString(), platforms }, missing };
}

function arg(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : undefined;
}

function main() {
  const dist = arg("dist");
  const tag = arg("tag");
  const out = arg("out");
  const repo = arg("repo") ?? "Iwnots-Studio/FormaKnots";
  if (!dist || !tag || !out) throw new Error("Usage: --dist <dir> --tag <vX.Y.Z> --out <file> [--repo owner/name]");
  const { manifest, missing } = buildManifest({
    files: walk(dist),
    readText: (p) => readFileSync(p, "utf8"),
    tag,
    repo,
    requireSignedVersion: !process.argv.includes("--allow-unsigned-version"),
  });
  if (!manifest) {
    console.log("::warning::No signed updater artifacts found - latest.json not created. Desktop auto-update is disabled for this release.");
    return;
  }
  for (const m of missing) console.log(`::warning::No signed artifact for ${m}; those users will not be offered an in-app update.`);
  writeFileSync(out, JSON.stringify(manifest, null, 2) + "\n");
  console.log(`Wrote ${out} for ${Object.keys(manifest.platforms).join(", ")}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    main();
  } catch (e) {
    console.error(`::error::${e.message}`);
    process.exit(1);
  }
}
