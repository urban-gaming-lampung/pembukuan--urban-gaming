/**
 * AKUNTANSI USAHA — fungsi murni (pure functions, bebas Firebase) sebagai SSOT:
 * 1. Arus kas nyata vs potongan tukar tambah di nota POS.
 * 2. Penilaian HPP FIFO berbasis batch `stok_masuk` (jatuh ke `product_costs` bila tidak ada batch).
 * 3. Penilaian modal stok aktif berbasis batch terbaru (sisa stok = pembelian terbaru).
 * 4. Perhitungan "Modal Sisa Tertahan" (Opsi A) & alokasi penyesuaian laba tukar tambah.
 */
import { tanggalHariKerja } from "./dateLocal";
import type { ModalInfo, ModalMap, ProdukJualan, PsBonusBatch, StokMasuk } from "./barangJualan";
import type { PriveOwner, SumberProfit, TransaksiOwner } from "./keuangan";
import type { PosItem, PosSale } from "./posSales";
import type { TukarTambah } from "./tukarTambah";
import type { HistoryItem } from "./types";
import type { StokItemValue, StokKategori } from "../hooks/useStokData";

const STOK_VARIAN_SEMUA = "*";
const kunci = (kategori: string, item: string) => `${kategori}||${item}`;

export const nilaiTukarPos = (s: Pick<PosSale, "nilaiTukar">) => Math.max(0, Math.round(Number(s.nilaiTukar) || 0));
export const adaTukarPos = (s: Pick<PosSale, "nilaiTukar" | "tukarTambah">) => nilaiTukarPos(s) > 0 || !!s.tukarTambah?.length;
/** Uang bersih dari nota: positif = diterima URBAN, negatif = dibayar URBAN ke pembeli. */
export const bayarNotaPos = (s: Pick<PosSale, "total" | "nilaiTukar">) => (Number(s.total) || 0) - nilaiTukarPos(s);

/** Pecahan arus kas nyata satu nota lunas: kas masuk baru, DP lama di saldo, kas keluar (bila URBAN nombok), dan split Tunai / Transfer. */
export function arusKasNota(s: Pick<PosSale, "total" | "nilaiTukar" | "metode" | "pembayaran" | "tukarTambah" | "dpSudahDiSaldo" | "retur">) {
  // Retur: uang yang diterima tetap utuh (total sebelum retur), lalu uang retur keluar sesuai caranya.
  const rtTunai = (s.retur || []).filter((r) => r.kembali === "TUNAI_TOKO").reduce((a, r) => a + (Number(r.nilai) || 0), 0);
  const rtTransfer = (s.retur || []).filter((r) => r.kembali !== "TUNAI_TOKO").reduce((a, r) => a + (Number(r.nilai) || 0), 0);
  const bayar = bayarNotaPos({ ...s, total: (Number(s.total) || 0) + rtTunai + rtTransfer });
  const kasMasukTotal = Math.max(0, bayar);
  const dpSudahDiSaldo = s.pembayaran?.length
    ? 0
    : Math.min(kasMasukTotal, Math.max(0, Math.round(Number(s.dpSudahDiSaldo) || 0)));
  const kasMasuk = kasMasukTotal - dpSudahDiSaldo;
  const kasKeluar = Math.max(0, -bayar);
  const tukar = adaTukarPos(s);
  let cash = 0;
  let transfer = 0;
  let cashN = 0;
  let transferN = 0;

  if (s.pembayaran?.length) {
    s.pembayaran.forEach((p) => {
      const j = Number(p.jumlah) || 0;
      if (p.metode === "TRANSFER") transfer += j;
      else cash += j;
    });
    // Pengaman bila ada nota lama dengan nilaiTukar + pembayaran
    const sum = cash + transfer;
    if (sum > kasMasuk && sum > 0) {
      const scale = kasMasuk / sum;
      cash = Math.round(cash * scale);
      transfer = kasMasuk - cash;
    }
    if (kasMasuk > 0) {
      if (s.pembayaran[s.pembayaran.length - 1].metode === "TRANSFER") transferN = 1;
      else cashN = 1;
    }
  } else if (kasMasuk > 0) {
    if (s.metode === "TRANSFER") {
      transfer = kasMasuk;
      transferN = 1;
    } else {
      cash = kasMasuk;
      cashN = 1;
    }
  }

  cash -= rtTunai;
  transfer -= rtTransfer;
  return {
    bayar: bayar - rtTunai - rtTransfer,
    kasMasukTotal: kasMasukTotal - rtTunai - rtTransfer,
    dpSudahDiSaldo,
    kasMasuk: kasMasuk - rtTunai - rtTransfer,
    kasKeluar,
    cash,
    transfer,
    cashN,
    transferN,
    tukar,
    nilaiTukar: nilaiTukarPos(s),
  };
}

/** Versi murni dari `modalPada` agar modul akuntansi tetap bebas ketergantungan Firebase. */
export function modalDariInfo(info: ModalInfo | undefined, ts: number): { modal: number; perkiraan: boolean } | null {
  const r = [...(info?.riwayat || [])].sort((a, b) => a.dari - b.dari);
  if (!r.length) return typeof info?.hargaModal === "number" ? { modal: info.hargaModal, perkiraan: true } : null;
  let pick: { dari: number; modal: number } | null = null;
  for (const x of r) if (x.dari <= ts) pick = x;
  return pick ? { modal: pick.modal, perkiraan: false } : { modal: r[0].modal, perkiraan: true };
}

function tanggalBatch(b: Pick<StokMasuk, "tanggal" | "ts">): string {
  return String(b.tanggal || "").trim() || tanggalHariKerja(Number(b.ts) || 0);
}

/** Urutkan batch stok masuk dari paling lama -> paling baru (urutan FIFO). */
export function urutkanStokMasukFifo<T extends Pick<StokMasuk, "id" | "tanggal" | "ts">>(list: T[]): T[] {
  return [...list].sort((a, b) => {
    const da = tanggalBatch(a);
    const db = tanggalBatch(b);
    if (da !== db) return da.localeCompare(db);
    const ta = Number(a.ts) || 0;
    const tb = Number(b.ts) || 0;
    if (ta !== tb) return ta - tb;
    return String(a.id || "").localeCompare(String(b.id || ""));
  });
}

export type HasilHppItem = {
  itemIndex: number;
  id: string;
  nama: string;
  qty: number;
  qtyDenganModal: number;
  qtyTanpaModal: number;
  subtotalDenganModal: number;
  subtotalTanpaModal: number;
  hpp: number;
  perkiraan: boolean;
  pakaiBatch: boolean;
};

export type HasilHppNota = {
  saleKey: string;
  hppTotal: number;
  hppLengkap: boolean;
  penjualanTanpaModal: number;
  qtyTanpaModal: number;
  perkiraan: number;
  items: HasilHppItem[];
};

type BatchNode = {
  id: string;
  produkId: string;
  stokKey: string;
  modal: number;
  rem: number;
  tanggal: string;
  ts: number;
  isTukar: boolean;
  noNota?: string;
  originTs: number;
};

