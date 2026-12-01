/**
 * BOOKING SEWA PS — koleksi Firestore `booking_sewa` (SSOT).
 *
 * Alur: BARU (dicatat) → KONFIRMASI (sudah DP / sudah dikonfirmasi lewat WA)
 *       → DIAMBIL (tombol "Mulai sewa": baris masuk Pembukuan › Rincian Sewa) | BATAL.
 *
 * Aturan DP (diubah owner 26 Nov 2026):
 * - DP booking aktif TIDAK masuk ke `owner_incomes` (Transaksi › Pemasukan Rental).
 *   DP disimpan di dokumen booking sebagai info & perhitungan Estimasi Pendapatan Booking.
 * - Saat "Mulai sewa": seluruh nilai sewa (FULL, bukan sisa) langsung masuk ke Pembukuan ›
 *   Rincian Sewa (tanpa potongan `_dpBooking`, hanya `_dpBookingInfo` sebagai keterangan).
 * - Hanya booking BATAL + DP HANGUS yang dicatat di `owner_incomes` (kategori "DP Hangus"),
 *   karena sewa batal dan tidak masuk ke Pembukuan.
 * - `sinkronDpBooking` (sesi owner / super admin) otomatis memindahkan DP lama yang terlanjur
 *   masuk ke `owner_incomes`: memulihkan baris Rincian Sewa di `history_pembukuan` & `data/draft`
 *   dari sisa → full, lalu menghapus catatan DP booking lama di `owner_incomes` (idempoten).
 *
 * Hak akses (firestore.rules): semua staf boleh baca / tambah / ubah / batalkan;
 * HAPUS hanya owner & super admin.
 */
import { useEffect, useState } from "react";
import { addDoc, arrayUnion, collection, deleteDoc, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, setDoc, updateDoc, where } from "firebase/firestore";
import { dariYmd, namaHari, tanggalHariKerja } from "./dateLocal";
import { auth, db } from "./firebase";
import { pad, toInt } from "./format";
import { totalBaris } from "./keuangan";
import { rapikanWa, waValid } from "./wa";
import { isDpBooking, jamDurasi, jenisUnit, LAMA_DP_BOOKING, type SewaBerjalan } from "./sewa";

export { LAMA_DP_BOOKING };
import { getSewaPrice, type SewaTable } from "./priceLists";
import { salamWaktu, TOLERANSI_KEMBALI_MENIT } from "./pengingatSewa";

export const KOLEKSI_BOOKING = "booking_sewa";
export const LAMA_PILIH_SENDIRI = "Pilih Sendiri";

export const isLamaPilihSendiri = (lama?: string | null): boolean => {
  const s = String(lama || "").trim().toLowerCase();
  return s === "pilih sendiri" || s === "isi sendiri";
};

/** Label durasi ramah tampilan ("18 Jam" untuk Pilih Sendiri, atau nilai preset seperti "12 JAM"). */
export function labelLamaBooking(b: Pick<BookingSewa, "lamaSewa" | "customDurasi">): string {
  if (isLamaPilihSendiri(b.lamaSewa)) {
    const raw = String(b.customDurasi || "").trim();
    const num = parseFloat(raw.replace(",", "."));
    if (Number.isFinite(num) && num > 0) return `${num} Jam`;
    return LAMA_PILIH_SENDIRI;
  }
  return String(b.lamaSewa || "").trim();
}

export type StatusBooking = "BARU" | "KONFIRMASI" | "DIAMBIL" | "BATAL";
export type JenisPesanBooking = "KONFIRMASI" | "PENGINGAT";

export type DpBooking = {
  nominal: number;
  metode: "TRANSFER" | "CASH";
  bukti?: string;
  ts: number;
  oleh: string;
};

export type BookingSewa = {
  id: string;
  status: StatusBooking;
  nama: string;
  /** No. WA penyewa (08xx) */
  wa: string;
  /** Jenis sewa — pilihan sama dengan Rincian Sewa (mis. "PS4 + TV", "Hanya TV") */
  jenisPS: string;
  /** Lama sewa — pilihan sama dengan Rincian Sewa (mis. "12 JAM", "3 HARI", atau "Pilih Sendiri") */
  lamaSewa: string;
  /** Durasi kustom dalam jam saat lamaSewa === "Pilih Sendiri" (sama seperti _customDurasi di Rincian Sewa) */
  customDurasi?: string;
  /** Harga sewa dasar kustom sebelum ongkir saat lamaSewa === "Pilih Sendiri" (sama seperti _customBase di Rincian Sewa) */
  customHarga?: number;
  /** Tanggal ambil (kalender, YYYY-MM-DD) */
  tanggal: string;
  /** Jam ambil HH:mm */
  jam: string;
  antar: boolean;
  /** Alamat / link sharelok bila diantar */
  alamat?: string;
  /** Perkiraan ongkir antar-jemput */
  ongkir?: number;
  dp?: DpBooking | null;
  catatan?: string;
  sumber: "WA" | "MANUAL";
  /** Teks WhatsApp asli yang ditempel (arsip) */
  teksAsli?: string;
  diingatkan?: { ts: number; oleh: string; jenis: JenisPesanBooking }[];
  dibuatOleh: string;
  dibuatTs: number;
  diubahOleh?: string;
  diubahTs?: number;
  batal?: { alasan: string; oleh: string; ts: number; dp: "HANGUS" | "KEMBALI" | null } | null;
  diambil?: { ts: number; oleh: string; tanggal: string } | null;
};

export type IsiBooking = Omit<BookingSewa, "id" | "status" | "dibuatOleh" | "dibuatTs" | "diubahOleh" | "diubahTs" | "diingatkan" | "batal" | "diambil"> & {
  status?: StatusBooking;
};

export const aktif = (b: Pick<BookingSewa, "status">) => b.status === "BARU" || b.status === "KONFIRMASI";

// ---------------------------------------------------------------- waktu

/** Waktu ambil (ms, kalender lokal). null bila tanggal / jam belum lengkap. */
export function mulaiBooking(b: Pick<BookingSewa, "tanggal" | "jam">): number | null {
  const t = String(b.tanggal || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const j = String(b.jam || "").match(/^(\d{1,2})[:.](\d{2})$/);
  if (!t || !j) return null;
  return new Date(+t[1], +t[2] - 1, +t[3], +j[1], +j[2]).getTime();
}

/** Rentang pakai unit [mulai, selesai] (ms). Selesai = mulai + lama sewa. */
export function rentangBooking(b: Pick<BookingSewa, "tanggal" | "jam" | "lamaSewa" | "customDurasi">): { mulai: number; selesai: number } | null {
  const mulai = mulaiBooking(b);
  const jam = jamDurasi({
    lamaSewa: isLamaPilihSendiri(b.lamaSewa) ? "Isi Sendiri" : b.lamaSewa,
    _customDurasi: b.customDurasi,
  });
  if (mulai === null || !jam) return null;
  return { mulai, selesai: mulai + jam * 3600000 };
}

const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];
const HARI_PANJANG = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const jamTitik = (d: Date) => `${pad(d.getHours())}.${pad(d.getMinutes())}`;
const awalHari = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

