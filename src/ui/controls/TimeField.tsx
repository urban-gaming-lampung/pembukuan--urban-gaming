import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Clock } from "lucide-react";
import { cx } from "../foundations/cn";
import { usePlatform } from "../foundations/platform";
import { FieldLabel } from "./Field";

const pad = (n: number) => String(n).padStart(2, "0");
/** "19:00" → "19.00" (format jam Indonesia). */
export const formatJam = (hhmm?: string) => (/^\d{2}:\d{2}/.test(hhmm || "") ? `${hhmm!.slice(0, 2)}.${hhmm!.slice(3, 5)}` : "");

/** Pemilih jam ala macOS: kolom jam & menit dalam popover. */
function JamPopover({ anchor, value, onPilih, onClose }: { anchor: DOMRect; value?: string; onPilih: (v: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const [jam, setJam] = useState(value ? Number(value.slice(0, 2)) : 10);
  const [menit, setMenit] = useState(value ? Number(value.slice(3, 5)) : 0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const left = Math.max(8, Math.min(anchor.left, window.innerWidth - el.offsetWidth - 8));
    const h = el.offsetHeight;
    const top = anchor.bottom + 6 + h > window.innerHeight - 8 ? Math.max(8, anchor.top - h - 6) : anchor.bottom + 6;
    setPos({ left, top });
  }, [anchor]);
  useEffect(() => {
    const down = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) onClose(); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } };
    document.addEventListener("pointerdown", down, true);
    document.addEventListener("keydown", key, true);
    return () => { document.removeEventListener("pointerdown", down, true); document.removeEventListener("keydown", key, true); };
  }, [onClose]);
  useEffect(() => {
    ref.current?.querySelectorAll<HTMLElement>("[data-aktif='1']").forEach((el) => el.scrollIntoView({ block: "center" }));
  }, []);
  const kolom = (arr: number[], aktif: number, pilih: (n: number) => void, label: string) => (
    <div className="flex max-h-[196px] w-14 flex-col gap-0.5 overflow-y-auto pr-0.5" aria-label={label}>
      {arr.map((n) => (
        <button
          key={n}
          type="button"
          data-aktif={n === aktif ? "1" : "0"}
          onClick={() => pilih(n)}
          className={cx("h-6 shrink-0 rounded-md text-callout tabular-nums", n === aktif ? "bg-tint font-semibold text-white" : "text-label hover:bg-fill")}
        >
          {pad(n)}
        </button>
      ))}
    </div>
  );
  const menitList = Array.from({ length: 12 }, (_, i) => i * 5);
  if (!menitList.includes(menit)) menitList.push(menit), menitList.sort((a, b) => a - b);
  return createPortal(
    <div ref={ref} role="dialog" aria-label="Pilih jam" style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999 }} className="fixed z-[320] rounded-[14px] bg-surface/95 p-2 shadow-float ring-1 ring-edge backdrop-blur-xl">
      <div className="flex gap-1.5">
        {kolom(Array.from({ length: 24 }, (_, i) => i), jam, setJam, "Jam")}
        <span className="self-center text-callout font-semibold text-label-3">.</span>
        {kolom(menitList, menit, setMenit, "Menit")}
      </div>
      <div className="mt-1.5 flex justify-end border-t border-sep pt-1.5">
        <button type="button" onClick={() => { onPilih(`${pad(jam)}:${pad(menit)}`); onClose(); }} className="rounded-md bg-tint px-2.5 py-0.5 text-callout font-medium text-white">
          Pilih {pad(jam)}.{pad(menit)}
        </button>
      </div>
    </div>,
    document.body
  );
}

/**
 * Isian jam (nilai "HH:MM") yang selalu tampil "19.00" — pola sama dengan DateField.
 * iOS: ketuk → pemilih jam bawaan HP. macOS: popover kolom jam & menit.
 */
export function TimeField({
  value,
  onChange,
  label,
  required,
  error,
  placeholder = "Pilih jam",
  className,
  ariaLabel,
}: {
  value?: string;
  onChange: (hhmm: string) => void;
  label?: React.ReactNode;
  required?: boolean;
  error?: React.ReactNode;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
}) {
  const mac = usePlatform() === "mac";
  const id = React.useId();
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const teks = formatJam(value);
  const aria = ariaLabel || (typeof label === "string" ? label : "Pilih jam");
  const isi = (
    <div
      className={cx(
        "relative flex h-11 items-center gap-2 rounded-field bg-fill px-3.5 ring-1 ring-inset transition desk:h-[26px] desk:rounded-md desk:bg-surface desk:px-2",
        error ? "ring-negative/60" : "ring-edge/70 focus-within:ring-2 focus-within:ring-tint/40",
        className
      )}
    >
      <Clock aria-hidden className="h-4 w-4 shrink-0 text-tint desk:h-3.5 desk:w-3.5" />
      <span className={cx("min-w-0 flex-1 truncate text-[16px] tabular-nums sm:text-callout desk:text-body", teks ? "text-label" : "text-label-3")}>{teks || placeholder}</span>
      {mac ? (
        <button id={id} type="button" aria-label={aria} title={aria} onClick={(e) => setAnchor((e.currentTarget.parentElement as HTMLElement).getBoundingClientRect())} className="absolute inset-0 rounded-[inherit] focus-visible:outline-none" />
      ) : (
        <input
          id={id}
          type="time"
          value={value || ""}
          required={required}
          aria-label={aria}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={(e) => { try { (e.currentTarget as any).showPicker?.(); } catch { /* abaikan */ } }}
          className="!absolute !inset-0 !h-full !min-h-0 !w-full cursor-pointer opacity-0"
        />
      )}
      {anchor && <JamPopover anchor={anchor} value={value} onPilih={onChange} onClose={() => setAnchor(null)} />}
    </div>
  );
  if (!label) return isi;
  return (
    <div className="min-w-0 desk:grid desk:grid-cols-[minmax(88px,30%)_minmax(0,1fr)] desk:items-center desk:gap-x-3">
      <FieldLabel htmlFor={id} required={required}>{label}</FieldLabel>
      {isi}
      {error && <p className="mt-1 text-caption font-medium text-negative desk:col-start-2">{error}</p>}
    </div>
  );
}

export default TimeField;
