import "fake-indexeddb/auto";
import { describe, expect, it } from "vitest";
import { openDB } from "idb";
import { IdbVaultRepository } from "@/lib/vault/idbVaultRepository";
import { createVaultService } from "@/lib/vault/worker/vaultService";
import { randomBytes, toB64, fromB64, utf8 } from "@/lib/vault/crypto/bytes";
import {
  MAX_ATTACHMENTS_PER_ITEM,
  MAX_FILE_BYTES,
  MAX_IMAGE_BYTES,
  isImageAttachment,
  mergeAttachmentRefs,
  sanitizeAttachmentName,
  sanitizeFileMime,
  sniffImageMime,
} from "@/lib/vault/domain/attachments";

const PW = "correct horse battery";
const MARKER = "PLAINTEXT-IMAGE-MARKER-7f3a";
let n = 0;

function setup() {
  const dbName = `vault_att_${++n}`;
  const repo = new IdbVaultRepository(dbName);
  const svc = createVaultService(repo, {
    now: () => new Date("2026-12-08T08:00:00Z"),
    kdf: () => ({ alg: "argon2id", m: 19_456, t: 2, p: 1, salt: toB64(randomBytes(16)) }),
  });
  return { svc, repo, dbName };
}

function png(extra = MARKER): Uint8Array {
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...utf8(extra)]);
}

async function dumpDb(dbName: string): Promise<string> {
  const db = await openDB(dbName);
  const out: Record<string, unknown[]> = {};
  for (const store of Array.from(db.objectStoreNames)) out[store] = await db.getAll(store);
  db.close();
  return JSON.stringify(out);
}

const note = (title: string) => ({ kind: "note" as const, title, body: "b", tags: [] as string[], favorite: false });
const image = (title: string) => ({ kind: "image" as const, title, tags: [] as string[], favorite: false });
const doc = (title: string) => ({ kind: "file" as const, title, tags: [] as string[], favorite: false });
const PDF = utf8(`%PDF-1.7 ${MARKER} %%EOF`);

