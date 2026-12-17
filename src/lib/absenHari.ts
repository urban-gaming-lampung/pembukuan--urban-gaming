/**
 * REKAP ABSEN SATU HARI KERJA — satu sumber (SSOT) dari log_absensi.
 * Dipakai sinkron Absen masuk / pulang & Ruko buka / tutup di Pembukuan (useAppController)
 * dan panel "Masuk hari ini" + bukti foto absen (owner / super admin).
 */
import { isLogForDate } from "./absenPeriod";
import { menitHariKerja } from "./dateLocal";

export interface EntriAbsen {
  email: string;
  masuk?: any;
  pulang?: any;
  libur?: any;
  shift?: string;
}

export interface RekapAbsenHari {
  /** Log hari itu (sudah disaring) */
  logs: any[];
  /** Per pegawai, urut kemunculan log */
  entri: EntriAbsen[];
  /** Absen masuk paling pagi (toko buka) */
  masukPertama?: any;
  /** Absen pulang paling malam (toko tutup) */
  pulangTerakhir?: any;
}

/**
 * Owner / super admin / akun tes. JANGAN pakai includes("admin"): pegawai yang emailnya
 * mengandung "admin" ikut tersaring.
 */
export function akunPengurusAbsen(em: string, emailSaya = "", peranSaya = ""): boolean {
  if (!em) return false;
  const lower = em.toLowerCase().trim();
  return lower === "owner@gmail.com"
    || lower.includes("superadmin")
    || lower.includes("fauzanazim56")
    || (lower === emailSaya.toLowerCase().trim() && peranSaya === "super admin");
}

export function rekapAbsenHari(
  semuaLog: any[],
  tanggal: string,
  opt: { emailSaya?: string; peranSaya?: string; termasukSelesai?: boolean } = {}
): RekapAbsenHari {
  const emailSaya = opt.emailSaya || "";
  const peranSaya = opt.peranSaya || "";
  const logs = (semuaLog || []).filter(
    (l: any) => isLogForDate(l, tanggal) && l.status !== "deleted" && (opt.termasukSelesai || l.status !== "completed")
  );
  if (!logs.length) return { logs, entri: [] };

  // Log tes owner disaring bila sudah ada log pegawai sungguhan
  const adaLogPegawai = logs.some((l: any) => l.email && !akunPengurusAbsen(l.email, emailSaya, peranSaya));
  const peta = new Map<string, EntriAbsen>();
  logs.forEach((l: any) => {
    const em = l.email ? String(l.email).toLowerCase().trim() : "";
    if (!em) return;
    if (adaLogPegawai && akunPengurusAbsen(em, emailSaya, peranSaya)) return;
    if (!peta.has(em)) peta.set(em, { email: em });
    const e = peta.get(em)!;
    if (l.jenisAbsen === "Masuk") {
      e.masuk = l;
      if (l.shift) e.shift = l.shift;
    } else if (l.jenisAbsen === "Pulang") {
      e.pulang = l;
      if (!e.shift && l.shift) e.shift = l.shift;
    } else if (l.jenisAbsen === "Libur") {
      e.libur = l;
      // Sudah absen masuk (mis. jadi pengganti) → shift dari absen masuk, bukan Libur
      if (!e.masuk) e.shift = "Libur";
    }
  });

  const masukPertama = logs
    .filter((l: any) => l.jenisAbsen === "Masuk" && l.waktu)
    .sort((a: any, b: any) => menitHariKerja(a.waktu) - menitHariKerja(b.waktu))[0];
  const pulangTerakhir = logs
    .filter((l: any) => l.jenisAbsen === "Pulang" && l.waktu)
    .sort((a: any, b: any) => menitHariKerja(b.waktu) - menitHariKerja(a.waktu))[0];

  return { logs, entri: Array.from(peta.values()), masukPertama, pulangTerakhir };
}

/** Foto bukti satu log absen: identitas (foto absen) + evidence kebersihan (absen pulang). */
export function fotoBuktiAbsen(log: any): { key: string; label: string; url: string }[] {
  if (!log) return [];
  const out: { key: string; label: string; url: string }[] = [];
  if (log.photoUrl) out.push({ key: "identitas", label: "Foto absen", url: log.photoUrl });
  (Array.isArray(log.evidence) ? log.evidence : []).forEach((e: any) => {
    if (e?.url && e.key !== "identitas") out.push({ key: e.key || e.url, label: e.label || "Bukti", url: e.url });
  });
  return out;
}

/** "10:05 - 17/12/2026" → "10.05" */
export const jamAbsen = (waktu?: string) => (String(waktu || "").split(" - ")[0] || "").trim().replace(":", ".");
