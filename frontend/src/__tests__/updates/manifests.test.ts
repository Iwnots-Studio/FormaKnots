import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Update compatibility guards (ADR-006 §3, ADR-007). They fail when someone changes an identity that would
 * turn an in-place update into a "different app" (data lost / Android refuses to install), lets versions
 * drift, or loosens the updater configuration.
 */

const ROOT = join(__dirname, "..", "..", "..", "..");
const has = existsSync(join(ROOT, "apps")) && existsSync(join(ROOT, "backend"));
const read = (p: string) => readFileSync(join(ROOT, p), "utf8");
const json = (p: string) => JSON.parse(read(p)) as Record<string, unknown>;

describe.skipIf(!has)("release manifests", () => {
  const version = (json("frontend/package.json").version as string) ?? "";

  it("frontend version is a plain x.y.z (what the update check can compare)", () => {
    expect(version).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("every shipped manifest carries the same version", () => {
    const found: Record<string, string | undefined> = {
      "apps/desktop/package.json": json("apps/desktop/package.json").version as string,
      "apps/mobile/package.json": json("apps/mobile/package.json").version as string,
      "tauri.conf.json": json("apps/desktop/src-tauri/tauri.conf.json").version as string,
      "Cargo.toml": /^version\s*=\s*"([^"]+)"/m.exec(read("apps/desktop/src-tauri/Cargo.toml"))?.[1],
      "build.gradle versionName": /versionName\s+"([^"]+)"/.exec(read("apps/mobile/android/app/build.gradle"))?.[1],
      "backend pyproject": /^version\s*=\s*"([^"]+)"/m.exec(read("backend/pyproject.toml"))?.[1],
    };
    for (const [name, v] of Object.entries(found)) expect(v, name).toBe(version);
  });

  it("Android versionCode is a positive integer above the last published value (3 was v0.3.0)", () => {
    const m = /versionCode\s+(\d+)/.exec(read("apps/mobile/android/app/build.gradle"));
    expect(m).not.toBeNull();
    // Android refuses to install an APK whose versionCode is not higher, so the in-app installer needs this to grow.
    expect(Number(m![1])).toBeGreaterThanOrEqual(4);
  });

  it("app identity never changes (data and signature continuity)", () => {
    expect(json("apps/desktop/src-tauri/tauri.conf.json").identifier).toBe("id.iwnots.formaknot");
    expect(/applicationId\s+"([^"]+)"/.exec(read("apps/mobile/android/app/build.gradle"))?.[1]).toBe("id.iwnots.formaknot");
    expect(json("apps/mobile/capacitor.config.json").appId).toBe("id.iwnots.formaknot");
  });

  it("the Tauri CSP allows exactly one external host (api.github.com) and nothing broader", () => {
    const conf = json("apps/desktop/src-tauri/tauri.conf.json") as { app: { security: { csp: Record<string, string> } } };
    const csp = conf.app.security.csp;
    const connect = csp["connect-src"]!.split(/\s+/);
    expect(connect).toContain("https://api.github.com");
    const external = connect.filter((s) => /^(https?|wss?):/.test(s) && !s.startsWith("http://127.0.0.1") && s !== "http://ipc.localhost");
    expect(external).toEqual(["https://api.github.com"]);
    for (const [dir, value] of Object.entries(csp)) {
      expect(value, dir).not.toMatch(/(^|\s)(\*|https:|http:|data:\s*\*)(\s|$)/);
      if (dir !== "connect-src") expect(value, dir).not.toContain("github.com");
    }
  });

  describe("desktop updater configuration (ADR-007)", () => {
    const conf = () => json("apps/desktop/src-tauri/tauri.conf.json") as { plugins?: { updater?: Record<string, unknown> }; bundle?: Record<string, unknown> };
    const overlay = () => json("apps/desktop/src-tauri/tauri.updater.conf.json") as { plugins?: { updater?: Record<string, unknown> }; bundle?: Record<string, unknown> };

    it("the base config always carries plugins.updater with a pubkey field (a missing one aborts app start)", () => {
      const u = conf().plugins?.updater;
      expect(u).toBeDefined();
      expect(typeof u!.pubkey).toBe("string");
      // The real key only ever comes from the CI overlay, never from the base config.
      expect(u!.pubkey).toBe("");
    });

    it("downloads come only from this project's GitHub releases", () => {
      expect(conf().plugins!.updater!.endpoints).toEqual(["https://github.com/Iwnots-Studio/FormaKnots/releases/latest/download/latest.json"]);
    });

    it("the base config does not turn on updater artifacts (that needs the signing key, so only the overlay does)", () => {
      expect(conf().bundle?.createUpdaterArtifacts).toBeUndefined();
      expect(overlay().bundle?.createUpdaterArtifacts).toBe(true);
    });

    it("the overlay pins the signed version and never allows downgrades or an insecure transport", () => {
      const u = overlay().plugins!.updater!;
      expect(u.requireSignedVersion).toBe(true);
      expect(u.allowDowngrades).not.toBe(true);
      expect(JSON.stringify(u)).not.toMatch(/dangerousInsecureTransportProtocol/i);
      expect(JSON.stringify(conf().plugins)).not.toMatch(/dangerousInsecureTransportProtocol/i);
    });

    it("the updater plugin and its capability stay least-privilege: custom commands only, no JS plugin permissions", () => {
      const caps = ["apps/desktop/src-tauri/capabilities"]
        .flatMap((d) => (existsSync(join(ROOT, d)) ? readdirSync(join(ROOT, d)).map((f) => read(`${d}/${f}`)) : []))
        .join("\n");
      expect(caps).not.toMatch(/updater:/);
      const rust = read("apps/desktop/src-tauri/src/main.rs");
      expect(rust).toMatch(/app_update_support/);
      expect(rust).toMatch(/install_app_update/);
    });

    it("the release workflow only enables the updater when the signing secret exists and wires the manifest step", () => {
      const wf = read(".github/workflows/release.yml");
      expect(wf).toMatch(/enable-updater\.mjs/);
      expect(wf).toMatch(/make-updater-manifest\.mjs/);
      expect(wf).toMatch(/TAURI_SIGNING_PRIVATE_KEY/);
      expect(wf).toMatch(/TAURI_SIGNING_PRIVATE_KEY_PASSWORD/);
      // The secret is passed through env only. A warning may name it, but no echo may expand its value.
      expect(wf).not.toMatch(/echo[^\n]*(\$\{\{\s*secrets\.TAURI_SIGNING|\$\{?TAURI_SIGNING_PRIVATE_KEY)/);
      expect(wf).not.toMatch(/ACTIONS_STEP_DEBUG|set -x/);
    });
  });

  describe("Android installer (ADR-007)", () => {
    it("declares only the install permission it needs, and a FileProvider that is not exported", () => {
      const m = read("apps/mobile/android/app/src/main/AndroidManifest.xml");
      expect(m).toMatch(/android\.permission\.REQUEST_INSTALL_PACKAGES/);
      // Broad install/storage powers stay out; the legacy storage permissions that already existed are SDK-scoped.
      expect(m).not.toMatch(/MANAGE_EXTERNAL_STORAGE|REQUEST_DELETE_PACKAGES|android\.permission\.INSTALL_PACKAGES|QUERY_ALL_PACKAGES/);
      expect(m).not.toMatch(/WRITE_EXTERNAL_STORAGE"\s*\/>/); // must keep its maxSdkVersion
      expect(m).toMatch(/android:grantUriPermissions="true"/);
      expect(m).toMatch(/android:exported="false"/);
    });

    it("the APK download allowlist names this repository and nothing else", () => {
      const logic = read("apps/mobile/android/app/src/main/java/id/iwnots/formaknot/ApkUpdateLogic.java");
      expect(logic).toContain("/Iwnots-Studio/FormaKnots/releases/download/");
      expect(logic).toContain('"github.com".equals(uri.getHost())');
      expect(logic).toContain('"https".equals(uri.getScheme())');
      expect(logic).toMatch(/\.githubusercontent\.com/);
    });
  });
});