/**
 * Hitung HPP (COGS) seluruh penjualan POS secara kronologis (FIFO) dari `stok_masuk`.
 * Setiap batch di `stok_masuk` dikonsumsi satu kali secara urut tanggal/waktu pembelian;
 * jika batch `stok_masuk` untuk suatu item tidak mencukupi / belum tercatat, jatuh ke `product_costs`.
 */
export function hitungFifoHppPenjualan(
  salesAll: PosSale[],
  stokMasukList: StokMasuk[],
  modalMap: ModalMap
): Map<string, HasilHppNota> {
  const validSales = salesAll
    .filter((s) => !s.batal && s.status !== "DP")
    .sort((a, b) => (Number(a.lunasTs) || a.ts) - (Number(b.lunasTs) || b.ts));

  const saleTsByNota = new Map<string, number>();
  validSales.forEach((s) => {
    if (s.noNota) saleTsByNota.set(s.noNota, Number(s.lunasTs) || s.ts);
  });

  const orderedBatches = urutkanStokMasukFifo(
    stokMasukList.filter((b) => (Number(b.qty) || 0) > 0 && Number.isFinite(Number(b.modalSatuan)) && Number(b.modalSatuan) >= 0)
  );

  const byProduk = new Map<string, BatchNode[]>();
  const byStok = new Map<string, BatchNode[]>();

  orderedBatches.forEach((b) => {
    const node: BatchNode = {
      id: b.id,
      produkId: b.produkId,
      stokKey: kunci(b.kategori, b.item),
      modal: Math.round(Number(b.modalSatuan) || 0),
      rem: Math.max(0, Math.round(Number(b.qty) || 0)),
      tanggal: tanggalBatch(b),
      ts: Number(b.ts) || 0,
      isTukar: b.sumber === "TUKAR_TAMBAH",
      noNota: b.noNota,
      originTs: b.sumber === "TUKAR_TAMBAH" ? (saleTsByNota.get(b.noNota || "") ?? (Number(b.ts) || 0)) : (Number(b.ts) || 0),
    };
    const arrP = byProduk.get(node.produkId) || [];
    arrP.push(node);
    byProduk.set(node.produkId, arrP);
    if (node.stokKey !== "||") {
      const arrS = byStok.get(node.stokKey) || [];
      arrS.push(node);
      byStok.set(node.stokKey, arrS);
    }
  });

  const out = new Map<string, HasilHppNota>();

  validSales.forEach((s) => {
    const saleTs = Number(s.lunasTs) || s.ts;
    const saleDay = tanggalHariKerja(saleTs);
    const saleKey = s.id || s.noNota;
    let hppTotal = 0;
    let penjualanTanpaModal = 0;
    let qtyTanpaModal = 0;
    let perkiraan = 0;
    let hppLengkap = true;
    const itemResults: HasilHppItem[] = [];

    const bisaDipakai = (b: BatchNode) => {
      if (b.rem <= 0) return false;
      if (b.isTukar) {
        if (b.noNota && b.noNota === s.noNota) return false;
        return saleTs >= b.originTs;
      }
      return b.tanggal <= saleDay;
    };

    (s.items || []).forEach((it, idx) => {
      if (it.kategori !== "JUALAN") return;
      const qty = Math.max(0, Math.round(Number(it.qty) || 0));
      const subtotal = Number(it.subtotal) || 0;
      if (qty <= 0) return;

      let need = qty;
      let hppItem = 0;
      let pakaiBatch = false;
      let itemPerkiraan = false;

      const listP = byProduk.get(it.id) || [];
      for (const b of listP) {
        if (!need) break;
        if (!bisaDipakai(b)) continue;
        const take = Math.min(need, b.rem);
        b.rem -= take;
        need -= take;
        hppItem += take * b.modal;
        pakaiBatch = true;
      }

      if (need > 0 && it.stokRef && it.stokRef.item !== STOK_VARIAN_SEMUA) {
        const listS = byStok.get(kunci(it.stokRef.kategori, it.stokRef.item)) || [];
        for (const b of listS) {
          if (!need) break;
          if (!bisaDipakai(b)) continue;
          const take = Math.min(need, b.rem);
          b.rem -= take;
          need -= take;
          hppItem += take * b.modal;
          pakaiBatch = true;
        }
      }

      let qtyTanpa = 0;
      if (need > 0) {
        const m = modalDariInfo(modalMap[it.id], saleTs);
        if (!m) {
          qtyTanpa = need;
          hppLengkap = false;
        } else {
          hppItem += need * m.modal;
          if (m.perkiraan) {
            perkiraan += need;
            itemPerkiraan = true;
          }
          need = 0;
        }
      }

      const qtyDengan = qty - qtyTanpa;
      const subtotalTanpa = qty > 0 && qtyTanpa > 0 ? Math.round((subtotal * qtyTanpa) / qty) : 0;
      const subtotalDengan = subtotal - subtotalTanpa;

      hppTotal += hppItem;
      penjualanTanpaModal += subtotalTanpa;
      qtyTanpaModal += qtyTanpa;

      itemResults.push({
        itemIndex: idx,
        id: it.id,
        nama: it.nama,
        qty,
        qtyDenganModal: qtyDengan,
        qtyTanpaModal: qtyTanpa,
        subtotalDenganModal: subtotalDengan,
        subtotalTanpaModal: subtotalTanpa,
        hpp: hppItem,
        perkiraan: itemPerkiraan,
        pakaiBatch,
      });
    });

    out.set(saleKey, {
      saleKey,
      hppTotal,
      hppLengkap,
      penjualanTanpaModal,
      qtyTanpaModal,
      perkiraan,
      items: itemResults,
    });
  });

  return out;
}

export type RingkasanBatchAktif = {
  modalSatuan: number; // rata-rata tertimbang stok aktif atau batch terbaru bila stok 0
  totalNilai: number;
  qtyTerhitung: number;
  batches: { modal: number; qty: number; tanggal: string; sumber?: string }[];
};

/**
 * Ringkas modal aktif satu produk / stokRef dari `stok_masuk` (diambil dari pembelian TERBARU
 * sebanyak `jumlahStok` yang masih tersisa di gudang — konsisten dengan FIFO).
 * Jika `jumlahStok === 0`, mengembalikan batch terakhir sebagai referensi harga modal terbaru.
 */
