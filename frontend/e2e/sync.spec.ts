import { chromium, expect, test, type Page } from "@playwright/test";

/**
 * Device sync end-to-end over a real WebRTC DataChannel between two isolated browser contexts (separate
 * IndexedDB / localStorage), using the paste-a-code path (no camera).
 *
 *   NEXT_PUBLIC_VAULT_DEV=1 npm run dev
 *   SYNC_E2E=1 npx playwright test e2e/sync.spec.ts
 *
 * Chrome hides local addresses behind mDNS names unless the camera is open; the fake camera below mimics a
 * granted permission, which is exactly what the app relies on during pairing.
 */
test.skip(!process.env.SYNC_E2E, "Set SYNC_E2E=1 and run `NEXT_PUBLIC_VAULT_DEV=1 npm run dev`.");
test.setTimeout(120_000);

const BASE = process.env.PLAYWRIGHT_BASE_URL || "http://127.0.0.1:3000";

async function seedReminder(page: Page, id: string, title: string, updatedAt: string) {
  await page.evaluate(
    ({ id, title, updatedAt }) =>
      new Promise<void>((resolve, reject) => {
        const req = indexedDB.open("formaknot_reminders", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("reminders", { keyPath: "id" });
        req.onsuccess = () => {
          const tx = req.result.transaction("reminders", "readwrite");
          tx.objectStore("reminders").put({
            id, title, dueAt: "2027-01-01T08:00:00.000Z", createdAt: updatedAt, updatedAt,
            priority: "normal", state: "active", source: "manual",
          });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        };
        req.onerror = () => reject(req.error);
      }),
    { id, title, updatedAt }
  );
}

async function readReminderTitles(page: Page): Promise<string[]> {
  return page.evaluate(
    () =>
      new Promise<string[]>((resolve) => {
        const req = indexedDB.open("formaknot_reminders", 1);
        req.onupgradeneeded = () => req.result.createObjectStore("reminders", { keyPath: "id" });
        req.onsuccess = () => {
          const q = req.result.transaction("reminders").objectStore("reminders").getAll();
          q.onsuccess = () => resolve((q.result as Array<{ title: string }>).map((r) => r.title).sort());
        };
      })
  );
}

test("two devices pair by text code, confirm the check number, and merge reminders + presets", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--no-sandbox"],
  });
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const A = await ctxA.newPage();
  const B = await ctxB.newPage();
  const errors: string[] = [];
  for (const p of [A, B]) p.on("pageerror", (e) => errors.push(e.message));

  await Promise.all([A.goto(`${BASE}/sync`), B.goto(`${BASE}/sync`)]);
  await Promise.all([seedReminder(A, "a-only-0001", "Bayar listrik", "2026-12-01T08:00:00.000Z"), seedReminder(B, "b-only-0001", "Servis motor", "2026-12-02T08:00:00.000Z")]);
  await A.evaluate(() =>
    localStorage.setItem(
      "formaknot_custom_presets_v1",
      JSON.stringify([{ id: "p-a-1", toolSlug: "image-compress", name: "Preset dari A", settings: { quality: 70 }, createdAt: "2026-12-03T08:00:00.000Z" }])
    )
  );

  // Host (A) shows code 1.
  await A.getByRole("button", { name: /Tampilkan kode|Show a code/i }).click();
  const offer = await A.locator("textarea[readonly]").inputValue();
  expect(offer.startsWith("FK5.")).toBe(true);
  // Real Chromium accepts the derived ICE credentials, so they are not in the code: ~80-100 characters
  // (first compact generation ~170, original deflated SDP ~600). A browser that refuses them would land near 125.
  expect(offer.length).toBeLessThan(110);

  // Joiner (B) pastes code 1 and gets code 2.
  await B.getByRole("button", { name: /Pindai kode|Scan a code/i }).click();
  await B.getByPlaceholder(/FK5/).fill(offer);
  await B.getByRole("button", { name: /Pakai kode|Use this code/i }).click();
  await expect(B.locator("textarea[readonly]")).toBeVisible({ timeout: 20_000 });
  const answer = await B.locator("textarea[readonly]").inputValue();
  expect(answer.startsWith("FK6.")).toBe(true);
  expect(answer.length).toBeLessThan(100);

  // Host pastes code 2.
  await A.getByPlaceholder(/FK5/).fill(answer);
  await A.getByRole("button", { name: /Pakai kode|Use this code/i }).click();

  // Both show the same 6-digit check number.
  const num = (p: Page) => p.locator("p.font-mono.text-4xl");
  await expect(num(A)).toBeVisible({ timeout: 40_000 });
  await expect(num(B)).toBeVisible({ timeout: 40_000 });
  const codeA = (await num(A).innerText()).trim();
  expect(codeA).toMatch(/^\d{6}$/);
  expect((await num(B).innerText()).trim()).toBe(codeA);

  await Promise.all([
    A.getByRole("button", { name: /Sama, mulai|They match/i }).click(),
    B.getByRole("button", { name: /Sama, mulai|They match/i }).click(),
  ]);
  await expect(A.getByText(/Sinkronisasi selesai|Sync finished/i)).toBeVisible({ timeout: 40_000 });
  await expect(B.getByText(/Sinkronisasi selesai|Sync finished/i)).toBeVisible({ timeout: 40_000 });

  expect(await readReminderTitles(A)).toEqual(["Bayar listrik", "Servis motor"]);
  expect(await readReminderTitles(B)).toEqual(["Bayar listrik", "Servis motor"]);
  const presetsB = await B.evaluate(() => localStorage.getItem("formaknot_custom_presets_v1"));
  expect(presetsB).toContain("Preset dari A");
  expect(errors).toEqual([]);
  await browser.close();
});

