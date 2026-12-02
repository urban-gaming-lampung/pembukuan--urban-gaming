/**
 * BARANG JUALAN — satu pintu (Stok › Atur stok).
 *
 * Produk jualan (nama, foto, sub-kategori, harga jual) ada di `products`, jumlahnya dihitung
 * di stok jualan (`data/stok` + master), dan harga modal disimpan TERPISAH di
 * `product_costs/{productId}` (hanya owner / super admin) karena `products` dibaca publik.
 * Riwayat harga modal disimpan supaya laba bulan lalu tetap akurat walau modal berubah.
 */
import { useEffect, useState } from "react";
import { addDoc, arrayUnion, collection, deleteDoc, doc, getDoc, getDocFromServer, getDocs, onSnapshot, query, runTransaction, serverTimestamp, setDoc, where } from "firebase/firestore";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { auth, db, storage } from "./firebase";
import type { StokKategori } from "../hooks/useStokData";
import {
  applyMasterChanges, commitStokChanges, patchDalamPerjalanan, prepareStokWrites,
  renameJualanItem, type StokLog, type StokPatch, writeStokInTx, kunciStok,
} from "./stokJualan";
import type { StokItemValue } from "../hooks/useStokData";
import { rupiah } from "./format";
import {
  hapusStokOtomatisBilaYatim, Kondisi, kondisiProduk, kunciNamaProduk, namaJualan, PILIH_SAAT_CHECKOUT, planStokSync, ProdukSync, StokRef, stokBaruUntukProduk, SubKategoriJualan,
} from "./posSales";
import { ringkasanModalAktifProduk } from "./akuntansiUsaha";
import {
  BonusStikSpec, isUnitPsBaruRef, PsBonusBatch, PsBonusFifoDoc, rancangBackfillPsBonusFifo,
  sesuaikanHapusPsBonusBatch, tambahPsBonusBatch, ubahPsBonusBatch,
} from "./psBonusFifo";

export type { BonusStikSpec, PsBonusBatch };
export const cleanBonusStik = (b?: BonusStikSpec | null): BonusStikSpec | null =>
  b && b.qty > 0 && (b.produkId || b.stokRef)
    ? {
        produkId: String(b.produkId || ""),
        produkNama: String(b.produkNama || ""),
        qty: Math.max(1, Math.round(Number(b.qty) || 1)),
        ...(typeof b.pakaiBox === "boolean" ? { pakaiBox: b.pakaiBox } : {}),
        stokRef: b.stokRef ? { kategori: String(b.stokRef.kategori), item: String(b.stokRef.item) } : null,
      }
    : null;

export const KATEGORI_PENGELUARAN_STOK = "Stok Jualan";

export type ProdukJualan = ProdukSync & {
  price: number;
  imageUrl?: string;
  subcategory?: SubKategoriJualan | null;
  defaultBonusStik?: BonusStikSpec | null;
  /** Keterangan singkat barang yang tampil di POS & salin Laporan Usaha. */
  keterangan?: string;
};
export type ModalInfo = { hargaModal: number | null; riwayat: { dari: number; modal: number }[] };
export type ModalMap = Record<string, ModalInfo>;

const sameRef = (a?: StokRef | null, b?: StokRef | null) => (a ? kunciStok(a) : "") === (b ? kunciStok(b) : "");

/** Semua produk JUALAN (realtime) — dipakai Input Stok, menu Stok, & analitik. */
export function useProdukJualan(): { products: ProdukJualan[]; loaded: boolean } {
  const [products, setProducts] = useState<ProdukJualan[]>([]);
  const [loaded, setLoaded] = useState(false);
  useEffect(
    () =>
      onSnapshot(
        collection(db, "products"),
        (s) => {
          setProducts(s.docs.map((d) => ({ id: d.id, ...(d.data() as any) })).filter((p) => p.category === "JUALAN"));
          setLoaded(true);
        },
        (e) => { console.warn("products:", e); setLoaded(true); }
      ),
    []
  );
  return { products, loaded };
}

/** Harga modal semua produk (owner / super admin). */
export function useModalProduk(enabled = true): { map: ModalMap; loaded: boolean } {
  const [map, setMap] = useState<ModalMap>({});
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      collection(db, "product_costs"),
      (s) => {
        const m: ModalMap = {};
        s.docs.forEach((d) => {
          const x = d.data() as any;
          m[d.id] = {
            hargaModal: typeof x.hargaModal === "number" ? x.hargaModal : null,
            riwayat: Array.isArray(x.riwayat) ? x.riwayat.filter((r: any) => typeof r?.modal === "number" && typeof r?.dari === "number") : [],
          };
        });
        setMap(m);
        setLoaded(true);
      },
      (e) => { console.warn("product_costs:", e); setLoaded(true); }
    );
  }, [enabled]);
  return { map, loaded };
}

/** Harga modal yang berlaku saat transaksi `ts` (perkiraan = memakai harga modal sesudahnya). */
export function modalPada(info: ModalInfo | undefined, ts: number): { modal: number; perkiraan: boolean } | null {
  const r = [...(info?.riwayat || [])].sort((a, b) => a.dari - b.dari);
  if (!r.length) return typeof info?.hargaModal === "number" ? { modal: info.hargaModal, perkiraan: true } : null;
  let pick: { dari: number; modal: number } | null = null;
  for (const x of r) if (x.dari <= ts) pick = x;
  return pick ? { modal: pick.modal, perkiraan: false } : { modal: r[0].modal, perkiraan: true };
}

/** Kompres foto (sisi terpanjang maks `maksPx`, JPEG) — dipakai foto produk & tukar tambah. */
export async function kompresFoto(file: File, maksPx = 1000): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("File harus berupa gambar.");
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error("Foto tidak bisa dibaca."));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Foto tidak bisa dibuka."));
    i.src = dataUrl;
  });
  const scale = Math.min(1, maksPx / Math.max(img.width, img.height));
  const c = document.createElement("canvas");
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("Kompres foto gagal."))), "image/jpeg", 0.82));
}