export function ringkasanModalAktifProduk(
  produkId: string,
  stokMasukList: StokMasuk[],
  jumlahStok?: number | null,
  fallbackModal?: number | null
): RingkasanBatchAktif | null {
  const newestFirst = urutkanStokMasukFifo(
    stokMasukList.filter((b) => b.produkId === produkId && (Number(b.qty) || 0) > 0 && Number.isFinite(Number(b.modalSatuan)) && Number(b.modalSatuan) >= 0)
  ).reverse();

  if (!newestFirst.length) {
    if (typeof fallbackModal === "number" && fallbackModal >= 0) {
      const n = typeof jumlahStok === "number" ? Math.max(0, Math.round(jumlahStok)) : 0;
      return {
        modalSatuan: Math.round(fallbackModal),
        totalNilai: Math.round(fallbackModal) * n,
        qtyTerhitung: n,
        batches: [],
      };
    }
    return null;
  }

  // Jika stok fisik 0 atau tidak diketahui, tampilkan modal pembelian paling akhir
  if (jumlahStok === undefined || jumlahStok === null || jumlahStok <= 0) {
    const latest = newestFirst[0];
    return {
      modalSatuan: Math.round(Number(latest.modalSatuan) || 0),
      totalNilai: 0,
      qtyTerhitung: 0,
      batches: [{ modal: Math.round(Number(latest.modalSatuan) || 0), qty: Math.round(Number(latest.qty) || 0), tanggal: tanggalBatch(latest), sumber: latest.sumber }],
    };
  }

  let need = Math.max(0, Math.round(jumlahStok));
  let totalNilai = 0;
  let qtyBatch = 0;
  const batches: RingkasanBatchAktif["batches"] = [];

  for (const b of newestFirst) {
    if (!need) break;
    const take = Math.min(need, Math.max(0, Math.round(Number(b.qty) || 0)));
    if (take <= 0) continue;
    const modal = Math.round(Number(b.modalSatuan) || 0);
    totalNilai += take * modal;
    qtyBatch += take;
    need -= take;
    batches.push({ modal, qty: take, tanggal: tanggalBatch(b), sumber: b.sumber });
  }

  if (need > 0 && typeof fallbackModal === "number" && fallbackModal >= 0) {
    totalNilai += need * Math.round(fallbackModal);
    qtyBatch += need;
  }

  const modalSatuan = qtyBatch > 0 ? Math.round(totalNilai / qtyBatch) : Math.round(Number(newestFirst[0].modalSatuan) || 0);
  return { modalSatuan, totalNilai, qtyTerhitung: qtyBatch, batches };
}

/**
 * Hitung total nilai modal seluruh stok fisik aktif di gudang (sesuai Master Inventaris `cats`)
 * menggunakan batch terbaru per `(kategori, item)`, jatuh ke rata-rata `modalMap` produk yang terhubung
 * bila stok fisik melebihi total catatan `stok_masuk`.
 * Item lama di `data` yang sudah dihapus dari Master Inventaris (`cats`) dikecualikan agar tidak menjadi stok hantu.
 */
export function hitungNilaiStokBatch(
  semuaProduk: ProdukJualan[],
  cats: StokKategori[],
  data: Record<string, Record<string, StokItemValue>> | undefined,
  modalMap: ModalMap,
  stokMasukList: StokMasuk[]
): number {
  // Hanya hitung barang aktif yang terdaftar di Master Inventaris (seragam dengan tabel Stok & Laporan Usaha)
  const activeMasterKeys = new Set<string>();
  (cats || []).forEach((c) => {
    (c.items || []).forEach((it) => activeMasterKeys.add(kunci(c.kategori, it)));
  });
  if (activeMasterKeys.size === 0) return 0;

  const modalFallbackPerKey = new Map<string, number[]>();
  semuaProduk.forEach((p) => {
    const info = modalMap[p.id];
    const m = typeof info?.hargaModal === "number" ? info.hargaModal : null;
    const r = p.stokRef;
    if (m === null || !r) return;
    const items = r.item === STOK_VARIAN_SEMUA ? cats.find((c) => c.kategori === r.kategori)?.items || [] : [r.item];
    items.forEach((it) => {
      const k = kunci(r.kategori, it);
      if (!activeMasterKeys.has(k)) return;
      modalFallbackPerKey.set(k, [...(modalFallbackPerKey.get(k) || []), m]);
    });
  });

  const batchesByKey = new Map<string, StokMasuk[]>();
  urutkanStokMasukFifo(
    stokMasukList.filter((b) => (Number(b.qty) || 0) > 0 && Number.isFinite(Number(b.modalSatuan)) && Number(b.modalSatuan) >= 0)
  )
    .reverse()
    .forEach((b) => {
      const k = kunci(b.kategori, b.item);
      if (!activeMasterKeys.has(k)) return;
      batchesByKey.set(k, [...(batchesByKey.get(k) || []), b]);
    });

  let total = 0;
  activeMasterKeys.forEach((k) => {
    const [kat, it] = k.split("||");
    let need = Math.max(0, Math.round(Number(data?.[kat]?.[it]?.jumlah) || 0));
    if (need <= 0) return;

    const batches = batchesByKey.get(k) || [];
    for (const b of batches) {
      if (!need) break;
      const take = Math.min(need, Math.max(0, Math.round(Number(b.qty) || 0)));
      if (take <= 0) continue;
      total += take * Math.round(Number(b.modalSatuan) || 0);
      need -= take;
    }

    if (need > 0) {
      const ms = modalFallbackPerKey.get(k);
      if (ms?.length) {
        total += need * (ms.reduce((a, b) => a + b, 0) / ms.length);
      }
    }
  });

  return Math.round(total);
}

export type EstimasiKategoriStok = {
  kategori: string;
  unitReady: number;
  nilaiModal: number;
  potensiJual: number;
  potensiJualLengkap: number;
  labaKotor: number;
  marginKotor: number;
  qtyTanpaModal: number;
  qtyTanpaHarga: number;
};

export type ItemStokBelumLengkap = {
  kategori: string;
  item: string;
  qty: number;
  tanpaModal: boolean;
  tanpaHarga: boolean;
  qtyTanpaModal: number;
  /** ID & nama produk POS bila sudah terhubung tetapi harga modalnya belum diisi */
  produkId?: string;
  produkNama?: string;
};

export type RingkasanEstimasiLabaStok = {
  totalUnitReady: number;
  nilaiModalStok: number;
  nilaiModalLengkap: number;
  potensiNilaiJual: number;
  potensiJualLengkap: number;
  estimasiLabaKotor: number;
  marginKotor: number;
  bebanBonusStik: number;
  qtyBonusStikTerikat: number;
  biayaOperasional: number;
  estimasiLabaBersih: number;
  marginBersih: number;
  qtyTanpaModal: number;
  qtyTanpaHarga: number;
  itemBelumLengkap: ItemStokBelumLengkap[];
  perKategori: EstimasiKategoriStok[];
};

/**
 * Hitung estimasi nilai jual, laba kotor, dan laba bersih dari seluruh stok fisik aktif di gudang (SSOT):
 * - Hanya memindai barang aktif di Master Inventaris (`cats`) agar stok lama yang sudah dihapus tidak ikut terhitung.
 * - Nilai modal: batch FIFO terbaru (identik dengan `hitungNilaiStokBatch`), jatuh ke rata-rata `modalMap`.
 * - Potensi jual: rata-rata harga jual produk yang terhubung ke stok fisik tsb.
 * - Estimasi Laba Kotor: Potensi Nilai Jual (unit lengkap harga + modal) − Nilai Modal Stok (unit lengkap).
 * - Estimasi Laba Bersih: Laba Kotor − Beban Bonus Stik PS Baru terikat (dibatasi sisa fisik PS & stok stik ready) − Biaya Operasional Usaha bulan ini.
 */
