import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronRight, PencilLine, Plus, Trash2 } from "lucide-react";
import {
  AKSEN_TILE,
  AlertDialog,
  Amount,
  BarRow,
  Button,
  ContextMenu,
  DataTable,
  DateField,
  EmptyState,
  Eyebrow,
  FieldLabel,
  Footnote,
  InspectorIsi,
  ListGroup,
  MARK,
  Notice,
  Pill,
  SearchField,
  Sheet,
  SplitBar,
  StatTile,
  SubTabs,
  TextField,
  Toast,
  ToolbarSlot,
  formatTanggalPendek,
  useDesktopMac,
  useInspector,
  useLayoutMode,
  useLebarMinimal,
  type KolomData,
  type MenuEntry,
} from "../ui";
import {
  bisnisOf,
  hapusPriveOwner,
  metodePrive,
  pemasukanRental,
  pengeluaranAdminRental,
  periodRange,
  PriveOwner,
  SARAN_TUJUAN_PRIVE,
  simpanPriveOwner,
  SUMBER_PROFIT_LABEL,
  SumberProfit,
  sumberProfitOf,
  TransaksiOwner,
} from "../lib/keuangan";
import { useLabaUsaha } from "../lib/labaUsaha";
import type { HistoryItem } from "../lib/types";
import { formatRibuanInput, persen, rpShort, rupiah } from "../lib/format";
import { tanggalHariKerja } from "../lib/dateLocal";

const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const kunciBulan = (ymd: string) => (ymd || "").slice(0, 7);
const judulBulan = (k: string) => {
  const [y, m] = k.split("-").map(Number);
  return m ? `${BULAN[m - 1]} ${y}` : "Tanpa tanggal";
};
const tglPendek = (ymd: string) => formatTanggalPendek(ymd).replace(/\s\d{4}$/, "") || ymd;

type FormPrive = {
  nominal: string;
  tanggal: string;
  metode: "TRANSFER" | "CASH";
  sumberProfit: SumberProfit;
  tujuan: string;
  catatan: string;
};

const formKosong = (tanggal = tanggalHariKerja()): FormPrive => ({
  nominal: "",
  tanggal,
  metode: "TRANSFER",
  sumberProfit: "GABUNGAN",
  tujuan: "",
  catatan: "",
});

const BarisForm: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="min-w-0 desk:grid desk:grid-cols-[minmax(88px,32%)_minmax(0,1fr)] desk:items-center desk:gap-x-3">
    <FieldLabel>{label}</FieldLabel>
    {children}
  </div>
);

/**
 * Sheet Catat / Ubah Tarik Profit (Prive Owner) — dapat dibuka dari Transaksi › Tarik Profit
 * maupun tombol cepat "+ Tarik profit" di Analitik › Keseluruhan › Posisi dana.
 */