/** Kompres foto (maks 1000 px, JPEG) lalu unggah ke folder products/. */
export async function uploadFotoProduk(file: File): Promise<string> {
  const blob = await kompresFoto(file, 1000);
  const safe = file.name.replace(/\.[^.]+$/, "").replace(/[^a-zA-Z0-9]+/g, "_").slice(0, 40) || "foto";
  const r = storageRef(storage, `products/${Date.now()}_${safe}.jpg`);
  await uploadBytes(r, blob, { contentType: "image/jpeg" });
  return getDownloadURL(r);
}

/**
 * Pratinjau: barang stok mana yang akan dipakai bila "Otomatis".
 * `produkLain` = produk lain (barang stoknya tidak boleh ikut dipakai: 1 produk = 1 barang stok).
 */
export function pratinjauOtomatis(nama: string, sub: SubKategoriJualan, kondisi: Kondisi, master: StokKategori[], produkLain: ProdukSync[] = []): { ref: StokRef; baru: boolean } | null {
  if (!nama.trim()) return null;
  const plan = planStokSync([{ id: "_", name: namaJualan(nama), category: "JUALAN", subcategory: sub, kondisi, stokRef: undefined }], master, produkLain);
  return plan.links[0] ? { ref: plan.links[0].ref, baru: plan.links[0].baru } : null;
}

export type BarangJualanInput = {
  id?: string;
  nama: string;
  subkategori: SubKategoriJualan;
  kondisi: Kondisi;
  hargaJual: number;
  hargaModal: number | null;
  imageUrl: string;
  /** undefined = Otomatis, null = tidak dihubungkan */
  stokRef: StokRef | null | undefined;
  /** Aturan bonus stik bawaan khusus unit PS Baru (angka + pakaiBox) */
  defaultBonusStik?: BonusStikSpec | null;
  /** Keterangan singkat barang (muncul di POS & salin Laporan Usaha) */
  keterangan?: string;
};
export type StokMasukInput = {
  qty: number;
  modalSatuan: number;
  tanggal: string;
  catatPengeluaran: boolean;
  varian?: string;
  bonusStik?: BonusStikSpec | null;
  dalamPerjalanan?: boolean;
  keterangan?: string;
};

/** Rapikan teks keterangan barang (1 baris bersih, maks 160 karakter). */
export const rapikanKeterangan = (s?: string | null) =>
  String(s || "").replace(/\s+/g, " ").trim().slice(0, 160);

/**
 * Simpan barang jualan + hubungan stok + harga modal + (opsional) stok masuk & pengeluaran.
 * `sebelum` = data produk sebelum diedit (null untuk barang baru).
 */
export async function simpanBarangJualan(
  input: BarangJualanInput,
  sebelum: ProdukJualan | null,
  semuaProduk: ProdukJualan[],
  modalSebelum: number | null,
  jumlahStok: (r: StokRef) => number | undefined,
  masuk?: StokMasukInput
): Promise<{ id: string; stokRef: StokRef | null; dibuat: boolean }> {
  const nama = namaJualan(input.nama);
  if (!nama) throw new Error("Nama barang wajib diisi.");
  // Produk Rp 0 bonus dihapus — bonus stik dikelola otomatis lewat batch PS Baru
  if (!Number.isFinite(input.hargaJual) || input.hargaJual <= 0) throw new Error("Harga jual wajib lebih dari Rp 0.");
  const lain = semuaProduk.filter((p) => p.id !== input.id);
  // Produk dobel (kata sama walau urutan beda, kondisi sama) membuat stok & riwayat tercampur
  const kunciNama = kunciNamaProduk(nama);
  const kembar = lain.find((p) => p.category === "JUALAN" && kunciNamaProduk(p.name) === kunciNama && kondisiProduk(p) === input.kondisi);
  if (kembar) throw new Error(`Produk "${kembar.name}" sudah ada. Buka produk itu untuk menambah stok, atau bedakan namanya.`);

  // 1. Tentukan barang stok
  let ref: StokRef | null = input.stokRef === undefined ? null : input.stokRef;
  let auto = false;
  let dibuat = false;
  let bersihkan: StokRef | null = null;
  if (input.stokRef === undefined) {
    const snap = await getDocFromServer(doc(db, "data", "master_stok_categories"));
    const master = snap.data()?.jualan;
    if (!Array.isArray(master)) throw new Error("Master stok belum terbaca, coba lagi.");
    const plan = planStokSync([{ id: "_", name: nama, category: "JUALAN", subcategory: input.subkategori, kondisi: input.kondisi, stokRef: undefined }], master as StokKategori[], lain);
    const l = plan.links[0];
    ref = l.ref;
    dibuat = l.baru;
    auto = l.baru || (!!sebelum?.stokAuto && sameRef(sebelum.stokRef, l.ref));
    if (l.baru) await applyMasterChanges(plan.add);
    if (sebelum?.stokAuto && sebelum.stokRef && !sameRef(sebelum.stokRef, ref)) bersihkan = sebelum.stokRef;
  } else if (sebelum) {
    const tetap = sameRef(ref, sebelum.stokRef ?? null);
    if (tetap) {
      auto = !!sebelum.stokAuto;
      // Barang stok yang dibuat khusus untuk produk ini ikut ganti nama
      const dipakaiLain = !!ref && lain.some((p) => sameRef(p.stokRef, ref));
      if (ref && auto && !dipakaiLain && nama !== sebelum.name && ref.item !== PILIH_SAAT_CHECKOUT) {
        const target = stokBaruUntukProduk({ name: nama, subcategory: input.subkategori, kondisi: input.kondisi }).item;
        try {
          const renamed = await renameJualanItem(ref.kategori, ref.item, target);
          if (renamed) ref = { kategori: ref.kategori, item: renamed };
        } catch (e) {
          console.warn("Ganti nama barang stok gagal:", e);
        }
      }
    } else if (sebelum.stokAuto && sebelum.stokRef) {
      bersihkan = sebelum.stokRef;
    }
  }

  // 2. Produk (publik: tanpa harga modal)
  const keteranganBersih = input.keterangan !== undefined ? rapikanKeterangan(input.keterangan) : undefined;
  const data: Record<string, unknown> = {
    name: nama,
    price: Math.round(input.hargaJual),
    category: "JUALAN",
    subcategory: input.subkategori,
    kondisi: input.kondisi,
    imageUrl: input.imageUrl || "",
    stokRef: ref,
    stokAuto: auto,
    ...(input.defaultBonusStik !== undefined ? { defaultBonusStik: cleanBonusStik(input.defaultBonusStik) } : {}),
    ...(keteranganBersih !== undefined ? { keterangan: keteranganBersih } : {}),
  };
  let id = input.id;
  if (id) await setDoc(doc(db, "products", id), data, { merge: true });
  else id = (await addDoc(collection(db, "products"), { ...data, createdAt: serverTimestamp() })).id;

  // 3. Harga modal (privat) + riwayat
  if (input.hargaModal !== modalSebelum) {
    const now = Date.now();
    await setDoc(
      doc(db, "product_costs", id),
      typeof input.hargaModal === "number"
        ? { hargaModal: Math.round(input.hargaModal), updatedAt: now, riwayat: arrayUnion({ dari: now, modal: Math.round(input.hargaModal) }) }
        : { hargaModal: null, updatedAt: now },
      { merge: true }
    );
  }

  // 4. Stok masuk (+ pengeluaran) & sinkron keterangan ke data/stok
  const sinkronKeteranganStok = keteranganBersih !== undefined && !!ref && ref.item !== PILIH_SAAT_CHECKOUT;
  if (masuk && masuk.qty > 0) {
    if (!ref) throw new Error("Hubungkan barang ke stok dulu untuk menambah stok.");
    const target = ref.item === PILIH_SAAT_CHECKOUT ? (masuk.varian ? { kategori: ref.kategori, item: masuk.varian } : null) : ref;
    if (!target) throw new Error("Pilih varian untuk stok masuk.");
    await tambahStokMasuk({ id: id!, nama }, target, {
      qty: Math.round(masuk.qty),
      modalSatuan: Math.round(masuk.modalSatuan || 0),
      tanggal: masuk.tanggal,
      catatPengeluaran: masuk.catatPengeluaran,
      bonusStik: cleanBonusStik(masuk.bonusStik),
      dalamPerjalanan: Boolean(masuk.dalamPerjalanan),
      ...(masuk.keterangan !== undefined
        ? { keterangan: rapikanKeterangan(masuk.keterangan) }
        : sinkronKeteranganStok
          ? { keterangan: keteranganBersih }
          : {}),
    });
  } else if (sinkronKeteranganStok && ref) {
    await simpanKeteranganStokJikaAda(ref, keteranganBersih!);
  }

  // 5. Barang stok otomatis lama yang ditinggalkan
  if (bersihkan) {
    await hapusStokOtomatisBilaYatim(bersihkan, lain.map((p) => (p.id === id ? { ...p, stokRef: ref } : p)), jumlahStok(bersihkan)).catch(() => false);
  }
  return { id, stokRef: ref, dibuat };
}

