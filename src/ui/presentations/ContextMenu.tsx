import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronsUpDown } from "lucide-react";
import { cx } from "../foundations/cn";
import { usePlatform } from "../foundations/platform";

export interface MenuItem {
  label: string;
  icon?: React.ReactNode;
  onSelect: () => void;
  destructive?: boolean;
  disabled?: boolean;
  /** Glyph shortcut (desktop), mis. "⌘E" */
  shortcut?: string;
}
export type MenuEntry = MenuItem | "separator";

const TEPI = 8;

/** Menu melayang ala iOS 27 (HP/tablet) / macOS 27 (desktop) di titik tertentu. */
export function MenuMelayang({ x, y, items, onClose, label, lebar }: { x: number; y: number; items: MenuEntry[]; onClose: () => void; label?: string; lebar?: number }) {
  const mac = usePlatform() === "mac";
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = Math.max(TEPI, Math.min(x, window.innerWidth - w - TEPI));
    const top = y + h + TEPI > window.innerHeight ? Math.max(TEPI, y - h) : y;
    setPos({ left, top });
    requestAnimationFrame(() => el.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus({ preventScroll: true }));
  }, [x, y]);

  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        return;
      }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const list = Array.from(ref.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") || []);
      const i = list.indexOf(document.activeElement as HTMLButtonElement);
      list[(i + (e.key === "ArrowDown" ? 1 : -1) + list.length) % list.length]?.focus();
    };
    const tutup = () => onClose();
    document.addEventListener("pointerdown", onDown, true);
    document.addEventListener("keydown", onKey, true);
    window.addEventListener("resize", tutup);
    window.addEventListener("scroll", tutup, true);
    return () => {
      document.removeEventListener("pointerdown", onDown, true);
      document.removeEventListener("keydown", onKey, true);
      window.removeEventListener("resize", tutup);
      window.removeEventListener("scroll", tutup, true);
    };
  }, [onClose]);

  return createPortal(
    <div
      ref={ref}
      role="menu"
      aria-label={label}
      style={{ left: pos?.left ?? -9999, top: pos?.top ?? -9999, ...(lebar ? { width: lebar } : {}) }}
      className={cx(
        "fixed z-[300] max-h-[calc(100vh-32px)] overflow-y-auto overscroll-contain bg-surface/90 shadow-float ring-1 ring-edge backdrop-blur-xl transition-opacity duration-100",
        mac ? "w-[220px] rounded-[10px] p-1" : "w-[250px] rounded-tile",
        pos ? "opacity-100" : "opacity-0"
      )}
    >
      {items.map((it, i) =>
        it === "separator" ? (
          <div key={`s${i}`} role="separator" className={mac ? "mx-2 my-1 h-px bg-sep" : "h-[6px] bg-fill"} />
        ) : (
          <button
            key={`${it.label}${i}`}
            type="button"
            role="menuitem"
            disabled={it.disabled}
            onClick={() => {
              onClose();
              it.onSelect();
            }}
            className={cx(
              "flex w-full items-center text-left outline-none transition-colors disabled:opacity-40",
              mac
                ? "h-6 gap-2 rounded-md px-2 text-body hover:bg-tint hover:text-white focus-visible:bg-tint focus-visible:text-white"
                : "min-h-[44px] justify-between gap-3 border-b border-sep px-4 py-2.5 text-callout last:border-b-0 hover:bg-fill/60 focus-visible:bg-fill active:bg-fill",
              it.destructive ? "text-negative" : "text-label"
            )}
          >
            {mac && <span className="flex w-4 shrink-0 justify-center [&>svg]:h-3.5 [&>svg]:w-3.5">{it.icon}</span>}
            <span className="min-w-0 flex-1 truncate">{it.label}</span>
            {mac
              ? it.shortcut && <span className="shrink-0 text-callout opacity-60">{it.shortcut}</span>
              : it.icon && <span className="flex shrink-0 [&>svg]:h-[18px] [&>svg]:w-[18px]">{it.icon}</span>}
          </button>
        )
      )}
    </div>,
    document.body
  );
}

/**
 * Bungkus elemen supaya punya menu konteks: klik kanan (desktop) atau tekan lama 0,5 dtk (HP/tablet).
 * Tetap sediakan jalur lain (tombol/menu "…") untuk aksi yang sama — menu konteks hanya jalan pintas.
 */
