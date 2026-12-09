import React, { useMemo, useState } from "react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine } from "recharts";
import { Gamepad2, Store, BarChart3, Layers, Wallet, Loader2, Sparkles, Plus } from "lucide-react";
import FilterComp from "./Filter";
import { PanelKunci } from "./analitik/PanelKunci";
import { dpHangus, gabungNota, isDpTerbuka, PosSale, tanggalPenjualan, terjualDalam, totalDibayar, usePosSales, usePosSalesLunas, waktuPenjualan } from "../lib/posSales";
import { arusKasNota, ringkasPosisiDana } from "../lib/akuntansiUsaha";
import { Bisnis, bisnisOf, isBelanjaStok, metodeOwner, pemasukanRental, pengeluaranAdminRental, periodRange, PriveOwner, SUMBER_PROFIT_LABEL, TransaksiOwner } from "../lib/keuangan";
import type { HistoryItem } from "../lib/types";
import { barisUsahaManual } from "../lib/pemasukanUsaha";
import { persen, rpShort, rupiah, rupiahTanda } from "../lib/format";
import { dariYmd, tanggalHariKerja, toLocalYmd } from "../lib/dateLocal";
import { AKSEN_TILE, Amount, BarRow, Button, Card, ChartTip, EmptyState, Eyebrow, Footnote, Legend, LineItem, LineList, MARK, Notice, notify, Pill, SectionHeader, StatTile, StatusPill, sumbu, useDesktopMac, useTemaGrafik } from "../ui";
import { useLabaUsaha } from "../lib/labaUsaha";
import { HeroArus, KartuBisnis } from "./analitik/HeroArus";
import { TunaiDiLuarRekeningSheet } from "./analitik/TunaiDiLuarRekeningSheet";
import { ItemArusRincian, RincianArusSheet, RincianArusSpec } from "./analitik/RincianArusSheet";
import { CatatPriveSheet } from "./PrivePanel";
import { NotaDetailSheet } from "./AnalitikUsaha";

type Props = {
  mode: string;
  setMode: (v: string) => void;
  month: number;
  setMonth: (v: number) => void;
  rangeStart: string;
  setRangeStart: (v: string) => void;
  rangeEnd: string;
  setRangeEnd: (v: string) => void;
  /** Pembukuan rental yang sudah tersaring periode filter */
  filteredHistory: HistoryItem[];
  /** Pengeluaran & pemasukan owner (rental + usaha) yang sudah tersaring periode filter */
  pengeluaran: TransaksiOwner[];
  pemasukan: TransaksiOwner[];
  /** Prive / Tarik Profit owner yang tersaring periode (eksklusif owner@gmail.com sesuai R2) */
  prive?: PriveOwner[];
  /** True hanya untuk owner@gmail.com */
  canPrive?: boolean;
  /** Semua tujuan prive historis untuk saran cepat */
  riwayatTujuanPrive?: string[];
};

type Hari = { rm: number; rk: number; um: number; uk: number };
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const kunciHari = (t: string) => (/^\d{4}-\d{2}-\d{2}/.test(String(t || "")) ? String(t).slice(0, 10) : toLocalYmd(new Date(t)));
const LABEL_BISNIS: Record<Bisnis, string> = { RENTAL: "Rental", USAHA: "Usaha" };

type TitikGrafik = { label: string; full: string; masuk: number; keluar: number; keluarNeg: number; net: number };

const TipArus: React.FC<any> = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload as TitikGrafik;
  return (
    <ChartTip
      title={p.full}
      rows={[
        { color: MARK.masuk, label: "Masuk", value: rupiah(p.masuk) },
        { color: MARK.keluar, label: "Keluar", value: rupiah(p.keluar) },
      ]}
      footer={{ label: "Selisih", value: rupiahTanda(p.net) }}
    />
  );
};