/** Awalan catatan riwayat untuk stok masuk dari Input Stok. */
export const catatanStokMasuk = (nama: string) => `Input Stok · ${nama}`;

// ============================================================
// Catatan STOK MASUK (bisa dilihat & diedit; stok & pengeluaran ikut menyesuaikan)
// ============================================================

/** Satu kali barang datang / dibeli. Jumlah stok & pengeluaran diturunkan dari catatan ini. */
export type StokMasuk = {
  id: string;
  produkId: string;
  produkNama: string;
  kategori: string;
  item: string;
  qty: number;
  modalSatuan: number;
  tanggal: string; // YYYY-MM-DD (tanggal beli)
  catatPengeluaran: boolean;
  expenseId: string | null;
  ts: number;
  oleh: string;
  updatedAt?: number;
  /** Barang dari tukar tambah: nilainya sudah tercatat di nota POS (bukan pengeluaran). */
  sumber?: "TUKAR_TAMBAH";
  noNota?: string;
  tukarTambahId?: string;
  /** Khusus unit PS Baru: stik bonus etalase per 1 unit PS pada batch ini. */
  bonusStik?: BonusStikSpec | null;
  /** True bila barang sudah dibeli dari supplier namun masih dalam perjalanan (belum tiba di toko). */
  dalamPerjalanan?: boolean;
};
/** Catatan stok masuk dari tukar tambah — dikelola lewat notanya, bukan diedit manual. */
export const dariTukarTambah = (r: Pick<StokMasuk, "sumber">) => r.sumber === "TUKAR_TAMBAH";
export type StokMasukData = {
  qty: number;
  modalSatuan: number;
  tanggal: string;
  catatPengeluaran: boolean;
  bonusStik?: BonusStikSpec | null;
  dalamPerjalanan?: boolean;
  /** Keterangan barang pada data/stok (undefined = biarkan keterangan lama tetap utuh). */
  keterangan?: string;
};

/**
 * Perbarui keterangan (`catatan`) pada `data/stok.jualan[kat][item]` hanya jika entri stok
 * sudah memiliki jumlah angka (agar produk baru berstatus "Stok ?" tidak berubah jadi "Habis 0").
 */
export async function simpanKeteranganStokJikaAda(ref: StokRef, keterangan: string): Promise<boolean> {
  if (!ref || ref.item === PILIH_SAAT_CHECKOUT) return false;
  const clean = rapikanKeterangan(keterangan);
  const stokDoc = doc(db, "data", "stok");
  let changed = false;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(stokDoc);
    const cur = (snap.data()?.jualan as Record<string, Record<string, StokItemValue>> | undefined)?.[ref.kategori]?.[ref.item];
    if (!cur || typeof cur.jumlah !== "number") return;
    if (String(cur.catatan || "").trim() === clean) return;
    tx.set(stokDoc, { jualan: { [ref.kategori]: { [ref.item]: { catatan: clean } } } }, { merge: true });
    changed = true;
  });
  return changed;
}

/** Hitung selisih jumlah unit `dalamPerjalanan` saat satu batch stok masuk dibuat / diubah / dihapus. */
export function hitungDeltaDalamPerjalanan(
  prevQty: number,
  prevDalamPerjalanan: boolean | undefined,
  nextQty: number,
  nextDalamPerjalanan: boolean | undefined
): number {
  const prev = prevDalamPerjalanan ? Math.max(0, Math.round(prevQty)) : 0;
  const next = nextDalamPerjalanan ? Math.max(0, Math.round(nextQty)) : 0;
  return next - prev;
}

const tglLabel = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return y ? new Date(y, m - 1, d).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : ymd;
};
const namaPengeluaran = (nama: string, item: string, qty: number) => `Stok jualan: ${nama}${item !== nama ? ` (${item})` : ""} × ${qty}`;

