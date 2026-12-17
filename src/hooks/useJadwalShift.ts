import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { addDoc, arrayRemove, arrayUnion, collection, deleteField, doc, onSnapshot, query, setDoc, updateDoc, where } from "firebase/firestore";
import { db } from "../lib/firebase";
import { tanggalHariKerja } from "../lib/dateLocal";
import { aturanJemputSekarang, CONFIG_KOSONG, jemputSesuaiJadwal, langgananAturanJemput, namaDariEmail, tambahHari, type ConfigJadwal, type KodeShift, type StatusTukar, type TukarShift } from "../lib/jadwalShift";

/** Yang berperan antar/jemput saat unit sewa kembali (null bila format kerja 3 orang tidak aktif di akun ini). */
export function useJemputJadwal() {
  const a = useSyncExternalStore(langgananAturanJemput, aturanJemputSekarang);
  return useMemo(() => (a ? (ms?: number | null) => jemputSesuaiJadwal(a.config, a.tukar, ms) : null), [a]);
}

/**
 * Jadwal kerja 3 orang (beta). `aktif` = boleh memuat (saat beta: hanya owner / super admin),
 * jadi akun admin tidak membaca apa pun dan tampilannya tidak berubah.
 */
export function useJadwalShift(muat: boolean, pengurus = true) {
  const [config, setConfig] = useState<ConfigJadwal>(CONFIG_KOSONG);
  const [tukar, setTukar] = useState<TukarShift[]>([]);
  const [siap, setSiap] = useState(false);

  useEffect(() => {
    if (!muat) {
      setConfig(CONFIG_KOSONG);
      setSiap(false);
      return;
    }
    return onSnapshot(
      doc(db, "data", "jadwal_shift"),
      (s) => {
        setConfig({ ...CONFIG_KOSONG, ...((s.data() as Partial<ConfigJadwal>) || {}) });
        setSiap(true);
      },
      (e) => {
        console.error("jadwal_shift:", e);
        setSiap(true);
      }
    );
  }, [muat]);

  // Berdampak di akun ini: owner / super admin sejak beta, admin lain setelah dirilis
  const aktif = muat && config.format === "3" && (pengurus || config.rilis === true);
  const pakaiTukar = aktif;
  useEffect(() => {
    if (!pakaiTukar) {
      setTukar([]);
      return;
    }
    const dari = tambahHari(tanggalHariKerja(), -70);
    return onSnapshot(
      query(collection(db, "tukar_shift"), where("tanggal", ">=", dari)),
      (snap) => setTukar(snap.docs.map((d) => ({ ...(d.data() as Omit<TukarShift, "id">), id: d.id }))),
      (e) => console.error("tukar_shift:", e)
    );
  }, [pakaiTukar]);

  return { config, tukar, siap, aktif };
}

/** Rilis jadwal 3 orang ke semua admin (sekali pakai, owner / super admin). */
export async function rilisJadwal(oleh: string) {
  await setDoc(doc(db, "data", "jadwal_shift"), { rilis: true, rilisAt: Date.now(), rilisOleh: oleh.toLowerCase().trim() }, { merge: true });
}

export async function simpanConfigJadwal(cfg: ConfigJadwal, oleh: string) {
  const data = { ...cfg, diubahAt: Date.now(), diubahOleh: oleh.toLowerCase().trim() };
  // JSON round-trip: buang key undefined (Firestore menolak undefined). merge: peranDibalik tetap tersimpan
  await setDoc(doc(db, "data", "jadwal_shift"), JSON.parse(JSON.stringify(data)), { merge: true });
}

/** Balik / kembalikan peran jaga toko ⇄ kurir di satu tanggal. */
export async function balikPeran(ymd: string, dibalik: boolean) {
  await updateDoc(doc(db, "data", "jadwal_shift"), { peranDibalik: dibalik ? arrayUnion(ymd) : arrayRemove(ymd) });
}

/**
 * Ubah jadwal darurat satu tanggal (owner / super admin): `shift` = email → shift semua orang, null = kembali ke jadwal.
 * Catatan lebih dari 120 hari ikut dibersihkan supaya dokumen tetap kecil.
 */
export async function simpanUbahJadwal(tanggal: string, shift: Record<string, KodeShift> | null, lama: ConfigJadwal["ubahJadwal"] = {}) {
  const batas = tambahHari(tanggalHariKerja(), -120);
  const isi: Record<string, any> = { [tanggal]: shift || deleteField() };
  Object.keys(lama || {}).forEach((t) => { if (t < batas && t !== tanggal) isi[t] = deleteField(); });
  await setDoc(doc(db, "data", "jadwal_shift"), { ubahJadwal: isi }, { merge: true });
}

export async function ajukanTukar(data: Omit<TukarShift, "id">) {
  await addDoc(collection(db, "tukar_shift"), JSON.parse(JSON.stringify(data)));
}

export async function jawabTukar(id: string, status: Exclude<StatusTukar, "MENUNGGU">, oleh: string) {
  await updateDoc(doc(db, "tukar_shift", id), { status, dijawabAt: Date.now(), dijawabOleh: oleh.toLowerCase().trim() });
}

export interface AkunPegawai {
  email: string;
  nama: string;
  photoUrl?: string | null;
  profileColor?: string;
}

/** Akun pegawai aktif (bukan owner / super admin / nonaktif) — untuk memilih susunan jadwal. */
export function usePegawaiAktif(aktif: boolean) {
  const [daftar, setDaftar] = useState<AkunPegawai[]>([]);
  useEffect(() => {
    if (!aktif) return;
    return onSnapshot(
      collection(db, "users"),
      (snap) => {
        const out: AkunPegawai[] = [];
        snap.forEach((d) => {
          const id = d.id.toLowerCase().trim();
          const u = d.data() as any;
          if (!id.includes("@") || id === "owner@gmail.com" || id.includes("fauzanazim56")) return;
          if (u?.status === "nonaktif" || u?.role === "super admin") return;
          out.push({ email: id, nama: namaDariEmail(id), photoUrl: u?.photoUrl ?? null, profileColor: u?.profileColor });
        });
        out.sort((a, b) => a.nama.localeCompare(b.nama, "id"));
        setDaftar(out);
      },
      (e) => console.error("users (jadwal):", e)
    );
  }, [aktif]);
  return daftar;
}