export const CatatPriveSheet: React.FC<{
  open: boolean;
  onClose: () => void;
  editing?: PriveOwner | null;
  riwayatTujuan?: string[];
  labaBersihPeriode?: number | null;
  sudahDitarikPeriode?: number;
  inspector?: boolean;
  onSaved?: (msg: string) => void;
  onRequestDelete?: (item: PriveOwner) => void;
}> = ({
  open,
  onClose,
  editing = null,
  riwayatTujuan = [],
  labaBersihPeriode = null,
  sudahDitarikPeriode = 0,
  inspector = false,
  onSaved,
  onRequestDelete,
}) => {
  const mac = useDesktopMac();
  const [form, setForm] = useState<FormPrive>(() => formKosong());
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!open) return;
    setErr("");
    if (editing) {
      setForm({
        nominal: String(editing.nominal || ""),
        tanggal: editing.tanggal || tanggalHariKerja(),
        metode: metodePrive(editing),
        sumberProfit: sumberProfitOf(editing),
        tujuan: editing.tujuan || "",
        catatan: editing.catatan || "",
      });
    } else {
      setForm(formKosong());
    }
  }, [open, editing]);

  const nominalNum = parseInt(form.nominal.replace(/\D/g, "") || "0", 10);
  const bisaSimpan = !saving && nominalNum > 0 && Boolean(form.tanggal);

  const saranChips = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const s of [...riwayatTujuan, ...SARAN_TUJUAN_PRIVE]) {
      const clean = s.trim();
      if (!clean) continue;
      const key = clean.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(clean);
    }
    return out.slice(0, 8);
  }, [riwayatTujuan]);

  // Proyeksi sisa profit periode sesudah penarikan ini
  const selisihEdit = editing ? nominalNum - (editing.nominal || 0) : nominalNum;
  const totalPriveSesudah = Math.max(0, sudahDitarikPeriode + selisihEdit);
  const sisaSesudah = labaBersihPeriode !== null ? labaBersihPeriode - totalPriveSesudah : null;
  const melebihiLaba = sisaSesudah !== null && sisaSesudah < 0;

  const simpan = async () => {
    if (!bisaSimpan) return;
    setSaving(true);
    setErr("");
    try {
      await simpanPriveOwner(
        {
          nominal: nominalNum,
          tanggal: form.tanggal,
          metode: form.metode,
          sumberProfit: form.sumberProfit,
          tujuan: form.tujuan,
          catatan: form.catatan,
        },
        editing?.id || null
      );
      onSaved?.(editing ? "Tarik profit diperbarui" : "Tarik profit dicatat");
      onClose();
    } catch (e: any) {
      setErr(e?.message || "Gagal menyimpan tarik profit.");
    } finally {
      setSaving(false);
    }
  };

  useEffect(() => {
    if (!open || !mac) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        if (bisaSimpan) simpan();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const footer = (
    <div className="space-y-2">
      <div className={mac ? "grid grid-cols-2 gap-2" : ""}>
        {mac && (
          <Button variant="gray" size="lg" onClick={onClose} disabled={saving}>
            Batal
          </Button>
        )}
        <Button variant="filled" size="lg" block={!mac} loading={saving} disabled={!bisaSimpan} onClick={simpan}>
          {editing ? "Simpan perubahan" : "Simpan tarik profit"}
        </Button>
      </div>
      {editing && onRequestDelete && (
        <Button
          variant="destructive"
          size="md"
          block
          disabled={saving}
          icon={<Trash2 />}
          onClick={() => onRequestDelete(editing)}
        >
          Hapus penarikan ini
        </Button>
      )}
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={() => !saving && onClose()}
      inspector={inspector}
      title={editing ? "Ubah tarik profit" : "Catat tarik profit (Prive)"}
      subtitle="Tidak masuk Pengeluaran · Laba Bersih tetap murni"
      footer={footer}
    >
      <fieldset disabled={saving} className="min-w-0 space-y-4 desk:space-y-3">
        <TextField
          label="Nominal"
          size={mac ? "md" : "lg"}
          inputMode="numeric"
          autoFocus={!editing && !mac}
          value={form.nominal === "" ? "" : formatRibuanInput(form.nominal, { allowZero: true })}
          onChange={(e) => setForm((f) => ({ ...f, nominal: e.target.value.replace(/\D/g, "") }))}
          placeholder="0"
          leftIcon={<span className="text-callout font-semibold text-label-3 desk:text-body">Rp</span>}
          inputClassName="tabular-nums font-semibold !text-title3 desk:!text-body"
        />

        <div className="space-y-1.5">
          <BarisForm label="Diambil dari">
            <SubTabs<"TRANSFER" | "CASH">
              size="sm"
              ariaLabel="Sumber saldo penarikan"
              value={form.metode}
              onChange={(m) => setForm((f) => ({ ...f, metode: m }))}
              options={[
                { key: "TRANSFER", label: "Rekening (TF)" },
                { key: "CASH", label: "Kas Tunai" },
              ]}
            />
          </BarisForm>
          <p className={`text-caption font-medium ${form.metode === "TRANSFER" ? "text-tint" : "text-positive"}`}>
            {form.metode === "TRANSFER"
              ? "→ Memotong Perkiraan di rekening (saldo tunai tetap)"
              : "→ Memotong Tunai di luar rekening (saldo rekening tetap)"}
          </p>
        </div>

        <BarisForm label="Sumber profit">
          <SubTabs<SumberProfit>
            size="sm"
            ariaLabel="Sumber profit"
            value={form.sumberProfit}
            onChange={(s) => setForm((f) => ({ ...f, sumberProfit: s }))}
            options={[
              { key: "GABUNGAN", label: "Gabungan" },
              { key: "RENTAL", label: "Rental" },
              { key: "USAHA", label: "Usaha" },
            ]}
          />
        </BarisForm>

        <div className="min-w-0 space-y-2">
          <TextField
            label="Tujuan"
            value={form.tujuan}
            onChange={(e) => setForm((f) => ({ ...f, tujuan: e.target.value }))}
            placeholder="Contoh: Jatah bulanan Owner"
            autoComplete="off"
          />
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 no-scrollbar">
            {saranChips.map((s) => {
              const aktif = form.tujuan.trim().toLowerCase() === s.toLowerCase();
              return (
                <button
                  key={s}
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, tujuan: s }))}
                  className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-footnote font-medium ring-1 ring-inset transition active:scale-95 ${
                    aktif ? "bg-action text-action-label ring-action" : "bg-fill text-label-2 ring-edge/70 hover:text-label"
                  }`}
                >
                  {s}
                </button>
              );
            })}
          </div>
        </div>

        <DateField
          label="Tanggal"
          value={form.tanggal}
          onChange={(v) => setForm((f) => ({ ...f, tanggal: v || f.tanggal }))}
        />

        <TextField
          label="Catatan (opsional)"
          value={form.catatan}
          onChange={(e) => setForm((f) => ({ ...f, catatan: e.target.value }))}
          placeholder="Contoh: Transfer ke BCA pribadi"
          autoComplete="off"
        />

        {sisaSesudah !== null && (
          <div
            className={`rounded-tile px-3.5 py-2.5 text-caption leading-relaxed ${
              melebihiLaba ? AKSEN_TILE.orange.bg : AKSEN_TILE.green.bg
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span className="text-label">Dampak ke pembukuan</span>
              <Pill tone={melebihiLaba ? "warning" : "positive"}>
                {melebihiLaba ? "Melebihi laba periode" : "Aman"}
              </Pill>
            </div>
            <p className="mt-1 text-label-2">
              Laba bersih periode tetap <b className="font-semibold text-label">{rupiah(labaBersihPeriode ?? 0)}</b> (tidak terpotong).{" "}
              {melebihiLaba
                ? `Penarikan melebihi laba berjalan sebesar ${rupiah(-sisaSesudah)} — pastikan sisa diambil dari akumulasi laba sebelumnya, bukan modal stok.`
                : `Sisa profit ditahan periode ini: ${rupiah(sisaSesudah)}.`}
            </p>
          </div>
        )}

        {err && <Notice tone="negative">{err}</Notice>}
      </fieldset>
    </Sheet>
  );
};

