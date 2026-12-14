/**
 * NOTIFIKASI HP (Web Push via Firebase Cloud Messaging).
 * Server (functions › pengingatSewaOtomatis) mengirim pengingat sewa ke token yang disimpan di users/{email}.pushTokens,
 * jadi notifikasi tetap muncul walau aplikasi / Chrome sedang ditutup.
 */
import { deleteField, doc, FieldPath, setDoc, updateDoc } from "firebase/firestore";
import { app, db } from "./firebase";

const KUNCI_TOKEN = "urban_push_token";
export type StatusPush = "aktif" | "mati" | "ditolak" | "tidak-didukung";

const didukung = () => typeof window !== "undefined" && "serviceWorker" in navigator && "Notification" in window && "PushManager" in window;
/** iPhone hanya bisa menerima push bila aplikasi dipasang ke Layar Utama. */
export const perluPasangIphone = () =>
  typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent) && !(window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone);

/**
 * Fallback: sebagian HP/browser punya API notifikasi tetapi tidak bisa menerima push (mis. Firebase Messaging
 * tidak didukung, layanan push HP tidak ada). HP seperti ini ditandai per user-agent supaya notifikasi tidak
 * diwajibkan; tanda hilang sendiri bila browser diperbarui (user-agent berubah) atau lewat "Coba lagi".
 */
const KUNCI_TIDAK = "urban_push_tidak_didukung";
const ditandaiTidakDidukung = () => {
  try {
    const v = JSON.parse(localStorage.getItem(KUNCI_TIDAK) || "null");
    return Boolean(v && v.ua === navigator.userAgent);
  } catch {
    return false;
  }
};
export function tandaiTidakDidukung(email?: string | null) {
  if (perluPasangIphone()) return; // iPhone: cukup dipasang ke Layar Utama, jangan ditandai
  try {
    localStorage.setItem(KUNCI_TIDAK, JSON.stringify({ ua: navigator.userAgent, ts: Date.now() }));
  } catch {
    /* abaikan */
  }
  if (email)
    setDoc(doc(db, "users", email.toLowerCase()), { pushTidakDidukung: { ua: navigator.userAgent.slice(0, 140), ts: Date.now() } }, { merge: true }).catch(() => null);
}
export const hapusTandaTidakDidukung = () => {
  try {
    localStorage.removeItem(KUNCI_TIDAK);
  } catch {
    /* abaikan */
  }
};
let cekCache: Promise<boolean> | null = null;
/** Cek penuh (termasuk Firebase Messaging). false = HP/browser ini tidak bisa menerima push. */
export function cekDukunganPush(): Promise<boolean> {
  if (!didukung()) return Promise.resolve(false);
  if (!cekCache) cekCache = import("firebase/messaging").then((m) => m.isSupported()).catch(() => false);
  return cekCache;
}

export function statusPush(): StatusPush {
  if (!didukung() || ditandaiTidakDidukung()) return "tidak-didukung";
  if (Notification.permission === "denied") return "ditolak";
  return Notification.permission === "granted" && localStorage.getItem(KUNCI_TOKEN) ? "aktif" : "mati";
}

async function ambilToken(): Promise<string> {
  const { getMessaging, getToken, isSupported } = await import("firebase/messaging");
  if (!(await isSupported())) throw new Error("Browser ini belum mendukung notifikasi.");
  const base = import.meta.env.BASE_URL || "/";
  const reg = await navigator.serviceWorker.register(`${base}push-sw.js`, { scope: base });
  await navigator.serviceWorker.ready;
  return getToken(getMessaging(app), { serviceWorkerRegistration: reg });
}

async function simpanToken(email: string, token: string) {
  const lama = localStorage.getItem(KUNCI_TOKEN);
  await setDoc(doc(db, "users", email), {
    pushAktif: true,
    pushTidakDidukung: deleteField(),
    pushTokens: { [token]: { ts: Date.now(), ua: navigator.userAgent.slice(0, 140) } },
  }, { merge: true });
  if (lama && lama !== token) await updateDoc(doc(db, "users", email), new FieldPath("pushTokens", lama), deleteField()).catch(() => null);
  localStorage.setItem(KUNCI_TOKEN, token);
}

/** Minta izin & daftarkan HP ini untuk menerima notifikasi. */
export async function aktifkanPush(email: string | null | undefined): Promise<StatusPush> {
  if (!email) throw new Error("Masuk dulu untuk mengaktifkan notifikasi.");
  if (!didukung()) return "tidak-didukung";
  if (!(await cekDukunganPush())) {
    tandaiTidakDidukung(email);
    return "tidak-didukung";
  }
  const izin = await Notification.requestPermission();
  if (izin !== "granted") return izin === "denied" ? "ditolak" : "mati";
  let token: string;
  try {
    token = await ambilToken();
  } catch (e) {
    if (navigator.onLine === false) throw new Error("Tidak ada internet. Coba lagi saat online.");
    console.warn("[push] HP ini tidak bisa menerima notifikasi:", e);
    tandaiTidakDidukung(email);
    return "tidak-didukung";
  }
  hapusTandaTidakDidukung();
  await simpanToken(email.toLowerCase(), token);
  return "aktif";
}

/** Matikan notifikasi di HP ini. */
export async function matikanPush(email: string | null | undefined) {
  const token = localStorage.getItem(KUNCI_TOKEN);
  localStorage.removeItem(KUNCI_TOKEN);
  if (!email || !token) return;
  await updateDoc(doc(db, "users", email.toLowerCase()), new FieldPath("pushTokens", token), deleteField()).catch(() => null);
  try {
    const { deleteToken, getMessaging } = await import("firebase/messaging");
    await deleteToken(getMessaging(app));
  } catch { /* abaikan */ }
}

/** Saat aplikasi dibuka: perbarui token (token FCM bisa berganti) tanpa bertanya lagi. */
export async function segarkanPush(email: string | null | undefined) {
  if (!email || statusPush() !== "aktif") return;
  try { await simpanToken(email.toLowerCase(), await ambilToken()); } catch (e) { console.warn("[push]", e); }
}
