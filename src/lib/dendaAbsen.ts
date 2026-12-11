/**
 * Denda absen otomatis (telat masuk / tidak full absen) ditulis oleh Cloud Function
 * `tambahDendaAbsen`, bukan langsung dari HP pegawai: aturan Firestore tidak lagi
 * mengizinkan pegawai mengubah dokumen `gaji_pegawai` miliknya.
 * `firebase/functions` dimuat saat dipakai saja agar bundle awal tetap ringan.
 */
import { app } from "./firebase";

export type InputDendaAbsen = {
  jenis: "TELAT" | "BOLOS";
  /** Bulan gaji kanonik MM/YY (dari getAbsenCycleInfo + normalizeBulanTahun). */
  bulanTahun: string;
  nominal: number;
  ket: string;
  idempKey: string;
  photoUrl?: string;
  lateMinutes?: number;
  effectiveLate?: number;
  shift?: string;
  waktuAbsen?: string;
};

export type HasilDendaAbsen = { status: "DITAMBAH" | "SUDAH_ADA" | "TUTUP_BUKU"; nominal: number };

export async function tambahDendaAbsen(input: InputDendaAbsen): Promise<HasilDendaAbsen> {
  const { getFunctions, httpsCallable } = await import("firebase/functions");
  const call = httpsCallable<InputDendaAbsen, HasilDendaAbsen>(getFunctions(app, "asia-southeast1"), "tambahDendaAbsen");
  const res = await call(JSON.parse(JSON.stringify(input)));
  return res.data;
}