type SaringPrive = "SEMUA" | "TRANSFER" | "CASH";

type PrivePanelProps = {
  items: PriveOwner[];
  itemsPeriode: PriveOwner[];
  segmen: React.ReactNode;
  periode?: React.ReactNode;
  /** Konteks periode untuk menghitung Laba Bersih periode sebagai guardrail */
  filterMode: string;
  filterMonth: number;
  rangeStart: string;
  rangeEnd: string;
  filteredHistory: HistoryItem[];
  filteredPengeluaran: TransaksiOwner[];
  filteredPemasukan: TransaksiOwner[];
};

/**
 * Lainnya › Transaksi › Tarik Profit (Prive Owner) — Eksklusif owner@gmail.com (R2).
 * Mengikuti prototype FigCraft Apple System Indigo + 3 kartu ukuran seragam + CTA monokrom.
 */
const PrivePanel: React.FC<PrivePanelProps> = ({
  items,
  itemsPeriode,
  segmen,
  periode,
  filterMode,
  filterMonth,
  rangeStart,
  rangeEnd,
  filteredHistory,
  filteredPengeluaran,
  filteredPemasukan,
}) => {
  const mac = useDesktopMac();
  const modeLayout = useLayoutMode();
  const lebar = useLebarMinimal(1000);
  const { terlihat: panelTerlihat } = useInspector();
  const lebar1340 = useLebarMinimal(1340);
  const lebar1060 = useLebarMinimal(1060);
  const tabelRingkas = panelTerlihat ? !lebar1340 : !lebar1060;
  const split = !mac && modeLayout !== "phone" && lebar;

  // Hitung Laba Bersih periode (Rental + Usaha) untuk kartu guardrail (hanya aktif saat tab Prive terbuka)
  const hariKerja = tanggalHariKerja();
  const period = useMemo(
    () => periodRange(filterMode, filterMonth, rangeStart, rangeEnd),
    [filterMode, filterMonth, rangeStart, rangeEnd, hariKerja]
  );
  const keluarUsaha = useMemo(() => filteredPengeluaran.filter((o) => bisnisOf(o) === "USAHA"), [filteredPengeluaran]);
  const masukUsaha = useMemo(() => filteredPemasukan.filter((o) => bisnisOf(o) === "USAHA"), [filteredPemasukan]);
  const labaUsaha = useLabaUsaha(period.from, period.to, keluarUsaha, masukUsaha);

  const labaRental = useMemo(() => {
    const masukBuku = filteredHistory.reduce((s, h) => s + pemasukanRental(h), 0);
    const keluarAdmin = filteredHistory.reduce(
      (s, h) => s + pengeluaranAdminRental(h).reduce((a, r) => a + r.harga, 0),
      0
    );
    const masukLain = filteredPemasukan.filter((o) => bisnisOf(o) === "RENTAL").reduce((s, o) => s + o.harga, 0);
    const keluarOwner = filteredPengeluaran.filter((o) => bisnisOf(o) === "RENTAL").reduce((s, o) => s + o.harga, 0);
    return masukBuku + masukLain - (keluarAdmin + keluarOwner);
  }, [filteredHistory, filteredPemasukan, filteredPengeluaran]);

  const labaBersihPeriode = labaUsaha.loading ? null : labaRental + labaUsaha.bersih;

  const [saring, setSaring] = useState<SaringPrive>("SEMUA");
  const [cari, setCari] = useState("");
  const [pilihId, setPilihId] = useState<string | null>(null);
  const [formBuka, setFormBuka] = useState(false);
  const [editing, setEditing] = useState<PriveOwner | null>(null);
  const [hapusTarget, setHapusTarget] = useState<PriveOwner | null>(null);
  const [hapusBusy, setHapusBusy] = useState(false);
  const [toast, setToast] = useState("");
  const toastTimer = useRef<number | null>(null);

  const tampilToast = (m: string) => {
    setToast(m);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(""), 2800);
  };

  const totalPeriode = useMemo(() => itemsPeriode.reduce((s, d) => s + d.nominal, 0), [itemsPeriode]);
  const totalTf = useMemo(
    () => itemsPeriode.filter((d) => metodePrive(d) === "TRANSFER").reduce((s, d) => s + d.nominal, 0),
    [itemsPeriode]
  );
  const totalCash = useMemo(
    () => itemsPeriode.filter((d) => metodePrive(d) === "CASH").reduce((s, d) => s + d.nominal, 0),
    [itemsPeriode]
  );
  const sisaProfit = labaBersihPeriode !== null ? labaBersihPeriode - totalPeriode : null;
  const overLaba = sisaProfit !== null && sisaProfit < 0;
  const rasioTarik = labaBersihPeriode && labaBersihPeriode > 0 ? totalPeriode / labaBersihPeriode : 0;

  const riwayatTujuan = useMemo(() => {
    const counts = new Map<string, number>();
    items.forEach((d) => {
      const k = (d.tujuan || "").trim();
      if (k) counts.set(k, (counts.get(k) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);
  }, [items]);

  const q = cari.trim().toLowerCase();
  const daftar = useMemo(
    () =>
      itemsPeriode
        .filter((d) => (saring === "SEMUA" ? true : metodePrive(d) === saring))
        .filter(
          (d) =>
            !q ||
            (d.tujuan || "").toLowerCase().includes(q) ||
            (d.catatan || "").toLowerCase().includes(q) ||
            SUMBER_PROFIT_LABEL[sumberProfitOf(d)].toLowerCase().includes(q)
        )
        .sort((a, b) => (b.tanggal || "").localeCompare(a.tanggal || "") || (b.timestamp || 0) - (a.timestamp || 0)),
    [itemsPeriode, saring, q]
  );

  const bulanan = useMemo(() => {
    const m = new Map<string, PriveOwner[]>();
    daftar.forEach((d) => {
      const k = kunciBulan(d.tanggal);
      m.set(k, [...(m.get(k) || []), d]);
    });
    return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [daftar]);

  const perSumber = useMemo(() => {
    const m = new Map<SumberProfit, number>();
    daftar.forEach((d) => {
      const s = sumberProfitOf(d);
      m.set(s, (m.get(s) || 0) + d.nominal);
    });
    return Array.from(m.entries()).sort((a, b) => b[1] - a[1]);
  }, [daftar]);

  const dipilih = pilihId ? itemsPeriode.find((d) => d.id === pilihId) || items.find((d) => d.id === pilihId) || null : null;
  useEffect(() => {
    if (pilihId && !dipilih) setPilihId(null);
  }, [pilihId, dipilih]);

  const bukaBaru = () => {
    setEditing(null);
    setPilihId(null);
    setFormBuka(true);
  };
  const bukaEdit = (d: PriveOwner) => {
    setEditing(d);
    setPilihId(d.id);
    setFormBuka(true);
  };

  const konfirmasiHapus = async () => {
    if (!hapusTarget) return;
    setHapusBusy(true);
    try {
      await hapusPriveOwner(hapusTarget.id);
      tampilToast("Tarik profit dihapus");
      if (pilihId === hapusTarget.id) setPilihId(null);
      if (editing?.id === hapusTarget.id) {
        setEditing(null);
        setFormBuka(false);
      }
      setHapusTarget(null);
    } catch (e: any) {
      tampilToast("Gagal menghapus: " + (e?.message || e));
    } finally {
      setHapusBusy(false);
    }
  };

  const menuBaris = (d: PriveOwner): MenuEntry[] => [
    { label: "Ubah…", icon: <PencilLine />, onSelect: () => bukaEdit(d) },
    "separator",
    { label: "Hapus…", icon: <Trash2 />, destructive: true, onSelect: () => setHapusTarget(d) },
  ];

  // Keyboard shortcuts macOS
  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      const modal = document.querySelector('[aria-modal="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !modal) {
        e.preventDefault();
        (document.getElementById("cari-prive") as HTMLInputElement | null)?.focus();
      }
      const tag = (e.target as HTMLElement)?.tagName;
      if ((e.key === "Delete" || e.key === "Backspace") && !modal && !formBuka && dipilih && tag !== "INPUT" && tag !== "TEXTAREA") {
        e.preventDefault();
        setHapusTarget(dipilih);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const ringkasanInspector = (
    <div className="space-y-5 desk:space-y-4">
      <section className="space-y-2">
        <Eyebrow>Ringkasan Prive · {period.label}</Eyebrow>
        <div className="text-title2 font-bold tabular-nums text-label">{rupiah(totalPeriode)}</div>
        <p className="text-caption text-label-2">
          {itemsPeriode.length} penarikan · tidak tercatat di Pengeluaran &amp; tidak mengurangi Laba Bersih.
        </p>
        <Button variant="filled" size="md" block icon={<Plus />} onClick={bukaBaru}>
          Catat tarik profit
        </Button>
      </section>
      {daftar.length > 0 && (
        <section className="space-y-2 border-t border-sep pt-3">
          <Eyebrow>Diambil dari</Eyebrow>
          <SplitBar
            ariaLabel="Rekening dan Kas Tunai"
            segments={[
              { key: "tf", label: "Rekening (TF)", value: totalTf, color: MARK.transfer, note: rupiah(totalTf) },
              { key: "cash", label: "Kas Tunai", value: totalCash, color: MARK.tunai, note: rupiah(totalCash) },
            ]}
          />
        </section>
      )}
      {perSumber.length > 0 && (
        <section className="space-y-2 border-t border-sep pt-3">
          <Eyebrow>Per sumber profit</Eyebrow>
          <div className="space-y-2.5">
            {perSumber.map(([s, v], _, arr) => (
              <BarRow
                key={s}
                label={SUMBER_PROFIT_LABEL[s]}
                value={rupiah(v)}
                fraction={v / Math.max(1, arr[0][1])}
                color={AKSEN_TILE.indigo.bar}
              />
            ))}
          </div>
        </section>
      )}
    </div>
  );

  const dialogBersama = (
    <>
      <CatatPriveSheet
        open={formBuka}
        onClose={() => {
          setFormBuka(false);
          setEditing(null);
        }}
        editing={editing}
        riwayatTujuan={riwayatTujuan}
        labaBersihPeriode={labaBersihPeriode}
        sudahDitarikPeriode={totalPeriode}
        inspector={mac}
        onSaved={(m) => tampilToast(m)}
        onRequestDelete={(item) => setHapusTarget(item)}
      />
      <AlertDialog
        open={!!hapusTarget}
        onClose={() => !hapusBusy && setHapusTarget(null)}
        title="Hapus tarik profit?"
        description={`Catatan tarik profit “${hapusTarget?.tujuan ?? ""}” (${rupiah(hapusTarget?.nominal || 0)}) akan dihapus permanen dan saldo Posisi Dana akan disesuaikan otomatis.`}
        icon={<Trash2 />}
        iconColor="red"
        dismissible={!hapusBusy}
        actions={[
          { label: "Batal", role: "cancel", onClick: () => setHapusTarget(null), disabled: hapusBusy },
          { label: hapusBusy ? "Menghapus..." : "Hapus", role: "destructive", onClick: konfirmasiHapus, disabled: hapusBusy },
        ]}
      />
      <Toast
        open={Boolean(toast)}
        message={toast}
        tone={toast.startsWith("Gagal") ? "negative" : "positive"}
        onClose={() => setToast("")}
        zClassName="z-[400]"
      />
    </>
  );

  const kosongTeks = q
    ? `Tidak ada tarik profit yang cocok dengan “${cari.trim()}”.`
    : "Belum ada tarik profit (Prive) di periode ini.";

  /* ═════════ macOS 27 ═════════ */
  if (mac) {
    const semuaKolom: KolomData<PriveOwner>[] = [
      {
        key: "tgl",
        label: "Tanggal",
        width: "96px",
        sort: (d) => d.tanggal || "",
        render: (d) => <span className="tabular-nums text-label-2">{tglPendek(d.tanggal)}</span>,
      },
      {
        key: "tujuan",
        label: "Tujuan & catatan",
        sort: (d) => (d.tujuan || "").toLowerCase(),
        render: (d) => (
          <div className="min-w-0">
            <div className="truncate font-medium text-label" title={d.tujuan}>{d.tujuan}</div>
            {d.catatan && <div className="truncate text-caption text-label-2" title={d.catatan}>{d.catatan}</div>}
          </div>
        ),
      },
      {
        key: "sumber",
        label: "Sumber profit",
        width: "108px",
        sort: (d) => sumberProfitOf(d),
        render: (d) => <Pill tone="neutral">{SUMBER_PROFIT_LABEL[sumberProfitOf(d)]}</Pill>,
      },
      {
        key: "metode",
        label: "Diambil dari",
        width: "128px",
        sort: (d) => metodePrive(d),
        render: (d) =>
          metodePrive(d) === "TRANSFER" ? (
            <Pill color="blue">Rekening (TF)</Pill>
          ) : (
            <Pill color="mint">Kas Tunai</Pill>
          ),
      },
      {
        key: "nominal",
        label: "Nominal",
        width: "124px",
        align: "right",
        sort: (d) => d.nominal,
        render: (d) => <span className="font-semibold tabular-nums text-label">{rupiah(d.nominal)}</span>,
      },
    ];
    const kolom = tabelRingkas ? semuaKolom.filter((k) => k.key !== "sumber") : semuaKolom;

    return (
      <div className="space-y-3">
        <ToolbarSlot>
          <div className="order-1">{segmen}</div>
        </ToolbarSlot>
        {periode}

        {/* 3 kartu sejajar & 100% sama tinggi (sesuai prototype FigCraft Apple System Indigo) */}
        <div className="grid grid-cols-3 items-stretch gap-3">
          <StatTile
            className="h-full"
            label="Laba bersih periode"
            value={
              labaBersihPeriode === null ? (
                <span className="text-headline text-label-3">Menghitung…</span>
              ) : (
                <Amount value={labaBersihPeriode} size="title2" tone="neutral" fitAt={14} />
              )
            }
            sub="Murni Rental + Usaha (tanpa Prive)"
          />
          <StatTile
            className="h-full"
            accent={overLaba ? "orange" : "indigo"}
            label="Sudah ditarik (Prive)"
            value={<Amount value={totalPeriode} size="title2" tone="neutral" fitAt={14} />}
            sub={
              [
                labaBersihPeriode && labaBersihPeriode > 0 ? `${persen(rasioTarik * 100)} dari laba` : null,
                `TF ${rpShort(totalTf)} · Tunai ${rpShort(totalCash)}`,
              ]
                .filter(Boolean)
                .join(" · ")
            }
          />
          <StatTile
            className="h-full"
            label="Sisa profit ditahan"
            value={
              sisaProfit === null ? (
                <span className="text-headline text-label-3">Menghitung…</span>
              ) : (
                <Amount value={sisaProfit} size="title2" tone={overLaba ? "warning" : "positive"} fitAt={14} />
              )
            }
            sub={overLaba ? "Melebihi laba berjalan — cek modal" : "Aman · modal usaha tidak tergerus"}
          />
        </div>

        {/* Filter chips + Search + Monochrome CTA */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5">
            {(
              [
                { k: "SEMUA", l: `Semua (${itemsPeriode.length})` },
                { k: "TRANSFER", l: "Rekening (TF)" },
                { k: "CASH", l: "Kas Tunai" },
              ] as const
            ).map((f) => {
              const aktif = saring === f.k;
              return (
                <button
                  key={f.k}
                  type="button"
                  onClick={() => setSaring(f.k)}
                  className={`rounded-full px-3 py-1 text-caption font-medium transition ${
                    aktif
                      ? "bg-action text-action-label font-semibold"
                      : "bg-fill text-label-2 hover:text-label"
                  }`}
                >
                  {f.l}
                </button>
              );
            })}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <SearchField inputId="cari-prive" value={cari} onChange={setCari} placeholder="Cari tujuan atau catatan" className="w-56" />
            <Button variant="filled" size="sm" icon={<Plus />} onClick={bukaBaru}>
              Tarik profit
            </Button>
          </div>
        </div>

        <DataTable<PriveOwner>
          ariaLabel="Riwayat tarik profit owner"
          columns={kolom}
          groups={bulanan.map(([k, l]) => ({
            key: k,
            title: `${judulBulan(k)} · ${l.length} penarikan`,
            right: (
              <span className={`font-semibold tabular-nums ${AKSEN_TILE.indigo.iconText}`}>
                {rupiah(l.reduce((s, d) => s + d.nominal, 0))}
              </span>
            ),
            rows: l,
          }))}
          rowKey={(d) => d.id}
          selectedKey={pilihId}
          onSelect={(d) => bukaEdit(d)}
          onOpen={bukaEdit}
          menu={menuBaris}
          empty={kosongTeks}
        />

        <Footnote className="px-1">
          Tarik profit (Prive) hanya memotong saldo kas / rekening URBAN — tidak masuk Pengeluaran &amp; tidak mengurangi Laba Bersih. ⌘F cari · ⌘S simpan · Delete hapus.
        </Footnote>

        <InspectorIsi bawaan>
          <div className="p-3">{ringkasanInspector}</div>
        </InspectorIsi>
        {dialogBersama}
      </div>
    );
  }

  /* ═════════ iOS 27 (HP & iPad) ═════════ */
  const kartuGuardrailMobile = (
    <div className={`rounded-card p-4 space-y-2.5 ${overLaba ? AKSEN_TILE.orange.bg : AKSEN_TILE.indigo.bg}`}>
      <div className="flex items-center justify-between gap-2">
        <span className={`text-footnote font-semibold ${overLaba ? AKSEN_TILE.orange.iconText : AKSEN_TILE.indigo.iconText}`}>
          Sudah ditarik periode ini
        </span>
        {sisaProfit !== null && (
          <Pill tone={overLaba ? "warning" : "positive"}>{overLaba ? "Melebihi laba" : "Aman"}</Pill>
        )}
      </div>
      <div className="text-title1 font-bold tabular-nums text-label">{rupiah(totalPeriode)}</div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-fill">
        <div
          className="h-full rounded-full transition-[width] duration-500 ease-out motion-reduce:transition-none"
          style={{
            width: `${Math.max(totalPeriode > 0 ? 4 : 0, Math.min(100, rasioTarik * 100))}%`,
            background: overLaba ? AKSEN_TILE.orange.bar : AKSEN_TILE.indigo.bar,
          }}
        />
      </div>
      <div className="flex items-center justify-between gap-2 text-caption">
        <span className="text-label-2 tabular-nums">
          Laba bersih {labaBersihPeriode !== null ? `Rp ${rpShort(labaBersihPeriode)}` : "…"}
        </span>
        <span className={`font-semibold tabular-nums ${overLaba ? "text-warning" : "text-positive"}`}>
          Sisa ditahan {sisaProfit !== null ? `Rp ${rpShort(sisaProfit)}` : "…"}
        </span>
      </div>
      <p className="text-caption2 text-label-2">
        Tidak masuk Pengeluaran · memotong saldo Rekening / Tunai saja.
      </p>
    </div>
  );

  const daftarBulanMobile =
    bulanan.length === 0 ? (
      <EmptyState title={q ? "Tidak ditemukan" : "Belum ada tarik profit"}>{kosongTeks}</EmptyState>
    ) : (
      bulanan.map(([k, l]) => (
        <section key={k} className="space-y-1.5">
          <div className="flex items-end justify-between gap-3 px-4">
            <span className="text-footnote font-semibold uppercase tracking-wide text-label-2">{judulBulan(k)}</span>
            <span className={`text-footnote font-semibold tabular-nums ${AKSEN_TILE.indigo.iconText}`}>
              {rupiah(l.reduce((s, d) => s + d.nominal, 0))}
            </span>
          </div>
          <ListGroup>
            {l.map((d) => {
              const isTf = metodePrive(d) === "TRANSFER";
              return (
                <ContextMenu key={d.id} items={() => menuBaris(d)} label={d.tujuan} className="group/row">
                  <button
                    type="button"
                    onClick={() => bukaEdit(d)}
                    className={`flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill ${
                      split && pilihId === d.id ? "bg-tint/10" : ""
                    }`}
                  >
                    <span
                      className={`grid h-9 w-9 shrink-0 place-items-center rounded-tile text-caption2 font-bold ${
                        isTf
                          ? `${AKSEN_TILE.blue.iconBg} ${AKSEN_TILE.blue.iconText}`
                          : `${AKSEN_TILE.mint.iconBg} ${AKSEN_TILE.mint.iconText}`
                      }`}
                    >
                      {isTf ? "TF" : "KS"}
                    </span>
                    <span className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-callout font-medium text-label">{d.tujuan}</span>
                        <span className="mt-0.5 block truncate text-caption text-label-2">
                          {tglPendek(d.tanggal)} · {SUMBER_PROFIT_LABEL[sumberProfitOf(d)]}
                          {d.catatan ? ` · ${d.catatan}` : ""}
                        </span>
                      </span>
                      <span className="shrink-0 text-callout font-semibold tabular-nums text-label">
                        Rp {rpShort(d.nominal)}
                      </span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                    </span>
                  </button>
                </ContextMenu>
              );
            })}
          </ListGroup>
        </section>
      ))
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">{segmen}</div>
      {periode}
      <Button variant="filled" size="lg" block icon={<Plus />} onClick={bukaBaru}>
        Catat tarik profit (Prive)
      </Button>
      {kartuGuardrailMobile}
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 no-scrollbar">
        {(
          [
            { k: "SEMUA", l: `Semua (${itemsPeriode.length})` },
            { k: "TRANSFER", l: `Rekening (${itemsPeriode.filter((d) => metodePrive(d) === "TRANSFER").length})` },
            { k: "CASH", l: `Kas Tunai (${itemsPeriode.filter((d) => metodePrive(d) === "CASH").length})` },
          ] as const
        ).map((f) => {
          const aktif = saring === f.k;
          return (
            <button
              key={f.k}
              type="button"
              onClick={() => setSaring(f.k)}
              className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-footnote font-medium transition ${
                aktif ? "bg-action text-action-label font-semibold" : "bg-fill text-label-2"
              }`}
            >
              {f.l}
            </button>
          );
        })}
      </div>
      {daftarBulanMobile}
      {dialogBersama}
    </div>
  );
};

export default PrivePanel;