/** Urutan riwayat stok masuk: tanggal beli terbaru dulu. */
const urutTerbaru = (l: StokMasuk[]) => [...l].sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.ts - a.ts);

/** Seluruh catatan stok masuk (realtime) — dipakai penilaian nilai stok batch & analitik HPP FIFO. */
export function useSemuaStokMasuk(enabled = true): { list: StokMasuk[]; loading: boolean } {
  const [list, setList] = useState<StokMasuk[]>([]);
  const [loading, setLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) { setList([]); setLoading(false); return; }
    setLoading(true);
    return onSnapshot(
      collection(db, "stok_masuk"),
      (s) => {
        setList(urutTerbaru(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StokMasuk, "id">) }))));
        setLoading(false);
      },
      (e) => { console.warn("stok_masuk all:", e); setLoading(false); }
    );
  }, [enabled]);
  return { list, loading };
}

/** Antrean FIFO batch PS Baru & bonus stiknya (dibaca POS kasir maupun Owner tanpa membuka harga modal). */
export function usePsBonusFifo(enabled = true): { batches: PsBonusBatch[]; loaded: boolean } {
  const [batches, setBatches] = useState<PsBonusBatch[]>([]);
  const [loaded, setLoaded] = useState(!enabled);
  useEffect(() => {
    if (!enabled) { setBatches([]); setLoaded(true); return; }
    return onSnapshot(
      doc(db, "data", "ps_bonus_fifo"),
      (s) => {
        const d = s.data() as PsBonusFifoDoc | undefined;
        setBatches(Array.isArray(d?.batches) ? d!.batches : []);
        setLoaded(true);
      },
      (e) => { console.warn("ps_bonus_fifo:", e); setLoaded(true); }
    );
  }, [enabled]);
  return { batches, loaded };
}

/** Seed batch `stok_masuk` PS Baru lama yang belum tercatat ke `data/ps_bonus_fifo`. */
export async function sinkronBackfillPsBonusFifo(
  stokMasukList: StokMasuk[],
  jualanData: Record<string, Record<string, { jumlah?: number }>> | undefined
): Promise<boolean> {
  const psMasuk = stokMasukList.filter((b) => b.qty > 0 && isUnitPsBaruRef(b));
  if (!psMasuk.length) return false;
  const fifoRef = doc(db, "data", "ps_bonus_fifo");
  let changed = false;
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(fifoRef);
    const existing = snap.exists() && Array.isArray((snap.data() as any)?.batches) ? ((snap.data() as any).batches as PsBonusBatch[]) : [];
    const plan = rancangBackfillPsBonusFifo(psMasuk, jualanData, existing);
    if (!plan.changed) return;
    changed = true;
    tx.set(fifoRef, { batches: plan.nextBatches }, { merge: true });
  });
  return changed;
}

/** Hapus produk jualan Rp 0 (bonus manual lama) dari katalog tanpa menghapus stok fisik maupun riwayat nota lama. */
export async function bersihkanProdukBonusLama(products: ProdukJualan[]): Promise<number> {
  const targets = products.filter((p) => p.category === "JUALAN" && !(Number(p.price) > 0));
  if (!targets.length) return 0;
  await Promise.all(targets.map((p) => deleteDoc(doc(db, "products", p.id))));
  return targets.length;
}

/**
 * Sinkronkan `product_costs/{produkId}` agar mencerminkan batch aktif di `stok_masuk`
 * (rata-rata tertimbang sejumlah stok fisik terbaru, atau batch terakhir bila stok 0).
 */
export async function sinkronModalProdukDariStok(produkId: string, koreksiDariModal?: number): Promise<void> {
  if (!produkId) return;
  const [masukSnap, prodSnap, stokSnap, costSnap] = await Promise.all([
    getDocs(query(collection(db, "stok_masuk"), where("produkId", "==", produkId))),
    getDoc(doc(db, "products", produkId)),
    getDoc(doc(db, "data", "stok")),
    getDoc(doc(db, "product_costs", produkId)),
  ]);
  const list = masukSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StokMasuk, "id">) }));
  if (!list.length) return;

  const prod = prodSnap.exists() ? (prodSnap.data() as any) : null;
  const ref = prod?.stokRef as StokRef | null | undefined;
  const jualan = (stokSnap.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
  const jumlahStok =
    ref && ref.item !== PILIH_SAAT_CHECKOUT
      ? Math.max(0, Math.round(Number(jualan?.[ref.kategori]?.[ref.item]?.jumlah) || 0))
      : undefined;

  const fallback = costSnap.exists() && typeof costSnap.data()?.hargaModal === "number" ? Number(costSnap.data()!.hargaModal) : null;
  const ring = ringkasanModalAktifProduk(produkId, list, jumlahStok, fallback);
  if (!ring) return;

  const now = Date.now();
  const prevRiwayat: { dari: number; modal: number }[] = Array.isArray(costSnap.data()?.riwayat)
    ? [...costSnap.data()!.riwayat].map((r: any) => ({ dari: Number(r.dari) || now, modal: Math.round(Number(r.modal) || 0) })).sort((a, b) => a.dari - b.dari)
    : [];

  let nextRiwayat = prevRiwayat;
  const last = prevRiwayat[prevRiwayat.length - 1];
  const gantiTunggal =
    list.length === 1 &&
    last &&
    ((koreksiDariModal !== undefined && last.modal === Math.round(koreksiDariModal)) || now - last.dari < 15000);

  if (gantiTunggal) {
    nextRiwayat = [...prevRiwayat.slice(0, -1), { dari: last.dari, modal: ring.modalSatuan }];
  } else if (!last || last.modal !== ring.modalSatuan) {
    nextRiwayat = [...prevRiwayat, { dari: now, modal: ring.modalSatuan }];
  }

  await setDoc(
    doc(db, "product_costs", produkId),
    { hargaModal: ring.modalSatuan, updatedAt: now, riwayat: nextRiwayat },
    { merge: true }
  );
}

/**
 * Riwayat stok masuk sebuah BARANG STOK (owner / super admin). Catatan menempel pada barang
 * stoknya, jadi catatan dari produk lain yang memakai stok yang sama — termasuk produk yang
 * sudah dihapus — tetap terlihat & bisa diubah. `stok.item` "*" = semua varian kategori itu.
 * Tanpa barang stok: catatan milik produk ini saja.
 */
