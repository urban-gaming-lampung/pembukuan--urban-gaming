# Pembukuan URBAN — panduan kerja

Aplikasi pembukuan rental PS & usaha jualan URBAN Gaming (Vite + React + TypeScript + Tailwind + Firebase).

## Wajib dibaca sebelum mengubah UI
**`src/ui/DESIGN.md`** — URBAN Design System (UDS): filosofi Apple iOS minimalis, *mobile-first* 390px, token warna / huruf / sudut, komponen `src/ui`, pola halaman, aturan warna surplus / minus, aturan grafik.

- Pakai komponen dari `src/ui` (`Card`, `SectionHeader`, `ListRow`, `LineItem`, `Amount`, `StatTile`, `BarRow`, `SubTabs`, …) dan token Tailwind (`bg-surface`, `text-label-2`, `text-headline`, `rounded-card`, …).
- Jangan menulis warna hex / ukuran huruf / sudut arbitrer di halaman; tambahkan token dulu bila perlu.
- Bahasa UI: Indonesia, huruf kalimat.

### Aturan permanen UI, Prototype FigCraft & Detail Mikro (WAJIB)
- **Tombol aksi utama WAJIB monokrom hitam/putih (BUKAN biru):** Seluruh tombol CTA / aksi utama (`Scan QR`, `Simpan`, `Simpan status`, `Buat stiker`, `Download`, konfirmasi sheet/dialog) **wajib** memakai `Button variant="filled"` (`bg-action text-action-label` — hitam di Light Mode, putih di Dark Mode). Warna biru `tint` hanya untuk tautan, cincin fokus keyboard, seleksi baris/chip aktif, dan lencana kategori — dilarang keras dipakai sebagai latar tombol aksi utama.
- **Alur Prototype FigCraft sebelum redesign halaman:** Sebelum mengeksekusi perubahan desain halaman/fitur UI besar, buka dan rujuk aset resmi di `E:\DESIGN SYSTEM\apple design resources` (`Apple macOS 27 UI Kit.sketch` & `Apple iOS 27 UI Kit.sketch`) melalui **FigCraft MCP** (`F:\PROJECT USAHA\ALL_CRAFT_SOFTWAREE\artcraft-mcp`), buat prototype matang di FigCraft, lakukan Triple-Check visual, lalu dapatkan `acc` pemilik sebelum mengubah kode React.
- **Pertahankan seluruh detail mikro eksisting:** Jangan pernah menghapus atau menyederhanakan detail kecil fungsional/visual saat meredesain halaman (mis. legenda kotak persegi membulat & kotak garis putus-putus `Belum didata`, label `OM`/`OP`, riwayat perbaikan unit, tombol senter/torch kamera QR, tooltip & preset warna, dimensi cetak `html2canvas` & `keep-case`).

## Satu sumber (SSOT)
- Format angka: `src/lib/format.ts` (`rupiah`, `rupiahTanda`, `rpShort`, `persen`, `toInt`).
- Tanggal & hari kerja (ganti hari pukul 06.00): `src/lib/dateLocal.ts`.
- Uang rental / usaha, periode filter: `src/lib/keuangan.ts`. Target harian: `src/lib/laporan.ts`.
- Stok & penjualan POS: `src/lib/stokJualan.ts`, `src/lib/posSales.ts`, `src/lib/barangJualan.ts`.
- Rekap absen satu hari (masuk/pulang per pegawai, absen paling pagi & paling malam, foto bukti): `src/lib/absenHari.ts` (`rekapAbsenHari`) — dipakai sinkron Absen/Ruko di Pembukuan & panel "Masuk hari ini" owner.
- Jadwal kerja 3 orang (beta), peran jaga/antar, tukar shift/libur: `src/lib/jadwalShift.ts`.
- Tukar tambah: `src/lib/tukarTambah.ts`. Uang yang berpindah di nota = `bayarNota(s)` (= `total` − `nilaiTukar`, bisa minus = URBAN bayar ke pembeli); `total` tetap omzet; nilai tukar dihitung sebagai belanja stok pada tanggal nota (bukan `owner_expenses`).

## Performa & Modern Web Guidance (v4.6.6–v4.6.7)
Panduan web modern tersedia di `.agents/skills/modern-web-guidance/SKILL.md` (`npx -y modern-web-guidance@latest search/retrieve`). Setiap pola web modern **wajib** diselaraskan dengan `src/ui/DESIGN.md` dan lulus `node scripts/cek-desain.mjs` (dilarang `<select>` mentah, warna hex/ukuran px arbitrer, `transition-all`, atau `font-black`).

