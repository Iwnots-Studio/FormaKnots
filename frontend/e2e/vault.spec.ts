import { expect, test, type Page } from "@playwright/test";

/**
 * Vault end-to-end. The vault is disabled on the web (ADR-004), so this suite needs a dev server
 * started with the dev-only flag:
 *
 *   NEXT_PUBLIC_VAULT_DEV=1 npm run dev
 *   VAULT_E2E=1 npx playwright test e2e/vault.spec.ts
 */
test.skip(!process.env.VAULT_E2E, "Set VAULT_E2E=1 and run `NEXT_PUBLIC_VAULT_DEV=1 npm run dev`.");
test.use({ permissions: ["clipboard-read", "clipboard-write"] });
test.setTimeout(180_000);

const PW = "kuda-benar-baterai-2026";
const NEW_PW = "pengganti-sandi-utama-99";
const SECRET = "CANARY-pass-7f3a-XYZ!";

async function dumpStorage(page: Page): Promise<string> {
  return page.evaluate(async () => {
    const read = (name: string) =>
      new Promise<Record<string, unknown[]> | null>((resolve) => {
        const req = indexedDB.open(name);
        req.onsuccess = async () => {
          const db = req.result;
          const out: Record<string, unknown[]> = {};
          for (const store of Array.from(db.objectStoreNames)) {
            out[store] = await new Promise((ok) => {
              const q = db.transaction(store).objectStore(store).getAll();
              q.onsuccess = () => ok(q.result);
            });
          }
          db.close();
          resolve(out);
        };
        req.onerror = () => resolve(null);
      });
    const all: Record<string, unknown> = {};
    for (const d of await indexedDB.databases()) if (d.name) all[d.name] = await read(d.name);
    return JSON.stringify({ idb: all, ls: { ...localStorage } });
  });
}

test("create, store, lock, unlock and recover the vault without leaking plaintext", async ({ page, baseURL }) => {
  const external: string[] = [];
  page.on("request", (r) => {
    const u = r.url();
    if (!u.startsWith(baseURL!) && !u.startsWith("blob:") && !u.startsWith("data:") && !u.includes("/api/v1/health")) external.push(u);
  });

  await page.goto("/vault");
  await page.evaluate(() => localStorage.setItem("formaknot_locale", "id"));
  await page.reload();
  await expect(page.getByRole("heading", { name: "Buat Brankas" })).toBeVisible();

  await page.getByLabel("Master password", { exact: true }).fill(PW);
  await page.getByLabel("Ulangi master password", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "Lanjut" }).click();
  const grid = page.locator("div.grid-cols-4.font-mono");
  await expect(grid).toBeVisible({ timeout: 60_000 });
  const groups = (await grid.locator("span").allInnerTexts()).map((g) => g.trim());
  expect(groups).toHaveLength(8);
  await page.getByLabel(/Ketik 4 karakter/).fill(groups[7]);
  await page.getByRole("button", { name: "Lanjut" }).click();
  await page.getByRole("button", { name: "Nanti saja" }).click();

  await page.getByRole("button", { name: "Tambah" }).click();
  await page.getByRole("menuitem", { name: "Login baru" }).click();
  await page.getByLabel("Judul", { exact: true }).fill("GitHub CANARYTITLE");
  await page.getByLabel("Username / email", { exact: true }).fill("canaryuser@iwnots.com");
  await page.getByLabel("Password", { exact: true }).fill(SECRET);
  await page.getByRole("button", { name: "Simpan" }).click();
  await expect(page.getByRole("heading", { name: "GitHub CANARYTITLE" })).toBeVisible();
  expect(await page.content()).not.toContain(SECRET);

  await page.getByRole("button", { name: "Salin Password" }).click();
  await expect(page.getByText(/clipboard dihapus dalam/).first()).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(SECRET);

  const dump = await dumpStorage(page);
  expect(dump).not.toContain("CANARY");
  expect(dump).not.toContain("canaryuser");
  expect(dump).toContain('"formaknot_vault"');

  await page.getByRole("button", { name: "Kunci", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Buka Brankas" })).toBeVisible();
  expect(await page.content()).not.toContain("CANARY");

  // Forgot password: Recovery Key + new password, applied atomically.
  await page.getByRole("button", { name: "Pakai Recovery Key" }).click();
  await page.getByLabel("Recovery Key", { exact: true }).fill(groups.join(" ").toLowerCase());
  await page.getByLabel("Master password baru", { exact: true }).fill(NEW_PW);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await expect(page.getByRole("button", { name: "Tambah" })).toBeVisible({ timeout: 60_000 });
  await page.getByRole("button", { name: "Kunci", exact: true }).click();

  await page.getByLabel("Master password", { exact: true }).fill(PW);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await expect(page.locator("p[role=alert]")).toHaveText("Master password salah.", { timeout: 30_000 });
  await page.getByLabel("Master password", { exact: true }).fill(NEW_PW);
  await page.getByRole("button", { name: "Buka", exact: true }).click();
  await expect(page.getByRole("heading", { name: "GitHub CANARYTITLE" }).or(page.getByText("GitHub CANARYTITLE"))).toBeVisible({ timeout: 30_000 });

  await page.goto("/");
  await page.goto("/vault");
  await expect(page.getByRole("heading", { name: "Buka Brankas" })).toBeVisible();

  expect(external).toEqual([]);
});
