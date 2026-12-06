import React, { useEffect, useMemo, useState } from "react";
import { CalendarCheck2, CalendarClock, ChevronRight, History, Info, Pencil, Plus, Truck } from "lucide-react";
import {
  AKSEN_TILE,
  Button,
  Card,
  ContextMenu,
  InspectorIsi,
  useDesktopMac,
  useInspector,
  EmptyState,
  Eyebrow,
  IconButton,
  Notice,
  Pill,
  Sheet,
  SubTabs,
  cx,
  tile,
  DataTable,
  SearchField,
  type KolomData,
  type WarnaIkon,
} from "../../ui";
import { StripStok } from "../common/StokUI";
import KalenderMinggu from "./KalenderMinggu";
import { rpShort, rupiah } from "../../lib/format";
import { buildSewaTable } from "../../lib/priceLists";
import { daftarSewaBerjalan, jenisUnit } from "../../lib/sewa";
import type { HistoryItem, RowSewa } from "../../lib/types";
import {
  aktif,
  adaBentrokPenuh,
  cekBentrok,
  fmtHariTanggal,
  fmtJam,
  hitungEstimasiBooking,
  kelompokBooking,
  labelLamaBooking,
  LABEL_STATUS,
  mulaiBooking,
  perluDiingatkan,
  rentangBooking,
  tanggalKelompok,
  useKapasitasUnit,
  fmtWaktu,
  type BookingSewa,
  type KelompokBooking,
} from "../../lib/bookingSewa";
import BookingFormSheet from "./BookingFormSheet";
import BookingDetailSheet, { NADA_STATUS } from "./BookingDetailSheet";
import EstimasiBookingCard from "./EstimasiBookingCard";
import SlotKosongPanel, { type PrefillBookingSlot } from "./SlotKosongPanel";

const JUDUL_KELOMPOK: Record<KelompokBooking, string> = {
  LEWAT: "Lewat jam ambil",
  HARI_INI: "Hari ini",
  BESOK: "Besok",
  MINGGU_INI: "7 hari ke depan",
  NANTI: "Nanti",
  TANPA_JADWAL: "Tanpa jadwal",
};
const URUTAN: KelompokBooking[] = ["LEWAT", "HARI_INI", "BESOK", "MINGGU_INI", "NANTI", "TANPA_JADWAL"];

type FilterBooking = "SEMUA" | "HARI_INI" | "BELUM_DP" | "PERHATIAN";

const warnaJenisSewa = (jenisPS?: string): WarnaIkon => {
  const u = jenisUnit(jenisPS);
  if (u.konsol === "PS5") return "indigo";
  if (u.konsol === "PS4") return "blue";
  if (u.portabel) return "teal";
  if (u.hanyaTv) return "orange";
  return "gray";
};

