import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Calendar, ChevronLeft, ChevronRight } from "lucide-react";
import { cx } from "../foundations/cn";
import { usePlatform } from "../foundations/platform";
import { FieldLabel } from "./Field";

const HARI = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];

const pad = (n: number) => String(n).padStart(2, "0");
const keYmd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dariYmd = (s?: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || "");
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12) : null;
};

/** "Sab, 5 Des 2026" — format Indonesia di semua platform (bukan format browser). */
export const formatTanggalPendek = (ymd?: string) => {
  const d = dariYmd(ymd);
  return d ? d.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "";
};

/** Kalender bulan ala macOS (popover). */
function KalenderPopover({
  anchor,
  value,
  min,
  max,
  onPilih,
  onClose,
}: {
  anchor: DOMRect;
  value?: string;
  min?: string;
  max?: string;
  onPilih: (ymd: string) => void;
  onClose: () => void;
}) {
  const awal = dariYmd(value) || new Date();
  const [bulan, setBulan] = useState(new Date(awal.getFullYear(), awal.getMonth(), 1));
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const hariIni = keYmd(new Date());

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - w - 8));
    const top = anchor.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, anchor.top - h - 6) : anchor.bottom + 6;
    setPos({ left, top });
  }, [anchor]);

  useEffect(() => {
    const down = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
      }
    };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", down, true);
      document.removeEventListener("keydown", key, true);
    };
  }, [onClose]);

  const offset = (bulan.getDay() + 6) % 7; // Senin = 0
  const jumlah = new Date(bulan.getFullYear(), bulan.getMonth() + 1, 0).getDate();
  const sel: (string | null)[] = [...Array(offset).fill(null), ...Array.from({ length: jumlah }, (_, i) => keYmd(new Date(bulan.getFullYear(), bulan.getMonth(), i + 1)))];

  return createPortal(
    <div
      ref={ref}
      role="dialog"
      aria-label="Pilih tanggal"
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }}
      className="fixed z-[320] w-[232px] rounded-[14px] bg-surface/95 p-2.5 shadow-float ring-1 ring-edge backdrop-blur-xl"
    >
      <div className="mb-1.5 flex items-center justify-between">
        <span className="pl-1 text-callout font-semibold text-label">
          {BULAN[bulan.getMonth()]} {bulan.getFullYear()}
        </span>
        <span className="flex gap-0.5">
          <button type="button" aria-label="Bulan sebelumnya" title="Bulan sebelumnya" onClick={() => setBulan(new Date(bulan.getFullYear(), bulan.getMonth() - 1, 1))} className="flex h-6 w-6 items-center justify-center rounded-md text-label-2 hover:bg-fill">
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button type="button" aria-label="Bulan berikutnya" title="Bulan berikutnya" onClick={() => setBulan(new Date(bulan.getFullYear(), bulan.getMonth() + 1, 1))} className="flex h-6 w-6 items-center justify-center rounded-md text-label-2 hover:bg-fill">
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
      <div className="grid grid-cols-7 gap-0.5 text-center">
        {HARI.map((h) => (
          <span key={h} className="py-0.5 text-caption2 font-medium text-label-3">
            {h}
          </span>
        ))}
        {sel.map((ymd, i) =>
          ymd ? (
            <button
              key={ymd}
              type="button"
              disabled={(min && ymd < min) || (max && ymd > max) || undefined}
              onClick={() => {
                onPilih(ymd);
                onClose();
              }}
              className={cx(
                "h-7 rounded-md text-callout tabular-nums transition-colors disabled:opacity-30",
                ymd === value ? "bg-tint font-semibold text-white" : ymd === hariIni ? "font-semibold text-tint hover:bg-fill" : "text-label hover:bg-fill"
              )}
            >
              {Number(ymd.slice(8))}
            </button>
          ) : (
            <span key={`k${i}`} />
          )
        )}
      </div>
      <div className="mt-1.5 flex justify-end border-t border-sep pt-1.5">
        <button
          type="button"
          onClick={() => {
            onPilih(hariIni);
            onClose();
          }}
          className="rounded-md px-2 py-0.5 text-callout text-tint hover:bg-fill"
        >
          Hari ini
        </button>
      </div>
    </div>,
    document.body
  );
}

/**
 * Isian tanggal (nilai YYYY-MM-DD) yang selalu tampil dalam format Indonesia.
 * iOS: ketuk → pemilih tanggal bawaan HP. macOS: kalender popover.
 */
export function DateField({
  value,
  onChange,
  label,
  required,
  min,
  max,
  error,
  placeholder = "Pilih tanggal",
  className,
  ariaLabel,
  ringkas = false,
}: {
  /** Tampilan tanpa tahun ("Kam, 17 Des") untuk kolom sempit */
  ringkas?: boolean;
  value?: string;
  onChange: (ymd: string) => void;
  label?: React.ReactNode;
  required?: boolean;
  min?: string;
  max?: string;
  error?: React.ReactNode;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const mac = usePlatform() === "mac";
  const id = React.useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const teks = ringkas ? dariYmd(value)?.toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" }) || "" : formatTanggalPendek(value);

  const isi = (
    <div
      className={cx(
        "relative flex h-11 items-center gap-2 rounded-field bg-fill px-3.5 ring-1 ring-inset transition desk:h-[26px] desk:rounded-md desk:bg-surface desk:px-2",
        error ? "ring-negative/60" : "ring-edge/70 focus-within:ring-2 focus-within:ring-tint/40",
        className
      )}
    >
      <Calendar aria-hidden className="h-4 w-4 shrink-0 text-tint desk:h-3.5 desk:w-3.5" />
      <span className={cx("min-w-0 flex-1 truncate text-[16px] sm:text-callout desk:text-body tabular-nums", teks ? "text-label" : "text-label-3")}>{teks || placeholder}</span>
      {mac ? (
        <button
          id={id}
          type="button"
          aria-label={ariaLabel || (typeof label === "string" ? label : "Pilih tanggal")}
          title={ariaLabel || (typeof label === "string" ? label : "Pilih tanggal")}
          onClick={(e) => setAnchor((e.currentTarget.parentElement as HTMLElement).getBoundingClientRect())}
          className="absolute inset-0 rounded-[inherit] focus-visible:outline-none"
        />
      ) : (
        // iOS/HP: input bawaan transparan menutup isian → ketuk membuka pemilih tanggal HP
        <input
          id={id}
          ref={inputRef}
          type="date"
          value={value || ""}
          min={min}
          max={max}
          required={required}
          aria-label={ariaLabel || (typeof label === "string" ? label : "Pilih tanggal")}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={(e) => {
            try {
              (e.currentTarget as any).showPicker?.();
            } catch {
              /* abaikan */
            }
          }}
          className="!absolute !inset-0 !h-full !min-h-0 !w-full cursor-pointer opacity-0"
        />
      )}
      {anchor && <KalenderPopover anchor={anchor} value={value} min={min} max={max} onPilih={onChange} onClose={() => setAnchor(null)} />}
    </div>
  );

  if (!label) return isi;
  return (
    <div className="min-w-0 desk:grid desk:grid-cols-[minmax(88px,30%)_minmax(0,1fr)] desk:items-center desk:gap-x-3">
      <FieldLabel htmlFor={id} required={required}>
        {label}
      </FieldLabel>
      {isi}
      {error && <p className="mt-1 text-caption font-medium text-negative desk:col-start-2">{error}</p>}
    </div>
  );
}

export default DateField;
