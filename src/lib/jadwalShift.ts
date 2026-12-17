/**
 * JADWAL KERJA 3 ORANG (beta) — satu sumber logika jadwal shift, tukar shift & tukar libur.
 *
 * Pola (toko buka 10.00–24.00):
 * - 1 pegawai "sore tetap" (mis. Jody): Sore 15.00–24.00, 6 hari kerja, libur 1×/minggu.
 * - 2 pegawai "bergiliran" (mis. Galang & Abid): kerja 2 hari, libur 1 hari, tidak pernah libur bersamaan.
 *   - Hanya satu yang masuk → dia Full 10.00–24.00.
 *   - Keduanya masuk & pegawai sore masuk → satu Full, satu Pagi 10.00–17.00.
 *   - Keduanya masuk & pegawai sore libur → satu Full, satu Sore (menggantikan).
 *   Siapa yang Full di hari "keduanya masuk" bergantian tetap → pola 6 hari yang mudah dihafal:
 *   Bergiliran 1: Full–Full, libur, Full–Pagi, libur · Bergiliran 2: Pagi–Full, libur, Full–Full, libur.
 *   Hari pegawai sore libur: yang Pagi jadi Sore.
 * - Libur pegawai sore = hari "keduanya masuk" pertama di Senin–Jumat minggu itu (jam 15–24 tetap berdua).
 *
 * Tukar (wajib disetujui rekan, maks. 1× per jenis per orang per bulan):
 * - Tukar shift: di satu tanggal, dua orang yang sama-sama masuk saling bertukar shift.
 * - Tukar libur: tanggal X pemohon libur & rekan memegang shift pemohon; tanggal balasan Y sebaliknya.
 *   Jumlah hari libur keduanya tetap.
 */
import type { WarnaIkon } from "../ui/foundations/tokens";
import { dariYmd, toLocalYmd } from "./dateLocal";

export type KodeShift = "FULL" | "PAGI" | "SORE" | "LIBUR";

export const INFO_SHIFT: Record<KodeShift, { label: string; jam: string; mulai: number; selesai: number; jamKerja: number; warna: WarnaIkon; teksAbsen: string }> = {
  FULL: { label: "Full", jam: "10.00–24.00", mulai: 10, selesai: 24, jamKerja: 14, warna: "indigo", teksAbsen: "Shift Full" },
  PAGI: { label: "Pagi", jam: "10.00–17.00", mulai: 10, selesai: 17, jamKerja: 7, warna: "teal", teksAbsen: "Shift Pagi" },
  SORE: { label: "Sore", jam: "15.00–24.00", mulai: 15, selesai: 24, jamKerja: 9, warna: "orange", teksAbsen: "Shift Sore" },
  LIBUR: { label: "Libur", jam: "", mulai: 0, selesai: 0, jamKerja: 0, warna: "red", teksAbsen: "Libur" },
};

/** Jam buka & tutup toko (untuk cakupan jaga). */
export const JAM_BUKA = 10;
export const JAM_TUTUP = 24;

export interface PegawaiJadwal {
  email: string;
  nama: string;
}

export interface ConfigJadwal {
  /** "2" = format lama (bawaan), "3" = 3 orang (beta) */
  format: "2" | "3";
  /** Pegawai shift sore tetap */
  sore?: PegawaiJadwal | null;
  /** Dua pegawai bergiliran (kerja 2 hari, libur 1 hari) */
  gilir?: PegawaiJadwal[];
  /** YYYY-MM-DD: hari pertama siklus, pegawai bergiliran pertama libur */
  mulai?: string;
  /** Tanggal yang peran jaga toko / kurirnya dibalik (diatur owner / super admin) */
  peranDibalik?: string[];
  /** Ubah jadwal darurat oleh owner / super admin (sakit, pengganti): tanggal → email → shift. Mengalahkan jadwal dasar & tukar. */
  ubahJadwal?: Record<string, Record<string, KodeShift>>;
  /** Sudah dirilis ke semua admin (tombol sekali pakai di Pengaturan › Jadwal kerja). Sebelum itu hanya owner / super admin. */
  rilis?: boolean;
  rilisAt?: number;
  rilisOleh?: string;
  diubahAt?: number;
  diubahOleh?: string;
}