export function hitungEstimasiLabaStok(params: {
  semuaProduk: ProdukJualan[];
  cats: StokKategori[];
  data: Record<string, Record<string, StokItemValue>> | undefined;
  modalMap: ModalMap;
  stokMasukList: StokMasuk[];
  psBonusBatches?: PsBonusBatch[];
  biayaOperasional?: number;
}): RingkasanEstimasiLabaStok {
  const {
    semuaProduk,
    cats,
    data,
    modalMap,
    stokMasukList,
    psBonusBatches = [],
    biayaOperasional = 0,
  } = params;

  // Saring ketat ke Master Inventaris aktif (seragam dengan tabel Stok Jualan & Laporan Usaha)
  const activeMasterKeys = new Set<string>();
  (cats || []).forEach((c) => {
    (c.items || []).forEach((it) => activeMasterKeys.add(kunci(c.kategori, it)));
  });

  const modalFallbackPerKey = new Map<string, number[]>();
  const hargaJualPerKey = new Map<string, number[]>();
  const hargaJualPerKat = new Map<string, number[]>();
  const produkPerKey = new Map<string, ProdukJualan>();

  semuaProduk.forEach((p) => {
    const r = p.stokRef;
    if (!r) return;
    const info = modalMap[p.id];
    const m = typeof info?.hargaModal === "number" ? info.hargaModal : null;
    const h = Number(p.price) > 0 ? Math.round(Number(p.price)) : null;
    const items = r.item === STOK_VARIAN_SEMUA ? cats.find((c) => c.kategori === r.kategori)?.items || [] : [r.item];
    if (h !== null) {
      hargaJualPerKat.set(r.kategori, [...(hargaJualPerKat.get(r.kategori) || []), h]);
    }
    items.forEach((it) => {
      const k = kunci(r.kategori, it);
      if (!activeMasterKeys.has(k)) return;
      if (!produkPerKey.has(k)) produkPerKey.set(k, p);
      if (m !== null) modalFallbackPerKey.set(k, [...(modalFallbackPerKey.get(k) || []), m]);
      if (h !== null) hargaJualPerKey.set(k, [...(hargaJualPerKey.get(k) || []), h]);
    });
  });

  const batchesByKey = new Map<string, StokMasuk[]>();
  urutkanStokMasukFifo(
    stokMasukList.filter((b) => (Number(b.qty) || 0) > 0 && Number.isFinite(Number(b.modalSatuan)) && Number(b.modalSatuan) >= 0)
  )
    .reverse()
    .forEach((b) => {
      const k = kunci(b.kategori, b.item);
      if (!activeMasterKeys.has(k)) return;
      batchesByKey.set(k, [...(batchesByKey.get(k) || []), b]);
    });

  let totalUnitReady = 0;
  let nilaiModalStok = 0;
  let nilaiModalLengkap = 0;
  let potensiNilaiJual = 0;
  let potensiJualLengkap = 0;
  let qtyTanpaModal = 0;
  let qtyTanpaHarga = 0;

  const katMap = new Map<string, EstimasiKategoriStok>();
  const qtyPerKat = new Map<string, number>();
  const qtyPerKey = new Map<string, number>();
  const itemBelumLengkap: ItemStokBelumLengkap[] = [];

  activeMasterKeys.forEach((k) => {
    const [kat, it] = k.split("||");
    const qty = Math.max(0, Math.round(Number(data?.[kat]?.[it]?.jumlah) || 0));
    if (qty <= 0) return;

    totalUnitReady += qty;
    qtyPerKey.set(k, qty);
    qtyPerKat.set(kat, (qtyPerKat.get(kat) || 0) + qty);

    // Hitung modal per unit dari batch terbaru (sama persis dengan hitungNilaiStokBatch)
    let need = qty;
    let modalItem = 0;
    let qtyBermodal = 0;

    const batches = batchesByKey.get(k) || [];
    for (const b of batches) {
      if (!need) break;
      const take = Math.min(need, Math.max(0, Math.round(Number(b.qty) || 0)));
      if (take <= 0) continue;
      modalItem += take * Math.round(Number(b.modalSatuan) || 0);
      qtyBermodal += take;
      need -= take;
    }
    if (need > 0) {
      const ms = modalFallbackPerKey.get(k);
      if (ms?.length) {
        const avgM = ms.reduce((a, b) => a + b, 0) / ms.length;
        modalItem += need * avgM;
        qtyBermodal += need;
        need = 0;
      }
    }

    nilaiModalStok += modalItem;
    const itemTanpaModal = Math.max(0, qty - qtyBermodal);
    qtyTanpaModal += itemTanpaModal;

    const hs = hargaJualPerKey.get(k);
    const hargaSatuan = hs?.length ? hs.reduce((a, b) => a + b, 0) / hs.length : 0;
    const jualItem = hargaSatuan > 0 ? qty * hargaSatuan : 0;
    const itemTanpaHarga = hargaSatuan > 0 ? 0 : qty;
    potensiNilaiJual += jualItem;
    qtyTanpaHarga += itemTanpaHarga;

    if (itemTanpaModal > 0 || itemTanpaHarga > 0) {
      const linked = produkPerKey.get(k);
      itemBelumLengkap.push({
        kategori: kat,
        item: it,
        qty,
        tanpaModal: itemTanpaModal > 0,
        tanpaHarga: itemTanpaHarga > 0,
        qtyTanpaModal: itemTanpaModal,
        ...(linked ? { produkId: linked.id, produkNama: linked.name } : {}),
      });
    }

    // Laba kotor hanya dari unit yang memiliki harga jual + harga modal lengkap
    let modalLengkapItem = 0;
    let jualLengkapItem = 0;
    if (hargaSatuan > 0 && qtyBermodal > 0) {
      modalLengkapItem = modalItem;
      jualLengkapItem = qtyBermodal * hargaSatuan;
      nilaiModalLengkap += modalLengkapItem;
      potensiJualLengkap += jualLengkapItem;
    }

    const row = katMap.get(kat) || {
      kategori: kat,
      unitReady: 0,
      nilaiModal: 0,
      potensiJual: 0,
      potensiJualLengkap: 0,
      labaKotor: 0,
      marginKotor: 0,
      qtyTanpaModal: 0,
      qtyTanpaHarga: 0,
    };
    row.unitReady += qty;
    row.nilaiModal += modalItem;
    row.potensiJual += jualItem;
    row.potensiJualLengkap += jualLengkapItem;
    row.labaKotor += jualLengkapItem - modalLengkapItem;
    row.qtyTanpaModal += itemTanpaModal;
    row.qtyTanpaHarga += itemTanpaHarga;
    katMap.set(kat, row);
  });

  // Hitung beban stik bonus yang terikat pada unit PS Baru aktif di ps_bonus_fifo:
  // dibatasi oleh sisa fisik unit PS Baru yang benar-benar ready dan stok stik ready di kategori tujuan.
  const bonusNeedPerKat = new Map<string, number>();
  const sisaPsFisikPerKey = new Map<string, number>(qtyPerKey);
  let qtyBonusStikTerikat = 0;
  let bebanBonusStik = 0;

  psBonusBatches.forEach((b) => {
    const kPs = kunci(b.kategori, b.item);
    const fisikPs = sisaPsFisikPerKey.get(kPs) || 0;
    const sisaPs = Math.min(Math.max(0, Math.round(Number(b.rem) || 0)), fisikPs);
    const perUnit = Math.max(0, Math.round(Number(b.bonusStik?.qty) || 0));
    if (sisaPs <= 0 || perUnit <= 0) return;
    sisaPsFisikPerKey.set(kPs, fisikPs - sisaPs);

    const stikQty = sisaPs * perUnit;
    const katStik = b.bonusStik?.stokRef?.kategori || "";
    const itemStik = b.bonusStik?.stokRef?.item || "";
    if (!katStik) return;
    qtyBonusStikTerikat += stikQty;

    // Tentukan estimasi harga jual satuan stik bonus (spesifik item atau rata-rata kategori)
    let hargaStik = 0;
    if (itemStik && itemStik !== STOK_VARIAN_SEMUA) {
      const hs = hargaJualPerKey.get(kunci(katStik, itemStik));
      if (hs?.length) hargaStik = hs.reduce((a, x) => a + x, 0) / hs.length;
    }
    if (hargaStik <= 0) {
      const hsKat = hargaJualPerKat.get(katStik);
      if (hsKat?.length) hargaStik = hsKat.reduce((a, x) => a + x, 0) / hsKat.length;
    }
    const sudahDipakai = bonusNeedPerKat.get(katStik) || 0;
    const stokKat = qtyPerKat.get(katStik) || 0;
    const efektifQty = Math.max(0, Math.min(stikQty, stokKat - sudahDipakai));
    bonusNeedPerKat.set(katStik, sudahDipakai + efektifQty);
    if (hargaStik > 0 && efektifQty > 0) {
      bebanBonusStik += efektifQty * hargaStik;
    }
  });

  const modalRounded = Math.round(nilaiModalStok);
  const modalLengkapRounded = Math.round(nilaiModalLengkap);
  const jualRounded = Math.round(potensiNilaiJual);
  const jualLengkapRounded = Math.round(potensiJualLengkap);
  const labaKotor = Math.round(jualLengkapRounded - modalLengkapRounded);
  const marginKotor = jualLengkapRounded > 0 ? (labaKotor / jualLengkapRounded) * 100 : 0;

  const bonusRounded = Math.round(bebanBonusStik);
  const opsRounded = Math.max(0, Math.round(Number(biayaOperasional) || 0));
  const labaBersih = Math.round(labaKotor - bonusRounded - opsRounded);
  const marginBersih = jualLengkapRounded > 0 ? (labaBersih / jualLengkapRounded) * 100 : 0;

  itemBelumLengkap.sort((a, b) => b.qty - a.qty || a.item.localeCompare(b.item, "id"));

  const perKategori = Array.from(katMap.values())
    .map((c) => {
      const nm = Math.round(c.nilaiModal);
      const pj = Math.round(c.potensiJual);
      const pjl = Math.round(c.potensiJualLengkap);
      const lk = Math.round(c.labaKotor);
      return {
        ...c,
        nilaiModal: nm,
        potensiJual: pj,
        potensiJualLengkap: pjl,
        labaKotor: lk,
        marginKotor: pjl > 0 ? (lk / pjl) * 100 : 0,
      };
    })
    .sort((a, b) => b.labaKotor - a.labaKotor);

  return {
    totalUnitReady,
    nilaiModalStok: modalRounded,
    nilaiModalLengkap: modalLengkapRounded,
    potensiNilaiJual: jualRounded,
    potensiJualLengkap: jualLengkapRounded,
    estimasiLabaKotor: labaKotor,
    marginKotor,
    bebanBonusStik: bonusRounded,
    qtyBonusStikTerikat,
    biayaOperasional: opsRounded,
    estimasiLabaBersih: labaBersih,
    marginBersih,
    qtyTanpaModal,
    qtyTanpaHarga,
    itemBelumLengkap,
    perKategori,
  };
}

