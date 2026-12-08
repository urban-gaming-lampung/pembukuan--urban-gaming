import React, { useState } from "react";
import { CalendarDays, Check, ChevronsUpDown } from "lucide-react";
import { DateField, IconBadge, ListGroup, MenuMelayang, PopUpButton, ToolbarSlot, useDesktopMac } from "../ui";
import { resolveMonthYear } from "../lib/dateLocal";

/** Pilihan periode (nilai tetap sama dengan data lama; label huruf biasa ala iOS). */
const OPSI: { key: string; label: string }[] = [
  { key: "Bulan Ini", label: "Bulan ini" },
  { key: "7 Hari Terakhir", label: "7 hari terakhir" },
  { key: "Semua Bulan", label: "Semua periode" },
  { key: "Pilih Bulan", label: "Pilih bulan" },
  { key: "Rentang", label: "Rentang tanggal" },
];
// Di toolbar: setinggi segmented toolbar (32px) supaya sejajar
const TINGGI_TOOLBAR = "desk:!h-8 desk:!rounded-lg desk:!px-2.5";
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
// Bulan tanpa pilihan tahun: tahun mengikuti aturan yang sudah ada (bulan yang belum terjadi = tahun lalu)
const OPSI_BULAN = () => BULAN.map((b, i) => ({ key: String(i + 1), label: `${b} ${resolveMonthYear(i + 1)}` }));

/** Baris daftar ala iOS (nilai di kanan) yang membuka menu pull-down iOS 27 dengan tanda ✓. */
const BarisPilih: React.FC<{ icon?: React.ReactNode; label: string; value: string; options: { key: string; label: string }[]; onChange: (v: string) => void }> = ({
  icon,
  label,
  value,
  options,
  onChange,
}) => {
  const [titik, setTitik] = useState<{ x: number; y: number } | null>(null);
  const nilai = options.find((o) => o.key === value)?.label || value;
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!titik}
        aria-label={`${label}: ${nilai}`}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setTitik(titik ? null : { x: r.right - 250, y: r.bottom + 4 });
        }}
        className="group/row relative flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill"
      >
        {icon ?? <span className="w-7 shrink-0" aria-hidden />}
        <span className="flex min-h-[48px] min-w-0 flex-1 items-center gap-2 border-b border-sep py-2.5 group-last/row:border-b-0">
          <span className="flex-1 truncate text-callout text-label">{label}</span>
          <span className="truncate text-callout text-label-2">{nilai}</span>
          <ChevronsUpDown className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
        </span>
      </button>
      {titik && (
        <MenuMelayang
          x={titik.x}
          y={titik.y}
          label={label}
          items={options.map((o) => ({ label: o.label, icon: o.key === value ? <Check /> : undefined, onSelect: () => onChange(o.key) }))}
          onClose={() => setTitik(null)}
        />
      )}
    </>
  );
};

const BarisTanggal: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({ label, value, onChange }) => (
  <div className="group/row flex w-full items-center gap-3 pl-4 pr-3">
    <span className="w-7 shrink-0" aria-hidden />
    <span className="flex min-h-[48px] min-w-0 flex-1 items-center justify-between gap-3 border-b border-sep py-1.5 group-last/row:border-b-0">
      <span className="text-callout text-label">{label}</span>
      <input
        type="date"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-label={`${label} tanggal`}
        className="!w-auto !min-h-0 h-9 min-w-[132px] rounded-control bg-fill px-3 text-center text-[16px] tabular-nums text-label outline-none focus:ring-2 focus:ring-tint/40"
      />
    </span>
  </div>
);

/**
 * FILTER PERIODE — satu komponen untuk Analitik & riwayat pembukuan.
 * HP/tablet: grup daftar ala Pengaturan iOS (Periode ▸ menu, Bulan + tahun, Dari–Sampai).
 * Desktop (macOS): pop-up button di toolbar (24px), kalender pop-up untuk rentang.
 */
const Filter: React.FC<{
  mode: string;
  setMode: (v: string) => void;
  month: number;
  setMonth: (v: number) => void;
  rangeStart: string;
  setRangeStart: (v: string) => void;
  rangeEnd: string;
  setRangeEnd: (v: string) => void;
}> = ({ mode, setMode, month, setMonth, rangeStart, setRangeStart, rangeEnd, setRangeEnd }) => {
  const mac = useDesktopMac();
  const bulan = Math.min(12, Math.max(1, Number(month) || 1));
  const opsiBulan = OPSI_BULAN();

  if (mac) {
    return (
      <ToolbarSlot>
        <div className="order-2 flex items-center gap-2">
          <PopUpButton label="Periode" value={mode} options={OPSI} onChange={setMode} className={TINGGI_TOOLBAR} />
          {mode === "Pilih Bulan" && <PopUpButton label="Bulan" value={String(bulan)} options={opsiBulan} onChange={(v) => setMonth(parseInt(v, 10))} className={TINGGI_TOOLBAR} />}
          {mode === "Rentang" && (
            <>
              <DateField value={rangeStart} onChange={setRangeStart} ariaLabel="Dari tanggal" className="w-[132px]" />
              <span className="text-callout text-label-3" aria-hidden>–</span>
              <DateField value={rangeEnd} onChange={setRangeEnd} ariaLabel="Sampai tanggal" className="w-[132px]" />
            </>
          )}
        </div>
      </ToolbarSlot>
    );
  }

  return (
    <ListGroup>
      <BarisPilih icon={<IconBadge color="red"><CalendarDays /></IconBadge>} label="Periode" value={mode} options={OPSI} onChange={setMode} />
      {mode === "Pilih Bulan" && <BarisPilih label="Bulan" value={String(bulan)} options={opsiBulan} onChange={(v) => setMonth(parseInt(v, 10))} />}
      {mode === "Rentang" && (
        <>
          <BarisTanggal label="Dari" value={rangeStart} onChange={setRangeStart} />
          <BarisTanggal label="Sampai" value={rangeEnd} onChange={setRangeEnd} />
        </>
      )}
    </ListGroup>
  );
};

export default React.memo(Filter);
