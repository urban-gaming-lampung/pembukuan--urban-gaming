import React, { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown } from "lucide-react";
import { cx } from "../foundations/cn";

export interface PickerOption<T extends string> {
  key: T;
  label: string;
  /** Keterangan kecil di bawah label pilihan (opsional). */
  desc?: string;
}

interface PickerRowProps<T extends string> {
  title: string;
  value: T;
  options: PickerOption<T>[];
  onChange: (v: T) => void;
  disabled?: boolean;
  className?: string;
}

const LEBAR_MENU = 260;
const JARAK = 6;
const TEPI = 16;

/**
 * Baris pilihan ala Pengaturan iOS (Picker gaya menu):
 * judul di kiri, nilai aktif + ⌃⌄ di kanan; ketuk baris → menu melayang dengan tanda ✓.
 * Pilihan langsung berlaku tanpa tombol Simpan. Untuk 2–7 pilihan; lebih banyak → daftar di Sheet.
 */
export function PickerRow<T extends string>({ title, value, options, onChange, disabled, className }: PickerRowProps<T>) {
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; atas: boolean } | null>(null);
  const rowRef = useRef<HTMLButtonElement>(null);
  const nilaiRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();
  const aktif = options.find((o) => o.key === value);

  const tutup = (kembalikanFokus = true) => {
    setShown(false);
    setOpen(false);
    setPos(null);
    if (kembalikanFokus) rowRef.current?.focus();
  };

  // Posisi menu: rata kanan dengan nilai; pindah ke atas bila tidak muat di bawah
  useLayoutEffect(() => {
    if (!open) return;
    const anchor = (nilaiRef.current || rowRef.current)?.getBoundingClientRect();
    const menu = menuRef.current;
    if (!anchor || !menu) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const w = Math.min(LEBAR_MENU, vw - TEPI * 2);
    const h = menu.offsetHeight;
    const left = Math.max(TEPI, Math.min(anchor.right - w, vw - TEPI - w));
    const muatBawah = anchor.bottom + JARAK + h <= vh - TEPI;
    const top = muatBawah ? anchor.bottom + JARAK : Math.max(TEPI, anchor.top - JARAK - h);
    setPos({ top, left, atas: !muatBawah });
    const raf = requestAnimationFrame(() => {
      setShown(true);
      const el = menu.querySelector<HTMLButtonElement>('[aria-checked="true"]') || menu.querySelector("button");
      el?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || rowRef.current?.contains(t)) return;
      tutup(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        tutup();
      }
    };
    const onGeser = () => tutup(false);
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", onGeser);
    window.addEventListener("scroll", onGeser, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", onGeser);
      window.removeEventListener("scroll", onGeser, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const pilih = (k: T) => {
    if (k !== value) {
      onChange(k);
      try {
        navigator.vibrate?.(8);
      } catch {
        /* abaikan */
      }
    }
    tutup();
  };

  const onMenuKey = (e: React.KeyboardEvent) => {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp" && e.key !== "Home" && e.key !== "End" && e.key !== "Tab") return;
    if (e.key === "Tab") {
      tutup();
      return;
    }
    e.preventDefault();
    const items = Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>("button") || []);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    const next =
      e.key === "Home" ? 0 : e.key === "End" ? items.length - 1 : e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
    items[next]?.focus();
  };

  return (
    <>
      <button
        ref={rowRef}
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? tutup() : setOpen(true))}
        className={cx(
          "flex min-h-[52px] w-full items-center justify-between gap-3 border-b border-sep px-4 py-3 text-left transition-colors last:border-b-0",
          "active:bg-fill focus-visible:bg-fill focus-visible:outline-none disabled:opacity-40",
          "desk:min-h-[40px] desk:py-1.5 desk:active:bg-transparent",
          className
        )}
      >
        <span className="min-w-0 text-callout font-medium text-label">{title}</span>
        <span
          ref={nilaiRef}
          className="flex min-w-0 shrink items-center gap-1 text-callout text-label-2 desk:h-6 desk:rounded-md desk:bg-surface desk:pl-2 desk:pr-1 desk:text-label desk:shadow-sm desk:ring-1 desk:ring-edge"
        >
          <span className="truncate">{aktif?.label ?? "—"}</span>
          <ChevronsUpDown className="h-3.5 w-3.5 shrink-0" aria-hidden />
        </span>
      </button>

      {open &&
        createPortal(
          <div
            ref={menuRef}
            id={menuId}
            role="menu"
            aria-label={title}
            onKeyDown={onMenuKey}
            style={{
              top: pos?.top ?? -9999,
              left: pos?.left ?? -9999,
              width: Math.min(LEBAR_MENU, (typeof window !== "undefined" ? window.innerWidth : LEBAR_MENU) - TEPI * 2),
            }}
            className={cx(
              "fixed z-[300] max-h-[calc(100vh-32px)] overflow-y-auto overscroll-contain rounded-tile bg-surface/90 shadow-float ring-1 ring-edge backdrop-blur-xl",
              "divide-y divide-sep transition-[opacity,transform] duration-150 ease-out motion-reduce:transition-none",
              "desk:divide-y-0 desk:rounded-[10px] desk:p-1",
              pos?.atas ? "origin-bottom-right" : "origin-top-right",
              shown ? "scale-100 opacity-100" : "scale-95 opacity-0"
            )}
          >
            {options.map((o) => {
              const dipilih = o.key === value;
              return (
                <button
                  key={o.key}
                  type="button"
                  role="menuitemradio"
                  aria-checked={dipilih}
                  onClick={() => pilih(o.key)}
                  className="group flex min-h-[44px] w-full items-center gap-2 py-2.5 pl-3 pr-4 text-left outline-none transition-colors hover:bg-fill/60 focus-visible:bg-fill active:bg-fill desk:min-h-[24px] desk:rounded-md desk:px-1.5 desk:py-1 desk:hover:bg-tint desk:focus-visible:bg-tint"
                >
                  <span className="flex w-5 shrink-0 justify-center">
                    {dipilih && <Check className="h-4 w-4 text-label desk:h-3.5 desk:w-3.5 desk:group-hover:text-white desk:group-focus-visible:text-white" strokeWidth={2.5} aria-hidden />}
                  </span>
                  <span className="min-w-0">
                    <span className="block text-callout text-label desk:group-hover:text-white desk:group-focus-visible:text-white">{o.label}</span>
                    {o.desc && <span className="block text-caption text-label-2 desk:group-hover:text-white/80 desk:group-focus-visible:text-white/80">{o.desc}</span>}
                  </span>
                </button>
              );
            })}
          </div>,
          document.body
        )}
    </>
  );
}

export default PickerRow;
