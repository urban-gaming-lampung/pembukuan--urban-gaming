import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { useBodyScrollLock } from "../../hooks/useBodyScrollLock";
import { useBackHandler } from "../../lib/gestureBack";
import { cx } from "../foundations/cn";
import { MOTION } from "../foundations/motion";
import { usePlatform } from "../foundations/platform";
import { useInspector } from "../foundations/inspector";
import type { WarnaIkon } from "../foundations/tokens";
import { IconBadge } from "../surfaces/Card";
import { setProgresTarik, useKeluar, useLapisanIos } from "./lapisanIos";

const LEBAR_SHEET = {
  sm: "sm:max-w-[400px]",
  md: "sm:max-w-[520px]",
  lg: "sm:max-w-[720px]",
  xl: "sm:max-w-[960px]",
} as const;

/**
 * Lembar adaptif Apple (SSOT):
 * - Mobile (< sm): Bottom Sheet dari bawah dengan grabber 36×5px.
 * - Desktop / macOS (sm+): Sheet terpusat dengan titlebar translucent & tombol Esc.
 */
export const Sheet: React.FC<{
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  iconColor?: WarnaIkon;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  /** Sembunyikan tombol X bawaan hanya jika lembar tidak boleh ditutup langsung */
  hideClose?: boolean;
  footer?: React.ReactNode;
  size?: keyof typeof LEBAR_SHEET;
  variant?: "grouped" | "surface";
  zClassName?: string;
  /** Desktop (macOS): tampil di panel Inspector kanan, bukan lembar modal. Untuk detail/edit item terpilih. */
  inspector?: boolean;
  /** Desktop (macOS): lembar menempel pada jendela induk (mis. Pengaturan) — lebih ringkas & terpusat vertikal. */
  lekat?: boolean;
  children: React.ReactNode;
}> = ({
  open,
  onClose,
  title,
  subtitle,
  icon,
  iconColor = "blue",
  headerLeft,
  headerRight,
  hideClose = false,
  footer,
  size = "md",
  variant = "grouped",
  zClassName = "z-[250]",
  inspector = false,
  lekat = false,
  children,
}) => {
  const mac = usePlatform() === "mac";
  const { terlihat: inspTerlihat } = useInspector();
  const hostInspector = inspector && inspTerlihat && typeof document !== "undefined" ? document.getElementById("mac-inspector") : null;
  useBodyScrollLock(open && !hostInspector);
  useBackHandler(open && !hostInspector && !hideClose, onClose, { priority: 60, label: "Tutup" });
  // iOS: lembar = lapisan kedua (aplikasi di belakang mundur), animasi keluar, lembar bertumpuk ikut mundur
  const modal = !hostInspector;
  const { tampil, keluar } = useKeluar(open && modal, 300);
  const { mundur } = useLapisanIos(open && modal && !mac);
  const [animSelesai, setAnimSelesai] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (open) setAnimSelesai(false);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Esc hanya menutup lapisan teratas: lembar di panel kanan tidak ikut tertutup bila ada modal di atasnya
      const lapisan = Array.from(document.querySelectorAll('[aria-modal="true"]'));
      const atas = lapisan[lapisan.length - 1];
      if (hostInspector ? lapisan.length > 0 : atas && atas !== rootRef.current) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  // iOS 27: tarik gagang / kepala lembar ke bawah untuk menutup (HP & tablet) — manipulasi DOM langsung di rAF tanpa re-render per-piksel
  const backdropRef = useRef<HTMLDivElement>(null);
  const awal = useRef<{ y: number; t: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelHeightRef = useRef(600);
  const tarikRef = useRef(0);
  const rafTarikRef = useRef<number | null>(null);
  const [tarikTutup, setTarikTutup] = useState(0);

  const resetDomTarik = () => {
    if (rafTarikRef.current !== null) {
      cancelAnimationFrame(rafTarikRef.current);
      rafTarikRef.current = null;
    }
    tarikRef.current = 0;
    if (panelRef.current) {
      panelRef.current.style.transition = "";
      panelRef.current.style.willChange = "";
      if (!mundur) panelRef.current.style.transform = "";
    }
    if (backdropRef.current) backdropRef.current.style.opacity = "";
  };

  useEffect(() => {
    if (open) {
      resetDomTarik();
      setTarikTutup(0);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    return () => {
      if (rafTarikRef.current !== null) cancelAnimationFrame(rafTarikRef.current);
    };
  }, []);

  const jadwalkanTarik = (v: number) => {
    tarikRef.current = v;
    if (rafTarikRef.current !== null) return;
    rafTarikRef.current = requestAnimationFrame(() => {
      rafTarikRef.current = null;
      const y = tarikRef.current;
      if (panelRef.current) {
        panelRef.current.style.transition = "none";
        panelRef.current.style.willChange = "transform";
        panelRef.current.style.transform = y ? `translate3d(0, ${y}px, 0)` : "";
      }
      if (backdropRef.current) {
        backdropRef.current.style.opacity = y ? String(Math.max(0, 1 - y / 400)) : "";
      }
      if (!mundur) setProgresTarik(y > 0 ? y / panelHeightRef.current : 0);
    });
  };

  const selesaiTarik = (dy: number, v: number) => {
    resetDomTarik();
    if (dy > 120 || (dy > 40 && v > 0.6)) {
      setTarikTutup(dy);
      onClose();
    } else if (!mundur) {
      setProgresTarik(0);
    }
  };
  const mulaiTarik = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("button,a,input,select,textarea")) return;
    awal.current = { y: e.clientY, t: performance.now() };
    panelHeightRef.current = Math.max(240, panelRef.current?.offsetHeight || 600);
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const geserTarik = (e: React.PointerEvent) => {
    if (!awal.current) return;
    const dy = e.clientY - awal.current.y;
    jadwalkanTarik(dy > 0 ? dy : dy / 6);
  };
  const lepasTarik = (e: React.PointerEvent) => {
    if (!awal.current) return;
    const dy = e.clientY - awal.current.y;
    const v = dy / Math.max(1, performance.now() - awal.current.t);
    awal.current = null;
    selesaiTarik(dy, v);
  };
  const tarikProps = { onPointerDown: mulaiTarik, onPointerMove: geserTarik, onPointerUp: lepasTarik, onPointerCancel: lepasTarik };
  // Tarik dari isi lembar saat isi sudah di posisi paling atas (HP)
  const sentuh = useRef<{ y: number; t: number; aktif: boolean } | null>(null);
  const isiProps = mac
    ? {}
    : {
        onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
          if (e.currentTarget.scrollTop <= 0) {
            panelHeightRef.current = Math.max(240, panelRef.current?.offsetHeight || 600);
            sentuh.current = { y: e.touches[0].clientY, t: performance.now(), aktif: false };
          } else {
            sentuh.current = null;
          }
        },
        onTouchMove: (e: React.TouchEvent<HTMLDivElement>) => {
          const s0 = sentuh.current;
          if (!s0) return;
          const dy = e.touches[0].clientY - s0.y;
          if (!s0.aktif && (dy < 0 || e.currentTarget.scrollTop > 0)) {
            sentuh.current = null;
            return;
          }
          if (dy > 6) s0.aktif = true;
          if (s0.aktif) jadwalkanTarik(Math.max(0, dy));
        },
        onTouchEnd: (e: React.TouchEvent<HTMLDivElement>) => {
          const s0 = sentuh.current;
          sentuh.current = null;
          if (!s0?.aktif) return;
          const dy = e.changedTouches[0].clientY - s0.y;
          selesaiTarik(dy, dy / Math.max(1, performance.now() - s0.t));
        },
      };

  if (typeof document === "undefined" || (hostInspector ? !open : !tampil)) return null;

  if (hostInspector) {
    return createPortal(
      <div className="flex min-h-full flex-col" role="region" aria-label={typeof title === "string" ? title : "Detail"}>
        <header className="sticky top-0 z-10 flex items-center gap-2.5 border-b border-sep apple-bar px-4 py-2.5">
          {headerLeft ? <div className="shrink-0">{headerLeft}</div> : icon ? <IconBadge color={iconColor} size="sm">{icon}</IconBadge> : null}
          <div className="min-w-0 flex-1">
            {title && <h3 className="truncate text-headline text-label">{title}</h3>}
            {subtitle && <p className="truncate text-caption text-label-2">{subtitle}</p>}
          </div>
          {headerRight}
          {!hideClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              title="Tutup (Esc)"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-fill text-label-2 transition-colors hover:text-label"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </header>
        <div className="flex-1 px-4 py-4">{children}</div>
        {footer && <footer className="sticky bottom-0 border-t border-sep apple-bar px-4 py-3 desk:flex desk:flex-wrap desk:items-center desk:justify-end desk:gap-2 desk:[&>.flex-col]:flex-row-reverse desk:[&>.flex-col]:flex-wrap desk:[&>.flex-col]:items-center desk:[&>.grid]:flex desk:[&>.grid]:justify-end">{footer}</footer>}
      </div>,
      hostInspector
    );
  }

  return createPortal(
    <div
      ref={rootRef}
      className={cx("fixed inset-0 flex items-end justify-center sm:items-center sm:p-6 desk:items-start desk:pt-[60px]", lekat && "desk:!items-center desk:!pt-6", keluar && "pointer-events-none", zClassName)}
      role="dialog"
      aria-modal={keluar ? undefined : "true"}
    >
      <div
        ref={backdropRef}
        className={cx(
          "absolute inset-0 bg-black/30 dark:bg-black/45 sm:bg-black/35 sm:dark:bg-black/60 desk:bg-black/20 dark:desk:bg-black/45",
          keluar ? "ios-anim-backdrop-keluar" : MOTION.backdrop
        )}
        onClick={onClose}
        aria-hidden
      />
      <div
        className={cx(
          "relative z-10 flex max-h-[92vh] w-full flex-col overflow-hidden rounded-t-sheet shadow-float border border-white/65 dark:border-white/[0.14] ring-1 ring-black/10 dark:ring-white/10 sm:max-h-[86vh] sm:rounded-[32px] desk:max-h-[calc(100vh-96px)] desk:rounded-[20px]",
          keluar ? "ios-anim-sheet-keluar" : !animSelesai && MOTION.sheet,
          !mac && "urban-sheet-transisi",
          variant === "grouped" ? "apple-sheet-grouped" : "apple-sheet",
          LEBAR_SHEET[size],
          lekat && "desk:!max-h-[min(560px,calc(100vh-136px))] desk:!rounded-[12px]"
        )}
        ref={panelRef}
        onAnimationEnd={(e) => {
          if (e.target === e.currentTarget && !keluar) setAnimSelesai(true);
        }}
        style={
          keluar
            ? ({ ["--tarik-awal" as any]: `${tarikTutup}px` } as React.CSSProperties)
            : mundur
              ? { transform: "scale(0.94) translateY(-6px)", transformOrigin: "50% 0", filter: "brightness(0.82)" }
              : undefined
        }
      >
        <div className="flex touch-none justify-center pt-2.5 pb-1 sm:hidden" aria-hidden {...tarikProps}>
          <div className="h-[5px] w-9 rounded-full bg-label-3/50" />
        </div>

        {(title || subtitle || icon || headerLeft || headerRight || !hideClose) && (
          <header className="apple-bar flex shrink-0 touch-pan-x items-center justify-between gap-3 border-b border-sep px-4 py-3.5 sm:px-5 desk:py-2.5" {...tarikProps}>
            {headerLeft ? (
              <div className="shrink-0">{headerLeft}</div>
            ) : icon ? (
              <IconBadge color={iconColor}>{icon}</IconBadge>
            ) : null}

            <div className="min-w-0 flex-1">
              {title && <h3 className="truncate text-headline text-label">{title}</h3>}
              {subtitle && <p className="truncate text-caption text-label-2">{subtitle}</p>}
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {headerRight}
              {!hideClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Tutup"
                  title="Tutup (Esc)"
                  className="flex hit-44 h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fill text-label-2 transition-[color,transform,opacity] hover:text-label active:scale-95 active:opacity-70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </header>
        )}

        <div className="flex-1 overflow-y-auto overscroll-y-contain px-4 py-4 sm:px-5 sm:py-5 desk:py-4" {...isiProps}>{children}</div>

        {footer && (
          <footer className="apple-bar shrink-0 border-t border-sep px-4 sm:px-5 pt-3 pb-[max(14px,env(safe-area-inset-bottom))] desk:py-2.5 desk:flex desk:flex-wrap desk:items-center desk:justify-end desk:gap-2 desk:[&>.flex-col]:flex-row-reverse desk:[&>.flex-col]:flex-wrap desk:[&>.flex-col]:items-center desk:[&>.grid]:flex desk:[&>.grid]:justify-end">
            {footer}
          </footer>
        )}
      </div>
    </div>,
    document.body
  );
};
