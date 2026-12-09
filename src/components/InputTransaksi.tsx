import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, Package, PencilLine, Plus, Trash2 } from "lucide-react";
import { addDoc, collection, deleteDoc, doc, updateDoc } from "firebase/firestore";
import { isKategoriGajiPegawai, SUMBER_GAJI } from "../lib/gajiBuku";
import { SUMBER_DP_BOOKING } from "../lib/bookingSewa";
import { db } from "../lib/firebase";
import { rupiah, rpShort, formatRibuanInput } from "../lib/format";
import { toLocalYmd } from "../lib/dateLocal";
import { Bisnis, bisnisOf, JenisTransaksi, KOLEKSI, metodeOwner, PriveOwner, TabTransaksi, TransaksiOwner } from "../lib/keuangan";
import type { HistoryItem } from "../lib/types";
import PrivePanel from "./PrivePanel";
import StokMasukSheet from "./StokMasukSheet";
import { StripStok, type ItemStrip } from "./common/StokUI";
import { ambilStokMasuk, StokMasuk, useProdukJualan } from "../lib/barangJualan";
import {
  AlertDialog, BarRow, Button, ContextMenu, DataTable, DateField, EmptyState, Eyebrow, FieldLabel, Footnote, IconButton, InspectorIsi,
  ListGroup, ListRow, MARK, Notice, Pill, SearchField, Sheet, SplitBar, SubTabs, TextField, Toast, ToolbarSlot,
  formatTanggalPendek, useDesktopMac, useInspector, useLayoutMode, useLebarMinimal,
  type KolomData, type MenuEntry,
} from "../ui";

/* ───────── util tampilan ───────── */
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const kunciBulan = (ymd: string) => (ymd || "").slice(0, 7);
const judulBulan = (k: string) => {
  const [y, m] = k.split("-").map(Number);
  return m ? `${BULAN[m - 1]} ${y}` : "Tanpa tanggal";
};
const tglPendek = (ymd: string) => formatTanggalPendek(ymd).replace(/\s\d{4}$/, "") || ymd;

type Asal = "MANUAL" | "STOK" | "BOOKING" | "GAJI" | "ARSIP_GAJI";
const asalOf = (o: TransaksiOwner): Asal =>
  o.sumber === SUMBER_DP_BOOKING ? "BOOKING"
  : o.sumber === SUMBER_GAJI ? "GAJI"
  : isKategoriGajiPegawai(o.kategori) ? "ARSIP_GAJI"
  : o.sumber === "input_stok" ? "STOK"
  : "MANUAL";
const LABEL_ASAL: Record<Asal, string> = { MANUAL: "Manual", STOK: "Stok masuk", BOOKING: "Booking", GAJI: "Gaji", ARSIP_GAJI: "Arsip gaji" };
const KET_ASAL: Partial<Record<Asal, string>> = {
  BOOKING: "Dicatat otomatis dari DP booking. Ubah atau batalkan lewat menu Booking.",
  GAJI: "Dicatat otomatis dari menu Gaji (tandai sudah dibayar / tutup buku). Ubah lewat menu Gaji.",
  ARSIP_GAJI: "Arsip pembayaran gaji lama. Gaji pegawai sekarang dicatat otomatis dari menu Gaji.",
};
const LABEL_USAHA: Record<Bisnis, string> = { RENTAL: "Rental", USAHA: "Usaha" };

type Saring = "SEMUA" | "RENTAL" | "USAHA" | "TRANSFER" | "CASH";
type Form = { nama: string; harga: string; kategori: string; tanggal: string; bisnis: Bisnis; metode: "TRANSFER" | "CASH" };
const kosong = (bisnis: Bisnis, tanggal = toLocalYmd()): Form => ({ nama: "", harga: "", kategori: "", tanggal, bisnis, metode: "TRANSFER" });

/** Baris form: iOS label di atas, macOS label kiri (sama dengan TextField/DateField). */
const BarisForm: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0 desk:grid desk:grid-cols-[minmax(88px,30%)_minmax(0,1fr)] desk:items-center desk:gap-x-3">
    <FieldLabel>{label}</FieldLabel>
    {children}
  </div>
);

/**
 * Kolom teks dengan saran dari riwayat.
 * HP/tablet: chip 1 baris (geser). macOS: combo box — menu saran tersaring saat mengetik (↑↓ Enter Esc).
 */
