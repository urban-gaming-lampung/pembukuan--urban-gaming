/**
 * KONTRAK KERJA & BERKAS PEGAWAI BARU (R13)
 *
 * - Syarat kontrak (gaji, uji coba, nilai sistem) disimpan di sesi rekrutmen (`rekrutmen_sessions/{id}.kontrak`),
 *   hanya owner / super admin.
 * - `kontrak_kerja/{token}`: dokumen publik-bertoken (link & QR di PDF). Isinya hanya nama, posisi, nomor,
 *   status berkas. Berkas (foto KTP/KK/SIM/kontrak TTD, rekening & kontak darurat) di subkoleksi `berkas/`
 *   yang hanya bisa dibaca owner / super admin. Pelamar boleh menulis selama link terbuka.
 * - NIK & alamat tidak disimpan di dokumen publik; PDF dibuat di perangkat owner dari data sesi.
 */
import { doc, collection, Timestamp } from "firebase/firestore";
import { db } from "./firebase";
import { LINK_APP_URBAN } from "./rekrutmenTypes";

export type JenisBerkas = "ktp" | "kk" | "sim" | "kontrak_ttd";
export const JENIS_BERKAS: { id: JenisBerkas; label: string; wajib: boolean; olehPegawai: boolean }[] = [
  { id: "ktp", label: "Foto KTP", wajib: true, olehPegawai: true },
  { id: "kk", label: "Foto Kartu Keluarga", wajib: true, olehPegawai: true },
  { id: "sim", label: "Foto SIM", wajib: false, olehPegawai: true },
  { id: "kontrak_ttd", label: "Foto kontrak bertanda tangan", wajib: true, olehPegawai: false },
];
/** Berkas yang wajib ada sebelum "Jadikan pegawai". */
export const BERKAS_WAJIB: (JenisBerkas | "data")[] = ["ktp", "kk", "kontrak_ttd"];

export type NilaiSistemKontrak = {
  cutoff: number;
  toleransi: number;
  dendaTelat: number;
  blok: number;
  dendaPulang: number;
  ikuPersen: number;
  persenPegawai: number;
};
export const NILAI_BAWAAN: NilaiSistemKontrak = { cutoff: 1, toleransi: 15, dendaTelat: 1500, blok: 15, dendaPulang: 40000, ikuPersen: 30, persenPegawai: 70 };

/** Disimpan di sesi rekrutmen. */
export type SyaratKontrak = {
  token: string;
  nomor: string;
  posisi: string;
  tanggalMulai: string; // YYYY-MM-DD
  bulanUji: number;
  gajiUji: number;
  gajiTetap: number;
  nilai: NilaiSistemKontrak;
  dibuatAt: number;
};

/** Dokumen publik `kontrak_kerja/{token}`. */
export type KontrakPublik = {
  sesiId: string;
  nama: string;
  posisi: string;
  nomor: string;
  terisi?: Partial<Record<JenisBerkas | "data", boolean>>;
  selesaiAt?: unknown | null;
  kadaluarsa?: Timestamp;
  dibuatAt?: number;
};

export type DataPegawaiBaru = {
  bank: string;
  rekening: string;
  atasNama: string;
  daruratNama: string;
  daruratHubungan: string;
  daruratWa: string;
};

export const refKontrak = (token: string) => doc(db, "kontrak_kerja", token);
export const refBerkas = (token: string, jenis: JenisBerkas | "data") => doc(collection(db, "kontrak_kerja", token, "berkas"), jenis);
export const linkBerkas = (token: string) => `${LINK_APP_URBAN}?berkas=${encodeURIComponent(token)}`;
export const MASA_LINK_HARI = 60;

export function buatToken(panjang = 24): string {
  const abjad = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  const acak = crypto.getRandomValues(new Uint8Array(panjang));
  return Array.from(acak, (b) => abjad[b % abjad.length]).join("");
}

export const berkasLengkap = (t?: KontrakPublik["terisi"]) => BERKAS_WAJIB.every((j) => Boolean(t?.[j]));
export const berkasKurang = (t?: KontrakPublik["terisi"]) =>
  BERKAS_WAJIB.filter((j) => !t?.[j]).map((j) => JENIS_BERKAS.find((x) => x.id === j)?.label.replace("Foto ", "") || j);

// ---------- tanggal & angka ----------
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const HARI = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const ROMAWI = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const keTanggal = (ymd: string) => { const [y, m, d] = ymd.split("-").map(Number); return new Date(y, (m || 1) - 1, d || 1); };
export const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const tglPanjang = (v: string) => { const d = keTanggal(v); return `${d.getDate()} ${BULAN[d.getMonth()]} ${d.getFullYear()}`; };
export const hariDari = (v: string) => HARI[keTanggal(v).getDay()];
export const rp = (n: number) => `Rp${Math.round(n || 0).toLocaleString("id-ID")}`;
export function tambahBulan(v: string, n: number): string {
  const d = keTanggal(v);
  const akhir = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate();
  return ymd(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), akhir)));
}
export const kurangiHari = (v: string, n: number) => { const d = keTanggal(v); d.setDate(d.getDate() - n); return ymd(d); };
export function nomorKontrak(urut: number, tanggal: string): string {
  const d = keTanggal(tanggal);
  return `${String(urut).padStart(3, "0")}/URBAN-GL/${ROMAWI[d.getMonth()]}/${d.getFullYear()}`;
}