export default function AnalitikKeseluruhan(props: Props) {
  const { mode, month, rangeStart, rangeEnd, filteredHistory, pengeluaran, pemasukan, prive = [], canPrive = false, riwayatTujuanPrive = [] } = props;
  const tema = useTemaGrafik();
  const mac = useDesktopMac();
  const [openTunaiSheet, setOpenTunaiSheet] = useState(false);
  const [rincianSpec, setRincianSpec] = useState<RincianArusSpec | null>(null);
  const [selectedPos, setSelectedPos] = useState<PosSale | null>(null);
  const [bukaPriveForm, setBukaPriveForm] = useState(false);
  const [editingPrive, setEditingPrive] = useState<PriveOwner | null>(null);
  // Hari kerja berganti -> periode "Bulan Ini" / "7 Hari" ikut bergeser
  const hariKerja = tanggalHariKerja();
  const period = useMemo(() => periodRange(mode, month, rangeStart, rangeEnd), [mode, month, rangeStart, rangeEnd, hariKerja]);
  const { sales, loading: loadingPos, error } = usePosSales(period.from, period.to, 4000);
  // Nota DP yang dilunasi di periode ini (dibuat sebelumnya) — penjualan dihitung saat lunas
  const { sales: lunas, loading: loadingLunas } = usePosSalesLunas(period.from, period.to);
  const loading = loadingPos || loadingLunas;
  // Laba usaha (modal barang terjual, bukan belanja stok) — sumber sama dengan Analitik › Usaha
  const keluarUsaha = useMemo(() => pengeluaran.filter((o) => bisnisOf(o) === "USAHA"), [pengeluaran]);
  const masukUsaha = useMemo(() => pemasukan.filter((o) => bisnisOf(o) === "USAHA"), [pemasukan]);
  const labaUsaha = useLabaUsaha(period.from, period.to, keluarUsaha, masukUsaha);

  const d = useMemo(() => {
    const harian = new Map<string, Hari>();
    const tambah = (tgl: string, k: keyof Hari, v: number) => {
      if (!v) return;
      const key = kunciHari(tgl);
      const x = harian.get(key) || { rm: 0, rk: 0, um: 0, uk: 0 };
      x[k] += v;
      harian.set(key, x);
    };
    const r = { buku: 0, lain: 0, admin: 0, owner: 0 };
    const u = { pos: 0, nota: 0, dpLama: 0, buku: 0, bukuN: 0, dp: 0, dpN: 0, lain: 0, stok: 0, ops: 0 };
    const sumber = new Map<string, { label: string; sub: string; v: number }>();
    const kategori = new Map<string, { label: string; sub: string; v: number }>();
    const masukKe = (key: string, label: string, sub: string, v: number) => {
      const x = sumber.get(key) || { label, sub, v: 0 };
      x.v += v;
      sumber.set(key, x);
    };
    const keluarKe = (key: string, label: string, sub: string, v: number) => {
      const x = kategori.get(key) || { label, sub, v: 0 };
      x.v += v;
      kategori.set(key, x);
    };

    // RENTAL — pembukuan harian (aturan sama dengan Analitik Rental)
    filteredHistory.forEach((h) => {
      const v = pemasukanRental(h);
      r.buku += v;
      tambah(h.tanggal, "rm", v);
      // Rincian Pemasukan Usaha (input admin) = pemasukan USAHA; baris dari nota POS dihitung lewat POS
      barisUsahaManual(h).forEach((x) => {
        u.buku += x.harga;
        u.bukuN++;
        tambah(h.tanggal, "um", x.harga);
      });
      pengeluaranAdminRental(h).forEach((x) => {
        r.admin += x.harga;
        tambah(h.tanggal, "rk", x.harga);
        keluarKe("RENTAL|admin", "Operasional harian (admin)", "Rental", x.harga);
      });
    });
    if (r.buku) masukKe("RENTAL|buku", "Pembukuan harian rental", "Rental", r.buku);

    // USAHA — nota POS lunas (nota DP dihitung saat pelunasan), per hari kerja (hanya uang nyata)
    const posTerjual = gabungNota(sales, lunas).filter((s) => terjualDalam(s, period.from, period.to));
    posTerjual.forEach((s) => {
      const kas = arusKasNota(s);
      const day = tanggalPenjualan(s);
      if (kas.kasMasuk > 0) {
        u.pos += kas.kasMasuk;
        tambah(day, "um", kas.kasMasuk);
      }
      if (kas.dpSudahDiSaldo > 0) u.dpLama += kas.dpSudahDiSaldo;
      u.nota++;
      // Hanya catat uang keluar bila nilai tukar tambah melebihi total belanja sehingga URBAN menambah tunai ke pembeli
      if (kas.kasKeluar > 0) {
        u.stok += kas.kasKeluar;
        tambah(day, "uk", kas.kasKeluar);
        keluarKe("USAHA|Selisih tukar tambah", "Selisih tukar tambah (kas keluar)", LABEL_BISNIS.USAHA, kas.kasKeluar);
      }
    });
    if (u.pos) {
      const sub = `Usaha · ${u.nota} nota${u.dpLama > 0 ? ` · −${rpShort(u.dpLama)} DP lama` : ""}`;
      masukKe("USAHA|pos", "Penjualan POS", sub, u.pos);
    }
    // DP yang sudah diterima: masih berjalan (belum lunas) atau hangus (pembeli batal)
    const posDibuat = sales.filter((s) => s.ts >= period.from && s.ts <= period.to);
    posDibuat.forEach((s) => {
      const v = isDpTerbuka(s) ? totalDibayar(s) : dpHangus(s);
      if (!v) return;
      u.dp += v;
      u.dpN++;
      tambah(tanggalHariKerja(s.ts), "um", v);
    });
    if (u.dp) masukKe("USAHA|dp", "DP pembeli", `Usaha · ${u.dpN} nota belum lunas / hangus`, u.dp);
    if (u.buku) masukKe("USAHA|buku", "Rincian pemasukan usaha", `Usaha · ${u.bukuN} input pembukuan`, u.buku);

    // Transaksi owner (Lainnya › Transaksi)
    pemasukan.forEach((o) => {
      const b = bisnisOf(o);
      if (b === "RENTAL") { r.lain += o.harga; tambah(o.tanggal, "rm", o.harga); }
      else { u.lain += o.harga; tambah(o.tanggal, "um", o.harga); }
      const kat = o.kategori || "Pemasukan lain";
      masukKe(`${b}|${kat}`, kat, LABEL_BISNIS[b], o.harga);
    });
    pengeluaran.forEach((o) => {
      const b = bisnisOf(o);
      if (b === "RENTAL") { r.owner += o.harga; tambah(o.tanggal, "rk", o.harga); }
      else {
        if (isBelanjaStok(o)) u.stok += o.harga;
        else u.ops += o.harga;
        tambah(o.tanggal, "uk", o.harga);
      }
      const kat = b === "USAHA" && isBelanjaStok(o) ? "Belanja stok jualan" : o.kategori || "Lainnya";
      keluarKe(`${b}|${kat}`, kat, LABEL_BISNIS[b], o.harga);
    });

    const rental = { masuk: r.buku + r.lain, keluar: r.admin + r.owner };
    const usaha = { masuk: u.pos + u.buku + u.dp + u.lain, keluar: u.stok + u.ops };
    const masuk = rental.masuk + usaha.masuk;
    const keluar = rental.keluar + usaha.keluar;
    const net = masuk - keluar;
    const posisi = ringkasPosisiDana({
      netTotal: net,
      filteredHistory,
      posTerjual,
      posDibuat,
      pemasukanOwner: pemasukan,
      pengeluaranOwner: pengeluaran,
      priveOwner: canPrive ? prive : [],
    });
    return {
      harian, r, u, rental, usaha, masuk, keluar, net, posisi, posTerjual, posDibuat,
      sumber: Array.from(sumber.values()).sort((a, b) => b.v - a.v),
      kategori: Array.from(kategori.values()).sort((a, b) => b.v - a.v),
    };
  }, [filteredHistory, pemasukan, pengeluaran, prive, canPrive, sales, lunas, period.from, period.to]);

  // Grafik arus uang: harian (<= 62 hari) atau bulanan
  const grafik = useMemo(() => {
    const keys = Array.from(d.harian.keys()).sort();
    const akhir = tanggalHariKerja(Math.min(period.to, Date.now()));
    const a = dariYmd(period.dari || keys[0] || akhir)!;
    const b = dariYmd(akhir)!;
    const days = Math.round((b.getTime() - a.getTime()) / 86400000) + 1;
    const titik = (label: string, full: string, x?: Hari): TitikGrafik => {
      const masuk = (x?.rm || 0) + (x?.um || 0);
      const keluar = (x?.rk || 0) + (x?.uk || 0);
      return { label, full, masuk, keluar, keluarNeg: -keluar, net: masuk - keluar };
    };
    if (days <= 62) {
      const out: TitikGrafik[] = [];
      const c = new Date(a);
      for (let i = 0; i < days; i++) {
        out.push(titik(String(c.getDate()), c.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" }), d.harian.get(toLocalYmd(c))));
        c.setDate(c.getDate() + 1);
      }
      return { per: "hari" as const, data: out };
    }
    const bulan = new Map<string, Hari>();
    d.harian.forEach((v, k) => {
      const mk = k.slice(0, 7);
      const x = bulan.get(mk) || { rm: 0, rk: 0, um: 0, uk: 0 };
      x.rm += v.rm; x.rk += v.rk; x.um += v.um; x.uk += v.uk;
      bulan.set(mk, x);
    });
    const data = Array.from(bulan.entries())
      .sort(([x], [y]) => x.localeCompare(y))
      .map(([k, v]) => {
        const [y, m] = k.split("-").map(Number);
        return titik(BULAN[m - 1].slice(0, 3), `${BULAN[m - 1]} ${y}`, v);
      });
    return { per: "bulan" as const, data };
  }, [d.harian, period.dari, period.to]);

  const hariSurplus = grafik.data.filter((x) => x.net > 0).length;
  const hariMinus = grafik.data.filter((x) => x.net < 0).length;
  const kosong = !loading && d.masuk === 0 && d.keluar === 0;
  const labaRental = d.rental.masuk - d.rental.keluar;
  const memuatLaba = loading || labaUsaha.loading;
  const labaTotal = labaRental + labaUsaha.bersih;
  const priveMelebihiLaba = canPrive && !memuatLaba && d.posisi.priveTotal > 0 && d.posisi.priveTotal > labaTotal;

  // ===== Builder Drill-Down Universal Keseluruhan =====
  const itemsRentalMasuk = (): ItemArusRincian[] => {
    const out: ItemArusRincian[] = [];
    filteredHistory.forEach((h) => {
      const v = pemasukanRental(h);
      if (v > 0) {
        out.push({
          id: `rb:${h.id || h.tanggal}`,
          tanggal: h.tanggal,
          judul: `Pembukuan harian · ${h.hari || h.tanggal}`,
          sub: `Harian ${rpShort(h.totalHarian || 0)} · Sewa ${rpShort(h.totalSewa || 0)} · Jajan ${rpShort(h.totalJajanan || 0)}`,
          kategori: "Pembukuan harian rental",
          nominal: v,
          arah: "masuk",
          badge: "Rental",
          onRowClick: () => window.dispatchEvent(new CustomEvent("urban:buka-riwayat-pembukuan")),
        });
      }
    });
    pemasukan.filter((o) => bisnisOf(o) === "RENTAL").forEach((o) => {
      out.push({
        id: `rin:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Pemasukan rental",
        sub: o.kategori || "Pemasukan lain",
        kategori: o.kategori || "Pemasukan lain",
        nominal: o.harga,
        arah: "masuk",
        metode: metodeOwner(o),
        badge: "Rental · Owner",
      });
    });
    return out;
  };

  const itemsRentalKeluar = (): ItemArusRincian[] => {
    const out: ItemArusRincian[] = [];
    filteredHistory.forEach((h) => {
      pengeluaranAdminRental(h).forEach((x, idx) => {
        out.push({
          id: `ra:${h.id || h.tanggal}:${idx}`,
          tanggal: x.tanggal,
          judul: x.nama,
          sub: "Pembukuan harian admin",
          kategori: "Operasional harian (admin)",
          nominal: x.harga,
          arah: "keluar",
          badge: "Admin",
        });
      });
    });
    pengeluaran.filter((o) => bisnisOf(o) === "RENTAL").forEach((o) => {
      out.push({
        id: `ro:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Pengeluaran rental",
        sub: o.kategori || "Lainnya",
        kategori: o.kategori || "Lainnya",
        nominal: o.harga,
        arah: "keluar",
        metode: metodeOwner(o),
        badge: "Rental · Owner",
      });
    });
    return out;
  };

  const itemsUsahaMasuk = (): ItemArusRincian[] => {
    const out: ItemArusRincian[] = [];
    d.posTerjual.forEach((s) => {
      const kas = arusKasNota(s);
      if (kas.kasMasuk > 0) {
        out.push({
          id: `upos:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: `${(s.items || []).reduce((a, i) => a + i.qty, 0)} barang`,
          kategori: "Penjualan POS",
          nominal: kas.kasMasuk,
          arah: "masuk",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "POS",
          posSale: s,
        });
      }
    });
    filteredHistory.forEach((h) => {
      barisUsahaManual(h).forEach((x, idx) => {
        out.push({
          id: `uman:${h.tanggal}:${idx}`,
          tanggal: h.tanggal,
          judul: x.ket || x.tipe || x.kategori || "Rincian usaha",
          sub: x.kategori,
          kategori: "Rincian pemasukan usaha",
          nominal: x.harga,
          arah: "masuk",
          metode: x.metode === "TRANSFER" ? "TRANSFER" : "CASH",
          badge: "Pembukuan",
        });
      });
    });
    d.posDibuat.forEach((s) => {
      const v = isDpTerbuka(s) ? totalDibayar(s) : dpHangus(s);
      if (v > 0) {
        out.push({
          id: `udp:${s.id || s.noNota}`,
          tanggal: tanggalHariKerja(s.ts),
          timestamp: s.ts,
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: isDpTerbuka(s) ? "DP berjalan (belum lunas)" : "DP hangus (batal pembeli)",
          kategori: "DP pembeli",
          nominal: v,
          arah: "masuk",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "DP",
          posSale: s,
        });
      }
    });
    masukUsaha.forEach((o) => {
      out.push({
        id: `uin:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Pemasukan lain usaha",
        sub: o.kategori || "Pemasukan lain",
        kategori: o.kategori || "Pemasukan lain",
        nominal: o.harga,
        arah: "masuk",
        metode: metodeOwner(o),
        badge: "Usaha · Owner",
      });
    });
    return out;
  };

  const itemsUsahaKeluar = (): ItemArusRincian[] => {
    const out: ItemArusRincian[] = [];
    keluarUsaha.forEach((o) => {
      const stok = isBelanjaStok(o);
      out.push({
        id: `uout:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || (stok ? "Belanja stok" : "Biaya operasional"),
        sub: o.kategori || (stok ? "Stok Jualan" : "Operasional"),
        kategori: stok ? "Belanja stok jualan" : o.kategori || "Lainnya",
        nominal: o.harga,
        arah: "keluar",
        metode: metodeOwner(o),
        badge: stok ? "Stok" : "Usaha · Owner",
      });
    });
    d.posTerjual.forEach((s) => {
      const kas = arusKasNota(s);
      if (kas.kasKeluar > 0) {
        out.push({
          id: `utt:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: "Kas dibayar ke pembeli (tukar tambah)",
          kategori: "Selisih tukar tambah (kas keluar)",
          nominal: kas.kasKeluar,
          arah: "keluar",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "Tukar tambah",
          posSale: s,
        });
      }
    });
    return out;
  };

  const bukaRincianLabaRental = () => {
    const items = [...itemsRentalMasuk(), ...itemsRentalKeluar()];
    setRincianSpec({
      title: "Rincian laba rental",
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount: labaRental,
      totalTone: "auto",
      totalLabel: "Laba bersih rental",
      splitSegments:
        d.rental.masuk + d.rental.keluar > 0
          ? [
              { key: "masuk", label: "Masuk", value: d.rental.masuk, color: MARK.masuk, note: rpShort(d.rental.masuk) },
              { key: "keluar", label: "Keluar", value: d.rental.keluar, color: MARK.keluar, note: rpShort(d.rental.keluar) },
            ]
          : undefined,
      items,
    });
  };

  const bukaRincianLabaUsaha = (fokus?: "penjualan" | "modal" | "biaya" | "lain") => {
    const items: ItemArusRincian[] = [];
    if (!fokus || fokus === "penjualan") {
      labaUsaha.cur.forEach((s) => {
        const h = labaUsaha.hppMap.get(s.id || s.noNota);
        const hppN = h?.hppTotal || 0;
        const labaN = s.total - hppN;
        items.push({
          id: `lu:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: hppN > 0 ? `Modal ${rpShort(hppN)} · Laba ${labaN >= 0 ? "+" : "−"}${rpShort(Math.abs(labaN))}` : "Jasa tanpa modal",
          kategori: "Nota POS",
          nominal: fokus === "penjualan" ? s.total : labaN,
          arah: (fokus === "penjualan" ? s.total : labaN) >= 0 ? "masuk" : "keluar",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "POS",
          posSale: s,
        });
      });
      labaUsaha.manualCur.forEach((r, idx) => {
        items.push({
          id: `lum:${r.tanggal}:${idx}`,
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
    if (fokus === "modal") {
      labaUsaha.cur.forEach((s) => {
        const h = labaUsaha.hppMap.get(s.id || s.noNota);
        if (!h || h.hppTotal <= 0) return;
        items.push({
          id: `lumod:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: `Jual ${rpShort(s.total)} · Laba ${rpShort(s.total - h.hppTotal)}`,
          kategori: "Modal nota POS",
          nominal: h.hppTotal,
          arah: "keluar",
          metode: s.metode === "CASH" ? "CASH" : "TRANSFER",
          badge: "HPP",
          posSale: s,
        });
      });
    }
    if (!fokus || fokus === "biaya") {
      keluarUsaha.filter((o) => !isBelanjaStok(o)).forEach((o) => {
        items.push({
          id: `lub:${o.id}`,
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
    }
    if (!fokus || fokus === "lain") {
      masukUsaha.forEach((o) => {
        items.push({
          id: `lul:${o.id}`,
          tanggal: o.tanggal,
          timestamp: o.timestamp,
          judul: o.nama || o.kategori || "Pemasukan lain usaha",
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
      !fokus && labaUsaha.terhitung > 0
        ? [
            { key: "modal", label: "Modal", value: labaUsaha.hpp, color: tema.modal, note: persen((labaUsaha.hpp / labaUsaha.terhitung) * 100) },
            { key: "biaya", label: "Biaya", value: labaUsaha.operasional, color: MARK.keluar, note: persen((labaUsaha.operasional / labaUsaha.terhitung) * 100) },
            { key: "laba", label: "Laba", value: Math.max(0, labaUsaha.bersih), color: MARK.masuk, note: persen((Math.max(0, labaUsaha.bersih) / labaUsaha.terhitung) * 100) },
          ]
        : undefined;
    setRincianSpec({
      title:
        fokus === "penjualan"
          ? "Penjualan usaha"
          : fokus === "modal"
          ? "Modal barang terjual (HPP)"
          : fokus === "biaya"
          ? "Biaya operasional usaha"
          : fokus === "lain"
          ? "Pemasukan lain usaha"
          : "Rincian laba usaha",
      subtitle: `${period.label} · ${items.length} transaksi & nota`,
      totalAmount:
        fokus === "penjualan"
          ? labaUsaha.terhitung
          : fokus === "modal"
          ? labaUsaha.hpp
          : fokus === "biaya"
          ? labaUsaha.operasional
          : fokus === "lain"
          ? labaUsaha.lain
          : labaUsaha.bersih,
      totalTone: fokus === "modal" || fokus === "biaya" ? "negative" : fokus === "penjualan" || fokus === "lain" ? "positive" : "auto",
      totalLabel:
        fokus === "penjualan"
          ? "Penjualan terhitung"
          : fokus === "modal"
          ? "Total modal barang terjual"
          : fokus === "biaya"
          ? "Total biaya operasional"
          : fokus === "lain"
          ? "Total pemasukan lain"
          : "Laba bersih usaha",
      splitSegments,
      items,
    });
  };

  const bukaRincianSemuaMasuk = (initialCategory?: string | null) => {
    const items = [...itemsRentalMasuk(), ...itemsUsahaMasuk()];
    setRincianSpec({
      title: initialCategory || "Rincian uang masuk",
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount: d.masuk,
      totalTone: "positive",
      totalLabel: "Total uang masuk (Rental + Usaha)",
      initialCategory: initialCategory ?? null,
      items,
      emptyLabel: "Belum ada uang masuk pada periode ini.",
    });
  };

  const bukaRincianSemuaKeluar = (initialCategory?: string | null) => {
    const items = [...itemsRentalKeluar(), ...itemsUsahaKeluar()];
    setRincianSpec({
      title: initialCategory || "Rincian uang keluar",
      subtitle: `${period.label} · ${items.length} transaksi`,
      totalAmount: d.keluar,
      totalTone: "negative",
      totalLabel: "Total uang keluar bisnis (di luar Prive)",
      initialCategory: initialCategory ?? null,
      items,
      emptyLabel: "Belum ada uang keluar pada periode ini.",
    });
  };

  const bukaRincianSaldoOperasional = () => {
    const masukItems = [...itemsRentalMasuk(), ...itemsUsahaMasuk()].map((x) => ({ ...x, kategori: x.badge?.startsWith("Rental") ? "Masuk Rental" : "Masuk Usaha" }));
    const keluarItems = [...itemsRentalKeluar(), ...itemsUsahaKeluar()].map((x) => ({ ...x, kategori: x.badge?.startsWith("Rental") ? "Keluar Rental" : "Keluar Usaha" }));
    const items = [...masukItems, ...keluarItems];
    setRincianSpec({
      title: "Saldo operasional periode",
      subtitle: `${period.label} · ${items.length} transaksi (sebelum Prive)`,
      totalAmount: d.posisi.saldoOperasional,
      totalTone: "auto",
      totalLabel: "Uang masuk − keluar bisnis murni",
      splitSegments: [
        { key: "in", label: "Uang masuk", value: d.masuk, color: MARK.masuk, note: rupiah(d.masuk) },
        { key: "out", label: "Uang keluar", value: d.keluar, color: MARK.keluar, note: rupiah(d.keluar) },
      ],
      items,
      emptyLabel: "Belum ada transaksi operasional pada periode ini.",
    });
  };

  const bukaRincianPrive = () => {
    const items: ItemArusRincian[] = d.posisi.itemPrive.map((p) => ({
      id: `prive:${p.id || p.timestamp}`,
      tanggal: p.tanggal,
      timestamp: p.timestamp,
      judul: p.tujuan,
      sub: `${SUMBER_PROFIT_LABEL[p.sumberProfit]}${p.catatan ? ` · ${p.catatan}` : ""}`,
      kategori: p.metode === "TRANSFER" ? "Rekening (TF)" : "Kas Tunai",
      nominal: p.nominal,
      arah: "prive",
      metode: p.metode,
      badge: "Prive",
      onRowClick: () => {
        const asli = prive.find((x) => x.id === p.id);
        if (asli) {
          setRincianSpec(null);
          setEditingPrive(asli);
          setBukaPriveForm(true);
        }
      },
    }));
    setRincianSpec({
      title: "Prive / Tarik profit owner",
      subtitle: `${period.label} · ${items.length} penarikan`,
      totalAmount: d.posisi.priveTotal,
      totalTone: "neutral",
      totalLabel: "Total ditarik periode ini (tidak masuk pengeluaran)",
      splitSegments:
        d.posisi.priveTotal > 0
          ? [
              { key: "tf", label: "Rekening (TF)", value: d.posisi.priveTransfer, color: MARK.transfer, note: rpShort(d.posisi.priveTransfer) },
              { key: "cash", label: "Kas Tunai", value: d.posisi.priveCash, color: MARK.tunai, note: rpShort(d.posisi.priveCash) },
            ]
          : undefined,
      items,
      emptyLabel: "Belum ada penarikan profit (Prive) di periode ini.",
      hint: "Ketuk salah satu penarikan untuk mengubah atau menghapus. Prive hanya memotong Posisi Dana — tidak menyentuh Pengeluaran & Laba Bersih.",
      extraAction: canPrive
        ? {
            label: "Catat tarik profit",
            onClick: () => {
              setRincianSpec(null);
              setEditingPrive(null);
              setBukaPriveForm(true);
            },
          }
        : undefined,
    });
  };

  const bukaRincianRekening = () => {
    const items: ItemArusRincian[] = [];
    // Transfer masuk dari POS
    d.posTerjual.forEach((s) => {
      const kas = arusKasNota(s);
      if (kas.transfer > 0) {
        items.push({
          id: `rek-pos:${s.id || s.noNota}`,
          tanggal: tanggalPenjualan(s),
          timestamp: waktuPenjualan(s),
          judul: `${s.noNota} · ${s.pembeli || "Pelanggan"}`,
          sub: "Pembayaran Transfer / QRIS",
          kategori: "POS Transfer",
          nominal: kas.transfer,
          arah: "masuk",
          metode: "TRANSFER",
          badge: "POS",
          posSale: s,
        });
      }
    });
    // Setoran harian yang sudah di-TF
    d.posisi.itemSetoranSudah.forEach((s, idx) => {
      items.push({
        id: `rek-set:${s.historyId}:${idx}`,
        tanggal: s.tanggal,
        judul: s.ket || "Setoran harian (sudah TF)",
        sub: "Setoran kas harian masuk rekening",
        kategori: "Setoran TF",
        nominal: s.nominal,
        arah: "masuk",
        metode: "TRANSFER",
        badge: "Setoran",
      });
    });
    // Pemasukan owner bertanda Transfer
    pemasukan.filter((o) => metodeOwner(o) === "TRANSFER").forEach((o) => {
      items.push({
        id: `rek-in:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Pemasukan owner",
        sub: o.kategori || "Lainnya",
        kategori: "Pemasukan owner TF",
        nominal: o.harga,
        arah: "masuk",
        metode: "TRANSFER",
        badge: "Owner",
      });
    });
    // Pengeluaran owner bertanda Transfer
    pengeluaran.filter((o) => metodeOwner(o) === "TRANSFER").forEach((o) => {
      items.push({
        id: `rek-out:${o.id}`,
        tanggal: o.tanggal,
        timestamp: o.timestamp,
        judul: o.nama || o.kategori || "Pengeluaran owner",
        sub: o.kategori || "Lainnya",
        kategori: "Pengeluaran owner TF",
        nominal: o.harga,
        arah: "keluar",
        metode: "TRANSFER",
        badge: "Owner",
      });
    });
    // Prive owner metode Transfer
    d.posisi.itemPrive
      .filter((p) => p.metode === "TRANSFER")
      .forEach((p) => {
        items.push({
          id: `rek-prv:${p.id || p.timestamp}`,
          tanggal: p.tanggal,
          timestamp: p.timestamp,
          judul: p.tujuan,
          sub: p.catatan || "Tarik profit dari rekening",
          kategori: "Prive Transfer",
          nominal: p.nominal,
          arah: "prive",
          metode: "TRANSFER",
          badge: "Prive",
        });
      });

    setRincianSpec({
      title: "Perkiraan di rekening",
      subtitle: `${period.label} · arus transfer & setoran TF`,
      totalAmount: d.posisi.estimasiRekening,
      totalTone: "auto",
      totalLabel: "Perkiraan saldo rekening periode",
      items,
      hint: `Rumus posisi dana: Saldo operasional (${rupiah(d.posisi.saldoOperasional)})${
        d.posisi.priveTotal > 0 ? ` − Prive (${rupiah(d.posisi.priveTotal)})` : ""
      } − Tunai luar (${rupiah(d.posisi.tunaiDiLuarRekening)}) = ${rupiah(d.posisi.estimasiRekening)}.`,
    });
  };

  return (
    <div className="space-y-3">
      <FilterComp
        mode={props.mode} setMode={props.setMode} month={props.month} setMonth={props.setMonth}
        rangeStart={props.rangeStart} setRangeStart={props.setRangeStart} rangeEnd={props.rangeEnd} setRangeEnd={props.setRangeEnd}
      />

      {error && <Notice tone="negative">Gagal memuat transaksi POS: {error}</Notice>}

      {/* LABA BERSIH & ARUS UANG — desktop: panel kanan (angka kunci) */}
      <PanelKunci>
        {(panel) => {
          const isiLaba = (
            <>
              <div className="flex items-center justify-between gap-2">
                <Eyebrow icon={<Sparkles />}>Laba bersih · {period.label}</Eyebrow>
                {!memuatLaba && labaTotal !== 0 && <StatusPill net={labaTotal} />}
              </div>
              <div className="mt-2 min-h-[40px]">
                {memuatLaba ? <Loader2 className="h-8 w-8 animate-spin text-label-3" aria-label="Memuat" /> : <Amount value={labaTotal} signed tone="auto" size="display" fitAt={15} />}
              </div>
              <p className="mt-1 text-footnote text-label-2">Laba rental + laba usaha. Belanja stok tidak dihitung biaya; yang dihitung modal barang yang sudah terjual.</p>
              <div className="mt-4 grid grid-cols-2 gap-2">
                <StatTile
                  label="Laba rental"
                  dot={MARK.transfer}
                  value={<Amount value={labaRental} signed tone="auto" size="headline" fitAt={13} />}
                  sub={`Masuk ${rpShort(d.rental.masuk)} − keluar ${rpShort(d.rental.keluar)}`}
                  onClick={bukaRincianLabaRental}
                  ariaLabel="Lihat rincian laba rental"
                />
                <StatTile
                  label="Laba usaha"
                  dot={MARK.tunai}
                  value={memuatLaba ? <span className="text-headline text-label-3">…</span> : <Amount value={labaUsaha.bersih} signed tone="auto" size="headline" fitAt={13} />}
                  sub={memuatLaba ? "Menghitung modal…" : `Kotor ${rpShort(labaUsaha.kotor)} − biaya ${rpShort(labaUsaha.operasional)}${labaUsaha.lain ? ` + lain ${rpShort(labaUsaha.lain)}` : ""}`}
                  onClick={!memuatLaba ? () => bukaRincianLabaUsaha() : undefined}
                  ariaLabel="Lihat rincian laba usaha"
                />
              </div>
              {!memuatLaba && labaUsaha.terhitung > 0 && (
                <LineList className="mt-3 border-t border-sep">
                  <LineItem label="Penjualan usaha" note="POS + rincian pembukuan" value={rupiah(labaUsaha.terhitung)} onClick={() => bukaRincianLabaUsaha("penjualan")} />
                  <LineItem label="Modal barang terjual" value={`−${rupiah(labaUsaha.hpp)}`} onClick={labaUsaha.hpp > 0 ? () => bukaRincianLabaUsaha("modal") : undefined} />
                  <LineItem label="Biaya operasional usaha" value={`−${rupiah(labaUsaha.operasional)}`} muted={!labaUsaha.operasional} onClick={labaUsaha.operasional > 0 ? () => bukaRincianLabaUsaha("biaya") : undefined} />
                  {labaUsaha.lain > 0 && <LineItem label="Pemasukan lain usaha" value={`+${rupiah(labaUsaha.lain)}`} onClick={() => bukaRincianLabaUsaha("lain")} />}
                </LineList>
              )}
            </>
          );
          const arus = (
            <HeroArus
              bare={panel}
              eyebrow={`Arus uang · ${period.label}`}
              eyebrowIcon={<Layers />}
              net={d.net}
              masuk={d.masuk}
              keluar={d.keluar}
              loading={loading}
              onMasuk={() => bukaRincianSemuaMasuk()}
              onKeluar={() => bukaRincianSemuaKeluar()}
              kalimat={loading ? undefined : d.u.stok > 0 ? `Uang masuk − uang keluar, termasuk belanja stok ${rpShort(d.u.stok)} yang jadi barang di toko.` : undefined}
              rasio
            />
          );
          return panel ? (
            <>
              <div>{isiLaba}</div>
              {arus}
            </>
          ) : (
            <>
              <Card>{isiLaba}</Card>
              {/* ARUS UANG (uang nyata masuk − keluar, termasuk belanja stok) */}
              <SectionHeader title="Arus uang" />
              {arus}
            </>
          );
        }}
      </PanelKunci>

      {/* PER MODEL USAHA */}
      <SectionHeader title="Arus per usaha" />
      <div className="grid gap-3 sm:grid-cols-2">
        <KartuBisnis
          judul="Rental"
          sub="Pembukuan harian & owner"
          icon={<Gamepad2 />}
          iconColor="blue"
          masuk={d.rental.masuk}
          keluar={d.rental.keluar}
          onHeaderClick={bukaRincianLabaRental}
          rows={[
            { jenis: "masuk", label: "Pembukuan harian", v: d.r.buku, onClick: d.r.buku > 0 ? () => bukaRincianSemuaMasuk("Pembukuan harian rental") : undefined },
            {
              jenis: "masuk",
              label: "Pemasukan lain",
              v: d.r.lain,
              onClick:
                d.r.lain > 0
                  ? () => {
                      const items = itemsRentalMasuk().filter((x) => x.badge === "Rental · Owner");
                      setRincianSpec({ title: "Pemasukan lain rental", subtitle: `${period.label} · ${items.length} transaksi`, totalAmount: d.r.lain, totalTone: "positive", items });
                    }
                  : undefined,
            },
            { jenis: "keluar", label: "Pengeluaran admin", v: d.r.admin, onClick: d.r.admin > 0 ? () => bukaRincianSemuaKeluar("Operasional harian (admin)") : undefined },
            {
              jenis: "keluar",
              label: "Pengeluaran owner",
              v: d.r.owner,
              onClick:
                d.r.owner > 0
                  ? () => {
                      const items = itemsRentalKeluar().filter((x) => x.badge === "Rental · Owner");
                      setRincianSpec({ title: "Pengeluaran owner rental", subtitle: `${period.label} · ${items.length} transaksi`, totalAmount: d.r.owner, totalTone: "negative", items });
                    }
                  : undefined,
            },
          ]}
        />
        <KartuBisnis
          judul="Usaha"
          sub="POS, jasa & stok jualan"
          icon={<Store />}
          iconColor="orange"
          loading={loading}
          masuk={d.usaha.masuk}
          keluar={d.usaha.keluar}
          onHeaderClick={() => {
            const items = [...itemsUsahaMasuk(), ...itemsUsahaKeluar()];
            setRincianSpec({ title: "Arus kas usaha", subtitle: `${period.label} · ${items.length} transaksi`, totalAmount: d.usaha.masuk - d.usaha.keluar, totalTone: "auto", items });
          }}
          rows={[
            {
              jenis: "masuk",
              label: "Penjualan POS",
              note: d.u.dpLama > 0 ? `${d.u.nota} nota · −${rupiah(d.u.dpLama)} DP lama` : `${d.u.nota} nota`,
              v: d.u.pos,
              onClick: d.u.pos > 0 ? () => bukaRincianSemuaMasuk("Penjualan POS") : undefined,
            },
            { jenis: "masuk", label: "Rincian pembukuan", note: `${d.u.bukuN} input`, v: d.u.buku, onClick: d.u.buku > 0 ? () => bukaRincianSemuaMasuk("Rincian pemasukan usaha") : undefined },
            ...(d.u.dp ? [{ jenis: "masuk" as const, label: "DP pembeli", note: `${d.u.dpN} nota`, v: d.u.dp, onClick: () => bukaRincianSemuaMasuk("DP pembeli") }] : []),
            {
              jenis: "masuk",
              label: "Pemasukan lain",
              v: d.u.lain,
              onClick:
                d.u.lain > 0
                  ? () => {
                      const items = itemsUsahaMasuk().filter((x) => x.badge === "Usaha · Owner");
                      setRincianSpec({ title: "Pemasukan lain usaha", subtitle: `${period.label} · ${items.length} transaksi`, totalAmount: d.u.lain, totalTone: "positive", items });
                    }
                  : undefined,
            },
            { jenis: "keluar", label: "Belanja stok", v: d.u.stok, onClick: d.u.stok > 0 ? () => bukaRincianSemuaKeluar("Belanja stok jualan") : undefined },
            {
              jenis: "keluar",
              label: "Biaya operasional",
              v: d.u.ops,
              onClick: d.u.ops > 0 ? () => bukaRincianLabaUsaha("biaya") : undefined,
            },
          ]}
        />
      </div>

      {kosong ? (
        <EmptyState icon={<BarChart3 />} title="Belum ada transaksi di periode ini">
          Pembukuan rental, nota POS, dan transaksi di Lainnya › Transaksi otomatis terhitung di sini.
        </EmptyState>
      ) : (
        <>
          {/* Posisi dana: Saldo operasional -> Prive Owner (Apple System Indigo) -> Rekening vs Tunai */}
          <SectionHeader title="Posisi dana" />
          <Card
            title="Posisi dana URBAN"
            subtitle={canPrive ? "Saldo operasional dikurangi Prive Owner — Rekening & Tunai cocok nyata tanpa masuk Pengeluaran" : "Saldo rekening & tunai di luar rekening"}
            icon={<Wallet />}
            iconColor="teal"
            accessory={
              canPrive ? (
                <Button
                  variant="filled"
                  size="sm"
                  icon={<Plus />}
                  onClick={() => {
                    setEditingPrive(null);
                    setBukaPriveForm(true);
                  }}
                >
                  Tarik profit
                </Button>
              ) : undefined
            }
          >
            {/* 3 kartu sejajar 100% sama ukuran (hanya untuk Owner R2) */}
            {canPrive && (
              <div className="mb-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3 sm:items-stretch">
                <StatTile
                  className="h-full"
                  label="Saldo operasional periode"
                  value={<Amount value={d.posisi.saldoOperasional} signed tone="neutral" size="title3" fitAt={14} />}
                  sub="Masuk − Keluar bisnis murni"
                  onClick={bukaRincianSaldoOperasional}
                  ariaLabel="Lihat rincian arus kas operasional periode"
                />
                <StatTile
                  className="h-full"
                  accent={priveMelebihiLaba ? "orange" : "indigo"}
                  label="Prive / Tarik profit owner"
                  value={
                    <span className="text-title3 font-bold tabular-nums text-label">
                      {d.posisi.priveTotal > 0 ? `−${rupiah(d.posisi.priveTotal)}` : rupiah(0)}
                    </span>
                  }
                  sub={
                    d.posisi.itemPrive.length > 0
                      ? `${d.posisi.itemPrive.length} penarikan · TF ${rpShort(d.posisi.priveTransfer)} · Tunai ${rpShort(d.posisi.priveCash)}`
                      : "Belum ada penarikan periode ini"
                  }
                  onClick={bukaRincianPrive}
                  ariaLabel="Lihat rincian Prive / Tarik profit owner"
                />
                <StatTile
                  className="h-full"
                  label="Sisa dana di URBAN"
                  value={<Amount value={d.posisi.totalSaldo} signed tone="auto" size="title3" fitAt={14} />}
                  sub="Rekening + Tunai di luar rekening"
                  onClick={bukaRincianRekening}
                  ariaLabel="Lihat rincian sisa dana di rekening & kas URBAN"
                />
              </div>
            )}

            <div className="grid gap-2.5 sm:grid-cols-2 sm:items-stretch">
              <StatTile
                className="h-full"
                accent="blue"
                dot={MARK.transfer}
                label="Perkiraan di rekening"
                value={<Amount value={d.posisi.estimasiRekening} signed tone="auto" size="title2" />}
                sub={
                  d.posisi.priveTransfer > 0
                    ? `Termasuk −Prive TF ${rpShort(d.posisi.priveTransfer)} · ketuk rincian`
                    : "Ketuk untuk rincian transfer & setoran TF"
                }
                onClick={bukaRincianRekening}
                ariaLabel="Lihat rincian perkiraan saldo di rekening"
              />
              <StatTile
                className="h-full"
                accent={d.posisi.tunaiDiLuarRekening === 0 ? undefined : "orange"}
                dot={MARK.tunai}
                label="Tunai di luar rekening"
                value={
                  <Amount
                    value={d.posisi.tunaiDiLuarRekening}
                    tone={d.posisi.tunaiDiLuarRekening === 0 ? "neutral" : "warning"}
                    size="title2"
                  />
                }
                sub={
                  d.posisi.priveCash > 0
                    ? `Termasuk −Prive tunai ${rpShort(d.posisi.priveCash)} · ketuk rincian`
                    : d.posisi.itemPos.length + d.posisi.itemSetoran.length + d.posisi.itemSetoranSudah.length + d.posisi.itemOwner.length > 0
                    ? "Ketuk untuk rincian nota & centang TF"
                    : "Belum ada nota/setoran tunai tertahan"
                }
                onClick={() => setOpenTunaiSheet(true)}
                ariaLabel="Lihat rincian tunai di luar rekening dan tandai sudah TF"
              />
            </div>

            <LineList className="mt-3 border-t border-sep">
              <LineItem
                dot={MARK.masuk}
                label="Saldo operasional periode ini"
                note="Gabungan uang masuk − keluar bisnis (sebelum Prive) · Ketuk rincian"
                value={<Amount value={d.posisi.saldoOperasional} signed tone="auto" />}
                onClick={bukaRincianSaldoOperasional}
              />
              {canPrive && (
                <LineItem
                  dot={AKSEN_TILE.indigo.bar}
                  label="Dikurangi Prive / Tarik profit owner"
                  note={
                    d.posisi.itemPrive.length > 0
                      ? `${d.posisi.itemPrive.length} penarikan (TF ${rupiah(d.posisi.priveTransfer)} · Tunai ${rupiah(d.posisi.priveCash)}) · Ketuk rincian`
                      : "Belum ada tarik profit · Ketuk untuk catat"
                  }
                  value={
                    <span className="font-semibold tabular-nums text-label">
                      {d.posisi.priveTotal > 0 ? `−${rupiah(d.posisi.priveTotal)}` : rupiah(0)}
                    </span>
                  }
                  muted={d.posisi.priveTotal === 0}
                  onClick={bukaRincianPrive}
                />
              )}
              <LineItem
                dot={MARK.tunai}
                label="Dikurangi tunai di luar rekening"
                note={`POS tunai ${rupiah(d.posisi.posTunaiDiLuarSetoran)} · Setoran belum TF ${rupiah(d.posisi.setoranBelumAktif)}${
                  d.posisi.ownerTunaiNet !== 0 ? ` · Owner tunai ${rupiahTanda(d.posisi.ownerTunaiNet)}` : ""
                }${d.posisi.priveCash > 0 ? ` · Prive tunai −${rupiah(d.posisi.priveCash)}` : ""} · Ketuk rincian`}
                value={
                  <Amount
                    value={-d.posisi.tunaiDiLuarRekening}
                    tone={d.posisi.tunaiDiLuarRekening === 0 ? "neutral" : "warning"}
                  />
                }
                muted={d.posisi.tunaiDiLuarRekening === 0}
                onClick={() => setOpenTunaiSheet(true)}
              />
              <LineItem
                dot={MARK.transfer}
                label="Perkiraan di rekening"
                note={canPrive && d.posisi.priveTotal > 0 ? "Sisa dana di URBAN − Tunai di luar rekening" : "Saldo bersih − Tunai di luar rekening"}
                total
                value={<Amount value={d.posisi.estimasiRekening} signed tone="auto" size="subhead" className="font-bold" />}
                onClick={bukaRincianRekening}
              />
            </LineList>

            {d.posisi.setoranBelumHistoris > 0 && (
              <p className="mt-2.5 text-caption text-label-2">
                {rupiah(d.posisi.setoranBelumHistoris)} setoran bertanda Belum TF sebelum kalibrasi Modal Usaha ({d.posisi.modalAnchorTanggal}) tidak dikurangkan lagi agar selaras dengan saldo rekening saat kalibrasi.
              </p>
            )}
          </Card>

          {/* Grafik arus uang */}
          <SectionHeader title="Grafik arus uang" />
          <Card
            title={grafik.per === "hari" ? "Per hari" : "Per bulan"}
            accessory={<Legend items={[{ color: MARK.masuk, label: "Masuk" }, { color: MARK.keluar, label: "Keluar" }]} />}
          >
            <div className="-ml-2 h-[180px] desk:h-[240px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={grafik.data} stackOffset="sign" margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barCategoryGap="20%">
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tema.grid} />
                  <XAxis dataKey="label" {...sumbu(tema.tick)} interval="preserveStartEnd" minTickGap={6} />
                  <YAxis {...sumbu(tema.tick)} tickFormatter={(v) => rpShort(Math.abs(Number(v)))} width={44} />
                  <ReferenceLine y={0} stroke={tema.axis} />
                  <Tooltip cursor={{ fill: tema.cursor }} content={<TipArus />} />
                  <Bar dataKey="masuk" stackId="arus" fill={MARK.masuk} radius={[4, 4, 0, 0]} maxBarSize={22} />
                  <Bar dataKey="keluarNeg" stackId="arus" fill={MARK.keluar} radius={[0, 0, 4, 4]} maxBarSize={22} />
                </BarChart>
              </ResponsiveContainer>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Pill tone="positive">{hariSurplus} {grafik.per} surplus</Pill>
              <Pill tone="negative">{hariMinus} {grafik.per} minus</Pill>
            </div>
          </Card>

          {/* Rincian sumber & tujuan uang */}
          <SectionHeader title="Rincian" />
          <div className="grid gap-3 sm:grid-cols-2">
            <Card title="Dari mana uang masuk" subtitle="Ketuk baris untuk rincian" accessory={<span className="tabular-nums">{rupiah(d.masuk)}</span>}>
              {d.sumber.length === 0 ? (
                <p className="py-1 text-footnote text-label-2">Belum ada uang masuk.</p>
              ) : (
                <div className="space-y-3.5">
                  {d.sumber.slice(0, 8).map((x) => (
                    <BarRow
                      key={x.sub + x.label}
                      label={x.label}
                      value={rupiah(x.v)}
                      fraction={x.v / Math.max(1, d.sumber[0].v)}
                      color={MARK.masuk}
                      sub={`${x.sub} · ${persen((x.v / Math.max(1, d.masuk)) * 100)}`}
                      onClick={() => bukaRincianSemuaMasuk(x.label)}
                    />
                  ))}
                </div>
              )}
            </Card>
            <Card title="Ke mana uang keluar" subtitle="Ketuk baris · Prive tidak masuk di sini" accessory={<span className="tabular-nums">{rupiah(d.keluar)}</span>}>
              {d.kategori.length === 0 ? (
                <p className="py-1 text-footnote text-label-2">Belum ada uang keluar.</p>
              ) : (
                <div className="space-y-3.5">
                  {d.kategori.slice(0, 8).map((x) => (
                    <BarRow
                      key={x.sub + x.label}
                      label={x.label}
                      value={rupiah(x.v)}
                      fraction={x.v / Math.max(1, d.kategori[0].v)}
                      color={MARK.keluar}
                      sub={`${x.sub} · ${persen((x.v / Math.max(1, d.keluar)) * 100)}`}
                      onClick={() => bukaRincianSemuaKeluar(x.label)}
                    />
                  ))}
                  {d.kategori.length > 8 && (
                    <p className="text-caption text-label-2">
                      +{d.kategori.length - 8} kategori lain · {rupiah(d.kategori.slice(8).reduce((s, x) => s + x.v, 0))}
                    </p>
                  )}
                </div>
              )}
            </Card>
          </div>

          <Footnote className="pt-1">
            Rental = pembukuan harian + transaksi owner bertanda Rental. Usaha = uang masuk nyata dari nota POS (tanpa nota batal, potongan tukar tambah, &amp; DP lama yang sudah melebur di saldo sebelumnya) + transaksi owner bertanda Usaha, termasuk belanja stok dari Stok › Atur stok.
            {d.u.stok > 0 && " Belanja stok tercatat sebagai uang keluar saat dibeli tunai/transfer, walau barangnya masih ada di toko."}
          </Footnote>
        </>
      )}

      <RincianArusSheet
        spec={rincianSpec}
        onClose={() => setRincianSpec(null)}
        onOpenPosSale={(s) => setSelectedPos(s)}
        suppressed={mac && (Boolean(selectedPos) || bukaPriveForm || openTunaiSheet)}
      />

      <NotaDetailSheet
        sale={selectedPos}
        live={labaUsaha.semua.find((s) => s.id && s.id === selectedPos?.id) || selectedPos}
        onClose={() => setSelectedPos(null)}
      />

      {canPrive && (
        <CatatPriveSheet
          open={bukaPriveForm}
          onClose={() => {
            setBukaPriveForm(false);
            setEditingPrive(null);
          }}
          editing={editingPrive}
          riwayatTujuan={riwayatTujuanPrive}
          labaBersihPeriode={memuatLaba ? null : labaTotal}
          sudahDitarikPeriode={d.posisi.priveTotal}
          inspector={mac}
          onSaved={(msg) => notify(msg, "positive")}
        />
      )}

      <TunaiDiLuarRekeningSheet
        open={openTunaiSheet}
        onClose={() => setOpenTunaiSheet(false)}
        posisi={d.posisi}
      />
    </div>
  );
}