const BarisBooking: React.FC<{
  b: BookingSewa;
  now: number;
  bentrok?: "penuh" | "mepet";
  kelompok?: KelompokBooking;
  onClick: () => void;
  riwayat?: boolean;
}> = ({ b, now, bentrok, kelompok, onClick, riwayat }) => {
  const m = mulaiBooking(b);
  const r = rentangBooking(b);
  const dp = b.dp && b.dp.nominal > 0 ? b.dp.nominal : 0;
  const ingat = !riwayat && perluDiingatkan(b, now);
  const isLewat = !riwayat && kelompok === "LEWAT";
  const isHariIni = !riwayat && kelompok === "HARI_INI";
  const warnaUnit = warnaJenisSewa(b.jenisPS);

  const selesaiTeks = (() => {
    if (!r) return "";
    const samaHari = new Date(r.mulai).toDateString() === new Date(r.selesai).toDateString();
    return samaHari ? `kembali ${fmtJam(r.selesai)}` : `kembali ${fmtHariTanggal(r.selesai)} ${fmtJam(r.selesai)}`;
  })();

  return (
    <button
      type="button"
      onClick={onClick}
      className="flex min-h-[68px] w-full items-center gap-3 px-3.5 py-3 text-left transition-colors hover:bg-fill/45 active:bg-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-tint desk:min-h-[44px] desk:px-2.5 desk:py-1.5"
    >
      {/* Lencana Hari + Tanggal + Jam (Apple iOS Calendar style) */}
      <span
        className={cx(
          "flex w-[86px] sm:w-[92px] shrink-0 flex-col items-center justify-center rounded-field px-2 py-1.5 ring-1 ring-inset desk:w-[84px] desk:py-0.5",
          isLewat
            ? "bg-warning/[0.12] ring-warning/25"
            : isHariIni
              ? "bg-tint/[0.10] ring-tint/20"
              : "bg-fill/85 ring-black/[0.04] dark:ring-white/[0.06]"
        )}
      >
        <span
          className={cx(
            "truncate max-w-full text-caption2 font-semibold leading-tight",
            isLewat ? "text-warning" : isHariIni ? "text-tint" : "text-label-2"
          )}
        >
          {m !== null ? fmtHariTanggal(m) : "Tanpa tgl"}
        </span>
        <span
          className={cx(
            "mt-0.5 text-headline font-bold tabular-nums leading-tight",
            isLewat ? "text-warning" : "text-label"
          )}
        >
          {b.jam ? b.jam.replace(":", ".") : "—"}
        </span>
      </span>

      {/* Identitas penyewa, unit & kembali — 2 tingkat, status di baris bawah (tidak terpotong) */}
      <span className="min-w-0 flex-1 space-y-0.5">
        <span className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-subhead font-semibold text-label">{b.nama || "Tanpa nama"}</span>
          {b.antar && <Truck aria-label="Diantar" className="h-3.5 w-3.5 shrink-0 text-label-2" />}
        </span>
        <span className="flex min-w-0 items-center gap-1.5 text-caption text-label-2">
          <span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: AKSEN_TILE[warnaUnit].bar }} />
          <span className="min-w-0">
            <strong className="font-semibold text-label">{b.jenisPS}</strong>
            {" · "}
            {labelLamaBooking(b).toLowerCase()}
            {b.antar ? " · antar" : ""}
          </span>
        </span>
        <span className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {selesaiTeks && <span className="text-caption2 tabular-nums text-label-3">{selesaiTeks}</span>}
          {riwayat ? (
            <Pill tone={NADA_STATUS[b.status]}>{LABEL_STATUS[b.status]}</Pill>
          ) : (
            <Pill tone={dp ? "positive" : b.status === "KONFIRMASI" ? "tint" : "neutral"}>
              {dp ? `DP ${rpShort(dp)}` : b.status === "KONFIRMASI" ? "Pasti" : "Belum DP"}
            </Pill>
          )}
          {bentrok === "penuh" ? <Pill tone="negative">Unit kurang</Pill> : ingat ? <Pill tone="warning">Ingatkan</Pill> : bentrok === "mepet" ? <Pill tone="warning">Mepet</Pill> : null}
        </span>
      </span>

      <ChevronRight aria-hidden className="h-4 w-4 shrink-0 text-label-3" />
    </button>
  );
};

/**
 * MONITORING › BOOKING — booking sewa PS + pencari Slot Kosong (Apple iOS 27 Liquid Glass).
 * - Layer-1 <Card> container agar serasi dengan Status unit & Kondisi alat.
 * - Mobile (< lg): satu kartu utama dengan saklar kapsul recessed Daftar | Slot kosong.
 * - Desktop (lg+): tata letak 2 kolom master-detail (Daftar booking + Slot kosong berdampingan).
 */
