/**
 * R14 — Tur fitur aplikasi (sorotan layar). Muncul otomatis sekali untuk akun baru (`users/{email}.turBaru`),
 * dan bisa diulang dari Pengaturan › Tur fitur aplikasi (event `urban:tur-mulai`) di semua akun.
 * Jadwal kerja 3 orang: langkah kalender ikut tur bila jadwal aktif di akun itu; setelah owner merilis,
 * admin lama mendapat tur singkat kalender sekali (`users/{email}.turJadwalAt`).
 * Target disorot lewat atribut `data-tur` / id; bila tidak ditemukan, kartu tampil di tengah tanpa sorotan.
 */
import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { BookOpen, CalendarDays, Compass, PartyPopper, ShieldCheck } from "lucide-react";
import { db } from "../lib/firebase";
import { useBackHandler } from "../lib/gestureBack";
import { Button, IconBadge, cx, kartu } from "../ui";

export const EVENT_TUR_MULAI = "urban:tur-mulai";
type Langkah = {
  target?: string;
  tab?: string;
  judul: string;
  isi: string | string[];
  ikon?: React.ReactNode;
  untuk?: "admin" | "pengurus";
  /** Hanya bila jadwal kerja 3 orang aktif di akun ini */
  jadwal?: boolean;
  /** Isi pengganti saat jadwal kerja 3 orang aktif */
  isiJadwal?: string | string[];
};

const LANGKAH_KALENDER: Langkah = {
  target: '[data-tur="jadwal-kerja"]',
  tab: "USAHA RENTAL",
  jadwal: true,
  judul: "Jadwal kerja",
  isi: [
    "Ketuk Jadwal kerja untuk membuka kalender, lalu ketuk tanggal untuk melihat siapa masuk, jam kerja, dan perannya.",
    "Ikon biru = jaga toko, hijau = antar/jemput. Peran dibagi merata supaya semua kebagian ongkir.",
    "Tukar shift atau tukar libur lewat detail tanggal. Wajib disetujui rekan, maks. 1× per jenis per bulan.",
  ],
};
const LANGKAH_ABSEN: Langkah = {
  target: '[data-tur="absen"]',
  tab: "USAHA RENTAL",
  judul: "Shift & absen",
  isi: "Pilih shift, lalu absen masuk dan pulang dengan foto. Telat melewati toleransi otomatis menjadi potongan gaji.",
  isiJadwal: "Shift terisi otomatis sesuai jadwal kerja. Absen masuk dan pulang dengan foto; telat melewati toleransi otomatis menjadi potongan gaji.",
};
/** Tur singkat untuk admin lama setelah jadwal kerja dirilis */
const LANGKAH_JADWAL_BARU: Langkah[] = [
  { ikon: <CalendarDays />, judul: "Fitur baru: Jadwal kerja", isi: "Toko sekarang memakai jadwal 3 orang: Full 10–24, Pagi 10–17, Sore 15–24. Lihat sebentar cara pakainya." },
  LANGKAH_KALENDER,
  { ...LANGKAH_ABSEN, isi: LANGKAH_ABSEN.isiJadwal! },
];

const LANGKAH: Langkah[] = [
  { ikon: <Compass />, judul: "Selamat datang di URBAN", isi: "Tur singkat sekitar 1 menit untuk mengenal fitur aplikasi. Bisa dilewati, dan bisa diulang kapan saja dari Pengaturan › Tur fitur aplikasi." },
  {
    ikon: <ShieldCheck />,
    judul: "3 aturan utama",
    isi: ["Catat semua transaksi di hari yang sama.", "Semua uang cash disetor utuh ke owner, termasuk cash ongkir.", "Absen masuk dan pulang lewat aplikasi, pakai foto."],
  },
  { target: '[data-tur="nav-MONITORING"]', tab: "MONITORING", judul: "Monitoring", isi: "Pantau unit yang sedang disewa, booking, dan pengingat sewa habis. Saat unit kembali, tekan Sudah kembali lalu pilih siapa yang menjemput." },
  { target: '[data-tur="nav-USAHA RENTAL"]', tab: "USAHA RENTAL", judul: "Pembukuan", isi: "Tempat mengisi semua catatan harian toko: absen, sewa, jualan, pengeluaran, dan setoran." },
  { target: '[data-tur="tanggal"]', tab: "USAHA RENTAL", judul: "Tanggal pembukuan", isi: "Pastikan tanggal sesuai hari kerja sebelum mulai mengisi." },
  LANGKAH_KALENDER,
  LANGKAH_ABSEN,
  {
    target: '[data-tur="rincian-sewa"]',
    tab: "USAHA RENTAL",
    judul: "Rincian sewa",
    isi: "Catat setiap sewa: unit, jam, harga, dan cash atau transfer (lampirkan bukti TF). Isi Diantar oleh dan Dijemput oleh; bagian ongkir otomatis dibagi ke pengantar dan penjemput.",
  },
  { target: "#section-setoran", tab: "USAHA RENTAL", judul: "Setoran", isi: "Catat uang cash yang disetor ke owner. Bagian ongkirmu tidak diambil dari cash; nanti dibayarkan owner." },
  { target: '[data-tur="aksi"]', tab: "USAHA RENTAL", judul: "Simpan & laporan", isi: "Simpan pembukuan setiap selesai mencatat. Laporan PDF bisa langsung dibagikan ke grup WA." },
  { target: '[data-tur="nav-ANALITIK"]', tab: "ANALITIK", untuk: "admin", judul: "Analitik", isi: "Lihat kinerjamu, gaji, dan bonus bulan berjalan." },
  { target: '[data-tur="nav-UPDATE STOK"]', tab: "UPDATE STOK", untuk: "pengurus", judul: "Stok", isi: "Pantau stok barang. Jumlah stok jualan hanya diubah lewat Atur Stok." },
  { target: '[data-tur="nav-ANALITIK"]', tab: "ANALITIK", untuk: "pengurus", judul: "Analitik", isi: "Laba rental dan usaha, kinerja pegawai, serta rekap gaji." },
  { target: '[data-tur="nav-LAINNYA"]', tab: "LAINNYA", untuk: "pengurus", judul: "Lainnya", isi: "Transaksi owner, Pegawai (absensi, gaji, akun), Rekrutmen, Request edit, dan Log aktivitas." },
  {
    target: '[data-tur="pengaturan"], [data-tur="nav-ACTION:SETTINGS"]',
    judul: "Pengaturan & Gaji Saya",
    isi: "Atur profil, tampilan, dan notifikasi. Di Gaji Saya ada rincian gaji, skor tunjangan, dan status ongkir. Tur ini bisa diulang dari sini.",
  },
  { ikon: <PartyPopper />, judul: "Siap bekerja!", isi: "Kalau ada yang membingungkan, tanyakan ke owner. Selamat bekerja di URBAN Gaming Lampung." },
];

