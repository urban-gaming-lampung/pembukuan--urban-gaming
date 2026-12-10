import { useEffect, useRef } from "react";
import { doc, onSnapshot, setDoc } from "firebase/firestore";
import { db } from "../lib/firebase";

/**
 * Sinkronisasi draft form pembukuan bersama secara aman:
 * - Debounce penulisan lokal (400 ms) agar ketikan cepat di Catatan Tambahan / tabel
 *   tidak berlomba dengan snapshot server dan tidak mengembalikan kursor.
 * - `hasHydrated` memakai ref agar listener `onSnapshot` tidak putus-sambung saat hidrasi.
 * - Mengabaikan echo snapshot dari penulisan lokal sendiri.
 */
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
  const onIncomingRef = useRef(onIncomingUpdate);
  onIncomingRef.current = onIncomingUpdate;

  // Reset hidrasi ketika sesi auth logout / ganti akun
  useEffect(() => {
    if (!enabled) {
      hasHydratedRef.current = false;
      lastWrittenSigRef.current = "";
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
        const parsed = JSON.parse(currentSignature);
        lastWrittenSigRef.current = currentSignature;
        setDoc(doc(db, "data", "draft"), parsed).catch((e) => {
          console.error("Gagal menyimpan draft:", e);
        });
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

        // Jangan timpa input pengguna saat penulisan lokal sedang tertunda (debounce)
        if (pendingTimerRef.current) return;

        const raw = snap.data();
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
