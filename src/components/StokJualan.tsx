import React, { useEffect, useMemo, useRef, useState } from "react";
import { AlertCircle, CheckCircle, ChevronRight, Clock, Copy, History, Info, Loader2, Package, ShoppingCart, TrendingUp, Truck, X } from "lucide-react";
import useStokData, { type StokKategori } from "../hooks/useStokData";
import { Kondisi, kondisiStok, stokBeririsan } from "../lib/posSales";
import { useProdukJualan } from "../lib/barangJualan";
import KondisiSwitch from "./KondisiSwitch";
import {
  Button, Card, ContextMenu, DataTable, EmptyState, Eyebrow, IconButton, InspectorIsi, Notice, notify, Pill, PickerRow, PopUpButton, SearchField, Sheet, Stepper, TextField,
  useDesktopMac, type KolomData, type MenuEntry,
} from "../ui";
import { KartuStok, StatusChip, StripStok, LABEL_STATUS, DOT_STATUS, type ItemStrip } from "./common/StokUI";
import {
  ALASAN_SHORT, StokLog, StokRow, StokStatus, buildStokRows, defaultMinStok, fmtWaktu, gantiNamaKategoriStok, isStale, pindahBarangStok,
  pulihkanStokJualanDariRiwayat, rapikanNamaStok, restockText, saveMinStok, shortName, soldMap, useMinStok, useStokLog, STALE_DAYS, kunciStok } from "../lib/stokJualan";
import { buildStokReport, compareNatural } from "../lib/stokReport";

/**
 * STOK JUALAN — pantau & atur kategori (owner & admin, mobile-first).
 *
 * Jumlah stok TIDAK diubah di halaman ini. Satu jalur: Stok › Atur stok (owner; stok masuk dengan
 * modal & pengeluaran, koreksi) dan otomatis berkurang dari penjualan kasir — supaya stok, modal,
 * dan pengeluaran selalu sinkron.
 * Di sini: ringkasan habis / menipis / aman, daftar belanja, salin laporan, riwayat, stok minimum,
 * dan (owner) pindah barang ke kategori lain / ganti nama kategori.
 */
type Filter = "semua" | StokStatus | "cek";
// Urutan daftar: barang ready di atas (menipis dulu, lalu aman), stok habis paling bawah
const STATUS_RANK: Record<StokStatus, number> = { menipis: 0, aman: 1, habis: 2 };
const ALASAN_COLOR: Record<string, string> = {
  masuk: "text-positive",
  terjual: "text-tint",
  rusak: "text-negative",
  koreksi: "text-label-2",
};