describe("image sniffing", () => {
  const head = (...b: number[]) => new Uint8Array([...b, ...new Array(12).fill(0)]);
  it("recognises the supported formats by magic bytes", () => {
    expect(sniffImageMime(png())).toBe("image/png");
    expect(sniffImageMime(head(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffImageMime(utf8("GIF89a......"))).toBe("image/gif");
    expect(sniffImageMime(utf8("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageMime(utf8("\0\0\0\x1cftypavif\0\0"))).toBe("image/avif");
    expect(sniffImageMime(utf8("BM\0\0\0\0\0\0"))).toBe("image/bmp");
  });

  it("rejects SVG, HEIC and arbitrary bytes even when they claim to be images", () => {
    expect(sniffImageMime(utf8('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'))).toBeNull();
    expect(sniffImageMime(utf8("\0\0\0\x18ftypheic\0\0"))).toBeNull();
    expect(sniffImageMime(new Uint8Array([1, 2, 3]))).toBeNull();
  });

  it("strips paths and control characters from names", () => {
    expect(sanitizeAttachmentName("C:\\Users\\me\\ktp.jpg")).toBe("ktp.jpg");
    expect(sanitizeAttachmentName("../../a\u0000b.png")).toBe("ab.png");
    expect(sanitizeAttachmentName("")).toBe("file");
  });

  it("keeps a sane file type, but never lets a non-image claim a renderable image type", () => {
    expect(sanitizeFileMime("application/pdf")).toBe("application/pdf");
    expect(sanitizeFileMime("Application/VND.openxmlformats-officedocument.wordprocessingml.document"))
      .toBe("application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    expect(sanitizeFileMime("image/png")).toBe("application/octet-stream");
    expect(sanitizeFileMime("text/html; charset=utf-8")).toBe("application/octet-stream");
    expect(sanitizeFileMime("")).toBe("application/octet-stream");
    expect(isImageAttachment({ mime: "image/svg+xml" })).toBe(false);
    expect(isImageAttachment({ mime: "image/png" })).toBe(true);
  });

  it("keeps every previous ref when the draft has no attachments field, and never invents refs", () => {
    const prev = [{ id: "att_a", name: "a", mime: "image/png", size: 1, addedAt: "x" }];
    expect(mergeAttachmentRefs(undefined, prev, [])).toEqual(prev);
    expect(mergeAttachmentRefs([], prev, [])).toEqual([]);
    expect(mergeAttachmentRefs([{ id: "att_forged" }], prev, [])).toEqual([]);
  });
});

describe("vault image attachments", () => {
  it("stores images encrypted, exposes only metadata in lists, and decrypts on request", async () => {
    const { svc, dbName } = setup();
    await svc.create(PW);
    const s = await svc.upsert(note("Passport"), [{ name: "scan.png", bytes: png(), width: 800, height: 600 }]);
    expect(s.attachments).toHaveLength(1);
    expect(s.attachments![0]).toMatchObject({ name: "scan.png", mime: "image/png", width: 800, height: 600 });
    expect(JSON.stringify(svc.list())).not.toContain(toB64(png()));

    const raw = await dumpDb(dbName);
    expect(raw).not.toContain(MARKER);
    expect(raw).not.toContain(toB64(utf8(MARKER)));

    const got = await svc.getAttachment(s.attachments![0].id);
    expect(got.mime).toBe("image/png");
    expect(Array.from(got.bytes)).toEqual(Array.from(png()));
  });

  it("survives lock/unlock without decrypting images up front", async () => {
    const { svc, repo } = setup();
    await svc.create(PW);
    const s = await svc.upsert(image("ID card"), [{ name: "front.png", bytes: png() }]);
    svc.lock();
    const items = await repo.listItemRecords();
    expect(items.map((r) => r.id)).toEqual([s.id]);
    expect((await repo.listRecords()).length).toBe(2);
    const unlocked = await svc.unlock(PW);
    expect(unlocked.corruptIds).toEqual([]);
    expect(unlocked.summaries).toHaveLength(1);
    expect((await svc.getAttachment(s.attachments![0].id)).bytes.length).toBe(png().length);
  });

  it("an image item needs at least one image", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await expect(svc.upsert(image("Empty"))).rejects.toMatchObject({ field: "attachments", reason: "required" });
  });

  it("rejects oversized, empty, non-image-in-image-item and too many attachments", async () => {
    const { svc } = setup();
    await svc.create(PW);
    const big = new Uint8Array(MAX_IMAGE_BYTES + 1);
    big.set(png().subarray(0, 8));
    await expect(svc.upsert(note("Big"), [{ name: "big.png", bytes: big }])).rejects.toMatchObject({ reason: "too_large", limit: MAX_IMAGE_BYTES });
    const hugeDoc = new Uint8Array(MAX_FILE_BYTES + 1);
    await expect(svc.upsert(doc("Huge"), [{ name: "huge.pdf", bytes: hugeDoc }])).rejects.toMatchObject({ reason: "too_large", limit: MAX_FILE_BYTES });
    await expect(svc.upsert(note("Empty"), [{ name: "e.txt", bytes: new Uint8Array(0) }])).rejects.toMatchObject({ reason: "empty_file" });
    await expect(svc.upsert(image("Svg"), [{ name: "x.svg", bytes: utf8("<svg/>") }])).rejects.toMatchObject({ reason: "unsupported_type" });
    const many = Array.from({ length: MAX_ATTACHMENTS_PER_ITEM + 1 }, (_, i) => ({ name: `${i}.png`, bytes: png() }));
    await expect(svc.upsert(note("Many"), many)).rejects.toMatchObject({ reason: "too_many" });
    expect(svc.list()).toEqual([]);
  });

  it("keeps images on an edit that does not mention them; removes the ones dropped from the list", async () => {
    const { svc, repo } = setup();
    await svc.create(PW);
    const s = await svc.upsert(note("Doc"), [{ name: "a.png", bytes: png("A") }, { name: "b.png", bytes: png("B") }]);
    const [a, b] = s.attachments!;

    const kept = await svc.upsert({ ...note("Doc renamed"), id: s.id });
    expect(kept.attachments?.map((r) => r.id)).toEqual([a.id, b.id]);

    const dropped = await svc.upsert({ ...note("Doc"), id: s.id, attachments: [a] });
    expect(dropped.attachments?.map((r) => r.id)).toEqual([a.id]);
    await expect(svc.getAttachment(b.id)).rejects.toMatchObject({ code: "not_found" });
    expect(await repo.getRecord(b.id)).toBeNull();
    expect((await repo.listTombstones()).map((t) => t.id)).toContain(b.id);
  });

  it("deleting an item deletes its images too", async () => {
    const { svc, repo } = setup();
    await svc.create(PW);
    const s = await svc.upsert(image("Card"), [{ name: "c.png", bytes: png() }]);
    await svc.remove(s.id);
    expect(await repo.listRecords()).toEqual([]);
    expect((await repo.listTombstones()).map((t) => t.id).sort()).toEqual([s.id, s.attachments![0].id].sort());
  });

  it("refuses an image id that no item lists", async () => {
    const { svc } = setup();
    await svc.create(PW);
    await svc.upsert(note("x"), [{ name: "c.png", bytes: png() }]);
    await expect(svc.getAttachment("att_does-not-exist")).rejects.toMatchObject({ code: "not_found" });
  });

  it("moves images through an encrypted backup into another vault", async () => {
    const src = setup();
    await src.svc.create(PW);
    const s = await src.svc.upsert(image("Card"), [{ name: "c.png", bytes: png() }]);
    const backup = await src.svc.exportBackup();
    expect(backup).not.toContain(toB64(utf8(MARKER)));

    const dst = setup();
    await dst.svc.create("another long password");
    const report = await dst.svc.importBackup(backup, PW);
    expect(report).toMatchObject({ added: 1, warnings: [] });
    const got = await dst.svc.getAttachment(s.attachments![0].id);
    expect(Array.from(got.bytes)).toEqual(Array.from(png()));

    // Re-importing the same backup changes nothing.
    expect(await dst.svc.importBackup(backup, PW)).toMatchObject({ added: 0, updated: 0 });
  });

  it("stores documents of any type encrypted, as opaque files, on document and other items", async () => {
    const { svc, dbName } = setup();
    await svc.create(PW);
    await expect(svc.upsert(doc("Empty doc"))).rejects.toMatchObject({ field: "attachments", reason: "required" });
    const s = await svc.upsert(doc("Contract"), [
      { name: "contract.pdf", bytes: PDF, mime: "application/pdf" },
      { name: "fake.png", bytes: utf8("not really a png " + MARKER), mime: "image/png" },
      { name: "x.svg", bytes: utf8("<svg/>"), mime: "image/svg+xml" },
    ]);
    expect(s.attachments?.map((a) => [a.name, a.mime])).toEqual([
      ["contract.pdf", "application/pdf"],
      ["fake.png", "application/octet-stream"],
      ["x.svg", "image/svg+xml"],
    ]);
    expect(s.attachments!.some(isImageAttachment)).toBe(false);
    expect(s.attachments![0]).not.toHaveProperty("width");

    const raw = await dumpDb(dbName);
    expect(raw).not.toContain(MARKER);
    expect(raw).not.toContain("contract.pdf");

    const got = await svc.getAttachment(s.attachments![0].id);
    expect(got).toMatchObject({ name: "contract.pdf", mime: "application/pdf" });
    expect(Array.from(got.bytes)).toEqual(Array.from(PDF));

    const login = await svc.upsert(
      { kind: "login", title: "Bank", username: "u", password: "p", urls: [], tags: [], favorite: false },
      [{ name: "codes.txt", bytes: utf8("backup codes"), mime: "text/plain" }, { name: "qr.png", bytes: png() }]
    );
    expect(login.attachments?.map((a) => a.mime)).toEqual(["text/plain", "image/png"]);
  });

  it("base64 helpers round-trip large buffers", () => {
    const big = Uint8Array.from({ length: 300_000 }, (_, i) => (i * 31 + 7) & 0xff);
    expect(Array.from(fromB64(toB64(big)))).toEqual(Array.from(big));
  });
});