### Aturan performa yang sudah aktif (jangan di-regresi)
- **Isolasi render & prop stabil:** `RincianHarian`, `RincianJajanan`, `RincianJasaAksesoris`, `RincianSewa`, `RincianPengeluaran`, `RincianSetoran`, `HistoryPembukuan`, `RingkasanPembukuan`, `RekapPemasukan`, `Filter`, `LiveCursors`, dan `POSModal` dibungkus `React.memo`. Jangan kirim prop objek/callback inline baru di `App.tsx` (pakai `blankHarian`/`blankJajanan`/`blankJasaAks`/`blankSewaStable`, `closePOS`, `editHistoryItem`, `deleteHistoryItem` stabil; `HistoryPembukuan` memakai `useDeferredValue(filteredHistory)`).
- **Realtime Firestore & timer:**
  - `src/hooks/usePresence.ts`: pisahkan lifecycle mount/unmount (`deleteDoc`) dari pindah tab (`setDoc(..., { merge: true })`), jeda heartbeat 30 dtk saat `document.hidden`, dan abaikan perubahan `lastActive` agar tidak memicu re-render `App`.
  - `src/hooks/useAppController.ts`: jangan masukkan `posBaselineLoaded` ke dependency `onSnapshot` `products`/`games`/`app_version` (pakai `posBaselineLoadedRef`); timer 15 dtk `unverifiedRentals` hanya memanggil `setState` jika daftar unit benar-benar berubah; `useGameConfig(Boolean(user))` hanya aktif setelah login; `applyRemoteDraft` wajib tetap memulihkan draft tanggal kemarin yang berisi transaksi & belum tersimpan di `history_pembukuan` bila form lokal kosong (mencegah draft hilang/tertimpa saat pegawai lupa tutup buku melewati pukul `06:00 WIB`).
  - `src/components/POSModal.tsx`: 3 listener `onSnapshot` (`products`, `games`, `_promos_`) aktif hanya saat `open === true`, sementara cache katalog & keranjang tetap tersimpan di state saat ditutup.
  - `src/components/LiveCursors.tsx`: pakai `ResizeObserver` + diff koordinat + GPU `translate3d` (jangan kembalikan polling 100 ms atau transisi `top`/`left`).
- **Proteksi `undefined` Firestore (WAJIB DIPERTAHANKAN):** `src/lib/firebase.ts` memakai `getFirestore(app)` tanpa `ignoreUndefinedProperties: true`. Jangan mengganti `JSON.parse(JSON.stringify(...))` pada payload tulis Firestore (`useAppController.ts`, `bookingSewa.ts`, `posPembukuan.ts`, `posSales.ts`) dengan `structuredClone()`, karena `structuredClone` mempertahankan key `undefined` yang membuat `setDoc`/`tx.set`/`tx.update` gagal. `structuredClone` hanya untuk clone state UI lokal (mis. `EditRincian.tsx`).
- **Code-splitting & Web Share API:** Sub-tab `PageOwner.tsx` (`TabPegawai`, `HalamanRekrutmen`, `AnalitikUsaha`, `AnalitikRental`, `AnalitikKeseluruhan`, `InputTransaksi`), `PengaturanGajiChart.tsx` (`recharts` di tab Gaji Pengaturan), serta `AdminNotes`, `GeminiReportGenerator`, `DendaTelatSheet`, dan `pdfReportBuilder.ts` dimuat secara lazy. `pdfReportBuilder` tetap di-prewarm bareng `jsPDF` di `PdfExporter.preload()` agar Web Share API tetap 0 ms dalam *user gesture*.
- **CSS, tema & anti-nested GPU blur pada pop-up:**
  - `index.html`: `<meta name="color-scheme">` + inline script anti-FOUC (`urban_theme_mode`, disinkronkan di `useAppController.ts`); font pixel `Press Start 2P` dimuat on-demand di `ChallengeModal.tsx`.
  - `src/index.css`: saat pop-up terbuka (`body.modal-open`), `#root` **tetap tampil live** di belakang scrim transparan, namun seluruh `backdrop-filter` di latar belakang (`#root`), pada `.apple-sheet`/`.apple-sheet-grouped` (permukaan elevated solid-ringan 98% + `contain: layout style paint`), di dalam modal (`.apple-bar`, `.apple-glass`, `[class*="backdrop-blur"]`), pada scrim modal, serta per-sel `th/td.apple-bar` dimatikan total agar zoom-in/pinch-zoom & scroll pop-up berjalan 60–120 fps tanpa *framebuffer readback* GPU; desktop memakai `scrollbar-gutter: stable`, modal/dialog `overscroll-behavior: contain`, daftar bawah *fold* `.cv-auto-card`/`.cv-auto-row`.
  - `PengaturanShell.tsx` & `Sheet.tsx`: scroll header memakai state boolean `headerAktif` (`>40px`), gestur tarik/geser HP memakai DOM transform `translate3d` di `requestAnimationFrame` dengan tinggi lembar di-cache sekali saat `pointerdown`/`touchstart` (0 re-render & 0 `offsetHeight` reflow per-piksel), dan `Pengaturan` tetap ter-mount (`settingsMounted`) dengan listener Firestore aktif hanya saat `open === true`.