async function salinTeksFallback(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* lanjut execCommand */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

async function shareOrCopy(text: string, okMsg: string) {
  try {
    if (navigator.share && /android|iphone|ipad/i.test(navigator.userAgent)) {
      await navigator.share({ text });
      return;
    }
    const ok = await salinTeksFallback(text);
    notify(ok ? okMsg : "Gagal menyalin teks. Coba lagi.", ok ? "positive" : "warning");
  } catch (e: any) {
    if (e?.name === "AbortError") return;
    const ok = await salinTeksFallback(text);
    notify(ok ? okMsg : "Gagal menyalin teks. Coba lagi.", ok ? "positive" : "warning");
  }
}

const dayLabel = (ts: number) => {
  const d = new Date(ts), t = new Date();
  const same = (a: Date, b: Date) => a.toDateString() === b.toDateString();
  const y = new Date(); y.setDate(t.getDate() - 1);
  if (same(d, t)) return "Hari ini";
  if (same(d, y)) return "Kemarin";
  return d.toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long" });
};

const LogRow: React.FC<{ l: StokLog; showItem?: boolean }> = ({ l, showItem = true }) => (
  <div className="px-4 py-3 flex items-start gap-3 border-t border-sep first:border-t-0">
    <div className={`w-12 shrink-0 text-right text-subhead font-bold tabular-nums ${l.delta > 0 ? "text-positive" : "text-negative"}`}>
      {l.delta > 0 ? `+${l.delta}` : l.delta}
    </div>
    <div className="min-w-0 flex-1">
      {showItem && <div className="text-footnote font-semibold text-label truncate">{l.item}</div>}
      <div className="text-caption text-label-2 truncate">
        <span className={`font-semibold ${ALASAN_COLOR[l.alasan] || ""}`}>{ALASAN_SHORT[l.alasan] || l.alasan}</span>
        {" · "}{l.sebelum} → {l.sesudah}{" · "}{shortName(l.oleh)}{" · "}
        {new Date(l.ts).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(".", ":")}
      </div>
      {showItem && <div className="text-caption2 text-label-3 truncate">{l.kategori}</div>}
      {l.catatan && <div className="text-caption2 italic text-label-2 truncate">“{l.catatan}”</div>}
    </div>
  </div>
);

const StokJualan: React.FC<{ isOwner?: boolean; onAturStok?: () => void }> = ({ isOwner, onAturStok }) => {
  const { stokState, stokLoaded, masterLoaded, masterCategories } = useStokData();
  const minMap = useMinStok();
  const { logs, loading: logsLoading } = useStokLog(400);
  // Riwayat perubahan stok dibuka sebagai lembar (bukan segmen kedua) — satu lapis navigasi
  const [riwayatOpen, setRiwayatOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("semua");
  const [cari, setCari] = useState("");
  const [selected, setSelected] = useState<StokRow | null>(null);
  const [ubahKategori, setUbahKategori] = useState<string | null>(null);
  const mac = useDesktopMac();
  // Desktop: saring per kategori (pop-up button di bar filter)
  const [kat, setKat] = useState("");

  const kategoriJualan: StokKategori[] = Array.isArray(masterCategories?.jualan) ? masterCategories.jualan : [];
  const dataJualan = (stokState?.jualan || {}) as Record<string, Record<string, any>>;

  const { products, loaded: productsLoaded } = useProdukJualan();
  const recoveryTried = useRef(false);
  useEffect(() => {
    if (!isOwner || !stokLoaded || !masterLoaded || !productsLoaded || recoveryTried.current || Object.keys(dataJualan).length > 0 || !products.length) return;
    recoveryTried.current = true;
    pulihkanStokJualanDariRiwayat(products).catch((e) => console.warn("Pemulihan stok dari riwayat gagal:", e));
  }, [isOwner, stokLoaded, masterLoaded, productsLoaded, dataJualan, products]);
  const [kondisi, setKondisi] = useState<Kondisi>("BARU");
  useEffect(() => setKat(""), [kondisi]);
  // Desktop: ⌘F / Ctrl+F → kolom cari
  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f") {
        const el = document.getElementById("cari-stok-jualan") as HTMLInputElement | null;
        if (!el) return;
        e.preventDefault();
        el.focus();
        el.select();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac]);
  const rowsAll = useMemo(() => buildStokRows(kategoriJualan, dataJualan, minMap), [kategoriJualan, dataJualan, minMap]);
  // Halaman Baru / Seken
  const kondisiOf = (r: { kategori: string; item: string }) => kondisiStok(r.kategori, r.item, products);
  const rows = useMemo(() => rowsAll.filter((r) => kondisiOf(r) === kondisi), [rowsAll, products, kondisi]); // eslint-disable-line react-hooks/exhaustive-deps
  // Produk kasir yang memakai barang stok ini (kosong = "Stok tanpa produk" di Stok › Atur stok)
  const produkDari = (r: { kategori: string; item: string }) => products.filter((p) => stokBeririsan(p.stokRef, r)).map((p) => p.name);
  const sold30 = useMemo(() => soldMap(logs, 30), [logs]);
  const catatanOf = (r: { kategori: string; item: string }) => String(dataJualan?.[r.kategori]?.[r.item]?.catatan || "");

  // ---------- Ringkasan & daftar ----------
  const cocokFilter = (r: StokRow, f: Filter = filter) => (f === "semua" ? true : f === "cek" ? isStale(r.lastTs) : r.status === f);
  // Ringkasan = SELURUH barang jualan (baru + seken), sama seperti Stok › Atur stok
  const count = {
    habis: rowsAll.filter((r) => cocokFilter(r, "habis")).length,
    menipis: rowsAll.filter((r) => cocokFilter(r, "menipis")).length,
    aman: rowsAll.filter((r) => cocokFilter(r, "aman")).length,
    cek: rowsAll.filter((r) => cocokFilter(r, "cek")).length,
  };
  // Angka di saklar Baru / Seken mengikuti filter ringkasan yang aktif
  const kondisiCount = {
    BARU: rowsAll.filter((r) => kondisiOf(r) === "BARU" && cocokFilter(r)).length,
    SEKEN: rowsAll.filter((r) => kondisiOf(r) === "SEKEN" && cocokFilter(r)).length,
  };
  const pilihFilter = (f: Filter) => {
    const next = filter === f ? "semua" : f;
    setFilter(next);
    // Halaman ini tidak punya barang dengan status itu tapi halaman lain punya -> pindah ke sana
    if (next !== "semua") {
      const lain: Kondisi = kondisi === "BARU" ? "SEKEN" : "BARU";
      const di = (k: Kondisi) => rowsAll.filter((r) => kondisiOf(r) === k && cocokFilter(r, next)).length;
      if (!di(kondisi) && di(lain)) setKondisi(lain);
    }
  };
  const perluBeli = useMemo(() => rows.filter((r) => r.status !== "aman"), [rows]);
  const perluBeliSorted = useMemo(
    () => [...perluBeli].sort((x, y) => STATUS_RANK[y.status] - STATUS_RANK[x.status] || compareNatural(x.item, y.item)),
    [perluBeli]
  );

  const terlaris = useMemo(
    () =>
      Array.from(sold30.entries())
        .filter(([k]) => kondisiStok(k.split("||")[0], k.split("||")[1], products) === kondisi)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k, n]) => ({ item: k.split("||")[1], kategori: k.split("||")[0], n })),
    [sold30, products, kondisi]
  );

  const q = cari.trim().toLowerCase();
  const visible = rows
    .filter((r) => cocokFilter(r))
    .filter((r) => !q || r.item.toLowerCase().includes(q) || r.kategori.toLowerCase().includes(q) || catatanOf(r).toLowerCase().includes(q));
  const grouped = kategoriJualan
    .map((c) => ({
      kategori: c.kategori,
      items: visible
        .filter((r) => r.kategori === c.kategori)
        .sort((a, b) => STATUS_RANK[a.status] - STATUS_RANK[b.status] || compareNatural(a.item, b.item)),
    }))
    .filter((g) => g.items.length);

  const logsByDay = useMemo(() => {
    const m = new Map<string, StokLog[]>();
    logs.slice(0, 150).forEach((l) => {
      const k = dayLabel(l.ts);
      m.set(k, [...(m.get(k) || []), l]);
    });
    return Array.from(m.entries());
  }, [logs]);

  const tiles: (ItemStrip & { key: Filter })[] = [
    { key: "habis", title: "Habis", value: count.habis, sub: "harus beli", cls: "text-negative", icon: <AlertCircle /> },
    { key: "menipis", title: "Menipis", value: count.menipis, sub: "di bawah minimum", cls: "text-warning", icon: <AlertCircle /> },
    { key: "aman", title: "Aman", value: count.aman, sub: "stok cukup", cls: "text-positive", icon: <CheckCircle /> },
    { key: "cek", title: "Perlu dicek", value: count.cek, sub: `> ${STALE_DAYS} hari tak berubah`, cls: "text-label", icon: <Clock /> },
  ];

  const salinBelanja = () => shareOrCopy(restockText(rows), "Daftar belanja disalin");
  const salinLaporan = () => shareOrCopy(buildStokReport(kategoriJualan, dataJualan as any), "Laporan stok disalin");
  const menuBarang = (r: StokRow): MenuEntry[] => [
    { label: "Lihat detail", icon: <Info />, onSelect: () => setSelected(r) },
    ...(onAturStok ? [{ label: "Buka Atur stok", icon: <Package />, onSelect: onAturStok }] : []),
    "separator" as const,
    {
      label: "Salin nama barang",
      icon: <Copy />,
      onSelect: () => { salinTeksFallback(r.item).then((ok) => notify(ok ? "Nama barang disalin" : "Gagal menyalin teks.", ok ? "positive" : "warning")); },
    },
  ];

  if (!stokLoaded || !masterLoaded) {
    return <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-label-3" /></div>;
  }

  const rowTerpilih = selected ? rowsAll.find((r) => kunciStok(r) === kunciStok(selected)) || selected : null;
  const pcs = (list: StokRow[]) => list.reduce((s, r) => s + r.jumlah, 0);
  const tombolUbahKategori = (kategori: string, cls: string) =>
    isOwner ? (
      <button type="button" onClick={() => setUbahKategori(kategori)} aria-label={`Ganti nama kategori ${kategori}`} className={cls}>
        Ubah
      </button>
    ) : null;
  const catatanKaki = (
    <p className="text-center text-caption text-label-3 px-4 leading-snug">
      {isOwner ? (
        <>
          {mac ? "Klik barang untuk detail di panel kanan, klik kanan untuk menu." : "Ketuk barang untuk lihat riwayat, atur stok minimum, atau pindah kategori; tekan lama untuk menu."} Jumlah stok diubah lewat{" "}
          {onAturStok ? (
            <button type="button" onClick={onAturStok} className="font-semibold text-tint active:opacity-60">Atur stok</button>
          ) : (
            "Atur stok"
          )}
          .
        </>
      ) : (
        `${mac ? "Klik" : "Ketuk"} barang untuk lihat riwayat. Stok berkurang otomatis dari kasir; penambahan & koreksi diatur owner.`
      )}
    </p>
  );
  const kosong =
    filter === "habis" || filter === "menipis"
      ? `Tidak ada barang ${kondisi === "BARU" ? "baru" : "seken"} dengan status ini`
      : "Tidak ada barang yang cocok.";

  // ================= DESKTOP (macOS) =================
  if (mac) {
    const grupMac = grouped.filter((g) => !kat || g.kategori === kat);
    const jumlahTampil = grupMac.reduce((s, g) => s + g.items.length, 0);
    const kolom: KolomData<StokRow>[] = [
      {
        key: "item",
        label: "Barang",
        sort: (r) => r.item,
        render: (r) => {
          const note = catatanOf(r);
          return (
            <span className="flex min-w-0 items-center gap-2" title={note ? `${r.item} — “${note}”` : r.item}>
              <span className={`h-2 w-2 shrink-0 rounded-full ${DOT_STATUS[r.status]}`} aria-hidden />
              <span className="truncate font-medium">{r.item}</span>
              {note && <span className="min-w-0 truncate text-caption italic text-warning">“{note}”</span>}
              {isOwner && !produkDari(r).length && <span className="shrink-0 text-caption text-warning">tanpa produk</span>}
            </span>
          );
        },
      },
      {
        key: "status",
        label: "Status",
        width: "112px",
        sort: (r) => STATUS_RANK[r.status],
        render: (r) => (r.status === "aman" ? <span className="text-label-2">{LABEL_STATUS.aman}</span> : <StatusChip status={r.status} kurang={r.kurang} />),
      },
      { key: "stok", label: "Stok", width: "52px", align: "right", sort: (r) => r.jumlah, render: (r) => <span className={r.jumlah > 0 ? "font-semibold" : "text-label-3"}>{r.jumlah}</span> },
      { key: "min", label: "Min", width: "44px", align: "right", sort: (r) => r.min, render: (r) => <span className="text-label-2">{r.min}</span> },
      {
        key: "laku",
        label: "Laku 30 hr",
        width: "80px",
        align: "right",
        sort: (r) => sold30.get(kunciStok(r)) || 0,
        render: (r) => { const n = sold30.get(kunciStok(r)) || 0; return n ? n : <span className="text-label-3">—</span>; },
      },
      {
        key: "jalan",
        label: "Di jalan",
        width: "64px",
        align: "right",
        sort: (r) => r.dalamPerjalanan,
        render: (r) =>
          r.dalamPerjalanan > 0 ? (
            <span className="inline-flex items-center gap-1 font-medium text-warning"><Truck className="h-3 w-3" aria-hidden />{r.dalamPerjalanan}</span>
          ) : (
            <span className="text-label-3">—</span>
          ),
      },
      {
        key: "waktu",
        label: "Diperbarui",
        width: "112px",
        sort: (r) => r.lastTs || 0,
        render: (r) => <span className={isStale(r.lastTs) ? "text-warning" : "text-label-2"}>{fmtWaktu(r.lastTs)}</span>,
      },
    ];
    const opsiKategori = [
      { key: "", label: "Semua kategori" },
      ...kategoriJualan.filter((c) => rows.some((r) => r.kategori === c.kategori)).map((c) => ({ key: c.kategori, label: c.kategori })),
    ];
    return (
      <div className="space-y-3">
        <StripStok items={tiles} active={filter} onPilih={(k) => pilihFilter(k as Filter)} />

        <div className="flex flex-wrap items-center gap-2">
          <KondisiSwitch size="sm" value={kondisi} onChange={setKondisi} counts={kondisiCount} />
          <PopUpButton label="Kategori" value={kat} options={opsiKategori} onChange={setKat} />
          <span className="text-caption text-label-2 tabular-nums">{jumlahTampil} barang</span>
          <div className="ml-auto flex items-center gap-2">
            <SearchField inputId="cari-stok-jualan" value={cari} onChange={setCari} placeholder="Cari barang" className="w-44" />
            <IconButton label="Salin laporan stok" variant="gray" size="sm" onClick={salinLaporan}><Copy /></IconButton>
            <IconButton label="Riwayat stok" variant="gray" size="sm" onClick={() => setRiwayatOpen(true)}><History /></IconButton>
            <Button variant="filled" size="sm" icon={<ShoppingCart />} disabled={!perluBeli.length} onClick={salinBelanja}>
              Daftar belanja · {perluBeli.length}
            </Button>
          </div>
        </div>

        <DataTable<StokRow>
          ariaLabel="Stok jualan"
          columns={kolom}
          groups={grupMac.map((g) => ({
            key: g.kategori,
            title: g.kategori,
            right: (
              <>
                <span>{pcs(g.items)} pcs</span>
                {tombolUbahKategori(g.kategori, "font-medium text-tint hover:underline")}
              </>
            ),
            rows: g.items,
          }))}
          rowKey={kunciStok}
          selectedKey={selected ? kunciStok(selected) : null}
          onSelect={setSelected}
          menu={menuBarang}
          empty={kosong}
        />
        {catatanKaki}

        <InspectorIsi bawaan>
          <div className="space-y-5 p-3">
            <section className="space-y-2">
              <Eyebrow icon={<TrendingUp />}>Paling laku 30 hari</Eyebrow>
              {terlaris.length ? (
                <ol className="divide-y divide-sep overflow-hidden rounded-tile bg-fill/40">
                  {terlaris.map((t, i) => (
                    <li key={t.kategori + t.item} className="flex items-center gap-2 px-2.5 py-1.5">
                      <span className="w-4 shrink-0 text-caption font-semibold tabular-nums text-label-3">{i + 1}</span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-callout font-medium text-label">{t.item}</span>
                        <span className="block truncate text-caption text-label-2">{t.kategori}</span>
                      </span>
                      <span className="shrink-0 text-callout font-semibold tabular-nums text-label">{t.n}</span>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-caption text-label-2">Belum ada penjualan {kondisi === "BARU" ? "barang baru" : "barang seken"} dalam 30 hari.</p>
              )}
            </section>
            <section className="space-y-2">
              <Eyebrow icon={<ShoppingCart />}>Perlu dibeli · {perluBeli.length}</Eyebrow>
              {perluBeli.length ? (
                <ul className="divide-y divide-sep overflow-hidden rounded-tile bg-fill/40">
                  {perluBeliSorted.map((r) => (
                      <li key={kunciStok(r)}>
                        <button type="button" onClick={() => setSelected(r)} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left hover:bg-fill/70">
                          <span className={`h-2 w-2 shrink-0 rounded-full ${DOT_STATUS[r.status]}`} aria-hidden />
                          <span className="min-w-0 flex-1 truncate text-callout text-label">{r.item}</span>
                          <span className="shrink-0 text-caption font-semibold tabular-nums text-label-2">beli {Math.max(1, r.kurang)}</span>
                        </button>
                      </li>
                    ))}
                </ul>
              ) : (
                <p className="text-caption text-label-2">Semua barang {kondisi === "BARU" ? "baru" : "seken"} stoknya cukup.</p>
              )}
            </section>
          </div>
        </InspectorIsi>
      <Sheet
        open={riwayatOpen}
        onClose={() => setRiwayatOpen(false)}
        size="lg"
        variant="grouped"
        title="Riwayat stok jualan"
        subtitle="Stok masuk, koreksi, dan terjual di kasir"
      >
        <div className="space-y-3">
          {logsLoading ? (
            <div className="text-center text-footnote text-label-2 py-10">Memuat riwayat…</div>
          ) : logsByDay.length === 0 ? (
            <EmptyState icon={<History />} title="Belum ada riwayat">
              Riwayat tercatat setiap kali stok masuk atau dikoreksi di Atur Stok, dan saat terjual di kasir.
            </EmptyState>
          ) : (
            logsByDay.map(([day, list]) => (
              <div key={day} className="space-y-1.5">
                <div className="px-1">
                  <Eyebrow>{day}</Eyebrow>
                </div>
                <Card flush>
                  {list.map((l) => <LogRow key={l.id} l={l} />)}
                </Card>
              </div>
            ))
          )}
        </div>
      </Sheet>

      {selected && rowTerpilih && (
        <ItemSheet
          key={kunciStok(rowTerpilih)}
          row={rowTerpilih}
          catatan={catatanOf(rowTerpilih)}
          logs={logs.filter((l) => l.kategori === rowTerpilih.kategori && l.item === rowTerpilih.item)}
          produk={produkDari(rowTerpilih)}
          cats={kategoriJualan}
          isOwner={isOwner}
          onPindah={(ke) => setSelected({ ...rowTerpilih, ...ke })}
          onClose={() => setSelected(null)}
        />
      )}

      {ubahKategori && (
        <KategoriSheet
          kategori={ubahKategori}
          items={kategoriJualan.find((c) => c.kategori === ubahKategori)?.items || []}
          onClose={() => setUbahKategori(null)}
        />
      )}
      </div>
    );
  }

  // ================= HP & TABLET (iOS) =================
  return (
    <div className="space-y-3">
      {/* Ringkasan seluruh barang jualan (baru + seken) — satu baris, ketuk = filter */}
      <StripStok items={tiles} active={filter} onPilih={(k) => pilihFilter(k as Filter)} />

      {/* Aksi: satu baris, tinggi sama */}
      <div className="flex items-center gap-2">
        <Button variant="filled" size="md" className="min-w-0 flex-1" disabled={!perluBeli.length} icon={<ShoppingCart />} onClick={salinBelanja}>
          Daftar Belanja ({perluBeli.length})
        </Button>
        <IconButton label="Salin laporan stok" variant="gray" size="lg" onClick={salinLaporan} className="bg-surface ring-1 ring-edge">
          <Copy />
        </IconButton>
        <IconButton label="Riwayat stok" variant="gray" size="lg" onClick={() => setRiwayatOpen(true)} className="bg-surface ring-1 ring-edge">
          <History />
        </IconButton>
      </div>

      {terlaris.length > 0 && filter === "semua" && !q && (
        <Card>
          <div className="mb-2.5">
            <Eyebrow icon={<TrendingUp />}>Paling laku 30 hari</Eyebrow>
          </div>
          <div className="flex gap-2 overflow-x-auto no-scrollbar">
            {terlaris.map((t) => (
              <div key={t.kategori + t.item} className="shrink-0 rounded-field bg-fill px-3 py-2">
                <div className="text-footnote font-semibold text-label whitespace-nowrap">{t.item}</div>
                <div className="text-caption2 text-label-2 whitespace-nowrap tabular-nums">{t.n} terjual · {t.kategori}</div>
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Cari + Baru/Seken: melekat di bawah header saat menggulir */}
      <div className="sticky top-[calc(var(--app-header-live,148px)+8px)] z-20 -mx-1 flex items-center gap-2 rounded-full p-1 apple-bar ring-1 ring-edge shadow-card">
        <SearchField value={cari} onChange={setCari} placeholder="Cari barang…" className="min-w-0 flex-1 bg-transparent" />
        <KondisiSwitch size="sm" value={kondisi} onChange={setKondisi} counts={kondisiCount} className="shrink-0" />
      </div>

      {filter !== "semua" && (
        <button
          type="button"
          onClick={() => setFilter("semua")}
          className="hit-44 h-8 px-3 rounded-full bg-tint/15 text-tint text-caption font-semibold inline-flex items-center gap-1.5"
        >
          Filter: {tiles.find((t) => t.key === filter)?.title} <X className="w-3.5 h-3.5" />
        </button>
      )}

      {grouped.length === 0 ? (
        <EmptyState title={kosong} />
      ) : (
        grouped.map((g) => (
          <KartuStok
            key={g.kategori}
            judul={g.kategori}
            kanan={
              <span className="flex items-center gap-1">
                <span className="tabular-nums">{pcs(g.items)} pcs</span>
                {tombolUbahKategori(g.kategori, "-my-3 -mr-2 h-11 px-2 text-caption font-semibold text-tint active:opacity-60")}
              </span>
            }
          >
            <div className="divide-y divide-sep">
              {g.items.map((r) => {
                const sold = sold30.get(kunciStok(r)) || 0;
                const note = catatanOf(r);
                return (
                  <ContextMenu key={kunciStok(r)} items={() => menuBarang(r)} label={r.item}>
                    <button
                      type="button"
                      onClick={() => setSelected(r)}
                      className="w-full min-h-[56px] pl-4 pr-3 py-2.5 flex items-center gap-3 text-left active:bg-fill transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${DOT_STATUS[r.status]}`} aria-hidden />
                          <span className="text-subhead font-semibold text-label truncate">{r.item}</span>
                        </div>
                        {note && <div className="text-caption2 italic text-warning truncate pl-4">“{note}”</div>}
                        <div className="mt-0.5 pl-4 flex items-center flex-wrap gap-1.5 min-w-0">
                          {r.status !== "aman" && <StatusChip status={r.status} kurang={r.kurang} />}
                          {r.dalamPerjalanan > 0 && (
                            <Pill tone="warning" icon={<Truck className="w-3 h-3" />} className="tabular-nums shrink-0">
                              {r.dalamPerjalanan} di jalan
                            </Pill>
                          )}
                          <span className="text-caption2 text-label-3 truncate">
                            min {r.min}{sold ? ` · ${sold} laku/30h` : ""} · <span className={isStale(r.lastTs) ? "text-warning" : ""}>{fmtWaktu(r.lastTs)}</span>
                            {isOwner && !produkDari(r).length ? " · tanpa produk" : ""}
                          </span>
                        </div>
                      </div>
                      <span className={`text-headline font-semibold tabular-nums ${r.jumlah > 0 ? "text-label" : "text-label-3"}`}>{r.jumlah}</span>
                      <ChevronRight className="w-4 h-4 text-label-3 shrink-0" aria-hidden />
                    </button>
                  </ContextMenu>
                );
              })}
            </div>
          </KartuStok>
        ))
      )}
      {catatanKaki}

      <Sheet
        open={riwayatOpen}
        onClose={() => setRiwayatOpen(false)}
        size="lg"
        variant="grouped"
        title="Riwayat stok jualan"
        subtitle="Stok masuk, koreksi, dan terjual di kasir"
      >
        <div className="space-y-3">
          {logsLoading ? (
            <div className="text-center text-footnote text-label-2 py-10">Memuat riwayat…</div>
          ) : logsByDay.length === 0 ? (
            <EmptyState icon={<History />} title="Belum ada riwayat">
              Riwayat tercatat setiap kali stok masuk atau dikoreksi di Atur Stok, dan saat terjual di kasir.
            </EmptyState>
          ) : (
            logsByDay.map(([day, list]) => (
              <div key={day} className="space-y-1.5">
                <div className="px-1">
                  <Eyebrow>{day}</Eyebrow>
                </div>
                <Card flush>
                  {list.map((l) => <LogRow key={l.id} l={l} />)}
                </Card>
              </div>
            ))
          )}
        </div>
      </Sheet>

      {selected && rowTerpilih && (
        <ItemSheet
          key={kunciStok(rowTerpilih)}
          row={rowTerpilih}
          catatan={catatanOf(rowTerpilih)}
          logs={logs.filter((l) => l.kategori === rowTerpilih.kategori && l.item === rowTerpilih.item)}
          produk={produkDari(rowTerpilih)}
          cats={kategoriJualan}
          isOwner={isOwner}
          onPindah={(ke) => setSelected({ ...rowTerpilih, ...ke })}
          onClose={() => setSelected(null)}
        />
      )}

      {ubahKategori && (
        <KategoriSheet
          kategori={ubahKategori}
          items={kategoriJualan.find((c) => c.kategori === ubahKategori)?.items || []}
          onClose={() => setUbahKategori(null)}
        />
      )}
    </div>
  );
};

const KATEGORI_BARU = "__baru__";

const ItemSheet: React.FC<{
  row: StokRow;
  catatan: string;
  logs: StokLog[];
  produk: string[];
  cats: StokKategori[];
  isOwner?: boolean;
  onPindah: (ke: { kategori: string; item: string }) => void;
  onClose: () => void;
}> = ({ row, catatan, logs, produk, cats, isOwner, onPindah, onClose }) => {
  const [min, setMin] = useState(row.min);
  const [saving, setSaving] = useState(false);
  const [tujuan, setTujuan] = useState(row.kategori);
  const [namaBaru, setNamaBaru] = useState("");
  const [pindahSaving, setPindahSaving] = useState(false);
  const [errPindah, setErrPindah] = useState("");
  useEffect(() => { setTujuan(row.kategori); setNamaBaru(""); setErrPindah(""); }, [row.kategori]);
  const since = Date.now() - 30 * 86400000;
  const recent = logs.filter((l) => l.ts >= since);
  const terjual = recent.filter((l) => l.alasan === "terjual").reduce((s, l) => s - Math.min(0, l.delta), 0);
  const masuk = recent.filter((l) => l.alasan === "masuk").reduce((s, l) => s + Math.max(0, l.delta), 0);
  const kategoriTujuan = tujuan === KATEGORI_BARU ? rapikanNamaStok(namaBaru) : tujuan;
  const bisaPindah = !!kategoriTujuan && kategoriTujuan !== row.kategori;

  const simpanMin = async () => {
    setSaving(true);
    try { await saveMinStok(row.kategori, row.item, min); notify("Stok minimum disimpan", "positive"); }
    catch (e: any) { notify("Gagal menyimpan: " + (e?.message || e), "negative"); }
    finally { setSaving(false); }
  };

  const pindah = async () => {
    if (!bisaPindah) return;
    setPindahSaving(true);
    setErrPindah("");
    try {
      const ke = await pindahBarangStok({ kategori: row.kategori, item: row.item }, { kategori: kategoriTujuan, item: row.item });
      if (ke) onPindah(ke);
      notify(`Dipindah ke ${ke?.kategori || kategoriTujuan}`, "positive");
    } catch (e: any) {
      setErrPindah(e?.message || String(e));
    } finally {
      setPindahSaving(false);
    }
  };

  return (
    <Sheet
      open
      onClose={() => !pindahSaving && onClose()}
      title={row.item}
      subtitle={catatan ? `${row.kategori} · “${catatan}”` : row.kategori}
      size="sm"
      variant="grouped"
      zClassName="z-[320]"
      inspector
    >
      <div className="space-y-3.5 desk:space-y-3">
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-tile apple-tile ring-1 ring-edge p-3 text-center desk:p-2">
            <div className="text-title2 font-bold text-label tabular-nums desk:text-title3">{row.jumlah}</div>
            <div className="mt-1 flex justify-center">
              <Pill tone={row.status === "habis" ? "negative" : row.status === "menipis" ? "warning" : "positive"}>
                {LABEL_STATUS[row.status]}
              </Pill>
            </div>
          </div>
          <div className="rounded-tile apple-tile ring-1 ring-edge p-3 text-center desk:p-2">
            <div className="text-title2 font-bold text-tint tabular-nums desk:text-title3">{terjual}</div>
            <div className="text-caption2 font-semibold text-label-2 mt-1">terjual 30h</div>
          </div>
          <div className="rounded-tile apple-tile ring-1 ring-edge p-3 text-center desk:p-2">
            <div className="text-title2 font-bold text-positive tabular-nums desk:text-title3">{masuk}</div>
            <div className="text-caption2 font-semibold text-label-2 mt-1">masuk 30h</div>
          </div>
        </div>

        {row.dalamPerjalanan > 0 && (
          <Notice tone="warning">
            <b className="font-semibold text-label">{row.dalamPerjalanan} unit masih dalam perjalanan</b> dari supplier (di toko:{" "}
            <b className="font-semibold text-label tabular-nums">{Math.max(0, row.jumlah - row.dalamPerjalanan)} unit</b>). Saat salin Laporan Usaha akan otomatis tertulis{" "}
            <b className="font-semibold text-label">(⚠️ {row.dalamPerjalanan} UNIT DALAM PERJALANAN)</b>.
            {isOwner ? " Ubah status menjadi Sudah sampai lewat Stok › Atur stok." : ""}
          </Notice>
        )}

        {catatan && (
          <Card>
            <div className="text-footnote font-bold text-label">Keterangan</div>
            <div className="mt-1 text-subhead text-label-2 leading-snug">{catatan}</div>
          </Card>
        )}

        <Card>
          <div className="text-footnote font-bold text-label">Dijual di kasir sebagai</div>
          {produk.length ? (
            <div className="mt-1 space-y-0.5">
              {produk.map((n) => <div key={n} className="text-subhead text-label">{n}</div>)}
            </div>
          ) : (
            <div className="mt-1 text-caption text-warning">
              Belum ada produknya, jadi barang ini belum bisa dijual.{isOwner ? " Buat lewat Stok › Atur stok › Stok tanpa produk." : ""}
            </div>
          )}
        </Card>

        <Card>
          <div className="text-footnote font-bold text-label">Stok minimum</div>
          <div className="text-caption text-label-2 mb-3">
            Di bawah angka ini barang ditandai “Menipis” & masuk Daftar Belanja. Bawaan: {defaultMinStok(row.kategori)}.
          </div>
          {isOwner ? (
            <div className="flex items-center gap-2">
              <Stepper size="sm" value={min} onChange={setMin} min={0} max={999} ariaLabel="stok minimum" />
              <Button variant="filled" size="sm" loading={saving} disabled={saving || min === row.min} onClick={simpanMin} className="ml-auto">
                Simpan
              </Button>
            </div>
          ) : (
            <div className="text-title2 font-bold tabular-nums text-label">
              {row.min} <span className="text-caption font-medium text-label-2">diatur owner</span>
            </div>
          )}
        </Card>

        {isOwner && (
          <Card>
            <div className="text-footnote font-bold text-label">Kategori</div>
            <div className="text-caption text-label-2 mb-3">
              Pindahkan barang ini ke kategori lain. Jumlah, produk, riwayat, modal, dan nota ikut pindah.
            </div>
            <div className="-mx-4 border-y border-sep sm:-mx-5 desk:-mx-4">
            <PickerRow
              title="Pindah ke"
              value={tujuan}
              onChange={(v) => { setTujuan(v); setErrPindah(""); }}
              options={[...cats.map((c) => ({ key: c.kategori, label: c.kategori })), { key: KATEGORI_BARU, label: "+ Kategori baru…" }]}
            />
            </div>
            {tujuan === KATEGORI_BARU && (
              <TextField
                wrapperClassName="mt-2"
                value={namaBaru}
                onChange={(e) => setNamaBaru(e.target.value.toUpperCase())}
                placeholder="NAMA KATEGORI BARU"
                autoCapitalize="characters"
                aria-label="Nama kategori baru"
              />
            )}
            {errPindah && <p className="mt-2 text-caption font-medium text-negative">{errPindah}</p>}
            <Button variant="tinted" size="md" block className="mt-2" loading={pindahSaving} disabled={!bisaPindah || pindahSaving} onClick={pindah}>
              {bisaPindah ? `Pindahkan ke ${kategoriTujuan}` : "Pindahkan"}
            </Button>
          </Card>
        )}

        <div>
          <div className="mb-2 px-1">
            <Eyebrow>Riwayat barang ini</Eyebrow>
          </div>
          {logs.length === 0 ? (
            <Card>
              <div className="text-footnote text-label-2">
                Belum ada riwayat. Terakhir diubah: {fmtWaktu(row.lastTs)}{row.lastBy ? ` oleh ${shortName(row.lastBy)}` : ""}.
              </div>
            </Card>
          ) : (
            <Card flush>
              {logs.slice(0, 20).map((l) => (
                <div key={l.id}>
                  <div className="px-4 pt-2 text-caption2 font-semibold text-label-3">{dayLabel(l.ts)}</div>
                  <LogRow l={l} showItem={false} />
                </div>
              ))}
            </Card>
          )}
        </div>

        <p className="text-center text-caption text-label-3 leading-snug px-2">
          {isOwner
            ? "Jumlah stok, nama, harga, dan hapus barang diatur lewat Stok › Atur stok."
            : "Stok berkurang otomatis dari kasir. Penambahan & koreksi diatur owner."}
        </p>
      </div>
    </Sheet>
  );
};

/** Ganti nama satu kategori stok jualan (owner). */
const KategoriSheet: React.FC<{ kategori: string; items: string[]; onClose: () => void }> = ({ kategori, items, onClose }) => {
  const [nama, setNama] = useState(kategori);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");
  const rapi = rapikanNamaStok(nama);

  const simpan = async () => {
    setSaving(true);
    setErr("");
    try {
      const baru = await gantiNamaKategoriStok(kategori, nama, items);
      onClose();
      notify(`Nama kategori jadi ${baru}`, "positive");
    } catch (e: any) {
      setErr(e?.message || String(e));
      setSaving(false);
    }
  };

  return (
    <Sheet
      open
      onClose={() => !saving && onClose()}
      title="Ganti nama kategori"
      subtitle={`${kategori} · ${items.length} barang`}
      size="sm"
      variant="grouped"
      zClassName="z-[320]"
      footer={
        <Button variant="filled" size="lg" block loading={saving} disabled={saving || !rapi || rapi === kategori} onClick={simpan}>
          Simpan
        </Button>
      }
    >
      <Card>
        <TextField
          label="Nama kategori"
          value={nama}
          onChange={(e) => { setNama(e.target.value.toUpperCase()); setErr(""); }}
          autoCapitalize="characters"
          error={err || undefined}
        />
        <p className="mt-2 text-caption text-label-2 leading-snug">
          Semua barang, produk, riwayat, dan nota di kategori ini ikut memakai nama baru. Kata BARU / SEKEN di nama kategori menentukan halaman Baru / Seken.
        </p>
      </Card>
    </Sheet>
  );
};

export default StokJualan;
