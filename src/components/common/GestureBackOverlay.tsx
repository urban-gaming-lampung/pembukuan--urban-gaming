import React, { useEffect, useRef } from "react";
import { ChevronLeft } from "lucide-react";
import { getTopBackEntry, triggerTopBackHandler } from "../../lib/gestureBack";

const EDGE_ZONE_PX = 38;
const LOCK_PX = 10;
const TRIGGER_DX = 72;
const FLICK_DX = 42;
const FLICK_VELOCITY = 0.45; // px/ms

/** Cek apakah elemen berada di dalam kontainer yang sedang ter-scroll horizontal ke kanan (mis. tabel). */
function adaScrollHorizontalAktif(target: EventTarget | null): boolean {
  let el = target instanceof HTMLElement ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.scrollLeft > 2 && el.scrollWidth > el.clientWidth + 2) {
      const ov = window.getComputedStyle(el).overflowX;
      if (ov === "auto" || ov === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** Elemen khusus yang menangani gestur sentuhnya sendiri (peta Leaflet, slider, detail Pengaturan HP). */
function targetDiabaikan(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  if (el.closest("[data-swipe-back-handled], [data-no-swipe-back], .leaflet-container")) return true;
  if (el.tagName === "INPUT" && (el as HTMLInputElement).type === "range") return true;
  return false;
}

/**
 * OVERLAY GESTURE BACK LAYAR SENTUH (iOS, Android, iPad, & Laptop Touchscreen)
 *
 * - Geser dari tepi kiri layar (<= 38px) ke kanan untuk kembali / menutup modal, sheet,
 *   pratinjau, atau sub-halaman teratas.
 * - Mengikuti jari 60–120fps lewat `requestAnimationFrame` langsung pada DOM ref (0 re-render per-piksel,
 *   tanpa `backdrop-filter` berat, dan aman terhadap pinch-zoom, scroll vertikal, serta scroll tabel horizontal).
 */
const GestureBackOverlay: React.FC = () => {
  const pillRef = useRef<HTMLDivElement>(null);
  const labelRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let tracking = false;
    let locked = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let curDx = 0;
    let curY = 0;
    let wasReady = false;
    let rafId: number | null = null;
    let hideTimer: number | null = null;

    const resetPill = (instant = false) => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      const pill = pillRef.current;
      if (!pill) return;
      pill.style.transition = instant ? "none" : "transform 180ms cubic-bezier(0.32,0.72,0,1), opacity 160ms ease";
      pill.style.opacity = "0";
      pill.style.transform = `translate3d(-56px, ${Math.round(curY)}px, 0) scale(0.86)`;
      pill.dataset.ready = "0";
    };

    const renderFrame = () => {
      rafId = null;
      const pill = pillRef.current;
      if (!pill || !locked) return;
      const visualX = Math.min(84, Math.max(0, curDx * 0.62));
      const progress = Math.min(1, curDx / TRIGGER_DX);
      const ready = curDx >= TRIGGER_DX;
      if (ready && !wasReady) {
        wasReady = true;
        try {
          navigator.vibrate?.(8);
        } catch {
          /* abaikan */
        }
      } else if (!ready && wasReady) {
        wasReady = false;
      }
      pill.dataset.ready = ready ? "1" : "0";
      pill.style.transition = "none";
      pill.style.opacity = String(Math.min(1, 0.25 + progress * 0.75));
      const scale = ready ? 1.06 : 0.88 + progress * 0.14;
      pill.style.transform = `translate3d(${Math.round(visualX - 36)}px, ${Math.round(curY)}px, 0) scale(${scale.toFixed(3)})`;
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) {
        if (tracking) {
          tracking = false;
          locked = false;
          resetPill(true);
        }
        return;
      }
      const touch = e.touches[0];
      if (touch.clientX > EDGE_ZONE_PX) return;
      if (targetDiabaikan(e.target) || adaScrollHorizontalAktif(e.target)) return;

      const top = getTopBackEntry();
      if (!top) return;

      if (hideTimer !== null) {
        window.clearTimeout(hideTimer);
        hideTimer = null;
      }
      tracking = true;
      locked = false;
      wasReady = false;
      startX = touch.clientX;
      startY = touch.clientY;
      startTime = performance.now();
      curDx = 0;
      const minY = 72;
      const maxY = Math.max(minY, window.innerHeight - 96);
      curY = Math.max(minY, Math.min(maxY, touch.clientY - 22));
      if (labelRef.current) labelRef.current.textContent = top.label || "Kembali";
    };

    const onTouchMove = (e: TouchEvent) => {
      if (!tracking) return;
      if (e.touches.length !== 1) {
        tracking = false;
        locked = false;
        resetPill(true);
        return;
      }
      const touch = e.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (!locked) {
        if (Math.abs(dy) > LOCK_PX && Math.abs(dy) >= Math.abs(dx) * 0.85) {
          // Scroll vertikal: lepaskan sepenuhnya agar tetap 120fps native
          tracking = false;
          return;
        }
        if (dx < -LOCK_PX) {
          tracking = false;
          return;
        }
        if (dx >= LOCK_PX && dx > Math.abs(dy) * 1.25) {
          locked = true;
        } else {
          return;
        }
      }

      curDx = Math.max(0, dx);
      if (rafId === null) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const finish = (cancelled: boolean) => {
      if (!tracking) return;
      const wasLocked = locked;
      const dx = curDx;
      const elapsed = Math.max(1, performance.now() - startTime);
      const velocity = dx / elapsed;

      tracking = false;
      locked = false;
      wasReady = false;

      if (wasLocked && !cancelled) {
        const shouldTrigger = dx >= TRIGGER_DX || (dx >= FLICK_DX && velocity >= FLICK_VELOCITY);
        if (shouldTrigger) {
          triggerTopBackHandler();
        }
      }
      resetPill(false);
    };

    const onTouchEnd = () => finish(false);
    const onTouchCancel = () => finish(true);

    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchCancel, { passive: true });

    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
      if (hideTimer !== null) window.clearTimeout(hideTimer);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchCancel);
    };
  }, []);

  return (
    <div
      ref={pillRef}
      aria-hidden="true"
      data-ready="0"
      style={{ opacity: 0, transform: "translate3d(-56px, 0, 0) scale(0.86)" }}
      className="pointer-events-none fixed left-0 top-0 z-[9999] flex h-11 items-center gap-1 rounded-full border border-sep bg-surface pl-2.5 pr-3.5 text-label shadow-float will-change-transform transition-[background-color,color,border-color] duration-150 data-[ready=1]:border-tint data-[ready=1]:bg-tint data-[ready=1]:text-white"
    >
      <ChevronLeft className="h-5 w-5 shrink-0" strokeWidth={2.4} />
      <span ref={labelRef} className="text-footnote font-semibold whitespace-nowrap">
        Kembali
      </span>
    </div>
  );
};

export default React.memo(GestureBackOverlay);