- **Preferensi akun lintas perangkat (`src/lib/userPrefs.ts`) & Gesture Back layar sentuh (`src/lib/gestureBack.ts`):**
  - Seluruh pengaturan akun (`themeMode`, `tableMode`, `kualitasGambar`, `photoUrl`, `profileColor`, `customBgDark`, `customBgDarkLandscape`, `gayaHeader`, `betaDesktop`, `aplikasiWa`, `macSidebarTertutup`, `macInspectorTertutup`, `interviewMode`, `gameMuted`) disimpan ke Firestore `users/{email}` (dengan cache `localStorage` untuk *first-paint* instan & migrasi otomatis satu kali dari nilai lokal). Modul UI ringan mengirim event `EVENT_PREF_CHANGE` tanpa meng-import Firebase agar entry bundle tetap ringan.
  - `GestureBackOverlay.tsx` + `useBackHandler` menyediakan gestur *edge-swipe back* dari tepi kiri (`<= 38px`) pada layar sentuh (HP, tablet, laptop touchscreen) serta integrasi sentinel `popstate` (tombol Back Android/OS) untuk seluruh modal, `Sheet`, `AlertDialog`, pratinjau media, `Pengaturan`, sub-halaman `Lainnya`, dan riwayat tab — dengan guard anti-bentrok untuk scroll vertikal, tabel scroll horizontal, peta Leaflet, pinch-zoom, dan modal wajib (`data-back-lock="true"`).
- **Aset, loop & input:** Thumbnail servis di `src/lib/servisThumbnails.ts` memakai `.webp` (49 KB total); tambah `loading="lazy" decoding="async"` untuk `<img>` di bawah *fold* (kecuali template cetak `html2canvas` di `WidgetMonitoringDevice.tsx` yang wajib eager); pakai `scheduler.yield()` + fallback pada loop berat `html2canvas`; pertahankan lookup `Set` O(N) di `TabPegawai.tsx` dan guard IME (`!e.nativeEvent.isComposing && e.keyCode !== 229`) pada handler `Enter`.

## Alur rilis
Aplikasi live di **Firebase Hosting `https://pembukuan-digital-urban.web.app/`** (site `pembukuan-digital-urban`, project `pembukuan-app-digital-urban`).
Setiap perubahan kode: `npx tsc --noEmit -p .` → `npm run deploy:hosting` (cek desain, naikkan `src/version.json`, build ke `dist`, deploy hosting) → commit → push ke `main`.
- GitHub Pages sudah **dihapus permanen** (tidak ada lagi folder `docs/`, situs `github.io` dimatikan). Satu-satunya hosting: Firebase Hosting. `npm run build` hanya membangun ke `dist/` tanpa deploy.

## PWA (wajib untuk semua akun di HP & tablet)
- `src/lib/pwa.ts`: deteksi mode aplikasi (`display-mode: standalone` / `navigator.standalone`), daftar service worker, tangkap `beforeinstallprompt`, `getInstalledRelatedApps`, jenis browser.
- `src/main.tsx`: HP & tablet (`data-device` ≠ `desktop`) yang membuka lewat browser → `PasangAplikasi.tsx` (layar wajib iOS 27, panduan per browser: Android Chrome tombol pasang, Samsung Internet, Safari/Chrome iOS, browser dalam aplikasi → buka di Chrome/Safari). Portal pelamar `?tes=` & `?lamar` dikecualikan; laptop/desktop tidak diwajibkan.
- `public/push-sw.js` = service worker aplikasi + push: navigasi network-first (batas 3,5 dtk → salinan terakhir), `/assets/*` cache-first, gambar stale-while-revalidate; **data Firestore/Storage tidak pernah di-cache**. Ganti `VERSI` bila struktur cache berubah.
- `public/manifest.webmanifest`: `id`, `start_url ./?sumber=aplikasi`, `related_applications` (webapp) untuk deteksi "sudah terpasang".
Perubahan data produksi Firestore hanya dengan persetujuan pemilik.
