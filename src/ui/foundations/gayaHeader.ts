/** Gaya header HP (iOS): "klasik" (kartu sapaan, bawaan) atau "judul" (judul besar iOS yang menyusut). Disimpan per perangkat. */
import { useSyncExternalStore } from "react";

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

export function setGayaHeader(g: GayaHeader) {
  try {
    if (g === "judul") localStorage.setItem(KUNCI, "judul");
    else localStorage.removeItem(KUNCI);
  } catch {
    /* abaikan */
  }
  window.dispatchEvent(new Event(EVENT));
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