export function ContextMenu({
  items,
  children,
  className,
  disabled,
  label,
}: {
  items: MenuEntry[] | (() => MenuEntry[]);
  children: React.ReactNode;
  className?: string;
  disabled?: boolean;
  label?: string;
}) {
  const [titik, setTitik] = useState<{ x: number; y: number } | null>(null);
  const tekan = useRef<{ x: number; y: number; t: number } | null>(null);
  const timer = useRef<number>();
  const abaikanKlik = useRef(false);

  const buka = (x: number, y: number) => setTitik({ x, y });
  const batal = () => {
    window.clearTimeout(timer.current);
    tekan.current = null;
  };

  if (disabled) return <div className={className}>{children}</div>;

  return (
    <div
      className={cx("[-webkit-touch-callout:none] [@media(pointer:coarse)]:select-none", className)}
      onContextMenu={(e) => {
        e.preventDefault();
        buka(e.clientX, e.clientY);
      }}
      onPointerDown={(e) => {
        if (e.pointerType === "mouse") return;
        tekan.current = { x: e.clientX, y: e.clientY, t: Date.now() };
        timer.current = window.setTimeout(() => {
          if (!tekan.current) return;
          abaikanKlik.current = true;
          try {
            navigator.vibrate?.(10);
          } catch {
            /* abaikan */
          }
          buka(tekan.current.x, tekan.current.y);
          tekan.current = null;
        }, 500);
      }}
      onPointerMove={(e) => {
        if (tekan.current && Math.hypot(e.clientX - tekan.current.x, e.clientY - tekan.current.y) > 8) batal();
      }}
      onPointerUp={batal}
      onPointerCancel={batal}
      onClickCapture={(e) => {
        if (abaikanKlik.current) {
          abaikanKlik.current = false;
          e.preventDefault();
          e.stopPropagation();
        }
      }}
    >
      {children}
      {titik && (
        <MenuMelayang x={titik.x} y={titik.y} label={label} items={typeof items === "function" ? items() : items} onClose={() => setTitik(null)} />
      )}
    </div>
  );
}

export default ContextMenu;

/** Tombol "⋯" / pull-down: membuka menu di bawah tombol (aksi tambahan & berbahaya). */
export function MenuButton({
  items,
  children,
  label,
  className,
  disabled,
}: {
  items: MenuEntry[];
  children: React.ReactNode;
  label: string;
  className?: string;
  disabled?: boolean;
}) {
  const [titik, setTitik] = useState<{ x: number; y: number } | null>(null);
  return (
    <>
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={!!titik}
        disabled={disabled}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setTitik(titik ? null : { x: r.left, y: r.bottom + 4 });
        }}
        className={cx(
          "flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-fill text-label transition-colors hover:brightness-95 disabled:opacity-40 desk:h-7 desk:w-7 [&>svg]:h-[18px] [&>svg]:w-[18px] desk:[&>svg]:h-4 desk:[&>svg]:w-4",
          className
        )}
      >
        {children}
      </button>
      {titik && <MenuMelayang x={titik.x} y={titik.y} label={label} items={items} onClose={() => setTitik(null)} />}
    </>
  );
}

/** Pop-up button macOS (HP: kapsul kecil): nilai aktif + ⌃⌄, klik → menu dengan tanda ✓. */
export function PopUpButton<T extends string>({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: T;
  options: { key: T; label: string }[];
  onChange: (v: T) => void;
  label: string;
  className?: string;
}) {
  const [titik, setTitik] = useState<{ x: number; y: number } | null>(null);
  const aktif = options.find((o) => o.key === value);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!titik}
        aria-label={label}
        title={label}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setTitik(titik ? null : { x: r.left, y: r.bottom + 4 });
        }}
        className={cx(
          "inline-flex h-8 max-w-[240px] shrink-0 items-center gap-1 rounded-full bg-fill pl-3 pr-2 text-footnote font-semibold text-label transition hover:brightness-95 dark:hover:brightness-110",
          "desk:h-6 desk:rounded-md desk:pl-2 desk:pr-1.5 desk:text-callout desk:font-medium",
          className
        )}
      >
        <span className="truncate">{aktif?.label ?? label}</span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-label-2" aria-hidden />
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
}

/**
 * Pengganti `<select>` bawaan berbentuk kolom isian (iOS 44px / macOS 26px):
 * nilai aktif + ⌃⌄, ketuk → menu ✓ selebar kolom. `kosongWarning` = kolom kuning bila belum dipilih.
 */
export function PilihField<T extends string>({
  value,
  options,
  onChange,
  placeholder,
  label,
  kosongWarning,
  className,
  disabled,
}: {
  value: T | "";
  options: { key: T; label: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  placeholder: string;
  label: string;
  kosongWarning?: boolean;
  className?: string;
  disabled?: boolean;
}) {
  const [titik, setTitik] = useState<{ x: number; y: number; w: number } | null>(null);
  const aktif = options.find((o) => o.key === value);
  return (
    <>
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={!!titik}
        aria-label={label}
        title={label}
        disabled={disabled}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setTitik(titik ? null : { x: r.left, y: r.bottom + 4, w: Math.max(220, r.width) });
        }}
        className={cx(
          "flex h-11 w-full min-w-0 items-center justify-between gap-2 rounded-field px-3.5 text-left text-[16px] font-medium transition disabled:cursor-not-allowed disabled:opacity-50 sm:text-footnote",
          "desk:h-[26px] desk:rounded-md desk:px-2 desk:text-body",
          aktif ? "bg-fill text-label" : kosongWarning ? "bg-warning/10 text-warning ring-1 ring-inset ring-warning/40 dark:bg-warning/15" : "bg-fill text-label-3",
          className
        )}
      >
        <span className="min-w-0 flex-1 truncate">{aktif?.label ?? placeholder}</span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-70" aria-hidden />
      </button>
      {titik && (
        <MenuMelayang
          x={titik.x}
          y={titik.y}
          lebar={titik.w}
          label={label}
          items={options.map((o) => ({ label: o.label, disabled: o.disabled, icon: o.key === value ? <Check /> : undefined, onSelect: () => onChange(o.key) }))}
          onClose={() => setTitik(null)}
        />
      )}
    </>
  );
}
