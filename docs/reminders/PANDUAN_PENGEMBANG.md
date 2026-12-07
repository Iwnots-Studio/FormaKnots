# Panduan Pengembang — Pengingat

## Peta kode (`frontend/src/`)
```
lib/reminders/
  domain/   types · recurrence · quietHours · escalation · schedule · vaultReminders   (murni, tanpa DOM)
  idbReminderRepository.ts     IDB `formaknot_reminders` (TIDAK terenkripsi, terpisah dari brankas)
  RemindersProvider.tsx        state, tick 60 dtk, BroadcastChannel "formaknot-reminders", riwayat drawer
  copy.ts                      string id/en
lib/platform/notifications.ts  Notification API + jembatan Capacitor LocalNotifications
lib/a11y/focusables.ts         daftar elemen fokus yang valid untuk focus trap
components/reminders/          ReminderBell · TodayStrip · ReminderDrawer · ReminderEditor · RemindersHost · VaultReminderSync
components/shared/Toast.tsx    live region sopan, 8 dtk, jeda saat hover/fokus
```

## Tangga eskalasi
titik lonceng → TodayStrip → **satu** toast senyap → ringkasan harian → notifikasi OS (hanya **penting**).
- Notifikasi OS (`planTick`) hanya dikirim bila `document.visibilityState !== "visible"`; saat terlihat, pengguna mendapat toast. Ini desain, bukan bug.
- Jam tenang mendukung lewat tengah malam; item penting digeser keluar jam tenang kecuali *bypass* aktif.
- Batas harian (bawaan 3) dan *coalescing* mencegah banjir notifikasi.
- `planScheduleAhead(reminders, now, prefs, locale, limit = 50)`: item penting dijadwalkan satu-satu; item biasa digabung satu ringkasan per hari lokal.

## Aturan privasi
- Pengingat turunan Brankas (`vaultReminders.ts`) hanya memakai teks generik; tes `schedule.test.ts` memastikan judul/isi notifikasi tidak bocor.
- `VaultReminderSync` memanggil `syncVault(findings)` saat `phase === "unlocked"` dan `syncVault([])` saat `phase === "none"`.
- Brankas **tidak** boleh memanggil `fetch`/`sendBeacon`; dipaksa oleh `__tests__/vault/noNetwork.test.ts` (pemindai sumber).

## Event & sinkron antar-tab
`formaknot:open-reminders`, `formaknot:new-reminder`, `formaknot:reminders-changed` (window event). Antar-tab: `BroadcastChannel("formaknot-reminders")`.
Laci memakai `history.pushState({fkDrawer:true})` + `popstate` supaya tombol Back menutup laci. Gunakan `closeDrawer({navigating:true})` saat berpindah halaman agar tidak memanggil `history.back()`.

## Android (belum diverifikasi)
Kode memakai jembatan `window.Capacitor.Plugins.LocalNotifications` (maks. 50 jadwal). **Belum ditambahkan**:
1. `@capacitor/local-notifications` di `apps/mobile/package.json`
2. `POST_NOTIFICATIONS` di `AndroidManifest.xml`
3. `npm install` + `npx cap sync` lalu uji di perangkat (aplikasi tertutup, reboot, Doze).
Tanpa plugin, Android jatuh kembali ke Notification API (hanya saat aplikasi berjalan).

## Menguji
```bash
npm test                         # Vitest: 145 test / 10 file (80 di brankas)
TZ=Asia/Jakarta npm test         # jalankan juga di UTC, America/Los_Angeles, Pacific/Kiritimati
npx tsc --noEmit && npx eslint src
```
Uji browser (Playwright, build statis): lihat [LAPORAN_QA.md](./LAPORAN_QA.md). Brankas di web hanya jalan bila `NODE_ENV=development` + `NEXT_PUBLIC_VAULT_DEV=1` (ADR-004); untuk e2e pada build statis, palsukan platform native (mis. `window.__TAURI_INTERNALS__`).

## Batasan yang diketahui
- Hapus pengingat tanpa konfirmasi/undo; reload membuang draf editor yang terbuka.
- Penyimpanan tidak terenkripsi (peringatan ditampilkan di editor).
- Ping kesehatan `localhost:8000/api/v1/health` saat halaman dimuat (bawaan lama, tanpa data pengguna).