const KolomSaran: React.FC<{
  label: React.ReactNode;
  value: string;
  onChange: (v: string) => void;
  saran: string[];
  onPilih: (v: string) => void;
  placeholder: string;
  aktif?: (s: string) => boolean;
  mac: boolean;
}> = ({ label, value, onChange, saran, onPilih, placeholder, aktif, mac }) => {
  const [buka, setBuka] = useState(false);
  const [sorot, setSorot] = useState(0);
  const tutupTimer = useRef<number>();
  const wadah = useRef<HTMLDivElement>(null);
  const [posisi, setPosisi] = useState<{ left: number; width: number } | null>(null);
  const daftar = saran.filter((s) => s.toLowerCase() !== value.trim().toLowerCase()).slice(0, 8);
  useEffect(() => setSorot(0), [value, buka]);

  if (!mac) {
    return (
      <div className="min-w-0">
        <TextField label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete="off" />
        {saran.length > 0 && !(saran.length === 1 && saran[0].toLowerCase() === value.trim().toLowerCase()) && (
          <div className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 no-scrollbar sm:-mx-5 sm:px-5">
            {saran.slice(0, 20).map((s) => {
              const on = aktif?.(s);
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => onPilih(s)}
                  className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-footnote font-medium ring-1 ring-inset transition active:scale-95 ${
                    on ? "bg-action text-action-label ring-action" : "bg-fill text-label-2 ring-edge/70"
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const pilih = (s: string) => { onPilih(s); setBuka(false); };
  // Menu saran tepat selebar kolom isian (kolom kanan form macOS)
  useEffect(() => {
    if (!buka || !wadah.current) return;
    const f = wadah.current.querySelector("input")?.parentElement?.getBoundingClientRect();
    const w = wadah.current.getBoundingClientRect();
    if (f) setPosisi({ left: f.left - w.left, width: f.width });
  }, [buka]);
  return (
    <div ref={wadah} className="relative min-w-0">
      <TextField
        label={label}
        value={value}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={buka && daftar.length > 0}
        onChange={(e) => { onChange(e.target.value); setBuka(true); }}
        onFocus={() => setBuka(true)}
        onBlur={() => { tutupTimer.current = window.setTimeout(() => setBuka(false), 120); }}
        onKeyDown={(e) => {
          if (!buka || !daftar.length) { if (e.key === "ArrowDown") setBuka(true); return; }
          if (e.key === "ArrowDown") { e.preventDefault(); setSorot((i) => Math.min(daftar.length - 1, i + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setSorot((i) => Math.max(0, i - 1)); }
          else if (e.key === "Enter") { e.preventDefault(); pilih(daftar[sorot]); }
          else if (e.key === "Escape") { e.stopPropagation(); setBuka(false); }
        }}
        rightElement={
          saran.length > 0 ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label="Tampilkan saran"
              title="Tampilkan saran"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setBuka((b) => !b)}
              className="-mr-1 flex h-5 w-5 items-center justify-center rounded text-label-2 hover:bg-fill"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          ) : undefined
        }
      />
      {buka && daftar.length > 0 && (
        <ul
          role="listbox"
          style={posisi ? { left: posisi.left, width: posisi.width } : undefined}
          className="absolute right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg bg-surface/95 p-1 shadow-float ring-1 ring-edge backdrop-blur-xl"
          onMouseDown={(e) => { e.preventDefault(); window.clearTimeout(tutupTimer.current); }}
        >
          {daftar.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                role="option"
                aria-selected={i === sorot}
                onMouseEnter={() => setSorot(i)}
                onClick={() => pilih(s)}
                className={`block w-full truncate rounded-md px-2 py-1 text-left text-body ${i === sorot ? "bg-tint text-white" : "text-label"}`}
              >
                {s}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/**
 * Lainnya › Transaksi — pengeluaran & pemasukan owner (satu komponen untuk keduanya, SSOT).
 * HP: daftar dulu (per bulan), detail & form di lembar. Tablet: daftar + panel samping.
 * macOS: tabel per bulan, ringkasan/detail/form di panel kanan.
 * Logic simpan/hapus/validasi/ingatan riwayat tidak berubah.
 */
const InputTransaksi: React.FC<{
  jenis: TabTransaksi;
  /** Semua data yang dimuat (dipakai untuk saran nama/kategori) */
  items: TransaksiOwner[];
  /** Data yang sudah disaring periode (yang ditampilkan) */
  itemsPeriode?: TransaksiOwner[];
  /** Kontrol Periode (komponen Filter yang sama dengan Analitik) */
  periode?: React.ReactNode;
  onJenisChange?: (j: TabTransaksi) => void;
  /** Fitur Prive / Tarik Profit (eksklusif owner@gmail.com sesuai R2) */
  canPrive?: boolean;
  priveItems?: PriveOwner[];
  privePeriode?: PriveOwner[];
  priveContext?: {
    filterMode: string;
    filterMonth: number;
    rangeStart: string;
    rangeEnd: string;
    filteredHistory: HistoryItem[];
    filteredPengeluaran: TransaksiOwner[];
    filteredPemasukan: TransaksiOwner[];
  };
}> = ({ jenis: tabJenis, items, itemsPeriode, periode, onJenisChange, canPrive = false, priveItems = [], privePeriode = [], priveContext }) => {
  const mac = useDesktopMac();
  const mode = useLayoutMode();
  const jenis: JenisTransaksi = tabJenis === "PEMASUKAN" ? "PEMASUKAN" : "PENGELUARAN";
  // Tablet/desktop lama: daftar + panel samping hanya bila jendela cukup lebar (iPad mendatar); iPad tegak = pola HP
  const lebar = useLebarMinimal(1000);
  // Mac: tabel ringkas (tanpa kolom Usaha & Asal) bila area tabel sempit
  const { terlihat: panelTerlihat } = useInspector();
  const lebar1400 = useLebarMinimal(1400);
  const lebar1080 = useLebarMinimal(1080);
  const tabelRingkas = panelTerlihat ? !lebar1400 : !lebar1080;
  const split = !mac && mode !== "phone" && lebar;
  const label = jenis === "PENGELUARAN" ? "Pengeluaran" : "Pemasukan";
  const labelKecil = label.toLowerCase();
  const nada = jenis === "PENGELUARAN" ? "text-negative" : "text-positive";
  const warnaBar = jenis === "PENGELUARAN" ? MARK.keluar : MARK.masuk;
  const tampil = itemsPeriode ?? items;

  const [saring, setSaring] = useState<Saring>("SEMUA");
  const [cari, setCari] = useState("");
  const [pilihId, setPilihId] = useState<string | null>(null);
  const [perKat, setPerKat] = useState<string | null>(null);

  const [formBuka, setFormBuka] = useState(false);
  const [form, setForm] = useState<Form>(kosong("RENTAL"));
  const [editingId, setEditingId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [kategoriAuto, setKategoriAuto] = useState(false);
  const [formErr, setFormErr] = useState("");
  const usahaTerakhir = useRef<Bisnis>("RENTAL");

  // Pengeluaran "Dari stok masuk": dibuka di lembar stok masuk supaya stok & pengeluaran tetap sinkron
  const { products } = useProdukJualan();
  const [stokMasuk, setStokMasuk] = useState<StokMasuk | null>(null);
  const [hapusTarget, setHapusTarget] = useState<{ o: TransaksiOwner; missingStok?: boolean } | null>(null);
  const [hapusBusy, setHapusBusy] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | null>(null);
  const tampilToast = (m: string) => {
    setToast(m);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2800);
  };
  const bukaStokMasuk = async (o: TransaksiOwner) => {
    try {
      const rec = o.stokMasukId ? await ambilStokMasuk(o.stokMasukId) : null;
      if (rec) { setStokMasuk(rec); return; }
      setHapusTarget({ o, missingStok: true });
    } catch (e: any) { tampilToast("Gagal membuka stok masuk: " + (e?.message || e)); }
  };

  // Ganti Pengeluaran <-> Pemasukan: tutup form & detail, pertahankan usaha & tanggal terakhir
  const jenisAwal = useRef(jenis);
  useEffect(() => {
    if (jenisAwal.current === jenis) return;
    jenisAwal.current = jenis;
    setEditingId(null);
    setKategoriAuto(false);
    setFormErr("");
    setFormBuka(false);
    setPilihId(null);
    setPerKat(null);
    setForm((f) => kosong(f.bisnis, f.tanggal));
  }, [jenis]);

  /* ───────── saran & ingatan dari riwayat manual (logic sama) ───────── */
  const manual = useMemo(() => items.filter((o) => o.sumber !== "input_stok" && o.sumber !== SUMBER_GAJI && o.sumber !== SUMBER_DP_BOOKING && !isKategoriGajiPegawai(o.kategori)), [items]);
  const manualBisnis = useMemo(() => {
    const x = manual.filter((o) => bisnisOf(o) === form.bisnis);
    return x.length ? x : manual;
  }, [manual, form.bisnis]);
  const saranNama = useMemo(() => {
    const c = new Map<string, number>();
    manualBisnis.forEach((e) => e.nama && c.set(e.nama.trim(), (c.get(e.nama.trim()) || 0) + 1));
    let arr = Array.from(c.entries()).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const q = form.nama.trim().toLowerCase();
    if (q) arr = Array.from(new Set(manual.map((e) => (e.nama || "").trim()))).filter((x) => x && x.toLowerCase().includes(q));
    return arr.slice(0, 10);
  }, [manual, manualBisnis, form.nama]);
  const saranKategori = useMemo(() => {
    const c = new Map<string, number>();
    manualBisnis.forEach((e) => e.kategori && c.set(e.kategori.trim(), (c.get(e.kategori.trim()) || 0) + 1));
    let arr = Array.from(c.entries()).sort((a, b) => b[1] - a[1]).map((x) => x[0]);
    const q = form.kategori.trim().toLowerCase();
    if (q) arr = Array.from(new Set(manual.map((e) => (e.kategori || "").trim()))).filter((x) => x && x.toLowerCase().includes(q));
    return arr;
  }, [manual, manualBisnis, form.kategori]);
  // Nama -> kategori & usaha yang paling sering dipakai (seri: paling baru; "Lainnya" hanya bila tak ada lain)
  const ingatan = useMemo(() => {
    const stats = new Map<string, Map<string, { kat: string; bisnis: Bisnis; metode: "TRANSFER" | "CASH"; count: number; last: number }>>();
    manual.forEach((e) => {
      const nk = (e.nama || "").trim().toLowerCase();
      const kat = (e.kategori || "").trim();
      if (!nk || !kat) return;
      const ts = Number(e.timestamp) || Date.parse(e.tanggal) || 0;
      if (!stats.has(nk)) stats.set(nk, new Map());
      const per = stats.get(nk)!;
      const cur = per.get(kat.toLowerCase());
      if (cur) { cur.count++; if (ts >= cur.last) { cur.last = ts; cur.kat = kat; cur.bisnis = bisnisOf(e); cur.metode = metodeOwner(e); } }
      else per.set(kat.toLowerCase(), { kat, bisnis: bisnisOf(e), metode: metodeOwner(e), count: 1, last: ts });
    });
    const out = new Map<string, { kat: string; bisnis: Bisnis; metode: "TRANSFER" | "CASH" }>();
    stats.forEach((per, nk) => {
      const ranked = Array.from(per.entries()).sort((a, b) => b[1].count - a[1].count || b[1].last - a[1].last);
      const best = ranked.find(([k]) => k !== "lainnya") || ranked[0];
      if (best) out.set(nk, { kat: best[1].kat, bisnis: best[1].bisnis, metode: best[1].metode });
    });
    return out;
  }, [manual]);

  const pilihNama = (n: string) => {
    const m = ingatan.get(n.trim().toLowerCase());
    setForm((f) => ({ ...f, nama: n, kategori: m?.kat ?? f.kategori, bisnis: m?.bisnis ?? f.bisnis, metode: m?.metode ?? f.metode }));
    setKategoriAuto(!!m);
  };

  /* ───────── simpan / edit / hapus (logic sama) ───────── */
  const nominal = parseInt(form.harga.replace(/\D/g, "") || "0", 10);
  const bisaSimpan = !saving && !!form.nama.trim() && !!nominal && !!form.tanggal;
  const simpan = async () => {
    if (!form.nama.trim() || !nominal || !form.tanggal) return;
    if (jenis === "PENGELUARAN" && isKategoriGajiPegawai(form.kategori)) {
      setFormErr("Gaji pegawai dicatat otomatis dari menu Gaji (tandai Sudah Dibayar / tutup buku). Pakai kategori lain untuk pengeluaran ini.");
      return;
    }
    setSaving(true);
    setFormErr("");
    try {
      const data = {
        nama: form.nama.trim(),
        harga: nominal,
        kategori: form.kategori.trim() || "Lainnya",
        tanggal: form.tanggal,
        bisnis: form.bisnis,
        metode: form.metode,
      };
      if (editingId) await updateDoc(doc(db, KOLEKSI[jenis], editingId), data);
      else await addDoc(collection(db, KOLEKSI[jenis]), { ...data, timestamp: Date.now() });
      tampilToast(editingId ? `${label} diperbarui` : `${label} disimpan`);
      usahaTerakhir.current = form.bisnis;
      setEditingId(null);
      setKategoriAuto(false);
      setForm(kosong(form.bisnis));
      setFormBuka(false);
    } catch (e: any) {
      setFormErr(`Gagal menyimpan ${labelKecil}: ` + (e?.message || e));
    }
    setSaving(false);
  };
  const baru = () => {
    const b: Bisnis = saring === "RENTAL" || saring === "USAHA" ? saring : usahaTerakhir.current;
    setFormErr("");
    setEditingId(null);
    setKategoriAuto(false);
    setForm((f) => (formBuka && !editingId ? f : kosong(b)));
    setPilihId(null);
    setFormBuka(true);
  };
  const edit = (o: TransaksiOwner) => {
    setFormErr("");
    setForm({ nama: o.nama, harga: String(o.harga), kategori: o.kategori, tanggal: o.tanggal, bisnis: bisnisOf(o), metode: metodeOwner(o) });
    setEditingId(o.id);
    setKategoriAuto(false);
    setPilihId(o.id);
    setFormBuka(true);
  };
  const tutupForm = () => {
    if (saving) return;
    setFormErr("");
    setFormBuka(false);
    setEditingId(null);
    setKategoriAuto(false);
  };
  const hapus = (o: TransaksiOwner) => setHapusTarget({ o });
  const konfirmasiHapus = async () => {
    if (!hapusTarget) return;
    setHapusBusy(true);
    try {
      await deleteDoc(doc(db, KOLEKSI[jenis], hapusTarget.o.id));
      tampilToast(hapusTarget.missingStok ? "Pengeluaran dihapus" : `${label} dihapus`);
      if (pilihId === hapusTarget.o.id) setPilihId(null);
      setHapusTarget(null);
    } catch (e: any) {
      tampilToast("Gagal menghapus: " + (e?.message || e));
    } finally {
      setHapusBusy(false);
    }
  };

  /* ───────── data tampil ───────── */
  const jumlah = (l: TransaksiOwner[]) => l.reduce((s, o) => s + o.harga, 0);
  const lolosSaring = (o: TransaksiOwner) =>
    saring === "SEMUA" ? true : saring === "RENTAL" || saring === "USAHA" ? bisnisOf(o) === saring : metodeOwner(o) === saring;
  const q = cari.trim().toLowerCase();
  const daftar = useMemo(
    () =>
      tampil
        .filter(lolosSaring)
        .filter((o) => !q || (o.nama || "").toLowerCase().includes(q) || (o.kategori || "").toLowerCase().includes(q))
        .sort((a, b) => (b.tanggal || "").localeCompare(a.tanggal || "") || (Number(b.timestamp) || 0) - (Number(a.timestamp) || 0)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tampil, saring, q]
  );
  const bulanan = useMemo(() => {
    const m = new Map<string, TransaksiOwner[]>();
    daftar.forEach((o) => { const k = kunciBulan(o.tanggal); m.set(k, [...(m.get(k) || []), o]); });
    return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [daftar]);
  const perKategori = (l: TransaksiOwner[]) =>
    Array.from(l.reduce((m, o) => m.set(o.kategori || "Lainnya", (m.get(o.kategori || "Lainnya") || 0) + o.harga), new Map<string, number>()))
      .sort((a, b) => b[1] - a[1]);

  const per = {
    RENTAL: tampil.filter((o) => bisnisOf(o) === "RENTAL"),
    USAHA: tampil.filter((o) => bisnisOf(o) === "USAHA"),
    TRANSFER: tampil.filter((o) => metodeOwner(o) === "TRANSFER"),
    CASH: tampil.filter((o) => metodeOwner(o) === "CASH"),
  };
  const sub = (n: number) => `${n} transaksi`;
  // Angka tile: lengkap di Mac (17px), ringkas di HP/tablet ("Rp 3,8 jt") supaya muat 3 kolom
  const nilai = (n: number) => <span className="text-headline">{mac ? rupiah(n) : `Rp ${rpShort(n)}`}</span>;
  const tiles: ItemStrip[] = [
    { key: "SEMUA", title: "Total", value: nilai(jumlah(tampil)), sub: sub(tampil.length), cls: nada },
    { key: "RENTAL", title: "Rental", value: nilai(jumlah(per.RENTAL)), sub: sub(per.RENTAL.length), cls: "text-label" },
    { key: "USAHA", title: "Usaha", value: nilai(jumlah(per.USAHA)), sub: sub(per.USAHA.length), cls: "text-label" },
    ...(mac
      ? [
          { key: "TRANSFER", title: "Transfer", value: nilai(jumlah(per.TRANSFER)), sub: sub(per.TRANSFER.length), cls: "text-label" },
          { key: "CASH", title: "Tunai", value: nilai(jumlah(per.CASH)), sub: sub(per.CASH.length), cls: "text-label" },
        ]
      : []),
  ];
  const tilesHp = tiles.map((t) => ({ ...t, title: t.key === "SEMUA" ? "Semua" : t.title }));

  const dipilih = pilihId ? tampil.find((o) => o.id === pilihId) || items.find((o) => o.id === pilihId) || null : null;
  useEffect(() => { if (pilihId && !dipilih) setPilihId(null); }, [pilihId, dipilih]);

  const menuBaris = (o: TransaksiOwner): MenuEntry[] => {
    const a = asalOf(o);
    if (a === "MANUAL")
      return [
        { label: "Edit…", icon: <PencilLine />, onSelect: () => edit(o) },
        "separator",
        { label: "Hapus…", icon: <Trash2 />, destructive: true, onSelect: () => hapus(o) },
      ];
    if (a === "STOK") return [{ label: "Buka stok masuk…", icon: <Package />, onSelect: () => bukaStokMasuk(o) }];
    return [{ label: "Lihat detail", onSelect: () => setPilihId(o.id) }];
  };
  const buka = (o: TransaksiOwner) => (asalOf(o) === "MANUAL" ? edit(o) : asalOf(o) === "STOK" ? bukaStokMasuk(o) : setPilihId(o.id));

  /* ───────── keyboard (macOS) ───────── */
  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      const ada = document.querySelector('[aria-modal="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !ada) {
        e.preventDefault();
        (document.getElementById("cari-transaksi") as HTMLInputElement | null)?.focus();
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s" && formBuka) {
        e.preventDefault();
        if (bisaSimpan) simpan();
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.key === "Delete" || e.key === "Backspace") && !ada && !formBuka && dipilih && asalOf(dipilih) === "MANUAL" && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        hapus(dipilih);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /* ───────── bagian bersama ───────── */
  const lencana = (o: TransaksiOwner, usaha: boolean) => {
    const a = asalOf(o);
    return (
      <>
        {usaha && <span className="text-caption2 text-label-3">{LABEL_USAHA[bisnisOf(o)]}</span>}
        {metodeOwner(o) === "CASH" && <Pill tone="warning">Tunai</Pill>}
        {a !== "MANUAL" && <Pill tone="neutral">{LABEL_ASAL[a]}</Pill>}
      </>
    );
  };

  const isiDetail = (o: TransaksiOwner) => {
    const a = asalOf(o);
    return (
      <div className="space-y-4 desk:space-y-3">
        <div className="text-center desk:text-left">
          <div className={`text-title1 font-bold tabular-nums desk:text-title2 ${nada}`}>{rupiah(o.harga)}</div>
          <div className="mt-1 text-callout font-medium text-label break-words">{o.nama}</div>
        </div>
        <ListGroup>
          <ListRow title="Kategori" value={o.kategori || "Lainnya"} />
          <ListRow title="Tanggal" value={formatTanggalPendek(o.tanggal) || o.tanggal} />
          <ListRow title="Untuk usaha" value={LABEL_USAHA[bisnisOf(o)]} />
          <ListRow title="Sumber dana" value={metodeOwner(o) === "CASH" ? "Tunai" : "Transfer"} />
          <ListRow title="Asal" value={LABEL_ASAL[a]} />
        </ListGroup>
        {KET_ASAL[a] && <Footnote className="px-1">{KET_ASAL[a]}</Footnote>}
        {a === "STOK" && <Footnote className="px-1">Ubah jumlah, modal, atau hapus lewat stok masuk — jumlah stok ikut sinkron.</Footnote>}
      </div>
    );
  };
  const footerDetail = (o: TransaksiOwner) => {
    const a = asalOf(o);
    if (a === "MANUAL")
      return (
        <div className="grid grid-cols-2 gap-2">
          <Button variant="destructive" size="lg" icon={<Trash2 />} onClick={() => hapus(o)}>Hapus</Button>
          <Button variant="filled" size="lg" icon={<PencilLine />} onClick={() => edit(o)}>Edit</Button>
        </div>
      );
    if (a === "STOK")
      return (
        <Button variant="filled" size="lg" block icon={<Package />} onClick={() => bukaStokMasuk(o)}>
          Buka stok masuk
        </Button>
      );
    return null;
  };

  const isiForm = (
    <fieldset disabled={saving} className="min-w-0 space-y-4 desk:space-y-2.5">
      <TextField
        label="Nominal"
        size={mac ? "md" : "lg"}
        inputMode="numeric"
        autoFocus={!editingId && !mac}
        value={form.harga === "" ? "" : formatRibuanInput(form.harga, { allowZero: true })}
        onChange={(e) => setForm((f) => ({ ...f, harga: e.target.value.replace(/\D/g, "") }))}
        placeholder="0"
        leftIcon={<span className="text-callout font-semibold text-label-3 desk:text-body">Rp</span>}
        inputClassName="tabular-nums font-semibold !text-title3 desk:!text-body"
      />
      <KolomSaran
        mac={mac}
        label="Nama"
        value={form.nama}
        onChange={(v) => setForm((f) => ({ ...f, nama: v }))}
        saran={saranNama}
        onPilih={pilihNama}
        placeholder={jenis === "PENGELUARAN" ? "Contoh: Bayar Wi-Fi" : "Contoh: Tambahan modal owner"}
      />
      <KolomSaran
        mac={mac}
        label={
          <span className="inline-flex items-center gap-1.5">
            Kategori
            {kategoriAuto && form.kategori && <Pill tone={jenis === "PENGELUARAN" ? "tint" : "positive"} className="normal-case tracking-normal">Otomatis</Pill>}
          </span>
        }
        value={form.kategori}
        onChange={(v) => { setKategoriAuto(false); setForm((f) => ({ ...f, kategori: v })); }}
        saran={saranKategori}
        onPilih={(c) => { setKategoriAuto(false); setForm((f) => ({ ...f, kategori: c })); }}
        aktif={(c) => c.toLowerCase() === form.kategori.trim().toLowerCase()}
        placeholder="Contoh: Wifi"
      />
      <DateField label="Tanggal" value={form.tanggal} onChange={(v) => setForm((f) => ({ ...f, tanggal: v || f.tanggal }))} />
      <BarisForm label="Untuk usaha">
        <SubTabs<Bisnis>
          size="sm"
          ariaLabel="Untuk usaha"
          value={form.bisnis}
          onChange={(b) => setForm((f) => ({ ...f, bisnis: b }))}
          options={[{ key: "RENTAL", label: "Rental" }, { key: "USAHA", label: "Usaha" }]}
        />
      </BarisForm>
      <BarisForm label="Sumber dana">
        <SubTabs<"TRANSFER" | "CASH">
          size="sm"
          ariaLabel="Sumber dana"
          value={form.metode}
          onChange={(m) => setForm((f) => ({ ...f, metode: m }))}
          options={[{ key: "TRANSFER", label: "Transfer" }, { key: "CASH", label: "Tunai" }]}
        />
      </BarisForm>
      {formErr && <Notice tone="negative">{formErr}</Notice>}
    </fieldset>
  );
  const footerForm = (
    <div className={mac || split ? "grid grid-cols-2 gap-2" : ""}>
      {(mac || split) && <Button variant="gray" size="lg" onClick={tutupForm} disabled={saving}>Batal</Button>}
      <Button variant="filled" size="lg" block={!mac && !split} loading={saving} disabled={!bisaSimpan} onClick={simpan}>
        Simpan
      </Button>
    </div>
  );
  const judulForm = editingId ? `Edit ${labelKecil}` : `${label} baru`;

  const ringkasan = (
    <div className="space-y-5 desk:space-y-4">
      <section className="space-y-2">
        <Eyebrow>Per kategori</Eyebrow>
        {daftar.length ? (
          <div className="space-y-2.5">
            {perKategori(daftar).slice(0, 8).map(([k, v], i, arr) => (
              <BarRow key={k} label={k} value={rupiah(v)} fraction={v / Math.max(1, arr[0][1])} color={warnaBar} />
            ))}
          </div>
        ) : (
          <p className="text-caption text-label-2">Belum ada {labelKecil} pada periode ini.</p>
        )}
      </section>
      {daftar.length > 0 && (
        <section className="space-y-2">
          <Eyebrow>Sumber dana</Eyebrow>
          <SplitBar
            ariaLabel="Transfer dan tunai"
            segments={[
              { key: "tf", label: "Transfer", value: jumlah(daftar.filter((o) => metodeOwner(o) === "TRANSFER")), color: MARK.transfer, note: rupiah(jumlah(daftar.filter((o) => metodeOwner(o) === "TRANSFER"))) },
              { key: "tunai", label: "Tunai", value: jumlah(daftar.filter((o) => metodeOwner(o) === "CASH")), color: MARK.tunai, note: rupiah(jumlah(daftar.filter((o) => metodeOwner(o) === "CASH"))) },
            ]}
          />
        </section>
      )}
    </div>
  );

  const dialogBersama = (
    <>
      {stokMasuk && (
        <StokMasukSheet
          rec={stokMasuk}
          inspector={mac}
          produkDihapus={!products.some((p) => p.id === stokMasuk.produkId)}
          onClose={() => setStokMasuk(null)}
          onDone={(m) => { setStokMasuk(null); tampilToast(m); }}
        />
      )}
      <AlertDialog
        open={!!hapusTarget}
        onClose={() => !hapusBusy && setHapusTarget(null)}
        title={hapusTarget?.missingStok ? "Stok masuk sudah tidak ada" : `Hapus ${labelKecil}?`}
        description={
          hapusTarget?.missingStok
            ? `Catatan stok masuk untuk “${hapusTarget.o.nama}” sudah tidak ada. Hapus pengeluaran ini?`
            : `Catatan ${labelKecil} “${hapusTarget?.o.nama ?? ""}” akan dihapus permanen.`
        }
        icon={<Trash2 />}
        iconColor="red"
        dismissible={!hapusBusy}
        actions={[
          { label: "Batal", role: "cancel", onClick: () => setHapusTarget(null), disabled: hapusBusy },
          { label: hapusBusy ? "Menghapus..." : "Hapus", role: "destructive", onClick: konfirmasiHapus, disabled: hapusBusy },
        ]}
      />
      <Toast open={Boolean(toast)} message={toast} tone={toast.startsWith("Gagal") ? "negative" : "positive"} onClose={() => setToast("")} zClassName="z-[400]" />
    </>
  );

  const segmen = onJenisChange ? (
    <SubTabs<TabTransaksi>
      ariaLabel="Jenis transaksi"
      value={canPrive ? tabJenis : jenis}
      onChange={onJenisChange}
      className={mac ? "" : "min-w-0 flex-1"}
      options={[
        { key: "PENGELUARAN", label: mac || !canPrive ? "Pengeluaran" : "Keluar" },
        { key: "PEMASUKAN", label: mac || !canPrive ? "Pemasukan" : "Masuk" },
        ...(canPrive ? [{ key: "PRIVE" as const, label: "Tarik Profit" }] : []),
      ]}
    />
  ) : null;

  if (tabJenis === "PRIVE" && canPrive && priveContext) {
    return (
      <PrivePanel
        items={priveItems}
        itemsPeriode={privePeriode}
        segmen={segmen}
        periode={periode}
        filterMode={priveContext.filterMode}
        filterMonth={priveContext.filterMonth}
        rangeStart={priveContext.rangeStart}
        rangeEnd={priveContext.rangeEnd}
        filteredHistory={priveContext.filteredHistory}
        filteredPengeluaran={priveContext.filteredPengeluaran}
        filteredPemasukan={priveContext.filteredPemasukan}
      />
    );
  }
  const kosongTeks = q ? `Tidak ada ${labelKecil} yang cocok dengan “${cari.trim()}”.` : `Belum ada ${labelKecil} pada periode ini.`;

  /* ═════════ macOS ═════════ */
  if (mac) {
    const semuaKolom: KolomData<TransaksiOwner>[] = [
      { key: "tgl", label: "Tanggal", width: "96px", sort: (o) => o.tanggal || "", render: (o) => <span className="tabular-nums text-label-2">{tglPendek(o.tanggal)}</span> },
      { key: "nama", label: "Nama", sort: (o) => (o.nama || "").toLowerCase(), render: (o) => <span className="block truncate font-medium" title={o.nama}>{o.nama}</span> },
      { key: "kat", label: "Kategori", width: "160px", sort: (o) => (o.kategori || "").toLowerCase(), render: (o) => <span className="block truncate text-label-2" title={o.kategori}>{o.kategori || "Lainnya"}</span> },
      { key: "usaha", label: "Usaha", width: "72px", sort: (o) => bisnisOf(o), render: (o) => <span className="text-label-2">{LABEL_USAHA[bisnisOf(o)]}</span> },
      { key: "metode", label: "Sumber", width: "76px", sort: (o) => metodeOwner(o), render: (o) => (metodeOwner(o) === "CASH" ? <span className="text-warning">Tunai</span> : <span className="text-label-2">Transfer</span>) },
      { key: "asal", label: "Asal", width: "92px", sort: (o) => asalOf(o), render: (o) => (asalOf(o) === "MANUAL" ? <span className="text-label-3">—</span> : <span className="text-label-2">{LABEL_ASAL[asalOf(o)]}</span>) },
      { key: "nominal", label: "Nominal", width: "120px", align: "right", sort: (o) => o.harga, render: (o) => <span className={`font-semibold tabular-nums ${nada}`}>{rupiah(o.harga)}</span> },
    ];
    const kolom = tabelRingkas ? semuaKolom.filter((k) => k.key !== "usaha" && k.key !== "asal") : semuaKolom;
    return (
      <div className="space-y-3">
        <ToolbarSlot><div className="order-1">{segmen}</div></ToolbarSlot>
        {periode}
        <StripStok items={tiles} active={saring} onPilih={(k) => setSaring((s) => (s === k ? "SEMUA" : (k as Saring)))} />
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-caption text-label-2 tabular-nums">{daftar.length} transaksi</span>
          <div className="ml-auto flex items-center gap-2">
            <SearchField inputId="cari-transaksi" value={cari} onChange={setCari} placeholder="Cari nama / kategori" className="w-52" />
            <Button variant="filled" size="sm" icon={<Plus />} onClick={baru}>{label}</Button>
          </div>
        </div>
        <DataTable<TransaksiOwner>
          ariaLabel={`Daftar ${labelKecil}`}
          columns={kolom}
          groups={bulanan.map(([k, l]) => ({
            key: k,
            title: judulBulan(k),
            right: <span className="tabular-nums">{l.length} · <span className={`font-semibold ${nada}`}>{rupiah(jumlah(l))}</span></span>,
            rows: l,
          }))}
          rowKey={(o) => o.id}
          selectedKey={pilihId}
          onSelect={(o) => { setPilihId(o.id); if (formBuka && editingId !== o.id) tutupForm(); }}
          onOpen={buka}
          menu={menuBaris}
          empty={kosongTeks}
        />
        <Footnote className="px-1">Klik baris untuk detail di panel kanan, klik dua kali untuk edit, klik kanan untuk menu. ⌘F cari · ⌘S simpan · Delete hapus.</Footnote>

        <InspectorIsi bawaan><div className="p-3">{ringkasan}</div></InspectorIsi>
        <Sheet open={!!dipilih && !formBuka} onClose={() => setPilihId(null)} inspector title={`Detail ${labelKecil}`} footer={dipilih ? footerDetail(dipilih) : null}>
          {dipilih && isiDetail(dipilih)}
        </Sheet>
        <Sheet open={formBuka} onClose={tutupForm} inspector title={judulForm} footer={footerForm}>
          {isiForm}
        </Sheet>
        {dialogBersama}
      </div>
    );
  }

  /* ═════════ HP & tablet ═════════ */
  const daftarBulan = bulanan.length === 0 ? (
    <EmptyState title={q ? "Tidak ditemukan" : `Belum ada ${labelKecil}`}>{kosongTeks}</EmptyState>
  ) : (
    bulanan.map(([k, l]) => (
      <section key={k} className="space-y-1.5">
        <div className="flex items-end justify-between gap-3 px-4">
          <span className="text-footnote font-semibold uppercase tracking-wide text-label-2">{judulBulan(k)}</span>
          <button
            type="button"
            onClick={() => setPerKat(k)}
            aria-label={`Per kategori ${judulBulan(k)}`}
            className="hit-44 -mr-1 inline-flex items-center gap-0.5 text-footnote font-semibold tabular-nums text-label active:opacity-60"
          >
            <span className={nada}>{rupiah(jumlah(l))}</span>
            <ChevronRight className="h-3.5 w-3.5 text-label-3" aria-hidden />
          </button>
        </div>
        <ListGroup>
          {l.map((o) => (
            <ContextMenu key={o.id} items={() => menuBaris(o)} label={o.nama} className="group/row">
              <button
                type="button"
                onClick={() => setPilihId(o.id)}
                className={`flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill ${split && pilihId === o.id ? "bg-tint/10" : ""}`}
              >
                <span className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-callout font-medium text-label">{o.nama}</span>
                    <span className="mt-0.5 flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-caption text-label-2">{o.kategori || "Lainnya"} · {tglPendek(o.tanggal)}</span>
                      {lencana(o, saring === "SEMUA")}
                    </span>
                  </span>
                  <span className={`shrink-0 text-callout font-semibold tabular-nums ${nada}`}>{rupiah(o.harga)}</span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                </span>
              </button>
            </ContextMenu>
          ))}
        </ListGroup>
      </section>
    ))
  );

  const kepala = (
    <>
      <div className="flex items-center gap-2">
        {segmen}
        <IconButton label={`Tambah ${labelKecil}`} variant="filled" size="lg" onClick={baru} className="!h-[54px] !w-[54px]">
          <Plus />
        </IconButton>
      </div>
      {periode}
      <StripStok items={tilesHp} active={saring} onPilih={(k) => setSaring((s) => (s === k || k === "SEMUA" ? "SEMUA" : (k as Saring)))} />
      <div className="sticky top-[calc(var(--app-header-live,148px)+8px)] z-20 -mx-1 rounded-full p-1 apple-bar ring-1 ring-edge shadow-card">
        <SearchField value={cari} onChange={setCari} placeholder="Cari nama atau kategori" className="min-w-0 bg-transparent" />
      </div>
    </>
  );

  const perKatList = perKat ? bulanan.find(([k]) => k === perKat)?.[1] || [] : [];
  const lembarPerKat = (
    <Sheet open={!!perKat} onClose={() => setPerKat(null)} title={perKat ? judulBulan(perKat) : ""} subtitle={`${label} per kategori · ${rupiah(jumlah(perKatList))}`}>
      <div className="space-y-3">
        {perKategori(perKatList).map(([k, v], i, arr) => (
          <BarRow key={k} label={k} value={rupiah(v)} fraction={v / Math.max(1, arr[0][1])} color={warnaBar} sub={`${perKatList.filter((o) => (o.kategori || "Lainnya") === k).length} transaksi`} />
        ))}
      </div>
    </Sheet>
  );

  if (split) {
    const panelJudul = formBuka ? judulForm : dipilih ? `Detail ${labelKecil}` : "Ringkasan periode";
    const panelFooter = formBuka ? footerForm : dipilih ? footerDetail(dipilih) : null;
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(300px,360px)] items-start gap-4">
        <div className="min-w-0 space-y-4">
          {kepala}
          {daftarBulan}
        </div>
        <aside className="sticky top-[calc(var(--app-header-live,148px)+8px)] flex max-h-[calc(100vh-var(--app-header-live,148px)-24px)] flex-col overflow-hidden rounded-card apple-card ring-1 ring-edge shadow-card">
          <header className="flex shrink-0 items-center justify-between gap-2 border-b border-sep px-4 py-3">
            <span className="truncate text-headline text-label">{panelJudul}</span>
            {(formBuka || dipilih) && (
              <Button variant="plain" size="sm" onClick={() => (formBuka ? tutupForm() : setPilihId(null))}>Tutup</Button>
            )}
          </header>
          <div className="min-h-0 flex-1 overflow-y-auto p-4">{formBuka ? isiForm : dipilih ? isiDetail(dipilih) : ringkasan}</div>
          {panelFooter && <footer className="shrink-0 border-t border-sep px-4 py-3">{panelFooter}</footer>}
        </aside>
        {lembarPerKat}
        {dialogBersama}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {kepala}
      {daftarBulan}
      {jenis === "PENGELUARAN" && per.USAHA.some((o) => asalOf(o) === "STOK") && (
        <Footnote className="px-4">Ketuk transaksi “Stok masuk” untuk mengubah jumlah, modal, atau menghapus belanja stok — jumlah stok ikut sinkron. Tekan lama untuk menu.</Footnote>
      )}

      <Sheet open={!!dipilih && !formBuka} onClose={() => setPilihId(null)} title={`Detail ${labelKecil}`} footer={dipilih ? footerDetail(dipilih) : null}>
        {dipilih && isiDetail(dipilih)}
      </Sheet>
      <Sheet open={formBuka} onClose={tutupForm} title={judulForm} footer={footerForm}>
        {isiForm}
      </Sheet>
      {lembarPerKat}
      {dialogBersama}
    </div>
  );
};

export default InputTransaksi;