/** Opsi A: modal sisa tertahan = max(0, Total HPP Barang Keluar - Uang Dibayar Pembeli). */
export const hitungModalTertahan = (hppNota: number, bayarKas: number) => Math.max(0, Math.round(hppNota - bayarKas));

export type RingkasanTukarNota = {
  nilaiTukar: number;
  kas: number;
  modalTertahanDefault: number;
  modalDiakui: number;
  /** Penyesuaian atas nilai tukar nota untuk hitungan laba (negatif bila modal diakui < potongan nota). */
  penyesuaianLaba: number;
  adaKonfirmasi: boolean;
  semuaDikonfirmasi: boolean;
};

/**
 * Hitung nilai barang masuk tukar tambah yang diakui sebagai pengganti omzet dalam perhitungan Laba:
 * - Jika `tukar_tambah` sudah `DIKONFIRMASI`: pakai `modalSatuan * qty` hasil konfirmasi owner.
 * - Jika masih `MENUNGGU`: otomatis pakai Opsi A (`max(0, HPP keluar - kas)`) bila HPP nota lengkap; bila belum lengkap jatuh ke `nilaiTukar`.
 */
export function ringkasanTukarUntukLaba(
  s: Pick<PosSale, "total" | "nilaiTukar" | "tukarTambah">,
  hppNota: number,
  hppLengkap: boolean,
  ttById?: Map<string, TukarTambah>
): RingkasanTukarNota {
  const nilaiTukar = nilaiTukarPos(s);
  const kas = (Number(s.total) || 0) - nilaiTukar;
  if (!adaTukarPos(s)) {
    return { nilaiTukar: 0, kas, modalTertahanDefault: 0, modalDiakui: 0, penyesuaianLaba: 0, adaKonfirmasi: false, semuaDikonfirmasi: false };
  }

  const modalTertahanDefault = hppLengkap ? hitungModalTertahan(hppNota, kas) : nilaiTukar;
  const list = s.tukarTambah || [];
  if (!list.length) {
    const diakui = hppLengkap ? modalTertahanDefault : nilaiTukar;
    return {
      nilaiTukar,
      kas,
      modalTertahanDefault,
      modalDiakui: diakui,
      penyesuaianLaba: hppLengkap ? diakui - nilaiTukar : 0,
      adaKonfirmasi: false,
      semuaDikonfirmasi: false,
    };
  }

  const sumNilaiList = list.reduce((a, x) => a + Math.max(0, Number(x.nilai) || 0) * Math.max(1, Number(x.qty) || 1), 0);
  let modalDiakui = 0;
  let adaKonfirmasi = false;
  let semuaDikonfirmasi = true;

  list.forEach((t, idx) => {
    const qty = Math.max(1, Math.round(Number(t.qty) || 1));
    const itemNilai = Math.max(0, Math.round(Number(t.nilai) || 0)) * qty;
    const doc = ttById?.get(t.id);
    if (doc && doc.status === "DIKONFIRMASI" && typeof doc.modalSatuan === "number" && doc.modalSatuan >= 0) {
      adaKonfirmasi = true;
      modalDiakui += Math.round(doc.modalSatuan) * qty;
    } else {
      semuaDikonfirmasi = false;
      if (hppLengkap) {
        const share = sumNilaiList > 0 ? itemNilai / sumNilaiList : 1 / list.length;
        // Untuk 1 barang tukar tambah (99% kasus), nilainya persis modalTertahanDefault tanpa pembulatan ulang
        modalDiakui += list.length === 1 ? modalTertahanDefault : Math.round(modalTertahanDefault * share);
      } else {
        modalDiakui += itemNilai;
      }
    }
    void idx;
  });

  // Bila ada item yang belum punya modal sama sekali dan tukar tambah belum dikonfirmasi, jangan paksa penyesuaian
  const terpakaiPenyesuaian = hppLengkap || adaKonfirmasi;
  const finalDiakui = terpakaiPenyesuaian ? modalDiakui : nilaiTukar;

  return {
    nilaiTukar,
    kas,
    modalTertahanDefault,
    modalDiakui: finalDiakui,
    penyesuaianLaba: terpakaiPenyesuaian ? finalDiakui - nilaiTukar : 0,
    adaKonfirmasi,
    semuaDikonfirmasi,
  };
}