export function useStokMasuk(produkId: string | undefined, stok: StokRef | null | undefined): { list: StokMasuk[]; loading: boolean } {
  const [list, setList] = useState<StokMasuk[]>([]);
  const [loading, setLoading] = useState(!!(produkId || stok));
  const kat = stok?.kategori || "";
  const item = stok?.item || "";
  useEffect(() => {
    if (!kat && !produkId) { setList([]); setLoading(false); return; }
    setLoading(true);
    const q = kat ? query(collection(db, "stok_masuk"), where("kategori", "==", kat)) : query(collection(db, "stok_masuk"), where("produkId", "==", produkId));
    return onSnapshot(
      q,
      (s) => {
        const l = s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StokMasuk, "id">) }));
        setList(urutTerbaru(kat && item !== PILIH_SAAT_CHECKOUT ? l.filter((r) => r.item === item) : l));
        setLoading(false);
      },
      (e) => { console.warn("stok_masuk:", e); setLoading(false); }
    );
  }, [produkId, kat, item]);
  return { list, loading };
}

/** Satu catatan stok masuk (mis. dibuka dari histori pengeluaran). null bila sudah tidak ada. */
export async function ambilStokMasuk(id: string): Promise<StokMasuk | null> {
  const d = await getDoc(doc(db, "stok_masuk", id));
  return d.exists() ? ({ id: d.id, ...(d.data() as Omit<StokMasuk, "id">) }) : null;
}

/**
 * Rencana "stok berkurang karena salah input stok masuk" (MURNI): kurangi catatan stok masuk
 * TERBARU lebih dulu sebanyak `kurang`. `sisa` 0 = catatan dihapus. `rupiah` = pengeluaran yang
 * ikut berkurang. Bila catatan tidak cukup, sisanya (`tanpaCatatan`) hanya mengurangi stok.
 */
export function rencanaKurangiStokMasuk(list: StokMasuk[], kurang: number) {
  let butuh = Math.max(0, Math.round(kurang));
  const langkah: { rec: StokMasuk; ambil: number; sisa: number }[] = [];
  let rupiahTurun = 0;
  for (const rec of urutTerbaru(list)) {
    if (butuh <= 0) break;
    const ambil = Math.min(rec.qty, butuh);
    if (ambil <= 0) continue;
    langkah.push({ rec, ambil, sisa: rec.qty - ambil });
    if (rec.catatPengeluaran && rec.expenseId) rupiahTurun += ambil * (rec.modalSatuan || 0);
    butuh -= ambil;
  }
  return { langkah, rupiah: Math.round(rupiahTurun), tanpaCatatan: butuh };
}

