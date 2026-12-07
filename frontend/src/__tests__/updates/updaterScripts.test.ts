import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

/** CI scripts of the desktop updater (ADR-007). Loaded by file URL so the TypeScript build never type-checks them. */

const ROOT = join(__dirname, "..", "..", "..", "..");
const SCRIPTS = join(ROOT, "apps", "desktop", "scripts");
const has = existsSync(join(SCRIPTS, "enable-updater.mjs"));

type Json = Record<string, unknown>;
interface EnableMod {
  isRealPublicKey(k: unknown): boolean;
  mergeConfig(a: Json, b: Json): Json;
  buildUpdaterConfig(a: Json, b: Json): Json;
}
interface ManifestMod {
  signedVersionOf(sig: string): string | null;
  buildManifest(o: {
    files: string[];
    readText: (p: string) => string;
    tag: string;
    repo: string;
    now?: Date;
    requireSignedVersion?: boolean;
  }): { manifest: { version: string; pub_date: string; platforms: Record<string, { signature: string; url: string }> } | null; missing: string[] };
}
const load = <T>(file: string) => import(/* @vite-ignore */ pathToFileURL(join(SCRIPTS, file)).href) as Promise<T>;

/** What `tauri signer sign` writes: base64 of a minisign file whose trusted comment may carry `version:`. */
function sigFile(version: string | null) {
  const trusted = `trusted comment: timestamp:1700000000\tfile:payload${version ? `\tversion:${version}` : ""}`;
  const text = ["untrusted comment: signature from tauri secret key", "RWQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==", trusted, "AAAA"].join("\n");
  return Buffer.from(text, "utf8").toString("base64");
}

const PUB = "dW50cnVzdGVkIGNvbW1lbnQ6IG1pbmlzaWduIHB1YmxpYyBrZXk6IDEyMzQ1Njc4OUFCQ0RFRgpSV1FBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFB";

describe.skipIf(!has)("enable-updater.mjs", () => {
  const base = { productName: "FormaKnot", plugins: { updater: { endpoints: ["https://example.invalid/latest.json"], pubkey: "", windows: { installMode: "passive" } } } };
  const overlay = { bundle: { createUpdaterArtifacts: true }, plugins: { updater: { pubkey: PUB, requireSignedVersion: true } } };

  it("accepts only a real-looking public key", async () => {
    const m = await load<EnableMod>("enable-updater.mjs");
    expect(m.isRealPublicKey(PUB)).toBe(true);
    for (const bad of ["", "REPLACE_WITH_PUBLIC_KEY", `REPLACE${PUB}`, "short", PUB + "!", null, undefined, 12]) expect(m.isRealPublicKey(bad), String(bad)).toBe(false);
  });

  it("merges the overlay deeply without mutating the inputs", async () => {
    const m = await load<EnableMod>("enable-updater.mjs");
    const b = structuredClone(base);
    const o = structuredClone(overlay);
    const out = m.buildUpdaterConfig(b, o) as typeof base & { bundle: Json };
    expect(out.plugins.updater).toMatchObject({ pubkey: PUB, requireSignedVersion: true, windows: { installMode: "passive" } });
    expect(out.plugins.updater.endpoints).toEqual(base.plugins.updater.endpoints);
    expect(out.bundle.createUpdaterArtifacts).toBe(true);
    expect(b).toEqual(base);
    expect(o).toEqual(overlay);
  });

  it("refuses the placeholder key, a missing artifacts flag and missing endpoints", async () => {
    const m = await load<EnableMod>("enable-updater.mjs");
    expect(() => m.buildUpdaterConfig(base, { ...overlay, plugins: { updater: { pubkey: "REPLACE_WITH_PUBLIC_KEY" } } })).toThrow(/placeholder/);
    expect(() => m.buildUpdaterConfig(base, { plugins: { updater: { pubkey: PUB } } })).toThrow(/createUpdaterArtifacts/);
    expect(() => m.buildUpdaterConfig({ plugins: { updater: { pubkey: "" } } }, overlay)).toThrow(/endpoints/);
  });

  it("the committed overlay is still the placeholder until the maintainer pastes the public key (CLI exits 1)", () => {
    const overlayFile = JSON.parse(readFileSync(join(ROOT, "apps", "desktop", "src-tauri", "tauri.updater.conf.json"), "utf8")) as { plugins: { updater: { pubkey: string } } };
    if (!/replace/i.test(overlayFile.plugins.updater.pubkey)) return; // a real key was committed: nothing to assert here
    const r = spawnSync(process.execPath, [join(SCRIPTS, "enable-updater.mjs"), "--check"], { encoding: "utf8" });
    expect(r.status).toBe(1);
    expect(r.stderr).toContain("::error::");
  });
});

