import { useCallback, useEffect, useState, useRef } from "react";
import { collection, doc, setDoc, onSnapshot, deleteDoc } from "firebase/firestore";
import { db } from "../lib/firebase";

export type PresenceData = {
  uid: string;
  email: string;
  tab: string;
  lastActive: number;
  focusedField?: string | null;
  profileColor?: string | null;
};

/** Bandingkan daftar pengguna aktif tanpa memperhitungkan `lastActive` agar heartbeat 30 dtk tidak memicu re-render App. */
function sameActiveUsers(prev: PresenceData[], next: PresenceData[]): boolean {
  if (prev.length !== next.length) return false;
  for (let i = 0; i < prev.length; i++) {
    const a = prev[i];
    const b = next[i];
    if (
      a.uid !== b.uid ||
      a.email !== b.email ||
      a.tab !== b.tab ||
      (a.focusedField || null) !== (b.focusedField || null) ||
      (a.profileColor || null) !== (b.profileColor || null)
    ) {
      return false;
    }
  }
  return true;
}

export function usePresence(user: { uid: string; email: string } | null, currentTab: string, profileColor?: string | null, isOwnerOrSuperAdmin: boolean = false) {
  const [activeUsers, setActiveUsers] = useState<PresenceData[]>([]);
  const focusedFieldRef = useRef<string | null>(null);
  const currentTabRef = useRef(currentTab);
  currentTabRef.current = currentTab;
  const profileColorRef = useRef(profileColor || null);
  profileColorRef.current = profileColor || null;
  const uid = user?.uid;
  const email = user?.email;

  // 1a. Lifecycle presence: heartbeat 30 dtk (jeda saat tab tersembunyi) & hapus dokumen hanya saat unmount / tutup browser
  useEffect(() => {
    if (!uid || !email) return;
    if (isOwnerOrSuperAdmin) return; // STEALTH MODE: Owner tidak melakukan broadcast ke database

    const presenceRef = doc(db, "presence", uid);

    const writePresence = () => {
      setDoc(presenceRef, {
        uid,
        email,
        tab: currentTabRef.current,
        lastActive: Date.now(),
        focusedField: focusedFieldRef.current,
        profileColor: profileColorRef.current,
        role: "admin",
      }).catch(console.error);
    };

    writePresence();

    const interval = window.setInterval(() => {
      if (!document.hidden) writePresence();
    }, 30000);

    const handleVisibility = () => {
      if (!document.hidden) writePresence();
    };

    const handleUnload = () => {
      deleteDoc(presenceRef).catch(() => {});
    };

    document.addEventListener("visibilitychange", handleVisibility);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
      window.removeEventListener("beforeunload", handleUnload);
      handleUnload();
    };
  }, [uid, email, isOwnerOrSuperAdmin]);

  // 1b. Perbarui tab / warna profil secara merge (tanpa deleteDoc + re-create saat pindah tab)
  const mountedPresenceRef = useRef(false);
  useEffect(() => {
    if (!uid || !email || isOwnerOrSuperAdmin) {
      mountedPresenceRef.current = false;
      return;
    }
    if (!mountedPresenceRef.current) {
      mountedPresenceRef.current = true;
      return; // Tulis pertama sudah dilakukan efek 1a
    }
    const presenceRef = doc(db, "presence", uid);
    setDoc(
      presenceRef,
      {
        tab: currentTab,
        lastActive: Date.now(),
        profileColor: profileColor || null,
      },
      { merge: true }
    ).catch(console.error);
  }, [uid, email, currentTab, profileColor, isOwnerOrSuperAdmin]);

  const setFocusedField = useCallback(
    (fieldId: string | null) => {
      focusedFieldRef.current = fieldId;
      if (uid && email && !isOwnerOrSuperAdmin) {
        const presenceRef = doc(db, "presence", uid);
        setDoc(
          presenceRef,
          {
            uid,
            email,
            tab: currentTabRef.current,
            lastActive: Date.now(),
            focusedField: fieldId,
            profileColor: profileColorRef.current,
            role: "admin",
          },
          { merge: true }
        ).catch(console.error);
      }
    },
    [uid, email, isOwnerOrSuperAdmin]
  );

  // 2. Baca status presence dari user lain secara realtime (1 subscription stabil, tidak putus-sambung saat ganti tab)
  useEffect(() => {
    if (!uid || !email) {
      setActiveUsers([]);
      return;
    }

    const presenceCollection = collection(db, "presence");
    const unsubscribe = onSnapshot(presenceCollection, (snapshot) => {
      const now = Date.now();
      const users: PresenceData[] = [];
      const amIOwner = isOwnerOrSuperAdmin;

      snapshot.forEach((docSnap) => {
        const data = docSnap.data() as PresenceData & { role?: string };
        const isOwnerData = data.email?.toLowerCase().trim() === "owner@gmail.com" || data.role === "super admin";

        // Admin biasa tidak boleh merender atau melihat data owner
        if (isOwnerData && !amIOwner) return;

        // Anggap offline jika lastActive lebih dari 60 detik yang lalu
        if (now - data.lastActive < 60000) {
          users.push(data);
        }
      });

      // Inject owner secara lokal jika yang login adalah owner (Stealth)
      if (amIOwner) {
        users.push({
          uid,
          email,
          tab: currentTabRef.current,
          lastActive: now,
          focusedField: focusedFieldRef.current,
          profileColor: profileColorRef.current,
        });
      }

      setActiveUsers((prev) => (sameActiveUsers(prev, users) ? prev : users));
    });

    return () => unsubscribe();
  }, [uid, email, isOwnerOrSuperAdmin]);

  // Sinkronkan tab/warna owner lokal tanpa membongkar listener Firestore
  useEffect(() => {
    if (!uid || !isOwnerOrSuperAdmin) return;
    setActiveUsers((prev) => {
      const idx = prev.findIndex((u) => u.uid === uid);
      if (idx === -1) return prev;
      const curr = prev[idx];
      const nextColor = profileColor || null;
      if (curr.tab === currentTab && (curr.profileColor || null) === nextColor) return prev;
      const next = [...prev];
      next[idx] = { ...curr, tab: currentTab, profileColor: nextColor };
      return next;
    });
  }, [uid, currentTab, profileColor, isOwnerOrSuperAdmin]);

  return { activeUsers, setFocusedField };
}
