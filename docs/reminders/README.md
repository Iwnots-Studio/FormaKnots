# Pengingat FormaKnot — Dokumentasi

Pengingat adalah fitur lonceng + laci "Pengingat" di FormaKnot: catatan waktu yang tenang, tersimpan **lokal di perangkat**, tidak pernah dikirim ke jaringan atau worker FastAPI.

> Status per 2026-12-07: **Pengingat (M4) selesai dan teruji di browser.** Notifikasi latar belakang Android **belum diverifikasi** (butuh `npm install` + `cap sync` + uji di perangkat, lihat [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md#android-belum-diverifikasi)). Pengerasan native (M5) dan verifikasi akhir (M6) belum dikerjakan.

| Dokumen | Untuk siapa | Isi |
| :--- | :--- | :--- |
| [PANDUAN_PENGGUNA.md](./PANDUAN_PENGGUNA.md) | Pengguna akhir | Cara membuat, menunda, mengulang, jam tenang, notifikasi, pengingat dari Brankas |
| [PANDUAN_PENGEMBANG.md](./PANDUAN_PENGEMBANG.md) | Kontributor | Arsitektur, aturan eskalasi, penyimpanan, event, cara menguji, batasan |
| [LAPORAN_QA.md](./LAPORAN_QA.md) | Tim / auditor | Hasil uji browser langsung (Brankas + Pengingat), temuan, perbaikan, sisa pekerjaan |

Desain asli: [`../ARCHITECTURE_VAULT_REMINDERS.md`](../ARCHITECTURE_VAULT_REMINDERS.md). Rencana status: `vault-reminders-plan.md` (M4 selesai; M5/M6 tersisa).