/** "Sab, 25 Nov · 22.00" */
export const fmtWaktu = (ms: number) => { const d = new Date(ms); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} · ${jamTitik(d)}`; };

/** "Rab, 25 Nov" */
export const fmtHariTanggal = (ms: number) => { const d = new Date(ms); return `${HARI[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]}`; };

/** "Rabu, 25 Nov 2026" */
export const fmtHariTanggalLengkap = (ms: number) => { const d = new Date(ms); return `${HARI_PANJANG[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };

/** "25 Nov" */
export const fmtTanggalPendek = (ms: number) => { const d = new Date(ms); return `${d.getDate()} ${BULAN[d.getMonth()]}`; };

/** "19.00" */
export const fmtJam = (ms: number) => jamTitik(new Date(ms));

/** "19.00–22.00" (hari sama) atau "19.00 – Kam, 26 Nov 07.00" (beda hari) */
export function fmtRentangSingkat(mulaiMs: number, selesaiMs: number): string {
  const sama = awalHari(mulaiMs) === awalHari(selesaiMs);
  return sama ? `${jamTitik(new Date(mulaiMs))}–${jamTitik(new Date(selesaiMs))}` : `${jamTitik(new Date(mulaiMs))} – ${fmtHariTanggal(selesaiMs)} ${jamTitik(new Date(selesaiMs))}`;
}

/** Label tanggal untuk judul kelompok daftar booking (Hari ini, Besok, 7 hari ke depan, Nanti). */
export function tanggalKelompok(k: KelompokBooking, now: number): string {
  const base = awalHari(now);
  const geser = (n: number) => base + n * 86400000;
  if (k === "HARI_INI") return fmtHariTanggal(base);
  if (k === "BESOK") return fmtHariTanggal(geser(1));
  if (k === "MINGGU_INI") return `${fmtTanggalPendek(geser(2))} – ${fmtTanggalPendek(geser(7))}`;
  if (k === "NANTI") return `mulai ${fmtTanggalPendek(geser(8))}`;
  return "";
}

/** Kelompok daftar: lewat jam ambil, hari ini, besok, 7 hari, nanti. */
export type KelompokBooking = "LEWAT" | "HARI_INI" | "BESOK" | "MINGGU_INI" | "NANTI" | "TANPA_JADWAL";
export function kelompokBooking(b: BookingSewa, now: number): KelompokBooking {
  const m = mulaiBooking(b);
  if (m === null) return "TANPA_JADWAL";
  if (m < now - 30 * 60000) return "LEWAT";
  const selisih = Math.round((awalHari(m) - awalHari(now)) / 86400000);
  if (selisih <= 0) return "HARI_INI";
  if (selisih === 1) return "BESOK";
  if (selisih <= 7) return "MINGGU_INI";
  return "NANTI";
}

/** "hari ini pukul 22.00" / "besok pukul 10.00" / "Sabtu, 27 Nov pukul 10.00" */
function waktuRamah(ms: number, now: number) {
  const d = new Date(ms);
  const selisih = Math.round((awalHari(ms) - awalHari(now)) / 86400000);
  if (selisih === 0) return `hari ini pukul ${jamTitik(d)}`;
  if (selisih === 1) return `besok pukul ${jamTitik(d)}`;
  return `${HARI_PANJANG[d.getDay()]}, ${d.getDate()} ${BULAN[d.getMonth()]} pukul ${jamTitik(d)}`;
}

// ---------------------------------------------------------------- harga

/** Perkiraan harga sewa (tabel harga Edit Rincian atau customHarga jika Pilih Sendiri) + ongkir. */
export function estimasiHarga(b: Pick<BookingSewa, "jenisPS" | "lamaSewa" | "customHarga" | "antar" | "ongkir">, sewa: SewaTable) {
  const dasar = isLamaPilihSendiri(b.lamaSewa) ? toInt(b.customHarga) : getSewaPrice(sewa, b.jenisPS, b.lamaSewa);
  const ongkir = b.antar ? toInt(b.ongkir) : 0;
  return { dasar, ongkir, total: dasar + ongkir };
}

export type RentangEstimasiBooking = "SEMUA" | "HARI_INI" | "MINGGU" | "BULAN";

export type ItemEstimasiBooking = {
  booking: BookingSewa;
  dasar: number;
  ongkir: number;
  total: number;
  dp: number;
  sisa: number;
  pasti: boolean;
  tanpaHarga: boolean;
};

export type RingkasanEstimasiBooking = {
  jumlahBooking: number;
  totalEstimasi: number;
  totalSewa: number;
  totalOngkir: number;
  dpMasuk: number;
  dpCount: number;
  sisaPelunasan: number;
  pastiTotal: number;
  pastiCount: number;
  belumPastiTotal: number;
  belumPastiCount: number;
  tanpaHargaCount: number;
  items: ItemEstimasiBooking[];
};

/**
 * Hitung estimasi pendapatan dari booking aktif (khusus tampilan Super Admin).
 * Menggunakan SSOT `estimasiHarga(b, sewaTable)` untuk harga sewa + ongkir.
 */
export function hitungEstimasiBooking(
  bookings: BookingSewa[],
  sewaTable: SewaTable,
  rentang: RentangEstimasiBooking,
  now = Date.now()
): RingkasanEstimasiBooking {
  const todayStart = awalHari(now);
  const nowDate = new Date(now);
  const prefixBulan = `${nowDate.getFullYear()}-${pad(nowDate.getMonth() + 1)}-`;

  const cocokRentang = (b: BookingSewa): boolean => {
    if (rentang === "SEMUA") return true;
    const m = mulaiBooking(b);
    if (rentang === "BULAN") {
      return String(b.tanggal || "").startsWith(prefixBulan);
    }
    if (m === null) return false;
    const selisihHari = Math.round((awalHari(m) - todayStart) / 86400000);
    if (rentang === "HARI_INI") return selisihHari === 0;
    // MINGGU: hari ini s.d. 7 hari ke depan
    return selisihHari >= 0 && selisihHari <= 7;
  };

  const list = bookings
    .filter((b) => aktif(b) && cocokRentang(b))
    .sort((a, c) => (mulaiBooking(a) ?? Infinity) - (mulaiBooking(c) ?? Infinity));

  let totalEstimasi = 0;
  let totalSewa = 0;
  let totalOngkir = 0;
  let dpMasuk = 0;
  let dpCount = 0;
  let sisaPelunasan = 0;
  let pastiTotal = 0;
  let pastiCount = 0;
  let belumPastiTotal = 0;
  let belumPastiCount = 0;
  let tanpaHargaCount = 0;
  const items: ItemEstimasiBooking[] = [];

  list.forEach((b) => {
    const h = estimasiHarga(b, sewaTable);
    const dp = b.dp && toInt(b.dp.nominal) > 0 ? toInt(b.dp.nominal) : 0;
    const tanpaHarga = h.dasar <= 0;
    const total = tanpaHarga ? Math.max(h.total, dp) : h.total;
    const sisa = Math.max(0, total - dp);
    const pasti = b.status === "KONFIRMASI" || dp > 0;

    totalEstimasi += total;
    totalSewa += h.dasar;
    totalOngkir += h.ongkir;
    if (dp > 0) {
      dpMasuk += dp;
      dpCount++;
    }
    sisaPelunasan += sisa;
    if (pasti) {
      pastiTotal += total;
      pastiCount++;
    } else {
      belumPastiTotal += total;
      belumPastiCount++;
    }
    if (tanpaHarga) tanpaHargaCount++;

    items.push({ booking: b, dasar: h.dasar, ongkir: h.ongkir, total, dp, sisa, pasti, tanpaHarga });
  });

  return {
    jumlahBooking: list.length,
    totalEstimasi,
    totalSewa,
    totalOngkir,
    dpMasuk,
    dpCount,
    sisaPelunasan,
    pastiTotal,
    pastiCount,
    belumPastiTotal,
    belumPastiCount,
    tanpaHargaCount,
    items,
  };
}

// ---------------------------------------------------------------- cek bentrok

export type SumberUnit = "PS3" | "PS4" | "PS5" | "TV" | "PORTABEL";
export type Kapasitas = { ps3: number; ps4: number; ps5: number; tv: number; portabel: number };
export const URUTAN_SUMBER_UNIT: SumberUnit[] = ["PS5", "PS4", "PS3", "PORTABEL", "TV"];
const KUNCI_KAPASITAS: Record<SumberUnit, keyof Kapasitas> = { PS3: "ps3", PS4: "ps4", PS5: "ps5", TV: "tv", PORTABEL: "portabel" };
export const LABEL_UNIT: Record<SumberUnit, string> = { PS3: "PS3", PS4: "PS4", PS5: "PS5", TV: "TV", PORTABEL: "PS portabel" };
export const LABEL_UNIT_PENDEK: Record<SumberUnit, string> = { PS3: "PS3", PS4: "PS4", PS5: "PS5", TV: "TV", PORTABEL: "Portabel" };
export const kapasitasSumber = (k: Kapasitas, u: SumberUnit): number => Math.max(0, Number(k[KUNCI_KAPASITAS[u]]) || 0);

/** Unit fisik yang dipakai satu jenis sewa ("PS4 + TV" = PS4 + TV). */
export function unitDipakai(jenisPS: unknown): SumberUnit[] {
  const u = jenisUnit(jenisPS);
  const out: SumberUnit[] = [];
  if (u.konsol) out.push(u.konsol);
  if (u.tv) out.push("TV");
  if (u.portabel) out.push("PORTABEL");
  return out;
}

/**
 * "penuh" = unit benar-benar kurang menurut jam kembali terjadwal.
 * "mepet" = unit cukup bila sewa sebelumnya kembali tepat waktu; kurang hanya bila penyewa
 * memakai toleransi telat (TOLERANSI_KEMBALI_MENIT) — cukup diingatkan, bukan bentrok.
 */
export type Bentrok = { unit: SumberUnit; kapasitas: number; terpakai: number; penyebab: string[]; jenis: "penuh" | "mepet" };
export type PemakaianUnit = { mulai: number; selesai: number; unit: SumberUnit[]; label: string };

/** Daftar seluruh interval pemakaian unit aktif (booking aktif + sewa berjalan, dengan toleransi kembali opsional). */
export function bangunPemakaianUnit(o: {
  bookings: BookingSewa[];
  berjalan: SewaBerjalan[];
  now: number;
  excludeBookingId?: string;
  toleransiMs?: number;
}): PemakaianUnit[] {
  const tol = o.toleransiMs ?? TOLERANSI_KEMBALI_MENIT * 60000;
  const lain: PemakaianUnit[] = [];
  o.bookings.forEach((x) => {
    if (!aktif(x) || (o.excludeBookingId && x.id === o.excludeBookingId)) return;
    const rx = rentangBooking(x);
    if (!rx) return;
    lain.push({
      mulai: rx.mulai,
      selesai: rx.selesai + tol,
      unit: unitDipakai(x.jenisPS),
      label: `Booking ${x.nama || "tanpa nama"} · ${fmtWaktu(rx.mulai)}`,
    });
  });
  o.berjalan.forEach((s) => {
    const mulai = s.mulaiMs ?? o.now;
    // Belum kembali: dianggap terpakai minimal sampai sekarang
    const selesai = Math.max((s.endMs ?? o.now) + tol, s.isDone && !s.isVerified ? o.now + tol : 0);
    lain.push({
      mulai,
      selesai,
      unit: unitDipakai(s.jenis),
      label: `Sewa jalan ${s.namaPenyewa}${s.endMs ? ` · kembali ${fmtWaktu(s.endMs)}` : ""}`,
    });
  });
  return lain;
}

/**
 * Cek apakah unit untuk booking `b` masih tersedia di rentang waktunya, dengan menghitung
 * booking aktif lain + unit yang sedang disewa (belum kembali).
 * Dihitung dua kali: tanpa toleransi kembali (bentrok "penuh") dan dengan toleransi (bentrok "mepet").
 * Unit dengan kapasitas 0 (belum diatur owner) tidak dicek.
 */
export function cekBentrok(
  b: Pick<BookingSewa, "id" | "jenisPS" | "tanggal" | "jam" | "lamaSewa" | "customDurasi"> & { id?: string },
  o: { bookings: BookingSewa[]; berjalan: SewaBerjalan[]; kapasitas: Kapasitas; now: number }
): Bentrok[] {
  const r = rentangBooking(b);
  if (!r) return [];
  const hitung = (tol: number) => {
    const awal = r.mulai;
    const akhir = r.selesai + tol;
    const lain = bangunPemakaianUnit({ bookings: o.bookings, berjalan: o.berjalan, now: o.now, excludeBookingId: b.id, toleransiMs: tol });
    const out = new Map<SumberUnit, { kapasitas: number; terpakai: number; penyebab: string[] }>();
    unitDipakai(b.jenisPS).forEach((unit) => {
      const kapasitas = kapasitasSumber(o.kapasitas, unit);
      if (kapasitas <= 0) return;
      const tumpang = lain.filter((p) => p.unit.includes(unit) && p.mulai < akhir && p.selesai > awal);
      if (!tumpang.length) return;
      // Pemakaian maksimum bersamaan di dalam rentang booking (dicek di setiap titik mulai)
      const titik = [awal, ...tumpang.map((p) => Math.max(awal, p.mulai))];
      let maks = 0;
      titik.forEach((t) => {
        const n = tumpang.filter((p) => p.mulai <= t && p.selesai > t).length;
        if (n > maks) maks = n;
      });
      if (maks + 1 > kapasitas) out.set(unit, { kapasitas, terpakai: maks, penyebab: tumpang.map((p) => p.label) });
    });
    return out;
  };

  const penuh = hitung(0);
  const denganToleransi = hitung(TOLERANSI_KEMBALI_MENIT * 60000);
  const hasil: Bentrok[] = [];
  unitDipakai(b.jenisPS).forEach((unit) => {
    const x = penuh.get(unit);
    if (x) { hasil.push({ unit, ...x, jenis: "penuh" }); return; }
    const y = denganToleransi.get(unit);
    if (y) hasil.push({ unit, ...y, jenis: "mepet" });
  });
  return hasil;
}

/** Bentrok yang benar-benar membuat unit kurang (bukan sekadar mepet toleransi). */
export const adaBentrokPenuh = (list: Bentrok[]) => list.some((x) => x.jenis === "penuh");

/** Kalimat peringatan untuk satu bentrok. */
export const teksBentrok = (x: Bentrok) =>
  x.jenis === "penuh"
    ? `${LABEL_UNIT[x.unit]} kurang: ${x.terpakai} dari ${x.kapasitas} unit masih terpakai di jam itu.`
    : `${LABEL_UNIT[x.unit]} mepet: unit sebelumnya kembali dekat jam ambil. Aman bila kembali tepat waktu, tapi penyewa masih boleh telat sampai ${TOLERANSI_KEMBALI_MENIT / 60} jam.`;

// ---------------------------------------------------------------- slot kosong

/** Jam operasional ambil unit: 10.00 – 23.00 WIB (14 slot per hari). */
export const JAM_SLOT_OPERASIONAL = [10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23] as const;

export type InfoSlotJam = {
  jam: number;
  jamTeks: string;
  mulaiMs: number;
  selesaiMs: number;
  kapasitas: number;
  terpakai: number;
  sisa: number;
  lewat: boolean;
  penghalang: string[];
};

export type RingkasanHariSlot = {
  tanggal: string;
  hariPendek: string;
  tanggalAngka: number;
  bulanPendek: string;
  isHariIni: boolean;
  tersediaJam: number;
  totalJamAktif: number;
  maksSisa: number;
  status: "kosong" | "terbatas" | "penuh" | "lewat";
  jumlahBooking: number;
};

/** Tanggal YYYY-MM-DD digeser `deltaHari` dari `tanggal` lokal. */
export function geserTanggalYmd(tanggal: string, deltaHari: number): string {
  const m = String(tanggal || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const base = m ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date();
  return ymd(new Date(base.getFullYear(), base.getMonth(), base.getDate() + deltaHari));
}

/** Timestamp lokal pukul 00.00 dari YYYY-MM-DD. */
export function tanggalKeMs(tanggal: string): number {
  const m = String(tanggal || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : awalHari(Date.now());
}

/** Tanggal hari ini (kalender lokal YYYY-MM-DD). */
export const hariIniYmd = (now = Date.now()) => ymd(new Date(now));

/** Hitung ketersediaan slot per jam (10.00–23.00) untuk kombinasi unit + durasi pada tanggal tertentu. */
export function hitungSlotHari(o: {
  tanggal: string;
  unitList: SumberUnit[];
  durasiJam: number;
  pemakaian: PemakaianUnit[];
  kapasitas: Kapasitas;
  now: number;
}): InfoSlotJam[] {
  const m = String(o.tanggal || "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m || !o.unitList.length || o.durasiJam <= 0) return [];
  const y = +m[1], mo = +m[2] - 1, d = +m[3];
  const tol = TOLERANSI_KEMBALI_MENIT * 60000;
  const durMs = o.durasiJam * 3600000;

  return JAM_SLOT_OPERASIONAL.map((jam) => {
    const mulaiMs = new Date(y, mo, d, jam, 0).getTime();
    const selesaiMs = mulaiMs + durMs;
    const akhir = selesaiMs + tol;
    const lewat = mulaiMs < o.now - 15 * 60000;

    let kapMin = Infinity;
    let sisaMin = Infinity;
    let terpakaiMax = 0;
    const penghalangSet = new Set<string>();

    o.unitList.forEach((u) => {
      const kap = kapasitasSumber(o.kapasitas, u);
      const tumpang = o.pemakaian.filter((p) => p.unit.includes(u) && p.mulai < akhir && p.selesai > mulaiMs);
      const titik = [mulaiMs, ...tumpang.map((p) => Math.max(mulaiMs, p.mulai))];
      let maks = 0;
      titik.forEach((t) => {
        const n = tumpang.filter((p) => p.mulai <= t && p.selesai > t).length;
        if (n > maks) maks = n;
      });
      const sisaU = Math.max(0, kap - maks);
      if (kap < kapMin) kapMin = kap;
      if (sisaU < sisaMin) sisaMin = sisaU;
      if (maks > terpakaiMax) terpakaiMax = maks;
      if (sisaU <= 0 || tumpang.length) {
        tumpang.forEach((p) => penghalangSet.add(p.label));
      }
    });

    const kapasitasEfektif = Number.isFinite(kapMin) ? kapMin : 0;
    const sisa = kapasitasEfektif > 0 && Number.isFinite(sisaMin) ? sisaMin : 0;

    return {
      jam,
      jamTeks: `${pad(jam)}:00`,
      mulaiMs,
      selesaiMs,
      kapasitas: kapasitasEfektif,
      terpakai: Math.min(kapasitasEfektif, Math.max(0, kapasitasEfektif - sisa, terpakaiMax)),
      sisa,
      lewat,
      penghalang: Array.from(penghalangSet),
    };
  });
}

/** Ringkasan rentang jam kosong yang mudah dibaca ("10.00–15.00 · 19.00–23.00"). */
export function ringkasanRentangKosong(slots: InfoSlotJam[]): string {
  const aktifSlots = slots.filter((s) => !s.lewat);
  if (!aktifSlots.length) return "Jam operasional hari ini sudah lewat";
  const bebas = aktifSlots.filter((s) => s.sisa > 0);
  if (!bebas.length) return "Tidak ada slot kosong di tanggal ini";
  if (bebas.length === aktifSlots.length) {
    const a = aktifSlots[0].jam;
    const b = aktifSlots[aktifSlots.length - 1].jam;
    return a === b ? `Tersedia pukul ${pad(a)}.00` : `Tersedia sepanjang hari (${pad(a)}.00–${pad(b)}.00)`;
  }
  const rentang: [number, number][] = [];
  bebas.forEach((s) => {
    const last = rentang[rentang.length - 1];
    if (last && s.jam === last[1] + 1) last[1] = s.jam;
    else rentang.push([s.jam, s.jam]);
  });
  return rentang.map(([a, b]) => (a === b ? `${pad(a)}.00` : `${pad(a)}.00–${pad(b)}.00`)).join(" · ");
}

/** Ringkasan ketersediaan beberapa hari berturut-turut untuk strip kalender iOS 27. */
export function ringkasanStripHari(o: {
  mulaiTanggal: string;
  jumlahHari: number;
  unitList: SumberUnit[];
  durasiJam: number;
  pemakaian: PemakaianUnit[];
  bookings: BookingSewa[];
  kapasitas: Kapasitas;
  now: number;
}): RingkasanHariSlot[] {
  const today = hariIniYmd(o.now);
  const countByDate = new Map<string, number>();
  o.bookings.forEach((b) => {
    if (!aktif(b) || !b.tanggal) return;
    countByDate.set(b.tanggal, (countByDate.get(b.tanggal) || 0) + 1);
  });

  const out: RingkasanHariSlot[] = [];
  for (let i = 0; i < o.jumlahHari; i++) {
    const tgl = geserTanggalYmd(o.mulaiTanggal, i);
    const d = new Date(tanggalKeMs(tgl));
    const slots = hitungSlotHari({
      tanggal: tgl,
      unitList: o.unitList,
      durasiJam: o.durasiJam,
      pemakaian: o.pemakaian,
      kapasitas: o.kapasitas,
      now: o.now,
    });
    const aktifSlots = slots.filter((s) => !s.lewat);
    const bebas = aktifSlots.filter((s) => s.sisa > 0);
    const maksSisa = bebas.reduce((mx, s) => Math.max(mx, s.sisa), 0);
    const status: RingkasanHariSlot["status"] =
      aktifSlots.length === 0
        ? "lewat"
        : bebas.length === 0
          ? "penuh"
          : bebas.length >= Math.ceil(aktifSlots.length * 0.5)
            ? "kosong"
            : "terbatas";
    out.push({
      tanggal: tgl,
      hariPendek: HARI[d.getDay()],
      tanggalAngka: d.getDate(),
      bulanPendek: BULAN[d.getMonth()],
      isHariIni: tgl === today,
      tersediaJam: bebas.length,
      totalJamAktif: aktifSlots.length,
      maksSisa,
      status,
      jumlahBooking: countByDate.get(tgl) || 0,
    });
  }
  return out;
}

/** Cari slot kosong pertama mulai dari tanggal & jam tertentu (hingga `maksHari` hari ke depan). */
export function cariSlotKosongBerikutnya(o: {
  dariTanggal: string;
  dariJam?: number;
  unitList: SumberUnit[];
  durasiJam: number;
  pemakaian: PemakaianUnit[];
  kapasitas: Kapasitas;
  now: number;
  maksHari?: number;
}): { tanggal: string; slot: InfoSlotJam } | null {
  const maks = o.maksHari ?? 14;
  for (let i = 0; i <= maks; i++) {
    const tgl = geserTanggalYmd(o.dariTanggal, i);
    const slots = hitungSlotHari({
      tanggal: tgl,
      unitList: o.unitList,
      durasiJam: o.durasiJam,
      pemakaian: o.pemakaian,
      kapasitas: o.kapasitas,
      now: o.now,
    });
    const cocok = slots.find((s) => !s.lewat && s.sisa > 0 && (i > 0 || o.dariJam === undefined || s.jam > o.dariJam));
    if (cocok) return { tanggal: tgl, slot: cocok };
  }
  return null;
}

/** Petakan pilihan unit di panel Slot Kosong ke label `jenisPS` yang valid di tabel harga. */
export function pilihJenisSewaDariUnit(unit: SumberUnit, paket: "UNIT" | "TV" | "PORTABEL", jenisOptions: string[]): string {
  if (unit === "TV") return jenisOptions.find((j) => jenisUnit(j).hanyaTv) || "Hanya TV";
  if (unit === "PORTABEL") return jenisOptions.find((j) => jenisUnit(j).portabel && jenisUnit(j).konsol === "PS4") || jenisOptions.find((j) => jenisUnit(j).portabel) || "PS4 Portable";
  if (paket === "TV") return jenisOptions.find((j) => jenisUnit(j).konsol === unit && jenisUnit(j).tv && !jenisUnit(j).portabel) || `${unit} + TV`;
  if (paket === "PORTABEL") return jenisOptions.find((j) => jenisUnit(j).konsol === unit && jenisUnit(j).portabel) || `${unit} Portable`;
  return jenisOptions.find((j) => jenisUnit(j).konsol === unit && !jenisUnit(j).tv && !jenisUnit(j).portabel) || unit;
}

// ---------------------------------------------------------------- pesan WhatsApp

const rpRapat = (n: number) => "Rp" + new Intl.NumberFormat("id-ID").format(n);
const sapaan = (nama: string) => {
  const n = String(nama || "").trim().split(/\s+/)[0];
  return n ? `Kak ${n.charAt(0).toUpperCase()}${n.slice(1).toLowerCase()}` : "Kak";
};

/** Pesan WA untuk penyewa: konfirmasi booking tercatat, atau pengingat jadi sewa / tidak. */
export function pesanBooking(b: BookingSewa, jenis: JenisPesanBooking, now = Date.now()): string {
  const m = mulaiBooking(b);
  const kapan = m !== null ? waktuRamah(m, now) : "sesuai jadwal";
  const unit = `*${b.jenisPS} · ${labelLamaBooking(b).toLowerCase()}*`;
  const cara = b.antar ? "diantar ke alamat Kakak" : "diambil di toko";
  const dp = b.dp && b.dp.nominal > 0 ? `DP ${rpRapat(b.dp.nominal)} sudah kami terima. ` : "";
  const salam = `Selamat ${salamWaktu(new Date(now))} ${sapaan(b.nama)} 🙏🏻`;
  const isi =
    jenis === "KONFIRMASI"
      ? [
          `Booking sewa ${unit} untuk ${kapan} (${cara}) sudah kami catat ✅`,
          `${dp}Jangan lupa siapkan KTP + SIM/STNK untuk jaminan ya kak.`,
        ]
      : [
          `Kami dari URBAN mau mengingatkan booking sewa ${unit} ${kapan} (${cara}).`,
          `${dp}Apakah jadi sewa kak? Mohon balas ya, supaya unitnya kami siapkan 🎮`,
        ];
  return [salam, "", ...isi, "", "Terima kasih 🙏🏻", "URBAN PlayStation Lampung"].join("\n");
}

// ---------------------------------------------------------------- baca teks WhatsApp

export type HasilBaca = {
  isi: Partial<Pick<BookingSewa, "nama" | "wa" | "jenisPS" | "lamaSewa" | "tanggal" | "jam" | "antar" | "alamat">>;
  /** Field yang tidak terbaca / perlu dicek admin */
  kosong: ("nama" | "wa" | "jenisPS" | "lamaSewa" | "tanggal" | "jam" | "antar")[];
  /** Catatan pembacaan (mis. jam tanpa pagi/malam) */
  ragu: string[];
};

const BULAN_ID: Record<string, number> = {
  jan: 0, januari: 0, feb: 1, februari: 1, mar: 2, maret: 2, apr: 3, april: 3, mei: 4, jun: 5, juni: 5,
  jul: 6, juli: 6, agu: 7, agt: 7, agus: 7, agustus: 7, sep: 8, sept: 8, september: 8, okt: 9, oktober: 9,
  nov: 10, nop: 10, november: 10, des: 11, desember: 11,
};
const HARI_ID: Record<string, number> = { minggu: 0, senin: 1, selasa: 2, rabu: 3, kamis: 4, jumat: 5, "jum'at": 5, sabtu: 6 };
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

/** Isian template yang tidak diubah penyewa: "( tv/ protabel)", "PS3 / PS4 / PS5", "ya/tidak". */
function isianKosong(v: string): boolean {
  const s = v.trim().toLowerCase().replace(/https?:\/\/\S+/g, "").trim();
  if (!s) return !/https?:\/\//i.test(v);
  if (/^\(.*\)$/.test(s)) return true;
  if (/^(ya\s*\/\s*tidak|tidak\s*\/\s*ya)$/.test(s)) return true;
  if ((s.match(/\//g) || []).length >= 2) return true; // daftar pilihan "PS3 / PS4 / PS5"
  if (/^\(contoh/.test(s) || /^contoh/.test(s)) return true;
  return false;
}

/** Jenis sewa dari teks bebas ("PS4 + TV", "booking TV", "ps 3 protabel") → salah satu pilihan tabel harga. */
export function bacaJenis(teks: string, pilihan: string[]): string | undefined {
  const s = teks.toLowerCase();
  const konsol = /ps\s?5|playstation\s?5/.test(s) ? "PS5" : /ps\s?4|playstation\s?4/.test(s) ? "PS4" : /ps\s?3|playstation\s?3/.test(s) ? "PS3" : null;
  const portabel = /p[ro]{2}t[ae]b[ae]l|portable|portabel|protable/.test(s);
  const tv = /\btv\b|televisi/.test(s) && !/tidak\s+(pakai\s+)?tv|tanpa\s+tv|no\s+tv/.test(s);
  const cocok = (o: string) => {
    const u = jenisUnit(o);
    if (!konsol) return tv && !portabel ? u.hanyaTv : false;
    return u.konsol === konsol && u.tv === tv && u.portabel === portabel;
  };
  return pilihan.find((o) => o !== "Hanya Ongkir" && cocok(o));
}

/** Lama sewa dari teks ("3 hari", "12 jam", "sehari") → pilihan tabel harga bila ada. */
export function bacaLama(teks: string, pilihan: string[]): string | undefined {
  const s = teks.toLowerCase();
  let hasil: string | undefined;
  const hari = s.match(/(\d+)\s*(hari|hr)\b/);
  if (hari) hasil = `${+hari[1]} HARI`;
  else if (/sehari|satu\s+hari/.test(s)) hasil = "1 HARI";
  else if (/seminggu/.test(s)) hasil = "7 HARI";
  else {
    // "12 jam" tapi bukan "tanggal 25 jam 10" (jam diikuti angka = jam ambil)
    const jam = s.match(/(?<!tanggal\s|tgl\s|tgl\.\s)\b(\d{1,2})\s*jam\b(?!\s*\d)/);
    if (jam && +jam[1] > 0 && +jam[1] <= 24) hasil = `${+jam[1]} JAM`;
  }
  if (!hasil) return undefined;
  const sama = pilihan.find((o) => o.toUpperCase() === hasil);
  if (sama) return sama;
  if (hasil === "1 HARI") return pilihan.find((o) => o.toUpperCase() === "24 JAM") || hasil;
  if (hasil === "24 JAM") return pilihan.find((o) => o.toUpperCase() === "1 HARI") || hasil;
  return hasil;
}

/** Jam ambil dari teks ("jam 10 malam", "22.00", "pukul 9 pagi") → "HH:mm". */
export function bacaJam(teks: string): { jam?: string; ragu?: string } {
  const s = teks.toLowerCase();
  const pola = s.match(/(?:jam|pukul|pkl|jm)\s*(\d{1,2})(?:[.:](\d{2}))?\s*(pagi|siang|sore|malam|wib)?/) || s.match(/\b(\d{1,2})[.:](\d{2})\s*(pagi|siang|sore|malam|wib)?/);
  if (!pola) return {};
  let h = +pola[1];
  const m = pola[2] ? +pola[2] : 0;
  const waktu = pola[3];
  if (h > 24 || m > 59) return {};
  const tegas = waktu && waktu !== "wib";
  if (waktu === "malam") h = h === 12 ? 0 : h >= 6 && h < 12 ? h + 12 : h;
  else if (waktu === "sore") h = h < 12 ? h + 12 : h;
  else if (waktu === "siang") h = h >= 1 && h <= 5 ? h + 12 : h;
  else if (waktu === "pagi") h = h === 12 ? 0 : h;
  // Tanpa pagi/malam: toko buka 10.00–24.00, jadi jam 1–9 dibaca siang/malam (13.00–21.00)
  else if (!pola[2] && h >= 1 && h <= 9) h += 12;
  if (h === 24) h = 0;
  const ragu = !tegas && !pola[2] && h >= 10 && h <= 21 && +pola[1] <= 12
    ? `Jam ambil "${pola[0].trim()}" tanpa pagi/siang/malam — dibaca ${pad(h)}.00, cek lagi.`
    : undefined;
  return { jam: `${pad(h)}:${pad(m)}`, ragu };
}

/** Tanggal ambil dari teks ("tanggal 25", "25 Nov", "25/11", "besok", "sabtu") → YYYY-MM-DD. */
export function bacaTanggal(teks: string, now: Date): string | undefined {
  const s = teks.toLowerCase();
  const hariIni = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const geser = (n: number) => ymd(new Date(hariIni.getFullYear(), hariIni.getMonth(), hariIni.getDate() + n));
  if (/\blusa\b/.test(s)) return geser(2);
  if (/\bbesok\b/.test(s)) return geser(1);
  if (/hari\s+ini|malam\s+ini|sekarang/.test(s)) return geser(0);
  // dd/mm(/yy) atau dd-mm
  const angka = s.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/);
  // "25 nov", "tanggal 25 november 2026", "tgl 25"
  const bulan = s.match(/\b(\d{1,2})\s+(jan(?:uari)?|feb(?:ruari)?|mar(?:et)?|apr(?:il)?|mei|jun[i]?|jul[i]?|agu(?:stus)?|agt|agus|sep(?:t|tember)?|okt(?:ober)?|no[vp](?:ember)?|des(?:ember)?)\b(?:\s+(\d{4}))?/);
  const tglSaja = s.match(/\b(?:tanggal|tgl\.?)\s*(\d{1,2})\b/);
  let d: number | undefined, mo: number | undefined, y: number | undefined;
  if (bulan) { d = +bulan[1]; mo = BULAN_ID[bulan[2]] ?? BULAN_ID[bulan[2].slice(0, 3)]; y = bulan[3] ? +bulan[3] : undefined; }
  else if (angka && +angka[2] <= 12) { d = +angka[1]; mo = +angka[2] - 1; y = angka[3] ? (+angka[3] < 100 ? 2000 + +angka[3] : +angka[3]) : undefined; }
  else if (tglSaja) d = +tglSaja[1];
  if (d !== undefined && d >= 1 && d <= 31) {
    let tahun = y ?? hariIni.getFullYear();
    let bln = mo ?? hariIni.getMonth();
    let hasil = new Date(tahun, bln, d);
    // Tanpa bulan / tahun: tanggal yang sudah lewat = bulan / tahun berikutnya
    if (mo === undefined && hasil < hariIni) hasil = new Date(tahun, bln + 1, d);
    else if (y === undefined && hasil < new Date(hariIni.getFullYear(), hariIni.getMonth(), hariIni.getDate() - 7)) hasil = new Date(tahun + 1, bln, d);
    return ymd(hasil);
  }
  // Nama hari: hari itu berikutnya (hari ini bila sama)
  const namaHari = Object.keys(HARI_ID).find((h) => new RegExp(`\\b${h}\\b`).test(s));
  if (namaHari) {
    const target = HARI_ID[namaHari];
    const n = (target - hariIni.getDay() + 7) % 7;
    return geser(n);
  }
  return undefined;
}

/**
 * Baca teks booking dari WhatsApp (template lama / baru, boleh beberapa chat sekaligus).
 * Isian template yang tidak diubah dianggap kosong; info di chat berikutnya ikut dibaca.
 * Hasilnya SELALU dicek admin sebelum disimpan.
 */
export function bacaTeksBooking(teks: string, o: { jenisOptions: string[]; lamaOptions: string[]; now?: Date }): HasilBaca {
  const now = o.now ?? new Date();
  const baris = String(teks || "")
    .split(/\r?\n/)
    // awalan salinan WA: "[15.36, 22/11/2026] Admin: ..."
    .map((l) => l.replace(/^\s*\[\d{1,2}[.:]\d{2}(?:[.:]\d{2})?,\s*\d{1,2}\/\d{1,2}\/\d{2,4}\]\s*[^:]{1,40}:\s*/, "").trim())
    .filter(Boolean);

  const field: Record<string, string> = {};
  const bebas: string[] = [];
  const kunci = (label: string): string | null => {
    const l = label.toLowerCase();
    if (/nama/.test(l)) return "nama";
    if (/(no|nomor|nomer)\.?\s*(wa|hp|whatsapp|telp|telepon)|^wa$|whatsapp/.test(l)) return "wa";
    if (/tanggal|tgl|jam\s*ambil|waktu\s*ambil|jadwal/.test(l)) return "waktu";
    if (/pakai\s*tv|tv\s*\/\s*portabel|portabel/.test(l)) return "tambahan";
    if (/jenis/.test(l)) return "jenis";
    if (/lama|durasi/.test(l)) return "lama";
    if (/antar|jemput/.test(l)) return "antar";
    return null;
  };
  baris.forEach((l) => {
    const m = l.match(/^([^:]{2,40}?)\s*:\s*(.*)$/);
    const k = m ? kunci(m[1]) : null;
    if (m && k) {
      const nilai = m[2].trim();
      // "tidak (sertakan sharelok jika ya)" → "tidak"
      const bersih = isianKosong(nilai) ? "" : nilai.replace(/\s*\((sertakan|contoh)[^)]*\)\s*$/i, "").trim();
      if (bersih && !isianKosong(bersih)) field[k] = field[k] ? `${field[k]} ${bersih}` : bersih;
      return;
    }
    // Judul & syarat template bukan info booking
    if (/sewa\s+ps\s+urban|siapkan\s+ktp|syarat\s+jaminan|^anda$/i.test(l)) return;
    bebas.push(l);
  });
  const teksBebas = bebas.join("\n");

  const isi: HasilBaca["isi"] = {};
  const ragu: string[] = [];

  if (field.nama) isi.nama = field.nama.replace(/\s+/g, " ").trim();

  const semuaNomor = `${field.wa || ""}\n${teksBebas}\n${baris.join("\n")}`.match(/(?:\+?62|0)[ -]?8[\d \-.]{7,15}\d/);
  if (semuaNomor) {
    const wa = rapikanWa(semuaNomor[0]);
    if (waValid(wa)) isi.wa = wa;
  }

  const jenis = bacaJenis(`${field.jenis || ""} ${field.tambahan || ""}`, o.jenisOptions) || bacaJenis(teksBebas, o.jenisOptions);
  if (jenis) isi.jenisPS = jenis;

  const lama = (field.lama && bacaLama(field.lama, o.lamaOptions)) || bacaLama(teksBebas, o.lamaOptions);
  if (lama) {
    isi.lamaSewa = lama;
    if (!o.lamaOptions.some((x) => x.toUpperCase() === lama.toUpperCase())) ragu.push(`Lama sewa ${lama.toLowerCase()} tidak ada di daftar harga — harga diisi manual saat mulai sewa.`);
  }

  const sumberWaktu = field.waktu ? `${field.waktu}\n${teksBebas}` : teksBebas;
  const tgl = bacaTanggal(field.waktu || "", now) || bacaTanggal(teksBebas, now);
  if (tgl) isi.tanggal = tgl;
  const j = bacaJam(field.waktu || "").jam ? bacaJam(field.waktu || "") : bacaJam(sumberWaktu);
  if (j.jam) isi.jam = j.jam;
  if (j.ragu) ragu.push(j.ragu);

  const peta = `${field.antar || ""}\n${teksBebas}`.match(/https?:\/\/(?:maps\.app\.goo\.gl|goo\.gl\/maps|maps\.google\.[a-z.]+|(?:www\.)?google\.[a-z.]+\/maps)\S*/i);
  if (peta) { isi.alamat = peta[0]; isi.antar = true; }
  const antarTeks = (field.antar || "").toLowerCase();
  if (/^(ya|iya|yes|antar|diantar)\b/.test(antarTeks)) isi.antar = true;
  else if (/^(tidak|gak|nggak|ga|tdk|no|ambil)\b/.test(antarTeks)) isi.antar = isi.antar ?? false;
  else if (/\b(di\s?ambil|ambil\s+sendiri|ambil\s+di\s+toko)\b/i.test(teksBebas)) isi.antar = isi.antar ?? false;
  else if (/\b(di\s?antar|minta\s+antar|antar\s+ke)\b/i.test(teksBebas)) isi.antar = true;
  if (isi.antar && !isi.alamat && field.antar) {
    const sisa = field.antar.replace(/^(ya|iya|yes)\b[\s,.-]*/i, "").trim();
    if (sisa.length > 3) isi.alamat = sisa;
  }

  const kosong: HasilBaca["kosong"] = [];
  (["nama", "wa", "jenisPS", "lamaSewa", "tanggal", "jam"] as const).forEach((k) => { if (!isi[k]) kosong.push(k); });
  if (isi.antar === undefined) kosong.push("antar");
  return { isi, kosong, ragu };
}

// ---------------------------------------------------------------- Firestore

const email = () => auth.currentUser?.email || "admin";
const bersihkan = <T extends Record<string, any>>(o: T): T =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;

/** Riwayat booking yang dimuat: tanggal ambil mulai sekian hari lalu. */
export const RIWAYAT_BOOKING_HARI = 45;

/** Booking realtime: tanggal ambil ≥ 45 hari lalu (booking aktif + riwayat singkat). */
export function useBookingSewa(aktifkan = true) {
  const [list, setList] = useState<BookingSewa[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!aktifkan) return;
    const dari = ymd(new Date(Date.now() - RIWAYAT_BOOKING_HARI * 86400000));
    const q = query(collection(db, KOLEKSI_BOOKING), where("tanggal", ">=", dari), orderBy("tanggal", "asc"), limit(400));
    return onSnapshot(
      q,
      (snap) => {
        setList(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
        setLoading(false);
        setError("");
      },
      (e) => {
        setError(e?.message || String(e));
        setLoading(false);
      }
    );
  }, [aktifkan]);
  return { list, loading, error };
}

/** Kapasitas unit dari Monitoring › Status unit › Atur unit (data/master_unit). */
export function useKapasitasUnit(): Kapasitas {
  const [k, setK] = useState<Kapasitas>({ ps3: 0, ps4: 0, ps5: 0, tv: 0, portabel: 0 });
  useEffect(
    () =>
      onSnapshot(doc(db, "data", "master_unit"), (snap) => {
        const d = snap.data() || {};
        setK({ ps3: +d.ps3 || 0, ps4: +d.ps4 || 0, ps5: +d.ps5 || 0, tv: +d.tv || 0, portabel: +d.portabel || 0 });
      }),
    []
  );
  return k;
}

const rapikanIsiBooking = (isi: IsiBooking) => {
  const pilihSendiri = isLamaPilihSendiri(isi.lamaSewa);
  return bersihkan({
    ...isi,
    nama: String(isi.nama || "").trim(),
    wa: rapikanWa(isi.wa),
    lamaSewa: pilihSendiri ? LAMA_PILIH_SENDIRI : String(isi.lamaSewa || "").trim(),
    customDurasi: pilihSendiri ? String(isi.customDurasi || "").trim() : "",
    customHarga: pilihSendiri ? toInt(isi.customHarga) : 0,
    ongkir: isi.antar ? toInt(isi.ongkir) : 0,
    alamat: isi.antar ? String(isi.alamat || "").trim() : "",
    catatan: String(isi.catatan || "").trim(),
    dp: isi.dp && toInt(isi.dp.nominal) > 0 ? { ...isi.dp, nominal: toInt(isi.dp.nominal) } : null,
  });
};

export async function simpanBooking(isi: IsiBooking, id?: string): Promise<string> {
  const data = rapikanIsiBooking(isi);
  if (id) {
    await updateDoc(doc(db, KOLEKSI_BOOKING, id), { ...data, diubahOleh: email(), diubahTs: Date.now() });
    return id;
  }
  const ref = await addDoc(collection(db, KOLEKSI_BOOKING), {
    ...data,
    status: data.status || (data.dp ? "KONFIRMASI" : "BARU"),
    diingatkan: [],
    dibuatOleh: email(),
    dibuatTs: Date.now(),
  });
  return ref.id;
}

export type JenisRequestBooking = "BOOKING_EDIT" | "BOOKING_CANCEL";

const hariDariTanggal = (tgl?: string) => {
  const d = tgl ? dariYmd(tgl) : null;
  return d ? namaHari(d) : "-";
};

const bersihkanJson = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

/** Kirim permintaan ubah booking dari admin ke koleksi `edit_requests` (menunggu ACC Super Admin / Owner). */
export async function kirimRequestEditBooking(
  original: BookingSewa,
  proposed: IsiBooking,
  alasan = ""
): Promise<string> {
  const cleanProposed = rapikanIsiBooking(proposed);
  const reqEmail = email();
  const ref = await addDoc(collection(db, "edit_requests"), {
    requestType: "BOOKING_EDIT" as JenisRequestBooking,
    bookingId: original.id,
    tanggal: cleanProposed.tanggal || original.tanggal || "",
    hari: hariDariTanggal(cleanProposed.tanggal || original.tanggal),
    requestedBy: reqEmail,
    requestedAt: new Date().toISOString(),
    status: "pending",
    alasan: alasan.trim(),
    originalBooking: bersihkanJson(original),
    proposedBooking: bersihkanJson(cleanProposed),
  });
  return ref.id;
}

/** Kirim permintaan pembatalan booking dari admin ke koleksi `edit_requests` (menunggu ACC Super Admin / Owner). */
export async function kirimRequestBatalBooking(
  original: BookingSewa,
  o: { alasan: string; dp: "HANGUS" | "KEMBALI" | null }
): Promise<string> {
  const reqEmail = email();
  const ref = await addDoc(collection(db, "edit_requests"), {
    requestType: "BOOKING_CANCEL" as JenisRequestBooking,
    bookingId: original.id,
    tanggal: original.tanggal || "",
    hari: hariDariTanggal(original.tanggal),
    requestedBy: reqEmail,
    requestedAt: new Date().toISOString(),
    status: "pending",
    alasan: o.alasan.trim(),
    originalBooking: bersihkanJson(original),
    proposedBooking: bersihkanJson({
      status: "BATAL",
      batal: {
        alasan: o.alasan.trim(),
        oleh: reqEmail,
        ts: Date.now(),
        dp: o.dp,
      },
    }),
  });
  return ref.id;
}

/**
 * Format salinan pesan booking untuk diteruskan ke driver / WhatsApp.
 * Seluruh data otomatis diisi dari rincian booking.
 */
export function formatSalinBooking(
  b: Pick<BookingSewa, "nama" | "wa" | "jenisPS" | "lamaSewa" | "customDurasi" | "tanggal" | "jam" | "antar" | "alamat">
): string {
  const u = jenisUnit(b.jenisPS);
  const jenisPsTeks = u.hanyaTv ? "Hanya TV" : u.konsol || b.jenisPS || "-";
  const tvPortabelTeks =
    u.portabel && u.tv
      ? "Pakai TV + Portabel"
      : u.portabel
        ? "Portabel"
        : u.tv
          ? u.hanyaTv
            ? "Hanya TV"
            : "Pakai TV"
          : "Tidak";
  const lamaTeks = labelLamaBooking(b).toLowerCase() || "-";
  const m = mulaiBooking(b);
  const waktuTeks =
    m !== null
      ? `${fmtTanggalPendek(m)}, jam ${fmtJam(m)}`
      : [b.tanggal || "", b.jam ? `jam ${b.jam.replace(":", ".")}` : ""].filter(Boolean).join(", ") || "-";
  const alamatBersih = String(b.alamat || "").trim();
  const antarTeks = b.antar ? (alamatBersih ? `Ya - ${alamatBersih}` : "Ya") : "Tidak";

  return [
    "Sewa PS URBAN PlayStation",
    `Nama Penyewa : ${String(b.nama || "").trim() || "-"}`,
    `No. WA : ${rapikanWa(b.wa) || String(b.wa || "").trim() || "-"}`,
    `Jenis PS : ${jenisPsTeks}`,
    `Pakai TV / Portabel : ${tvPortabelTeks}`,
    `Lama Sewa : ${lamaTeks}`,
    `Tanggal & Jam Ambil : ${waktuTeks}`,
    `Antar Jemput : ${antarTeks}`,
    "",
    "Siapkan KTP + SIM/STNK untuk syarat jaminan, terima kasih 🎮",
  ].join("\n");
}

export const ubahBooking = (id: string, patch: Partial<BookingSewa>) =>
  updateDoc(doc(db, KOLEKSI_BOOKING, id), { ...bersihkan(patch as any), diubahOleh: email(), diubahTs: Date.now() });

export const catatPesanBooking = (id: string, jenis: JenisPesanBooking) =>
  updateDoc(doc(db, KOLEKSI_BOOKING, id), { diingatkan: arrayUnion({ ts: Date.now(), oleh: email(), jenis }) });

/** Hapus permanen — hanya owner / super admin (dikunci juga di firestore.rules). */
export const hapusBooking = async (id: string) => {
  await deleteDoc(doc(db, KOLEKSI_BOOKING, id));
  // Catatan DP ikut terhapus (hanya owner / super admin yang boleh menghapus booking)
  await deleteDoc(doc(db, KOLEKSI_DP, idDpBooking(id))).catch((e) => console.warn("Hapus catatan DP booking:", e));
};

// ---------------------------------------------------------------- DP → transaksi owner (hanya DP Hangus) & migrasi penuh ke Pembukuan

const KOLEKSI_DP = "owner_incomes";
export const SUMBER_DP_BOOKING = "booking";
export const KATEGORI_DP_BOOKING = "DP Hangus";
export const idDpBooking = (bookingId: string) => `dpbooking_${bookingId}`;

/**
 * DP booking yang dicatat di `owner_incomes` (Transaksi › Pemasukan Rental):
 * HANYA booking BATAL dengan DP HANGUS (karena sewa tidak pernah mulai di Pembukuan).
 * Booking aktif & booking DIAMBIL tidak masuk Transaksi — seluruh nilai sewa masuk FULL di Pembukuan saat Mulai sewa.
 */
export const dpTercatat = (b: BookingSewa) =>
  !!b.dp && toInt(b.dp.nominal) > 0 && b.status === "BATAL" && b.batal?.dp === "HANGUS";

const dataDp = (b: BookingSewa) => {
  const dp = b.dp!;
  return {
    nama: `DP hangus ${String(b.nama || "").trim() || "tanpa nama"} · ${b.jenisPS || "-"} · ambil ${b.tanggal || "-"}`,
    harga: toInt(dp.nominal),
    kategori: KATEGORI_DP_BOOKING,
    tanggal: tanggalHariKerja(Number(b.batal?.ts) || Number(dp.ts) || Date.now()),
    bisnis: "RENTAL",
    metode: dp.metode === "CASH" ? "CASH" : "TRANSFER",
    sumber: SUMBER_DP_BOOKING,
    bookingId: b.id,
    buktiTransfer: dp.bukti || "",
  };
};

/**
 * Fungsi murni (idempoten): pulihkan baris `rowsSewa` lama yang masih memiliki `_dpBooking > 0`
 * (sistem lama yang hanya mencatat sisa bayar) agar nominal menjadi FULL dan tidak lagi dipotong DP.
 * `_dpBooking` dipindah ke `_dpBookingInfo` (hanya info) sehingga eksekusi berulang tidak pernah menggandakan angka.
 */
export function pulihkanBarisSewaFull(
  rowsSewa: any[] | undefined
): { rows: any[]; changed: boolean; migratedRows: number } {
  if (!Array.isArray(rowsSewa) || rowsSewa.length === 0) {
    return { rows: Array.isArray(rowsSewa) ? rowsSewa : [], changed: false, migratedRows: 0 };
  }
  // Lindungi data sangat lama (pra-23 Nov) yang sudah punya baris "DP BOOKING" terpisah di rowsSewa yang sama agar tidak terhitung ganda
  const bookingSudahAdaBarisDp = new Set<string>();
  rowsSewa.forEach((x) => {
    if (isDpBooking(x) && x?._bookingId) bookingSudahAdaBarisDp.add(String(x._bookingId));
  });
  let changed = false;
  let migratedRows = 0;
  const rows = rowsSewa.map((r) => {
    if (!r || typeof r !== "object") return r;
    if (r._bookingId && bookingSudahAdaBarisDp.has(String(r._bookingId))) return r;
    const dpPotong = toInt(r._dpBooking);
    if (dpPotong <= 0 && r._dpBooking === undefined) return r;
    changed = true;
    const next: Record<string, any> = { ...r };
    delete next._dpBooking;
    if (dpPotong > 0) {
      migratedRows++;
      next._dpBookingInfo = Math.max(dpPotong, toInt(next._dpBookingInfo));
      // Bila sudah dibayar (bukan TIDAK), tambahkan kembali DP yang dulu dipotong agar nominal menjadi FULL.
      // Bila masih belum bayar (isPaid === "TIDAK"), harga tetap 0 dan saat nanti dilunasi otomatis menjadi FULL.
      if (next.isPaid !== "TIDAK") {
        next.harga = toInt(next.harga) + dpPotong;
      }
    }
    return next;
  });
  return { rows, changed, migratedRows };
}

/** Hitung ulang totalSewa, totalCash, totalTransfer satu dokumen pembukuan setelah rowsSewa diperbarui. */
export function rehitungTotalPembukuan(docData: any, nextRowsSewa: any[]) {
  const rowsHarian = Array.isArray(docData?.rowsHarian) ? docData.rowsHarian : [];
  const rowsJajanan = Array.isArray(docData?.rowsJajanan) ? docData.rowsJajanan : [];
  const rowsJasaAks = Array.isArray(docData?.rowsJasaAks) ? docData.rowsJasaAks : [];
  const totalSewa = nextRowsSewa.reduce((s, r) => s + toInt(r?.harga), 0);
  const kas = totalBaris([...rowsHarian, ...rowsJajanan, ...rowsJasaAks, ...nextRowsSewa]);
  return { totalSewa, totalCash: kas.cash, totalTransfer: kas.transfer };
}

export type HasilSinkronDpBooking = {
  migratedHistoryDocs: number;
  migratedRows: number;
  removedIncomes: number;
};

let _sinkronDpAntri: Promise<unknown> = Promise.resolve();

/**
 * Sinkronisasi & migrasi DP booking (idempoten, dijalankan berurutan pada sesi Owner / Super Admin):
 * 1. Memulihkan baris Rincian Sewa lama yang masih terpotong `_dpBooking` di `history_pembukuan` & `data/draft` menjadi FULL.
 * 2. Menghapus catatan DP booking lama di `owner_incomes` (aktif / sudah diambil / batal kembali).
 * 3. Hanya menyimpan/menjaga catatan di `owner_incomes` untuk booking BATAL dengan DP HANGUS.
 */
export function sinkronDpBooking(list: BookingSewa[]): Promise<HasilSinkronDpBooking> {
  const run = _sinkronDpAntri.catch(() => undefined).then(() => _jalankanSinkronDpBooking(list));
  _sinkronDpAntri = run;
  return run;
}

async function _jalankanSinkronDpBooking(list: BookingSewa[]): Promise<HasilSinkronDpBooking> {
  const lamaSnap = await getDocs(query(collection(db, KOLEKSI_DP), where("sumber", "==", SUMBER_DP_BOOKING)));
  const lamaMap = new Map(lamaSnap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as any) }]));
  const byId = new Map(list.filter((b) => !!b?.id).map((b) => [b.id, b]));

  // Kumpulkan tanggal pembukuan kandidat yang mungkin memiliki baris `_dpBooking` lama untuk dipulihkan ke FULL
  const targetTanggal = new Set<string>();
  const staleIncomeIds: string[] = [];

  // Cek booking di daftar aktif + riwayat 45 hari
  list.forEach((b) => {
    if (!b?.id) return;
    if (b.status === "DIAMBIL" && b.dp && toInt(b.dp.nominal) > 0) {
      if (b.diambil?.tanggal) targetTanggal.add(b.diambil.tanggal);
      if (b.tanggal) targetTanggal.add(b.tanggal);
    }
  });

  // Cek seluruh dokumen `owner_incomes` lama bersumber booking (termasuk booking lama di luar 45 hari)
  for (const [docId, inc] of lamaMap.entries()) {
    const bid = String(inc.bookingId || docId.replace(/^dpbooking_/, ""));
    let b = byId.get(bid);
    if (!b && bid) {
      const bSnap = await getDoc(doc(db, KOLEKSI_BOOKING, bid)).catch(() => null);
      if (bSnap?.exists()) {
        b = { id: bSnap.id, ...(bSnap.data() as any) } as BookingSewa;
      }
    }
    if (!b || !dpTercatat(b)) {
      staleIncomeIds.push(docId);
      if (b?.diambil?.tanggal) targetTanggal.add(b.diambil.tanggal);
      if (b?.tanggal) targetTanggal.add(b.tanggal);
      if (inc.tanggal) targetTanggal.add(String(inc.tanggal).slice(0, 10));
    }
  }

  let migratedHistoryDocs = 0;
  let migratedRows = 0;

  // Langkah 1 (WAJIB DULU sebelum hapus `owner_incomes`): pulihkan baris `_dpBooking` di history_pembukuan & draft menjadi FULL
  if (targetTanggal.size > 0) {
    const validDates = Array.from(targetTanggal).filter((tgl) => /^\d{4}-\d{2}-\d{2}$/.test(tgl));
    const dateChunks: string[][] = [];
    for (let i = 0; i < validDates.length; i += 30) dateChunks.push(validDates.slice(i, i + 30));

    const seenHist = new Set<string>();
    const historyUpdates: Promise<unknown>[] = [];

    await Promise.all(
      dateChunks.map(async (chunk) => {
        const hSnap = await getDocs(query(collection(db, "history_pembukuan"), where("tanggal", "in", chunk)));
        hSnap.forEach((hDoc) => {
          if (seenHist.has(hDoc.id)) return;
          seenHist.add(hDoc.id);
          const d = hDoc.data() as any;
          const res = pulihkanBarisSewaFull(d?.rowsSewa);
          if (!res.changed) return;
          const totals = rehitungTotalPembukuan(d, res.rows);
          migratedHistoryDocs++;
          migratedRows += res.migratedRows;
          historyUpdates.push(
            updateDoc(doc(db, "history_pembukuan", hDoc.id), {
              rowsSewa: res.rows,
              totalSewa: totals.totalSewa,
              totalCash: totals.totalCash,
              totalTransfer: totals.totalTransfer,
            })
          );
        });
      })
    );

    // Cek juga draft form aktif (bila hari ini sudah klik Mulai sewa tapi belum disimpan ke history)
    const draftSnap = await getDoc(doc(db, "data", "draft")).catch(() => null);
    if (draftSnap?.exists()) {
      const draftData = draftSnap.data() as any;
      const resDraft = pulihkanBarisSewaFull(draftData?.rowsSewa);
      if (resDraft.changed) {
        const draftTotals = rehitungTotalPembukuan(draftData, resDraft.rows);
        migratedRows += resDraft.migratedRows;
        historyUpdates.push(
          updateDoc(doc(db, "data", "draft"), {
            rowsSewa: resDraft.rows,
            totalSewa: draftTotals.totalSewa,
            totalCash: draftTotals.totalCash,
            totalTransfer: draftTotals.totalTransfer,
          })
        );
      }
    }

    await Promise.all(historyUpdates);
  }

  // Langkah 2: bersihkan `owner_incomes` dari DP booking non-hangus & sinkronkan hanya DP Hangus
  const incomeTasks: Promise<unknown>[] = [];
  let removedIncomes = 0;

  staleIncomeIds.forEach((docId) => {
    removedIncomes++;
    incomeTasks.push(deleteDoc(doc(db, KOLEKSI_DP, docId)));
  });

  list.forEach((b) => {
    if (!b?.id || !dpTercatat(b)) return;
    const id = idDpBooking(b.id);
    const cur = lamaMap.get(id);
    const v = dataDp(b);
    const sama = cur && (Object.keys(v) as (keyof typeof v)[]).every((k) => cur[k] === v[k]);
    if (!sama) {
      incomeTasks.push(
        setDoc(doc(db, KOLEKSI_DP, id), { ...v, timestamp: cur?.timestamp || Number(b.batal?.ts) || Number(b.dp!.ts) || Date.now() })
      );
    }
  });

  await Promise.all(incomeTasks);
  return { migratedHistoryDocs, migratedRows, removedIncomes };
}

// ---------------------------------------------------------------- ke Rincian Sewa

/**
 * Baris Rincian Sewa dari booking: seluruh nilai sewa (FULL, termasuk DP) masuk ke Pembukuan.
 * `_dpBookingInfo` disimpan hanya sebagai catatan informasi DP tanpa memotong kolom harga.
 */
export function barisSewaDariBooking(
  b: BookingSewa,
  o: { jamSekarang: string; lamaOptions: string[] }
): { sewa: Record<string, any> } {
  const dpNominal = b.dp ? toInt(b.dp.nominal) : 0;
  const pilihSendiri = isLamaPilihSendiri(b.lamaSewa);
  const lamaAda = !pilihSendiri && o.lamaOptions.some((x) => x.toUpperCase() === String(b.lamaSewa || "").toUpperCase());
  const jamDurasiCustom = pilihSendiri
    ? jamDurasi({ lamaSewa: "Isi Sendiri", _customDurasi: b.customDurasi })
    : !lamaAda
      ? jamDurasi({ lamaSewa: b.lamaSewa })
      : null;
  const customBase = pilihSendiri && toInt(b.customHarga) > 0 ? toInt(b.customHarga) : "";
  const sewa: Record<string, any> = {
    jenisPS: b.jenisPS,
    lamaSewa: lamaAda ? b.lamaSewa : pilihSendiri || jamDurasiCustom ? "Isi Sendiri" : "",
    ...(pilihSendiri && b.customDurasi
      ? { _customDurasi: String(b.customDurasi).trim() }
      : jamDurasiCustom
        ? { _customDurasi: String(jamDurasiCustom) }
        : {}),
    ...(customBase ? { _customBase: customBase } : {}),
    jamMasukSewa: o.jamSekarang,
    ket: b.nama,
    waPenyewa: b.wa,
    isPaid: "",
    isOngkir: b.antar ? "YA" : "TIDAK",
    _ongkir: b.antar && toInt(b.ongkir) > 0 ? toInt(b.ongkir) : "",
    _bayarOngkir: "",
    bayar: "",
    _bookingId: b.id,
    ...(dpNominal > 0 ? { _dpBookingInfo: dpNominal } : {}),
  };
  return { sewa };
}


// ---------------------------------------------------------------- tampilan

/** "3 hari lagi" / "2 jam lagi" / "40 menit lagi" / "lewat 25 menit" */
export function sisaWaktu(ms: number, now: number): string {
  const d = ms - now;
  const a = Math.abs(d);
  const t = a >= 86400000 * 2 ? `${Math.round(a / 86400000)} hari` : a >= 3600000 ? `${Math.round(a / 3600000)} jam` : `${Math.max(1, Math.round(a / 60000))} menit`;
  return d >= 0 ? `${t} lagi` : `lewat ${t}`;
}

/** Pesan WA terakhir yang dikirim (konfirmasi / pengingat). */
export const pesanTerakhir = (b: Pick<BookingSewa, "diingatkan">, jenis?: JenisPesanBooking) =>
  (b.diingatkan || []).filter((x) => !jenis || x.jenis === jenis).sort((a, c) => c.ts - a.ts)[0] || null;

/**
 * Perlu diingatkan: booking aktif yang jam ambilnya ≤ 24 jam lagi (atau sudah lewat) dan
 * belum dikirimi pengingat dalam 12 jam terakhir.
 */
export function perluDiingatkan(b: BookingSewa, now: number): boolean {
  if (!aktif(b)) return false;
  const m = mulaiBooking(b);
  if (m === null || m - now > 86400000 || now - m > 6 * 3600000) return false;
  const p = pesanTerakhir(b, "PENGINGAT");
  return !p || now - p.ts > 12 * 3600000;
}

export const LABEL_STATUS: Record<StatusBooking, string> = {
  BARU: "Belum pasti",
  KONFIRMASI: "Pasti jadi",
  DIAMBIL: "Sudah diambil",
  BATAL: "Batal",
};

export const namaStaf = (email?: string) => String(email || "").split("@")[0] || "admin";

/** Booking yang perlu perhatian sekarang (titik di tab Monitoring): lewat jam ambil, hari ini, atau perlu diingatkan. */
export const jumlahPerhatianBooking = (list: BookingSewa[], now: number) =>
  list.filter((b) => aktif(b) && (["LEWAT", "HARI_INI"].includes(kelompokBooking(b, now)) || perluDiingatkan(b, now))).length;
