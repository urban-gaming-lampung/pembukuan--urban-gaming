import React, { useEffect, useMemo, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell } from "recharts";
import {
  Receipt, TrendingUp, TrendingDown, AlertTriangle, Users, Clock, Ban, Loader2, BadgePercent, Store, Trash2, Coins, Image as ImageIcon, Handshake, ChevronRight, Undo2,
} from "lucide-react";
import FilterComp from "./Filter";
import useStokData from "../hooks/useStokData";
import type { StokItemValue } from "../hooks/useStokData";
import { getMinStok, kunciStok, statusOf, useMinStok } from "../lib/stokJualan";
import { adaTukarTambah, bayarNota, cancelPosSale, deletePosSale, gabungNota, infoNego, isDpTerbuka, PosItem, PosSale, ringkasanDp, StokRef, tanggalPenjualan, terjualDalam, usePosSales, usePosSalesLunas, waktuPenjualan } from "../lib/posSales";
import { BatalDp } from "./NotaDpSheet";
import ReturNotaSheet from "./ReturNotaSheet";
import { bisaDiretur } from "../lib/posSales";
import { isNotaSewa, isNotaTandaJadi } from "../lib/posReceipt";
import { fmtTanggalNota } from "../lib/posReceipt";
import { NotaActionButtons, NotaPreview, useNotaActions, DpLamaEditor } from "./PosCheckoutSheet";
import { useModalProduk, useProdukJualan, useSemuaStokMasuk } from "../lib/barangJualan";
import { useSemuaTukarTambah } from "../lib/tukarTambah";
import { alokasiProporsional, arusKasNota, hitungFifoHppPenjualan, ringkasanTukarUntukLaba } from "../lib/akuntansiUsaha";
import { Kondisi, kondisiProduk } from "../lib/posSales";
import { isBelanjaStok, metodeOwner, periodRange, TransaksiOwner } from "../lib/keuangan";
import { tebakModalBaris, useBarisUsahaManual } from "../lib/pemasukanUsaha";
import { pad, persen, rpShort, rupiah } from "../lib/format";
import { dariYmd, tanggalHariKerja, toLocalYmd } from "../lib/dateLocal";
import { Amount, BarRow, Button, Card, ChartTip, ContextMenu, DataTable, EmptyState, IconBadge, ImagePreviewModal, konfirmasi, LineItem, LineList, MARK, Notice, notify, Pill, SearchField, SectionHeader, Sheet, SplitBar, StatTile, SubTabs, tanya, TileValue, sumbu, useDesktopMac, useTemaGrafik, type KolomData } from "../ui";
import { HeroArus } from "./analitik/HeroArus";
import { PanelKunci, usePanelKanan } from "./analitik/PanelKunci";
import { hitungLabaBarang, hitungUntungUsaha } from "../lib/labaUsaha";
import RincianBiayaSheet from "./analitik/RincianBiayaSheet";
import { ItemArusRincian, RincianArusSheet, RincianArusSpec } from "./analitik/RincianArusSheet";

type FilterProps = {
  mode: string;
  setMode: (v: string) => void;
  month: number;
  setMonth: (v: number) => void;
  rangeStart: string;
  setRangeStart: (v: string) => void;
  rangeEnd: string;
  setRangeEnd: (v: string) => void;
  /** Pengeluaran owner bertanda USAHA pada periode filter yang sama (belanja stok + biaya operasional) */
  pengeluaran?: TransaksiOwner[];
  /** Pemasukan owner bertanda USAHA (modal masuk, dll.) pada periode yang sama */
  pemasukan?: TransaksiOwner[];
};

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const catLabel = (it: PosItem) =>
  it.kategori === "JUALAN" ? it.subkategori || "Jualan lain" : it.kategori === "ISI GAME" ? "Isi Game" : it.kategori === "SERVIS" ? "Servis" : it.kategori === "RENTAL" ? "Rental (POS)" : it.kategori;
/** "Rp 12.300" per Rp 100.000 penjualan. */
const per100 = (v: number, basis: number) => rupiah(Math.round(((v / Math.max(1, basis)) * 100000) / 100) * 100);