describe.skipIf(!has)("make-updater-manifest.mjs", () => {
  const REPO = "Iwnots-Studio/FormaKnots";
  const files = [
    "dist/FormaKnot_0.3.1_x64-setup.exe",
    "dist/FormaKnot_0.3.1_x64-setup.exe.sig",
    "dist/FormaKnot.app.tar.gz",
    "dist/FormaKnot.app.tar.gz.sig",
    "dist/FormaKnot_0.3.1_amd64.AppImage",
    "dist/FormaKnot_0.3.1_amd64.AppImage.sig",
    "dist/FormaKnot_0.3.1_amd64.deb",
  ];
  const readOk = () => sigFile("0.3.1");

  it("reads the signed version from the trusted comment", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    expect(m.signedVersionOf(sigFile("0.3.1"))).toBe("0.3.1");
    expect(m.signedVersionOf(sigFile(null))).toBeNull();
    expect(m.signedVersionOf("not base64 at all !!")).toBeNull();
    expect(m.signedVersionOf("")).toBeNull();
  });

  it("builds a manifest for the signed targets with release-download URLs built from tag and file name", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    const now = new Date("2026-12-07T10:00:00Z");
    const { manifest, missing } = m.buildManifest({ files, readText: readOk, tag: "v0.3.1", repo: REPO, now });
    expect(missing).toEqual([]);
    expect(manifest).toEqual({
      version: "0.3.1",
      pub_date: "2026-12-07T10:00:00.000Z",
      platforms: {
        "windows-x86_64": { signature: sigFile("0.3.1"), url: `https://github.com/${REPO}/releases/download/v0.3.1/FormaKnot_0.3.1_x64-setup.exe` },
        "darwin-aarch64": { signature: sigFile("0.3.1"), url: `https://github.com/${REPO}/releases/download/v0.3.1/FormaKnot.app.tar.gz` },
        "linux-x86_64": { signature: sigFile("0.3.1"), url: `https://github.com/${REPO}/releases/download/v0.3.1/FormaKnot_0.3.1_amd64.AppImage` },
      },
    });
  });

  it("a payload without its .sig is skipped and reported, not guessed", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    const partial = files.filter((f) => !f.endsWith("AppImage.sig"));
    const { manifest, missing } = m.buildManifest({ files: partial, readText: readOk, tag: "v0.3.1", repo: REPO });
    expect(missing).toEqual(["linux-x86_64"]);
    expect(Object.keys(manifest!.platforms)).toEqual(["windows-x86_64", "darwin-aarch64"]);
  });

  it("no signed artifacts at all means no manifest (signing key not configured), even with an odd tag", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    const r = m.buildManifest({ files: ["dist/a.deb", "dist/b.msi"], readText: readOk, tag: "nightly", repo: "x" });
    expect(r.manifest).toBeNull();
    expect(r.missing).toHaveLength(3);
  });

  it("fails when a signature was made for another version than the tag (the app would reject it)", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    expect(() => m.buildManifest({ files, readText: () => sigFile("0.3.0"), tag: "v0.3.1", repo: REPO })).toThrow(/expected "0\.3\.1"/);
    expect(() => m.buildManifest({ files, readText: () => sigFile(null), tag: "v0.3.1", repo: REPO })).toThrow(/none/);
  });

  it("the unsigned-version escape hatch skips only that check", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    const r = m.buildManifest({ files, readText: () => sigFile(null), tag: "v0.3.1", repo: REPO, requireSignedVersion: false });
    expect(Object.keys(r.manifest!.platforms)).toHaveLength(3);
  });

  it("rejects a malformed tag, repo, empty signature or unsafe asset name once an artifact exists", async () => {
    const m = await load<ManifestMod>("make-updater-manifest.mjs");
    expect(() => m.buildManifest({ files, readText: readOk, tag: "0.3.1", repo: REPO })).toThrow(/Tag/);
    expect(() => m.buildManifest({ files, readText: readOk, tag: "v0.3.1", repo: "a/b/c" })).toThrow(/repository/);
    expect(() => m.buildManifest({ files, readText: () => "  \n", tag: "v0.3.1", repo: REPO })).toThrow(/Empty signature/);
    const odd = ["dist/Forma Knot_x64-setup.exe", "dist/Forma Knot_x64-setup.exe.sig"];
    expect(() => m.buildManifest({ files: odd, readText: readOk, tag: "v0.3.1", repo: REPO })).toThrow(/characters/);
  });

  it("CLI: writes latest.json for signed artifacts, writes nothing and exits 0 without them", () => {
    const dir = mkdtempSync(join(tmpdir(), "fk-manifest-"));
    const dist = join(dir, "dist");
    mkdirSync(dist);
    writeFileSync(join(dist, "FormaKnot_0.3.1_x64-setup.exe"), "x");
    writeFileSync(join(dist, "FormaKnot_0.3.1_x64-setup.exe.sig"), sigFile("0.3.1"));
    const out = join(dir, "latest.json");
    const run = (d: string, o: string) => spawnSync(process.execPath, [join(SCRIPTS, "make-updater-manifest.mjs"), "--dist", d, "--tag", "v0.3.1", "--repo", REPO, "--out", o], { encoding: "utf8" });

    const ok = run(dist, out);
    expect(ok.status).toBe(0);
    const written = JSON.parse(readFileSync(out, "utf8")) as { version: string; platforms: Record<string, unknown> };
    expect(written.version).toBe("0.3.1");
    expect(Object.keys(written.platforms)).toEqual(["windows-x86_64"]);

    const empty = join(dir, "empty");
    mkdirSync(empty);
    const none = run(empty, join(dir, "none.json"));
    expect(none.status).toBe(0);
    expect(none.stdout).toContain("::warning::");
    expect(existsSync(join(dir, "none.json"))).toBe(false);
  });
});