const kotak = (el: HTMLElement): DOMRect | null => {
  const r = el.getBoundingClientRect();
  if (r.width > 0 && r.height > 0) return r;
  // display: contents → gabungan kotak anak
  const anak = Array.from(el.children).map((c) => c.getBoundingClientRect()).filter((x) => x.width > 0 && x.height > 0);
  if (!anak.length) return null;
  const l = Math.min(...anak.map((x) => x.left)), t = Math.min(...anak.map((x) => x.top));
  return new DOMRect(l, t, Math.max(...anak.map((x) => x.right)) - l, Math.max(...anak.map((x) => x.bottom)) - t);
};
const cari = (sel: string) => {
  for (const el of Array.from(document.querySelectorAll<HTMLElement>(sel))) if (kotak(el)) return el;
  return null;
};

export default function TurFitur({
  email,
  pengurus,
  pindahTab,
  jadwal = false,
  jadwalBaru = false,
}: {
  email: string;
  pengurus: boolean;
  pindahTab: (k: string) => void;
  /** Jadwal kerja 3 orang aktif di akun ini */
  jadwal?: boolean;
  /** Sudah dirilis & akun admin → tur singkat kalender sekali */
  jadwalBaru?: boolean;
}) {
  const [mode, setMode] = useState<"penuh" | "jadwal">("penuh");
  const langkah =
    mode === "jadwal"
      ? LANGKAH_JADWAL_BARU
      : LANGKAH.filter((l) => (!l.untuk || (l.untuk === "pengurus") === pengurus) && (!l.jadwal || jadwal)).map((l) => (jadwal && l.isiJadwal ? { ...l, isi: l.isiJadwal } : l));
  const [aktif, setAktif] = useState(false);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [tinggiKartu, setTinggiKartu] = useState(190);
  const kartuRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLElement | null>(null);
  const pindahRef = useRef(pindahTab);
  pindahRef.current = pindahTab;

  const mulai = useCallback((m: "penuh" | "jadwal" = "penuh") => {
    setMode(m);
    setI(0);
    setAktif(true);
  }, []);

  // Otomatis sekali: tur penuh untuk akun baru; tur singkat kalender untuk admin lama setelah jadwal dirilis
  const otomatisRef = useRef(false);
  useEffect(() => {
    let batal = false;
    getDoc(doc(db, "users", email.toLowerCase().trim()))
      .then((s) => {
        const d = s.data();
        const m = d?.turBaru === true && !d?.turSelesaiAt ? "penuh" : jadwalBaru && !d?.turJadwalAt ? "jadwal" : null;
        if (!batal && m)
          setTimeout(() => {
            if (batal || otomatisRef.current) return;
            otomatisRef.current = true;
            mulai(m);
          }, 1500);
      })
      .catch(() => {});
    const onMulai = () => mulai("penuh");
    window.addEventListener(EVENT_TUR_MULAI, onMulai);
    return () => {
      batal = true;
      window.removeEventListener(EVENT_TUR_MULAI, onMulai);
    };
  }, [email, mulai, jadwalBaru]);

  const selesai = useCallback(() => {
    setAktif(false);
    setRect(null);
    targetRef.current = null;
    const t = Date.now();
    const data = mode === "jadwal" ? { turJadwalAt: t } : { turBaru: false, turSelesaiAt: t, ...(jadwal ? { turJadwalAt: t } : {}) };
    setDoc(doc(db, "users", email.toLowerCase().trim()), data, { merge: true }).catch(() => {});
  }, [email, mode, jadwal]);
  useBackHandler(aktif, selesai, { priority: 90, label: "Tur" });

  // Pindah halaman & cari target setiap langkah
  useEffect(() => {
    if (!aktif) return;
    const l = langkah[i];
    let batal = false;
    setRect(null);
    targetRef.current = null;
    if (l?.tab) pindahRef.current(l.tab);
    if (!l?.target) return;
    let n = 0;
    const coba = () => {
      if (batal) return;
      const el = cari(l.target!);
      if (!el) {
        if (n++ < 25) setTimeout(coba, 100);
        return;
      }
      targetRef.current = el;
      el.scrollIntoView({ block: "center", behavior: "smooth" });
      setTimeout(() => !batal && setRect(kotak(el)), 420);
    };
    const t = setTimeout(coba, l.tab ? 260 : 0);
    return () => {
      batal = true;
      clearTimeout(t);
    };
  }, [aktif, i]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ikuti gulir & ukuran layar
  useEffect(() => {
    if (!aktif) return;
    let raf = 0;
    const ukur = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => targetRef.current && setRect(kotak(targetRef.current)));
    };
    window.addEventListener("resize", ukur);
    window.addEventListener("scroll", ukur, true);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", ukur);
      window.removeEventListener("scroll", ukur, true);
    };
  }, [aktif]);

  useLayoutEffect(() => {
    if (aktif && kartuRef.current) setTinggiKartu(kartuRef.current.offsetHeight);
  }, [aktif, i, rect]);

  useEffect(() => {
    if (!aktif) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight" || e.key === "Enter") setI((x) => Math.min(x + 1, langkah.length - 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [aktif, langkah.length]);

  if (!aktif) return null;
  const l = langkah[i];
  const akhir = i === langkah.length - 1;
  const vw = window.innerWidth, vh = window.innerHeight;
  const hp = vw < 640;
  const lebar = hp ? vw - 24 : Math.min(360, vw - 24);
  const PAD = 6;
  let gaya: React.CSSProperties;
  if (!rect) gaya = { left: (vw - lebar) / 2, top: Math.max(16, (vh - tinggiKartu) / 2) };
  else {
    const kiri = hp ? 12 : Math.min(Math.max(12, rect.left + rect.width / 2 - lebar / 2), vw - lebar - 12);
    const bawah = rect.bottom + PAD + 12;
    const atas = rect.top - PAD - 12 - tinggiKartu;
    gaya = { left: kiri, top: bawah + tinggiKartu <= vh - 16 ? bawah : atas >= 16 ? atas : Math.max(16, vh - tinggiKartu - 24) };
  }

  return createPortal(
    <div className="fixed inset-0 z-[300]" role="dialog" aria-modal="true" aria-label="Tur fitur aplikasi">
      {rect ? (
        <div
          className="pointer-events-none absolute rounded-[14px] ring-2 ring-white/70 transition-[left,top,width,height] duration-300 ease-out"
          style={{ left: rect.left - PAD, top: rect.top - PAD, width: rect.width + PAD * 2, height: rect.height + PAD * 2, boxShadow: "0 0 0 9999px rgba(0,0,0,0.62)" }}
        />
      ) : (
        <div className="absolute inset-0 bg-black/60 transition-opacity duration-300" />
      )}
      <div
        ref={kartuRef}
        className={cx(kartu, "absolute space-y-3 p-4 transition-[top,left] duration-300 ease-out")}
        style={{ ...gaya, width: lebar }}
      >
        <div className="flex items-center justify-between gap-3">
          <span className="text-caption font-medium tabular-nums text-label-2">
            {i + 1} dari {langkah.length}
          </span>
          {!akhir && (
            <button type="button" onClick={selesai} className="text-footnote font-semibold text-tint">
              Lewati
            </button>
          )}
        </div>
        <div className="flex items-start gap-3">
          {l.ikon && (
            <IconBadge color="blue" variant="tinted" className="shrink-0">
              {l.ikon}
            </IconBadge>
          )}
          <div className="min-w-0 space-y-1">
            <h2 className="text-headline font-semibold text-label">{l.judul}</h2>
            {Array.isArray(l.isi) ? (
              <ul className="space-y-1 text-subhead leading-snug text-label-2">
                {l.isi.map((x) => (
                  <li key={x} className="flex gap-2">
                    <span className="text-tint">•</span>
                    <span>{x}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-subhead leading-snug text-label-2">{l.isi}</p>
            )}
          </div>
        </div>
        <div className="flex gap-2">
          {i > 0 && (
            <Button variant="gray" size="md" className="flex-1" onClick={() => setI(i - 1)}>
              Kembali
            </Button>
          )}
          <Button variant="filled" size="md" className="flex-1" icon={akhir ? <BookOpen /> : undefined} onClick={() => (akhir ? selesai() : setI(i + 1))}>
            {akhir ? "Mulai bekerja" : "Lanjut"}
          </Button>
        </div>
      </div>
    </div>,
    document.body
  );
}