/** Alokasikan bilangan bulat `totalDelta` secara proporsional ke tiap `weights` agar jumlahnya tetap persis `totalDelta`. */
export function alokasiProporsional(weights: number[], totalDelta: number): number[] {
  if (!weights.length || totalDelta === 0) return weights.map(() => 0);
  const sum = weights.reduce((a, b) => a + Math.max(0, b), 0);
  if (sum <= 0) {
    const out = weights.map(() => 0);
    out[0] = totalDelta;
    return out;
  }
  const out = new Array<number>(weights.length).fill(0);
  let assigned = 0;
  let lastPositive = -1;
  weights.forEach((w, i) => {
    if (w > 0) lastPositive = i;
  });
  weights.forEach((w, i) => {
    if (i === lastPositive) return;
    const part = Math.round((totalDelta * Math.max(0, w)) / sum);
    out[i] = part;
    assigned += part;
  });
  if (lastPositive >= 0) out[lastPositive] = totalDelta - assigned;
  return out;
}

const roundNum = (v: unknown): number => {
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : 0;
  const s = String(v ?? "").replace(/[^\d-]/g, "");
  return s ? Number(s) : 0;
};

export type ItemTunaiPos = {
  id: string;
  noNota: string;
  tanggal: string;
  ts: number;
  pembeli: string;
  ringkas: string;
  jenis: "PENJUALAN" | "DP" | "BATAL_PEMBELI";
  nominal: number;
  sudahTf: boolean;
  adaJasa: boolean;
  /**
   * Tunai jasa nota ini sudah ikut Setoran harian (pembukuan disimpan). Nota tetap ditampilkan sebagai
   * bukti, statusnya mengikuti centang setoran hari itu & tidak dihitung dua kali.
   */
  viaSetoran?: { tanggal: string; nominal: number; sudah: boolean };
  /** Seluruh tunai nota sudah tercakup Setoran harian (hanya bukti, tidak menambah total tunai luar). */
  hanyaSetoran?: boolean;
};

export type ItemSetoranBelum = {
  historyId: string;
  tanggal: string;
  rowIndex: number;
  ket: string;
  nominal: number;
  /** Setoran sudah ditandai "Ya" (masuk rekening) — tampil sebagai bukti yang sudah dicoret. */
  sudah?: boolean;
};

export type ItemOwnerTunai = {
  id: string;
  jenis: "PEMASUKAN" | "PENGELUARAN";
  tanggal: string;
  nama: string;
  kategori: string;
  nominal: number;
};

export type ItemPrivePosisi = {
  id: string;
  tanggal: string;
  timestamp: number;
  tujuan: string;
  catatan?: string;
  sumberProfit: SumberProfit;
  metode: "TRANSFER" | "CASH";
  nominal: number;
};

export type PosisiDana = {
  /** Arus kas operasional bisnis murni (Masuk − Keluar, sebelum Prive Owner). */
  saldoOperasional: number;
  /** Total dana tersisa di URBAN (saldoOperasional − priveTotal = estimasiRekening + tunaiDiLuarRekening). */
  totalSaldo: number;
  estimasiRekening: number;
  tunaiDiLuarRekening: number;
  /** Prive / Tarik Profit Owner aktif sesudah kalibrasi Modal Usaha (bila ada). */
  priveTotal: number;
  priveTransfer: number;
  priveCash: number;
  itemPrive: ItemPrivePosisi[];
  posTunaiDiLuarSetoran: number;
  setoranBelumAktif: number;
  setoranBelumHistoris: number;
  ownerTunaiMasuk: number;
  ownerTunaiKeluar: number;
  ownerTunaiNet: number;
  modalAnchorTanggal: string | null;
  itemPos: ItemTunaiPos[];
  itemSetoran: ItemSetoranBelum[];
  /** Setoran harian yang sudah di-TF (bukti, tidak dihitung). */
  itemSetoranSudah: ItemSetoranBelum[];
  itemOwner: ItemOwnerTunai[];
};

/**
 * Tunai nota DP (per pembayaran, sesudah kalibrasi Modal) yang BELUM disetor ke rekening.
 * Data lama tanpa status per pembayaran mengikuti tanda `tunaiSudahSetor` nota.
 */
const cashPembayaranBelumSetor = (
  s: Pick<PosSale, "pembayaran" | "tunaiSudahSetor">,
  modalAnchorTs: number,
): number =>
  (s.pembayaran || [])
    .filter((p) => p.metode === "CASH")
    .filter((p) => !(modalAnchorTs > 0 && (Number(p.ts) || 0) < modalAnchorTs))
    .filter((p) => !(typeof p.sudahSetor === "boolean" ? p.sudahSetor : Boolean(s.tunaiSudahSetor)))
    .reduce((a, p) => a + Math.max(0, roundNum(p.jumlah)), 0);

const ringkasBarangPos = (items?: Pick<PosItem, "nama" | "qty">[]): string =>
  (items || []).map((it) => ((Number(it.qty) || 1) > 1 ? `${it.nama} ×${it.qty}` : it.nama)).join(", ") || "Transaksi POS";

const adaItemJasaPos = (items?: Pick<PosItem, "kategori">[]): boolean =>
  (items || []).some((it) => it.kategori === "ISI GAME" || it.kategori === "SERVIS" || it.kategori === "RENTAL");

