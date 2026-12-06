/**
 * Lapisan iOS 27 (HP): saat lembar terbuka, aplikasi di belakang mengecil (±0,93), sudut membulat
 * dan turun setinggi status bar — lembar tampil sebagai lapisan kedua. Saat lembar ditarik turun,
 * aplikasi kembali membesar mengikuti jari. Lembar bertumpuk: lembar di bawah ikut mundur.
 * Hanya HP iOS (data-device=phone, data-platform=ios); tablet & Mac tidak berubah.
 */
import { useEffect, useState, useSyncExternalStore } from "react";

let tumpukan: number[] = [];
let idBerikut = 1;
let simpanY = 0;
let timerLepas: ReturnType<typeof setTimeout> | null = null;
const pendengar = new Set<() => void>();

const hp = () => {
  const el = document.documentElement;
  return el.dataset.device === "phone" && el.dataset.platform === "ios";
};

function terapkan() {
  const el = document.documentElement;
  const app = document.getElementById("urban-app");
  if (tumpukan.length > 0 && hp() && app) {
    if (timerLepas) {
      clearTimeout(timerLepas);
      timerLepas = null;
    }
    if (!el.hasAttribute("data-lapisan-kunci")) {
      simpanY = window.scrollY;
      el.style.setProperty("--lapisan-y", `${-simpanY}px`);
      el.setAttribute("data-lapisan-kunci", "");
      app.classList.add("urban-app-anim");
      void app.offsetHeight; // pastikan posisi awal terpasang sebelum animasi mengecil
    }
    el.setAttribute("data-lapisan", String(tumpukan.length));
  } else if (el.hasAttribute("data-lapisan")) {
    el.removeAttribute("data-lapisan");
    if (timerLepas) clearTimeout(timerLepas);
    timerLepas = setTimeout(() => {
      timerLepas = null;
      if (tumpukan.length) return;
      requestAnimationFrame(() => {
        if (tumpukan.length) return;
        el.removeAttribute("data-lapisan-kunci");
        el.style.removeProperty("--lapisan-y");
        app?.classList.remove("urban-app-anim");
        window.scrollTo(0, simpanY);
      });
    }, 390);
  }
  pendengar.forEach((f) => f());
}

/** Progres tarik turun lembar teratas (0 = terbuka penuh, 1 = hampir tertutup). */
export function setProgresTarik(p: number) {
  const el = document.documentElement;
  if (p > 0 && tumpukan.length === 1) {
    el.style.setProperty("--lapisan-tarik", String(Math.min(1, p)));
    el.setAttribute("data-lapisan-tarik", "");
  } else {
    el.style.removeProperty("--lapisan-tarik");
    el.removeAttribute("data-lapisan-tarik");
  }
}

const subscribe = (cb: () => void) => {
  pendengar.add(cb);
  return () => pendengar.delete(cb);
};
const ambil = () => tumpukan.join(",");

/** Daftarkan lembar sebagai lapisan selama `aktif`. Mengembalikan `mundur` = ada lembar lain di atasnya. */
export function useLapisanIos(aktif: boolean): { mundur: boolean } {
  const [id] = useState(() => idBerikut++);
  useEffect(() => {
    if (!aktif) return;
    tumpukan = [...tumpukan, id];
    terapkan();
    return () => {
      tumpukan = tumpukan.filter((x) => x !== id);
      if (!tumpukan.length) setProgresTarik(0);
      terapkan();
    };
  }, [aktif, id]);
  const t = useSyncExternalStore(subscribe, ambil, () => "");
  const daftar = t ? t.split(",").map(Number) : [];
  return { mundur: aktif && daftar.includes(id) && daftar[daftar.length - 1] !== id };
}

/** Tahan komponen tetap terpasang selama animasi keluar. */
export function useKeluar(open: boolean, ms = 300): { tampil: boolean; keluar: boolean } {
  const [tampil, setTampil] = useState(open);
  useEffect(() => {
    if (open) {
      setTampil(true);
      return;
    }
    if (!tampil) return;
    const t = setTimeout(() => setTampil(false), ms);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  return { tampil: open || tampil, keluar: !open && tampil };
}
