/** PDF kontrak kerja (A4, 3 halaman) — kop surat berlogo URBAN, ringkasan, pasal, TTD + meterai, QR berkas. */
import { isiKontrak, linkBerkas, rp, tglPanjang, tambahBulan, type IdentitasPegawai, type SyaratKontrak } from "./kontrakKerja";
import logoUrl from "../assets/urban-logo-black.png";

const TOKO = {
  nama: "URBAN Gaming Lampung",
  alamat: "Jl. Purnawirawan Raya, Gn. Terang, Langkapura, Bandar Lampung",
  kontak: "WA 0857-0964-7790  ·  IG @sewaplaystationlampung",
};
type RGB = [number, number, number];
const HITAM: RGB = [29, 29, 31], ABU: RGB = [110, 110, 115], GARIS: RGB = [210, 210, 215], ISI: RGB = [242, 242, 247];

/** Emblem tangan + stik (tanpa tulisan di logo), dipotong dari logo hitam resmi. */
let emblemCache: Promise<{ url: string; rasio: number }> | null = null;
export function muatEmblem(): Promise<{ url: string; rasio: number }> {
  if (!emblemCache)
    emblemCache = new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => {
        const k = img.width / 600; // koordinat potong untuk logo 600×500
        const [x, y, w, h] = [23 * k, 0, 472 * k, 403 * k];
        const c = document.createElement("canvas");
        c.width = Math.round(w);
        c.height = Math.round(h);
        c.getContext("2d")!.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
        res({ url: c.toDataURL("image/png"), rasio: h / w });
      };
      img.onerror = () => {
        emblemCache = null;
        rej(new Error("Logo gagal dimuat"));
      };
      img.src = logoUrl;
    });
  return emblemCache;
}

