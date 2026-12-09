import React, { useEffect, useMemo, useState } from "react";
import { AlertCircle, ChevronRight, ClipboardEdit, Terminal } from "lucide-react";
import { ringkasPembukuan } from "../lib/keuangan";
import { fmtWaktu, labelLamaBooking, mulaiBooking } from "../lib/bookingSewa";
import { rupiah } from "../lib/format";
import { toLocalYmd } from "../lib/dateLocal";
import {
  Amount, Button, DataTable, EmptyState, Footnote, InspectorIsi, ListGroup, ListRow, Pill, PickerRow, PopUpButton, SearchField, Sheet, Spinner, SubTabs,
  ToolbarSlot, formatTanggalPendek, useDesktopMac, type KolomData,
} from "../ui";

/* ───────── util bersama ───────── */
const namaPendek = (email?: string) => (email || "-").split("@")[0];
const jamMenit = (d: Date) => d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" });
const waktuPendek = (iso: any) => {
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "-";
  return `${formatTanggalPendek(toLocalYmd(d)).replace(/\s\d{4}$/, "")} · ${jamMenit(d)}`;
};
const tglTarget = (ymd?: string, hari?: string) => (ymd ? formatTanggalPendek(ymd).replace(/\s\d{4}$/, "") : hari || "-");
const selisih = (n: number) => `${n > 0 ? "+" : "−"}${rupiah(Math.abs(n))}`;

/* ═════════════════════════ REQUEST EDIT ═════════════════════════ */
type Jenis = "PEMBUKUAN" | "UBAH_BOOKING" | "BATAL_BOOKING";
const jenisOf = (r: any): Jenis => (r.requestType === "BOOKING_CANCEL" ? "BATAL_BOOKING" : r.requestType === "BOOKING_EDIT" ? "UBAH_BOOKING" : "PEMBUKUAN");
const LABEL_JENIS: Record<Jenis, string> = { PEMBUKUAN: "Pembukuan", UBAH_BOOKING: "Ubah booking", BATAL_BOOKING: "Batal booking" };
const NADA_JENIS: Record<Jenis, "tint" | "warning" | "negative"> = { PEMBUKUAN: "tint", UBAH_BOOKING: "warning", BATAL_BOOKING: "negative" };
const statusOf = (r: any) => (r.status === "pending" ? "Menunggu" : r.status === "approved" ? "Disetujui" : "Ditolak");
const nadaStatus = (r: any) => (r.status === "pending" ? "warning" : r.status === "approved" ? "positive" : "negative") as "warning" | "positive" | "negative";

const targetOf = (r: any) => {
  const j = jenisOf(r);
  if (j === "PEMBUKUAN") return tglTarget(r.tanggal, r.hari);
  const o = r.originalBooking || {};
  return `${o.nama || "Booking"} · ${o.jenisPS || "-"}`;
};

/** Baris perbandingan (label, sebelum, sesudah) — dipakai ringkasan & panel. */
export const perbandinganRequest = (r: any): { label: string; o: string; p: string }[] => {
  const j = jenisOf(r);
  if (j === "PEMBUKUAN") {
    const o = ringkasPembukuan(r.originalData);
    const p = ringkasPembukuan(r.proposedData);
    return [
      { label: "Pendapatan kotor", o: rupiah(o.income), p: rupiah(p.income) },
      { label: "Total cash", o: rupiah(o.cash), p: rupiah(p.cash) },
      { label: "Total transfer", o: rupiah(o.transfer), p: rupiah(p.transfer) },
      { label: "Pengeluaran", o: rupiah(o.expense), p: rupiah(p.expense) },
    ];
  }
  const ob = r.originalBooking || {};
  const pb = j === "UBAH_BOOKING" ? r.proposedBooking || {} : ob;
  const jadwal = (b: any) => {
    const ms = mulaiBooking(b);
    return ms !== null ? fmtWaktu(ms) : `${b.tanggal || "-"} ${b.jam || ""}`.trim();
  };
  return [
    { label: "Penyewa", o: ob.nama || "-", p: pb.nama || "-" },
    { label: "Unit & durasi", o: `${ob.jenisPS || "-"} · ${labelLamaBooking(ob).toLowerCase() || "-"}`, p: `${pb.jenisPS || "-"} · ${labelLamaBooking(pb).toLowerCase() || "-"}` },
    { label: "Jadwal ambil", o: jadwal(ob), p: jadwal(pb) },
    { label: "DP", o: ob.dp?.nominal ? rupiah(ob.dp.nominal) : "Belum DP", p: pb.dp?.nominal ? rupiah(pb.dp.nominal) : "Belum DP" },
  ];
};

