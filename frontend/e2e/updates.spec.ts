import { expect, test, type Page } from "@playwright/test";

/**
 * /updates and the launch-time prompt (ADR-006, ADR-007). The GitHub API is mocked at the network layer, so
 * these tests never reach the internet. They pin the privacy promises: web never requests; native requests at
 * most once per launch and once per 24 h; the off switch means no request at all; nothing is downloaded
 * before the user accepts.
 */

const API = "https://api.github.com/repos/Iwnots-Studio/FormaKnots/releases/latest";
const DL = (tag: string) => `https://github.com/Iwnots-Studio/FormaKnots/releases/download/${tag}`;

function release(tag: string) {
  const v = tag.replace(/^v/, "");
  const asset = (name: string, size: number) => ({ name, size, browser_download_url: `${DL(tag)}/${name}` });
  return {
    tag_name: tag,
    name: `FormaKnot ${tag}`,
    body: "## Baru\n- Fitur <b>contoh</b>\n- Perbaikan",
    draft: false,
    prerelease: false,
    published_at: "2026-12-08T01:00:00Z",
    assets: [
      asset(`FormaKnot_${v}_x64-setup.exe`, 52_000_000),
      asset(`FormaKnot_${v}_aarch64.dmg`, 60_000_000),
      asset(`FormaKnot_${v}_amd64.AppImage`, 90_000_000),
      asset("app-release.apk", 26_000_000),
      asset("app-release-unsigned.apk", 25_000_000),
      asset("SHA256SUMS.txt", 600),
    ],
  };
}

async function track(page: Page, tag: string | "fail") {
  const hits: string[] = [];
  await page.route("https://api.github.com/**", async (route) => {
    hits.push(route.request().url());
    if (tag === "fail") return route.abort("internetdisconnected");
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(release(tag)) });
  });
  return hits;
}

interface TauriOpts {
  /** localStorage seeds, applied before any page script runs. */
  storage?: Record<string, string>;
  /** Native answers for the installer commands. */
  install?: "ok" | "unsupported" | { reject: string };
}

async function asTauri(page: Page, ua?: string, opts: TauriOpts = {}) {
  await page.addInitScript(
    ({ storage, install }) => {
      const w = window as unknown as { __opened: unknown[]; __TAURI_INTERNALS__: unknown };
      w.__opened = [];
      for (const [k, v] of Object.entries(storage)) if (localStorage.getItem(k) === null) localStorage.setItem(k, v);
      w.__TAURI_INTERNALS__ = {
        invoke: async (cmd: string, args: unknown) => {
          w.__opened.push([cmd, args]);
          if (cmd === "get_worker_endpoint") return { base_url: "http://127.0.0.1:1", ipc_token: "t", ready: false };
          if (cmd === "app_update_support") return install === "unsupported" ? { supported: false, reason: "not_configured" } : { supported: true, reason: null };
          if (cmd === "app_update_progress") return { phase: "downloading", downloaded: 50, total: 100, error: null };
          if (cmd === "install_app_update") {
            if (typeof install === "object") throw install.reject;
            return new Promise(() => undefined); // the app would restart; it never resolves in the page
          }
          return undefined;
        },
      };
    },
    { storage: opts.storage ?? {}, install: opts.install ?? "ok" }
  );
  if (ua) await page.addInitScript((u) => Object.defineProperty(navigator, "userAgent", { get: () => u }), ua);
}

/** Switches the launch-time check off before the page loads (for tests about the manual button). */
const AUTO_OFF = { "fk.updates.auto": "0" };

const WIN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/126 Safari/537.36";
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __opened: Array<[string, { url?: string }]> }).__opened.filter(([c]) => c === "open_release_url"));

