/**
 * Status pembayaran ongkir antar pegawai (SSOT).
 *
 * - Nominal ongkir per pegawai per tanggal dihitung sama dengan laporan "Ongkir antar pegawai".
 * - Ongkir yang masuk gaji berstatus "lewat gaji" (dibayar saat tutup buku), tidak bisa ditandai manual.
 * - Pembayaran disimpan per pegawai + rentang tanggal, dengan rincian nominal per tanggal saat ditandai,
 *   sehingga ongkir yang ditambah/diedit sesudah dibayar terlihat sebagai selisih "belum dibayar".
 * - Hanya status: tidak mengubah setoran, Analitik, maupun gaji (ongkir dibayar owner sesudah setor).
 */
import { toInt } from "./format";
import { ongkirPengantarTersimpan, penerimaOngkir } from "./sewa";
import { getAbsenCycleInfo, normalizeBulanTahun } from "./absenPeriod";

/** Tanggal mulai status bayar dicatat. Ongkir sebelum tanggal ini dianggap sudah beres. */
export const ONGKIR_BAYAR_LACAK_SEJAK = "2026-12-01";
export const KOLEKSI_ONGKIR_BAYAR = "ongkir_pembayaran";

export type MetodeBayarOngkir = "transfer" | "cash";

export interface PembayaranOngkir {
  id: string;
  email: string;
  dari: string;
  sampai: string;
  /** tanggal (YYYY-MM-DD) → nominal yang dibayar untuk tanggal itu */
  rincian: Record<string, number>;
  nominal: number;
  metode: MetodeBayarOngkir;
  dibayarAt: number;
  dibayarOleh: string;
}

export interface OngkirHari {
  /** Total ongkir pengantar di tanggal itu */
  total: number;
  /** Bagian yang dibayar lewat gaji */
  lewatGaji: number;
}

/** email → (tanggal → ongkir hari itu) */
export type PetaOngkir = Map<string, Map<string, OngkirHari>>;

type CekLewatGaji = (email: string, tanggal: string, row: any) => boolean;

export function kumpulkanOngkir(
  history: any[],
  opts: { dari?: string; sampai?: string; abaikan?: (email: string) => boolean; lewatGaji?: CekLewatGaji } = {}
): PetaOngkir {
  const peta: PetaOngkir = new Map();
  const tambah = (email: string, tanggal: string, amount: number, row: any) => {
    if (opts.abaikan?.(email)) return;
    let hari = peta.get(email);
    if (!hari) peta.set(email, (hari = new Map()));
    const cur = hari.get(tanggal) || { total: 0, lewatGaji: 0 };
    cur.total += amount;
    if (opts.lewatGaji?.(email, tanggal, row)) cur.lewatGaji += amount;
    hari.set(tanggal, cur);
  };
  const nominal = (r: any) => {
    const asli = toInt(r._ongkir);
    return r._isNewOngkirSystem ? ongkirPengantarTersimpan(r) ?? asli : asli;
  };

  for (const h of history || []) {
    const tanggal = h?.tanggal;
    if (!tanggal) continue;
    if (opts.dari && tanggal < opts.dari) continue;
    if (opts.sampai && tanggal > opts.sampai) continue;
    if (Array.isArray(h.rowsSewa)) {
      for (const r of h.rowsSewa) {
        if (r?.isOngkir === "YA" && r._ongkir && (r.diantarOleh || r.dijemputOleh)) {
          // Sistem baru: dibagi pengantar & penjemput; sistem lama: penuh ke pengantar
          const daftar = r._isNewOngkirSystem ? penerimaOngkir(r, nominal(r)) : penerimaOngkir({ diantarOleh: r.diantarOleh }, nominal(r));
          daftar.forEach((p) => tambah(p.email, tanggal, p.nominal, r));
        }
      }
    }
    if (Array.isArray(h.rowsHarian)) {
      for (const r of h.rowsHarian) {
        if (r?._ongkir && r.diantarOleh && toInt(r._ongkir) > 0) tambah(String(r.diantarOleh).toLowerCase().trim(), tanggal, nominal(r), r);
      }
    }
  }
  return peta;
}

/**
 * Aturan "lewat gaji" sama dengan menu Gaji: hanya ongkir sistem baru; bulan yang sudah tutup buku
 * memakai angka yang dibekukan, bulan berjalan mengikuti pengaturan "ongkir masuk gaji" saat ini.
 */