const ringkasanPerubahan = (r: any) => {
  const j = jenisOf(r);
  if (j === "BATAL_BOOKING") {
    const dp = r.originalBooking?.dp?.nominal;
    const nasib = r.proposedBooking?.batal?.dp;
    return dp ? `Batal · DP ${rupiah(dp)} ${nasib === "HANGUS" ? "hangus" : "dikembalikan"}` : "Batal booking";
  }
  if (j === "PEMBUKUAN") {
    const o = ringkasPembukuan(r.originalData);
    const p = ringkasPembukuan(r.proposedData);
    const beda = [
      ["Pendapatan", p.income - o.income],
      ["Cash", p.cash - o.cash],
      ["Transfer", p.transfer - o.transfer],
      ["Pengeluaran", p.expense - o.expense],
    ].filter(([, n]) => n !== 0) as [string, number][];
    return beda.length ? beda.map(([l, n]) => `${l} ${selisih(n)}`).join(" · ") : "Tanpa selisih angka";
  }
  const berubah = perbandinganRequest(r).filter((x) => x.o !== x.p).map((x) => x.label.toLowerCase());
  return berubah.length ? `Ubah ${berubah.join(", ")}` : "Tanpa perubahan data";
};

/** Kotak perbandingan: nilai lama dicoret HANYA bila berubah. */
const KotakBanding: React.FC<{ rows: { label: string; o: string; p: string }[]; kolom?: 1 | 2 }> = ({ rows, kolom = 2 }) => (
  <div className={`grid gap-2 ${kolom === 2 ? "grid-cols-2" : "grid-cols-1"}`}>
    {rows.map((m) => {
      const berubah = m.o !== m.p;
      return (
        <div key={m.label} className="min-w-0 rounded-field bg-fill/60 px-3 py-2 desk:rounded-md desk:px-2 desk:py-1.5">
          <div className="text-caption text-label-2">{m.label}</div>
          {berubah && <div className="truncate text-caption tabular-nums text-label-3 line-through">{m.o}</div>}
          <div className={`truncate text-subhead font-semibold tabular-nums desk:text-callout ${berubah ? "text-tint" : "text-label"}`}>{m.p}</div>
        </div>
      );
    })}
  </div>
);

