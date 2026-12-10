/** Gaya header HP (iOS): "klasik" (kartu sapaan, bawaan) atau "judul" (judul besar iOS yang menyusut). Disimpan di akun (Firestore) + cache lokal. */
import { useSyncExternalStore } from "react";
import { kirimPerubahanPref } from "../../lib/userPrefs";

export type GayaHeader = "klasik" | "judul";
const KUNCI = "urban.headerHp";
const EVENT = "urban:header-hp";

const baca = (): GayaHeader => {
  try {
    return localStorage.getItem(KUNCI) === "judul" ? "judul" : "klasik";
  } catch {
    return "klasik";
  }
};

export function bacaGayaHeader(): GayaHeader {
  return baca();
}

export function punyaGayaHeaderLokal(): boolean {
  try {
    const v = localStorage.getItem(KUNCI);
    return v === "judul" || v === "klasik";
  } catch {
    return false;
  }
}

export function setGayaHeader(g: GayaHeader, opts?: { simpanCloud?: boolean }) {
  try {
    localStorage.setItem(KUNCI, g);
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new Event(EVENT));
  if (opts?.simpanCloud !== false) {
    kirimPerubahanPref({ gayaHeader: g });
  }
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

export const useGayaHeader = (): GayaHeader => useSyncExternalStore(subscribe, baca, () => "klasik");