/** Catat barang masuk: stok bertambah, riwayat stok, catatan stok masuk & (opsional) pengeluaran — satu transaksi. */
export async function tambahStokMasuk(p: { id: string; nama: string }, target: StokRef, d: StokMasukData): Promise<string> {
  if (!(d.qty > 0)) throw new Error("Jumlah stok masuk harus lebih dari 0.");
  const qty = Math.round(d.qty);
  const dalamPerjalanan = Boolean(d.dalamPerjalanan);
  const oleh = auth.currentUser?.email || "owner";
  const now = Date.now();
  const stokDoc = doc(db, "data", "stok");
  const fifoDoc = doc(db, "data", "ps_bonus_fifo");
  const masukRef = doc(collection(db, "stok_masuk"));
  const bonusStik = cleanBonusStik(d.bonusStik);
  const trackFifo = isUnitPsBaruRef(target) || !!bonusStik;
  const pakaiPengeluaran = d.catatPengeluaran && d.modalSatuan > 0;
  const expRef = pakaiPengeluaran ? doc(collection(db, "owner_expenses")) : null;
  await runTransaction(db, async (tx) => {
    const [s, fSnap] = await Promise.all([tx.get(stokDoc), trackFifo ? tx.get(fifoDoc) : Promise.resolve(null)]);
    const jualan = (s.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
    const ket = d.keterangan !== undefined ? rapikanKeterangan(d.keterangan) : undefined;
    const w = prepareStokWrites(
      jualan,
      [{ ...target, delta: qty, ...(ket !== undefined ? { catatan: ket } : {}) }],
      "masuk",
      `${catatanStokMasuk(p.nama)}${d.modalSatuan > 0 ? ` · modal ${rupiah(d.modalSatuan)}/pcs` : ""}${dalamPerjalanan ? " · dalam perjalanan" : ""}`,
      oleh,
      now
    );
    if (dalamPerjalanan) {
      const curOtw = Math.max(0, Math.round(Number(jualan?.[target.kategori]?.[target.item]?.dalamPerjalanan) || 0));
      patchDalamPerjalanan(w.patch, target.kategori, target.item, curOtw + qty);
    }
    writeStokInTx(tx, w, { produkId: p.id, stokMasukId: masukRef.id });
    if (trackFifo) {
      const existing = fSnap && fSnap.exists() && Array.isArray((fSnap.data() as any)?.batches) ? ((fSnap.data() as any).batches as PsBonusBatch[]) : [];
      const nextBatches = tambahPsBonusBatch(existing, {
        id: masukRef.id,
        produkId: p.id,
        kategori: target.kategori,
        item: target.item,
        tanggal: d.tanggal,
        ts: now,
        qtyAwal: qty,
        bonusStik,
      });
      tx.set(fifoDoc, { batches: nextBatches }, { merge: true });
    }
    if (expRef) {
      tx.set(expRef, {
        nama: namaPengeluaran(p.nama, target.item, qty),
        harga: Math.round(d.modalSatuan * qty),
        kategori: KATEGORI_PENGELUARAN_STOK,
        bisnis: "USAHA", // belanja stok jualan = pengeluaran model usaha (toko)
        tanggal: d.tanggal,
        timestamp: now,
        sumber: "input_stok",
        produkId: p.id,
        stokMasukId: masukRef.id,
        stok: target,
        qty,
        modalSatuan: d.modalSatuan,
      });
    }
    tx.set(masukRef, {
      produkId: p.id, produkNama: p.nama, kategori: target.kategori, item: target.item,
      qty, modalSatuan: d.modalSatuan, tanggal: d.tanggal, catatPengeluaran: !!expRef,
      expenseId: expRef ? expRef.id : null, ts: now, oleh,
      ...(bonusStik ? { bonusStik } : {}),
      ...(dalamPerjalanan ? { dalamPerjalanan: true } : {}),
    });
  });
  await sinkronModalProdukDariStok(p.id).catch((e) => console.warn("sinkron modal:", e));
  return masukRef.id;
}

/**
 * Ubah catatan stok masuk: pengeluaran ikut diperbarui. Selisih jumlah disesuaikan ke stok,
 * kecuali `ikutStok` false (jumlah stok sudah dikoreksi sendiri). Status `dalamPerjalanan`
 * selalu disinkronkan secara atomik ke `data/stok.jualan`.
 */
export async function ubahStokMasuk(rec: StokMasuk, d: StokMasukData, produkNama: string, ikutStok = true): Promise<{ selisih: number; dalamPerjalanan: boolean }> {
  if (!(d.qty > 0)) throw new Error("Jumlah harus lebih dari 0. Untuk membatalkan, pakai Hapus.");
  const nextQty = Math.round(d.qty);
  const oleh = auth.currentUser?.email || "owner";
  const now = Date.now();
  const stokDoc = doc(db, "data", "stok");
  const fifoDoc = doc(db, "data", "ps_bonus_fifo");
  const recRef = doc(db, "stok_masuk", rec.id);
  const bonusStik = cleanBonusStik(d.bonusStik);
  let appliedSelisih = 0;
  let appliedDalamPerjalanan = Boolean(d.dalamPerjalanan ?? rec.dalamPerjalanan);
  await runTransaction(db, async (tx) => {
    const [s, r, e, fSnap] = await Promise.all([
      tx.get(stokDoc),
      tx.get(recRef),
      rec.expenseId ? tx.get(doc(db, "owner_expenses", rec.expenseId)) : Promise.resolve(null),
      tx.get(fifoDoc),
    ]);
    if (!r.exists()) throw new Error("Catatan stok masuk sudah tidak ada.");
    const rData = r.data() as Omit<StokMasuk, "id">;
    const kat = rData.kategori || rec.kategori;
    const item = rData.item || rec.item;
    const prevQty = Math.max(0, Math.round(Number(rData.qty) || 0));
    const selisih = nextQty - prevQty;
    appliedSelisih = ikutStok ? selisih : 0;
    const nextDalamPerjalanan = d.dalamPerjalanan !== undefined ? Boolean(d.dalamPerjalanan) : Boolean(rData.dalamPerjalanan);
    appliedDalamPerjalanan = nextDalamPerjalanan;
    const deltaOtw = hitungDeltaDalamPerjalanan(prevQty, rData.dalamPerjalanan, nextQty, nextDalamPerjalanan);

    const jualan = (s.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
    const ket = d.keterangan !== undefined ? rapikanKeterangan(d.keterangan) : undefined;
    const stokChanges =
      selisih !== 0 && ikutStok
        ? [{ kategori: kat, item, delta: selisih, ...(ket !== undefined ? { catatan: ket } : {}) }]
        : ket !== undefined
          ? [{ kategori: kat, item, catatan: ket }]
          : [];
    const w = stokChanges.length
      ? prepareStokWrites(jualan, stokChanges, "koreksi", `Edit stok masuk ${tglLabel(rec.tanggal)}: ${prevQty} → ${nextQty}`, oleh, now)
      : { patch: {} as StokPatch, logs: [] as Omit<StokLog, "id">[], touched: 0 };
    if (deltaOtw !== 0) {
      const curOtw = Math.max(0, Math.round(Number(jualan?.[kat]?.[item]?.dalamPerjalanan) || 0));
      patchDalamPerjalanan(w.patch, kat, item, Math.max(0, curOtw + deltaOtw));
    }
    if (Object.keys(w.patch).length || w.logs.length) {
      writeStokInTx(tx, w, { produkId: rec.produkId, stokMasukId: rec.id });
    }

    const existingBatches = fSnap.exists() && Array.isArray((fSnap.data() as any)?.batches) ? ((fSnap.data() as any).batches as PsBonusBatch[]) : [];
    const curFisik = Math.max(0, Math.round(Number(jualan?.[kat]?.[item]?.jumlah) || 0));
    const fisikSesudah = selisih !== 0 && ikutStok ? Math.max(0, curFisik + selisih) : curFisik;
    if (isUnitPsBaruRef({ kategori: kat, item }) || !!bonusStik || existingBatches.some((b) => b.id === rec.id)) {
      const nextBatches = ubahPsBonusBatch(
        existingBatches,
        {
          id: rec.id,
          produkId: rec.produkId,
          kategori: kat,
          item,
          tanggal: d.tanggal,
          ts: rec.ts,
          qtyAwal: nextQty,
          bonusStik,
        },
        fisikSesudah
      );
      tx.set(fifoDoc, { batches: nextBatches }, { merge: true });
    }
    const mau = d.catatPengeluaran && d.modalSatuan > 0;
    let expenseId: string | null = e && e.exists() ? rec.expenseId : null;
    const dataExp = {
      nama: namaPengeluaran(produkNama, item, nextQty),
      harga: Math.round(d.modalSatuan * nextQty),
      tanggal: d.tanggal,
      qty: nextQty,
      modalSatuan: d.modalSatuan,
    };
    if (mau && expenseId) tx.update(doc(db, "owner_expenses", expenseId), dataExp);
    else if (mau) {
      const ref = doc(collection(db, "owner_expenses"));
      tx.set(ref, { ...dataExp, kategori: KATEGORI_PENGELUARAN_STOK, bisnis: "USAHA", timestamp: now, sumber: "input_stok", produkId: rec.produkId, stokMasukId: rec.id, stok: { kategori: kat, item } });
      expenseId = ref.id;
    } else if (expenseId) {
      tx.delete(doc(db, "owner_expenses", expenseId));
      expenseId = null;
    }
    tx.update(recRef, {
      qty: nextQty, modalSatuan: d.modalSatuan, tanggal: d.tanggal, catatPengeluaran: mau, expenseId, produkNama, updatedAt: now,
      bonusStik: bonusStik ?? null,
      dalamPerjalanan: nextDalamPerjalanan,
    });
  });
  await sinkronModalProdukDariStok(rec.produkId, rec.modalSatuan).catch((e) => console.warn("sinkron modal:", e));
  // Ikut sinkronkan keterangan ke dokumen produk bila produk masih ada & 1-to-1 ke barang stok ini
  if (d.keterangan !== undefined && rec.produkId) {
    try {
      const prodRef = doc(db, "products", rec.produkId);
      const prodSnap = await getDoc(prodRef);
      const pr = prodSnap.exists() ? (prodSnap.data() as any) : null;
      if (pr && pr.stokRef && pr.stokRef.item !== PILIH_SAAT_CHECKOUT) {
        await setDoc(prodRef, { keterangan: rapikanKeterangan(d.keterangan) }, { merge: true });
      }
    } catch (e) {
      console.warn("sinkron keterangan produk:", e);
    }
  }
  return { selisih: appliedSelisih, dalamPerjalanan: appliedDalamPerjalanan };
}

/**
 * Hapus catatan stok masuk (salah input): pengeluarannya dihapus, stok dikurangi lagi —
 * kecuali `ikutStok` false (jumlah stok sudah dikoreksi sendiri). Jumlah `dalamPerjalanan`
 * ikut berkurang otomatis bila catatan ini masih berstatus dalam perjalanan.
 */
export async function hapusStokMasuk(rec: StokMasuk, ikutStok = true): Promise<void> {
  const oleh = auth.currentUser?.email || "owner";
  const now = Date.now();
  const stokDoc = doc(db, "data", "stok");
  const fifoDoc = doc(db, "data", "ps_bonus_fifo");
  const recRef = doc(db, "stok_masuk", rec.id);
  await runTransaction(db, async (tx) => {
    const [s, r, e, fSnap] = await Promise.all([
      tx.get(stokDoc),
      tx.get(recRef),
      rec.expenseId ? tx.get(doc(db, "owner_expenses", rec.expenseId)) : Promise.resolve(null),
      tx.get(fifoDoc),
    ]);
    if (!r.exists()) throw new Error("Catatan stok masuk sudah tidak ada.");
    const rData = r.data() as Omit<StokMasuk, "id">;
    const kat = rData.kategori || rec.kategori;
    const item = rData.item || rec.item;
    const rQty = Math.max(0, Math.round(Number(rData.qty) || 0));
    const jualan = (s.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
    const w =
      ikutStok && rQty > 0
        ? prepareStokWrites(jualan, [{ kategori: kat, item, delta: -rQty }], "koreksi", `Hapus stok masuk ${tglLabel(rec.tanggal)} (+${rQty})`, oleh, now)
        : { patch: {} as StokPatch, logs: [] as Omit<StokLog, "id">[], touched: 0 };
    if (rData.dalamPerjalanan && rQty > 0) {
      const curOtw = Math.max(0, Math.round(Number(jualan?.[kat]?.[item]?.dalamPerjalanan) || 0));
      patchDalamPerjalanan(w.patch, kat, item, Math.max(0, curOtw - rQty));
    }
    if (Object.keys(w.patch).length || w.logs.length) {
      writeStokInTx(tx, w, { produkId: rec.produkId, stokMasukId: rec.id });
    }
    const existingBatches = fSnap.exists() && Array.isArray((fSnap.data() as any)?.batches) ? ((fSnap.data() as any).batches as PsBonusBatch[]) : [];
    if (existingBatches.some((b) => b.id === rec.id)) {
      tx.set(fifoDoc, { batches: sesuaikanHapusPsBonusBatch(existingBatches, rec.id, 0) }, { merge: true });
    }
    if (e && e.exists()) tx.delete(e.ref);
    tx.delete(recRef);
  });
  await sinkronModalProdukDariStok(rec.produkId).catch((e) => console.warn("sinkron modal:", e));
}

/**
 * Ubah status pengiriman (masih dalam perjalanan / sudah sampai) untuk satu catatan stok masuk
 * dalam satu transaksi atomik tanpa menyentuh pengeluaran atau jumlah stok.
 */
export async function setStatusPerjalananBatch(
  rec: Pick<StokMasuk, "id" | "kategori" | "item">,
  dalamPerjalanan: boolean
): Promise<{ qty: number; dalamPerjalanan: boolean; changed: boolean }> {
  const now = Date.now();
  const stokDoc = doc(db, "data", "stok");
  const recRef = doc(db, "stok_masuk", rec.id);
  let res = { qty: 0, dalamPerjalanan: Boolean(dalamPerjalanan), changed: false };
  await runTransaction(db, async (tx) => {
    const [s, r] = await Promise.all([tx.get(stokDoc), tx.get(recRef)]);
    if (!r.exists()) throw new Error("Catatan stok masuk sudah tidak ada.");
    const rData = r.data() as Omit<StokMasuk, "id">;
    const kat = rData.kategori || rec.kategori;
    const item = rData.item || rec.item;
    const qty = Math.max(0, Math.round(Number(rData.qty) || 0));
    const nextFlag = Boolean(dalamPerjalanan);
    const deltaOtw = hitungDeltaDalamPerjalanan(qty, rData.dalamPerjalanan, qty, nextFlag);
    if (deltaOtw === 0) {
      res = { qty, dalamPerjalanan: nextFlag, changed: false };
      return;
    }
    const jualan = (s.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
    const curOtw = Math.max(0, Math.round(Number(jualan?.[kat]?.[item]?.dalamPerjalanan) || 0));
    const patch = patchDalamPerjalanan({}, kat, item, Math.max(0, curOtw + deltaOtw));
    writeStokInTx(tx, { patch, logs: [] });
    tx.update(recRef, { dalamPerjalanan: nextFlag, updatedAt: now });
    res = { qty, dalamPerjalanan: nextFlag, changed: true };
  });
  return res;
}

/**
 * Tandai seluruh unit "dalam perjalanan" untuk satu barang stok sebagai sudah sampai di toko
 * (menyetel `dalamPerjalanan: false` pada batch terkait dan `0` pada `data/stok.jualan`).
 */
export async function bersihkanDalamPerjalananItem(ref: StokRef): Promise<number> {
  if (ref.item === PILIH_SAAT_CHECKOUT) return 0;
  const now = Date.now();
  const snap = await getDocs(query(collection(db, "stok_masuk"), where("kategori", "==", ref.kategori)));
  const batchRefs = snap.docs
    .filter((d) => {
      const x = d.data() as Omit<StokMasuk, "id">;
      return x.item === ref.item && Boolean(x.dalamPerjalanan);
    })
    .map((d) => d.ref);
  const stokDoc = doc(db, "data", "stok");
  let cleared = 0;
  await runTransaction(db, async (tx) => {
    const s = await tx.get(stokDoc);
    const batchSnaps = await Promise.all(batchRefs.map((br) => tx.get(br)));
    const jualan = (s.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
    const curOtw = Math.max(0, Math.round(Number(jualan?.[ref.kategori]?.[ref.item]?.dalamPerjalanan) || 0));
    cleared = curOtw;
    const patch = patchDalamPerjalanan({}, ref.kategori, ref.item, 0);
    writeStokInTx(tx, { patch, logs: [] });
    batchSnaps.forEach((bs) => {
      if (bs.exists() && bs.data()?.dalamPerjalanan) {
        tx.update(bs.ref, { dalamPerjalanan: false, updatedAt: now });
      }
    });
  });
  return cleared;
}

/**
 * Stok berkurang karena SALAH INPUT stok masuk (mis. barang yang sama tercatat dua kali):
 * stok dikurangi `kurang`, catatan stok masuk terbaru barang itu & pengeluarannya ikut
 * dikurangi / dihapus — satu transaksi, jadi stok & pengeluaran tetap sinkron.
 */
export async function kurangiStokMasukSalahInput(ref: StokRef, kurang: number, nama: string): Promise<{ rupiah: number }> {
  if (ref.item === PILIH_SAAT_CHECKOUT) throw new Error("Pilih varian stok dulu.");
  const n = Math.round(kurang);
  if (!(n > 0)) throw new Error("Jumlah yang dikurangi harus lebih dari 0.");
  const snap = await getDocs(query(collection(db, "stok_masuk"), where("kategori", "==", ref.kategori)));
  const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<StokMasuk, "id">) })).filter((r) => r.item === ref.item && !dariTukarTambah(r)); // barang tukar tambah dikelola lewat notanya
  const rencana = rencanaKurangiStokMasuk(list, n);
  const oleh = auth.currentUser?.email || "owner";
  const now = Date.now();
  const stokDoc = doc(db, "data", "stok");
  const fifoDoc = doc(db, "data", "ps_bonus_fifo");
  await runTransaction(db, async (tx) => {
    const [s, fSnap] = await Promise.all([tx.get(stokDoc), tx.get(fifoDoc)]);
    const cek = await Promise.all(
      rencana.langkah.map(async (l) => ({
        l,
        r: await tx.get(doc(db, "stok_masuk", l.rec.id)),
        e: l.rec.expenseId ? await tx.get(doc(db, "owner_expenses", l.rec.expenseId)) : null,
      }))
    );
    cek.forEach(({ l, r }) => {
      if (!r.exists() || Number(r.data()?.qty) !== l.rec.qty) throw new Error("Catatan stok masuk baru saja berubah. Coba lagi.");
    });
    const jualan = (s.data()?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
    const w = prepareStokWrites(jualan, [{ kategori: ref.kategori, item: ref.item, delta: -n }], "koreksi", `Salah input stok masuk · ${nama}`, oleh, now);
    const otwTurun = cek.reduce((sum, { l, r }) => sum + (r.data()?.dalamPerjalanan ? l.ambil : 0), 0);
    if (otwTurun > 0) {
      const curOtw = Math.max(0, Math.round(Number(jualan?.[ref.kategori]?.[ref.item]?.dalamPerjalanan) || 0));
      patchDalamPerjalanan(w.patch, ref.kategori, ref.item, Math.max(0, curOtw - otwTurun));
    }
    writeStokInTx(tx, w);
    let fifoBatches = fSnap.exists() && Array.isArray((fSnap.data() as any)?.batches) ? ((fSnap.data() as any).batches as PsBonusBatch[]) : [];
    let fifoTouched = false;
    cek.forEach(({ l, r, e }) => {
      if (fifoBatches.some((b) => b.id === l.rec.id)) {
        fifoBatches = sesuaikanHapusPsBonusBatch(fifoBatches, l.rec.id, l.sisa);
        fifoTouched = true;
      }
      if (l.sisa <= 0) {
        if (e && e.exists()) tx.delete(e.ref);
        tx.delete(r.ref);
        return;
      }
      tx.update(r.ref, { qty: l.sisa, updatedAt: now });
      if (e && e.exists()) tx.update(e.ref, { qty: l.sisa, harga: Math.round(l.sisa * (l.rec.modalSatuan || 0)), nama: namaPengeluaran(l.rec.produkNama, l.rec.item, l.sisa) });
    });
    if (fifoTouched) tx.set(fifoDoc, { batches: fifoBatches }, { merge: true });
  });
  await Promise.all([...new Set(rencana.langkah.map((l) => l.rec.produkId).filter(Boolean))].map((pid) => sinkronModalProdukDariStok(pid).catch((e) => console.warn("sinkron modal:", e))));
  return { rupiah: rencana.rupiah };
}

/** Samakan jumlah stok dengan hitungan fisik (koreksi). */
export async function koreksiJumlahStok(ref: StokRef, jumlah: number, nama: string): Promise<void> {
  if (ref.item === PILIH_SAAT_CHECKOUT) throw new Error("Pilih varian dulu, lalu ubah jumlahnya.");
  await commitStokChanges([{ kategori: ref.kategori, item: ref.item, setTo: Math.max(0, Math.round(jumlah)), touch: true }], "koreksi", `Koreksi lewat Input Stok · ${nama}`);
}

/** Hapus barang jualan (riwayat modal tetap disimpan untuk laporan laba). */
export async function hapusBarangJualan(p: ProdukJualan, semuaProduk: ProdukJualan[], jumlahStok: (r: StokRef) => number | undefined) {
  await deleteDoc(doc(db, "products", p.id));
  if (p.stokAuto && p.stokRef) {
    await hapusStokOtomatisBilaYatim(p.stokRef, semuaProduk.filter((x) => x.id !== p.id), jumlahStok(p.stokRef)).catch(() => false);
  }
}
