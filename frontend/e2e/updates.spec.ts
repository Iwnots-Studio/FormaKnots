import { expect, test, type Page } from "@playwright/test";

/**
 * /updates (ADR-006). The GitHub API is mocked at the network layer, so these tests never reach the internet.
 * They also pin the privacy promise: nothing is requested until the button is pressed.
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

async function asTauri(page: Page, ua?: string) {
  await page.addInitScript(() => {
    const w = window as unknown as { __opened: unknown[]; __TAURI_INTERNALS__: unknown };
    w.__opened = [];
    w.__TAURI_INTERNALS__ = {
      invoke: async (cmd: string, args: unknown) => {
        w.__opened.push([cmd, args]);
        return cmd === "get_worker_endpoint" ? { base_url: "http://127.0.0.1:1", ipc_token: "t", ready: false } : undefined;
      },
    };
  });
  if (ua) await page.addInitScript((u) => Object.defineProperty(navigator, "userAgent", { get: () => u }), ua);
}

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
    await asTauri(page, WIN_UA);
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
    await track(page, "v0.3.0");
    await asTauri(page, WIN_UA);
    await page.goto("/updates");
    await page.getByRole("button", { name: "Cek pembaruan" }).click();
    await expect(page.getByText("Anda sudah memakai versi terbaru (0.3.0).")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Unduh/ })).toHaveCount(0);
  });

  test("desktop: offline shows an alert, keeps the app usable and allows retry", async ({ page }) => {
    const hits = await track(page, "fail");
    await asTauri(page, WIN_UA);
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
    await asTauri(page, WIN_UA);
    await page.goto("/updates");
    await page.getByRole("button", { name: "Cek pembaruan" }).click();
    await expect(page.getByText("Versi 9.9.9 tersedia.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Unduh/ })).toHaveCount(0);
    await expect(page.getByText("tidak memiliki berkas pemasang untuk perangkat Anda")).toBeVisible();
    await expect(page.getByRole("button", { name: "Buka halaman rilis" })).toBeVisible();
  });
});
