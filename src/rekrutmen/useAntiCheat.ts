import { useEffect, useRef } from "react";
import type { EventPelanggaran } from "../lib/rekrutmenTypes";

/**
 * HOOK PENGAWAS ANTI-CURANG KHUSUS HP (iOS Safari & Android Chrome) + Desktop.
 *
 * - Mendeteksi pindah tab, pindah aplikasi (ChatGPT/WA/Google), layar terkunci (`visibilitychange`, `blur`, `pagehide`).
 * - Mendeteksi Android Split-Screen / Floating Window (`visualViewport` & `resize` anomaly),
 *   dengan pengecualian cerdas untuk keyboard virtual di soal Esai agar tidak terjadi false positive.
 * - Memblokir copy, cut, paste, contextmenu (tekan lama), dan shortcut DevTools.
 * - Mengaktifkan Screen Wake Lock (Android Chrome) agar layar tidak mati saat membaca soal.
 */

export interface AntiCheatEventPayload {
  type: EventPelanggaran["type"];
  durationMs?: number;
  detail?: string;
}

export function useAntiCheat(options: {
  enabled: boolean;
  /** Saat soal Esai aktif, keyboard HP boleh muncul tanpa memicu false-positive split-screen tinggi. */
  isEssayQuestion: boolean;
  onEvent: (ev: AntiCheatEventPayload) => void;
}) {
  const { enabled, isEssayQuestion, onEvent } = options;
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  const isEssayRef = useRef(isEssayQuestion);
  isEssayRef.current = isEssayQuestion;

  useEffect(() => {
    if (!enabled) return;

    let leftAt: number | null = null;
    let lastExitReportAt = 0;
    let lastSplitReportAt = 0;
    let lastCopyReportAt = 0;
    const baseWidth = window.innerWidth;
    const baseHeight = window.innerHeight;
    let wakeLockSentinel: any = null;

    // 1. Screen Wake Lock (Android Chrome / Browser modern)
    const requestWakeLock = async () => {
      try {
        const nav = navigator as any;
        if (nav?.wakeLock?.request) {
          wakeLockSentinel = await nav.wakeLock.request("screen");
        }
      } catch {
        /* tidak didukung iOS versi lama atau baterai hemat */
      }
    };
    requestWakeLock();

    const markLeft = () => {
      if (leftAt === null) leftAt = Date.now();
    };

    const reportReturn = (source: "TAB_HIDDEN" | "WINDOW_BLUR") => {
      if (leftAt === null) return;
      const now = Date.now();
      const durationMs = Math.max(0, now - leftAt);
      leftAt = null;
      // Debounce agar visibilitychange + blur tidak lapor ganda dalam 1 kejadian
      if (now - lastExitReportAt < 1200) return;
      lastExitReportAt = now;

      if (durationMs < 1500 && source === "WINDOW_BLUR") {
        onEventRef.current({
          type: "SOFT_BLUR",
          durationMs,
          detail: `Fokus layar sempat berpindah sebentar (${(durationMs / 1000).toFixed(1)} detik).`,
        });
        return;
      }
      onEventRef.current({
        type: source,
        durationMs,
        detail:
          source === "TAB_HIDDEN"
            ? `Keluar dari halaman/tab ujian selama ${(durationMs / 1000).toFixed(1)} detik.`
            : `Fokus aplikasi berpindah selama ${(durationMs / 1000).toFixed(1)} detik.`,
      });
    };

    const onVisibilityChange = () => {
      if (document.hidden) {
        markLeft();
      } else {
        reportReturn("TAB_HIDDEN");
        requestWakeLock();
      }
    };

    const onBlur = () => {
      markLeft();
    };

    const onFocus = () => {
      if (!document.hidden) {
        reportReturn("WINDOW_BLUR");
      }
    };

    const onPageHide = () => {
      markLeft();
    };

    // 2. Deteksi Split-Screen / Floating Pop-up Window (Android Chrome / Tablet / Desktop)
    const checkViewportAnomaly = () => {
      const now = Date.now();
      if (now - lastSplitReportAt < 4000) return;
      const vw = window.visualViewport?.width ?? window.innerWidth;
      const vh = window.visualViewport?.height ?? window.innerHeight;
      const isOrientationSwap = Math.abs(vw - baseHeight) < 80 && Math.abs(vh - baseWidth) < 120;
      if (isOrientationSwap) return;

      const widthShrinkRatio = baseWidth > 0 ? (baseWidth - vw) / baseWidth : 0;
      const heightShrinkRatio = baseHeight > 0 ? (baseHeight - vh) / baseHeight : 0;

      // Lebar menyusut >18% selalu mencurigakan (split-screen berdampingan / floating window)
      if (widthShrinkRatio > 0.18) {
        lastSplitReportAt = now;
        onEventRef.current({
          type: "VIEWPORT_SPLIT",
          detail: `Lebar layar menyusut ${Math.round(widthShrinkRatio * 100)}% (indikasi Split-Screen / Floating Window).`,
        });
        return;
      }

      // Tinggi menyusut >26% di soal pilihan ganda (tanpa keyboard) = indikasi split-screen atas-bawah / pop-up
      if (!isEssayRef.current && heightShrinkRatio > 0.26) {
        lastSplitReportAt = now;
        onEventRef.current({
          type: "VIEWPORT_SPLIT",
          detail: `Tinggi layar menyusut ${Math.round(heightShrinkRatio * 100)}% saat soal pilihan ganda (indikasi Split-Screen / Pop-up).`,
        });
      }
    };

    // 3. Blokir Copy, Cut, Context Menu (long-press), Drag, & Shortcut DevTools
    const blockCopy = (e: ClipboardEvent) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastCopyReportAt > 2500) {
        lastCopyReportAt = now;
        onEventRef.current({ type: "COPY_ATTEMPT", detail: "Mencoba menyalin teks soal." });
      }
    };

    const blockPaste = (e: ClipboardEvent) => {
      e.preventDefault();
      const now = Date.now();
      if (now - lastCopyReportAt > 2500) {
        lastCopyReportAt = now;
        onEventRef.current({ type: "PASTE_ATTEMPT", detail: "Mencoba menempel teks dari clipboard." });
      }
    };

    const blockContext = (e: MouseEvent) => {
      e.preventDefault();
    };

    const blockKey = (e: KeyboardEvent) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      if (
        e.key === "F12" ||
        (mod && e.shiftKey && (k === "i" || k === "j" || k === "c")) ||
        (mod && k === "u")
      ) {
        e.preventDefault();
        onEventRef.current({ type: "DEVTOOLS_OR_SHORTCUT", detail: `Shortcut terlarang (${e.key}).` });
        return;
      }
      if (mod && (k === "c" || k === "x" || k === "a")) {
        // Izinkan Ctrl+A hanya di dalam textarea esai
        if (!(k === "a" && isEssayRef.current)) {
          e.preventDefault();
          const now = Date.now();
          if (now - lastCopyReportAt > 2500) {
            lastCopyReportAt = now;
            onEventRef.current({ type: "COPY_ATTEMPT", detail: `Shortcut salin (${k.toUpperCase()}).` });
          }
        }
      }
      if (mod && k === "v") {
        e.preventDefault();
        const now = Date.now();
        if (now - lastCopyReportAt > 2500) {
          lastCopyReportAt = now;
          onEventRef.current({ type: "PASTE_ATTEMPT", detail: "Shortcut tempel (Ctrl/Cmd+V)." });
        }
      }
    };

    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("resize", checkViewportAnomaly);
    window.visualViewport?.addEventListener("resize", checkViewportAnomaly);
    document.addEventListener("copy", blockCopy);
    document.addEventListener("cut", blockCopy);
    document.addEventListener("paste", blockPaste);
    document.addEventListener("contextmenu", blockContext);
    window.addEventListener("keydown", blockKey);
    window.addEventListener("beforeunload", onBeforeUnload);

    return () => {
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("resize", checkViewportAnomaly);
      window.visualViewport?.removeEventListener("resize", checkViewportAnomaly);
      document.removeEventListener("copy", blockCopy);
      document.removeEventListener("cut", blockCopy);
      document.removeEventListener("paste", blockPaste);
      document.removeEventListener("contextmenu", blockContext);
      window.removeEventListener("keydown", blockKey);
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (wakeLockSentinel?.release) {
        wakeLockSentinel.release().catch(() => null);
      }
    };
  }, [enabled]);
}