export const CONFIG_KOSONG: ConfigJadwal = { format: "2" };

export type StatusTukar = "MENUNGGU" | "DISETUJUI" | "DITOLAK" | "DIBATALKAN";
export type JenisTukar = "SHIFT" | "LIBUR";

export interface TukarShift {
  id: string;
  jenis: JenisTukar;
  /** "YYYY-MM" bulan tanggal utama (kuota 1× per bulan) */
  bulan: string;
  /** Tanggal utama */
  tanggal: string;
  /** Tanggal balasan (khusus tukar libur) */
  tanggalBalas?: string;
  pemohon: string;
  rekan: string;
  /** Shift sebelum ditukar di tanggal utama */
  shiftPemohon: KodeShift;
  shiftRekan: KodeShift;
  /** Shift sebelum ditukar di tanggal balasan (tukar libur) */
  shiftPemohonBalas?: KodeShift;
  shiftRekanBalas?: KodeShift;
  status: StatusTukar;
  dibuatAt: number;
  dibuatOleh: string;
  dijawabAt?: number;
  dijawabOleh?: string;
}

export interface BarisJadwal {
  email: string;
  nama: string;
  shift: KodeShift;
  /** Peran tetap dalam pola */
  peran: "gilir" | "sore";
  /** Tukar disetujui yang mengubah shift orang ini di tanggal tsb */
  tukar?: TukarShift;
  /** Shift diubah owner / super admin (ubah jadwal darurat) */
  diubah?: boolean;
}