export const DaftarRequest: React.FC<{
  requests: any[];
  loading: boolean;
  onBandingkan: (r: any) => void;
  onAcc: (r: any) => void;
  onTolak: (r: any) => void;
}> = ({ requests, loading, onBandingkan, onAcc, onTolak }) => {
  const mac = useDesktopMac();
  const menunggu = requests.filter((r) => r.status === "pending");
  const riwayat = requests.filter((r) => r.status !== "pending");
  const [tab, setTab] = useState<"MENUNGGU" | "RIWAYAT">(menunggu.length ? "MENUNGGU" : "RIWAYAT");
  const [pilihId, setPilihId] = useState<string | null>(null);
  const list = tab === "MENUNGGU" ? menunggu : riwayat;
  const dipilih = pilihId ? requests.find((r) => r.id === pilihId) || null : null;

  const segmen = (
    <SubTabs<"MENUNGGU" | "RIWAYAT">
      ariaLabel="Status request"
      value={tab}
      onChange={(t) => { setTab(t); setPilihId(null); }}
      options={[
        { key: "MENUNGGU", label: "Menunggu", count: menunggu.length },
        { key: "RIWAYAT", label: "Riwayat", count: riwayat.length },
      ]}
    />
  );
  const kosong = (
    <EmptyState icon={<AlertCircle />} title={tab === "MENUNGGU" ? "Tidak ada request menunggu" : "Belum ada riwayat request"}>
      {tab === "MENUNGGU" ? "Semua request edit pembukuan & booking dari pegawai sudah diproses." : "Request yang disetujui atau ditolak akan tampil di sini."}
    </EmptyState>
  );
  const isiDetail = (r: any) => {
    const j = jenisOf(r);
    return (
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Pill tone={NADA_JENIS[j]}>{LABEL_JENIS[j]}</Pill>
          <Pill tone={nadaStatus(r)}>{statusOf(r)}</Pill>
        </div>
        <ListGroup>
          <ListRow title="Pengirim" value={namaPendek(r.requestedBy)} />
          <ListRow title="Dikirim" value={waktuPendek(r.requestedAt)} />
          <ListRow title="Target" value={targetOf(r)} />
        </ListGroup>
        {(r.alasan || r.proposedBooking?.batal?.alasan) && (
          <p className="text-callout text-label-2">Alasan: <span className="text-label">{r.alasan || r.proposedBooking?.batal?.alasan}</span></p>
        )}
        <KotakBanding rows={perbandinganRequest(r)} kolom={mac ? 1 : 2} />
        <Button variant="gray" size="md" block onClick={() => onBandingkan(r)} className="desk:w-full">
          {j === "BATAL_BOOKING" ? "Lihat detail lengkap…" : "Bandingkan detail…"}
        </Button>
      </div>
    );
  };
  const footerDetail = (r: any) =>
    r.status === "pending" ? (
      <div className="grid grid-cols-2 gap-2">
        <Button variant="destructive" size="lg" onClick={() => onTolak(r)}>Tolak</Button>
        <Button variant="filled" size="lg" onClick={() => onAcc(r)}>ACC</Button>
      </div>
    ) : null;

  if (loading) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;

  /* ── Mac ── */
  if (mac) {
    const kolom: KolomData<any>[] = [
      { key: "waktu", label: "Dikirim", width: "150px", sort: (r) => String(r.requestedAt || ""), render: (r) => <span className="tabular-nums text-label-2">{waktuPendek(r.requestedAt)}</span> },
      { key: "dari", label: "Pengirim", width: "110px", sort: (r) => r.requestedBy || "", render: (r) => <span className="truncate font-medium" title={r.requestedBy}>{namaPendek(r.requestedBy)}</span> },
      { key: "jenis", label: "Jenis", width: "112px", sort: (r) => jenisOf(r), render: (r) => <Pill tone={NADA_JENIS[jenisOf(r)]}>{LABEL_JENIS[jenisOf(r)]}</Pill> },
      { key: "target", label: "Target", width: "170px", sort: (r) => r.tanggal || r.originalBooking?.nama || "", render: (r) => <span className="block truncate">{targetOf(r)}</span> },
      { key: "ubah", label: "Perubahan", render: (r) => <span className="block truncate text-label-2" title={ringkasanPerubahan(r)}>{ringkasanPerubahan(r)}</span> },
      ...(tab === "RIWAYAT" ? [{ key: "status", label: "Status", width: "92px", sort: (r: any) => r.status, render: (r: any) => <Pill tone={nadaStatus(r)}>{statusOf(r)}</Pill> }] : []),
    ];
    return (
      <div className="space-y-3">
        <ToolbarSlot><div className="order-1">{segmen}</div></ToolbarSlot>
        <DataTable<any>
          ariaLabel="Request edit"
          columns={kolom}
          groups={[{ key: "semua", title: "", rows: list }]}
          rowKey={(r) => r.id}
          selectedKey={pilihId}
          onSelect={(r) => setPilihId(r.id)}
          onOpen={onBandingkan}
          menu={(r) => [
            { label: "Bandingkan detail…", onSelect: () => onBandingkan(r) },
            ...(r.status === "pending" ? (["separator", { label: "ACC…", onSelect: () => onAcc(r) }, { label: "Tolak…", destructive: true, onSelect: () => onTolak(r) }] as any[]) : []),
          ]}
          empty={tab === "MENUNGGU" ? "Tidak ada request menunggu." : "Belum ada riwayat request."}
        />
        <Footnote className="px-1">Klik baris untuk ringkasan di panel kanan, klik dua kali untuk perbandingan lengkap, klik kanan untuk ACC / Tolak.</Footnote>
        <InspectorIsi bawaan>
          <div className="space-y-2 p-3">
            <div className="flex items-center gap-2 text-headline text-label"><ClipboardEdit className="h-4 w-4 text-label-2" />Request edit</div>
            <p className="text-callout text-label-2">{menunggu.length ? `${menunggu.length} request menunggu keputusan.` : "Tidak ada request yang menunggu."}</p>
            <p className="text-caption text-label-3">Pilih request untuk melihat perubahan dan memutuskan ACC atau Tolak.</p>
          </div>
        </InspectorIsi>
        <Sheet open={!!dipilih} onClose={() => setPilihId(null)} inspector title="Ringkasan request" footer={dipilih ? footerDetail(dipilih) : null}>
          {dipilih && isiDetail(dipilih)}
        </Sheet>
      </div>
    );
  }

  /* ── HP & tablet ── */
  return (
    <div className="space-y-4">
      {segmen}
      {list.length === 0 ? (
        kosong
      ) : (
        <ListGroup>
          {list.map((r) => {
            const j = jenisOf(r);
            return (
              <button key={r.id} type="button" onClick={() => setPilihId(r.id)} className="group/row flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill">
                <span className="flex min-h-[64px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                  <span className="min-w-0 flex-1">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span className="truncate text-callout font-semibold text-label">{namaPendek(r.requestedBy)}</span>
                      <Pill tone={NADA_JENIS[j]}>{LABEL_JENIS[j]}</Pill>
                      {tab === "RIWAYAT" && <Pill tone={nadaStatus(r)}>{statusOf(r)}</Pill>}
                    </span>
                    <span className="mt-0.5 block truncate text-caption text-label-2">{targetOf(r)} · {ringkasanPerubahan(r)}</span>
                    <span className="block text-caption2 text-label-3">{waktuPendek(r.requestedAt)}</span>
                  </span>
                  <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                </span>
              </button>
            );
          })}
        </ListGroup>
      )}
      <Sheet open={!!dipilih} inspector onClose={() => setPilihId(null)} title="Request edit" subtitle={dipilih ? `${namaPendek(dipilih.requestedBy)} · ${targetOf(dipilih)}` : ""} footer={dipilih ? footerDetail(dipilih) : null}>
        {dipilih && isiDetail(dipilih)}
      </Sheet>
    </div>
  );
};

