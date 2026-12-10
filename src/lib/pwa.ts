/**
 * PWA URBAN — semua akun WAJIB membuka aplikasi dari ikon di layar utama (HP & tablet).
 * Modul ringan (tanpa Firebase) supaya bisa dipakai di main.tsx sebelum App dimuat.
 */
const LOKAL = () => /^(localhost|127\.|192\.168\.)/.test(location.hostname);

/** Sedang berjalan sebagai aplikasi terpasang (bukan tab browser). */
export const modeAplikasi = (): boolean =>
  typeof window !== "undefined" &&
  (window.matchMedia?.("(display-mode: standalone)").matches ||
    window.matchMedia?.("(display-mode: fullscreen)").matches ||
    window.matchMedia?.("(display-mode: minimal-ui)").matches ||
    (navigator as any).standalone === true ||
    document.referrer.startsWith("android-app://"));

/** HP & tablet (perangkat sentuh tanpa mouse) — laptop/desktop tidak diwajibkan. */
export const perangkatSentuh = (): boolean => document.documentElement.dataset.device !== "desktop";

/** Tampilkan layar "Pasang URBAN" (blokir pemakaian lewat browser). */
export const perluGerbangPwa = (): boolean => perangkatSentuh() && !modeAplikasi() && !LOKAL();

// ---- Pasang langsung (Android Chrome / Edge / Samsung) ----
type PromptPasang = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };
let promptPasang: PromptPasang | null = null;
let baruTerpasang = false;
const pendengar = new Set<() => void>();
const kabari = () => pendengar.forEach((f) => f());

export function pasangPwa() {
  if (typeof window === "undefined") return;
  // Service worker: cache aset aplikasi (buka cepat walau jaringan lambat) + notifikasi push
  if ("serviceWorker" in navigator && !LOKAL()) {
    const base = import.meta.env.BASE_URL || "/";
    const daftar = () => navigator.serviceWorker.register(`${base}push-sw.js`, { scope: base }).catch(() => undefined);
    if (document.readyState === "complete") daftar();
    else window.addEventListener("load", daftar, { once: true });
  }
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    promptPasang = e as PromptPasang;
    kabari();
  });
  window.addEventListener("appinstalled", () => {
    promptPasang = null;
    baruTerpasang = true;
    kabari();
  });
}

export const statusPasang = () => ({ bisaLangsung: !!promptPasang, baruTerpasang });
export const subscribePwa = (cb: () => void) => {
  pendengar.add(cb);
  return () => {
    pendengar.delete(cb);
  };
};

export async function mintaPasang(): Promise<"accepted" | "dismissed" | "tidak"> {
  const p = promptPasang;
  if (!p) return "tidak";
  await p.prompt();
  const { outcome } = await p.userChoice;
  promptPasang = null;
  if (outcome === "accepted") baruTerpasang = true;
  kabari();
  return outcome;
}

/** Android Chrome: aplikasi sudah terpasang di HP ini (dibuka lewat browser). */
export async function sudahTerpasang(): Promise<boolean> {
  try {
    const apps = await (navigator as any).getInstalledRelatedApps?.();
    return Array.isArray(apps) && apps.length > 0;
  } catch {
    return false;
  }
}

export type JenisPeramban = "ios-safari" | "ios-lain" | "ios-inapp" | "android-chrome" | "android-samsung" | "android-inapp" | "android-lain" | "lain";

export function jenisPeramban(): JenisPeramban {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const inapp = /FBAN|FBAV|Instagram|Line\/|WhatsApp|TikTok|musical_ly|Snapchat|Twitter|GSA\//i.test(ua);
  if (ios) {
    if (inapp) return "ios-inapp";
    if (/CriOS|EdgiOS|FxiOS|OPiOS/i.test(ua)) return "ios-lain";
    return "ios-safari";
  }
  if (/Android/i.test(ua)) {
    if (inapp || /; wv\)/.test(ua)) return "android-inapp";
    if (/SamsungBrowser/i.test(ua)) return "android-samsung";
    if (/Chrome\//.test(ua) && !/Edg|OPR|Firefox|YaBrowser|UCBrowser|MiuiBrowser|HeyTap/i.test(ua)) return "android-chrome";
    return "android-lain";
  }
  return "lain";
}
