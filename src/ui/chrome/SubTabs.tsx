import React from "react";
import { cx } from "../foundations/cn";

export type SubTabOption<T extends string> = {
  key: T;
  label: string;
  count?: number;
  icon?: React.ReactNode;
  /** Warna teks khusus (mis. merah untuk Pengeluaran, hijau untuk Pemasukan) */
  tone?: string;
};

/**
 * SATU-SATUNYA gaya segmented control (SSOT, Apple iOS 27 UI Kit / src/ui).
 * - size "md" (bawaan): tab sub-halaman, label HURUF BESAR.
 * - size "sm": pilihan kecil di dalam kartu (mis. urutkan Jumlah / Omzet).
 */
export function SubTabs<T extends string>({
  value,
  onChange,
  options,
  className = "",
  ariaLabel,
  size = "md",
}: {
  value: T;
  onChange: (k: T) => void;
  options: SubTabOption<T>[];
  className?: string;
  ariaLabel?: string;
  size?: "md" | "sm";
}) {
  const kecil = size === "sm";
  const padat = !kecil && options.length >= 4;
  const padatKecil = kecil && options.length >= 5;
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className={cx(
        "grid apple-segmented",
        kecil ? "gap-[3px] p-[3px] rounded-full" : "gap-1 p-1 rounded-full",
        // macOS 27: segmented control ringkas (Large 28 / Regular 24), lebar mengikuti isi
        "desk:gap-0 desk:rounded-lg desk:p-[2px]",
        !kecil && "desk:mx-auto desk:w-fit",
        className
      )}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const aktif = value === o.key;
        return (
          <button
            key={o.key}
            type="button"
            role="tab"
            aria-selected={aktif}
            onClick={() => onChange(o.key)}
            className={cx(
              "leading-tight whitespace-nowrap transition-[color,background-color,box-shadow] duration-150 flex items-center justify-center gap-1.5 text-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
              "desk:rounded-md desk:font-medium desk:normal-case desk:tracking-normal",
              kecil
                ? cx(
                    "hit-44 min-h-[34px] py-1.5 font-bold uppercase desk:min-h-[22px] desk:py-0.5",
                    padatKecil
                      ? "px-1.5 text-caption2 tracking-normal sm:px-3 sm:text-caption sm:tracking-wide"
                      : "px-3 text-caption tracking-wide"
                  )
                : cx(
                    "min-h-[44px] py-1.5 text-caption2 sm:text-footnote font-bold uppercase sm:tracking-wide desk:min-h-[26px] desk:py-0.5 desk:px-5 desk:text-callout",
                    padat ? "px-1 tracking-normal sm:px-3.5" : "px-2.5 tracking-normal sm:px-3.5"
                  ),
              aktif
                ? cx("apple-segmented-thumb", o.tone || "text-label")
                : cx(
                    o.tone ? cx(o.tone, "opacity-65 hover:opacity-90") : "text-label-2 hover:text-label",
                    "hover:bg-white/35 dark:hover:bg-white/[0.06] active:bg-white/50 dark:active:bg-white/[0.10]"
                  )
            )}
          >
            {o.icon && <span aria-hidden className="[&>svg]:h-3.5 [&>svg]:w-3.5 shrink-0">{o.icon}</span>}
            <span className="truncate">{o.label}</span>
            {typeof o.count === "number" && <span className="tabular-nums font-semibold opacity-55">{o.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export default SubTabs;