test.describe("Updates page", () => {
  test("web build: explains it self-updates, offers no check and never calls GitHub", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await page.goto("/updates");
    await expect(page.getByRole("heading", { name: "Versi web diperbarui otomatis" })).toBeVisible();
    await expect(page.getByRole("button", { name: /Cek pembaruan/ })).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(hits).toEqual([]);
  });

  test("desktop: no request until the button is pressed, then exactly one; shows installer and opens it", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { storage: AUTO_OFF, install: "unsupported" });
    await page.goto("/updates");
    const check = page.getByRole("button", { name: "Cek pembaruan" });
    await expect(check).toBeVisible();
    await page.waitForTimeout(700);
    expect(hits).toEqual([]);

    await check.click();
    await expect(page.getByText("Versi 9.9.9 tersedia.")).toBeVisible();
    expect(hits).toEqual([API]);

    // Release notes are inert text, markup is not interpreted.
    await expect(page.getByText("Fitur <b>contoh</b>", { exact: false })).toBeVisible();
    await expect(page.locator("pre b")).toHaveCount(0);

    // Only the Windows installer (not the dmg, apk or unsigned files) is offered as the primary download.
    const dl = page.getByRole("button", { name: /Unduh FormaKnot_9\.9\.9_x64-setup\.exe/ });
    await expect(dl).toBeVisible();
    await expect(page.getByRole("button", { name: /apk|dmg|AppImage/i })).toHaveCount(0);
    await expect(page.getByText("Buat cadangan brankas")).toBeVisible();

    await dl.click();
    expect(await opened(page)).toEqual([["open_release_url", { url: `${DL("v9.9.9")}/FormaKnot_9.9.9_x64-setup.exe` }]]);
    expect(hits).toHaveLength(1);
  });

  test("desktop: up to date when the latest tag equals the installed version", async ({ page }) => {
    await track(page, "v0.3.1");
    await asTauri(page, WIN_UA, { storage: AUTO_OFF });
    await page.goto("/updates");
    await page.getByRole("button", { name: "Cek pembaruan" }).click();
    await expect(page.getByText("Anda sudah memakai versi terbaru (0.3.1).")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Unduh/ })).toHaveCount(0);
  });

  test("desktop: offline shows an alert, keeps the app usable and allows retry", async ({ page }) => {
    const hits = await track(page, "fail");
    await asTauri(page, WIN_UA, { storage: AUTO_OFF });
    await page.goto("/updates");
    const check = page.getByRole("button", { name: "Cek pembaruan" });
    await check.click();
    await expect(page.getByRole("alert").filter({ hasText: "Tidak dapat terhubung ke GitHub" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Cek lagi" })).toBeEnabled();
    expect(hits).toHaveLength(1);
  });

  test("android: offers only the signed APK and opens it through the native bridge", async ({ page }) => {
    await track(page, "v9.9.9");
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.__opened = [];
      localStorage.setItem("fk.updates.auto", "0");
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
      w.FormaKnotAndroid = { openExternalUrl: (u: string) => ((w.__opened as string[]).push(u), true) };
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36" });
    });
    await page.goto("/updates");
    await page.getByRole("button", { name: "Cek pembaruan" }).click();
    const dl = page.getByRole("button", { name: /Unduh app-release\.apk/ });
    await expect(dl).toBeVisible();
    await expect(page.getByRole("button", { name: /unsigned/ })).toHaveCount(0);
    await dl.click();
    expect(await page.evaluate(() => (window as unknown as { __opened: string[] }).__opened)).toEqual([`${DL("v9.9.9")}/app-release.apk`]);
  });

  test("a response with a foreign download host is ignored, not offered", async ({ page }) => {
    await page.route("https://api.github.com/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ ...release("v9.9.9"), assets: [{ name: "FormaKnot_9.9.9_x64-setup.exe", size: 1, browser_download_url: "https://evil.example/x.exe" }] }),
      })
    );
    await asTauri(page, WIN_UA, { storage: AUTO_OFF });
    await page.goto("/updates");
    await page.getByRole("button", { name: "Cek pembaruan" }).click();
    await expect(page.getByText("Versi 9.9.9 tersedia.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Unduh/ })).toHaveCount(0);
    await expect(page.getByText("tidak memiliki berkas pemasang untuk perangkat Anda")).toBeVisible();
    await expect(page.getByRole("button", { name: "Buka halaman rilis" })).toBeVisible();
  });
});

const dialog = (page: Page) => page.getByRole("dialog");
const invokes = (page: Page, cmd: string) =>
  page.evaluate((c) => (window as unknown as { __opened: Array<[string, unknown]> }).__opened.filter(([n]) => n === c), cmd);

