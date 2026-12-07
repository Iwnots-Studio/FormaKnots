# Laporan QA — Brankas + Pengingat (uji browser langsung)

Tanggal: 2026-12-07 · Build statis `build:native` dengan stub font (host QA tak bisa menjangkau Google Fonts) · Chrome headless via Playwright · Locale `id-ID`, zona `Asia/Jakarta` · Pendekatan: sapu semua tombol, bertingkah sebagai **orang awam**, lalu skenario "di luar nalar".

## Batas pengujian (baca dulu)
- Brankas dijalankan di **web** dengan mengepalsukan platform native; Windows/Android **nyata** belum diuji.
- Notifikasi OS diuji dengan `Notification` tiruan; **Capacitor LocalNotifications belum diuji** (dependensinya pun belum ditambahkan).
- Core Web Vitals **tidak diukur** (headless, server statis lokal — angkanya tak bermakna). Tidak ada baseline visual piksel; tampilan dinilai manual + aturan tata letak (tanpa overflow). Lebar 768 hanya diperiksa lewat axe/tata letak, bukan tinjauan mata satu per satu.
- Font tampil sebagai fallback sistem karena stub.

## Smoke
- Galat halaman (pageerror): **0**. Galat konsol kritis: 0.
- Permintaan jaringan eksternal: **tidak ada**, kecuali ping lama `localhost:8000/api/v1/health` saat halaman dimuat (tanpa data pengguna).
- Pemindai statis `noNetwork.test.ts`: tidak ada `fetch`/`XHR`/`sendBeacon` di `lib/vault/**` dan `components/vault/**`.
- Vitest **145/145** lulus di 4 zona waktu; `tsc` dan `eslint` bersih.

## Interaksi
| Area | Hasil |
| :--- | :--- |
| Pengingat (qa2): validasi judul/catatan/tanggal/interval, klik ganda tidak duplikat, judul XSS tampil sebagai teks, emoji/RTL/judul panjang tanpa overflow, urutan Esc, focus trap, edit, hapus, kotak notifikasi OS, ganti bahasa | 15/15 ✓ |
| Pengingat (qa3): sinkron antar-tab, toast tenang, jam tenang, penggabungan notifikasi penting + batas harian, pengulangan harian, palet perintah, kartu beranda, penyimpanan diblokir, 375px, mode gelap | 10/10 ✓ |
| Back/riwayat (qa5): Back menutup laci, tetap di halaman | ✓ |
| Pengingat dari Brankas (qa4): teks generik tanpa nama/rahasia, DB pengingat bersih dari CANARY, bertahan saat terkunci, "Buka Brankas", selesai tidak muncul lagi | 8/8 ✓ |
| Brankas — wizard, tambah/ubah/cari/hapus (dengan konfirmasi + batal), tampilkan/salin, kunci, reload, percobaan salah berulang (throttle) | ✓ (setelah perbaikan F7) |
| Brankas — Alat: generator, cadangan `.fkvault` (tanpa teks biasa), ekspor CSV/.env (ulang-autentikasi, tidak menulis riwayat), impor CSV, restore, ganti password, Recovery Key baru, pengaturan (bertahan setelah reload), hapus brankas | ✓ (setelah F6, F8, F9) |
| Orang awam / di luar nalar: reload di tengah wizard, ganti bahasa di tengah wizard, **dua tab membuat brankas bersamaan** (data tab pertama aman), spasi/huruf besar di password, Enter untuk membuka, kunci otomatis (jam palsu +6 mnt), Back/Forward | ✓ |

## Visual
- 375 px: tanpa overflow horizontal; target ≥44 px; hamburger terlihat di 320/360/375/390/414 (setelah F5). Editor dengan footer lengket muat di viewport.
- 1440 px: tangkapan layar Brankas/dialog Alat/laci diperiksa.
- Mode gelap: diperiksa pada beranda/laci/editor; axe dijalankan pula pada skema gelap.

## Aksesibilitas (axe-core 4, WCAG 2 A/AA + best-practice, 7 halaman × 3 lebar × terang/gelap + laci, editor, Brankas, dialog Alat)
- Area baru (Pengingat, Brankas): **0 pelanggaran** setelah F11/F12.
- Tersisa, **lama dan di luar M4**: `/studio/` input file tanpa label; `/pipeline/` input file + 2 `<select>` tanpa nama (critical). Halaman `/compare/` pada server uji hanyalah listing direktori.

## Temuan & status
| # | Temuan | Status |
| :--- | :--- | :--- |
| F1 | Tab keluar dari laci; fokus hilang setelah editor ditutup | **Diperbaiki** (`focusables`, trap editor+laci, pulihkan fokus) |
| F2 | Kotak "Notifikasi sistem" tanpa umpan balik | **Diperbaiki** (status menunggu/ditolak/tak didukung) |
| F3 | Pengingat terlambat tanpa tahun | **Diperbaiki** |
| F4 | Tombol Back meninggalkan halaman dengan laci terbuka | **Diperbaiki** (pushState/popstate) |
| F5 | Lonceng mendorong hamburger keluar layar <423 px | **Diperbaiki** (Navbar) |
| F6 | **Impor CSV yang sama dua kali menggandakan semua login** | **Diperbaiki** (dedup situs+username+password; tes baru) |
| F7 | Galat validasi Brankas mentah berbahasa Inggris ("body is too long.") tanpa batas | **Diperbaiki** (reason/limit terstruktur → pesan id/en) |
| F8 | Tombol pilih file (impor CSV/restore) tanpa cincin fokus keyboard | **Diperbaiki** |
| F9 | Recovery Key baru tampil tanpa Salin/konfirmasi; lama langsung hangus | **Diperbaiki** (peringatan, Salin, "Sudah saya simpan", dibersihkan saat dialog ditutup) |
| F10 | Tab basi menampilkan "A vault already exists…" mentah | **Diperbaiki** (pesan lokal + beralih ke layar buka kunci) |
| F11 | Banner ganda & `role=dialog` pada `<form>` di laci/editor; teks slate-500 kontras rendah | **Diperbaiki** |
| F12 | Tombol CTA putih di atas `orange-600` (3,6:1, gagal AA) — lama | **Diperbaiki** (`orange-700`/hover `800` di 5 tempat) |
| O1 | Hapus pengingat tanpa konfirmasi/undo | **Terbuka** (saran: toast "Urungkan") |
| O2 | Reload membuang draf editor | Terbuka |
| O3 | Pengingat tidak terenkripsi | Diterima (ada peringatan) |
| O4 | Kontrol tanpa label di `/studio/`, `/pipeline/` | Terbuka (lama) |
| O5 | Nama variabel `.env` diturunkan dari judul bila penyedia tak terdeteksi (mis. `OPENAI`, bukan `OPENAI_API_KEY`) | Terbuka (minor) |
| O6 | Android: dependensi LocalNotifications + `POST_NOTIFICATIONS` + `cap sync` belum ada | Terbuka — **belum diverifikasi** |
| O7 | Isi DB `formaknot_vault` setelah "Hapus brankas" tidak diperiksa (wizard kembali muncul) | Belum diperiksa |

## Verdict
- **browser-qa: SHIP WITH FIXES** — 0 blocker; yang tersisa adalah O1, O4, dan verifikasi Android.
- **ui-review: Needs Improvement** — prioritas: (P1) undo untuk hapus pengingat; (P1) verifikasi notifikasi Android di perangkat; (P2) label pada kontrol Studio/Pipeline; (P3) turunan nama variabel `.env`.
