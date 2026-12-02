import { useEffect, useState } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../lib/firebase";

/**
 * Menghitung jumlah hasil ujian pelamar yang sudah selesai / diskualifikasi
 * dan belum ditinjau Owner (untuk dot / badge di menu Lainnya › Rekrutmen).
 */
export default function useRekrutmenUnread(enabled: boolean): number {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return;
    }
    const q = query(
      collection(db, "rekrutmen_sessions"),
      where("ownerReviewed", "==", false)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const unread = snap.docs.filter((d) => {
          const st = d.data()?.status;
          return st === "COMPLETED" || st === "TERMINATED";
        }).length;
        setCount(unread);
      },
      () => setCount(0)
    );
    return () => unsub();
  }, [enabled]);

  return count;
}