test("a code from a different pairing is refused", async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--no-sandbox"] });
  const page = await (await browser.newContext()).newPage();
  await page.goto(`${BASE}/sync`);
  await page.getByRole("button", { name: /Pindai kode|Scan a code/i }).click();
  await page.getByPlaceholder(/FK5/).fill("FK5.bukan-kode-asli");
  await page.getByRole("button", { name: /Pakai kode|Use this code/i }).click();
  await expect(page.getByText(/Kode tidak valid|invalid or not from FormaKnot/i)).toBeVisible();
  await browser.close();
});

test("the first device needs no camera, and the camera (with a picker) is only started on request", async () => {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream=device-count=2", "--no-sandbox"],
  });
  const page = await (await browser.newContext()).newPage();
  await page.addInitScript(() => {
    const w = window as unknown as { __gum: number };
    w.__gum = 0;
    const md = navigator.mediaDevices;
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = (c) => {
      w.__gum += 1;
      return orig(c);
    };
  });
  const gum = () => page.evaluate(() => (window as unknown as { __gum: number }).__gum);

  await page.goto(`${BASE}/sync`);
  await page.getByRole("button", { name: /Tampilkan kode|Show a code/i }).click();
  await expect(page.locator("textarea[readonly]")).toBeVisible({ timeout: 20_000 });
  // Showing the QR must not touch the camera, and the code must stay valid well past the old 30 s.
  expect(await gum()).toBe(0);
  await expect(page.getByText(/berlaku sekitar 30 menit|valid for about 30 minutes/i)).toBeVisible();

  // Camera on demand; with two cameras a picker appears and switching keeps scanning.
  await page.getByRole("button", { name: /Nyalakan kamera|Turn on the camera/i }).click();
  await expect(page.locator("video")).toBeVisible({ timeout: 10_000 });
  expect(await gum()).toBe(1);
  const picker = page.getByRole("combobox");
  await expect(picker).toBeVisible();
  const options = await picker.locator("option").count();
  expect(options).toBeGreaterThanOrEqual(2);
  const current = await picker.inputValue();
  const other = await picker.locator("option").evaluateAll((els, cur) => (els as HTMLOptionElement[]).map((o) => o.value).find((v) => v !== cur), current);
  await picker.selectOption(other!);
  await expect.poll(gum).toBe(2);
  await expect(page.locator("video")).toBeVisible();
  await expect(picker).toHaveValue(other!);
  await browser.close();
});