const HalamanBooking: React.FC<{
  bolehHapus: boolean;
  bookings: BookingSewa[];
  loading: boolean;
  error?: string;
  history: HistoryItem[];
  rowsSewa: RowSewa[];
  activeDate?: string;
  hargaItems?: any[];
  onMulaiSewa: (b: BookingSewa) => Promise<boolean>;
  onDpHangus: (b: BookingSewa, alasan: string) => Promise<boolean>;
  onUrungkan: (b: BookingSewa) => Promise<boolean>;
}> = ({ bolehHapus, bookings, loading, error, history, rowsSewa, activeDate, hargaItems, onMulaiSewa, onDpHangus, onUrungkan }) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);

  const [lihatId, setLihatId] = useState<string | null>(null);
  const [form, setForm] = useState<{ booking: BookingSewa | null; prefill?: PrefillBookingSlot | null } | null>(null);
  const [riwayat, setRiwayat] = useState(false);
  const [mobileMode, setMobileMode] = useState<"daftar" | "minggu" | "slot">("daftar");
  const [estimasiBuka, setEstimasiBuka] = useState(false);
  const [cari, setCari] = useState("");
  const mac = useDesktopMac();
  const { terlihat: panelKanan } = useInspector();
  const [filter, setFilter] = useState<FilterBooking>("SEMUA");

  const kapasitas = useKapasitasUnit();
  const sewaTable = useMemo(() => buildSewaTable(hargaItems), [hargaItems]);
  const estimasi = useMemo(() => hitungEstimasiBooking(bookings, sewaTable, "SEMUA", now), [bookings, sewaTable, now]);
  const berjalan = useMemo(
    () => daftarSewaBerjalan({ history, rowsSewa: rowsSewa as any[], activeDate, now }),
    [history, rowsSewa, activeDate, now]
  );

  const aktifList = useMemo(
    () => bookings.filter(aktif).sort((a, c) => (mulaiBooking(a) ?? Infinity) - (mulaiBooking(c) ?? Infinity)),
    [bookings]
  );
  const riwayatList = useMemo(
    () => bookings.filter((b) => !aktif(b)).sort((a, c) => (mulaiBooking(c) ?? 0) - (mulaiBooking(a) ?? 0)),
    [bookings]
  );
  const bentrokIds = useMemo(() => {
    const s = new Map<string, "penuh" | "mepet">();
    aktifList.forEach((b) => {
      const list = cekBentrok(b, { bookings, berjalan, kapasitas, now });
      if (list.length) s.set(b.id, adaBentrokPenuh(list) ? "penuh" : "mepet");
    });
    return s;
  }, [aktifList, bookings, berjalan, kapasitas, now]);

  const jumlahHariIni = useMemo(
    () => aktifList.filter((b) => kelompokBooking(b, now) === "HARI_INI").length,
    [aktifList, now]
  );
  const jumlahBelumDp = useMemo(
    () => aktifList.filter((b) => !(b.dp && b.dp.nominal > 0)).length,
    [aktifList]
  );
  const jumlahIngat = useMemo(() => aktifList.filter((b) => perluDiingatkan(b, now)).length, [aktifList, now]);
  const jumlahPerhatian = useMemo(
    () =>
      aktifList.filter(
        (b) => kelompokBooking(b, now) === "LEWAT" || perluDiingatkan(b, now) || bentrokIds.has(b.id)
      ).length,
    [aktifList, now, bentrokIds]
  );

  const tampilList = useMemo(() => {
    if (filter === "HARI_INI") return aktifList.filter((b) => kelompokBooking(b, now) === "HARI_INI");
    if (filter === "BELUM_DP") return aktifList.filter((b) => !(b.dp && b.dp.nominal > 0));
    if (filter === "PERHATIAN") {
      return aktifList.filter(
        (b) => kelompokBooking(b, now) === "LEWAT" || perluDiingatkan(b, now) || bentrokIds.has(b.id)
      );
    }
    return aktifList;
  }, [aktifList, filter, now, bentrokIds]);

  const kelompok = useMemo(() => {
    const g = new Map<KelompokBooking, BookingSewa[]>();
    tampilList.forEach((b) => {
      const k = kelompokBooking(b, now);
      g.set(k, [...(g.get(k) || []), b]);
    });
    return URUTAN.filter((k) => g.has(k)).map((k) => ({ k, list: g.get(k)! }));
  }, [tampilList, now]);

  const lihat = lihatId ? bookings.find((b) => b.id === lihatId) || null : null;

  const bukaBookingDariSlot = (prefill: PrefillBookingSlot) => {
    setForm({ booking: null, prefill });
  };

  const toggleFilter = (target: FilterBooking) => {
    setFilter((f) => (f === target ? "SEMUA" : target));
  };

  const daftarKonten = (
    <div className="space-y-4">
      {error && <Notice tone="negative">Booking gagal dimuat: {error}</Notice>}

      {/* Chip filter satu baris (HP) — desktop: filter di baris kontrol */}
      {!mac && !loading && !error && aktifList.length > 0 && (
        <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 no-scrollbar">
          {(
            [
              { key: "SEMUA" as const, label: "Semua", count: aktifList.length },
              { key: "HARI_INI" as const, label: "Hari ini", count: jumlahHariIni },
              { key: "BELUM_DP" as const, label: "Belum DP", count: jumlahBelumDp },
              { key: "PERHATIAN" as const, label: "Perhatian", count: jumlahPerhatian },
            ] as { key: FilterBooking; label: string; count: number }[]
          ).map((it) => {
            const on = filter === it.key;
            return (
              <button
                key={it.key}
                type="button"
                onClick={() => setFilter(it.key)}
                aria-pressed={on}
                className={cx(
                  "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-footnote font-semibold transition active:scale-95",
                  on ? "bg-action text-action-label" : "bg-surface text-label-2 ring-1 ring-edge"
                )}
              >
                {it.label}
                <span className={cx("tabular-nums", on ? "opacity-70" : it.key === "PERHATIAN" && it.count > 0 ? "text-warning" : "text-label-3")}>{it.count}</span>
              </button>
            );
          })}
        </div>
      )}

      {!loading && !error && aktifList.length === 0 && (
        <EmptyState icon={<CalendarClock />} title="Belum ada booking">
          Tempel pesan booking dari grup WhatsApp lewat tombol Tambah, atau cek jadwal di Slot kosong.
        </EmptyState>
      )}

      {!loading && !error && aktifList.length > 0 && tampilList.length === 0 && (
        <div className={cx(tile, "p-5 text-center space-y-2.5")}>
          <p className="text-subhead font-semibold text-label">Tidak ada booking untuk filter ini</p>
          <Button variant="tinted" size="sm" onClick={() => setFilter("SEMUA")}>
            Tampilkan semua ({aktifList.length})
          </Button>
        </div>
      )}

      {/* Daftar kelompok booking dengan tanggal di samping hari */}
      {kelompok.map(({ k, list }) => {
        const tglInfo = tanggalKelompok(k, now);
        return (
          <section key={k} className="space-y-2">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex min-w-0 items-center gap-2">
                <Eyebrow>
                  <span className={cx(k === "LEWAT" && "text-warning")}>{JUDUL_KELOMPOK[k]}</span>
                </Eyebrow>
                {tglInfo && (
                  <span className="truncate rounded-full bg-fill/85 px-2 py-0.5 text-caption2 font-semibold text-label-2 tabular-nums">
                    {tglInfo}
                  </span>
                )}
              </div>
              <span className="shrink-0 text-caption font-semibold text-label-3 tabular-nums">
                {k === "LEWAT" ? "Tanyakan lagi" : `${list.length}`}
              </span>
            </div>

            <div className="overflow-hidden rounded-tile apple-tile ring-1 ring-edge divide-y divide-sep desk:rounded-lg">
              {list.map((b) => (
                <ContextMenu
                  key={b.id}
                  label={`Booking ${b.nama || ""}`}
                  items={[
                    { label: "Lihat detail", icon: <Info />, onSelect: () => setLihatId(b.id) },
                    { label: "Ubah booking", icon: <Pencil />, onSelect: () => setForm({ booking: b }) },
                  ]}
                >
                  <BarisBooking b={b} now={now} kelompok={k} bentrok={bentrokIds.get(b.id)} onClick={() => setLihatId(b.id)} />
                </ContextMenu>
              ))}
            </div>
          </section>
        );
      })}
    </div>
  );

  // Mac: tabel per kelompok (Lewat · Hari ini · Besok · Minggu ini · Nanti)
  const qCari = cari.trim().toLowerCase();
  const kolomMac: KolomData<BookingSewa>[] = [
    { key: "ambil", label: "Ambil", width: "132px", sort: (b) => mulaiBooking(b) ?? Infinity, render: (b) => { const m = mulaiBooking(b); return <span className="tabular-nums">{m !== null ? fmtWaktu(m) : "Tanpa jadwal"}</span>; } },
    { key: "nama", label: "Penyewa", sort: (b) => (b.nama || "").toLowerCase(), render: (b) => <span className="flex min-w-0 items-center gap-1.5"><span className="truncate font-medium">{b.nama || "Tanpa nama"}</span>{b.antar && <Truck aria-label="Diantar" className="h-3 w-3 shrink-0 text-label-2" />}</span> },
    { key: "unit", label: "Unit", width: "116px", sort: (b) => b.jenisPS || "", render: (b) => <span className="flex min-w-0 items-center gap-1.5"><span aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ backgroundColor: AKSEN_TILE[warnaJenisSewa(b.jenisPS)].bar }} /><span className="truncate">{b.jenisPS}</span></span> },
    { key: "lama", label: "Durasi", width: "80px", render: (b) => <span className="text-label-2">{labelLamaBooking(b).toLowerCase()}</span> },
    { key: "kembali", label: "Kembali", width: "132px", sort: (b) => rentangBooking(b)?.selesai ?? Infinity, render: (b) => { const r = rentangBooking(b); return <span className="tabular-nums text-label-2">{r ? fmtWaktu(r.selesai) : "—"}</span>; } },
    { key: "dp", label: "DP", width: "92px", align: "right", sort: (b) => b.dp?.nominal || 0, render: (b) => (b.dp && b.dp.nominal > 0 ? <span className="tabular-nums text-positive">{rupiah(b.dp.nominal)}</span> : <span className="text-label-3">—</span>) },
    {
      key: "status", label: "Status", width: "150px",
      render: (b) => {
        const k = kelompokBooking(b, now);
        const bt = bentrokIds.get(b.id);
        return (
          <span className="flex items-center gap-1">
            {k === "LEWAT" ? <Pill tone="warning">Lewat jadwal</Pill> : <Pill tone={b.dp && b.dp.nominal > 0 ? "positive" : b.status === "KONFIRMASI" ? "tint" : "neutral"}>{b.dp && b.dp.nominal > 0 ? "DP" : b.status === "KONFIRMASI" ? "Pasti" : "Belum DP"}</Pill>}
            {bt === "penuh" ? <Pill tone="negative">Unit kurang</Pill> : perluDiingatkan(b, now) ? <Pill tone="warning">Ingatkan</Pill> : bt === "mepet" ? <Pill tone="warning">Mepet</Pill> : null}
          </span>
        );
      },
    },
  ];
  const tabelMac = (
    <div className="space-y-2">
      {error && <Notice tone="negative">Booking gagal dimuat: {error}</Notice>}
      <DataTable<BookingSewa>
        ariaLabel="Daftar booking"
        columns={kolomMac}
        groups={kelompok.map(({ k, list }) => {
          const rows = qCari ? list.filter((b) => `${b.nama} ${b.wa || ""} ${b.jenisPS}`.toLowerCase().includes(qCari)) : list;
          const tgl = tanggalKelompok(k, now);
          return { key: k, title: `${JUDUL_KELOMPOK[k]}${tgl ? ` · ${tgl}` : ""}`, right: <span className="tabular-nums">{rows.length}</span>, rows };
        }).filter((g) => g.rows.length > 0)}
        rowKey={(b) => b.id}
        selectedKey={lihatId}
        onSelect={(b) => setLihatId(b.id)}
        onOpen={(b) => setForm({ booking: b })}
        menu={(b) => [
          { label: "Lihat detail", icon: <Info />, onSelect: () => setLihatId(b.id) },
          { label: "Ubah booking…", icon: <Pencil />, onSelect: () => setForm({ booking: b }) },
        ]}
        empty={loading ? "Memuat…" : qCari ? `Tidak ada booking yang cocok dengan “${cari.trim()}”.` : aktifList.length ? "Tidak ada booking untuk filter ini." : "Belum ada booking aktif."}
      />
      <p className="px-1 text-caption text-label-2">Klik baris untuk detail di panel kanan · klik dua kali untuk ubah · klik kanan untuk menu.</p>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-5">
      {mac ? (
        <>
          {/* macOS: Estimasi di panel kanan (bila tampil), daftar/slot bergantian lewat segmented */}
          {bolehHapus &&
            (panelKanan ? (
              <InspectorIsi bawaan>
                <div className="p-3">
                  <EstimasiBookingCard panel bookings={bookings} sewaTable={sewaTable} now={now} loading={loading} onPilihBooking={(id) => setLihatId(id)} />
                </div>
              </InspectorIsi>
            ) : (
              <EstimasiBookingCard bookings={bookings} sewaTable={sewaTable} now={now} loading={loading} onPilihBooking={(id) => setLihatId(id)} />
            ))}

          <div className="flex flex-wrap items-center gap-2">
            <SubTabs<"daftar" | "minggu" | "slot">
              size="sm"
              ariaLabel="Tampilan booking"
              value={mobileMode}
              onChange={setMobileMode}
              options={[
                { key: "daftar", label: "Daftar", ...(aktifList.length ? { count: aktifList.length } : {}) },
                { key: "minggu", label: "Minggu" },
                { key: "slot", label: "Slot kosong" },
              ]}
            />
            {mobileMode === "daftar" && !loading && !error && aktifList.length > 0 && (
              <SubTabs<FilterBooking>
                size="sm"
                ariaLabel="Filter booking"
                value={filter}
                onChange={setFilter}
                options={[
                  { key: "SEMUA", label: "Semua" },
                  { key: "HARI_INI", label: "Hari ini", ...(jumlahHariIni ? { count: jumlahHariIni } : {}) },
                  { key: "BELUM_DP", label: "Belum DP", ...(jumlahBelumDp ? { count: jumlahBelumDp } : {}) },
                  { key: "PERHATIAN", label: "Perhatian", ...(jumlahPerhatian ? { count: jumlahPerhatian } : {}) },
                ]}
              />
            )}
            <span className={cx("min-w-0 truncate text-footnote text-label-2", mobileMode === "daftar" && "hidden 2xl:inline")}>
              {loading ? "Memuat…" : `${aktifList.length} aktif${jumlahIngat ? ` · ${jumlahIngat} perlu diingatkan` : ""}`}
            </span>
            <div className="flex-1" />
            {mobileMode === "daftar" && <SearchField inputId="cari-booking" value={cari} onChange={setCari} placeholder="Cari penyewa / unit" className="w-48" />}
            <IconButton label="Riwayat booking" size="sm" onClick={() => setRiwayat(true)}>
              <History />
            </IconButton>
            <Button variant="filled" size="sm" icon={<Plus />} onClick={() => setForm({ booking: null })}>
              Booking
            </Button>
          </div>

          {mobileMode === "slot" ? (
            <Card>
              <SlotKosongPanel bookings={bookings} berjalan={berjalan} kapasitas={kapasitas} sewaTable={sewaTable} now={now} onPilihBooking={bukaBookingDariSlot} />
            </Card>
          ) : mobileMode === "minggu" ? (
            <KalenderMinggu bookings={aktifList} now={now} pilihId={lihatId} onPilih={setLihatId} onBuka={(b) => setForm({ booking: b })} warnaUnit={warnaJenisSewa} />
          ) : (
            tabelMac
          )}
        </>
      ) : (
        <>
      {/* HP & tablet (iOS): segmented + aksi → strip estimasi → chip filter → DAFTAR (lg: slot kosong di kanan) */}
      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-12 lg:gap-5">
        <div className="min-w-0 space-y-4 lg:col-span-7">
          <div className="flex items-center gap-2">
            <SubTabs<"daftar" | "slot">
              ariaLabel="Tampilan booking"
              value={mobileMode === "minggu" ? "daftar" : mobileMode}
              onChange={setMobileMode}
              className="min-w-0 flex-1 lg:hidden"
              options={[
                { key: "daftar", label: "Daftar", ...(aktifList.length ? { count: aktifList.length } : {}) },
                { key: "slot", label: "Slot kosong" },
              ]}
            />
            <span className="hidden min-w-0 flex-1 truncate text-headline text-label lg:block">
              Booking sewa <span className="text-subhead font-normal text-label-2">· {aktifList.length} aktif{jumlahIngat ? ` · ${jumlahIngat} perlu diingatkan` : ""}</span>
            </span>
            <IconButton label="Riwayat booking" variant="gray" size="lg" onClick={() => setRiwayat(true)} className="!h-[54px] !w-[54px] lg:!h-11 lg:!w-11">
              <History />
            </IconButton>
            <IconButton label="Tambah booking" variant="filled" size="lg" onClick={() => setForm({ booking: null })} className="!h-[54px] !w-[54px] lg:!h-11 lg:!w-11">
              <Plus />
            </IconButton>
          </div>

          {bolehHapus && (
            <StripStok
              items={[
                { key: "POTENSI", title: "Potensi", value: <span className="text-headline">Rp {rpShort(estimasi.totalEstimasi)}</span>, sub: "Total booking", cls: "text-label" },
                { key: "DP", title: "DP masuk", value: <span className="text-headline">Rp {rpShort(estimasi.dpMasuk)}</span>, sub: "Sudah diterima", cls: estimasi.dpMasuk > 0 ? "text-positive" : "text-label" },
                { key: "SISA", title: "Sisa ambil", value: <span className="text-headline">Rp {rpShort(estimasi.sisaPelunasan)}</span>, sub: "Potensi pelunasan", cls: estimasi.sisaPelunasan > 0 ? "text-tint" : "text-label" },
              ]}
              active=""
              onPilih={() => setEstimasiBuka(true)}
            />
          )}

          <div className={cx(mobileMode === "slot" && "hidden lg:block")}>{daftarKonten}</div>
          <div className={cx("lg:hidden", mobileMode !== "slot" && "hidden")}>
            <Card>
              <SlotKosongPanel bookings={bookings} berjalan={berjalan} kapasitas={kapasitas} sewaTable={sewaTable} now={now} onPilihBooking={bukaBookingDariSlot} />
            </Card>
          </div>
        </div>

        <Card className="hidden lg:col-span-5 lg:block" title="Slot kosong" subtitle="Cek jadwal unit tersedia & booking cepat" icon={<CalendarCheck2 />} iconColor="green">
          <SlotKosongPanel bookings={bookings} berjalan={berjalan} kapasitas={kapasitas} sewaTable={sewaTable} now={now} onPilihBooking={bukaBookingDariSlot} />
        </Card>
      </div>

      {bolehHapus && (
        <Sheet open={estimasiBuka} onClose={() => setEstimasiBuka(false)} title="Estimasi pendapatan booking" size="md">
          <EstimasiBookingCard panel bookings={bookings} sewaTable={sewaTable} now={now} loading={loading} onPilihBooking={(id) => { setEstimasiBuka(false); setLihatId(id); }} />
        </Sheet>
      )}

        </>
      )}

      {/* SHEET RIWAYAT BOOKING */}
      <Sheet open={riwayat} onClose={() => setRiwayat(false)} title="Riwayat booking" subtitle="Sudah diambil & batal, 45 hari terakhir" size="md">
        {riwayatList.length ? (
          <div className="overflow-hidden rounded-tile apple-tile ring-1 ring-edge divide-y divide-sep">
            {riwayatList.map((b) => (
              <BarisBooking key={b.id} b={b} now={now} riwayat onClick={() => setLihatId(b.id)} />
            ))}
          </div>
        ) : (
          <EmptyState icon={<History />} title="Belum ada riwayat" />
        )}
      </Sheet>

      <BookingDetailSheet
        booking={lihat}
        onClose={() => setLihatId(null)}
        bolehHapus={bolehHapus}
        bookings={bookings}
        berjalan={berjalan}
        kapasitas={kapasitas}
        sewaTable={sewaTable}
        onUbah={(b) => {
          setLihatId(null);
          setForm({ booking: b });
        }}
        onMulaiSewa={onMulaiSewa}
        onDpHangus={onDpHangus}
        onUrungkan={onUrungkan}
      />

      <BookingFormSheet
        open={!!form}
        booking={form?.booking || null}
        bolehLangsungUbah={bolehHapus}
        prefill={form?.prefill || null}
        onClose={() => setForm(null)}
        bookings={bookings}
        berjalan={berjalan}
        kapasitas={kapasitas}
        sewaTable={sewaTable}
        onSaved={(id) => {
          setForm(null);
          setMobileMode("daftar");
          setLihatId(id);
        }}
      />
    </div>
  );
};

export default HalamanBooking;