export async function buatPdfKontrak(s: SyaratKontrak, p: IdentitasPegawai, tanggalTtd: string, emblem?: { url: string; rasio: number } | null) {
  const [{ jsPDF }, qrMod] = await Promise.all([import("jspdf"), import("qrcode") as Promise<any>]);
  const toDataURL: (t: string, o: object) => Promise<string> = qrMod.toDataURL ?? qrMod.default?.toDataURL;
  const logo = emblem === undefined ? await muatEmblem().catch(() => null) : emblem;
  const d = new jsPDF({ unit: "mm", format: "a4" });
  const isi = isiKontrak(s, p, tanggalTtd);
  const KIRI = 20, KANAN = 190, LEBAR = 170, BAWAH = 276, BARIS = 4.6;
  let y = 0;

  const warna = (c: RGB) => d.setTextColor(c[0], c[1], c[2]);
  const font = (gaya: "normal" | "bold", ukuran: number, c: RGB = HITAM) => {
    d.setFont("helvetica", gaya);
    d.setFontSize(ukuran);
    warna(c);
  };
  const garis = (yy: number) => {
    d.setDrawColor(GARIS[0], GARIS[1], GARIS[2]);
    d.setLineWidth(0.25);
    d.line(KIRI, yy, KANAN, yy);
  };
  const kopKecil = () => {
    if (logo) d.addImage(logo.url, "PNG", KIRI, 10, 7, 7 * logo.rasio, "emblem", "FAST");
    font("bold", 9);
    d.text(TOKO.nama, KIRI + 9.5, 15.2);
    font("normal", 8, ABU);
    d.text(`Perjanjian Kerja  ·  ${s.nomor}`, KANAN, 15.2, { align: "right" });
    garis(20);
    y = 28;
  };
  const cukup = (tinggi: number, pulihkan?: () => void) => {
    if (y + tinggi > BAWAH) {
      d.addPage();
      kopKecil();
      pulihkan?.();
    }
  };
  const teks = (t: string, o: { bold?: boolean; size?: number; c?: RGB; center?: boolean } = {}) => {
    const gaya = () => font(o.bold ? "bold" : "normal", o.size ?? 9.8, o.c);
    gaya();
    for (const b of d.splitTextToSize(t, LEBAR) as string[]) {
      cukup(BARIS, gaya);
      d.text(b, o.center ? 105 : KIRI, y, { align: o.center ? "center" : "left" });
      y += BARIS;
    }
  };
  const daftar = (butir: string[]) =>
    butir.forEach((b, i) => {
      const gaya = () => font("normal", 9.8);
      gaya();
      const baris = d.splitTextToSize(b, LEBAR - 7) as string[];
      cukup(BARIS * Math.min(2, baris.length), gaya);
      warna(ABU);
      d.text(`${i + 1}.`, KIRI, y);
      warna(HITAM);
      for (const l of baris) {
        cukup(BARIS, gaya);
        d.text(l, KIRI + 7, y);
        y += BARIS;
      }
      y += 0.9;
    });

  // ---- Kop surat (halaman 1)
  if (logo) d.addImage(logo.url, "PNG", KIRI, 12, 17, 17 * logo.rasio, "emblem", "FAST");
  const xk = KIRI + (logo ? 22 : 0);
  font("bold", 14);
  d.text(TOKO.nama, xk, 19.5);
  font("normal", 8.3, ABU);
  d.text(TOKO.alamat, xk, 24.5);
  d.text(TOKO.kontak, xk, 28.6);
  garis(34);

  y = 45;
  font("bold", 16);
  d.text("PERJANJIAN KERJA", 105, y, { align: "center" });
  y += 6;
  font("normal", 9.5, ABU);
  d.text(`Nomor ${s.nomor}`, 105, y, { align: "center" });
  y += 7;

  // ---- Ringkasan (kartu abu, 2 kolom × 3 baris)
  const lanjut = tambahBulan(s.tanggalMulai, s.bulanUji);
  const ringkas: [string, string][] = [
    ["Posisi", s.posisi],
    ["Mulai kerja", tglPanjang(s.tanggalMulai)],
    ["Masa uji coba", `${s.bulanUji} bulan`],
    ["Gaji uji coba", `${rp(s.gajiUji)} / bulan`],
    ["Gaji setelah uji coba", `${rp(s.gajiTetap)} / bulan (mulai ${tglPanjang(lanjut)})`],
    ["Bagi hasil ongkir", `Pegawai ${s.nilai.persenPegawai}%  ·  URBAN ${100 - s.nilai.persenPegawai}%`],
  ];
  const tinggiKartu = 3 * 10.5 + 5;
  d.setFillColor(ISI[0], ISI[1], ISI[2]);
  d.roundedRect(KIRI, y, LEBAR, tinggiKartu, 2.5, 2.5, "F");
  ringkas.forEach(([label, nilai], i) => {
    const x = KIRI + 6 + (i % 2) * 85, yy = y + 7 + Math.floor(i / 2) * 10.5;
    font("normal", 7.3, ABU);
    d.text(label.toUpperCase(), x, yy);
    font("bold", 9.5);
    d.text(d.splitTextToSize(nilai, 79)[0] as string, x, yy + 4.6);
  });
  y += tinggiKartu + 8;

  teks(isi.pembuka);
  y += 1.5;
  daftar(isi.pihak);
  y += 0.5;
  teks(isi.penghubung);

  isi.bagian.forEach((b, i) => {
    y += 3.6;
    // Pasal penutup selalu satu halaman dengan tanda tangan.
    if (i === isi.bagian.length - 1 && y + 30 + 92 > BAWAH) {
      d.addPage();
      kopKecil();
    }
    cukup(BARIS * 3);
    teks(b.judul, { bold: true, size: 10.4 });
    y += 0.8;
    if (b.pembuka) {
      teks(b.pembuka);
      y += 0.9;
    }
    if (b.paragraf) teks(b.paragraf);
    if (b.butir) daftar(b.butir);
  });

  // ---- Tanda tangan
  y += 6;
  font("normal", 9.8);
  d.text(`Bandar Lampung, ${tglPanjang(tanggalTtd)}`, KIRI, y);
  y += 8;
  const kol = [KIRI, KIRI + 95];
  font("normal", 8, ABU);
  d.text("PIHAK PERTAMA", kol[0], y);
  d.text("PIHAK KEDUA", kol[1], y);
  y += 4.6;
  font("bold", 10);
  d.text("URBAN Gaming Lampung", kol[0], y);
  d.text("Pegawai", kol[1], y);
  // Kotak meterai
  d.setDrawColor(170, 170, 175);
  d.setLineDashPattern([1.2, 1.2], 0);
  d.roundedRect(kol[1], y + 4, 26, 17, 1.5, 1.5, "S");
  d.setLineDashPattern([], 0);
  font("normal", 7.3, ABU);
  d.text("Meterai", kol[1] + 13, y + 11.5, { align: "center" });
  d.text("Rp10.000", kol[1] + 13, y + 15, { align: "center" });
  y += 30;
  d.setDrawColor(HITAM[0], HITAM[1], HITAM[2]);
  d.setLineWidth(0.3);
  d.line(kol[0], y, kol[0] + 65, y);
  d.line(kol[1], y, kol[1] + 65, y);
  y += 5;
  font("bold", 10);
  d.text("Fauzan Azim", kol[0], y);
  d.text(p.nama || "....................", kol[1], y);
  y += 4.4;
  font("normal", 8.3, ABU);
  d.text("Pemilik", kol[0], y);
  d.text(s.posisi, kol[1], y);

  // ---- QR berkas (kartu abu)
  y += 9;
  d.setFillColor(ISI[0], ISI[1], ISI[2]);
  d.roundedRect(KIRI, y, LEBAR, 34, 2.5, 2.5, "F");
  d.setFillColor(255, 255, 255);
  d.roundedRect(KIRI + 4, y + 3, 28, 28, 1.5, 1.5, "F");
  const qr = await toDataURL(linkBerkas(s.token), { margin: 1, width: 360, errorCorrectionLevel: "M" });
  d.addImage(qr, "PNG", KIRI + 5, y + 4, 26, 26, "qr", "FAST");
  font("bold", 10);
  d.text("Pindai untuk mengunggah berkas", KIRI + 38, y + 10);
  font("normal", 8.6, ABU);
  d.text(
    d.splitTextToSize(`Foto KTP, Kartu Keluarga, SIM (bila ada), nomor rekening, dan kontak darurat. QR ini juga menunjukkan keaslian kontrak nomor ${s.nomor}.`, LEBAR - 44) as string[],
    KIRI + 38,
    y + 15.5
  );

  // ---- Kaki halaman + paraf
  const total = d.getNumberOfPages();
  for (let i = 1; i <= total; i++) {
    d.setPage(i);
    garis(284);
    font("normal", 7.8, ABU);
    d.text(`${TOKO.nama}  ·  Perjanjian Kerja ${s.nomor}`, KIRI, 289);
    d.text(`Hal. ${i} dari ${total}`, KANAN, 289, { align: "right" });
    if (i < total) d.text("Paraf   URBAN ________     Pegawai ________", KANAN, 280, { align: "right" });
  }
  warna(HITAM);
  return d;
}

export const namaFilePdfKontrak = (nama: string, nomor: string) =>
  `Kontrak Kerja ${nama.replace(/[^\p{L}\p{N} ]+/gu, "").trim() || "Pegawai"} ${nomor.split("/")[0]}.pdf`;
