/**
 * SINKRONISASI PREFERENSI AKUN LINTAS PERANGKAT (SSOT: Firestore `users/{email}`)
 *
 * Modul UI ringan (`platform.ts`, `gayaHeader.ts`, `wa.ts`, `AppShell.tsx`, dll.)
 * memanggil `kirimPerubahanPref()` tanpa meng-import Firebase secara langsung agar
 * entry bundle (`main.tsx`) tetap ringan. `useAppController.ts` mendengarkan event ini
 * saat pengguna sudah login lalu menyimpannya ke `users/{email}` dengan `{ merge: true }`.
 */
export type UserPrefsPatch = Partial<{
  gayaHeader: "klasik" | "judul";
  betaDesktop: boolean;
  aplikasiWa: "otomatis" | "bisnis" | "biasa";
  macSidebarTertutup: boolean;
  macInspectorTertutup: boolean;
  interviewMode: "DARING" | "TOKO";
  gameMuted: boolean;
}>;

export const EVENT_PREF_CHANGE = "urban:pref-change";
export const EVENT_MAC_LAYOUT = "urban:mac-layout";
export const EVENT_INTERVIEW_MODE = "urban:interview-mode";

/** Umumkan perubahan preferensi agar `useAppController` menyimpannya ke Firestore `users/{email}`. */
export function kirimPerubahanPref(patch: UserPrefsPatch): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent<UserPrefsPatch>(EVENT_PREF_CHANGE, { detail: patch }));
}
