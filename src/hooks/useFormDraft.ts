import { useEffect, useRef } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "../lib/firebase";

/**
 * Sinkronisasi draft form pembukuan bersama secara aman:
 * - Debounce penulisan lokal (400 ms) agar ketikan cepat di Catatan Tambahan / tabel
 *   tidak berlomba dengan snapshot server dan tidak mengembalikan kursor.
 * - `hasHydrated` memakai ref agar listener `onSnapshot` tidak putus-sambung saat hidrasi.
 * - Mengabaikan echo snapshot dari penulisan lokal sendiri.
 * - Hanya bagian form (key) yang BERUBAH sejak keadaan server terakhir yang ditulis
 *   (merge), supaya dua admin yang mengisi tabel berbeda bersamaan tidak saling menimpa.
 *   Mengubah tabel yang SAMA bersamaan tetap "yang terakhir menang".
 */

/** JSON dengan urutan key tetap: urutan key dari Firestore bisa berbeda walau isinya sama. */
const stabil = (v: unknown): string => {
  if (Array.isArray(v)) return `[${v.map(stabil).join(",")}]`;
  if (v && typeof v === "object") {
    return `{${Object.keys(v as Record<string, unknown>).sort().map((k) => `${JSON.stringify(k)}:${stabil((v as Record<string, unknown>)[k])}`).join(",")}}`;
  }
  return JSON.stringify(v ?? null);
};

export function useFormDraft(
  currentSignature: string,
  onIncomingUpdate: (data: any) => boolean | void,
  activeTab: string,
  isEditing: boolean,
  enabled = true
) {
  const skipNextWrite = useRef(false);
  const hasHydratedRef = useRef(false);
  const lastWrittenSigRef = useRef("");
  const pendingTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Isi dokumen draft di server menurut HP ini (dasar penghitungan key yang berubah). */
  const serverRef = useRef<Record<string, unknown> | null>(null);
  const onIncomingRef = useRef(onIncomingUpdate);
  onIncomingRef.current = onIncomingUpdate;

  // Reset hidrasi ketika sesi auth logout / ganti akun
  useEffect(() => {
    if (!enabled) {
      hasHydratedRef.current = false;
      lastWrittenSigRef.current = "";
      serverRef.current = null;
    }
  }, [enabled]);

  // 1. Tulis ke Firestore dengan debounce saat ada perubahan lokal dari admin
  useEffect(() => {
    if (pendingTimerRef.current) {
      clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
    if (!enabled) return;
    if (activeTab !== "USAHA RENTAL") return;
    if (!hasHydratedRef.current) return;
    if (isEditing) return;

    if (skipNextWrite.current) {
      skipNextWrite.current = false;
      return;
    }

    if (currentSignature === lastWrittenSigRef.current) return;

    pendingTimerRef.current = setTimeout(() => {
      pendingTimerRef.current = null;
      try {
        const parsed = JSON.parse(currentSignature) as Record<string, unknown>;
        lastWrittenSigRef.current = currentSignature;
        const ref = doc(db, "data", "draft");
        const gagal = (e: unknown) => console.error("Gagal menyimpan draft:", e);
        const dasar = serverRef.current;
        // Server berisi key di luar form (mis. penanda `_disimpan` sesudah tutup buku) atau
        // belum pernah terbaca: timpa penuh seperti semula.
        if (!dasar || Object.keys(dasar).some((k) => !(k in parsed))) {
          serverRef.current = parsed;
          setDoc(ref, parsed).catch(gagal);
          return;
        }
        const berubah: Record<string, unknown> = {};
        for (const k of Object.keys(parsed)) {
          if (stabil(parsed[k]) !== stabil(dasar[k])) berubah[k] = parsed[k];
        }
        if (!Object.keys(berubah).length) return;
        serverRef.current = { ...dasar, ...berubah };
        setDoc(ref, berubah, { merge: true }).catch(gagal);
      } catch (e) {
        console.error("Gagal memproses draft:", e);
      }
    }, 400);

    return () => {
      if (pendingTimerRef.current) {
        clearTimeout(pendingTimerRef.current);
        pendingTimerRef.current = null;
      }
    };
  }, [enabled, currentSignature, activeTab, isEditing]);

  // 2. Dengarkan perubahan dari admin lain secara realtime (1 subscription stabil)
  useEffect(() => {
    if (!enabled) return;
    const unsub = onSnapshot(
      doc(db, "data", "draft"),
      (snap) => {
        if (!hasHydratedRef.current) {
          hasHydratedRef.current = true;
          serverRef.current = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
          if (snap.exists() && !isEditing) {
            const raw = snap.data();
            if (raw && Object.keys(raw).length > 0) {
              const applied = onIncomingRef.current(raw);
              if (applied !== false) skipNextWrite.current = true;
            }
          }
          return;
        }

        if (isEditing) return;
        if (!snap.exists() || snap.metadata.hasPendingWrites) return;

        // Jangan timpa input pengguna saat penulisan lokal sedang tertunda (debounce).
        // serverRef sengaja TIDAK diperbarui: tabel yang diubah HP lain tidak ikut terkirim
        // (tidak tertimpa), dan perubahannya masuk ke form ini lewat snapshot berikutnya.
        if (pendingTimerRef.current) return;

        const raw = snap.data();
        serverRef.current = raw ? (raw as Record<string, unknown>) : null;
        if (!raw || Object.keys(raw).length === 0) return;

        try {
          if (lastWrittenSigRef.current && JSON.stringify(raw) === lastWrittenSigRef.current) {
            return;
          }
        } catch {
          /* lanjut apply */
        }

        const applied = onIncomingRef.current(raw);
        if (applied !== false) skipNextWrite.current = true;
      },
      (err) => {
        console.error("Firestore onSnapshot error (draft):", err);
      }
    );

    return () => unsub();
  }, [enabled, isEditing]);
}
