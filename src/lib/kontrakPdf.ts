/** PDF kontrak kerja (A4, ±2,5 halaman) + QR ke halaman unggah berkas. Dibuat di perangkat owner. */
import { isiKontrak, linkBerkas, type IdentitasPegawai, type SyaratKontrak } from "./kontrakKerja";

export async function buatPdfKontrak(s: SyaratKontrak, p: IdentitasPegawai, tanggalTtd: string) {
  const [{ jsPDF }, qrMod] = await Promise.all([import("jspdf"), import("qrcode") as Promise<any>]);
  const toDataURL: (t: string, o: object) => Promise<string> = qrMod.toDataURL ?? qrMod.default?.toDataURL;
  const d = new jsPDF({ unit: "mm", format: "a4" });
  const isi = isiKontrak(s, p, tanggalTtd);
  const KIRI = 20, LEBAR = 170, BAWAH = 280, BARIS = 4.7;
  let y = 22;

  const cukup = (tinggi: number) => {
    if (y + tinggi > BAWAH) { d.addPage(); y = 22; }
  };
  const teks = (t: string, o: { x?: number; w?: number; bold?: boolean; size?: number; align?: "left" | "center" } = {}) => {
    d.setFont("helvetica", o.bold ? "bold" : "normal");
    d.setFontSize(o.size ?? 10);
    const x = o.x ?? KIRI, w = o.w ?? LEBAR;
    const baris = d.splitTextToSize(t, w) as string[];
    for (const b of baris) {
      cukup(BARIS);
      d.text(b, o.align === "center" ? x + w / 2 : x, y, { align: o.align === "center" ? "center" : "left" });
      y += BARIS;
    }
  };
  const daftar = (butir: string[]) => {
    butir.forEach((b, i) => {
      d.setFont("helvetica", "normal");
      d.setFontSize(10);
      const baris = d.splitTextToSize(b, LEBAR - 7) as string[];
      cukup(BARIS * Math.min(2, baris.length));
      d.text(`${i + 1}.`, KIRI, y);
      for (const l of baris) { cukup(BARIS); d.text(l, KIRI + 7, y); y += BARIS; }
      y += 0.8;
    });
  };

  teks("PERJANJIAN KERJA", { bold: true, size: 14, align: "center" });
  y += 0.6;
  teks(`Nomor: ${s.nomor}`, { size: 10, align: "center" });
  y += 5;
  teks(isi.pembuka);
  y += 1.5;
  daftar(isi.pihak);
  y += 0.5;
  teks(isi.penghubung);
  isi.bagian.forEach((b, i) => {
    y += 3.2;
    // Pasal penutup selalu satu halaman dengan tanda tangan (halaman TTD tidak boleh kosong sendirian)
    if (i === isi.bagian.length - 1 && y + 30 + 84 > BAWAH) { d.addPage(); y = 22; }
    cukup(BARIS * 3);
    teks(b.judul, { bold: true });
    y += 0.6;
    if (b.pembuka) { teks(b.pembuka); y += 0.8; }
    if (b.paragraf) teks(b.paragraf);
    if (b.butir) daftar(b.butir);
  });

  // Tanda tangan + QR
  y += 6;
  cukup(78);
  const kolom = [KIRI, KIRI + 95];
  d.setFont("helvetica", "bold"); d.setFontSize(10);
  d.text("URBAN", kolom[0], y); d.text("Pegawai", kolom[1], y);
  y += 4;
  d.setDrawColor(150); d.setLineDashPattern([1.2, 1.2], 0);
  d.rect(kolom[1], y + 3, 26, 16);
  d.setLineDashPattern([], 0);
  d.setFont("helvetica", "normal"); d.setFontSize(7.5); d.setTextColor(120);
  d.text("Meterai", kolom[1] + 13, y + 10, { align: "center" });
  d.text("Rp10.000", kolom[1] + 13, y + 13.5, { align: "center" });
  d.setTextColor(0);
  y += 28;
  d.setDrawColor(0); d.line(kolom[0], y, kolom[0] + 60, y); d.line(kolom[1], y, kolom[1] + 60, y);
  y += 4.5;
  d.setFont("helvetica", "bold"); d.setFontSize(10);
  d.text("Fauzan Azim", kolom[0], y); d.text(p.nama || "....................", kolom[1], y);

  y += 9;
  const url = linkBerkas(s.token);
  const qr = await toDataURL(url, { margin: 1, width: 320, errorCorrectionLevel: "M" });
  d.addImage(qr, "PNG", KIRI, y, 28, 28);
  d.setFont("helvetica", "bold"); d.setFontSize(9.5);
  d.text("Pindai QR untuk mengunggah berkas", KIRI + 33, y + 6);
  d.setFont("helvetica", "normal"); d.setFontSize(8.5); d.setTextColor(90);
  const ket = d.splitTextToSize(`Foto KTP, KK, SIM (bila ada), nomor rekening, dan kontak darurat. QR juga menunjukkan keaslian kontrak nomor ${s.nomor}.`, LEBAR - 33) as string[];
  d.text(ket, KIRI + 33, y + 11);
  d.setTextColor(0);

  // Nomor halaman
  const total = d.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    d.setPage(i);
    d.setFont("helvetica", "normal"); d.setFontSize(8); d.setTextColor(140);
    d.text(`URBAN Gaming Lampung · Perjanjian Kerja ${s.nomor} · Hal. ${i}/${total}`, 105, 290, { align: "center" });
    if (i < total) d.text("Paraf URBAN ______   Pegawai ______", 190, 285, { align: "right" });
    d.setTextColor(0);
  }
  return d;
}

export const namaFilePdfKontrak = (nama: string, nomor: string) =>
  `Kontrak Kerja ${nama.replace(/[^\p{L}\p{N} ]+/gu, "").trim() || "Pegawai"} ${nomor.split("/")[0]}.pdf`;