export default function AnalitikUsaha(props: FilterProps) {
  const { mode, month, rangeStart, rangeEnd } = props;
  // Hari kerja berganti -> periode "Bulan Ini" / "7 Hari" ikut bergeser
  const hariKerja = tanggalHariKerja();
  const period = useMemo(() => periodRange(mode, month, rangeStart, rangeEnd), [mode, month, rangeStart, rangeEnd, hariKerja]);
  // Ambil juga periode sebelumnya (panjang sama) untuk perbandingan, serta histori POS sejak awal agar FIFO HPP akurat
  const prevFrom = period.from > 0 ? Math.max(1, period.from - (period.to - period.from + 1)) : 0;
  const { sales: raw, loading: loadingPos, error } = usePosSales(0, period.to, 5000);
  // Nota DP yang dilunasi di periode ini (penjualannya dihitung saat lunas, walau nota dibuat sebelumnya)
  const { sales: lunasRaw, loading: loadingLunas } = usePosSalesLunas(0, period.to);
  // Rincian Pemasukan Usaha yang diketik admin di pembukuan harian (termasuk riwayat lama)
  const { rows: manualRaw, loading: loadingManual } = useBarisUsahaManual(prevFrom, period.to);
  const { list: stokMasukList, loading: loadingMasuk } = useSemuaStokMasuk();
  const { list: tukarList, loading: loadingTukar } = useSemuaTukarTambah();
  const ttById = useMemo(() => new Map(tukarList.map((t) => [t.id, t])), [tukarList]);
  const loading = loadingPos || loadingManual || loadingLunas || loadingMasuk || loadingTukar;
  const { stokState, masterCategories } = useStokData();
  const minMap = useMinStok();
  const stokData = (stokState?.jualan || {}) as Record<string, Record<string, StokItemValue>>;
  const masterJualan = Array.isArray(masterCategories?.jualan) ? masterCategories.jualan : [];

  const [produkSort, setProdukSort] = useState<"qty" | "omzet">("qty");
  const [cari, setCari] = useState("");
  const [showN, setShowN] = useState(20);
  const [selected, setSelected] = useState<PosSale | null>(null);
  const [bukaBiaya, setBukaBiaya] = useState(false);
  const [rincianSpec, setRincianSpec] = useState<RincianArusSpec | null>(null);
  // Tab dalam: Ringkasan (analisis) · Nota (riwayat nota) — halaman tidak lagi sepanjang 5 ribu px
  const [tab, setTab] = useState<"ringkasan" | "nota">("ringkasan");
  const mac = useDesktopMac();
  useEffect(() => {
    if (!mac || tab !== "nota") return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f") {
        const el = document.getElementById("cari-nota-usaha") as HTMLInputElement | null;
        if (!el) return;
        e.preventDefault();
        el.focus();
        el.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac, tab]);

  // Riwayat nota = nota yang DIBUAT di periode ini
  const inPeriod = useMemo(() => raw.filter((s) => s.ts >= period.from && s.ts <= period.to), [raw, period.from, period.to]);
  // Penjualan = nota lunas (nota DP dihitung pada waktu pelunasan)
  const semua = useMemo(() => gabungNota(raw, lunasRaw), [raw, lunasRaw]);
  const cur = useMemo(
    () => semua.filter((s) => terjualDalam(s, period.from, period.to)).sort((a, b) => waktuPenjualan(b) - waktuPenjualan(a)),
    [semua, period.from, period.to]
  );
  const prev = useMemo(() => (period.from > 0 ? semua.filter((s) => terjualDalam(s, prevFrom, period.from - 1)) : []), [semua, period.from, prevFrom]);
  const batalCount = inPeriod.filter((s) => s.batal).length;
  // DP: uang yang sudah diterima tetapi belum menjadi penjualan, dan DP hangus (pembeli batal)
  const dp = useMemo(() => ringkasanDp(inPeriod), [inPeriod]);
  const manualCur = useMemo(() => manualRaw.filter((r) => r.ts >= period.from && r.ts <= period.to), [manualRaw, period.from, period.to]);
  const manualPrev = useMemo(() => (period.from > 0 ? manualRaw.filter((r) => r.ts < period.from) : []), [manualRaw, period.from]);
  const adaData = cur.length > 0 || manualCur.length > 0 || dp.berjalan > 0 || dp.hangus > 0;

  const st = useMemo(() => {
    let omzet = 0, qty = 0, diskon = 0, cash = 0, transfer = 0, cashN = 0, transferN = 0, nego = 0, negoN = 0, posOmzet = 0, posKasMasuk = 0, tukarKasKeluar = 0, manualOmzet = 0, tukar = 0, tukarN = 0, dpLama = 0;
    const byDay = new Map<string, { omzet: number; nota: number }>();
    const byCat = new Map<string, { omzet: number; qty: number }>();
    const byProduct = new Map<string, { nama: string; kategori: string; qty: number; omzet: number }>();
    const byKasir = new Map<string, { omzet: number; nota: number }>();
    const byHour = Array.from({ length: 24 }, () => ({ nota: 0, omzet: 0 }));
    const soldStok = new Map<string, { ref: StokRef; qty: number }>();
    cur.forEach((s) => {
      omzet += s.total;
      posOmzet += s.total;
      diskon += s.diskon || 0;
      const ng = infoNego(s);
      if (ng.ada) { nego += ng.total; negoN++; }
      // Arus kas nyata (tunai / transfer = hanya uang yang benar-benar berpindah; potongan tukar tambah bukan kas masuk/keluar)
      const kas = arusKasNota(s);
      posKasMasuk += kas.kasMasuk;
      dpLama += kas.dpSudahDiSaldo;
      tukarKasKeluar += kas.kasKeluar;
      cash += kas.cash;
      transfer += kas.transfer;
      cashN += kas.cashN;
      transferN += kas.transferN;
      if (kas.tukar) {
        tukar += kas.nilaiTukar;
        tukarN++;
      }
      const tJual = waktuPenjualan(s);
      const day = tanggalPenjualan(s);
      const d = byDay.get(day) || { omzet: 0, nota: 0 };
      d.omzet += s.total; d.nota++; byDay.set(day, d);
      const kasirKey = s.kasirNama || s.kasir?.split("@")[0] || "-";
      const k = byKasir.get(kasirKey) || { omzet: 0, nota: 0 };
      k.omzet += s.total; k.nota++; byKasir.set(kasirKey, k);
      const h = byHour[new Date(tJual).getHours()];
      h.nota++; h.omzet += s.total;
      (s.items || []).forEach((it) => {
        qty += it.qty;
        const cl = catLabel(it);
        const c = byCat.get(cl) || { omzet: 0, qty: 0 };
        c.omzet += it.subtotal; c.qty += it.qty; byCat.set(cl, c);
        if (!it.bonusUntukProdukId) {
          const pn = it.kategori === "ISI GAME" && it.platform ? `${it.nama} (${it.platform})` : it.kategori === "JUALAN" ? String(it.nama || "").toUpperCase() : it.nama;
          const p = byProduct.get(pn) || { nama: pn, kategori: cl, qty: 0, omzet: 0 };
          p.qty += it.qty; p.omzet += it.subtotal; byProduct.set(pn, p);
        }
        if (it.stokRef) {
          const rk = kunciStok(it.stokRef);
          const x = soldStok.get(rk) || { ref: it.stokRef, qty: 0 };
          x.qty += it.qty; soldStok.set(rk, x);
        }
      });
    });
    // Baris rincian usaha dari pembukuan harian (input admin, bukan nota POS)
    manualCur.forEach((r) => {
      omzet += r.harga;
      manualOmzet += r.harga;
      if (r.metode === "TRANSFER") { transfer += r.harga; transferN++; } else { cash += r.harga; cashN++; }
      const d = byDay.get(r.tanggal) || { omzet: 0, nota: 0 };
      d.omzet += r.harga; d.nota++; byDay.set(r.tanggal, d);
      const c = byCat.get(r.kategori) || { omzet: 0, qty: 0 };
      c.omzet += r.harga; c.qty += 1; byCat.set(r.kategori, c);
    });
    const transaksi = cur.length + manualCur.length;
    return {
      omzet, qty, diskon, nego, negoN, cash, transfer, cashN, transferN, posOmzet, posKasMasuk, dpLama, tukarKasKeluar, manualOmzet, tukar, tukarN,
      nota: cur.length, manualN: manualCur.length, transaksi, avg: transaksi ? omzet / transaksi : 0,
      byDay, byCat, byProduct, byKasir, byHour, soldStok,
    };
  }, [cur, manualCur]);

  const prevOmzet = useMemo(() => prev.reduce((s, x) => s + x.total, 0) + manualPrev.reduce((s, x) => s + x.harga, 0), [prev, manualPrev]);

  // Modal & laba barang jualan: FIFO berbasis batch stok_masuk (jatuh ke product_costs bila belum ada batch) + penyesuaian tukar tambah Opsi A
  const { map: modalMap } = useModalProduk();
  const { products: produkJualan } = useProdukJualan();
  const hppMap = useMemo(() => hitungFifoHppPenjualan(semua, stokMasukList, modalMap), [semua, stokMasukList, modalMap]);
  const laba = useMemo(() => hitungLabaBarang({ cur, manualCur, hppMap, ttById, produkJualan, modalMap }), [cur, manualCur, modalMap, produkJualan, hppMap, ttById]);

  // ===== Arus uang usaha (uang nyata masuk vs uang nyata keluar) =====
  const uang = useMemo(() => {
    let belanjaStok = 0, operasional = 0, lain = 0;
    (props.pengeluaran || []).forEach((e) => {
      const v = Number(e.harga) || 0;
      if (isBelanjaStok(e)) belanjaStok += v;
      else operasional += v;
    });
    (props.pemasukan || []).forEach((e) => { lain += Number(e.harga) || 0; });
    const masuk = st.posKasMasuk + st.manualOmzet + lain + dp.berjalan + dp.hangus;
    const tukarKeluar = st.tukarKasKeluar;
    const keluar = belanjaStok + tukarKeluar + operasional;
    return { belanjaStok, tukarKeluar, operasional, lain, masuk, keluar, selisih: masuk - keluar };
  }, [props.pengeluaran, props.pemasukan, st.posKasMasuk, st.tukarKasKeluar, st.manualOmzet, dp.berjalan, dp.hangus]);
  // Transaksi penyusun "Biaya operasional" (sumber yang sama dengan uang.operasional)
  const biayaOperasional = useMemo(() => (props.pengeluaran || []).filter((e) => !isBelanjaStok(e)), [props.pengeluaran]);
  const belanjaStokItems = useMemo(() => (props.pengeluaran || []).filter((e) => isBelanjaStok(e)), [props.pengeluaran]);
  const lihatBiaya = uang.operasional > 0 ? () => setBukaBiaya(true) : undefined;

  // ===== Builder Drill-Down Universal Usaha =====
  const notaKeItem = (s: PosSale, opts?: { nominal?: number; arah?: "masuk" | "keluar" | "netral"; kategori?: string; subExtra?: string }): ItemArusRincian => {
    const kas = arusKasNota(s);
    const h = hppMap.get(s.id || s.noNota);
    const qtyTotal = (s.items || []).reduce((a, i) => a + i.qty, 0);
    const hppNota = h?.hppTotal || 0;
    const labaNota = s.total - hppNota;
    const subParts = [
      opts?.subExtra || `${qtyTotal} barang`,
      hppNota > 0 ? `Modal ${rpShort(hppNota)} · Laba ${labaNota >= 0 ? "+" : "−"}${rpShort(Math.abs(labaNota))}` : null,
    ].filter(Boolean);
    return {
      id: `pos:${s.id || s.noNota}:${opts?.kategori || "all"}`,
      tanggal: tanggalPenjualan(s),
      timestamp: waktuPenjualan(s),
      judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
      sub: subParts.join(" · "),
      kategori: opts?.kategori || "Penjualan POS",
      nominal: opts?.nominal ?? kas.kasMasuk,
      arah: opts?.arah ?? "masuk",
      metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
      badge: s.batal ? "Batal" : isDpTerbuka(s) ? "DP" : "POS",
      posSale: s,
    };
  };

  const bukaRincianUangMasuk = (initialCategory?: string | null) => {
    const items: ItemArusRincian[] = [];
    cur.forEach((s) => {
      const kas = arusKasNota(s);
      if (kas.kasMasuk > 0) items.push(notaKeItem(s, { nominal: kas.kasMasuk, kategori: "Penjualan POS" }));
    });
    manualCur.forEach((r, idx) => {
      items.push({
        id: `man:${r.tanggal}:${idx}`,
        tanggal: r.tanggal,
        timestamp: r.ts,
        judul: r.ket || r.tipe || r.kategori || "Rincian usaha",
        sub: r.kategori,
        kategori: "Rincian pembukuan",
        nominal: r.harga,
        arah: "masuk",
        metode: r.metode === "TRANSFER" ? "TRANSFER" : "CASH",
        badge: "Pembukuan",
      });
    });
    inPeriod.forEach((s) => {
      if (isDpTerbuka(s)) {
        const v = bayarNota(s) > 0 ? Number(s.dp || 0) : 0;
        const paid = (s.pembayaran || []).reduce((a, p) => a + (Number(p.jumlah) || 0), 0) || v;
        if (paid > 0) items.push(notaKeItem(s, { nominal: paid, kategori: "DP belum lunas", subExtra: `DP · sisa ${rpShort(Math.max(0, s.total - paid))}` }));
      } else if (s.status === "BATAL_PEMBELI") {
        const paid = (s.pembayaran || []).reduce((a, p) => a + (Number(p.jumlah) || 0), 0) || Number(s.dp || 0);
        if (paid > 0) items.push(notaKeItem(s, { nominal: paid, kategori: "DP hangus", subExtra: "Pembeli batal" }));
      }
    });
    (props.pemasukan || []).forEach((o) => {
      items.push({
        id: `oin:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Pemasukan lain",
        sub: o.kategori || "Lainnya",
        kategori: "Pemasukan lain",
        nominal: o.harga,
        arah: "masuk",
        metode: metodeOwner(o),
        badge: "Owner",
      });
    });
    setRincianSpec({
      title: initialCategory || "Uang masuk usaha",
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount: uang.masuk,
      totalTone: "positive",
      totalLabel: "Total uang masuk usaha",
      initialCategory: initialCategory ?? null,
      items,
      emptyLabel: "Belum ada uang masuk usaha di periode ini.",
    });
  };

  const bukaRincianUangKeluar = (initialCategory?: string | null) => {
    const items: ItemArusRincian[] = [];
    belanjaStokItems.forEach((o) => {
      items.push({
        id: `stk:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || "Belanja stok",
        sub: o.kategori || "Stok Jualan",
        kategori: "Belanja stok",
        nominal: o.harga,
        arah: "keluar",
        metode: metodeOwner(o),
        badge: "Stok",
      });
    });
    biayaOperasional.forEach((o) => {
      items.push({
        id: `ops:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Biaya operasional",
        sub: o.kategori || "Operasional",
        kategori: "Biaya operasional",
        nominal: o.harga,
        arah: "keluar",
        metode: metodeOwner(o),
        badge: "Owner",
      });
    });
    cur.forEach((s) => {
      const kas = arusKasNota(s);
      if (kas.kasKeluar > 0) {
        items.push(notaKeItem(s, { nominal: kas.kasKeluar, arah: "keluar", kategori: "Selisih tukar tambah", subExtra: "Kas dibayar ke pembeli" }));
      }
    });
    setRincianSpec({
      title: initialCategory || "Uang keluar usaha",
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount: uang.keluar,
      totalTone: "negative",
      totalLabel: "Total uang keluar usaha",
      initialCategory: initialCategory ?? null,
      items,
      emptyLabel: "Belum ada uang keluar usaha di periode ini.",
    });
  };

  const bukaRincianLaba = (modeLaba: "kotor" | "bersih" | "penjualan" | "modal" | "lain" | "BARU" | "SEKEN") => {
    const byId = new Map(produkJualan.map((p) => [p.id, p]));
    const items: ItemArusRincian[] = [];
    if (modeLaba === "BARU" || modeLaba === "SEKEN") {
      cur.forEach((s) => {
        const h = hppMap.get(s.id || s.noNota);
        const matchItems = (s.items || [])
          .map((it, idx) => ({ it, hItem: h?.items.find((x) => x.itemIndex === idx) }))
          .filter(({ it }) => {
            if (it.kategori !== "JUALAN") return false;
            const prod = byId.get(it.id);
            const kd: Kondisi = it.kondisi || (prod ? kondisiProduk(prod) : kondisiProduk({ name: it.nama, stokRef: it.stokRef }));
            return kd === modeLaba;
          });
        if (!matchItems.length) return;
        const jual = matchItems.reduce((a, x) => a + (Number(x.it.subtotal) || 0), 0);
        const modal = matchItems.reduce((a, x) => a + (x.hItem?.hpp || 0), 0);
        items.push({
          id: `kd:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: `${matchItems.map((x) => x.it.nama).join(", ")} · Modal ${rpShort(modal)} · Laba ${rpShort(jual - modal)}`,
          kategori: modeLaba === "BARU" ? "Barang baru" : "Barang seken",
          nominal: jual,
          arah: "masuk",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "POS",
          posSale: s,
        });
      });
      setRincianSpec({
        title: modeLaba === "BARU" ? "Penjualan barang baru" : "Penjualan barang seken",
        subtitle: `${period.label} · ${laba.perKondisi[modeLaba].qty} terjual · laba ${rupiah(laba.perKondisi[modeLaba].laba)}`,
        totalAmount: laba.perKondisi[modeLaba].penjualan,
        totalTone: "positive",
        totalLabel: `Penjualan ${modeLaba === "BARU" ? "barang baru" : "barang seken"}`,
        items,
      });
      return;
    }

    if (modeLaba === "modal") {
      cur.forEach((s) => {
        const h = hppMap.get(s.id || s.noNota);
        if (!h || h.hppTotal <= 0) return;
        items.push({
          id: `hpp:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: `Jual ${rpShort(s.total)} · Laba kotor ${rpShort(s.total - h.hppTotal)}`,
          kategori: "Modal nota POS",
          nominal: h.hppTotal,
          arah: "keluar",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "HPP",
          posSale: s,
        });
      });
      manualCur.forEach((r, idx) => {
        if (!r.barang) return;
        const t = tebakModalBaris(r, produkJualan, modalMap);
        if (!t || t.modal <= 0) return;
        items.push({
          id: `hppm:${r.tanggal}:${idx}`,
          tanggal: r.tanggal,
          timestamp: r.ts,
          judul: r.ket || r.tipe || t.produk.name,
          sub: `Jual ${rpShort(r.harga)} · perkiraan modal`,
          kategori: "Modal pembukuan",
          nominal: t.modal,
          arah: "keluar",
          metode: r.metode === "TRANSFER" ? "TRANSFER" : "CASH",
          badge: "Pembukuan",
        });
      });
      setRincianSpec({
        title: "Modal barang terjual (HPP)",
        subtitle: `${period.label} · ${items.length} transaksi`,
        totalAmount: laba.hpp,
        totalTone: "negative",
        totalLabel: "Total modal barang terjual",
        items,
        emptyLabel: "Belum ada modal barang terjual di periode ini.",
      });
      return;
    }

    if (modeLaba === "lain") {
      (props.pemasukan || []).forEach((o) => {
        items.push({
          id: `olain:${o.id}`,
          tanggal: o.tanggal,
          timestamp: o.timestamp,
          judul: o.nama || o.kategori || "Pemasukan lain usaha",
          sub: o.kategori || "Lainnya",
          kategori: o.kategori || "Pemasukan lain",
          nominal: o.harga,
          arah: "masuk",
          metode: metodeOwner(o),
          badge: "Owner",
        });
      });
      setRincianSpec({
        title: "Pemasukan lain usaha",
        subtitle: `${period.label} · ${items.length} transaksi`,
        totalAmount: untung.lain,
        totalTone: "positive",
        totalLabel: "Total pemasukan lain",
        items,
      });
      return;
    }

    // Penjualan / Laba kotor / Laba bersih
    cur.forEach((s) => {
      const h = hppMap.get(s.id || s.noNota);
      const hppN = h?.hppTotal || 0;
      const val = modeLaba === "penjualan" ? s.total : s.total - hppN;
      items.push({
        id: `lb:${s.id || s.noNota}`,
        tanggal: tanggalPenjualan(s),
        timestamp: waktuPenjualan(s),
        judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
        sub: hppN > 0 ? `Omzet ${rpShort(s.total)} · Modal ${rpShort(hppN)}` : `Omzet ${rpShort(s.total)} · jasa tanpa modal`,
        kategori: "Nota POS",
        nominal: val,
        arah: val >= 0 ? "masuk" : "keluar",
        metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
        badge: "POS",
        posSale: s,
      });
    });
    manualCur.forEach((r, idx) => {
      const t = r.barang ? tebakModalBaris(r, produkJualan, modalMap) : null;
      const modal = t?.modal || 0;
      const val = modeLaba === "penjualan" ? r.harga : r.harga - modal;
      items.push({
        id: `lbm:${r.tanggal}:${idx}`,
        tanggal: r.tanggal,
        timestamp: r.ts,
        judul: r.ket || r.tipe || r.kategori || "Rincian usaha",
        sub: modal > 0 ? `Omzet ${rpShort(r.harga)} · Modal ${rpShort(modal)}` : r.kategori,
        kategori: "Rincian pembukuan",
        nominal: val,
        arah: val >= 0 ? "masuk" : "keluar",
        metode: r.metode === "TRANSFER" ? "TRANSFER" : "CASH",
        badge: "Pembukuan",
      });
    });
    if (modeLaba === "bersih") {
      biayaOperasional.forEach((o) => {
        items.push({
          id: `lbo:${o.id}`,
          tanggal: o.tanggal,
          timestamp: o.timestamp,
          judul: o.nama || o.kategori || "Biaya operasional",
          sub: o.kategori || "Operasional",
          kategori: "Biaya operasional",
          nominal: o.harga,
          arah: "keluar",
          metode: metodeOwner(o),
          badge: "Biaya",
        });
      });
      (props.pemasukan || []).forEach((o) => {
        items.push({
          id: `lbi:${o.id}`,
          tanggal: o.tanggal,
          timestamp: o.timestamp,
          judul: o.nama || o.kategori || "Pemasukan lain",
          sub: o.kategori || "Lainnya",
          kategori: "Pemasukan lain",
          nominal: o.harga,
          arah: "masuk",
          metode: metodeOwner(o),
          badge: "Owner",
        });
      });
    }
    const splitSegments =
      modeLaba === "bersih" && untung.terhitung > 0
        ? [
            { key: "modal", label: "Modal", value: laba.hpp, color: tema.modal, note: persen((laba.hpp / untung.terhitung) * 100) },
            { key: "biaya", label: "Biaya", value: uang.operasional, color: MARK.keluar, note: persen((uang.operasional / untung.terhitung) * 100) },
            { key: "laba", label: "Laba", value: Math.max(0, untung.bersih), color: MARK.masuk, note: persen((Math.max(0, untung.bersih) / untung.terhitung) * 100) },
          ]
        : undefined;
    setRincianSpec({
      title: modeLaba === "penjualan" ? "Rincian penjualan usaha" : modeLaba === "kotor" ? "Rincian laba kotor usaha" : "Rincian laba bersih usaha",
      subtitle: `${period.label} · ${items.length} transaksi & nota`,
      totalAmount: modeLaba === "penjualan" ? untung.terhitung : modeLaba === "kotor" ? untung.kotor : untung.bersih,
      totalTone: modeLaba === "penjualan" ? "positive" : "auto",
      totalLabel: modeLaba === "penjualan" ? "Penjualan terhitung" : modeLaba === "kotor" ? "Laba kotor" : "Laba bersih usaha",
      splitSegments,
      items,
    });
  };

  const bukaRincianPenjualan = (filter: "tunai" | "transfer" | "diskon" | "nego" | "semua" | "batal") => {
    const items: ItemArusRincian[] = [];
    if (filter === "batal") {
      inPeriod.filter((s) => s.batal).forEach((s) => {
        items.push({
          id: `btl:${s.id || s.noNota}`,
          tanggal: tanggalHariKerja(s.ts),
          timestamp: s.ts,
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: s.batalAlasan || (s.status === "BATAL_PEMBELI" ? "Dibatalkan pembeli (DP hangus)" : "Dibatalkan"),
          kategori: s.status === "BATAL_PEMBELI" ? "DP hangus" : "Nota batal",
          nominal: s.total,
          arah: "netral",
          badge: "Batal",
          posSale: s,
        });
      });
      setRincianSpec({
        title: "Nota dibatalkan",
        subtitle: `${period.label} · ${items.length} nota`,
        totalAmount: items.reduce((a, x) => a + x.nominal, 0),
        totalTone: "neutral",
        totalLabel: "Total nilai nota batal (tidak dihitung omzet)",
        items,
        emptyLabel: "Tidak ada nota batal pada periode ini.",
      });
      return;
    }

    cur.forEach((s) => {
      const kas = arusKasNota(s);
      const ng = infoNego(s);
      if (filter === "tunai" && kas.cash <= 0) return;
      if (filter === "transfer" && kas.transfer <= 0) return;
      if (filter === "diskon" && !(s.diskon > 0)) return;
      if (filter === "nego" && !ng.ada) return;
      const val =
        filter === "tunai"
          ? kas.cash
          : filter === "transfer"
          ? kas.transfer
          : filter === "diskon"
          ? s.diskon || 0
          : filter === "nego"
          ? Math.abs(ng.total)
          : s.total;
      items.push(
        notaKeItem(s, {
          nominal: val,
          arah: filter === "diskon" ? "keluar" : filter === "nego" ? (ng.total >= 0 ? "keluar" : "masuk") : "masuk",
          kategori: "Nota POS",
          subExtra:
            filter === "diskon"
              ? `Omzet ${rpShort(s.total)}`
              : filter === "nego"
              ? `Harga ${ng.total >= 0 ? "turun" : "naik"} · total ${rpShort(s.total)}`
              : undefined,
        })
      );
    });
    if (filter === "tunai" || filter === "transfer" || filter === "semua") {
      manualCur.forEach((r, idx) => {
        if (filter === "tunai" && r.metode === "TRANSFER") return;
        if (filter === "transfer" && r.metode !== "TRANSFER") return;
        items.push({
          id: `pj:${filter}:${idx}`,
          tanggal: r.tanggal,
          timestamp: r.ts,
          judul: r.ket || r.tipe || r.kategori || "Rincian usaha",
          sub: r.kategori,
          kategori: "Rincian pembukuan",
          nominal: r.harga,
          arah: "masuk",
          metode: r.metode === "TRANSFER" ? "TRANSFER" : "CASH",
          badge: "Pembukuan",
        });
      });
    }
    const titles: Record<Exclude<typeof filter, "batal">, string> = {
      tunai: "Penjualan tunai",
      transfer: "Penjualan transfer / QRIS",
      diskon: "Nota dengan diskon promo",
      nego: "Nota dengan nego kasir",
      semua: "Semua transaksi penjualan",
    };
    setRincianSpec({
      title: titles[filter],
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount:
        filter === "tunai"
          ? st.cash
          : filter === "transfer"
          ? st.transfer
          : filter === "diskon"
          ? st.diskon
          : filter === "nego"
          ? Math.abs(st.nego)
          : st.omzet,
      totalTone: filter === "diskon" ? "negative" : filter === "nego" ? "neutral" : "positive",
      totalLabel: titles[filter],
      items,
      emptyLabel: "Tidak ada transaksi yang cocok pada periode ini.",
    });
  };

  const bukaRincianBarUsaha = (jenisBar: "kategori" | "produk" | "kasir", kunci: string, total: number) => {
    const items: ItemArusRincian[] = [];
    cur.forEach((s) => {
      if (jenisBar === "kasir") {
        const kasirKey = s.kasirNama || s.kasir?.split("@")[0] || "-";
        if (kasirKey !== kunci) return;
        items.push(notaKeItem(s, { nominal: s.total, kategori: "Nota POS" }));
        return;
      }
      const cocok = (s.items || []).filter((it) => {
        if (jenisBar === "kategori") return catLabel(it) === kunci;
        if (it.bonusUntukProdukId) return false;
        const pn = it.kategori === "ISI GAME" && it.platform ? `${it.nama} (${it.platform})` : it.kategori === "JUALAN" ? String(it.nama || "").toUpperCase() : it.nama;
        return pn === kunci;
      });
      if (!cocok.length) return;
      const subOmzet = cocok.reduce((a, it) => a + (Number(it.subtotal) || 0), 0);
      const subQty = cocok.reduce((a, it) => a + (Number(it.qty) || 0), 0);
      items.push(notaKeItem(s, { nominal: subOmzet, kategori: "Nota POS", subExtra: `${subQty}× · ${cocok.map((c) => c.nama).join(", ")}` }));
    });
    if (jenisBar === "kategori") {
      manualCur
        .filter((r) => r.kategori === kunci)
        .forEach((r, idx) => {
          items.push({
            id: `catm:${idx}`,
            tanggal: r.tanggal,
            timestamp: r.ts,
            judul: r.ket || r.tipe || r.kategori,
            sub: "Rincian pembukuan",
            kategori: "Rincian pembukuan",
            nominal: r.harga,
            arah: "masuk",
            metode: r.metode === "TRANSFER" ? "TRANSFER" : "CASH",
            badge: "Pembukuan",
          });
        });
    }
    setRincianSpec({
      title: jenisBar === "kasir" ? `Penjualan kasir · ${kunci}` : kunci,
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount: total,
      totalTone: "positive",
      totalLabel: jenisBar === "kasir" ? `Omzet kasir ${kunci}` : "Total omzet",
      items,
    });
  };

  // ===== Laba & margin usaha =====
  // Penjualan terhitung = omzet POS + penyesuaian modal tukar tambah (kas + modal diakui) - barang tanpa harga modal + DP hangus.
  const untung = useMemo(
    () => hitungUntungUsaha({ omzet: st.omzet, laba, dpHangus: dp.hangus, pengeluaran: props.pengeluaran || [], pemasukan: props.pemasukan || [] }),
    [st.omzet, laba, dp.hangus, props.pengeluaran, props.pemasukan]
  );
  const growth = period.from > 0 && prevOmzet > 0 ? ((st.omzet - prevOmzet) / prevOmzet) * 100 : null;

  // Grafik omzet: harian (<= 62 hari) atau bulanan — per hari kerja (sama dengan pembukuan)
  const chart = useMemo(() => {
    const akhir = tanggalHariKerja(Math.min(period.to, Date.now()));
    const awalData = Array.from(st.byDay.keys()).sort()[0] || akhir;
    const endD = dariYmd(akhir)!;
    const startD = dariYmd(period.dari || awalData)!;
    const days = Math.round((endD.getTime() - startD.getTime()) / 86400000) + 1;
    if (days <= 62) {
      const out: { label: string; full: string; omzet: number; nota: number }[] = [];
      const d = new Date(startD);
      for (let i = 0; i < days; i++) {
        const key = toLocalYmd(d);
        const v = st.byDay.get(key);
        out.push({ label: String(d.getDate()), full: d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" }), omzet: v?.omzet || 0, nota: v?.nota || 0 });
        d.setDate(d.getDate() + 1);
      }
      return { mode: "hari" as const, data: out };
    }
    const m = new Map<string, { omzet: number; nota: number }>();
    st.byDay.forEach((v, k) => {
      const mk = k.slice(0, 7);
      const x = m.get(mk) || { omzet: 0, nota: 0 };
      x.omzet += v.omzet; x.nota += v.nota; m.set(mk, x);
    });
    const data = Array.from(m.entries()).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => {
      const [y, mo] = k.split("-").map(Number);
      return { label: BULAN[mo - 1].slice(0, 3), full: `${BULAN[mo - 1]} ${y}`, ...v };
    });
    return { mode: "bulan" as const, data };
  }, [st.byDay, period.dari, period.to]);
  const bestDay = chart.data.reduce((b, x) => (x.omzet > (b?.omzet || 0) ? x : b), null as null | (typeof chart.data)[number]);

  const cats = useMemo(() => Array.from(st.byCat.entries()).map(([label, v]) => ({ label, ...v })).sort((a, b) => b.omzet - a.omzet), [st.byCat]);
  const produk = useMemo(
    () => Array.from(st.byProduct.values()).sort((a, b) => (produkSort === "qty" ? b.qty - a.qty || b.omzet - a.omzet : b.omzet - a.omzet)).slice(0, 10),
    [st.byProduct, produkSort]
  );
  const kasir = useMemo(() => Array.from(st.byKasir.entries()).map(([nama, v]) => ({ nama, ...v })).sort((a, b) => b.omzet - a.omzet), [st.byKasir]);
  const jam = useMemo(() => {
    const act = st.byHour.map((h, i) => ({ jam: i, ...h })).filter((h) => h.nota > 0);
    if (!act.length) return [];
    const lo = Math.min(...act.map((h) => h.jam)), hi = Math.max(...act.map((h) => h.jam));
    return st.byHour.slice(lo, hi + 1).map((h, i) => ({ label: pad(lo + i), ...h }));
  }, [st.byHour]);
  const jamRamai = jam.reduce((b, x) => (x.nota > (b?.nota || 0) ? x : b), null as null | (typeof jam)[number]);

  // Laku di periode ini & stoknya sekarang menipis / habis
  const restock = useMemo(() => {
    const out: { ref: StokRef; terjual: number; sisa: number; min: number; status: "habis" | "menipis" }[] = [];
    st.soldStok.forEach(({ ref, qty }) => {
      const inMaster = masterJualan.some((c) => c.kategori === ref.kategori && c.items.includes(ref.item));
      if (!inMaster) return;
      const sisa = Math.max(0, Math.round(Number(stokData?.[ref.kategori]?.[ref.item]?.jumlah) || 0));
      const min = getMinStok(minMap, ref.kategori, ref.item);
      const status = statusOf(sisa, min);
      if (status !== "aman") out.push({ ref, terjual: qty, sisa, min, status });
    });
    return out.sort((a, b) => (a.status === b.status ? b.terjual - a.terjual : a.status === "habis" ? -1 : 1));
  }, [st.soldStok, stokData, minMap, masterJualan]);

  const q = cari.trim().toLowerCase();
  // Riwayat = nota dibuat di periode + nota DP (dibuat sebelumnya) yang dilunasi di periode, terbaru dulu
  const riwayat = useMemo(() => {
    const aktivitas = (s: PosSale) => Math.max(s.ts, Number(s.lunasTs) || 0);
    const daftar = gabungNota(inPeriod, cur).sort((a, b) => aktivitas(b) - aktivitas(a));
    return !q
      ? daftar
      : daftar.filter((s) =>
          [s.noNota, s.pembeli, s.pembeliWa, s.kasirNama, ...(s.items || []).map((i) => i.nama)].some((v) => String(v || "").toLowerCase().includes(q))
        );
  }, [inPeriod, cur, q]);

  const tema = useTemaGrafik();
  const totalKotor = st.omzet + st.diskon;

  const salinNoNota = (x: PosSale) => {
    navigator.clipboard?.writeText(x.noNota).then(
      () => notify("No. nota disalin", "positive"),
      () => notify("Gagal menyalin teks.", "warning")
    );
  };
  const menuNota = (x: PosSale) => [
    { label: "Lihat detail nota", icon: <Receipt />, onSelect: () => setSelected(x) },
    { label: "Salin no. nota", onSelect: () => salinNoNota(x) },
  ];
  const statusNota = (x: PosSale) =>
    x.batal ? (
      <Pill>{x.status === "BATAL_PEMBELI" ? "DP hangus" : x.status === "BATAL_URBAN" ? "DP kembali" : "Batal"}</Pill>
    ) : isNotaTandaJadi(x) ? (
      <Pill tone="tint">Tanda jadi</Pill>
    ) : isDpTerbuka(x) ? (
      <Pill tone="warning">Belum lunas</Pill>
    ) : x.lunasTs ? (
      <Pill tone="positive">DP · lunas</Pill>
    ) : (
      <span className="text-label-2">Lunas</span>
    );
  const kolomNota: KolomData<PosSale>[] = [
    { key: "no", label: "No. nota", width: "132px", sort: (x) => x.noNota, render: (x) => <span className={`font-mono ${x.batal ? "text-label-3 line-through" : ""}`}>{x.noNota}</span> },
    {
      key: "waktu",
      label: "Waktu",
      width: "104px",
      sort: (x) => Math.max(x.ts, Number(x.lunasTs) || 0),
      render: (x) => <span className="text-label-2">{new Date(x.ts).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>,
    },
    {
      key: "pembeli",
      label: "Pembeli",
      sort: (x) => x.pembeli || "",
      render: (x) => (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={`truncate font-medium ${x.batal ? "text-label-3 line-through" : ""}`}>{x.pembeli || "Pelanggan"}</span>
          {!x.batal && adaTukarTambah(x) && <Pill>Tukar tambah</Pill>}
          {!x.batal && infoNego(x).ada && <Pill tone="tint">Nego</Pill>}
        </span>
      ),
    },
    { key: "kasir", label: "Kasir", width: "84px", sort: (x) => x.kasirNama || "", render: (x) => <span className="text-label-2">{String(x.kasirNama || "—").split("@")[0]}</span> },
    { key: "qty", label: "Barang", width: "64px", align: "right", sort: (x) => (x.items || []).reduce((a, i) => a + i.qty, 0), render: (x) => (x.items || []).reduce((a, i) => a + i.qty, 0) },
    {
      key: "bayar",
      label: "Bayar",
      width: "76px",
      sort: (x) => x.metode || "",
      render: (x) => <span className="text-label-2">{x.metode === "TRANSFER" ? "Transfer" : "Tunai"}</span>,
    },
    {
      key: "total",
      label: "Total",
      width: "104px",
      align: "right",
      sort: (x) => (isNotaTandaJadi(x) ? -1 : x.total),
      render: (x) => (
        <span className={`font-semibold ${x.batal ? "text-label-3 line-through" : isNotaTandaJadi(x) ? "text-tint" : ""}`}>{isNotaTandaJadi(x) ? "Menyusul" : rupiah(x.total)}</span>
      ),
    },
    { key: "status", label: "Status", width: "96px", render: statusNota },
  ];

  return (
    <div className="space-y-3">
      <FilterComp
        mode={props.mode} setMode={props.setMode} month={props.month} setMonth={props.setMonth}
        rangeStart={props.rangeStart} setRangeStart={props.setRangeStart} rangeEnd={props.rangeEnd} setRangeEnd={props.setRangeEnd}
      />

      {error && <Notice tone="negative">Gagal memuat transaksi POS: {error}</Notice>}

      {/* Tab dalam Usaha */}
      <div className="flex items-center gap-2">
        <SubTabs
          size="sm"
          ariaLabel="Bagian usaha"
          value={tab}
          onChange={setTab}
          className="flex-1 desk:flex-none"
          options={[{ key: "ringkasan", label: "Ringkasan" }, { key: "nota", label: "Nota", count: riwayat.length }]}
        />
      </div>

      {/* HASIL USAHA (uang masuk vs keluar) — desktop: panel kanan; HP: hanya di tab Ringkasan */}
      <PanelKunci>
        {(panel) => (panel || tab === "ringkasan") && (
            <HeroArus
              bare={panel}
              eyebrow={`Usaha · ${period.label}`}
              eyebrowIcon={<Store />}
              net={uang.selisih}
              masuk={uang.masuk}
              keluar={uang.keluar}
              loading={loading}
              masukSub="uang didapat"
              keluarSub="uang dikeluarkan"
              onMasuk={() => bukaRincianUangMasuk()}
              onKeluar={() => bukaRincianUangKeluar()}
            >
              <LineList className="mt-3 border-t border-sep">
                <LineItem
                  dot={MARK.masuk}
                  label="Penjualan POS"
                  note={[
                    `${st.nota} nota`,
                    st.tukar > 0 && `bruto ${rpShort(st.posOmzet)} − tukar ${rpShort(st.tukar)}`,
                    st.dpLama > 0 && `DP lama di saldo −${rpShort(st.dpLama)}`,
                  ].filter(Boolean).join(" · ")}
                  value={rupiah(st.posKasMasuk)}
                  muted={st.posKasMasuk === 0}
                  onClick={st.posKasMasuk > 0 ? () => bukaRincianUangMasuk("Penjualan POS") : undefined}
                />
                {st.manualOmzet > 0 && <LineItem dot={MARK.masuk} label="Rincian pembukuan" note={`${st.manualN} input admin`} value={rupiah(st.manualOmzet)} onClick={() => bukaRincianUangMasuk("Rincian pembukuan")} />}
                {dp.berjalan > 0 && <LineItem dot={MARK.masuk} label="DP belum lunas" note={`${dp.berjalanN} nota · sisa ${rpShort(dp.sisa)}`} value={rupiah(dp.berjalan)} onClick={() => bukaRincianUangMasuk("DP belum lunas")} />}
                {dp.hangus > 0 && <LineItem dot={MARK.masuk} label="DP hangus" note={`${dp.hangusN} nota batal`} value={rupiah(dp.hangus)} onClick={() => bukaRincianUangMasuk("DP hangus")} />}
                <LineItem dot={MARK.masuk} label="Pemasukan lain" note="modal dll." value={rupiah(uang.lain)} muted={uang.lain === 0} onClick={uang.lain > 0 ? () => bukaRincianUangMasuk("Pemasukan lain") : undefined} />
                <LineItem dot={MARK.keluar} label="Belanja stok" value={`${uang.belanjaStok > 0 ? "−" : ""}${rupiah(uang.belanjaStok)}`} muted={uang.belanjaStok === 0} onClick={uang.belanjaStok > 0 ? () => bukaRincianUangKeluar("Belanja stok") : undefined} />
                {uang.tukarKeluar > 0 && <LineItem dot={MARK.keluar} label="Selisih tukar tambah" note="kas dibayar ke pembeli" value={`−${rupiah(uang.tukarKeluar)}`} onClick={() => bukaRincianUangKeluar("Selisih tukar tambah")} />}
                <LineItem dot={MARK.keluar} label="Biaya operasional" note={biayaOperasional.length ? `${biayaOperasional.length} transaksi` : undefined} value={`${uang.operasional > 0 ? "−" : ""}${rupiah(uang.operasional)}`} muted={uang.operasional === 0} onClick={lihatBiaya} />
              </LineList>
              {growth !== null && !loading && (
                <div className="mt-3 flex items-center gap-2 border-t border-sep pt-3 text-footnote text-label-2">
                  <Pill tone={growth >= 0 ? "positive" : "negative"} icon={growth >= 0 ? <TrendingUp /> : <TrendingDown />}>
                    {growth >= 0 ? "+" : "−"}{persen(Math.abs(growth))}
                  </Pill>
                  <span className="min-w-0">
                    Penjualan {growth >= 0 ? "naik" : "turun"} dari periode sebelumnya ({rupiah(prevOmzet)})
                  </span>
                </div>
              )}
            </HeroArus>
        )}
      </PanelKunci>

      {tab === "ringkasan" && (
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-stretch lg:gap-3 lg:space-y-0">

      {/* LABA & MARGIN */}
      {(adaData || uang.keluar > 0) && (
        <section className="flex flex-col">
          <SectionHeader title="Laba" className="lg:hidden" />
          <Card className="flex-1" title="Laba & margin" subtitle="Sesudah modal barang & biaya operasional" icon={<Coins />} iconColor="green">
            <div className="grid grid-cols-2 gap-2">
              {[
                { l: "Laba kotor", k: "kotor" as const, v: untung.kotor, m: untung.marginKotor },
                { l: "Laba bersih", k: "bersih" as const, v: untung.bersih, m: untung.marginBersih },
              ].map((x) => (
                <StatTile
                  key={x.l}
                  label={x.l}
                  value={<Amount value={x.v} tone="auto" size="headline" fitAt={13} />}
                  sub={
                    <span className="inline-flex items-center gap-1.5">
                      <b className="font-semibold tabular-nums text-label">{untung.terhitung > 0 ? persen(x.m) : "–"}</b> margin
                    </span>
                  }
                  onClick={() => bukaRincianLaba(x.k)}
                  ariaLabel={`Lihat rincian ${x.l.toLowerCase()}`}
                />
              ))}
            </div>

            {untung.terhitung > 0 && (
              <div className="mt-4">
                <SplitBar
                  ariaLabel="Proporsi penjualan: modal barang, biaya, laba bersih"
                  total={Math.max(untung.terhitung, laba.hpp + uang.operasional)}
                  segments={[
                    { key: "modal", label: "Modal barang", value: laba.hpp, color: tema.modal, note: persen((laba.hpp / untung.terhitung) * 100) },
                    { key: "biaya", label: "Biaya", value: uang.operasional, color: MARK.keluar, note: persen((uang.operasional / untung.terhitung) * 100) },
                    { key: "laba", label: "Laba bersih", value: Math.max(0, untung.bersih), color: MARK.masuk, note: persen((Math.max(0, untung.bersih) / untung.terhitung) * 100) },
                  ]}
                />
                <p className="mt-2.5 text-footnote text-label-2">
                  {untung.bersih >= 0 ? (
                    <>
                      Dari setiap <b className="font-semibold text-label">Rp 100.000</b> penjualan: {per100(laba.hpp, untung.terhitung)} modal barang, {per100(uang.operasional, untung.terhitung)} biaya,{" "}
                      <b className="font-semibold text-positive">{per100(untung.bersih, untung.terhitung)} untung</b>.
                    </>
                  ) : (
                    <>
                      Modal barang & biaya lebih besar dari penjualan — usaha <b className="font-semibold text-negative">rugi {rupiah(-untung.bersih)}</b> di periode ini.
                    </>
                  )}
                </p>
              </div>
            )}

            <LineList className="mt-3 border-t border-sep">
              <LineItem
                label="Penjualan"
                note={[
                  laba.penjualanTanpaModal > 0 && "di luar barang tanpa harga modal",
                  laba.penyesuaianTukar !== 0 && `penyesuaian modal tukar tambah ${laba.penyesuaianTukar < 0 ? "−" : "+"}${rpShort(Math.abs(laba.penyesuaianTukar))}`,
                  dp.hangus > 0 && "termasuk DP hangus",
                ].filter(Boolean).join(" · ") || undefined}
                value={rupiah(untung.terhitung)}
                onClick={() => bukaRincianLaba("penjualan")}
              />
              <LineItem label="Modal barang terjual" value={`−${rupiah(laba.hpp)}`} onClick={laba.hpp > 0 ? () => bukaRincianLaba("modal") : undefined} />
              <LineItem label="Laba kotor" total value={<Amount value={untung.kotor} tone="auto" className="font-bold" />} onClick={() => bukaRincianLaba("kotor")} />
              <LineItem label="Biaya operasional usaha" note={biayaOperasional.length ? `${biayaOperasional.length} transaksi · ketuk untuk rincian` : undefined} value={`−${rupiah(uang.operasional)}`} onClick={lihatBiaya} />
              {untung.lain > 0 && <LineItem label="Pemasukan lain usaha" note="Lainnya › Transaksi" value={`+${rupiah(untung.lain)}`} onClick={() => bukaRincianLaba("lain")} />}
              <LineItem label="Laba bersih" total value={<Amount value={untung.bersih} tone="auto" className="font-bold" />} onClick={() => bukaRincianLaba("bersih")} />
            </LineList>

            {(laba.penjualan > 0 || laba.penjualanTanpaModal > 0) && (
              <div className="mt-3 grid grid-cols-2 gap-2">
                {(["BARU", "SEKEN"] as const).map((k) => (
                  <StatTile
                    key={k}
                    label={k === "BARU" ? "Barang baru" : "Barang seken"}
                    value={<TileValue>{rpShort(laba.perKondisi[k].penjualan)}</TileValue>}
                    sub={<>{laba.perKondisi[k].qty} terjual · laba <b className="font-semibold text-label">{rpShort(laba.perKondisi[k].laba)}</b></>}
                    onClick={laba.perKondisi[k].qty > 0 ? () => bukaRincianLaba(k) : undefined}
                    ariaLabel={`Rincian penjualan barang ${k.toLowerCase()}`}
                  />
                ))}
              </div>
            )}
            {laba.qtyTanpa > 0 && (
              <Notice tone="warning" className="mt-3">
                {laba.qtyTanpa} barang terjual ({rupiah(laba.penjualanTanpaModal)}) belum punya harga modal / tidak dikenali, tidak ikut dihitung laba. Isi di Stok › Atur stok.
              </Notice>
            )}
            {laba.perkiraan > 0 && (
              <p className="mt-2.5 text-caption text-label-2">
                {laba.perkiraan} barang memakai perkiraan harga modal (modal diisi sesudah transaksi, atau barang dari pembukuan harian memakai harga modal sekarang).
              </p>
            )}
            <p className="mt-2.5 text-caption leading-relaxed text-label-2">
              Laba kotor = penjualan − modal barang yang terjual (isi game, HEN &amp; servis dihitung tanpa modal barang). Laba bersih = laba kotor − biaya operasional usaha. Belanja stok adalah uang keluar, tetapi baru menjadi modal saat barangnya terjual.
              {laba.nilaiTukarTotal > 0 && ` Nota tukar tambah dihitung dari kas diterima + modal barang masuk diakui (${rupiah(laba.modalTukarMasuk)}), jadi tidak menggandakan belanja stok dan sisa untung diakui saat barang tukar tambah terjual.`}
            </p>
          </Card>
        </section>
      )}

      {!loading && !adaData ? (
        <EmptyState className="lg:col-span-2" icon={<Receipt />} title="Belum ada penjualan di periode ini">
          Penjualan tercatat otomatis dari nota POS (Selesaikan &amp; Cetak Nota) dan dari Rincian Pemasukan Usaha di pembukuan harian.
        </EmptyState>
      ) : (
        <>
          {/* Ringkasan penjualan */}
          <section className="flex flex-col">
          <SectionHeader title="Penjualan" className="lg:hidden" />
          <Card className="flex-1" title="Ringkasan penjualan" accessory={<span className="tabular-nums">{st.transaksi} transaksi</span>}>
            <div className="grid grid-cols-2 gap-2">
              <StatTile label="Tunai" dot={MARK.tunai} value={<TileValue>{rpShort(st.cash)}</TileValue>} sub={`${st.cashN} transaksi`} onClick={st.cashN > 0 ? () => bukaRincianPenjualan("tunai") : undefined} />
              <StatTile label="Transfer / QRIS" dot={MARK.transfer} value={<TileValue>{rpShort(st.transfer)}</TileValue>} sub={`${st.transferN} transaksi`} onClick={st.transferN > 0 ? () => bukaRincianPenjualan("transfer") : undefined} />
              <StatTile label="Diskon promo" icon={<BadgePercent />} value={<TileValue>{rpShort(st.diskon)}</TileValue>} sub={totalKotor > 0 ? `${persen((st.diskon / totalKotor) * 100)} dari harga normal` : "tidak ada"} onClick={st.diskon > 0 ? () => bukaRincianPenjualan("diskon") : undefined} />
              <StatTile
                label="Nego kasir"
                icon={<Handshake />}
                value={<TileValue>{`${st.nego < 0 ? "+" : ""}${rpShort(Math.abs(st.nego))}`}</TileValue>}
                sub={st.negoN ? `${st.negoN} nota harga diubah` : "tidak ada nego"}
                onClick={st.negoN > 0 ? () => bukaRincianPenjualan("nego") : undefined}
              />
              <StatTile label="Rata-rata" icon={<Receipt />} value={<TileValue>{rpShort(st.avg)}</TileValue>} sub={st.manualN ? `${st.nota} nota · ${st.manualN} pembukuan` : `${st.nota} nota · ${st.qty} barang`} onClick={st.transaksi > 0 ? () => bukaRincianPenjualan("semua") : undefined} />
              <StatTile label="Nota batal" icon={<Ban />} value={<TileValue>{batalCount}</TileValue>} sub="tidak dihitung" onClick={batalCount > 0 ? () => bukaRincianPenjualan("batal") : undefined} />
            </div>
            {st.tukar > 0 && (
              <p className="mt-2.5 text-caption text-label-2">
                Tunai &amp; Transfer adalah uang bersih diterima pembeli (sesudah potongan tukar tambah {rupiah(st.tukar)} dari {st.tukarN} nota).
              </p>
            )}
          </Card>
          </section>

          {/* Grafik omzet */}
          <Card
            title={chart.mode === "hari" ? "Omzet per hari" : "Omzet per bulan"}
            subtitle={bestDay && bestDay.omzet > 0 ? `Tertinggi ${bestDay.full} · ${rpShort(bestDay.omzet)}` : "Belum ada penjualan"}
          >
            <div className="-ml-2 h-[180px] desk:h-[220px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chart.data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="20%">
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tema.grid} />
                  <XAxis dataKey="label" {...sumbu(tema.tick)} interval="preserveStartEnd" minTickGap={6} />
                  <YAxis {...sumbu(tema.tick)} tickFormatter={(v) => rpShort(Number(v))} width={44} />
                  <Tooltip
                    cursor={{ fill: tema.cursor }}
                    content={({ active, payload }: any) =>
                      active && payload?.length ? (
                        <ChartTip title={payload[0].payload.full} rows={[{ color: MARK.masuk, label: "Omzet", value: rupiah(payload[0].payload.omzet) }, { label: "Transaksi", value: `${payload[0].payload.nota}` }]} />
                      ) : null
                    }
                  />
                  <Bar dataKey="omzet" fill={MARK.masuk} radius={[4, 4, 0, 0]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </Card>

          {/* Perlu restock */}
          {restock.length > 0 && (
            <Card title="Laku & stok menipis" icon={<AlertTriangle />} iconColor="orange" accessory={`${restock.length} barang`} flush>
              {restock.slice(0, 8).map((r) => (
                <div key={kunciStok(r.ref)} className="group/row flex items-center gap-3 pl-4 pr-4">
                  <div className="flex min-h-[52px] min-w-0 flex-1 items-center justify-between gap-3 border-b border-sep py-2 group-last/row:border-b-0">
                    <div className="min-w-0">
                      <div className="line-clamp-2 text-subhead font-medium text-label">{r.ref.item}</div>
                      <div className="truncate text-caption text-label-2">{r.ref.kategori} · terjual {r.terjual}</div>
                    </div>
                    <Pill tone={r.status === "habis" ? "negative" : "warning"}>{r.status === "habis" ? "Habis" : `Sisa ${r.sisa}`}</Pill>
                  </div>
                </div>
              ))}
              <p className="px-4 pb-3.5 pt-1 text-caption text-label-2">Atur batas minimum di menu Stok; restock lewat Stok › Atur stok.</p>
            </Card>
          )}

          {/* Kategori */}
          <Card title="Omzet per kategori" subtitle="Ketuk untuk lihat nota" accessory="sebelum diskon">
            <div className="space-y-3.5">
              {cats.map((c) => (
                <BarRow
                  key={c.label}
                  label={c.label}
                  value={rpShort(c.omzet)}
                  fraction={c.omzet / Math.max(1, cats[0]?.omzet || 1)}
                  color={tema.tint}
                  sub={`${c.qty} terjual · ${persen((c.omzet / Math.max(1, totalKotor)) * 100)}`}
                  onClick={() => bukaRincianBarUsaha("kategori", c.label, c.omzet)}
                />
              ))}
            </div>
          </Card>

          {/* Produk terlaris */}
          <Card
            title="Produk terlaris"
            subtitle="Ketuk untuk lihat nota"
            accessory={
              <SubTabs
                size="sm"
                ariaLabel="Urutkan produk"
                value={produkSort}
                onChange={setProdukSort}
                options={[{ key: "qty", label: "Jumlah" }, { key: "omzet", label: "Omzet" }]}
              />
            }
          >
            <div className="space-y-3.5">
              {produk.map((x, i) => (
                <BarRow
                  key={x.nama}
                  rank={i + 1}
                  label={x.nama}
                  value={produkSort === "qty" ? `${x.qty}×` : rpShort(x.omzet)}
                  fraction={produkSort === "qty" ? x.qty / Math.max(1, produk[0]?.qty || 1) : x.omzet / Math.max(1, produk[0]?.omzet || 1)}
                  color={i < 3 ? tema.tint : tema.netral}
                  sub={`${x.kategori} · ${produkSort === "qty" ? rupiah(x.omzet) : `${x.qty} terjual`}${laba.perProduk.has(x.nama) ? ` · laba ${rpShort(laba.perProduk.get(x.nama)!)}` : ""}`}
                  onClick={() => bukaRincianBarUsaha("produk", x.nama, x.omzet)}
                />
              ))}
            </div>
          </Card>

          <div className="grid gap-3 sm:grid-cols-2 lg:contents">
            {/* Kasir */}
            <Card title="Per kasir" subtitle="Ketuk untuk lihat nota" icon={<Users />} iconColor="purple">
              <div className="space-y-3.5">
                {kasir.map((k) => (
                  <BarRow
                    key={k.nama}
                    label={k.nama}
                    value={rpShort(k.omzet)}
                    fraction={k.omzet / Math.max(1, kasir[0]?.omzet || 1)}
                    color={tema.tint}
                    sub={`${k.nota} nota`}
                    onClick={() => bukaRincianBarUsaha("kasir", k.nama, k.omzet)}
                  />
                ))}
              </div>
            </Card>

            {/* Jam ramai */}
            <Card className="flex flex-col" bodyClassName="flex-1 flex flex-col" title="Jam ramai" icon={<Clock />} iconColor="orange" accessory={jamRamai ? <>Puncak <b className="font-semibold text-label">{jamRamai.label}.00</b></> : null}>
              <div className="-ml-2 h-[180px] flex-1 desk:h-[220px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={jam} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="18%">
                    <XAxis dataKey="label" {...sumbu(tema.tick)} interval={0} />
                    <YAxis hide allowDecimals={false} />
                    <Tooltip
                      cursor={{ fill: tema.cursor }}
                      content={({ active, payload }: any) =>
                        active && payload?.length ? (
                          <ChartTip title={`Jam ${payload[0].payload.label}.00`} rows={[{ color: tema.tint, label: "Nota", value: `${payload[0].payload.nota}` }, { label: "Omzet", value: rupiah(payload[0].payload.omzet || 0) }]} />
                        ) : null
                      }
                    />
                    <Bar dataKey="nota" radius={[4, 4, 0, 0]} maxBarSize={22}>
                      {jam.map((h, i) => (
                        <Cell key={i} fill={tema.tint} fillOpacity={jamRamai && h.nota >= jamRamai.nota * 0.8 ? 1 : 0.35} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          </div>
        </>
      )}

      </div>
      )}

      {/* Tab Nota — HP: daftar inset (tekan lama = menu); desktop: tabel macOS + detail di panel kanan */}
      {tab === "nota" && (mac ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-caption text-label-2 tabular-nums">{riwayat.length} nota{loading ? " · memuat…" : ""}</span>
            <SearchField inputId="cari-nota-usaha" value={cari} onChange={setCari} placeholder="Cari no. nota, pembeli, barang" className="ml-auto w-64" />
          </div>
          <DataTable<PosSale>
            ariaLabel="Riwayat nota"
            columns={kolomNota}
            groups={[{ key: "semua", title: "", rows: riwayat }]}
            rowKey={(x) => x.id || x.noNota}
            selectedKey={selected ? selected.id || selected.noNota : null}
            onSelect={setSelected}
            menu={menuNota}
            empty={loading ? "Memuat…" : "Tidak ada nota."}
          />
        </div>
      ) : (
      <Card title="Riwayat nota" accessory={<span className="tabular-nums">{riwayat.length} nota</span>} flush>
        <div className="px-4 pb-2">
          <SearchField value={cari} onChange={(v) => { setCari(v); setShowN(20); }} placeholder="Cari no. nota, pembeli, barang…" />
        </div>
        {riwayat.length === 0 ? (
          <div className="px-4 pb-6 pt-4 text-center text-footnote text-label-2">{loading ? "Memuat…" : "Tidak ada nota."}</div>
        ) : (
          <div>
            {riwayat.slice(0, showN).map((s) => (
              <ContextMenu key={s.id || s.noNota} label={s.noNota} items={() => menuNota(s)}>
              <button
                type="button"
                onClick={() => setSelected(s)}
                className="group/row flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill"
              >
                <IconBadge color={s.batal ? "gray" : isNotaTandaJadi(s) ? "indigo" : s.metode === "TRANSFER" ? "blue" : "teal"}>{s.batal ? <Ban /> : <Receipt />}</IconBadge>
                <div className="flex min-h-[58px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <span className={`truncate text-subhead font-semibold ${s.batal ? "text-label-3 line-through" : "text-label"}`}>{s.pembeli || "Pelanggan"}</span>
                      {s.batal && <Pill>{s.status === "BATAL_PEMBELI" ? "DP hangus" : s.status === "BATAL_URBAN" ? "DP kembali" : "Batal"}</Pill>}
                      {!s.batal && isNotaTandaJadi(s) && <Pill tone="tint">Tanda jadi</Pill>}
                      {isDpTerbuka(s) && <Pill tone="warning">Belum lunas</Pill>}
                      {!s.batal && s.lunasTs && <Pill tone="positive">DP · lunas</Pill>}
                      {!s.batal && adaTukarTambah(s) && <Pill>Tukar tambah</Pill>}
                      {!s.batal && infoNego(s).ada && <Pill tone="tint">Nego</Pill>}
                    </div>
                    <div className="line-clamp-2 text-caption text-label-2">
                      {s.noNota} · {new Date(s.ts).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {(s.items || []).reduce((a, i) => a + i.qty, 0)} barang{adaTukarTambah(s) ? ` · bayar ${rpShort(bayarNota(s))}` : ""}
                    </div>
                  </div>
                  <span className={`shrink-0 text-subhead font-semibold tabular-nums ${s.batal ? "text-label-3 line-through" : isNotaTandaJadi(s) ? "text-tint" : "text-label"}`}>
                    {isNotaTandaJadi(s) ? "Menyusul" : rpShort(s.total)}
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                </div>
              </button>
              </ContextMenu>
            ))}
          </div>
        )}
        {riwayat.length > showN && (
          <div className="border-t border-sep p-3">
            <Button variant="gray" block onClick={() => setShowN((n) => n + 30)}>
              Tampilkan lebih banyak ({riwayat.length - showN})
            </Button>
          </div>
        )}
      </Card>
      ))}

      <RincianArusSheet
        spec={rincianSpec}
        onClose={() => setRincianSpec(null)}
        onOpenPosSale={(s) => setSelected(s)}
        suppressed={mac && (Boolean(selected) || bukaBiaya)}
      />

      <NotaDetailSheet sale={selected} live={semua.find((s) => s.id && s.id === selected?.id) || selected} onClose={() => setSelected(null)} />

      <RincianBiayaSheet
        open={bukaBiaya}
        onClose={() => setBukaBiaya(false)}
        title="Biaya operasional usaha"
        periode={period.label}
        items={biayaOperasional}
        keterangan="Pengeluaran owner bertanda Usaha (Lainnya › Transaksi), di luar belanja stok."
      />
    </div>
  );
}

// ============================================================
// Detail nota: cetak ulang / unduh / kirim / batalkan
// ============================================================
export const NotaDetailSheet: React.FC<{ sale: PosSale | null; live: PosSale | null; onClose: () => void }> = ({ sale, live, onClose }) => {
  const actions = useNotaActions(live);
  const dalamPanel = usePanelKanan();
  const [busy, setBusy] = useState<"" | "batal" | "hapus">("");
  const [batalDp, setBatalDp] = useState(false);
  const [zoomBukti, setZoomBukti] = useState(false);
  const [bukaRetur, setBukaRetur] = useState(false);
  useEffect(() => { setBatalDp(false); setZoomBukti(false); setBukaRetur(false); }, [sale?.id]);
  if (!sale || !live) return null;
  const notaDp = isDpTerbuka(live);
  const notaTj = isNotaTandaJadi(live);
  const batalPakaiDp = live.status === "BATAL_PEMBELI" || live.status === "BATAL_URBAN";

  const hapus = async () => {
    const ok = await konfirmasi(
      (live.batal || notaDp || notaTj ? "" : "Stok barang yang terpotong akan dikembalikan. ") +
        "Riwayat stok nota ini ikut dihapus. Tindakan ini tidak bisa dibatalkan.",
      { judul: `Hapus permanen nota ${live.noNota}?`, ya: "Hapus", bahaya: true }
    );
    if (!ok) return;
    setBusy("hapus");
    try {
      await deletePosSale(live);
      onClose();
      notify(`Nota ${live.noNota} dihapus`, "positive");
    } catch (e: any) {
      actions.setMsg("Gagal menghapus: " + (e?.message || e));
    } finally {
      setBusy("");
    }
  };

  const batalkan = async () => {
    const alasan = await tanya(notaTj ? "Nota tanda jadi ini akan ditandai dibatalkan." : "Stok barang yang terpotong akan dikembalikan.", {
      judul: `Batalkan nota ${live.noNota}?`,
      placeholder: "Alasan pembatalan (opsional)",
      ya: "Batalkan nota",
      batal: "Tutup",
      bahaya: true,
    });
    if (alasan === null) return;
    setBusy("batal");
    try {
      await cancelPosSale(live, alasan);
      actions.setMsg(notaTj ? "Nota tanda jadi dibatalkan" : "Nota dibatalkan & stok dikembalikan");
    } catch (e: any) {
      actions.setMsg("Gagal membatalkan: " + (e?.message || e));
    } finally {
      setBusy("");
    }
  };

  return (
    <>
      <Sheet
        open
        onClose={() => {
          if (zoomBukti) setZoomBukti(false);
          else onClose();
        }}
        size="md"
        variant="grouped"
        zClassName="z-[260]"
        inspector
        title={<span className="font-mono">{live.noNota}</span>}
        subtitle={fmtTanggalNota(live.ts)}
        footer={
          <div className="space-y-2">
            {(!live.batal || batalPakaiDp) && <NotaActionButtons sale={live} actions={actions} satuKolom={dalamPanel} />}
            <div className={`grid gap-2 ${live.batal || dalamPanel ? "grid-cols-1" : "grid-cols-[1fr_auto]"}`}>
              {!live.batal && (
                <Button variant="destructive" size="md" disabled={!!busy || (notaDp && batalDp)} onClick={notaDp ? () => setBatalDp(true) : batalkan}
                  icon={busy === "batal" ? <Loader2 className="animate-spin" /> : <Ban />}>
                  {notaDp ? "Batalkan nota DP" : notaTj ? "Batalkan tanda jadi" : "Batalkan & kembalikan stok"}
                </Button>
              )}
              <Button size="md" disabled={!!busy} onClick={hapus} className="!bg-negative text-white px-4"
                icon={busy === "hapus" ? <Loader2 className="animate-spin" /> : <Trash2 />}>
                Hapus nota
              </Button>
            </div>
          </div>
        }
      >
        <div className="space-y-3">
          {actions.msg && <Notice tone={actions.msg.toLowerCase().includes("gagal") ? "negative" : "info"}>{actions.msg}</Notice>}
          {notaDp && batalDp && (
            <BatalDp sale={live} onKembali={() => setBatalDp(false)} onSelesai={() => { setBatalDp(false); actions.setMsg("Nota DP dibatalkan"); }} />
          )}
          {live.batal && (
            <Notice tone="negative">
              <b>{live.status === "BATAL_PEMBELI" ? "Dibatalkan pembeli · DP hangus" : live.status === "BATAL_URBAN" ? "Dibatalkan URBAN · DP dikembalikan" : "Nota dibatalkan"}</b>{live.batalOleh ? ` oleh ${live.batalOleh.split("@")[0]}` : ""}{live.batalTs ? ` · ${new Date(live.batalTs).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : ""}
              {live.batalAlasan ? <div className="mt-0.5 text-label-2">Alasan: {live.batalAlasan}</div> : null}
            </Notice>
          )}
          {live.buktiTransfer && (
            <button
              type="button"
              onClick={() => setZoomBukti(true)}
              className="flex w-full items-center gap-3 rounded-card apple-card ring-1 ring-edge shadow-card p-3 text-left transition active:opacity-80"
            >
              <img src={live.buktiTransfer} alt="Bukti transfer" className="w-14 h-14 rounded-field object-cover bg-fill shrink-0" loading="lazy" decoding="async" />
              <div className="flex-1 min-w-0">
                <div className="text-subhead font-semibold text-label">Bukti transfer</div>
                <div className="text-caption text-label-2">Ketuk untuk lihat ukuran penuh</div>
              </div>
              <ImageIcon className="w-4 h-4 text-label-3 shrink-0" />
            </button>
          )}
          {live.metode === "TRANSFER" && !live.buktiTransfer && (
            <Notice tone="warning">Transfer tanpa bukti (nota lama sebelum bukti transfer diwajibkan).</Notice>
          )}
          {(live.stokKurang?.length || 0) > 0 && (
            <Notice tone="warning">
              Saat transaksi, stok tercatat kurang: {live.stokKurang!.map((k) => `${k.item} (terjual ${k.diminta}, tercatat ${k.tersedia})`).join(", ")}
            </Notice>
          )}
          {!live.batal && live.status !== "DP" && !notaTj && !isNotaSewa(live) && (live.items || []).some(bisaDiretur) && (
            <button type="button" onClick={() => setBukaRetur(true)}
              className="flex w-full items-center gap-3 rounded-card apple-card ring-1 ring-edge shadow-card px-3.5 py-3 text-left transition active:opacity-80">
              <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-warning/15 text-warning"><Undo2 className="h-4 w-4" /></span>
              <span className="min-w-0 flex-1">
                <span className="block text-subhead font-semibold text-label">Retur barang</span>
                <span className="block text-caption text-label-2">{live.retur?.length ? `${live.retur.length} barang sudah diretur · ` : ""}Coret dari nota & kembalikan ke stok</span>
              </span>
              <ChevronRight className="h-4 w-4 text-label-3 shrink-0" />
            </button>
          )}
          <DpLamaEditor sale={live} onSaved={(m) => actions.setMsg(m)} />
          <div className={`rounded-card bg-fill p-3 ${live.batal && !batalPakaiDp ? "opacity-60" : ""}`}>
            <NotaPreview sale={live} />
          </div>
        </div>
      </Sheet>

      <ReturNotaSheet sale={live} open={bukaRetur} onClose={() => setBukaRetur(false)} />
      <ImagePreviewModal
        open={zoomBukti}
        onClose={() => setZoomBukti(false)}
        src={live.buktiTransfer}
        title="Pratinjau Bukti Transfer"
        alt="Bukti Transfer"
        zClassName="z-[280]"
      />
    </>
  );
};