// ---------- utilitas tanggal ----------
const MS_HARI = 86400000;
const hariKe = (ymd: string) => {
  const d = dariYmd(ymd);
  return d ? Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / MS_HARI) : NaN;
};
const mod = (n: number, m: number) => ((n % m) + m) % m;
export const tambahHari = (ymd: string, n: number) => {
  const d = dariYmd(ymd) || new Date();
  return toLocalYmd(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
};
/** Senin minggu tanggal ini. */
export const seninDari = (ymd: string) => {
  const d = dariYmd(ymd) || new Date();
  return tambahHari(toLocalYmd(d), -mod(d.getDay() - 1, 7));
};
export const bulanDari = (ymd: string) => ymd.slice(0, 7);

/** Nama tampil dari email: "galang.urban@x" → "Galang". */
export const namaDariEmail = (email?: string) => {
  const dasar = String(email || "").split("@")[0].replace(/[0-9._-]+/g, " ").trim().split(/\s+/)[0] || "Pegawai";
  return dasar.charAt(0).toUpperCase() + dasar.slice(1).toLowerCase();
};

/** Konfigurasi 3 orang lengkap & bisa dipakai. */
export const configSiap = (c?: ConfigJadwal | null): c is ConfigJadwal & { sore: PegawaiJadwal; gilir: PegawaiJadwal[]; mulai: string } =>
  !!c && c.format === "3" && !!c.sore?.email && Array.isArray(c.gilir) && c.gilir.length === 2 && !!c.gilir[0]?.email && !!c.gilir[1]?.email && !!c.mulai && !Number.isNaN(hariKe(c.mulai));

// ---------- jadwal dasar ----------
/** Posisi hari dalam siklus 3 hari: 0 = gilir[0] libur, 1 = gilir[1] libur, 2 = keduanya masuk. */
const posisi = (c: ConfigJadwal & { mulai: string }, ymd: string) => mod(hariKe(ymd) - hariKe(c.mulai), 3);

const cacheMinggu = new Map<string, Record<string, Record<string, KodeShift>>>();

/** Jadwal dasar satu minggu (Sen–Min) — tanpa tukar. Kunci: tanggal → email → shift. */
function jadwalMingguDasar(c: ConfigJadwal & { sore: PegawaiJadwal; gilir: PegawaiJadwal[]; mulai: string }, senin: string) {
  const kunci = `${c.mulai}|${c.gilir[0].email}|${c.gilir[1].email}|${c.sore.email}|${senin}`;
  const ada = cacheMinggu.get(kunci);
  if (ada) return ada;
  const [g0, g1] = [c.gilir[0].email, c.gilir[1].email];
  const sore = c.sore.email;
  const hari = Array.from({ length: 7 }, (_, i) => tambahHari(senin, i));
  const hasil: Record<string, Record<string, KodeShift>> = {};
  const liburSore = hari.find((h) => posisi(c, h) === 2 && (dariYmd(h)?.getDay() ?? 0) >= 1 && (dariYmd(h)?.getDay() ?? 0) <= 5);
  for (const h of hari) {
    const p = posisi(c, h);
    const r: Record<string, KodeShift> = { [sore]: h === liburSore ? "LIBUR" : "SORE" };
    if (p === 0) { r[g0] = "LIBUR"; r[g1] = "FULL"; }
    else if (p === 1) { r[g1] = "LIBUR"; r[g0] = "FULL"; }
    else {
      // Hari keduanya masuk: Full bergantian tiap siklus 3 hari (pola 6 hari), yang lain Pagi (Sore bila pegawai sore libur)
      const full = mod(Math.floor((hariKe(h) - hariKe(c.mulai)) / 3), 2) === 0 ? g0 : g1;
      r[full] = "FULL";
      r[full === g0 ? g1 : g0] = r[sore] === "LIBUR" ? "SORE" : "PAGI";
    }
    hasil[h] = r;
  }
  if (cacheMinggu.size > 200) cacheMinggu.clear();
  cacheMinggu.set(kunci, hasil);
  return hasil;
}

/** Urutan orang di jadwal: bergiliran dulu, lalu sore tetap. */
export const daftarOrang = (c: ConfigJadwal & { sore: PegawaiJadwal; gilir: PegawaiJadwal[] }) => [
  { ...c.gilir[0], peran: "gilir" as const },
  { ...c.gilir[1], peran: "gilir" as const },
  { ...c.sore, peran: "sore" as const },
];

/** Shift dasar (tanpa tukar) semua orang di satu tanggal. */
export function shiftDasar(c: ConfigJadwal, ymd: string): Record<string, KodeShift> | null {
  if (!configSiap(c) || hariKe(ymd) < hariKe(c.mulai)) return null;
  return { ...jadwalMingguDasar(c, seninDari(ymd))[ymd] };
}

/** Tukar disetujui yang berlaku, urut waktu dibuat. */
const tukarBerlaku = (tukar: TukarShift[]) => tukar.filter((t) => t.status === "DISETUJUI").sort((a, b) => a.dibuatAt - b.dibuatAt);

/** Jadwal final satu tanggal (dasar + tukar disetujui). Null bila belum ada jadwal. */
export function jadwalHari(c: ConfigJadwal, ymd: string, tukar: TukarShift[] = []): BarisJadwal[] | null {
  const dasar = shiftDasar(c, ymd);
  if (!dasar || !configSiap(c)) return null;
  const s = { ...dasar };
  const sebab: Record<string, TukarShift> = {};
  for (const t of tukarBerlaku(tukar)) {
    if (t.tanggal === ymd && s[t.pemohon] === t.shiftPemohon && s[t.rekan] === t.shiftRekan) {
      s[t.pemohon] = t.shiftRekan; s[t.rekan] = t.shiftPemohon;
      sebab[t.pemohon] = t; sebab[t.rekan] = t;
    }
    if (t.jenis === "LIBUR" && t.tanggalBalas === ymd && t.shiftPemohonBalas && t.shiftRekanBalas
      && s[t.pemohon] === t.shiftPemohonBalas && s[t.rekan] === t.shiftRekanBalas) {
      s[t.pemohon] = t.shiftRekanBalas; s[t.rekan] = t.shiftPemohonBalas;
      sebab[t.pemohon] = t; sebab[t.rekan] = t;
    }
  }
  const ubah = c.ubahJadwal?.[ymd];
  return daftarOrang(c).map((o) => {
    const u = ubah?.[o.email];
    return u
      ? { email: o.email, nama: o.nama, peran: o.peran, shift: u, diubah: true }
      : { email: o.email, nama: o.nama, peran: o.peran, shift: s[o.email] ?? "LIBUR", tukar: sebab[o.email] };
  });
}

/** Shift final satu orang di satu tanggal. */
export const shiftOrang = (c: ConfigJadwal, ymd: string, email: string, tukar: TukarShift[] = []): KodeShift | null => {
  const em = email.toLowerCase().trim();
  return jadwalHari(c, ymd, tukar)?.find((b) => b.email === em)?.shift ?? null;
};

// ---------- peran harian ----------
export type Peran = "JAGA" | "KURIR" | "LIBUR";
export const LABEL_PERAN: Record<Peran, string> = { JAGA: "Jaga toko", KURIR: "Antar/jemput", LIBUR: "Libur" };
export const LABEL_PERAN_PENDEK: Record<Peran, string> = { JAGA: "Jaga", KURIR: "Antar", LIBUR: "" };
/** Warna lencana peran (beda dari warna shift): jaga = biru, antar = hijau */
export const WARNA_PERAN: Record<Exclude<Peran, "LIBUR">, WarnaIkon> = { JAGA: "blue", KURIR: "green" };

type StatPeran = { balik: boolean[]; antar: Record<string, number>; kerja: Record<string, number> };
const cachePeran = new Map<string, StatPeran>();

/**
 * Peran otomatis dibagi merata: tiap hari (sejak awal siklus, dari jadwal dasar) dipilih susunan
 * "Full jaga" atau "Full antar" yang membuat perbandingan hari antar ÷ hari kerja semua orang paling
 * seimbang (dulu genap/ganjil → berkorelasi dengan siklus 3 hari, satu orang jarang kebagian antar).
 */
export function peranDibalikOtomatis(c: ConfigJadwal, ymd: string): boolean {
  if (!configSiap(c)) return false;
  const n = hariKe(ymd) - hariKe(c.mulai);
  if (!(n >= 0) || n > 3700) return false;
  const kunci = `${c.mulai}|${c.gilir[0].email}|${c.gilir[1].email}|${c.sore.email}`;
  let st = cachePeran.get(kunci);
  if (!st) { st = { balik: [], antar: {}, kerja: {} }; cachePeran.set(kunci, st); }
  const s = st;
  while (s.balik.length <= n) {
    const i = s.balik.length;
    const dasar = shiftDasar(c, tambahHari(c.mulai, i)) || {};
    const baris: BarisJadwal[] = daftarOrang(c).map((o) => ({ email: o.email, nama: o.nama, peran: o.peran, shift: dasar[o.email] ?? "LIBUR" }));
    const masuk = baris.filter((b) => b.shift !== "LIBUR");
    masuk.forEach((b) => { s.antar[b.email] = s.antar[b.email] || 0; s.kerja[b.email] = (s.kerja[b.email] || 0) + 1; });
    const selisih = (dibalik: boolean) => {
      const p = peranHari(baris, dibalik);
      const r = Object.keys(s.kerja).map((em) => (s.antar[em] + (p[em] === "KURIR" ? 1 : 0)) / s.kerja[em]);
      return Math.max(...r) - Math.min(...r);
    };
    const a = selisih(false), b = selisih(true);
    const balik = Math.abs(a - b) < 1e-9 ? i % 2 === 1 : b < a;
    const p = peranHari(baris, balik);
    masuk.forEach((x) => { if (p[x.email] === "KURIR") s.antar[x.email]++; });
    s.balik.push(balik);
  }
  return s.balik[n];
}
/** Tanggal yang dibalik manual oleh owner / super admin (kebalikan dari giliran otomatis). */
export const peranDibalikManual = (c: ConfigJadwal, ymd: string) => (c.peranDibalik || []).includes(ymd);
/** Peran hari ini dibalik? (giliran otomatis, lalu dibalik lagi bila ada tukar peran manual) */
export const peranDibalikDi = (c: ConfigJadwal, ymd: string) => peranDibalikOtomatis(c, ymd) !== peranDibalikManual(c, ymd);

/** Jam mulai antar/jemput bila di awal shift dia masih sendirian (null = sejak awal shift). */
export function mulaiAntar(baris: BarisJadwal[], email: string): number | null {
  const b = baris.find((x) => x.email === email);
  if (!b || b.shift === "LIBUR") return null;
  const { mulai, selesai } = INFO_SHIFT[b.shift];
  for (let j = mulai; j < selesai; j++) {
    const n = baris.filter((x) => x.shift !== "LIBUR" && INFO_SHIFT[x.shift].mulai <= j && j < INFO_SHIFT[x.shift].selesai).length;
    if (n >= 2) return j > mulai ? j : null;
  }
  return null;
}

/**
 * Peran tiap orang: hari biasa yang Full jaga toko, yang lain (Pagi / Sore) antar/jemput;
 * `dibalik` = Full antar/jemput, yang lain jaga. Orang yang masuk sendirian selalu jaga.
 */
export function peranHari(baris: BarisJadwal[], dibalik = false): Record<string, Peran> {
  const out: Record<string, Peran> = {};
  baris.forEach((b) => (out[b.email] = "LIBUR"));
  const masuk = baris.filter((b) => b.shift !== "LIBUR");
  if (!masuk.length) return out;
  const utama = masuk.find((b) => b.shift === "FULL") || [...masuk].sort((a, b) => INFO_SHIFT[a.shift].mulai - INFO_SHIFT[b.shift].mulai)[0];
  masuk.forEach((b) => (out[b.email] = (b.email === utama.email) !== dibalik ? "JAGA" : "KURIR"));
  if (masuk.length === 1) out[utama.email] = "JAGA";
  return out;
}

// ---------- cakupan jaga ----------
export interface SegmenCakupan { dari: number; sampai: number; jumlah: number }

/** Jumlah orang jaga per jam 10–24, digabung jadi segmen. */
export function cakupanHari(baris: BarisJadwal[]): SegmenCakupan[] {
  const seg: SegmenCakupan[] = [];
  for (let j = JAM_BUKA; j < JAM_TUTUP; j++) {
    const n = baris.filter((b) => b.shift !== "LIBUR" && INFO_SHIFT[b.shift].mulai <= j && j < INFO_SHIFT[b.shift].selesai).length;
    const akhir = seg[seg.length - 1];
    if (akhir && akhir.jumlah === n) akhir.sampai = j + 1;
    else seg.push({ dari: j, sampai: j + 1, jumlah: n });
  }
  return seg;
}

export const jamTeks = (j: number) => `${String(j).padStart(2, "0")}.00`;

/** Jam kerja satu orang dalam rentang tanggal [dari, sampai]. */
export function jamKerjaRentang(c: ConfigJadwal, email: string, dari: string, sampai: string, tukar: TukarShift[] = []) {
  let jam = 0, hariKerja = 0, libur = 0;
  for (let h = dari; h <= sampai; h = tambahHari(h, 1)) {
    const s = shiftOrang(c, h, email, tukar);
    if (!s) continue;
    if (s === "LIBUR") libur++;
    else { hariKerja++; jam += INFO_SHIFT[s].jamKerja; }
  }
  return { jam, hariKerja, libur };
}

// ---------- aturan tukar ----------
export const KUOTA_TUKAR_PER_BULAN = 1;

/** Pegawai sore tetap hanya bisa memegang Sore / Libur. */
export const bolehPegang = (c: ConfigJadwal, email: string, shift: KodeShift) =>
  shift === "LIBUR" || shift === "SORE" || c.sore?.email !== email;

/** Permintaan menunggu yang tanggalnya (atau tanggal balasannya) sudah lewat: tidak bisa dijawab & tidak memakai kuota. */
export const tukarKedaluwarsa = (t: TukarShift, hariIni: string) =>
  t.status === "MENUNGGU" && (t.tanggal < hariIni || (!!t.tanggalBalas && t.tanggalBalas < hariIni));

/** Sisa kuota tukar (per jenis) seseorang di bulan tsb — menunggu (belum kedaluwarsa) & disetujui ikut dihitung. */
export function sisaKuota(tukar: TukarShift[], email: string, bulan: string, jenis: JenisTukar, hariIni = "") {
  const pakai = tukar.filter((t) => t.jenis === jenis && t.bulan === bulan && (t.status === "DISETUJUI" || (t.status === "MENUNGGU" && !tukarKedaluwarsa(t, hariIni))) && (t.pemohon === email || t.rekan === email)).length;
  return Math.max(0, KUOTA_TUKAR_PER_BULAN - pakai);
}

/** Rekan yang bisa diajak tukar shift di tanggal ini (sama-sama masuk, shift berbeda, boleh memegang). */
export function calonTukarShift(c: ConfigJadwal, baris: BarisJadwal[], pemohon: string) {
  const p = baris.find((b) => b.email === pemohon);
  if (!p || p.shift === "LIBUR") return [];
  return baris.filter((b) => b.email !== pemohon && b.shift !== "LIBUR" && b.shift !== p.shift
    && bolehPegang(c, b.email, p.shift) && bolehPegang(c, pemohon, b.shift));
}

/** Rekan yang bisa menggantikan pemohon di tanggal ini (rekan sedang libur & boleh memegang shift pemohon). */
export function calonTukarLibur(c: ConfigJadwal, baris: BarisJadwal[], pemohon: string) {
  const p = baris.find((b) => b.email === pemohon);
  if (!p || p.shift === "LIBUR") return [];
  return baris.filter((b) => b.email !== pemohon && b.shift === "LIBUR" && bolehPegang(c, b.email, p.shift));
}

/** Tanggal balasan tukar libur: bulan yang sama, mulai hari ini, pemohon libur & rekan masuk (dan bisa ditukar). */
export function calonTanggalBalas(c: ConfigJadwal, tukar: TukarShift[], tanggal: string, pemohon: string, rekan: string, hariIni: string) {
  const bulan = bulanDari(tanggal);
  const out: { tanggal: string; shiftRekan: KodeShift }[] = [];
  const d = dariYmd(tanggal);
  if (!d) return out;
  const awal = `${bulan}-01`;
  const akhir = toLocalYmd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  for (let h = awal > hariIni ? awal : hariIni; h <= akhir; h = tambahHari(h, 1)) {
    if (h === tanggal) continue;
    const b = jadwalHari(c, h, tukar);
    if (!b) continue;
    const sp = b.find((x) => x.email === pemohon)?.shift;
    const sr = b.find((x) => x.email === rekan)?.shift;
    if (sp === "LIBUR" && sr && sr !== "LIBUR" && bolehPegang(c, pemohon, sr)) out.push({ tanggal: h, shiftRekan: sr });
  }
  return out;
}

/** Ringkasan satu tukar dalam kalimat pendek. */
export function teksTukar(t: TukarShift, nama: (email: string) => string, fmt: (ymd: string) => string) {
  const a = nama(t.pemohon), b = nama(t.rekan);
  if (t.jenis === "SHIFT") return `${fmt(t.tanggal)}: ${a} ${INFO_SHIFT[t.shiftPemohon].label} ⇄ ${b} ${INFO_SHIFT[t.shiftRekan].label}`;
  return `${a} libur ${fmt(t.tanggal)} (diganti ${b}), ${a} masuk ${t.tanggalBalas ? fmt(t.tanggalBalas) : "-"} (${b} libur)`;
}

/** Pilihan shift di kartu absen untuk format 3 orang. */
export const OPSI_SHIFT_TIGA = (["FULL", "PAGI", "SORE"] as const).map((k) => ({ key: INFO_SHIFT[k].teksAbsen, kode: k, label: `${INFO_SHIFT[k].label} · ${INFO_SHIFT[k].mulai}–${INFO_SHIFT[k].selesai}` }));

/** Kode shift dari teks shift absen ("Shift Full" → FULL). */
export const kodeDariTeksAbsen = (s: string): KodeShift | null => {
  const l = String(s || "").toLowerCase();
  if (l.includes("full")) return "FULL";
  if (l.includes("pagi")) return "PAGI";
  if (l.includes("sore")) return "SORE";
  if (l.includes("libur")) return "LIBUR";
  return null;
};

// ---------- penjemput unit sewa (pilihan dibatasi peran antar/jemput) ----------
export interface JemputJadwal {
  /** Hari kerja & teks waktu jemput ("Jum 19 Des, 21.30"; toko tutup → jam buka 10.00) */
  tanggal: string;
  waktu: string;
  /** Yang berperan antar/jemput & tersedia di jam itu (orang yang jaga sendirian tidak termasuk) */
  kurir: { email: string; nama: string }[];
  /** Semua yang masuk di jam itu = pilihan penjemput (antar/jemput dulu, lalu jaga toko) */
  pilihan: { email: string; nama: string; peran: "KURIR" | "JAGA" }[];
  /** Hanya satu orang yang masuk (jemput = toko tutup sebentar) */
  sendirian: boolean;
  /** Email semua yang masuk di jam itu */
  masuk: string[];
}

/**
 * Pegawai yang bisa dipilih sebagai penjemput unit sewa saat unit kembali (`ms`): semua yang masuk di jam itu,
 * yang berperan antar/jemput didahulukan. Admin tetap yang memilih (atau pengantar sendiri / penyewa datang sendiri);
 * penjemput ≠ pengantar → bagian ongkir pegawai dibagi 2 (lib/sewa penerimaOngkir).
 * Toko tutup (00.00–10.00) → dihitung jam buka 10.00 hari itu. null = jadwal belum ada.
 */
export function jemputSesuaiJadwal(c: ConfigJadwal, tukar: TukarShift[], ms?: number | null): JemputJadwal | null {
  if (!ms || c.format !== "3" || !configSiap(c)) return null;
  const d = new Date(ms);
  const tanggal = toLocalYmd(d);
  const buka = d.getHours() >= JAM_BUKA;
  const jam = buka ? d.getHours() : JAM_BUKA;
  const baris = jadwalHari(c, tanggal, tukar);
  if (!baris) return null;
  const ada = baris.filter((b) => b.shift !== "LIBUR" && INFO_SHIFT[b.shift].mulai <= jam && jam < INFO_SHIFT[b.shift].selesai);
  const peran = peranHari(baris, peranDibalikDi(c, tanggal));
  const kurir = ada.length > 1 ? ada.filter((b) => peran[b.email] === "KURIR").map((b) => ({ email: b.email, nama: b.nama })) : [];
  const pilihan = ada
    .map((b) => ({ email: b.email, nama: b.nama, peran: (kurir.some((k) => k.email === b.email) ? "KURIR" : "JAGA") as "KURIR" | "JAGA" }))
    .sort((x, y) => (x.peran === "KURIR" ? 0 : 1) - (y.peran === "KURIR" ? 0 : 1));
  const hari = d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });
  const jamMenit = buka ? `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}` : jamTeks(JAM_BUKA);
  return { tanggal, waktu: `${hari}, ${jamMenit}`, kurir, pilihan, sendirian: ada.length === 1, masuk: ada.map((b) => b.email) };
}

// Aturan jemput aktif (format 3 orang, beta: hanya owner / super admin) — dipasang App, dibaca peringatan & rincian sewa
export type AturanJemput = { config: ConfigJadwal; tukar: TukarShift[] } | null;
let aturanJemput: AturanJemput = null;
const pendengarJemput = new Set<() => void>();
export const pasangAturanJemput = (a: AturanJemput) => { aturanJemput = a; pendengarJemput.forEach((f) => f()); };
export const aturanJemputSekarang = () => aturanJemput;
export const langgananAturanJemput = (f: () => void) => { pendengarJemput.add(f); return () => { pendengarJemput.delete(f); }; };
/** Antar/jemput sesuai jadwal memakai aturan aktif (null bila format kerja 3 orang tidak aktif di akun ini). */
export const jemputUntuk = (ms?: number | null) =>
  aturanJemput ? jemputSesuaiJadwal(aturanJemput.config, aturanJemput.tukar, ms) : null;