/**
 * Pisahkan saldo total (Masuk - Keluar) menjadi perkiraan uang di Rekening vs Tunai di luar rekening
 * tanpa menggandakan catatan lama sebelum kalibrasi Modal Usaha (bila Modal ada dalam periode).
 */
export function ringkasPosisiDana(params: {
  netTotal: number;
  filteredHistory: (Pick<HistoryItem, "tanggal" | "rowsSetoran" | "rowsJasaAks"> & { id?: string })[];
  posTerjual: (Pick<PosSale, "noNota" | "ts" | "lunasTs" | "total" | "nilaiTukar" | "metode" | "pembayaran" | "tukarTambah" | "dpSudahDiSaldo" | "batal" | "status"> &
    Partial<Pick<PosSale, "id" | "tanggal" | "pembeli" | "tunaiSudahSetor">> & { items?: Pick<PosItem, "nama" | "qty" | "kategori">[] })[];
  posDibuat: (Pick<PosSale, "noNota" | "ts" | "lunasTs" | "total" | "nilaiTukar" | "metode" | "pembayaran" | "dp" | "status" | "batal"> &
    Partial<Pick<PosSale, "id" | "tanggal" | "pembeli" | "tunaiSudahSetor">> & { items?: Pick<PosItem, "nama" | "qty" | "kategori">[] })[];
  pemasukanOwner: (Pick<TransaksiOwner, "harga" | "kategori" | "nama" | "tanggal" | "timestamp" | "metode"> & { id?: string })[];
  pengeluaranOwner: (Pick<TransaksiOwner, "harga" | "tanggal" | "timestamp" | "metode"> &
    Partial<Pick<TransaksiOwner, "id" | "nama" | "kategori">>)[];
  priveOwner?: (Pick<PriveOwner, "tanggal" | "timestamp" | "nominal" | "metode" | "sumberProfit" | "tujuan"> &
    Partial<Pick<PriveOwner, "id" | "catatan">>)[];
}): PosisiDana {
  const { netTotal, filteredHistory, posTerjual, posDibuat, pemasukanOwner, pengeluaranOwner, priveOwner = [] } = params;

  const modalItems = pemasukanOwner.filter((o) => {
    const kat = String(o.kategori || "").trim().toLowerCase();
    const nm = String(o.nama || "").trim().toLowerCase();
    return kat === "modal" || nm.includes("modal usaha");
  });
  const modalAnchorTs = modalItems.length
    ? Math.max(...modalItems.map((o) => Number(o.timestamp) || Date.parse(o.tanggal) || 0))
    : 0;
  const modalAnchorTanggal = modalAnchorTs > 0 ? tanggalHariKerja(modalAnchorTs) : null;

  const syncedNotaCash = new Map<string, number>();
  /** Nota jasa tunai -> pembukuan (setoran) yang memuatnya */
  const notaSetoran = new Map<string, { tanggal: string; sudah: boolean }>();
  const itemPos: ItemTunaiPos[] = [];
  const itemSetoran: ItemSetoranBelum[] = [];
  const itemSetoranSudah: ItemSetoranBelum[] = [];
  const itemOwner: ItemOwnerTunai[] = [];
  let setoranBelumAktif = 0;
  let setoranBelumHistoris = 0;

  filteredHistory.forEach((h) => {
    const setoranIsi = ((h as any).rowsSetoran || []).filter((s: any) => Math.max(0, roundNum(s?.harga ?? s?.nominal)) > 0);
    const setoranLunas = setoranIsi.length > 0 && setoranIsi.every((s: any) => !(s?.bayar === "Belum" || s?.isTransfer === "Belum"));
    ((h as any).rowsJasaAks || []).forEach((r: any) => {
      if (!(r?._nota || r?._sumber === "pos")) return;
      if (!String(r?.bayar || "").toLowerCase().includes("cash")) return;
      const val = Math.max(0, roundNum(r.harga));
      if (val > 0 && r._nota) {
        syncedNotaCash.set(r._nota, (syncedNotaCash.get(r._nota) || 0) + val);
        notaSetoran.set(r._nota, { tanggal: String(h.tanggal || ""), sudah: setoranLunas });
      }
    });
    ((h as any).rowsSetoran || []).forEach((s: any, idx: number) => {
      const val = Math.max(0, roundNum(s?.harga ?? s?.nominal));
      if (val <= 0) return;
      const belum = s?.bayar === "Belum" || s?.isTransfer === "Belum";
      if (!belum) {
        // Sudah di-TF: tetap tampil di rincian sebagai bukti yang sudah dicoret
        const sudah = s?.bayar === "Ya" || s?.isTransfer === "Ya";
        if (sudah && !(modalAnchorTanggal && String(h.tanggal || "") < modalAnchorTanggal)) {
          itemSetoranSudah.push({
            historyId: String(h.id || ""),
            tanggal: String(h.tanggal || ""),
            rowIndex: idx,
            ket: String(s?.ket || "Setoran harian"),
            nominal: val,
            sudah: true,
          });
        }
        return;
      }
      if (modalAnchorTanggal && String(h.tanggal || "") < modalAnchorTanggal) {
        setoranBelumHistoris += val;
      } else {
        setoranBelumAktif += val;
        itemSetoran.push({
          historyId: String(h.id || ""),
          tanggal: String(h.tanggal || ""),
          rowIndex: idx,
          ket: String(s?.ket || "Setoran harian"),
          nominal: val,
        });
      }
    });
  });

  let posTunaiDiLuarSetoran = 0;
  posTerjual.forEach((s) => {
    const kas = arusKasNota(s);
    if (kas.cash <= 0) return;
    let cashAktif = kas.cash;
    if (modalAnchorTs > 0) {
      if (s.pembayaran?.length) {
        cashAktif = s.pembayaran
          .filter((p) => p.metode === "CASH" && (Number(p.ts) || 0) >= modalAnchorTs)
          .reduce((a, p) => a + Math.max(0, roundNum(p.jumlah)), 0);
        cashAktif = Math.min(kas.cash, cashAktif);
      } else {
        const txTs = Number(s.lunasTs) || Number(s.ts) || 0;
        if (txTs > 0 && txTs < modalAnchorTs) return;
      }
    }
    const synced = syncedNotaCash.get(s.noNota) || 0;
    const diLuarSetoran = Math.max(0, cashAktif - synced);
    const infoSetoran = synced > 0 ? notaSetoran.get(s.noNota) : undefined;
    const viaSetoran = infoSetoran ? { ...infoSetoran, nominal: Math.min(synced, cashAktif) } : undefined;
    const tsNota = Number(s.lunasTs) || Number(s.ts) || 0;
    if (diLuarSetoran <= 0) {
      // Seluruh tunai nota sudah ikut Setoran harian: tetap tampil sebagai bukti (tidak dihitung dua kali)
      if (viaSetoran && viaSetoran.nominal > 0) {
        itemPos.push({
          id: String(s.id || s.noNota),
          noNota: s.noNota,
          tanggal: s.tanggal || (tsNota ? tanggalHariKerja(tsNota) : ""),
          ts: tsNota,
          pembeli: String(s.pembeli || "-"),
          ringkas: ringkasBarangPos(s.items),
          jenis: "PENJUALAN",
          nominal: viaSetoran.nominal,
          sudahTf: viaSetoran.sudah,
          adaJasa: adaItemJasaPos(s.items),
          viaSetoran,
          hanyaSetoran: true,
        });
      }
      return;
    }
    // Nota DP: status setor per pembayaran (pelunasan tunai baru tetap "belum" walau DP sudah dicoret)
    const belum = s.pembayaran?.length
      ? Math.min(diLuarSetoran, cashPembayaranBelumSetor(s, modalAnchorTs))
      : s.tunaiSudahSetor ? 0 : diLuarSetoran;
    const sudahTf = belum <= 0;
    posTunaiDiLuarSetoran += belum;
    itemPos.push({
      id: String(s.id || s.noNota),
      noNota: s.noNota,
      tanggal: s.tanggal || (tsNota ? tanggalHariKerja(tsNota) : ""),
      ts: tsNota,
      pembeli: String(s.pembeli || "-"),
      ringkas: ringkasBarangPos(s.items),
      jenis: "PENJUALAN",
      nominal: belum > 0 ? belum : diLuarSetoran,
      sudahTf,
      adaJasa: adaItemJasaPos(s.items),
      ...(viaSetoran ? { viaSetoran } : {}),
    });
  });

  posDibuat.forEach((s) => {
    const openOrHangus = (s.status === "DP" && !s.batal) || s.status === "BATAL_PEMBELI";
    if (!openOrHangus) return;
    let cashAktif = 0;
    if (s.pembayaran?.length) {
      s.pembayaran.forEach((p) => {
        if (p.metode !== "CASH") return;
        if (modalAnchorTs > 0 && (Number(p.ts) || 0) < modalAnchorTs) return;
        cashAktif += Math.max(0, roundNum(p.jumlah));
      });
    } else if (s.metode === "CASH") {
      if (modalAnchorTs > 0 && (Number(s.ts) || 0) < modalAnchorTs) return;
      cashAktif = Math.max(0, roundNum(s.dp ?? s.total));
    }
    if (cashAktif <= 0) return;
    const belum = s.pembayaran?.length
      ? Math.min(cashAktif, cashPembayaranBelumSetor(s, modalAnchorTs))
      : s.tunaiSudahSetor ? 0 : cashAktif;
    const sudahTf = belum <= 0;
    posTunaiDiLuarSetoran += belum;
    const tsNota = Number(s.ts) || 0;
    itemPos.push({
      id: String(s.id || s.noNota),
      noNota: s.noNota,
      tanggal: s.tanggal || (tsNota ? tanggalHariKerja(tsNota) : ""),
      ts: tsNota,
      pembeli: String(s.pembeli || "-"),
      ringkas: ringkasBarangPos(s.items),
      jenis: s.status === "DP" ? "DP" : "BATAL_PEMBELI",
      nominal: belum > 0 ? belum : cashAktif,
      sudahTf,
      adaJasa: false,
    });
  });

  let ownerTunaiMasuk = 0;
  pemasukanOwner.forEach((o) => {
    if (o.metode !== "CASH") return;
    const ts = Number(o.timestamp) || Date.parse(o.tanggal) || 0;
    if (modalAnchorTs > 0 && ts > 0 && ts < modalAnchorTs) return;
    const nominal = Math.max(0, roundNum(o.harga));
    if (nominal <= 0) return;
    ownerTunaiMasuk += nominal;
    itemOwner.push({
      id: String(o.id || ""),
      jenis: "PEMASUKAN",
      tanggal: String(o.tanggal || ""),
      nama: String(o.nama || o.kategori || "-"),
      kategori: String(o.kategori || "Lainnya"),
      nominal,
    });
  });

  let ownerTunaiKeluar = 0;
  pengeluaranOwner.forEach((o) => {
    if (o.metode !== "CASH") return;
    const ts = Number(o.timestamp) || Date.parse(o.tanggal) || 0;
    if (modalAnchorTs > 0 && ts > 0 && ts < modalAnchorTs) return;
    const nominal = Math.max(0, roundNum(o.harga));
    if (nominal <= 0) return;
    ownerTunaiKeluar += nominal;
    itemOwner.push({
      id: String(o.id || ""),
      jenis: "PENGELUARAN",
      tanggal: String(o.tanggal || ""),
      nama: String(o.nama || o.kategori || "-"),
      kategori: String(o.kategori || "Lainnya"),
      nominal,
    });
  });

  let priveTransfer = 0;
  let priveCash = 0;
  const itemPrive: ItemPrivePosisi[] = [];
  priveOwner.forEach((d) => {
    const tgl = String(d.tanggal || "").slice(0, 10);
    if (modalAnchorTanggal && tgl && tgl < modalAnchorTanggal) return;
    const ts = Number(d.timestamp) || Date.parse(d.tanggal) || 0;
    if (modalAnchorTs > 0 && ts > 0 && ts < modalAnchorTs) return;
    const nominal = Math.max(0, roundNum(d.nominal));
    if (nominal <= 0) return;
    const metode: "TRANSFER" | "CASH" = d.metode === "CASH" ? "CASH" : "TRANSFER";
    if (metode === "CASH") priveCash += nominal;
    else priveTransfer += nominal;
    itemPrive.push({
      id: String(d.id || ""),
      tanggal: String(d.tanggal || ""),
      timestamp: ts,
      tujuan: String(d.tujuan || "Tarik profit Owner"),
      catatan: d.catatan ? String(d.catatan) : undefined,
      sumberProfit: d.sumberProfit === "RENTAL" || d.sumberProfit === "USAHA" ? d.sumberProfit : "GABUNGAN",
      metode,
      nominal,
    });
  });

  itemPos.sort((a, b) => b.ts - a.ts);
  itemSetoran.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  itemSetoranSudah.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  itemOwner.sort((a, b) => b.tanggal.localeCompare(a.tanggal));
  itemPrive.sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.timestamp - a.timestamp);

  const priveTotal = priveTransfer + priveCash;
  const totalSaldoSetelahPrive = netTotal - priveTotal;
  const ownerTunaiNet = ownerTunaiMasuk - ownerTunaiKeluar;
  const tunaiDiLuarRekening = posTunaiDiLuarSetoran + setoranBelumAktif + ownerTunaiNet - priveCash;
  return {
    saldoOperasional: netTotal,
    totalSaldo: totalSaldoSetelahPrive,
    estimasiRekening: totalSaldoSetelahPrive - tunaiDiLuarRekening,
    tunaiDiLuarRekening,
    priveTotal,
    priveTransfer,
    priveCash,
    itemPrive,
    posTunaiDiLuarSetoran,
    setoranBelumAktif,
    setoranBelumHistoris,
    ownerTunaiMasuk,
    ownerTunaiKeluar,
    ownerTunaiNet,
    modalAnchorTanggal,
    itemPos,
    itemSetoran,
    itemSetoranSudah,
    itemOwner,
  };
}