/* ═════════════════════════ LOG AKTIVITAS ═════════════════════════ */
type Aksi = "Semua" | "CREATE" | "UPDATE" | "DELETE";
const LABEL_AKSI: Record<string, string> = { CREATE: "Tambah", UPDATE: "Edit", DELETE: "Hapus" };
const NADA_AKSI: Record<string, "positive" | "warning" | "negative"> = { CREATE: "positive", UPDATE: "warning", DELETE: "negative" };
const LANGKAH_HARI = 30;

export const DaftarLog: React.FC<{ logs: any[]; loading: boolean }> = ({ logs, loading }) => {
  const mac = useDesktopMac();
  const [operator, setOperator] = useState("Semua");
  const [aksi, setAksi] = useState<Aksi>("Semua");
  const [cari, setCari] = useState("");
  const [hari, setHari] = useState(LANGKAH_HARI);
  const [pilihId, setPilihId] = useState<string | null>(null);

  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f" && !document.querySelector('[aria-modal="true"]')) {
        const el = document.getElementById("cari-log-aktivitas") as HTMLInputElement | null;
        if (el) {
          e.preventDefault();
          el.focus();
          el.select();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac]);

  const operators = useMemo(() => Array.from(new Set(logs.map((l) => l.email).filter(Boolean))) as string[], [logs]);
  const batas = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - hari + 1);
    return toLocalYmd(d);
  }, [hari]);
  const q = cari.trim().toLowerCase();
  const tersaring = useMemo(
    () =>
      logs
        .filter((l) => (operator === "Semua" || l.email === operator) && (aksi === "Semua" || l.action === aksi))
        .filter((l) => !q || `${l.email} ${l.targetDay} ${l.targetDate}`.toLowerCase().includes(q))
        .filter((l) => !isNaN(new Date(l.timestamp).getTime()))
        .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp))),
    [logs, operator, aksi, q]
  );
  const tampil = tersaring.filter((l) => toLocalYmd(new Date(l.timestamp)) >= batas);
  const sisaLama = tersaring.length - tampil.length;
  const perHari = useMemo(() => {
    const m = new Map<string, any[]>();
    tampil.forEach((l) => { const k = toLocalYmd(new Date(l.timestamp)); m.set(k, [...(m.get(k) || []), l]); });
    return Array.from(m.entries());
  }, [tampil]);
  const dipilih = pilihId ? logs.find((l) => l.id === pilihId) || null : null;

  const opsiOperator = [{ key: "Semua", label: "Semua operator" }, ...operators.map((e) => ({ key: e, label: e }))];
  const opsiAksi: { key: Aksi; label: string }[] = [
    { key: "Semua", label: "Semua aksi" },
    { key: "CREATE", label: "Tambah" },
    { key: "UPDATE", label: "Edit" },
    { key: "DELETE", label: "Hapus" },
  ];
  const targetLog = (l: any) => `Pembukuan ${tglTarget(l.targetDate, l.targetDay)}`;
  const isiDetail = (l: any) => (
    <div className="space-y-3">
      <div className="flex items-center gap-1.5">
        <Pill tone={NADA_AKSI[l.action] || "neutral"}>{LABEL_AKSI[l.action] || l.action}</Pill>
        <span className="text-callout text-label-2">{waktuPendek(l.timestamp)}</span>
      </div>
      <ListGroup>
        <ListRow title="Operator" value={l.email || "-"} />
        <ListRow title="Target" value={`${l.targetDay || ""}, ${l.targetDate || "-"}`} />
        <ListRow title="Total pendapatan" value={<Amount value={l.details?.totalIncome || 0} />} />
        <ListRow title="Cash" value={<Amount value={l.details?.totalCash || 0} />} />
        <ListRow title="Transfer" value={<Amount value={l.details?.totalTransfer || 0} />} />
        <ListRow title="Pengeluaran" value={<Amount value={l.details?.totalPengeluaran || 0} tone="negative" />} />
      </ListGroup>
    </div>
  );
  const tombolLama = sisaLama > 0 && (
    <div className="flex justify-center pt-1">
      <Button variant="gray" size="md" onClick={() => setHari((h) => h + LANGKAH_HARI)}>Tampilkan lebih lama · {sisaLama} log</Button>
    </div>
  );
  const kosong = (
    <EmptyState icon={<Terminal />} title="Belum ada log aktivitas">
      {sisaLama > 0 ? `Tidak ada aktivitas dalam ${hari} hari terakhir.` : "Tidak ada aktivitas yang cocok dengan filter."}
    </EmptyState>
  );

  if (loading) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;

  /* ── Mac ── */
  if (mac) {
    const angka = (k: string, tone?: "negative") => (l: any) => <Amount value={l.details?.[k] || 0} tone={tone} />;
    const kolom: KolomData<any>[] = [
      { key: "jam", label: "Waktu", width: "64px", sort: (l) => String(l.timestamp), render: (l) => <span className="tabular-nums text-label-2">{jamMenit(new Date(l.timestamp))}</span> },
      { key: "op", label: "Operator", width: "120px", sort: (l) => l.email || "", render: (l) => <span className="block truncate font-medium" title={l.email}>{namaPendek(l.email)}</span> },
      { key: "aksi", label: "Aksi", width: "72px", sort: (l) => l.action || "", render: (l) => <Pill tone={NADA_AKSI[l.action] || "neutral"}>{LABEL_AKSI[l.action] || l.action}</Pill> },
      { key: "target", label: "Target", sort: (l) => l.targetDate || "", render: (l) => <span className="block truncate">{targetLog(l)}</span> },
      { key: "inc", label: "Pendapatan", width: "112px", align: "right", sort: (l) => l.details?.totalIncome || 0, render: angka("totalIncome") },
      { key: "cash", label: "Cash", width: "104px", align: "right", sort: (l) => l.details?.totalCash || 0, render: angka("totalCash") },
      { key: "tf", label: "Transfer", width: "104px", align: "right", sort: (l) => l.details?.totalTransfer || 0, render: angka("totalTransfer") },
      { key: "out", label: "Pengeluaran", width: "104px", align: "right", sort: (l) => l.details?.totalPengeluaran || 0, render: angka("totalPengeluaran", "negative") },
    ];
    return (
      <div className="space-y-3">
        <ToolbarSlot>
          <div className="order-1 flex items-center gap-2">
            <PopUpButton label="Operator" value={operator} options={opsiOperator} onChange={setOperator} className="desk:!h-8 desk:!rounded-lg desk:!px-2.5" />
            <PopUpButton<Aksi> label="Aksi" value={aksi} options={opsiAksi} onChange={setAksi} className="desk:!h-8 desk:!rounded-lg desk:!px-2.5" />
          </div>
        </ToolbarSlot>
        <div className="flex items-center gap-2">
          <span className="text-caption tabular-nums text-label-2">{tampil.length} log · {hari} hari terakhir</span>
          <SearchField value={cari} onChange={setCari} inputId="cari-log-aktivitas" placeholder="Cari operator / tanggal" className="ml-auto w-56" />
        </div>
        {perHari.length === 0 ? (
          kosong
        ) : (
          <DataTable<any>
            ariaLabel="Log aktivitas"
            columns={kolom}
            groups={perHari.map(([k, l]) => ({ key: k, title: formatTanggalPendek(k), right: <span className="tabular-nums">{l.length} log</span>, rows: l }))}
            rowKey={(l) => l.id}
            selectedKey={pilihId}
            onSelect={(l) => setPilihId(l.id)}
          />
        )}
        {tombolLama}
        <InspectorIsi bawaan>
          <div className="space-y-2 p-3">
            <div className="flex items-center gap-2 text-headline text-label"><Terminal className="h-4 w-4 text-label-2" />Log aktivitas</div>
            <p className="text-callout text-label-2">Setiap simpan, edit, atau hapus pembukuan oleh admin & owner tercatat di sini.</p>
            <p className="text-caption text-label-3">Pilih baris untuk melihat angka lengkap.</p>
          </div>
        </InspectorIsi>
        <Sheet open={!!dipilih} onClose={() => setPilihId(null)} inspector title="Detail log">
          {dipilih && isiDetail(dipilih)}
        </Sheet>
      </div>
    );
  }

  /* ── HP & tablet ── */
  return (
    <div className="space-y-4">
      <ListGroup>
        <PickerRow title="Operator" value={operator} options={opsiOperator} onChange={setOperator} />
        <PickerRow<Aksi> title="Aksi" value={aksi} options={opsiAksi} onChange={setAksi} />
      </ListGroup>
      {perHari.length === 0
        ? kosong
        : perHari.map(([k, l]) => (
            <section key={k} className="space-y-1.5">
              <div className="flex items-end justify-between px-4">
                <span className="text-footnote font-semibold uppercase tracking-wide text-label-2">{formatTanggalPendek(k)}</span>
                <span className="text-caption tabular-nums text-label-3">{l.length} log</span>
              </div>
              <ListGroup>
                {l.map((log) => (
                  <button key={log.id} type="button" onClick={() => setPilihId(log.id)} className="group/row flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill">
                    <span className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                      <span className="min-w-0 flex-1">
                        <span className="flex min-w-0 items-center gap-1.5">
                          <Pill tone={NADA_AKSI[log.action] || "neutral"}>{LABEL_AKSI[log.action] || log.action}</Pill>
                          <span className="truncate text-callout font-medium text-label">{namaPendek(log.email)}</span>
                        </span>
                        <span className="mt-0.5 block truncate text-caption text-label-2">{targetLog(log)}</span>
                      </span>
                      <span className="shrink-0 text-caption tabular-nums text-label-3">{jamMenit(new Date(log.timestamp))}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                    </span>
                  </button>
                ))}
              </ListGroup>
            </section>
          ))}
      {tombolLama}
      <Sheet open={!!dipilih} inspector onClose={() => setPilihId(null)} title="Detail log">
        {dipilih && isiDetail(dipilih)}
      </Sheet>
    </div>
  );
};