export function buatCekLewatGaji(params: {
  masukGajiSekarang: boolean;
  cutoffDay: (email: string) => number;
  records: (email: string) => any[];
}): CekLewatGaji {
  return (email, tanggal, row) => {
    if (!row?._isNewOngkirSystem) return false;
    const bulan = normalizeBulanTahun(getAbsenCycleInfo(tanggal, params.cutoffDay(email)).bulanTahun);
    const rec = (params.records(email) || []).find((r: any) => normalizeBulanTahun(r?.bulanTahun) === bulan);
    if (rec?.tutupBuku) return Number(rec.tutupBuku.ongkir) > 0;
    return params.masukGajiSekarang;
  };
}

export interface StatusHariOngkir {
  tanggal: string;
  total: number;
  lewatGaji: number;
  dibayar: number;
  belum: number;
  /** false bila sebelum ONGKIR_BAYAR_LACAK_SEJAK */
  dilacak: boolean;
}

export interface RingkasanOngkir {
  hari: StatusHariOngkir[];
  total: number;
  belum: number;
  /** Tanggal paling awal yang belum dibayar */
  sejak: string | null;
  /** Ada ongkir tambahan di tanggal yang sudah ditandai dibayar */
  adaTambahan: boolean;
  /** Ada ongkir yang harus dibayar manual (bukan lewat gaji) di rentang ini */
  adaManual: boolean;
}

export function ringkasOngkir(hari: Map<string, OngkirHari> | undefined, bayar: PembayaranOngkir[]): RingkasanOngkir {
  const dibayarPerTgl = new Map<string, number>();
  for (const b of bayar) {
    for (const [tgl, nom] of Object.entries(b.rincian || {})) dibayarPerTgl.set(tgl, (dibayarPerTgl.get(tgl) || 0) + (Number(nom) || 0));
  }
  const out: StatusHariOngkir[] = [];
  let total = 0;
  let belum = 0;
  let sejak: string | null = null;
  let adaTambahan = false;
  let adaManual = false;
  const urut = Array.from((hari || new Map()).entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  for (const [tanggal, v] of urut) {
    const dilacak = tanggal >= ONGKIR_BAYAR_LACAK_SEJAK;
    const dibayar = dibayarPerTgl.get(tanggal) || 0;
    const perlu = Math.max(0, v.total - v.lewatGaji);
    const sisa = dilacak ? Math.max(0, perlu - dibayar) : 0;
    total += v.total;
    if (dilacak && perlu > 0) adaManual = true;
    if (sisa > 0) {
      belum += sisa;
      if (!sejak) sejak = tanggal;
      if (dibayar > 0) adaTambahan = true;
    }
    out.push({ tanggal, total: v.total, lewatGaji: v.lewatGaji, dibayar, belum: sisa, dilacak });
  }
  return { hari: out, total, belum, sejak, adaTambahan, adaManual };
}

/** Rincian untuk dokumen pembayaran baru: hanya tanggal yang masih ada sisa. */
export function rincianBayar(ring: RingkasanOngkir): { rincian: Record<string, number>; nominal: number; dari: string; sampai: string } | null {
  const hari = ring.hari.filter((h) => h.belum > 0);
  if (hari.length === 0) return null;
  const rincian: Record<string, number> = {};
  let nominal = 0;
  for (const h of hari) {
    rincian[h.tanggal] = h.belum;
    nominal += h.belum;
  }
  return { rincian, nominal, dari: hari[0].tanggal, sampai: hari[hari.length - 1].tanggal };
}

export function normalPembayaran(id: string, d: any): PembayaranOngkir {
  return {
    id,
    email: String(d?.email || "").toLowerCase().trim(),
    dari: String(d?.dari || ""),
    sampai: String(d?.sampai || ""),
    rincian: d?.rincian && typeof d.rincian === "object" ? d.rincian : {},
    nominal: Number(d?.nominal) || 0,
    metode: d?.metode === "cash" ? "cash" : "transfer",
    dibayarAt: Number(d?.dibayarAt) || 0,
    dibayarOleh: String(d?.dibayarOleh || ""),
  };
}

export const fmtTglPendek = (s: string) =>
  s ? new Date(`${s}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" }) : "-";

export const fmtRentang = (dari: string, sampai: string) => (dari === sampai ? fmtTglPendek(dari) : `${fmtTglPendek(dari)} – ${fmtTglPendek(sampai)}`);