test.describe("Launch-time update prompt (ADR-007)", () => {
  test("web build never requests and never shows a dialog, even with the switch on", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await page.goto("/");
    await page.waitForTimeout(800);
    expect(hits).toEqual([]);
    await expect(dialog(page)).toHaveCount(0);
  });

  test("desktop: a newer version opens a confirmation immediately, with one request and no download yet", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await asTauri(page, WIN_UA);
    await page.goto("/");
    const d = dialog(page);
    await expect(d).toBeVisible();
    await expect(d.getByRole("heading", { name: "Versi 9.9.9 tersedia" })).toBeVisible();
    await expect(d).toHaveAttribute("aria-modal", "true");
    expect(hits).toEqual([API]);
    // Asking is not installing: nothing was started.
    expect(await invokes(page, "install_app_update")).toEqual([]);
    // Notes stay inert text.
    await expect(d.locator("pre b")).toHaveCount(0);
    // Escape postpones.
    await page.keyboard.press("Escape");
    await expect(d).toHaveCount(0);
    expect(await invokes(page, "install_app_update")).toEqual([]);
  });

  test("desktop: accepting installs exactly the offered version and shows progress then the restart notice", async ({ page }) => {
    await track(page, "v9.9.9");
    await asTauri(page, WIN_UA);
    await page.goto("/");
    const d = dialog(page);
    await d.getByRole("button", { name: "Perbarui sekarang" }).click();
    expect(await invokes(page, "install_app_update")).toEqual([["install_app_update", { expectedVersion: "9.9.9" }]]);
    await expect(d.getByRole("progressbar")).toBeVisible();
    await expect(d.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    // While installing, the dialog cannot be dismissed by accident.
    await page.keyboard.press("Escape");
    await expect(d).toBeVisible();
    await expect(d.getByRole("button", { name: "Nanti" })).toHaveCount(0);
  });

  test("desktop: a rejected signature is shown as an alert and the old app stays", async ({ page }) => {
    await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { install: { reject: "signature" } });
    await page.goto("/");
    await dialog(page).getByRole("button", { name: "Perbarui sekarang" }).click();
    await expect(dialog(page).getByRole("alert")).toContainText("Tanda tangan pembaruan tidak valid");
    await expect(dialog(page).getByRole("button", { name: "Buka halaman rilis" })).toBeVisible();
    await expect(dialog(page).getByRole("button", { name: "Coba lagi" })).toBeVisible();
  });

  test("desktop build without a signing key: falls back to the release page, never claims it can install", async ({ page }) => {
    await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { install: "unsupported" });
    await page.goto("/");
    const d = dialog(page);
    await expect(d.getByText("Pembaruan otomatis belum diaktifkan pada build ini")).toBeVisible();
    await expect(d.getByRole("button", { name: "Perbarui sekarang" })).toHaveCount(0);
    await d.getByRole("button", { name: "Buka halaman rilis" }).click();
    expect(await opened(page)).toEqual([["open_release_url", { url: "https://github.com/Iwnots-Studio/FormaKnots/releases/tag/v9.9.9" }]]);
  });

  test("desktop: up to date shows nothing, and the check is remembered", async ({ page }) => {
    const hits = await track(page, "v0.3.1");
    await asTauri(page, WIN_UA);
    await page.goto("/");
    await page.waitForTimeout(800);
    await expect(dialog(page)).toHaveCount(0);
    expect(hits).toHaveLength(1);
    expect(await page.evaluate(() => Number(localStorage.getItem("fk.updates.lastCheck")))).toBeGreaterThan(0);
  });

  test("desktop: at most one request per 24 hours, across reloads", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await asTauri(page, WIN_UA);
    await page.goto("/");
    await expect(dialog(page)).toBeVisible();
    await page.reload();
    await page.goto("/updates");
    await page.waitForTimeout(800);
    await expect(dialog(page)).toHaveCount(0);
    expect(hits).toHaveLength(1);
  });

  test("desktop: a check made 23 hours ago makes no request", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { storage: { "fk.updates.lastCheck": String(Date.now() - 23 * 3_600_000) } });
    await page.goto("/");
    await page.waitForTimeout(800);
    expect(hits).toEqual([]);
    await expect(dialog(page)).toHaveCount(0);
  });

  test("desktop: a check made 25 hours ago checks again", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { storage: { "fk.updates.lastCheck": String(Date.now() - 25 * 3_600_000) } });
    await page.goto("/");
    await expect(dialog(page)).toBeVisible();
    expect(hits).toHaveLength(1);
  });

  test("desktop: the off switch means no request at all and survives a reload", async ({ page }) => {
    const hits = await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { storage: AUTO_OFF });
    await page.goto("/updates");
    const sw = page.getByRole("switch", { name: "Periksa pembaruan saat aplikasi dibuka" });
    await expect(sw).not.toBeChecked();
    await page.waitForTimeout(800);
    expect(hits).toEqual([]);

    await sw.check();
    expect(await page.evaluate(() => localStorage.getItem("fk.updates.auto"))).toBe("1");
    await sw.uncheck();
    expect(await page.evaluate(() => localStorage.getItem("fk.updates.auto"))).toBe("0");
    await page.reload();
    await expect(page.getByRole("switch", { name: "Periksa pembaruan saat aplikasi dibuka" })).not.toBeChecked();
    await page.waitForTimeout(500);
    expect(hits).toEqual([]);
  });

  test("web build shows no switch (there is no check to turn off)", async ({ page }) => {
    await page.goto("/updates");
    await expect(page.getByRole("switch")).toHaveCount(0);
  });

  test("desktop: offline is silent and does not use up the day's check", async ({ page }) => {
    const hits = await track(page, "fail");
    await asTauri(page, WIN_UA);
    await page.goto("/");
    await page.waitForTimeout(800);
    expect(hits).toHaveLength(1);
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByRole("alert").filter({ hasText: "GitHub" })).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem("fk.updates.lastCheck"))).toBeNull();
  });

  test("android: accepting downloads through the native bridge and opens the system installer", async ({ page }) => {
    await track(page, "v9.9.9");
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      let polls = 0;
      w.__started = [];
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
      w.FormaKnotAndroid = {
        openExternalUrl: () => true,
        startApkUpdate: (u: string) => ((w.__started as string[]).push(u), true),
        getApkUpdateStatusJson: () => {
          polls += 1;
          const phase = polls < 3 ? "downloading" : polls < 4 ? "verifying" : "installing";
          return JSON.stringify({ phase, downloaded: polls * 10, total: 100, error: null });
        },
        installDownloadedApk: () => true,
      };
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36" });
    });
    await page.goto("/");
    const d = dialog(page);
    await expect(d.getByText("Android akan menampilkan layar pemasangan")).toBeVisible();
    await d.getByRole("button", { name: "Perbarui sekarang" }).click();
    await expect(d.getByText("Ikuti layar pemasangan Android")).toBeVisible({ timeout: 10_000 });
    expect(await page.evaluate(() => (window as unknown as { __started: string[] }).__started)).toEqual([`${DL("v9.9.9")}/app-release.apk`]);
    await expect(d.getByRole("button", { name: "Buka pemasang lagi" })).toBeVisible();
  });

  test("android: asks for the unknown-apps permission first and resumes afterwards", async ({ page }) => {
    await track(page, "v9.9.9");
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.__phase = "needs_permission";
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
      w.FormaKnotAndroid = {
        openExternalUrl: () => true,
        startApkUpdate: () => true,
        getApkUpdateStatusJson: () => JSON.stringify({ phase: w.__phase, downloaded: 0, total: 0, error: null }),
        installDownloadedApk: () => ((w.__phase = "installing"), true),
      };
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36" });
    });
    await page.goto("/");
    const d = dialog(page);
    await d.getByRole("button", { name: "Perbarui sekarang" }).click();
    await expect(d.getByText("Pasang aplikasi tidak dikenal")).toBeVisible();
    await d.getByRole("button", { name: "Saya sudah mengizinkan, lanjutkan" }).click();
    await expect(d.getByText("Ikuti layar pemasangan Android")).toBeVisible({ timeout: 10_000 });
  });

  test("android: a native error code is shown in words, not leaked raw", async ({ page }) => {
    await track(page, "v9.9.9");
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
      w.FormaKnotAndroid = {
        openExternalUrl: () => true,
        startApkUpdate: () => true,
        getApkUpdateStatusJson: () => JSON.stringify({ phase: "error", downloaded: 0, total: 0, error: "checksum" }),
        installDownloadedApk: () => true,
      };
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36" });
    });
    await page.goto("/");
    await dialog(page).getByRole("button", { name: "Perbarui sekarang" }).click();
    const alert = dialog(page).getByRole("alert");
    await expect(alert).toContainText("Checksum berkas tidak cocok");
    await expect(alert).not.toContainText("checksum_");
  });

  test("android without the bridge methods (older APK shell) falls back to the release page", async ({ page }) => {
    await track(page, "v9.9.9");
    await page.addInitScript(() => {
      const w = window as unknown as Record<string, unknown>;
      w.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android" };
      w.FormaKnotAndroid = { openExternalUrl: () => true };
      Object.defineProperty(navigator, "userAgent", { get: () => "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/126 Mobile Safari/537.36" });
    });
    await page.goto("/");
    await expect(dialog(page).getByRole("button", { name: "Perbarui sekarang" })).toHaveCount(0);
    await expect(dialog(page).getByRole("button", { name: "Buka halaman rilis" })).toBeVisible();
  });
});

test.describe("Updates page install button", () => {
  test("desktop: the manual check also offers in-app install of the checked version", async ({ page }) => {
    await track(page, "v9.9.9");
    await asTauri(page, WIN_UA, { storage: AUTO_OFF });
    await page.goto("/updates");
    await page.getByRole("button", { name: "Cek pembaruan" }).click();
    await page.getByRole("button", { name: "Perbarui sekarang" }).click();
    expect(await invokes(page, "install_app_update")).toEqual([["install_app_update", { expectedVersion: "9.9.9" }]]);
  });
});
