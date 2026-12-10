import { useEffect, useRef } from "react";

/**
 * MANAJEMEN TUMPUKAN KEMBALI (GESTURE BACK LAYAR SENTUH + TOMBOL BACK OS/ANDROID)
 *
 * - Mendukung prioritas lapisan (tab utama < sub-halaman < modal < sheet < preview < dialog),
 *   dengan urutan LIFO (terakhir dibuka = pertama ditutup) pada prioritas yang sama.
 * - Memasang satu sentinel `history.pushState` ketika tumpukan > 0 sehingga gestur Back
 *   bawaan Android/OS ikut menutup modal/sub-halaman teratas, bukan langsung keluar aplikasi.
 */
export type BackHandlerEntry = {
  id: number;
  priority: number;
  label: string;
  onBack: () => void;
};

let nextId = 1;
const stack: BackHandlerEntry[] = [];
let popListenerAttached = false;

function hasBackLock(): boolean {
  if (typeof document === "undefined") return false;
  return Boolean(document.querySelector('[data-back-lock="true"]'));
}

export function getTopBackEntry(): BackHandlerEntry | null {
  if (stack.length === 0 || hasBackLock()) return null;
  let top = stack[0];
  for (let i = 1; i < stack.length; i++) {
    const cur = stack[i];
    if (cur.priority > top.priority || (cur.priority === top.priority && cur.id > top.id)) {
      top = cur;
    }
  }
  return top;
}

export function hasBackHandler(): boolean {
  return getTopBackEntry() !== null;
}

export function triggerTopBackHandler(): boolean {
  const top = getTopBackEntry();
  if (!top) return false;
  top.onBack();
  return true;
}

function armHistoryGuard(): void {
  if (typeof window === "undefined" || !window.history?.pushState) return;
  try {
    if (window.history.state && (window.history.state as any).__urbanBackGuard) return;
    window.history.pushState({ ...(window.history.state || {}), __urbanBackGuard: true }, "");
  } catch {
    /* abaikan di environment terbatas */
  }
}

function ensurePopstateListener(): void {
  if (popListenerAttached || typeof window === "undefined") return;
  popListenerAttached = true;
  window.addEventListener("popstate", () => {
    if (hasBackLock()) {
      armHistoryGuard();
      return;
    }
    const handled = triggerTopBackHandler();
    if (handled) {
      // Tunggu satu tick sampai React menyelesaikan penutupan lapisan teratas;
      // bila masih ada lapisan di bawahnya, pasang ulang sentinel agar Back berikutnya menutup lapisan itu juga.
      window.setTimeout(() => {
        if (hasBackHandler()) armHistoryGuard();
      }, 0);
    }
  });
}

export function registerBackHandler(entry: Omit<BackHandlerEntry, "id">): () => void {
  const id = nextId++;
  const prevLen = stack.length;
  stack.push({ id, ...entry });
  ensurePopstateListener();
  if (prevLen === 0) armHistoryGuard();

  return () => {
    const idx = stack.findIndex((x) => x.id === id);
    if (idx !== -1) stack.splice(idx, 1);
  };
}

/**
 * Daftarkan aksi Kembali pada komponen React selama `active === true`.
 * Aman dipanggil dengan callback inline (disimpan di ref tanpa mendaftar ulang tiap render).
 */
export function useBackHandler(
  active: boolean,
  onBack: () => void,
  options?: { priority?: number; label?: string }
): void {
  const priority = options?.priority ?? 50;
  const label = options?.label ?? "Kembali";
  const onBackRef = useRef(onBack);
  const labelRef = useRef(label);
  onBackRef.current = onBack;
  labelRef.current = label;

  useEffect(() => {
    if (!active) return;
    const entry: Omit<BackHandlerEntry, "id"> = {
      priority,
      get label() {
        return labelRef.current;
      },
      onBack: () => onBackRef.current(),
    };
    return registerBackHandler(entry);
  }, [active, priority]);
}
