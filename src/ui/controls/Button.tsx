import React from "react";
import { Loader2 } from "lucide-react";
import { cx } from "../foundations/cn";

/**
 * CONTROLS — Tombol kapsul & tombol ikon lingkaran ala Apple iOS 27 & macOS.
 */

export const VARIAN_TOMBOL = {
  filled: "bg-action text-action-label shadow-[0_1px_2px_rgba(0,0,0,0.08)] hover:opacity-85 active:opacity-75",
  tinted: "bg-action/[0.08] text-action dark:bg-action/[0.15] hover:bg-action/[0.13] dark:hover:bg-action/[0.22] active:opacity-75",
  gray: "bg-fill text-label hover:brightness-[0.95] dark:hover:brightness-115 active:opacity-70",
  plain: "text-label hover:bg-fill/70 active:opacity-60",
  destructive: "bg-negative/[0.12] text-negative dark:bg-negative/[0.20] hover:bg-negative/[0.18] dark:hover:bg-negative/[0.28] active:opacity-75",
} as const;

const DASAR_TOMBOL = "inline-flex select-none items-center justify-center gap-1.5 transition-[opacity,background-color,transform] duration-150 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-tint/35 [&>svg]:h-4 [&>svg]:w-4";

const UKURAN_TOMBOL = {
  lg: "h-[50px] rounded-full px-5 text-headline desk:h-8 desk:px-4 desk:text-body desk:font-medium",
  md: "h-11 rounded-full px-4 text-subhead font-semibold desk:h-7 desk:px-3.5 desk:text-callout desk:font-medium",
  sm: "hit-44 h-8 rounded-full px-3 text-footnote font-semibold desk:h-6 desk:px-2.5 desk:text-callout desk:font-medium",
} as const;

const UKURAN_IKON_TOMBOL = {
  sm: "hit-44 h-8 w-8 [&>svg]:h-4 [&>svg]:w-4 desk:h-6 desk:w-6 desk:[&>svg]:h-3.5 desk:[&>svg]:w-3.5",
  md: "hit-44 h-9 w-9 [&>svg]:h-[18px] [&>svg]:w-[18px] desk:h-7 desk:w-7 desk:[&>svg]:h-4 desk:[&>svg]:w-4",
  lg: "h-11 w-11 [&>svg]:h-5 [&>svg]:w-5 desk:h-8 desk:w-8 desk:[&>svg]:h-[18px] desk:[&>svg]:w-[18px]",
} as const;

/** Kelas tombol untuk elemen non-<button> (mis. <label> unggah file) agar ukurannya sama persis. */
export const kelasTombol = (variant: keyof typeof VARIAN_TOMBOL = "gray", size: keyof typeof UKURAN_TOMBOL = "md") =>
  cx("cursor-pointer", DASAR_TOMBOL, VARIAN_TOMBOL[variant], UKURAN_TOMBOL[size]);

/** Tombol ala Apple iOS & macOS: filled (aksi utama), tinted, gray, plain, destructive. */
export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: keyof typeof VARIAN_TOMBOL;
    size?: keyof typeof UKURAN_TOMBOL;
    icon?: React.ReactNode;
    loading?: boolean;
    block?: boolean;
  }
> = ({ variant = "filled", size = "md", icon, loading, block, disabled, className, children, type = "button", ...rest }) => (
  <button
    type={type}
    disabled={disabled || loading}
    {...rest}
    className={cx(
      DASAR_TOMBOL,
      VARIAN_TOMBOL[variant],
      UKURAN_TOMBOL[size],
      block && "w-full desk:w-auto",
      className
    )}
  >
    {loading ? <Loader2 className="animate-spin" aria-hidden /> : icon}
    {children}
  </button>
);

/** Tombol ikon lingkaran (SSOT iOS 27 — 32px sm, 36px md, 44px lg). */
export const IconButton: React.FC<
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
    label: string;
    variant?: keyof typeof VARIAN_TOMBOL;
    size?: keyof typeof UKURAN_IKON_TOMBOL;
    loading?: boolean;
    badge?: React.ReactNode;
  }
> = ({ label, variant = "gray", size = "md", loading, badge, disabled, className, children, type = "button", ...rest }) => (
  <button
    type={type}
    aria-label={label}
    title={rest.title ?? label}
    disabled={disabled || loading}
    {...rest}
    className={cx(
      "relative inline-flex shrink-0 select-none items-center justify-center rounded-full transition-[opacity,background-color,transform] duration-150 disabled:pointer-events-none disabled:opacity-40 focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-tint/35",
      VARIAN_TOMBOL[variant],
      UKURAN_IKON_TOMBOL[size],
      className
    )}
  >
    {loading ? <Loader2 className="animate-spin" aria-hidden /> : children}
    {badge}
  </button>
);