// ---------- isi kontrak ----------
export type IdentitasPegawai = { nama: string; nik: string; ttl: string; alamat: string; wa: string };
export type BagianKontrak = { judul: string; pembuka?: string; butir?: string[]; paragraf?: string };

export function isiKontrak(s: SyaratKontrak, p: IdentitasPegawai, tanggalTtd: string) {
  const n = s.nilai;
  const akhirUji = kurangiHari(tambahBulan(s.tanggalMulai, s.bulanUji), 1);
  const lanjut = tambahBulan(s.tanggalMulai, s.bulanUji);
  const kosong = (v: string) => (v && v.trim() ? v.trim() : "....................");
  const pembuka = `Pada hari ${hariDari(tanggalTtd)}, tanggal ${tglPanjang(tanggalTtd)}, di Bandar Lampung, yang bertanda tangan di bawah ini:`;
  const pihak = [
    "Fauzan Azim, pemilik URBAN Gaming Lampung, beralamat di Depan Pintu Keluar Sekolahan Arraihan Gunter, Jl. Purnawirawan Raya, Gn. Terang, Kec. Langkapura, Kota Bandar Lampung, selanjutnya disebut URBAN.",
    `${kosong(p.nama)}, NIK ${kosong(p.nik)}, lahir di ${kosong(p.ttl)}, beralamat di ${kosong(p.alamat)}, No. WA ${kosong(p.wa)}, selanjutnya disebut Pegawai.`,
  ];
  const bagian: BagianKontrak[] = [
    { judul: "Pasal 1 — Posisi", paragraf: `Pegawai bekerja sebagai ${s.posisi} di toko URBAN Gaming Lampung, mulai ${tglPanjang(s.tanggalMulai)}.` },
    {
      judul: "Pasal 2 — Masa uji coba & gaji",
      butir: [
        `Pegawai menjalani masa uji coba ${s.bulanUji} bulan (${tglPanjang(s.tanggalMulai)} s.d. ${tglPanjang(akhirUji)}) dengan gaji pokok ${rp(s.gajiUji)} per bulan.`,
        `Bila lulus uji coba, Pegawai lanjut bekerja dengan gaji pokok ${rp(s.gajiTetap)} per bulan mulai ${tglPanjang(lanjut)}. URBAN memberi tahu hasil uji coba lewat aplikasi atau WA.`,
        "Bila tidak lulus uji coba, kerja sama berakhir dan gaji dibayar sesuai jumlah hari kerja.",
      ],
    },
    {
      judul: "Pasal 3 — Jam kerja & absensi",
      butir: [
        "Jam kerja mengikuti jadwal shift yang diatur owner di antara jam buka toko 10.00–24.00, dengan 1 hari libur setiap minggu. Jadwal bisa berubah sesuai kebutuhan toko.",
        "Pegawai wajib absen masuk dan pulang lewat aplikasi URBAN dengan foto. Absen yang tidak tercatat dianggap tidak hadir.",
      ],
    },
    {
      judul: "Pasal 4 — Gaji, tunjangan & potongan",
      pembuka: "Gaji, tunjangan, dan potongan dihitung otomatis oleh aplikasi URBAN. Rinciannya bisa dilihat Pegawai kapan saja di menu Gaji Saya.",
      butir: [
        `Gaji dibayar per bulan untuk periode mulai tanggal ${n.cutoff} setiap bulan.`,
        `Tunjangan kesejahteraan dihitung dari kinerja usaha URBAN 6 bulan terakhir, paling besar ${n.ikuPersen}% dari gaji pokok. Tunjangan ini bisa naik, turun, atau ditahan, dan berkurang 10% setiap kali telat (paling rendah 50%). Tunjangan bukan bagian dari gaji pokok.`,
        "Bonus dan lembur diberikan sesuai keputusan owner dan dicatat di aplikasi.",
        `Potongan keterlambatan: toleransi ${n.toleransi} menit; sesudahnya ${rp(n.dendaTelat)} setiap ${n.blok} menit. Tidak absen pulang: ${rp(n.dendaPulang)}.`,
        "Total semua potongan paling banyak 50% dari gaji yang dibayarkan bulan itu; sisanya dipotong di bulan berikutnya.",
        "Keberatan atas rincian gaji disampaikan sebelum gaji bulan itu ditutup buku. Gaji yang sudah ditutup buku tidak diubah lagi.",
      ],
    },
    {
      judul: "Pasal 5 — Ongkir antar-jemput (bagi hasil)",
      butir: [
        `Ongkir antar-jemput unit yang dibayar penyewa dibagi: ${n.persenPegawai}% untuk Pegawai dan ${100 - n.persenPegawai}% untuk URBAN.`,
        "Bila pengantar dan penjemput orang berbeda, bagian Pegawai dibagi rata untuk keduanya.",
        "Ongkir yang dibayar tunai tetap disetor utuh lebih dulu; bagian Pegawai dibayarkan owner sesuai catatan di aplikasi.",
      ],
    },
    {
      judul: "Pasal 6 — Kewajiban Pegawai",
      butir: [
        "Mencatat setiap sewa, penjualan, dan pengeluaran di aplikasi pada hari yang sama.",
        "Menyetor seluruh uang tunai harian ke owner tanpa dikurangi.",
        "Tidak menyewakan, meminjamkan, atau membawa unit dan barang URBAN tanpa dicatat di aplikasi.",
        "Menjaga unit, barang, dan uang yang dipegang; mengikuti SOP toko.",
        "Merahasiakan data pelanggan, harga modal, dan keuangan URBAN, selama dan sesudah bekerja.",
      ],
    },
    {
      judul: "Pasal 7 — Ganti rugi karena kelalaian",
      butir: [
        "Bila terjadi kehilangan, kerusakan, atau selisih kas karena kelalaian Pegawai (tidak mengikuti SOP atau tidak mencatat), Pegawai mengganti kerugian sesuai nilai barang atau uang.",
        "Kelalaian dibuktikan dengan catatan aplikasi, CCTV, atau berita acara yang ditandatangani kedua pihak, dan dibicarakan lebih dulu.",
        "Ganti rugi boleh dicicil lewat potongan gaji sesuai batas Pasal 4 ayat 5.",
        "Kerusakan wajar karena pemakaian, atau kejadian di luar kendali Pegawai, tidak dibebankan kepada Pegawai.",
      ],
    },
    {
      judul: "Pasal 8 — Pelanggaran berat & pidana",
      butir: [
        "Termasuk pelanggaran berat: mencuri; menggelapkan uang setoran, uang sewa, atau unit; memalsukan atau menghapus catatan di aplikasi; menyewakan unit tanpa dicatat; menyalahgunakan data pelanggan.",
        "Pelanggaran berat mengakibatkan pemutusan hubungan kerja saat itu juga, Pegawai wajib mengganti seluruh kerugian, dan URBAN melaporkannya ke kepolisian.",
        "Pegawai memahami bahwa perbuatan tersebut adalah tindak pidana menurut KUHP (UU No. 1 Tahun 2023): pencurian (Pasal 476), penggelapan (Pasal 486), dan penggelapan karena hubungan kerja (Pasal 488) yang diancam pidana penjara paling lama 5 tahun atau denda paling banyak Rp500.000.000.",
        "Penggantian kerugian tidak menghapus proses pidana.",
      ],
    },
    {
      judul: "Pasal 9 — Dokumen & data pribadi",
      butir: [
        "Pegawai mengunggah foto KTP, KK, SIM (bila ada), nomor rekening, dan kontak darurat lewat link atau QR di bawah perjanjian ini untuk keperluan administrasi.",
        "Dokumen hanya dapat dilihat owner, disimpan aman, dan tidak ditahan sebagai jaminan. URBAN tidak menyimpan dokumen asli Pegawai.",
      ],
    },
    {
      judul: "Pasal 10 — Berhenti bekerja",
      butir: [
        "Pegawai yang ingin berhenti wajib memberi tahu owner paling lambat 1 bulan sebelumnya.",
        "URBAN memberi tahu lebih dulu bila mengakhiri kerja sama, kecuali karena pelanggaran berat (Pasal 8).",
        "Pegawai yang berhenti wajib menyelesaikan setoran dan serah terima unit, barang, dan akun.",
        "Gaji dibayar sesuai jumlah hari kerja. Bila Pegawai berhenti sebelum genap 1 bulan, URBAN tidak wajib membayar gaji 1 bulan penuh. Gaji diselesaikan setelah serah terima selesai.",
      ],
    },
    {
      judul: "Pasal 11 — Penutup",
      paragraf: "Perselisihan diselesaikan secara musyawarah lebih dulu; bila tidak selesai, melalui jalur hukum yang berlaku di Indonesia. Perjanjian ini dibuat rangkap 2, bermeterai, dan ditandatangani dalam keadaan sadar tanpa paksaan.",
    },
  ];
  return { pembuka, pihak, penghubung: "URBAN dan Pegawai sepakat bekerja sama dengan ketentuan berikut.", bagian };
}

// ---------- foto → data URL terkompresi (disimpan di Firestore, < 1 MB) ----------
export async function fotoKeDataUrl(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) throw new Error("File harus berupa foto (JPG/PNG).");
  const src = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(new Error("Foto tidak bisa dibaca."));
    r.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((res, rej) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => rej(new Error("Foto tidak bisa dibuka."));
    i.src = src;
  });
  for (const [maks, q] of [[1600, 0.75], [1280, 0.68], [1024, 0.6], [800, 0.55]] as const) {
    const s = Math.min(1, maks / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * s);
    c.height = Math.round(img.height * s);
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const url = c.toDataURL("image/jpeg", q);
    if (url.length < 900_000) return url;
  }
  throw new Error("Foto terlalu besar. Coba foto ulang lebih dekat.");
}
