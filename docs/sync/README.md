# Sinkronisasi antar perangkat

Samakan data FormaKnot di dua perangkat milikmu **langsung lewat WiFi** (WebRTC). Tanpa akun, server, atau cloud. Rancangan lengkap: [`ARCHITECTURE_SYNC.md`](./ARCHITECTURE_SYNC.md).

## Panduan pengguna

1. Hubungkan kedua perangkat ke **WiFi yang sama** (bukan WiFi tamu / yang mengisolasi perangkat).
2. Di kedua perangkat buka **Sinkron** (menu atas atau Ctrl+K), lalu centang data yang ingin disamakan:
   Brankas (hanya Windows/Android), Pengingat, Preset & pengaturan, Riwayat konversi (mati bawaan, berkas >25 MB dilewati).
3. Perangkat pertama: **Tampilkan kode di perangkat ini**. Muncul QR "Langkah 1".
4. Perangkat kedua: **Pindai kode dari perangkat lain**, arahkan kamera ke QR itu. (Tanpa kamera: salin kode teks dan tempel.)
5. Perangkat kedua kini menampilkan QR "Langkah 2". Pindai dari perangkat pertama (**Pindai dengan kamera**) atau tempel kodenya.
6. Kedua layar menampilkan **angka 6 digit**. Pastikan sama persis, lalu tekan **Sama, mulai sinkronisasi** di keduanya.
7. Selesai: laporan menunjukkan diterima/dikirim/diterapkan/dilewati per jenis data. Tekan **Muat ulang aplikasi** bila pengingat/pengaturan berubah.

### Aturan penggabungan
- Perubahan terbaru menang per item. Penghapusan dibawa ke perangkat lain, kecuali item itu diubah lebih baru setelahnya.
- **Brankas**: perangkat baru mengadopsi brankas perangkat lama dan dibuka dengan **password master yang sama**. Jika kedua perangkat sudah punya brankas *berbeda*, tidak ada yang ditimpa; gunakan ekspor/impor `.fkvault`.
- Bahasa, tema, token worker, dan sakelar notifikasi sistem tetap per perangkat.

### Jika gagal
| Gejala | Penyebab umum | Tindakan |
| :-- | :-- | :-- |
| "Tidak bisa terhubung" | WiFi mengisolasi klien / jaringan tamu / VPN aktif | Pakai WiFi lain atau hotspot ponsel; matikan VPN |
| Kamera tidak muncul | Izin kamera ditolak | Izinkan kamera, atau tempel kode teks |
| "Kode tidak valid" | Salah salin / kode lama | Mulai ulang dari perangkat pertama (kode berlaku satu sesi) |
| Angka 6 digit berbeda | Bukan pasangan yang sama | **Batal**, mulai ulang |

## Untuk pengembang

```
frontend/src/lib/sync/
  types.ts merge.ts tombstones.ts secureChannel.ts protocol.ts signaling.ts webrtc.ts camera.ts session.ts copy.ts testing.ts
  adapters/{vault,reminders,settings,history}.ts
frontend/src/components/sync/  SyncApp SyncScope SyncReportView QrCode QrScanner
frontend/src/app/sync/page.tsx
```
- Tambah jenis data baru: implementasikan `DomainAdapter` (`manifest/read/apply`, opsional `preflight`, `maxItemBytes`), daftarkan di `session.ts`, tambah teks di `copy.ts`.
- Jalur hapus data yang belum punya penanda hapus **wajib** memanggil `recordTombstone(domain, id)` (`lib/sync/tombstones.ts`).
- Tes: `npx vitest run src/__tests__/sync` (protokol, kanal aman, signaling, adapter pengingat & brankas). E2E WebRTC asli:
  `SYNC_E2E=1 npx playwright test e2e/sync.spec.ts` terhadap server yang berjalan (set `CHROME_PATH` bila perlu).
- Jangan menambah `iceServers` (STUN/TURN): itu akan membuat permintaan keluar dan melanggar tujuan "tanpa server".
