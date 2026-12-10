/**
 * PLATFORM — HP & tablet sentuh mengikuti iOS 27, laptop/komputer dengan mouse mengikuti macOS 27.
 *
 *  phone   : lebar < 768
 *  tablet  : lebar ≥ 768 dan input sentuh (iPad, termasuk landscape)
 *  desktop : lebar ≥ 1024 dan mouse/trackpad (hover + pointer halus); laptop layar sentuh tetap desktop
 *
 * Tampilan macOS aktif bawaan di desktop untuk semua akun (tersedia saklar fallback sementara per browser).
 * Atribut di <html>: data-device = phone|tablet|desktop, data-platform = ios|mac.
 * Varian Tailwind: `phone:` `tablet:` `desk:` (desk = platform mac).
 */
import { useSyncExternalStore } from "react";
import { kirimPerubahanPref } from "../../lib/userPrefs";

export type LayoutMode = "phone" | "tablet" | "desktop";
export type Platform = "ios" | "mac";

const KUNCI_BETA = "urban.uiDesktopV2";
const EVENT = "urban:platform";

const MQ_DESKTOP = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";
const MQ_TABLET = "(min-width: 768px)";

const mq = (q: string) => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q) : null);

export function bacaBetaDesktop(): boolean {
  try {
    return localStorage.getItem(KUNCI_BETA) !== "0";
  } catch {
    return true;
  }
}

export function punyaBetaDesktopLokal(): boolean {
  try {
    const v = localStorage.getItem(KUNCI_BETA);
    return v === "0" || v === "1";
  } catch {
    return false;
  }
}

export function setBetaDesktop(on: boolean, opts?: { simpanCloud?: boolean }) {
  try {
    localStorage.setItem(KUNCI_BETA, on ? "1" : "0");
  } catch {
    /* penyimpanan tidak tersedia: abaikan */
  }
  terapkanPlatform();
  if (opts?.simpanCloud !== false) {
    kirimPerubahanPref({ betaDesktop: on });
  }
}

export function hitungLayoutMode(): LayoutMode {
  if (mq(MQ_DESKTOP)?.matches) return "desktop";
  if (mq(MQ_TABLET)?.matches) return "tablet";
  return "phone";
}

export function hitungPlatform(mode = hitungLayoutMode()): Platform {
  return mode === "desktop" && bacaBetaDesktop() ? "mac" : "ios";
}

let snapshot = "";
function terapkanPlatform() {
  if (typeof document === "undefined") return;
  const mode = hitungLayoutMode();
  const platform = hitungPlatform(mode);
  const el = document.documentElement;
  if (el.dataset.device !== mode) el.dataset.device = mode;
  if (el.dataset.platform !== platform) el.dataset.platform = platform;
  const baru = `${mode}|${platform}`;
  if (baru !== snapshot) {
    snapshot = baru;
    window.dispatchEvent(new Event(EVENT));
  }
}

let terpasang = false;
/** Dipanggil sekali di main.tsx sebelum render. */
export function pasangPlatform() {
  if (terpasang || typeof window === "undefined") return;
  terpasang = true;
  if (/Android/i.test(navigator.userAgent)) document.documentElement.dataset.android = "1";
  terapkanPlatform();
  for (const q of [MQ_DESKTOP, MQ_TABLET]) mq(q)?.addEventListener?.("change", terapkanPlatform);
  window.addEventListener("storage", (e) => {
    if (e.key === KUNCI_BETA) terapkanPlatform();
  });
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  return () => window.removeEventListener(EVENT, cb);
};
const ambil = () => snapshot || `${hitungLayoutMode()}|${hitungPlatform()}`;

/** Mode perangkat saat ini (reaktif terhadap ubah ukuran jendela & saklar beta). */
export function useLayoutMode(): LayoutMode {
  return useSyncExternalStore(subscribe, ambil, () => "phone|ios").split("|")[0] as LayoutMode;
}

/** Platform tampilan: "mac" hanya untuk desktop dengan saklar beta menyala. */
export function usePlatform(): Platform {
  return useSyncExternalStore(subscribe, ambil, () => "phone|ios").split("|")[1] as Platform;
}

export const useDesktopMac = () => usePlatform() === "mac";
