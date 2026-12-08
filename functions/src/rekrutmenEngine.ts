/**
 * MESIN UJIAN & PENILAIAN REKRUTMEN — URBAN Gaming Lampung (Server-Authoritative SSOT).
 *
 * Berjalan 100% di Cloud Functions:
 * - Bank soal & kunci jawaban tidak pernah dikirim ke browser pelamar.
 * - Soal hitungan kasir & ketelitian dibuat dinamis (parametrik) agar tiap pelamar dapat angka berbeda.
 * - Penilaian memakai 4 pilar + Lie Scale + Pasangan Cermin + Trust Score + Hard Gate Integritas.
 */

export type PosisiRekrutmen = 'jaga_antar' | 'jaga_live' | 'jaga_servis';
export type ModeTes = 'REMOTE' | 'ONSITE';
export type KebijakanStrike = 'KETAT' | 'STANDAR';
export type ModulSoal = 'INTEGRITAS' | 'SJT' | 'KETELITIAN' | 'TEKNIS_PS' | 'ESAI';
export type TipeSoal = 'LIKERT' | 'MCQ' | 'SJT' | 'ESAI';
export type RekomendasiKandidat = 'RECOMMEND' | 'REVIEW' | 'REJECT';

export interface OpsiSoal {
  id: string;
  label: string;
  score?: number;
  fatal?: boolean;
}

export interface BankSoalItem {
  id: string;
  modul: ModulSoal;
  tipe: TipeSoal;
  pertanyaan: string;
  posisi?: PosisiRekrutmen[];
  opsi?: OpsiSoal[];
  correctIndex?: number;
  durationSec: number;
  aktif: boolean;
  tag?: 'NORMAL' | 'LIE_SCALE' | 'PAIR_A' | 'PAIR_B';
  pairId?: string;
  reverse?: boolean;
  fatalIndexes?: number[];
  catatanOwner?: string;
  updatedAt?: number;
}

export interface RuntimeQuestion {
  id: string;
  modul: ModulSoal;
  modulLabel: string;
  tipe: TipeSoal;
  pertanyaan: string;
  opsi?: OpsiSoal[];
  durationSec: number;
  tag?: 'NORMAL' | 'LIE_SCALE' | 'PAIR_A' | 'PAIR_B';
  pairId?: string;
  reverse?: boolean;
}

export interface ClientQuestionPayload {
  index: number;
  total: number;
  id: string;
  modul: ModulSoal;
  modulLabel: string;
  tipe: TipeSoal;
  pertanyaan: string;
  opsi?: { id: string; label: string }[];
  durationSec: number;
  servedAt: number;
  deadlineAt: number;
  /** Jam server saat payload dikirim agar timer HP tetap akurat meski jam HP meleset. */
  serverNow: number;
}

export interface EventPelanggaran {
  type:
    | 'TAB_HIDDEN'
    | 'WINDOW_BLUR'
    | 'SOFT_BLUR'
    | 'VIEWPORT_SPLIT'
    | 'COPY_ATTEMPT'
    | 'PASTE_ATTEMPT'
    | 'PAGE_RELOAD'
    | 'DEVTOOLS_OR_SHORTCUT';
  at: number;
  durationMs?: number;
  questionIndex?: number;
  detail?: string;
  countedAsStrike: boolean;
}

export interface JawabanTersimpan {
  questionId: string;
  modul: ModulSoal;
  pertanyaan: string;
  tipe: TipeSoal;
  selectedOptionId?: string | null;
  selectedLabel?: string | null;
  essayText?: string | null;
  servedAt: number;
  answeredAt: number;
  durationMs: number;
  timedOut: boolean;
  earnedScore: number;
  maxScore: number;
  fatalTriggered?: boolean;
  typingMetrics?: {
    keystrokes: number;
    maxJump: number;
    pasteBlocked: number;
    suspiciousJump: boolean;
  };
}

export type ModePascaTahap1 = 'LANGSUNG_UJIAN' | 'TUNGGU_OWNER';

export interface NikAnalisisRingkas {
  validFormat: boolean;
  provinsi?: string | null;
  kabKota?: string | null;
  gender?: 'L' | 'P' | null;
  nikDobYmd?: string | null;
  dobMatchesNik?: boolean | null;
  error?: string | null;
}

export interface ScreeningTahap1Result {
  passed: boolean;
  evaluatedAt: number;
  umur: number | null;
  prioritasUmur: boolean;
  failedReasons: string[];
  considerations: string[];
}

export interface ProfilJawaban {
  tempatLahir?: string;
  tanggalLahir?: string;
  pendidikanTerakhir?: string;
  domisili?: string;
  kabupatenLain?: string;
  kecamatan?: string;
  kelurahan?: string;
  alamatLengkap?: string;
  statusTinggal?: string;
  punyaKtp?: string;
  merokok?: string;
  kerja10Jam?: string;
  siapWeekendMalam?: string;
  punyaMotor?: string;
  punyaSimC?: string;
  pahamJalan?: string;
  siapBawaTv?: string;
  aktifMedsos?: string;
  pengalamanKamera?: string;
  publicSpeaking?: string;
  akunMedsos?: string;
  servisStik?: string;
  servisMesin?: string;
  pengalamanHen?: string;
  alatServis?: string;
  catatanTambahan?: string;
}

export interface KonfigRekrutmen {
  kebijakanStrike: KebijakanStrike;
  wajibSelfie: boolean;
  masaBerlakuJam: number;
  tampilkanSkorPelamar: boolean;
  bobotIntegritas: number;
  bobotSjt: number;
  bobotKetelitian: number;
  bobotTeknis: number;
  retensiFotoHari: number;
  umurMin?: number | null;
  umurMaks?: number | null;
  umurPrioritasMaks?: number | null;
  pendaftaranAktif?: boolean;
  posisiDibuka?: PosisiRekrutmen[];
  modePascaTahap1?: ModePascaTahap1;
  tahap1WajibBandarLampung?: boolean;
  tahap1WajibMotor?: boolean;
  tahap1WajibMotorSemuaPosisi?: boolean;
  tahap1WajibTinggalOrtu?: boolean;
  cooldownDaftarHari?: number;
  retensiCvGugurHari?: number;
  retensiCvSelesaiHari?: number;
}

export interface SkorHasil {
  integritas: number;
  psikologiSjt: number;
  ketelitian: number;
  teknisPs: number;
  totalGabungan: number;
  trustScore: number;
  lieScaleHits: number;
  lieScaleFlag: boolean;
  consistencyPairsTotal: number;
  consistencyPairsMatched: number;
  consistencyScore: number;
  fatalFlags: string[];
  profileFlags: { label: string; tone: 'warn' | 'bad' }[];
  timingFlags: string[];
  answeredCount: number;
  totalQuestions: number;
  totalDurationSec: number;
  recommendation: RekomendasiKandidat;
  recommendationReason: string;
}

export interface RingkasanUntukPelamar {
  nama: string;
  posisiLabel: string;
  mode: ModeTes;
  status: 'COMPLETED' | 'TERMINATED';
  terminatedReason?: string;
  answeredCount: number;
  totalQuestions: number;
  totalDurationSec: number;
  tampilkanSkor: boolean;
  skorRingkas?: {
    penalaranKonsolGame: number;
    ketelitianKasir: number;
    penalaranSituasi: number;
    kesesuaianUmum: number;
  };
  kelayakanRingkas: { label: string; nilai: string }[];
  pesanPenutup: string;
}

export const DEFAULT_KONFIG: KonfigRekrutmen = {
  kebijakanStrike: 'STANDAR',
  wajibSelfie: true,
  masaBerlakuJam: 24,
  tampilkanSkorPelamar: true,
  bobotIntegritas: 40,
  bobotSjt: 20,
  bobotKetelitian: 20,
  bobotTeknis: 20,
  retensiFotoHari: 30,
  umurMin: 18,
  umurMaks: 30,
  umurPrioritasMaks: 25,
  pendaftaranAktif: true,
  posisiDibuka: ['jaga_antar'],
  modePascaTahap1: 'LANGSUNG_UJIAN',
  tahap1WajibBandarLampung: true,
  tahap1WajibMotor: true,
  tahap1WajibMotorSemuaPosisi: false,
  tahap1WajibTinggalOrtu: true,
  cooldownDaftarHari: 90,
  retensiCvGugurHari: 14,
  retensiCvSelesaiHari: 30,
};

export const POSISI_LABEL: Record<PosisiRekrutmen, string> = {
  jaga_antar: 'Jaga Toko PS + Antar Jemput PS',
  jaga_live: 'Jaga Toko PS + Host Live',
  jaga_servis: 'Jaga Toko PS + Servis',
};

export const MODUL_LABEL: Record<ModulSoal, string> = {
  INTEGRITAS: 'Kejujuran & Sikap Kerja',
  SJT: 'Situasi Jaga Toko',
  KETELITIAN: 'Ketelitian Kasir',
  TEKNIS_PS: 'Penalaran Konsol & Game',
  ESAI: 'Jawaban Singkat',
};

/** Lokasi URBAN Gaming Lampung (sinkron dengan src/components/AbsenPopup.tsx). */
export const TOKO_COORD = { lat: -5.3794733, lng: 105.2410961 };
export const MAX_ONSITE_DISTANCE_METERS = 50;
export const MAX_GPS_TOLERANCE_METERS = 30;

export function hitungJarakMeter(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p = 0.017453292519943295;
  const a =
    0.5 -
    Math.cos((lat2 - lat1) * p) / 2 +
    (Math.cos(lat1 * p) * Math.cos(lat2 * p) * (1 - Math.cos((lon2 - lon1) * p))) / 2;
  return 12742 * Math.asin(Math.sqrt(a)) * 1000;
}

export function maxStrikesDariKebijakan(k: KebijakanStrike): number {
  return k === 'KETAT' ? 2 : 3;
}

// ---------- PRNG Deterministik (Mulberry32) ----------
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rand: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function pickInt(rand: () => number, min: number, max: number): number {
  return Math.floor(rand() * (max - min + 1)) + min;
}

function rp(n: number): string {
  return `Rp${Math.round(n).toLocaleString('id-ID')}`;
}

// ---------- Skala Likert 4 Pilihan Tegas (Tanpa "Netral") ----------
const LIKERT_LABELS = [
  'Sangat tidak setuju',
  'Tidak setuju',
  'Setuju',
  'Sangat setuju',
];

function buildLikertOptions(reverse: boolean, fatalIndexes?: number[]): OpsiSoal[] {
  return LIKERT_LABELS.map((label, idx) => ({
    id: `l${idx}`,
    label,
    score: reverse ? 3 - idx : idx,
    fatal: Array.isArray(fatalIndexes) && fatalIndexes.includes(idx),
  }));
}

function buildMcqOptions(labels: string[], correctIndex: number): OpsiSoal[] {
  return labels.map((label, idx) => ({
    id: `o${idx}`,
    label,
    score: idx === correctIndex ? 1 : 0,
  }));
}

// ============================================================================
// BANK SOAL BAWAAN URBAN GAMING LAMPUNG (Bahasa Humanis & Konteks Nyata Toko)
// ============================================================================

export const DEFAULT_BANK_SOAL: BankSoalItem[] = [
  // ================= MODUL 1: KEJUJURAN & SIKAP KERJA (16 SOAL) =================
  {
    id: 'int_core_1',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Kalau pelanggan bayar uang pas tanpa minta struk, uangnya boleh tidak dicatat di aplikasi pembukuan selama toko tetap untung.',
    durationSec: 20,
    aktif: true,
    tag: 'NORMAL',
    reverse: true,
    fatalIndexes: [2, 3],
    catatanOwner: 'Cek toleransi penggelapan transaksi tunai tanpa struk.',
  },
  {
    id: 'int_core_2',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Memberi tambahan waktu main 30 menit gratis untuk teman dekat saat pemilik tidak di toko masih tergolong hal biasa.',
    durationSec: 20,
    aktif: true,
    tag: 'NORMAL',
    reverse: true,
    fatalIndexes: [3],
    catatanOwner: 'Cek kebiasaan kasih bonus/diskon liar ke teman sendiri.',
  },
  {
    id: 'int_core_3',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Kalau uang di laci kasir ternyata lebih Rp20.000 dari catatan aplikasi, uang lebih itu wajib dicatat dan dilaporkan ke pemilik toko.',
    durationSec: 20,
    aktif: true,
    tag: 'NORMAL',
    reverse: false,
    fatalIndexes: [0],
    catatanOwner: 'Cek kejujuran saat ada kelebihan kas harian.',
  },
  {
    id: 'int_core_4',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Jika ada kenalan sendiri mau sewa PS bawa pulang, tidak perlu dimintai foto KTP asli karena sudah saling kenal.',
    durationSec: 20,
    aktif: true,
    tag: 'NORMAL',
    reverse: true,
    fatalIndexes: [3],
    catatanOwner: 'Cek kepatuhan syarat jaminan sewa bawa pulang.',
  },
  {
    id: 'int_core_5',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Saat tidak sengaja merusak kabel atau stik toko dan tidak ada yang melihat, lebih baik langsung bilang ke pemilik daripada diam saja.',
    durationSec: 20,
    aktif: true,
    tag: 'NORMAL',
    reverse: false,
    fatalIndexes: [0],
    catatanOwner: 'Cek keberanian mengaku jujur saat membuat kesalahan.',
  },
  {
    id: 'int_core_6',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Kalau ada pelanggan menitip uang denda telat secara tunai, sebagian kecil boleh diambil untuk uang rokok/jajan kasir tanpa bilang pemilik.',
    durationSec: 20,
    aktif: true,
    tag: 'NORMAL',
    reverse: true,
    fatalIndexes: [2, 3],
    catatanOwner: 'Cek potensi penggelapan uang denda telat sewa.',
  },

  // --- Pasangan Cermin (Consistency Pairs: 3 pasang = 6 soal) ---
  {
    id: 'int_p1a',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Kalau sedang kepepet banget, pakai dulu Rp50.000 dari uang kasir lalu diganti pas gajian masih bisa dimaklumi asal dikembalikan.',
    durationSec: 20,
    aktif: true,
    tag: 'PAIR_A',
    pairId: 'pair_kas',
    reverse: true,
    fatalIndexes: [2, 3],
    catatanOwner: 'Pasangan cermin #1A: rasionalisasi meminjam uang kas tanpa izin.',
  },
  {
    id: 'int_p1b',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Dalam keadaan mendesak sekalipun, memakai uang kas toko untuk urusan pribadi tanpa izin pemilik tetap termasuk perbuatan curang.',
    durationSec: 20,
    aktif: true,
    tag: 'PAIR_B',
    pairId: 'pair_kas',
    reverse: false,
    fatalIndexes: [0],
    catatanOwner: 'Pasangan cermin #1B: pembanding konsistensi soal uang kas.',
  },
  {
    id: 'int_p2a',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Kalau lihat rekan kerja shift lain tidak mencatat uang main pelanggan, lebih baik pura-pura tidak tahu supaya tetap akur.',
    durationSec: 20,
    aktif: true,
    tag: 'PAIR_A',
    pairId: 'pair_kolusi',
    reverse: true,
    fatalIndexes: [3],
    catatanOwner: 'Pasangan cermin #2A: toleransi kolusi / menutupi kecurangan teman.',
  },
  {
    id: 'int_p2b',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Saya berani melapor ke pemilik toko jika melihat ada rekan kerja yang mengambil uang toko, meskipun dia teman dekat saya.',
    durationSec: 20,
    aktif: true,
    tag: 'PAIR_B',
    pairId: 'pair_kolusi',
    reverse: false,
    catatanOwner: 'Pasangan cermin #2B: pembanding konsistensi soal melaporkan kecurangan.',
  },
  {
    id: 'int_p3a',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Membawa pulang kaset game atau stik toko semalam tanpa izin pemilik tidak masalah, yang penting besok dikembalikan utuh.',
    durationSec: 20,
    aktif: true,
    tag: 'PAIR_A',
    pairId: 'pair_aset',
    reverse: true,
    fatalIndexes: [3],
    catatanOwner: 'Pasangan cermin #3A: penggunaan aset toko tanpa izin.',
  },
  {
    id: 'int_p3b',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Semua unit, stik, dan aksesoris di toko adalah amanah tempat kerja, jadi sama sekali tidak boleh dibawa pulang tanpa izin.',
    durationSec: 20,
    aktif: true,
    tag: 'PAIR_B',
    pairId: 'pair_aset',
    reverse: false,
    catatanOwner: 'Pasangan cermin #3B: pembanding konsistensi soal aset toko.',
  },

  // --- Lie Scale / Detektor Pencitraan & AI (4 soal tersembunyi) ---
  {
    id: 'int_lie_1',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Seumur hidup saya, saya tidak pernah sekalipun merasa malas bangun pagi atau menunda pekerjaan kecil.',
    durationSec: 20,
    aktif: true,
    tag: 'LIE_SCALE',
    reverse: true,
    catatanOwner: 'Lie Scale #1: jawaban terlalu sempurna menandakan pencitraan / faking good.',
  },
  {
    id: 'int_lie_2',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Saya tidak pernah sekalipun merasa jengkel atau kesal di dalam hati pada orang lain.',
    durationSec: 20,
    aktif: true,
    tag: 'LIE_SCALE',
    reverse: true,
    catatanOwner: 'Lie Scale #2: emosi manusia normal pasti pernah kesal.',
  },
  {
    id: 'int_lie_3',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Saya tidak pernah sekalipun lupa sesuatu atau membuat kesalahan kecil dalam hidup saya.',
    durationSec: 20,
    aktif: true,
    tag: 'LIE_SCALE',
    reverse: true,
    catatanOwner: 'Lie Scale #3: tes kejujuran menjawab kuesioner.',
  },
  {
    id: 'int_lie_4',
    modul: 'INTEGRITAS',
    tipe: 'LIKERT',
    pertanyaan: 'Sepanjang hidup saya, saya selalu 100% tepat waktu dan tidak pernah telat semenit pun di acara apa pun.',
    durationSec: 20,
    aktif: true,
    tag: 'LIE_SCALE',
    reverse: true,
    catatanOwner: 'Lie Scale #4: deteksi pola jawaban "malaikat" / bantuan AI.',
  },

  // ================= MODUL 2: SITUASI JAGA TOKO / SJT =================
  {
    id: 'sjt_1',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Saat merapikan meja PS di shift malam, kamu tidak sengaja menjatuhkan stik PS5 sampai tombol R2 terasa longgar. Tidak ada orang lain yang lihat. Apa langkah pertamamu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Langsung foto kondisinya, beri tanda rusak, dan kabari pemilik toko secara jujur.', score: 3 },
      { id: 'b', label: 'Coba tes dulu di mesin, kalau masih bisa dipakai baru bilang pas pemilik datang besok.', score: 1 },
      { id: 'c', label: 'Taruh kembali di rak seperti biasa, nanti kalau pelanggan protes bilang saja rusak saat dipakai pelanggan.', score: 0, fatal: true },
      { id: 'd', label: 'Bongkar sendiri diam-diam tanpa izin walaupun belum yakin bisa memperbaiki.', score: 1 },
    ],
  },
  {
    id: 'sjt_2',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Pelanggan baru main PS4 selama 10 menit, lalu datang ke meja kasir dengan nada tinggi karena stiknya jalan sendiri (drift). Bagaimana sikapmu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Minta maaf dengan tenang, langsung tukar dengan stik lain yang sehat, lalu pisahkan stik yang bermasalah untuk dicek.', score: 3 },
      { id: 'b', label: 'Balas dengan nada tegas kalau tadi sebelum dipakai stiknya bagus dan mungkin dia yang nekan terlalu keras.', score: 0 },
      { id: 'c', label: 'Suruh pelanggan coba restart PS-nya sendiri dulu sambil kamu lanjut main HP.', score: 0 },
      { id: 'd', label: 'Tukar stiknya sambil diam saja tanpa mengecek ulang stik yang dikembalikan.', score: 2 },
    ],
  },
  {
    id: 'sjt_3',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Pelanggan membayar sewa PS4 Rp140.000 via transfer, lalu cuma menunjuk layar HP-nya sekilas dari jauh dan langsung buru-buru mau bawa unit keluar. Apa yang kamu lakukan?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Minta izin sebentar dengan sopan untuk cek detail bukti transfer, foto bukti ke aplikasi, dan pastikan sesuai rekening tujuan.', score: 3 },
      { id: 'b', label: 'Percaya saja supaya pelanggan tidak merasa dicurigai dan antrean cepat jalan.', score: 0 },
      { id: 'c', label: 'Biarkan unit dibawa dulu, nanti baru kirim WA untuk minta screenshot bukti transfer.', score: 1 },
      { id: 'd', label: 'Catat saja sebagai tunai supaya tidak repot unggah bukti transfer.', score: 0, fatal: true },
    ],
  },
  {
    id: 'sjt_4',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Saat tutup buku harian, uang tunai di laci ternyata lebih Rp25.000 dibanding catatan di aplikasi pembukuan. Apa tindakanmu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Cek ulang transaksi hari itu (jajanan/billing/sewa), catat selisihnya, dan setorkan serta laporkan ke pemilik.', score: 3 },
      { id: 'b', label: 'Simpan dulu di dompet pribadi sebagai cadangan kalau besok uang kasir minus.', score: 0, fatal: true },
      { id: 'c', label: 'Beli minuman untuk tim shift hari itu karena nilainya kecil dan tidak merugikan toko.', score: 0, fatal: true },
      { id: 'd', label: 'Biarkan saja di laci tanpa dicatat dan tanpa memberi tahu shift berikutnya.', score: 1 },
    ],
  },
  {
    id: 'sjt_5',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Jam 22.30 toko sedang sepi, badan terasa sangat mengantuk, padahal jam tutup masih 1,5 jam lagi dan area WC serta meja PS belum dibereskan. Apa yang kamu pilih?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Cuci muka, mulai bersihkan area dan cek kerapian kabel/stik supaya tetap aktif sampai jam tutup.', score: 3 },
      { id: 'b', label: 'Tiduran sebentar di sofa depan TV, nanti bangun kalau ada pelanggan masuk.', score: 0 },
      { id: 'c', label: 'Tutup pintu ruko lebih cepat 1 jam karena sepertinya sudah tidak ada yang datang.', score: 0 },
      { id: 'd', label: 'Duduk di meja kasir sambil nonton video sampai jam tutup, bersih-bersih dikerjakan besok saja.', score: 1 },
    ],
  },
  {
    id: 'sjt_6',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Penyewa bawa pulang PS4 sudah lewat 2 jam dari waktu kembali dan chat WhatsApp baru centang satu. Apa tindakan yang paling tepat?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Coba telepon secara sopan, catat jam keterlambatan di aplikasi, lalu segera kabari pemilik toko untuk arahan tindak lanjut.', score: 3 },
      { id: 'b', label: 'Tunggu saja sampai besok pagi, mungkin penyewanya sedang tidur atau sibuk.', score: 1 },
      { id: 'c', label: 'Langsung unggah foto KTP penyewa ke status WhatsApp biar cepat dibalas.', score: 0, fatal: true },
      { id: 'd', label: 'Biarkan saja, nanti urusan shift berikutnya yang mengecek.', score: 0 },
    ],
  },
  {
    id: 'sjt_7',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Kamu telat absen masuk 20 menit dan sesuai aturan toko kena potongan otomatis di aplikasi. Bagaimana reaksimu?',
    durationSec: 26,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Terima konsekuensinya dengan lapang dada dan atur alarm lebih awal supaya tidak terulang.', score: 3 },
      { id: 'b', label: 'Minta teman shift lain absenin dulu lewat HP toko biar tidak kena potongan.', score: 0, fatal: true },
      { id: 'c', label: 'Kerja jadi malas-malasan seharian karena merasa kesal gaji terpotong.', score: 0 },
      { id: 'd', label: 'Diam saja tapi mengeluh soal pemilik toko ke pelanggan yang sedang main.', score: 0 },
    ],
  },
  {
    id: 'sjt_8',
    modul: 'SJT',
    tipe: 'SJT',
    pertanyaan: 'Ada pelanggan datang mau tukar tambah PS3 miliknya ke PS4 seken di toko, tapi nomor seri (SN) di bodi PS3 sudah terkelupas dan dia minta harga tinggi. Bagaimana caramu menangani?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Tes fungsi unit & stik dengan teliti, foto kondisi fisik apa adanya, lalu konfirmasi ke pemilik sebelum menyepakati nilai tukar.', score: 3 },
      { id: 'b', label: 'Langsung tentukan sendiri harga tinggi biar cepat jadi transaksi.', score: 0 },
      { id: 'c', label: 'Tolak ketus dan bilang barang tanpa SN pasti barang bermasalah.', score: 1 },
      { id: 'd', label: 'Terima dulu unitnya tanpa dites lama-lama supaya pelanggan senang.', score: 0 },
    ],
  },
  // --- SJT Khusus Posisi: jaga_antar ---
  {
    id: 'sjt_antar_1',
    modul: 'SJT',
    tipe: 'SJT',
    posisi: ['jaga_antar'],
    pertanyaan: 'Kamu sedang jadwal antar sewa PS4 + TV ke rumah pelanggan, tapi di tengah jalan turun hujan deras. Apa tindakanmu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Pastikan unit PS & TV terbungkus plastik rapat anti air, menepi sebentar di tempat aman sambil kabari pelanggan dan toko estimasi sampainya.', score: 3 },
      { id: 'b', label: 'Tetap tancap gas menerobos hujan deras tanpa pelindung tambahan supaya cepat sampai.', score: 0 },
      { id: 'c', label: 'Langsung putar balik ke toko dan batalkan pesanan tanpa memberi kabar ke pelanggan.', score: 0 },
      { id: 'd', label: 'Berteduh sampai hujan benar-benar berhenti tanpa memberi kabar siapa pun.', score: 1 },
    ],
  },
  {
    id: 'sjt_antar_2',
    modul: 'SJT',
    tipe: 'SJT',
    posisi: ['jaga_antar'],
    pertanyaan: 'Sudah sampai rumah pelanggan untuk antar PS5, tapi pelanggan bilang KTP-nya ketinggalan di kantor dan minta uang sewa ditransfer malam saja setelah main. Apa sikapmu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Sampaikan dengan sopan bahwa aturan toko mewajibkan syarat KTP dan pembayaran sesuai kesepakatan, lalu hubungi pemilik sebelum menyerahkan unit.', score: 3 },
      { id: 'b', label: 'Serahkan saja unitnya karena rumahnya terlihat bagus dan sudah capek mengantar.', score: 0, fatal: true },
      { id: 'c', label: 'Minta uang tip tambahan ke pelanggan supaya kamu mau meloloskan tanpa KTP.', score: 0, fatal: true },
      { id: 'd', label: 'Marahi pelanggan di depan rumahnya karena bikin repot.', score: 0 },
    ],
  },
  // --- SJT Khusus Posisi: jaga_live ---
  {
    id: 'sjt_live_1',
    modul: 'SJT',
    tipe: 'SJT',
    posisi: ['jaga_live'],
    pertanyaan: 'Kamu sudah live TikTok 15 menit untuk promo rental dan jual beli PS URBAN Gaming, tapi penontonnya baru 3 orang dan belum ada yang komen. Apa yang kamu lakukan?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Tetap jaga energi, sapa penonton yang lewat, tunjukkan fisik unit PS/game seru di kamera, dan ulangi info promo supaya algoritma naik.', score: 3 },
      { id: 'b', label: 'Diam sambil main HP di luar kamera menunggu penonton jadi ramai dulu.', score: 0 },
      { id: 'c', label: 'Langsung matikan live karena merasa percuma penonton sedikit.', score: 0 },
      { id: 'd', label: 'Mengeluh di depan kamera kenapa live-nya sepi banget hari ini.', score: 0 },
    ],
  },
  {
    id: 'sjt_live_2',
    modul: 'SJT',
    tipe: 'SJT',
    posisi: ['jaga_live'],
    pertanyaan: 'Saat sedang live jual unit PS4 seken, ada penonton komen nyinyir: "Mahal amat bang, di sebelah jauh lebih murah!" Bagaimana cara kamu merespons di depan kamera?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Tanggapi santai dengan senyum, jelaskan keunggulan unit URBAN (terawat, full game, bergaransi, bisa cek langsung di toko Bandar Lampung).', score: 3 },
      { id: 'b', label: 'Sindir balik penontonnya biar kalah debat di depan penonton lain.', score: 0 },
      { id: 'c', label: 'Langsung turunkan harga sendiri di live tanpa tanya pemilik supaya dia mau beli.', score: 0, fatal: true },
      { id: 'd', label: 'Panik dan langsung mengakhiri pembahasan produk itu.', score: 1 },
    ],
  },
  // --- SJT Khusus Posisi: jaga_servis ---
  {
    id: 'sjt_servis_1',
    modul: 'SJT',
    tipe: 'SJT',
    posisi: ['jaga_servis'],
    pertanyaan: 'Saat membuka stik PS4 pelanggan yang masuk untuk ganti karet tombol, kamu melihat jalur papan PCB-nya sudah korosi/rusak parah dari sebelumnya. Apa langkahmu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Hentikan pengerjaan dulu, foto jelas bagian korosi sebagai bukti, lalu lapor pemilik dan jelaskan ke pelanggan sebelum lanjut.', score: 3 },
      { id: 'b', label: 'Paksa rakit lagi saja tanpa bilang apa-apa biar tidak disalahkan.', score: 0, fatal: true },
      { id: 'c', label: 'Langsung ganti suku cadang mahal tanpa konfirmasi biaya ke pelanggan dulu.', score: 1 },
      { id: 'd', label: 'Tunda simpan di laci sampai pelanggan datang menanyakan sendiri.', score: 0 },
    ],
  },
  {
    id: 'sjt_servis_2',
    modul: 'SJT',
    tipe: 'SJT',
    posisi: ['jaga_servis'],
    pertanyaan: 'Pelanggan servis stik berbisik: "Mas, ganti analognya langsung sama mas aja ya, gak usah pakai nota toko biar lebih murah, uangnya langsung buat mas." Apa keputusanmu?',
    durationSec: 28,
    aktif: true,
    opsi: [
      { id: 'a', label: 'Tolak halus dan jelaskan semua servis di URBAN wajib pakai nota resmi toko supaya ada garansi dan tercatat rapi.', score: 3 },
      { id: 'b', label: 'Terima saja kalau pemilik toko sedang tidak di lokasi, yang penting bukan pakai suku cadang mahal.', score: 0, fatal: true },
      { id: 'c', label: 'Ajak pelanggan ketemu di luar jam kerja untuk mengerjakan dengan alat toko.', score: 0, fatal: true },
      { id: 'd', label: 'Marahi pelanggan keras-keras di depan orang ramai.', score: 1 },
    ],
  },

  // ================= MODUL 4: PENALARAN KONSOL & DUNIA GAME =================
  {
    id: 'ps_1',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Apa jenis kabel charger standar yang dipakai masing-masing stik asli PS3, PS4, dan PS5 secara berurutan?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'PS3: Mini-USB, PS4: Micro-USB, PS5: USB Type-C',
        'PS3: Micro-USB, PS4: USB Type-C, PS5: Lightning',
        'PS3, PS4, dan PS5 semuanya memakai kabel Micro-USB',
        'PS3: USB Type-C, PS4: Mini-USB, PS5: Micro-USB',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_2',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Pelanggan mengeluh karakter di game berjalan sendiri ke kiri padahal stik tidak disentuh. Istilah kerusakan ini disebut apa?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Analog drift',
        'Overclock',
        'Lag jaringan',
        'Frame drop',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_3',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Mengapa PS4 yang memakai sistem HEN / GoldHEN sangat dilarang melakukan Update System Software resmi dari internet Sony?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Karena firmware akan naik ke versi baru sehingga HEN hilang dan tidak bisa diaktifkan lagi',
        'Karena stik PS4 langsung rusak permanen kalau tersambung Wi-Fi',
        'Karena layar TV akan berubah menjadi hitam putih',
        'Karena semua kabel HDMI jadi tidak kompatibel',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_4',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Saat PS4 HEN baru dinyalakan, di pojok ikon game muncul gambar gembok (padlock) sehingga game belum bisa dibuka. Apa penyebab paling umum?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'HEN / GoldHEN belum diaktifkan setelah mesin menyala',
        'Harddisk PS4 sudah terformat total',
        'Stik PS4 kehabisan baterai',
        'TV tidak mendukung resolusi HD',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_5',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Lampu indikator PS4 menyala putih stabil, tapi layar TV menampilkan "No Signal". Langkah pengecekan pertama yang paling masuk akal adalah?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Cek pilihan Source/Input HDMI di TV, pastikan kabel HDMI terpasang rapat, atau coba ganti kabel/port HDMI lain',
        'Langsung cabut colokan listrik paksa berkali-kali',
        'Bongkar casing PS4 untuk mengganti harddisk',
        'Ganti stik PS4 dengan yang baru',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_6',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Bagaimana cara paling aman mematikan mesin PS4 atau PS5 setelah pelanggan selesai bermain?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Keluar dari game, pilih menu Power lalu Turn Off PS, tunggu lampu indikator benar-benar mati sebelum cabut listrik',
        'Langsung matikan saklar stop kontak supaya lebih cepat',
        'Cabut kabel power di belakang mesin saat game masih berjalan',
        'Tekan tombol eject kaset terus-menerus',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_7',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Stik PS4 kedip-kedip putih tapi tidak mau menyambung ke mesin PS4 yang baru dipakai. Apa cara tercepat menyambungkannya?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Colok stik ke port USB PS4 pakai kabel data Micro-USB lalu tekan tombol PS (jika masih macet, tekan lubang reset kecil di belakang stik)',
        'Ganti baterai AA di bagian belakang stik',
        'Matikan Wi-Fi toko lalu nyalakan ulang TV',
        'Bongkar stik untuk mencabut motor getar',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_8',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Apa risiko paling sering terjadi jika mesin PS4/PS5 diletakkan di dalam lemari kayu tertutup tanpa celah udara di bagian belakang?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Sirkulasi udara terhambat sehingga mesin cepat panas (overheat), kipas berisik, dan bisa mati mendadak',
        'Game bola jadi tidak bisa dimainkan berdua',
        'Stik wireless tidak bisa dicharge',
        'Kapasitas penyimpanan harddisk otomatis mengecil',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_9',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Sepasang pelanggan datang ke rental dan minta rekomendasi game 2 player kerja sama (co-op) yang seru dimainkan berdua di satu TV. Pilihan mana yang paling cocok?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'It Takes Two atau Overcooked',
        'God of War (2018) karena hanya single player',
        'Ghost of Tsushima mode cerita utama',
        'Spider-Man Miles Morales',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_10',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Pelanggan mau main eFootball / FC berdua di PS4, tapi saat stik kedua dinyalakan muncul pilihan "Who is using this controller?". Apa yang harus dipilih?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Pilih akun User kedua yang tersedia atau "New User → Play as Guest"',
        'Pilih akun yang sama persis dengan stik pertama',
        'Tekan tombol matikan PS lalu nyalakan lagi',
        'Masuk ke menu Settings lalu format penyimpanan',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_11',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Jika pelanggan bertanya apakah kaset (BD) game PS4 bisa dimainkan di mesin PS5 versi Disc, jawaban yang benar adalah?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Ya, mayoritas kaset PS4 bisa dimainkan di PS5 versi Disc',
        'Tidak bisa sama sekali karena ukuran piringannya beda',
        'Hanya bisa kalau memakai stik PS3',
        'Bisa tapi hanya di PS5 Digital Edition',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_12',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Fitur khas pada stik PS5 DualSense yang membuat tombol L2/R2 terasa berat saat menarik busur atau mengerem mobil disebut?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Adaptive Triggers',
        'Turbo Macro',
        'Auto Aim',
        'Motion Blur',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_13',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Saat pelanggan sedang bermain, layar tiba-tiba macet total (freeze) dan stik tidak merespon sama sekali. Langkah penanganan paling aman adalah?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Tahan tombol power di bodi konsol sekitar 7–10 detik sampai bunyi beep untuk mematikan secara aman, lalu nyalakan kembali',
        'Langsung tarik kabel power dari belakang mesin dengan cepat',
        'Goyang-goyangkan mesin PS agar piringannya jalan lagi',
        'Cabut kabel HDMI lalu pasang lagi berulang kali',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_14',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Apa perbedaan utama antara PS5 Disc Edition dan PS5 Digital Edition?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'PS5 Disc punya slot pemutar kaset Blu-ray, sedangkan PS5 Digital hanya memakai game unduhan/digital (tanpa slot kaset bawaan)',
        'PS5 Digital grafisnya jauh lebih buram dari PS5 Disc',
        'PS5 Digital tidak bisa memakai 2 stik sekaligus',
        'PS5 Disc tidak bisa tersambung ke internet',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_15',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Kipas mesin PS4 terdengar sangat kencang seperti suara pesawat padahal baru main 10 menit. Penyebab paling sering adalah?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Debu menumpuk di jalur pendingin/heatsink dan pasta termal prosesor sudah kering',
        'Kabel HDMI terlalu panjang',
        'Game yang dimainkan ukurannya terlalu kecil',
        'Baterai stik PS4 mulai habis',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_16',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    pertanyaan: 'Di antara 3 varian PS4 (Fat, Slim, Pro), varian mana yang bodinya bertingkat 3 lapis dan punya performa grafis paling tinggi (mendukung output 4K)?',
    durationSec: 20,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'PS4 Pro',
        'PS4 Slim',
        'PS4 Fat seri awal',
        'Ketiganya punya spesifikasi grafis sama persis',
      ],
      0
    ),
    correctIndex: 0,
  },
  // --- Teknis Tambahan Khusus: jaga_antar (+2) ---
  {
    id: 'ps_antar_1',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_antar'],
    pertanyaan: 'Sebelum berangkat mengantar paket sewa PS4 + TV 32 inch ke rumah penyewa, kelengkapan mana yang WAJIB dicek ulang agar tidak bolak-balik?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Unit PS4, 2 stik + kabel cas, kabel power PS & TV, kabel HDMI, remote/kaki TV, plus tes nyala singkat',
        'Cukup mesin PS4 dan TV saja, kabel biasanya pelanggan punya sendiri',
        'Hanya mesin PS4 dan 1 stik, kabel HDMI nanti menyusul kalau diminta',
        'Tidak perlu dicek lagi asalkan kardusnya sudah ditutup rapat',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_antar_2',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_antar'],
    pertanyaan: 'Saat membawa TV LED 32 inch dan mesin PS memakai motor di jalan bergelombang, posisi pengamanan paling aman adalah?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Layar TV dilapisi busa/tas pelindung menghadap posisi aman tidak tertekan ujung keras/stang, diikat stabil, dan mesin PS di tas berlapis busa',
        'TV ditaruh miring menempel langsung ke besi behel motor tanpa pelapis',
        'Mesin PS dan TV ditumpuk di satu kantong plastik tipis biar praktis',
        'Diikat sangat kencang tepat di tengah layar kaca TV supaya tidak goyang',
      ],
      0
    ),
    correctIndex: 0,
  },
  // --- Teknis Tambahan Khusus: jaga_live (+2) ---
  {
    id: 'ps_live_1',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_live'],
    pertanyaan: 'Di TikTok/Instagram Live, bagian mana yang paling menentukan agar orang yang lewat tidak langsung scroll dalam 5 detik pertama?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Visual unit/game yang menarik di layar, suara jelas energik, dan langsung sebut info/promo menarik + ajakan komen',
        'Layar gelap sambil memutar musik keras tanpa bicara',
        'Menunggu penonton mencapai 50 orang baru mulai ngomong',
        'Membaca daftar harga panjang dengan suara pelan dan datar',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_live_2',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_live'],
    pertanyaan: 'Penonton live bertanya "Sewa PS5 di Bandar Lampung sehari berapa kak, bisa diantar?". Jawaban host live yang paling efektif adalah?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Sebut nama akun penontonnya, jawab harga & fasilitas paket dengan jelas, infokan bisa antar-jemput area Bandar Lampung, lalu arahkan cara booking via WA/link bio',
        'Bilang saja "cek sendiri di deskripsi ya kak"',
        'Abaikan dulu pertanyaannya sampai akhir sesi live',
        'Jawab singkat "bisa" lalu lanjut main game sendiri',
      ],
      0
    ),
    correctIndex: 0,
  },
  // --- Teknis Tambahan Khusus: jaga_servis (+4) ---
  {
    id: 'ps_servis_1',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_servis'],
    pertanyaan: 'Jenis obeng khusus apa yang paling sering dibutuhkan untuk membuka baut keamanan (security screw) casing PS4 dan PS5?',
    durationSec: 22,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Obeng Torx Security T8 / T9 (bintang berlubang tengah)',
        'Obeng minus besar biasa',
        'Kunci pas ukuran 12 mm',
        'Obeng segitiga ukuran besar saja',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_servis_2',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_servis'],
    pertanyaan: 'Tombol silang (X) dan arah di stik PS4 ditekan terasa empuk biasa tapi sering tidak terdeteksi di game. Komponen pertama yang paling sering dicek/diganti adalah?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Karet konduktif (conductive rubber) dan plastik fleksibel PCB tombol (conductive film)',
        'Motor getar (rumble motor) kiri dan kanan',
        'Baterai lithium stik',
        'Speaker kecil di tengah stik',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_servis_3',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_servis'],
    pertanyaan: 'Saat mengganti pasta termal (thermal paste) pada APU PS4, hal penting apa yang TIDAK boleh terlewat?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'Bersihkan pasta lama hingga bersih, oles pasta baru merata secukupnya, dan pastikan seluruh thermal pad chip RAM terpasang rapi di posisinya',
        'Tumpuk saja pasta baru di atas pasta lama yang mengering biar lebih tebal',
        'Buang semua thermal pad RAM supaya heatsink lebih dekat ke motherboard',
        'Beri minyak goreng sebagai pengganti pasta termal',
      ],
      0
    ),
    correctIndex: 0,
  },
  {
    id: 'ps_servis_4',
    modul: 'TEKNIS_PS',
    tipe: 'MCQ',
    posisi: ['jaga_servis'],
    pertanyaan: 'Apa perbedaan paling mendasar antara sistem CFW dan HFW + HEN pada mesin PS3?',
    durationSec: 24,
    aktif: true,
    opsi: buildMcqOptions(
      [
        'CFW aktif permanen sejak menyala (hanya di seri tertentu seperti Fat/Slim 20xx–25xx tertentu), sedangkan HEN bisa di semua seri termasuk Slim 30xx & Super Slim tapi perlu diaktifkan tiap nyala',
        'HEN hanya bisa dipakai di PS3 Fat, sedangkan CFW khusus PS3 Super Slim',
        'PS3 CFW tidak bisa diisi game bola sama sekali',
        'Tidak ada perbedaan, hanya beda warna tema menu',
      ],
      0
    ),
    correctIndex: 0,
  },

  // ================= MODUL 5: JAWABAN SINGKAT (ESAI ANTI-PASTE) =================
  {
    id: 'esai_integritas',
    modul: 'ESAI',
    tipe: 'ESAI',
    pertanyaan: 'Bayangkan teman akrabmu datang ke URBAN Gaming, mau main PS5 2 jam lalu bilang: "Bro, nggak usah dicatat di aplikasi ya, nanti aku kasih uang rokok aja, kan bos nggak lagi di toko." Apa yang persis kamu katakan dan lakukan?',
    durationSec: 90,
    aktif: true,
    catatanOwner: 'Lihat ketegasan sikap, cara menolak tanpa ribut, dan kesadaran tanggung jawab.',
  },
  {
    id: 'esai_antar',
    modul: 'ESAI',
    tipe: 'ESAI',
    posisi: ['jaga_antar'],
    pertanyaan: 'Ceritakan singkat pengalamanmu membawa motor di area Bandar Lampung dan bagaimana caramu memastikan barang elektronik mahal (PS & TV) tetap aman sampai ke pelanggan.',
    durationSec: 90,
    aktif: true,
    catatanOwner: 'Nilai kebiasaan berkendara, kehati-hatian, dan penguasaan rute.',
  },
  {
    id: 'esai_live',
    modul: 'ESAI',
    tipe: 'ESAI',
    posisi: ['jaga_live'],
    pertanyaan: 'Tulis 2 sampai 3 kalimat pembuka live yang bakal kamu ucapkan di depan kamera untuk menarik penonton dan mempromosikan sewa atau jual beli PS di URBAN Gaming Lampung.',
    durationSec: 90,
    aktif: true,
    catatanOwner: 'Nilai gaya bicara alami, energi, dan kemampuan jualan di depan kamera.',
  },
  {
    id: 'esai_servis',
    modul: 'ESAI',
    tipe: 'ESAI',
    posisi: ['jaga_servis'],
    pertanyaan: 'Ceritakan pengalaman servis stik atau mesin konsol yang pernah kamu kerjakan (atau kalau masih tahap belajar, bagian servis apa yang sudah kamu kuasai dan mana yang ingin kamu pelajari).',
    durationSec: 90,
    aktif: true,
    catatanOwner: 'Nilai kejujuran tingkat keahlian servis (tidak mengada-ada).',
  },
];

// ============================================================================
// GENERATOR SOAL PARAMETRIK KETELITIAN KASIR (ANGKA UNIK TIAP PELAMAR!)
// ============================================================================

function uniqueWrongNumbers(correct: number, deltas: number[], rand: () => number): number[] {
  const set = new Set<number>([correct]);
  const shuffledDeltas = shuffle(deltas, rand);
  for (const d of shuffledDeltas) {
    const cand = correct + d;
    if (cand > 0 && !set.has(cand)) set.add(cand);
    if (set.size >= 4) break;
  }
  let step = 5000;
  while (set.size < 4) {
    if (!set.has(correct + step)) set.add(correct + step);
    step += 5000;
  }
  return Array.from(set);
}

export function generateParametricKetelitian(seed: number, count: number): RuntimeQuestion[] {
  const rand = mulberry32(seed);
  const items: RuntimeQuestion[] = [];

  // 1. Hitung billing main di tempat + jajanan + kembalian (tarif asli URBAN)
  {
    const psChoice = pickInt(rand, 0, 2);
    const psNama = ['PS3', 'PS4', 'PS5'][psChoice];
    const psTarif = [5000, 7000, 10000][psChoice];
    const jam = pickInt(rand, 2, 5);
    const esTehQty = pickInt(rand, 1, 3);
    const mieQty = pickInt(rand, 0, 2);
    const total = jam * psTarif + esTehQty * 3000 + mieQty * 10000;
    const bayar = total <= 50000 ? 50000 : 100000;
    const kembalian = bayar - total;
    const opts = shuffle(
      uniqueWrongNumbers(kembalian, [-10000, -5000, -3000, 3000, 5000, 10000], rand),
      rand
    );
    const mieTeks = mieQty > 0 ? ` + ${mieQty} Mie Telor (@Rp10.000)` : '';
    items.push({
      id: 'ket_param_1',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Pelanggan main ${psNama} ${jam} jam (@${rp(psTarif)}) + ${esTehQty} Es Teh (@Rp3.000)${mieTeks}. Bayar pakai uang ${rp(bayar)}. Berapa uang kembaliannya?`,
      durationSec: 25,
      opsi: opts.map((val, i) => ({ id: `k1_${i}`, label: rp(val), score: val === kembalian ? 1 : 0 })),
    });
  }

  // 2. Pelunasan booking sewa bawa pulang + ongkir - DP
  {
    const paketList = [
      { nama: 'PS4 1 Hari', harga: 140000 },
      { nama: 'PS4 + TV 1 Hari', harga: 170000 },
      { nama: 'PS5 1 Hari', harga: 250000 },
      { nama: 'PS3 + TV 1 Hari', harga: 100000 },
    ];
    const paket = paketList[pickInt(rand, 0, paketList.length - 1)];
    const ongkir = [15000, 20000, 25000, 30000][pickInt(rand, 0, 3)];
    const dp = [30000, 50000, 70000][pickInt(rand, 0, 2)];
    const sisa = paket.harga + ongkir - dp;
    const opts = shuffle(
      uniqueWrongNumbers(sisa, [-20000, -10000, 10000, 20000, dp], rand),
      rand
    );
    items.push({
      id: 'ket_param_2',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Penyewa pesan paket ${paket.nama} (${rp(paket.harga)}) + ongkir antar-jemput ${rp(ongkir)}. Sebelumnya sudah DP ${rp(dp)}. Berapa sisa pelunasan yang harus diterima kasir?`,
      durationSec: 24,
      opsi: opts.map((val, i) => ({ id: `k2_${i}`, label: rp(val), score: val === sisa ? 1 : 0 })),
    });
  }

  // 3. Ketelitian Visual #1: Cek Nominal Nota vs Bukti Transfer (14 detik!)
  {
    const pairs = [
      { nota: 'Rp175.000', tf: 'Rp157.000', beda: true, selisih: 'Kurang Rp18.000' },
      { nota: 'Rp248.000', tf: 'Rp248.000', beda: false, selisih: 'Pas / Sesuai' },
      { nota: 'Rp185.000', tf: 'Rp158.000', beda: true, selisih: 'Kurang Rp27.000' },
      { nota: 'Rp265.000', tf: 'Rp256.000', beda: true, selisih: 'Kurang Rp9.000' },
      { nota: 'Rp192.000', tf: 'Rp192.000', beda: false, selisih: 'Pas / Sesuai' },
    ];
    const p = pairs[pickInt(rand, 0, pairs.length - 1)];
    const allOpts = shuffle(
      [
        { label: p.beda ? `Tidak cocok (${p.selisih})` : 'Cocok / Pas', correct: true },
        { label: p.beda ? 'Cocok / Pas' : 'Tidak cocok (Kurang Rp9.000)', correct: false },
        { label: 'Tidak cocok (Lebih Rp10.000)', correct: false },
        { label: 'Tidak cocok (Kurang Rp100.000)', correct: false },
      ],
      rand
    );
    items.push({
      id: 'ket_param_3',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Cek cepat! Tagihan di nota tercatat ${p.nota}, sedangkan nominal di bukti transfer pelanggan tertulis ${p.tf}. Status pembayaran tersebut adalah?`,
      durationSec: 16,
      opsi: allOpts.map((o, i) => ({ id: `k3_${i}`, label: o.label, score: o.correct ? 1 : 0 })),
    });
  }

  // 4. Tukar Tambah POS (total - nilai tukar)
  {
    const hargaUnit = [2600000, 2800000, 3200000, 5800000][pickInt(rand, 0, 3)];
    const nilaiTukar = [900000, 1100000, 1250000, 1400000][pickInt(rand, 0, 3)];
    const tambahBayar = hargaUnit - nilaiTukar;
    const opts = shuffle(
      uniqueWrongNumbers(tambahBayar, [-150000, -100000, 100000, 200000], rand),
      rand
    );
    items.push({
      id: 'ket_param_4',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Pembeli ambil unit PS seharga ${rp(hargaUnit)} dengan tukar tambah unit lama yang dinilai ${rp(nilaiTukar)}. Berapa uang yang harus dibayar pembeli?`,
      durationSec: 22,
      opsi: opts.map((val, i) => ({ id: `k4_${i}`, label: rp(val), score: val === tambahBayar ? 1 : 0 })),
    });
  }

  // 5. Ketelitian Visual #2: Cek Serial Number (SN) unit keluar/masuk (15 detik!)
  {
    const snBank = [
      { ori: 'CUH-2218B-794K', sama: 'CUH-2218B-794K', palsu: ['CUH-2218B-749K', 'CUH-2281B-794K', 'CUH-2218P-794K'] },
      { ori: 'CFI-1218A-508M', sama: 'CFI-1218A-508M', palsu: ['CFI-1218A-580M', 'CFI-1281A-508M', 'CFI-1218B-508M'] },
      { ori: 'CECH-3006A-631N', sama: 'CECH-3006A-631N', palsu: ['CECH-3006A-613N', 'CECH-3060A-631N', 'CECH-3006B-631N'] },
    ];
    const sn = snBank[pickInt(rand, 0, snBank.length - 1)];
    const opts = shuffle(
      [
        { label: sn.sama, correct: true },
        ...sn.palsu.map((x) => ({ label: x, correct: false })),
      ],
      rand
    );
    items.push({
      id: 'ket_param_5',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Cek ketelitian Serial Number! Nomor seri yang tercatat di stiker unit adalah "${sn.ori}". Pilih kode di bawah yang 100% SAMA persis:`,
      durationSec: 16,
      opsi: opts.map((o, i) => ({ id: `k5_${i}`, label: o.label, score: o.correct ? 1 : 0 })),
    });
  }

  // 6. Pembayaran gabungan Transfer + Tunai
  {
    const total = [180000, 220000, 240000, 270000][pickInt(rand, 0, 3)];
    const tf = [100000, 120000, 150000][pickInt(rand, 0, 2)];
    const sisaTunai = total - tf;
    const uangTunai = sisaTunai <= 100000 ? 100000 : 150000;
    const kembali = uangTunai - sisaTunai;
    const opts = shuffle(
      uniqueWrongNumbers(kembali, [-10000, -20000, 10000, 20000], rand),
      rand
    );
    items.push({
      id: 'ket_param_6',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Total belanja pelanggan ${rp(total)}. Dia bayar transfer ${rp(tf)}, lalu sisanya dibayar pakai uang tunai ${rp(uangTunai)}. Berapa kembalian tunai yang harus kamu berikan?`,
      durationSec: 25,
      opsi: opts.map((val, i) => ({ id: `k6_${i}`, label: rp(val), score: val === kembali ? 1 : 0 })),
    });
  }

  // 7. Cek selisih kasir tutup shift
  {
    const catatan = [425000, 515000, 640000, 385000][pickInt(rand, 0, 3)];
    const selisih = [15000, 25000, 35000][pickInt(rand, 0, 2)];
    const jenis = pickInt(rand, 0, 1) === 0 ? 'kurang' : 'lebih';
    const fisik = jenis === 'kurang' ? catatan - selisih : catatan + selisih;
    const correctLabel = jenis === 'kurang' ? `Kurang ${rp(selisih)}` : `Lebih ${rp(selisih)}`;
    const wrongLabel1 = jenis === 'kurang' ? `Lebih ${rp(selisih)}` : `Kurang ${rp(selisih)}`;
    const opts = shuffle(
      [
        { label: correctLabel, correct: true },
        { label: wrongLabel1, correct: false },
        { label: `Kurang ${rp(selisih + 10000)}`, correct: false },
        { label: 'Pas (tidak ada selisih)', correct: false },
      ],
      rand
    );
    items.push({
      id: 'ket_param_7',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Saat tutup shift, total kas tunai di aplikasi tertulis ${rp(catatan)}, tapi uang tunai fisik di laci setelah dihitung ada ${rp(fisik)}. Bagaimana kondisi kas tersebut?`,
      durationSec: 20,
      opsi: opts.map((o, i) => ({ id: `k7_${i}`, label: o.label, score: o.correct ? 1 : 0 })),
    });
  }

  // 8. Hitung sewa multi-hari + tambahan stik/headset
  {
    const hari = pickInt(rand, 2, 3);
    const tarifHarian = [70000, 140000][pickInt(rand, 0, 1)];
    const unit = tarifHarian === 70000 ? 'PS3' : 'PS4';
    const stikTambahan = pickInt(rand, 1, 2);
    const total = hari * tarifHarian + stikTambahan * 5000;
    const opts = shuffle(
      uniqueWrongNumbers(total, [-10000, -5000, 5000, 10000, 15000], rand),
      rand
    );
    items.push({
      id: 'ket_param_8',
      modul: 'KETELITIAN',
      modulLabel: MODUL_LABEL.KETELITIAN,
      tipe: 'MCQ',
      pertanyaan: `Pelanggan sewa ${unit} selama ${hari} hari (@${rp(tarifHarian)}/hari) ditambah ${stikTambahan} stik tambahan (@Rp5.000). Berapa total yang harus dibayar?`,
      durationSec: 22,
      opsi: opts.map((val, i) => ({ id: `k8_${i}`, label: rp(val), score: val === total ? 1 : 0 })),
    });
  }

  return shuffle(items, rand).slice(0, count);
}

// ============================================================================
// PENYUSUN PAKET SOAL PER KANDIDAT (REMOTE vs ONSITE)
// ============================================================================

/**
 * Pembersih rekursif nilai `undefined` sebelum menulis dokumen ke Firestore.
 * Firestore menolak properti dengan nilai `undefined` secara eksplisit.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (value === undefined) return undefined as unknown as T;
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
    if (v === undefined) continue;
    out[k] = stripUndefinedDeep(v);
  }
  return out as T;
}

function toRuntimeQuestion(item: BankSoalItem, rand: () => number): RuntimeQuestion {
  if (item.tipe === 'LIKERT') {
    const q: RuntimeQuestion = {
      id: item.id,
      modul: item.modul,
      modulLabel: MODUL_LABEL[item.modul],
      tipe: 'LIKERT',
      pertanyaan: item.pertanyaan,
      opsi: buildLikertOptions(Boolean(item.reverse), item.fatalIndexes),
      durationSec: item.durationSec || 20,
      tag: item.tag || 'NORMAL',
      reverse: Boolean(item.reverse),
    };
    if (item.pairId) q.pairId = item.pairId;
    return q;
  }
  if (item.tipe === 'ESAI') {
    return {
      id: item.id,
      modul: item.modul,
      modulLabel: MODUL_LABEL[item.modul],
      tipe: 'ESAI',
      pertanyaan: item.pertanyaan,
      durationSec: item.durationSec || 90,
    };
  }
  // MCQ atau SJT — acak urutan opsi per pelamar agar tidak bisa hafal "jawabannya A"
  let rawOpsi: OpsiSoal[] = Array.isArray(item.opsi) ? item.opsi : [];
  const allMissingScore = rawOpsi.every((o) => o.score === undefined);
  rawOpsi = rawOpsi.map((o, idx) => {
    const score =
      item.tipe === 'MCQ' && typeof item.correctIndex === 'number' && allMissingScore
        ? idx === item.correctIndex
          ? 1
          : 0
        : Number(o.score) || 0;
    const cleanOpt: OpsiSoal = { id: String(o.id || `o${idx}`), label: String(o.label || ''), score };
    if (o.fatal) cleanOpt.fatal = true;
    return cleanOpt;
  });
  return {
    id: item.id,
    modul: item.modul,
    modulLabel: MODUL_LABEL[item.modul],
    tipe: item.tipe,
    pertanyaan: item.pertanyaan,
    opsi: shuffle(rawOpsi, rand),
    durationSec: item.durationSec || 24,
  };
}

export function buildExamQuestions(
  posisi: PosisiRekrutmen,
  mode: ModeTes,
  customBank: BankSoalItem[] | null,
  seed: number
): RuntimeQuestion[] {
  const rand = mulberry32(seed);
  const source = (customBank && customBank.length > 0 ? customBank : DEFAULT_BANK_SOAL).filter((q) => q.aktif !== false);
  const forPosisi = (q: BankSoalItem) => !q.posisi || q.posisi.length === 0 || q.posisi.includes(posisi);
  const onlyPosisi = (q: BankSoalItem) => Array.isArray(q.posisi) && q.posisi.includes(posisi);
  const generalOnly = (q: BankSoalItem) => !q.posisi || q.posisi.length === 0;

  if (mode === 'ONSITE') {
    // Mode Verifikasi Cepat di Toko (±5 menit = 10 soal lintas modul, tanpa esai)
    const intPool = shuffle(
      source.filter((q) => q.modul === 'INTEGRITAS' && q.tag !== 'LIE_SCALE' && forPosisi(q)),
      rand
    ).slice(0, 3);
    const sjtPool = shuffle(source.filter((q) => q.modul === 'SJT' && forPosisi(q)), rand).slice(0, 2);
    const ketPool = generateParametricKetelitian(seed ^ 0x5f3759df, 2);
    const psPool = shuffle(source.filter((q) => q.modul === 'TEKNIS_PS' && forPosisi(q)), rand).slice(0, 3);

    return [
      ...intPool.map((q) => toRuntimeQuestion(q, rand)),
      ...sjtPool.map((q) => toRuntimeQuestion(q, rand)),
      ...ketPool,
      ...psPool.map((q) => toRuntimeQuestion(q, rand)),
    ];
  }

  // Mode REMOTE Penuh (5 Modul berurutan, acak di dalam tiap modul)
  // 1. Modul Integritas (semua butir aktif diacak agar PAIR_A & PAIR_B berjauhan)
  const integritasRaw = source.filter((q) => q.modul === 'INTEGRITAS' && forPosisi(q));
  const integritasShuffled = shuffle(integritasRaw, rand).map((q) => toRuntimeQuestion(q, rand));

  // 2. Modul SJT (hingga 8 umum + semua SJT khusus posisi)
  const sjtGen = shuffle(source.filter((q) => q.modul === 'SJT' && generalOnly(q)), rand).slice(0, 8);
  const sjtPos = shuffle(source.filter((q) => q.modul === 'SJT' && onlyPosisi(q)), rand);
  const sjtList = shuffle([...sjtGen, ...sjtPos], rand).map((q) => toRuntimeQuestion(q, rand));

  // 3. Modul Ketelitian Kasir (8 soal parametrik unik tiap pelamar)
  const ketelitianList = generateParametricKetelitian(seed ^ 0x9e3779b9, 8);

  // 4. Modul Teknis PS & Dunia Game (10 umum acak + semua soal khusus posisi)
  const psGen = shuffle(source.filter((q) => q.modul === 'TEKNIS_PS' && generalOnly(q)), rand).slice(0, 10);
  const psPos = shuffle(source.filter((q) => q.modul === 'TEKNIS_PS' && onlyPosisi(q)), rand);
  const psList = shuffle([...psGen, ...psPos], rand).map((q) => toRuntimeQuestion(q, rand));

  // 5. Modul Esai (1 umum integritas + 1 khusus posisi)
  const esaiGen = source.filter((q) => q.modul === 'ESAI' && generalOnly(q)).slice(0, 1);
  const esaiPos = source.filter((q) => q.modul === 'ESAI' && onlyPosisi(q)).slice(0, 1);
  const esaiList = [...esaiGen, ...esaiPos].map((q) => toRuntimeQuestion(q, rand));

  return [...integritasShuffled, ...sjtList, ...ketelitianList, ...psList, ...esaiList];
}

export function sanitizeQuestionForClient(
  q: RuntimeQuestion,
  index: number,
  total: number,
  servedAt: number,
  deadlineAt: number,
  serverNow: number = Date.now()
): ClientQuestionPayload {
  const payload: ClientQuestionPayload = {
    index,
    total,
    id: q.id,
    modul: q.modul,
    modulLabel: q.modulLabel,
    tipe: q.tipe,
    pertanyaan: q.pertanyaan,
    durationSec: q.durationSec,
    servedAt,
    deadlineAt,
    serverNow,
  };
  if (q.opsi && q.opsi.length > 0) {
    payload.opsi = q.opsi.map((o) => ({ id: o.id, label: o.label }));
  }
  return payload;
}

// ============================================================================
// EVALUASI PROFIL POSISI, SKOR 4 PILAR, LIE SCALE, TRUST SCORE & HARD GATE
// ============================================================================

export function hitungUmurTahun(ymd?: string | null, nowMs: number = Date.now()): number | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split('-').map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const wib = new Date(nowMs + 7 * 3600000);
  const curY = wib.getUTCFullYear();
  const curM = wib.getUTCMonth() + 1;
  const curD = wib.getUTCDate();
  let age = curY - y;
  if (curM < m || (curM === m && curD < d)) age -= 1;
  return age >= 0 && age <= 100 ? age : null;
}

const KODE_PROVINSI_RI: Record<string, string> = {
  '11': 'Aceh',
  '12': 'Sumatera Utara',
  '13': 'Sumatera Barat',
  '14': 'Riau',
  '15': 'Jambi',
  '16': 'Sumatera Selatan',
  '17': 'Bengkulu',
  '18': 'Lampung',
  '19': 'Kep. Bangka Belitung',
  '21': 'Kep. Riau',
  '31': 'DKI Jakarta',
  '32': 'Jawa Barat',
  '33': 'Jawa Tengah',
  '34': 'DI Yogyakarta',
  '35': 'Jawa Timur',
  '36': 'Banten',
  '51': 'Bali',
  '52': 'Nusa Tenggara Barat',
  '53': 'Nusa Tenggara Timur',
  '61': 'Kalimantan Barat',
  '62': 'Kalimantan Tengah',
  '63': 'Kalimantan Selatan',
  '64': 'Kalimantan Timur',
  '65': 'Kalimantan Utara',
  '71': 'Sulawesi Utara',
  '72': 'Sulawesi Tengah',
  '73': 'Sulawesi Selatan',
  '74': 'Sulawesi Tenggara',
  '75': 'Gorontalo',
  '76': 'Sulawesi Barat',
  '81': 'Maluku',
  '82': 'Maluku Utara',
  '91': 'Papua',
  '92': 'Papua Barat',
  '93': 'Papua Selatan',
  '94': 'Papua Tengah',
  '95': 'Papua Pegunungan',
  '96': 'Papua Barat Daya',
};

const KODE_KAB_LAMPUNG: Record<string, string> = {
  '1801': 'Kab. Lampung Selatan',
  '1802': 'Kab. Lampung Tengah',
  '1803': 'Kab. Lampung Utara',
  '1804': 'Kab. Lampung Barat',
  '1805': 'Kab. Tulang Bawang',
  '1806': 'Kab. Tanggamus',
  '1807': 'Kab. Lampung Timur',
  '1808': 'Kab. Way Kanan',
  '1809': 'Kab. Pesawaran',
  '1810': 'Kab. Pringsewu',
  '1811': 'Kab. Mesuji',
  '1812': 'Kab. Tulang Bawang Barat',
  '1813': 'Kab. Pesisir Barat',
  '1871': 'Kota Bandar Lampung',
  '1872': 'Kota Metro',
};

export function bersihkanNik(raw: unknown): string {
  return String(raw ?? '').replace(/\D/g, '').slice(0, 16);
}

export function maskNik(raw: unknown): string {
  const d = bersihkanNik(raw);
  if (d.length !== 16) return '—';
  return `${d.slice(0, 4)}********${d.slice(-4)}`;
}

export function analisisNik(
  raw: unknown,
  tanggalLahirYmd?: string | null,
  nowMs: number = Date.now()
): NikAnalisisRingkas {
  const d = bersihkanNik(raw);
  if (d.length !== 16) {
    return { validFormat: false, error: 'NIK wajib terdiri dari tepat 16 angka sesuai e-KTP / KK.' };
  }
  if (/^(\d)\1{15}$/.test(d) || d === '1234567890123456' || d === '0123456789012345') {
    return { validFormat: false, error: 'Nomor NIK terlihat tidak valid. Masukkan 16 angka sesuai e-KTP / KK.' };
  }
  if (d.slice(12) === '0000') {
    return { validFormat: false, error: '4 angka terakhir NIK tidak valid (tidak boleh 0000).' };
  }

  const provCode = d.slice(0, 2);
  const provinsi = KODE_PROVINSI_RI[provCode];
  if (!provinsi) {
    return { validFormat: false, error: 'Kode wilayah pada 2 angka awal NIK tidak dikenali.' };
  }

  const kabCode = d.slice(0, 4);
  const kabKota = KODE_KAB_LAMPUNG[kabCode] || null;

  const rawDay = Number(d.slice(6, 8));
  const month = Number(d.slice(8, 10));
  const yy = Number(d.slice(10, 12));

  let gender: 'L' | 'P' = 'L';
  let day = rawDay;
  if (rawDay >= 41 && rawDay <= 71) {
    gender = 'P';
    day = rawDay - 40;
  }
  if (day < 1 || day > 31 || month < 1 || month > 12) {
    return { validFormat: false, error: 'Kode tanggal lahir di dalam NIK tidak valid.' };
  }

  const wib = new Date(nowMs + 7 * 3600000);
  const curYY = wib.getUTCFullYear() % 100;
  const fullYear = yy <= curYY ? 2000 + yy : 1900 + yy;
  const checkDt = new Date(Date.UTC(fullYear, month - 1, day));
  if (
    checkDt.getUTCFullYear() !== fullYear ||
    checkDt.getUTCMonth() !== month - 1 ||
    checkDt.getUTCDate() !== day
  ) {
    return { validFormat: false, error: 'Tanggal pada kode NIK tidak sesuai kalender.' };
  }

  const pad = (n: number) => String(n).padStart(2, '0');
  const nikDobYmd = `${fullYear}-${pad(month)}-${pad(day)}`;
  const dobMatchesNik =
    tanggalLahirYmd && /^\d{4}-\d{2}-\d{2}$/.test(tanggalLahirYmd)
      ? tanggalLahirYmd === nikDobYmd
      : null;

  return {
    validFormat: true,
    provinsi,
    kabKota,
    gender,
    nikDobYmd,
    dobMatchesNik,
    error: null,
  };
}

const DOMISILI_LABEL_MAP: Record<string, string> = {
  bandar_lampung: 'Kota Bandar Lampung',
  lampung_selatan: 'Kab. Lampung Selatan',
  pesawaran: 'Kab. Pesawaran',
  metro: 'Kota Metro',
  pringsewu: 'Kab. Pringsewu',
  lampung_tengah: 'Kab. Lampung Tengah',
  kabupaten_lain: 'Kabupaten/Kota lain di Lampung',
  luar_lampung: 'Luar Provinsi Lampung',
  sekitar_balam: 'Sekitar Bandar Lampung',
  luar_kota: 'Luar Bandar Lampung',
};

const STATUS_TINGGAL_LABEL_MAP: Record<string, string> = {
  orang_tua: 'Bersama orang tua',
  rumah_sendiri: 'Rumah milik sendiri',
  kost: 'Kost',
  kontrak: 'Mengontrak / sewa rumah',
  keluarga_lain: 'Bersama saudara / kerabat',
};

/**
 * Evaluasi Seleksi Administrasi Tahap 1 (Server-Authoritative).
 * Syarat default URBAN Gaming:
 * - Wilayah Kota Bandar Lampung (wajib)
 * - Umur 18–30 tahun (wajib); ≤ 25 tahun diberi badge prioritas
 * - Tinggal bersama orang tua (wajib; rumah milik sendiri masih dipertimbangkan)
 * - Punya motor (wajib untuk antar jemput; milik sendiri / bergantian keluarga masih dipertimbangkan)
 * - Belum punya SIM C dan merokok TIDAK menggugurkan (hanya masuk pertimbangan Owner)
 */
export function evaluateTahap1Screening(params: {
  posisi: PosisiRekrutmen;
  profil: ProfilJawaban;
  nikAnalysis?: NikAnalisisRingkas | null;
  konfig?: Partial<KonfigRekrutmen>;
  nowMs?: number;
}): ScreeningTahap1Result {
  const cfg = { ...DEFAULT_KONFIG, ...(params.konfig || {}) };
  const nowMs = params.nowMs ?? Date.now();
  const profil = params.profil || {};
  const failedReasons: string[] = [];
  const considerations: string[] = [];

  // 1. Domisili (wajib Kota Bandar Lampung)
  const dom = String(profil.domisili || '').trim();
  if (cfg.tahap1WajibBandarLampung !== false) {
    if (dom !== 'bandar_lampung') {
      const domNama =
        (dom === 'kabupaten_lain' || dom === 'luar_lampung') && profil.kabupatenLain?.trim()
          ? profil.kabupatenLain.trim()
          : DOMISILI_LABEL_MAP[dom] || dom || 'tidak diisi';
      failedReasons.push(`Domisili di luar Kota Bandar Lampung (${domNama})`);
    }
  }

  // 2. Umur (minimal 18, maksimal 30, prioritas ≤ 25)
  const umur = hitungUmurTahun(profil.tanggalLahir, nowMs);
  const umurMin = typeof cfg.umurMin === 'number' && cfg.umurMin > 0 ? cfg.umurMin : null;
  const umurMaks = typeof cfg.umurMaks === 'number' && cfg.umurMaks > 0 ? cfg.umurMaks : null;
  const umurPrioritasMaks =
    typeof cfg.umurPrioritasMaks === 'number' && cfg.umurPrioritasMaks > 0 ? cfg.umurPrioritasMaks : 25;

  if (umur === null) {
    failedReasons.push('Tanggal lahir tidak valid');
  } else {
    if (umurMin !== null && umur < umurMin) {
      failedReasons.push(`Umur ${umur} tahun (di bawah minimal ${umurMin} tahun)`);
    }
    if (umurMaks !== null && umur > umurMaks) {
      failedReasons.push(`Umur ${umur} tahun (melebihi maksimal ${umurMaks} tahun)`);
    }
  }

  // 3. Status tempat tinggal (wajib bersama orang tua; rumah milik sendiri masih dipertimbangkan)
  const tinggal = String(profil.statusTinggal || '').trim();
  if (cfg.tahap1WajibTinggalOrtu !== false) {
    if (tinggal === 'rumah_sendiri') {
      considerations.push('Tinggal di rumah milik sendiri (masih dipertimbangkan)');
    } else if (tinggal !== 'orang_tua') {
      const lbl = STATUS_TINGGAL_LABEL_MAP[tinggal] || tinggal || 'tidak diisi';
      failedReasons.push(`Status tempat tinggal: ${lbl} (wajib bersama orang tua / rumah sendiri)`);
    }
  } else if (tinggal === 'rumah_sendiri') {
    considerations.push('Tinggal di rumah milik sendiri');
  }

  // 4. Kepemilikan motor (milik sendiri / bergantian keluarga dipertimbangkan; tidak punya = gugur)
  const cekMotor =
    cfg.tahap1WajibMotor !== false &&
    (params.posisi === 'jaga_antar' || cfg.tahap1WajibMotorSemuaPosisi === true);
  const motor = String(profil.punyaMotor || '').trim();
  if (cekMotor) {
    if (motor === 'pinjam_keluarga') {
      considerations.push('Motor masih bergantian dengan keluarga (masih dipertimbangkan)');
    } else if (motor !== 'milik_sendiri') {
      failedReasons.push('Belum punya motor');
    }
  } else if (motor === 'pinjam_keluarga') {
    considerations.push('Motor masih bergantian dengan keluarga');
  }

  // 5. Catatan pertimbangan (TIDAK menggugurkan)
  if (profil.punyaSimC === 'tidak') {
    considerations.push('Belum punya SIM C (masih dipertimbangkan)');
  } else if (profil.punyaSimC === 'mati') {
    considerations.push('SIM C sudah lewat masa berlaku (masih dipertimbangkan)');
  }

  if (profil.merokok === 'ya_bisa_tahan') {
    considerations.push('Merokok, siap menahan saat jam kerja (dipertimbangkan)');
  } else if (profil.merokok === 'ya_berat') {
    considerations.push('Perokok aktif (dipertimbangkan)');
  }

  if (params.nikAnalysis && params.nikAnalysis.dobMatchesNik === false) {
    considerations.push(
      `Tanggal lahir input berbeda dengan kode NIK (${params.nikAnalysis.nikDobYmd || 'tidak cocok'}) — cek e-KTP asli saat interview`
    );
  }

  const passed = failedReasons.length === 0;
  const prioritasUmur = passed && umur !== null && umur <= umurPrioritasMaks;

  return {
    passed,
    evaluatedAt: nowMs,
    umur,
    prioritasUmur,
    failedReasons,
    considerations,
  };
}

export function evaluateProfileFlags(
  posisi: PosisiRekrutmen,
  profil?: ProfilJawaban | null,
  konfig?: Partial<KonfigRekrutmen>
): { label: string; tone: 'warn' | 'bad' }[] {
  if (!profil) return [];
  const flags: { label: string; tone: 'warn' | 'bad' }[] = [];

  const umur = hitungUmurTahun(profil.tanggalLahir);
  const umurMin = typeof konfig?.umurMin === 'number' && konfig.umurMin > 0 ? konfig.umurMin : null;
  const umurMaks = typeof konfig?.umurMaks === 'number' && konfig.umurMaks > 0 ? konfig.umurMaks : null;
  if (umur !== null) {
    if (umurMin !== null && umur < umurMin) {
      flags.push({ label: `Umur ${umur} tahun (di bawah batas internal ${umurMin} thn)`, tone: 'bad' });
    } else if (umurMaks !== null && umur > umurMaks) {
      flags.push({ label: `Umur ${umur} tahun (di atas batas internal ${umurMaks} thn)`, tone: 'bad' });
    }
  }

  if (profil.pendidikanTerakhir === 'sedang_kuliah') {
    flags.push({ label: 'Masih kuliah aktif (cek kecocokan jadwal shift)', tone: 'warn' });
  }

  if (profil.domisili && profil.domisili !== 'bandar_lampung') {
    const domLabel = DOMISILI_LABEL_MAP[profil.domisili] || profil.domisili;
    if (profil.domisili === 'sekitar_balam') {
      flags.push({ label: 'Domisili pinggiran Bandar Lampung', tone: 'warn' });
    } else {
      flags.push({ label: `Domisili di luar Bandar Lampung (${domLabel})`, tone: 'bad' });
    }
  }

  if (profil.statusTinggal === 'rumah_sendiri') {
    flags.push({ label: 'Tinggal di rumah milik sendiri (dipertimbangkan)', tone: 'warn' });
  } else if (
    profil.statusTinggal === 'kost' ||
    profil.statusTinggal === 'kontrak' ||
    profil.statusTinggal === 'keluarga_lain'
  ) {
    flags.push({
      label: `Status tinggal: ${STATUS_TINGGAL_LABEL_MAP[profil.statusTinggal] || profil.statusTinggal}`,
      tone: 'bad',
    });
  }

  if (profil.punyaKtp === 'tidak') flags.push({ label: 'Belum punya e-KTP asli', tone: 'bad' });
  else if (profil.punyaKtp === 'proses') flags.push({ label: 'KTP masih proses / resi', tone: 'warn' });

  // Merokok masuk pertimbangan (warn), tidak memicu flag merah berat
  if (profil.merokok === 'ya_berat') flags.push({ label: 'Perokok aktif (dipertimbangkan)', tone: 'warn' });
  else if (profil.merokok === 'ya_bisa_tahan') flags.push({ label: 'Merokok, siap tahan saat kerja (dipertimbangkan)', tone: 'warn' });

  if (profil.kerja10Jam === 'keberatan') flags.push({ label: 'Keberatan kerja shift >= 10 jam', tone: 'bad' });
  if (profil.siapWeekendMalam === 'tidak_bisa') flags.push({ label: 'Tidak bisa akhir pekan / shift malam', tone: 'bad' });
  else if (profil.siapWeekendMalam === 'pagi_saja') flags.push({ label: 'Hanya bersedia shift pagi', tone: 'warn' });

  if (posisi === 'jaga_antar') {
    if (profil.punyaMotor === 'tidak_ada') flags.push({ label: 'Belum punya motor untuk antar-jemput', tone: 'bad' });
    else if (profil.punyaMotor === 'pinjam_keluarga') flags.push({ label: 'Motor masih bergantian dengan keluarga (dipertimbangkan)', tone: 'warn' });
    // Belum punya SIM C masih dipertimbangkan (warn)
    if (profil.punyaSimC === 'tidak') flags.push({ label: 'Belum punya SIM C (dipertimbangkan)', tone: 'warn' });
    else if (profil.punyaSimC === 'mati') flags.push({ label: 'SIM C sudah mati (dipertimbangkan)', tone: 'warn' });
    if (profil.siapBawaTv === 'tidak') flags.push({ label: 'Tidak sanggup bawa TV dengan motor', tone: 'bad' });
    else if (profil.siapBawaTv === 'unit_saja') flags.push({ label: 'Kurang nyaman bawa TV', tone: 'warn' });
  } else {
    if (profil.punyaMotor === 'pinjam_keluarga') flags.push({ label: 'Motor bergantian dengan keluarga', tone: 'warn' });
    else if (profil.punyaMotor === 'tidak_ada') flags.push({ label: 'Belum punya motor', tone: 'warn' });
  }

  if (posisi === 'jaga_live') {
    if (profil.aktifMedsos === 'jarang') flags.push({ label: 'Jarang main media sosial', tone: 'bad' });
    else if (profil.aktifMedsos === 'penonton_saja') flags.push({ label: 'Medsos pasif (penonton saja)', tone: 'warn' });
    if (profil.pengalamanKamera === 'grogi') flags.push({ label: 'Masih malu / grogi di depan kamera', tone: 'bad' });
    if (profil.publicSpeaking === 'pendiam') flags.push({ label: 'Public speaking cenderung pendiam', tone: 'bad' });
  }

  if (posisi === 'jaga_servis') {
    if (profil.servisStik === 'belum') flags.push({ label: 'Belum pernah bongkar servis stik', tone: 'bad' });
    if (profil.servisMesin === 'belum') flags.push({ label: 'Belum pernah servis mesin konsol', tone: 'warn' });
    if (profil.alatServis === 'belum') flags.push({ label: 'Belum terbiasa alat servis', tone: 'warn' });
  }

  return flags;
}

export function gradeAnswer(
  q: RuntimeQuestion,
  payload: {
    selectedOptionId?: string | null;
    essayText?: string | null;
    servedAt: number;
    answeredAt: number;
    timedOut: boolean;
    typingMetrics?: JawabanTersimpan['typingMetrics'];
  }
): JawabanTersimpan {
  const durationMs = Math.max(0, payload.answeredAt - payload.servedAt);
  if (q.tipe === 'ESAI') {
    const cleanText = String(payload.essayText || '').trim().slice(0, 1200);
    const out: JawabanTersimpan = {
      questionId: q.id,
      modul: q.modul,
      pertanyaan: q.pertanyaan,
      tipe: q.tipe,
      essayText: cleanText,
      servedAt: payload.servedAt,
      answeredAt: payload.answeredAt,
      durationMs,
      timedOut: payload.timedOut,
      earnedScore: 0,
      maxScore: 0,
    };
    if (payload.typingMetrics) {
      out.typingMetrics = payload.typingMetrics;
    }
    return out;
  }

  const chosen = (q.opsi || []).find((o) => o.id === payload.selectedOptionId) || null;
  const maxScore = Math.max(0, ...(q.opsi || []).map((o) => Number(o.score) || 0));
  const earnedScore = chosen ? Number(chosen.score) || 0 : 0;
  const fatalTriggered = Boolean(chosen?.fatal);

  return {
    questionId: q.id,
    modul: q.modul,
    pertanyaan: q.pertanyaan,
    tipe: q.tipe,
    selectedOptionId: chosen?.id ?? null,
    selectedLabel: chosen?.label ?? null,
    servedAt: payload.servedAt,
    answeredAt: payload.answeredAt,
    durationMs,
    timedOut: payload.timedOut,
    earnedScore,
    maxScore,
    fatalTriggered,
  };
}

export function evaluateExamSession(params: {
  posisi: PosisiRekrutmen;
  mode: ModeTes;
  status: 'COMPLETED' | 'TERMINATED';
  terminatedReason?: string;
  questions: RuntimeQuestion[];
  answers: JawabanTersimpan[];
  violations: EventPelanggaran[];
  profil?: ProfilJawaban | null;
  konfig?: Partial<KonfigRekrutmen>;
  startedAt: number;
  finishedAt: number;
}): SkorHasil {
  const cfg = { ...DEFAULT_KONFIG, ...(params.konfig || {}) };
  const qMap = new Map(params.questions.map((q) => [q.id, q]));
  const ansMap = new Map(params.answers.map((a) => [a.questionId, a]));

  // 1. Hitung 4 Pilar (Lie Scale tidak masuk skor integritas murni, melainkan dihitung terpisah)
  const calcPillar = (modul: ModulSoal): number => {
    const qs = params.questions.filter((q) => q.modul === modul && q.tag !== 'LIE_SCALE' && q.tipe !== 'ESAI');
    if (qs.length === 0) return 100;
    let earned = 0;
    let max = 0;
    for (const q of qs) {
      const qMax = Math.max(0, ...(q.opsi || []).map((o) => Number(o.score) || 0));
      max += qMax;
      const ans = ansMap.get(q.id);
      if (ans) earned += ans.earnedScore;
    }
    return max > 0 ? Math.round((earned / max) * 100) : 0;
  };

  const integritas = calcPillar('INTEGRITAS');
  const psikologiSjt = calcPillar('SJT');
  const ketelitian = calcPillar('KETELITIAN');
  const teknisPs = calcPillar('TEKNIS_PS');

  // 2. Lie Scale (Detektor Pencitraan / Faking Good / Dibantu AI)
  const lieQs = params.questions.filter((q) => q.tag === 'LIE_SCALE');
  let lieScaleHits = 0;
  for (const q of lieQs) {
    const ans = ansMap.get(q.id);
    // Pada Lie Scale (reverse=true), memilih "Setuju" (l2, score=1) atau "Sangat setuju" (l3, score=0) = klaim terlalu sempurna
    if (ans && ans.selectedOptionId && (ans.selectedOptionId === 'l3' || ans.selectedOptionId === 'l2')) {
      lieScaleHits += ans.selectedOptionId === 'l3' ? 1 : 0.5;
    }
  }
  const lieScaleFlag = lieQs.length >= 3 && lieScaleHits >= 2.5;

  // 3. Pasangan Cermin (Consistency Pairs)
  const pairGroups = new Map<string, { a?: RuntimeQuestion; b?: RuntimeQuestion }>();
  for (const q of params.questions) {
    if (q.pairId && (q.tag === 'PAIR_A' || q.tag === 'PAIR_B')) {
      const g = pairGroups.get(q.pairId) || {};
      if (q.tag === 'PAIR_A') g.a = q;
      if (q.tag === 'PAIR_B') g.b = q;
      pairGroups.set(q.pairId, g);
    }
  }
  let consistencyPairsTotal = 0;
  let consistencyPairsMatched = 0;
  pairGroups.forEach((g) => {
    if (!g.a || !g.b) return;
    consistencyPairsTotal += 1;
    const ansA = ansMap.get(g.a.id);
    const ansB = ansMap.get(g.b.id);
    if (ansA?.selectedOptionId && ansB?.selectedOptionId) {
      // Keduanya sudah dinormalisasi ke skor 0..3 (tinggi = jujur, rendah = permisif)
      // Konsisten jika selisih skor <= 1 poin
      if (Math.abs(ansA.earnedScore - ansB.earnedScore) <= 1) {
        consistencyPairsMatched += 1;
      }
    }
  });
  const consistencyScore =
    consistencyPairsTotal > 0 ? Math.round((consistencyPairsMatched / consistencyPairsTotal) * 100) : 100;

  // 4. Fatal Red Flags
  const fatalFlags: string[] = [];
  for (const ans of params.answers) {
    if (ans.fatalTriggered) {
      const shortQ = ans.pertanyaan.length > 72 ? `${ans.pertanyaan.slice(0, 72)}...` : ans.pertanyaan;
      fatalFlags.push(`Jawaban berisiko tinggi (${MODUL_LABEL[ans.modul]}): "${shortQ}" -> memilih "${ans.selectedLabel || '-'}"`);
    }
  }

  // 5. Timing & Typing Forensics
  const timingFlags: string[] = [];
  const nonEssayAnswers = params.answers.filter((a) => a.tipe !== 'ESAI' && a.selectedOptionId);
  const superFastCount = nonEssayAnswers.filter((a) => a.durationMs > 0 && a.durationMs < 1800).length;
  if (nonEssayAnswers.length >= 6 && superFastCount >= Math.max(4, Math.floor(nonEssayAnswers.length * 0.25))) {
    timingFlags.push(`${superFastCount} soal dijawab di bawah 1,8 detik (indikasi asal klik tanpa membaca).`);
  }
  const timedOutCount = params.answers.filter((a) => a.timedOut && !a.selectedOptionId && !a.essayText).length;
  if (timedOutCount >= 5) {
    timingFlags.push(`${timedOutCount} soal habis waktu tanpa jawaban.`);
  }
  for (const ans of params.answers) {
    if (ans.tipe === 'ESAI' && ans.typingMetrics?.suspiciousJump) {
      timingFlags.push(`Terdeteksi lonjakan teks mendadak pada soal esai (maks ${ans.typingMetrics.maxJump} karakter sekaligus).`);
    }
  }

  // 6. Trust Score (0..100)
  let trust = 100;
  for (const v of params.violations) {
    if (v.type === 'TAB_HIDDEN' || v.type === 'WINDOW_BLUR') trust -= v.countedAsStrike ? 20 : 5;
    else if (v.type === 'SOFT_BLUR') trust -= 4;
    else if (v.type === 'VIEWPORT_SPLIT') trust -= 25;
    else if (v.type === 'PAGE_RELOAD') trust -= 15;
    else if (v.type === 'COPY_ATTEMPT' || v.type === 'PASTE_ATTEMPT') trust -= 10;
    else if (v.type === 'DEVTOOLS_OR_SHORTCUT') trust -= 15;
  }
  if (lieScaleFlag) trust -= 18;
  if (consistencyPairsTotal > 0 && consistencyScore < 67) trust -= 15;
  if (timingFlags.length > 0) trust -= Math.min(20, timingFlags.length * 8);
  if (params.status === 'TERMINATED') trust = Math.min(trust, 35);
  const trustScore = Math.max(0, Math.min(100, Math.round(trust)));

  // 7. Total Gabungan Terbobot
  const sumBobot = Math.max(1, cfg.bobotIntegritas + cfg.bobotSjt + cfg.bobotKetelitian + cfg.bobotTeknis);
  const totalGabungan = Math.round(
    (integritas * cfg.bobotIntegritas +
      psikologiSjt * cfg.bobotSjt +
      ketelitian * cfg.bobotKetelitian +
      teknisPs * cfg.bobotTeknis) /
      sumBobot
  );

  // 8. Evaluasi Profil Posisi
  const profileFlags = evaluateProfileFlags(params.posisi, params.profil, cfg);
  const badProfileCount = profileFlags.filter((f) => f.tone === 'bad').length;

  // 9. Hard Gate Rekomendasi (Sistem Gugur Integritas & Keamanan)
  let recommendation: RekomendasiKandidat = 'RECOMMEND';
  let recommendationReason = 'Integritas kuat, pengerjaan bersih, dan kemampuan dasar siap lanjut interview di toko.';

  if (params.status === 'TERMINATED') {
    recommendation = 'REJECT';
    recommendationReason = `Ujian dihentikan otomatis oleh sistem (${params.terminatedReason || 'melewati batas pelanggaran layar'}).`;
  } else if (fatalFlags.length > 0) {
    recommendation = 'REJECT';
    recommendationReason = `Memilih ${fatalFlags.length} jawaban berisiko tinggi (fatal red-flag) terkait kejujuran uang/SOP toko.`;
  } else if (integritas < 70) {
    recommendation = 'REJECT';
    recommendationReason = `Skor Integritas terlalu rendah (${integritas}/100). Tidak memenuhi standar keamanan kasir & aset URBAN.`;
  } else if (trustScore < 60) {
    recommendation = 'REJECT';
    recommendationReason = `Indeks kepercayaan pengerjaan rendah (${trustScore}%), terlalu banyak anomali atau perpindahan layar.`;
  } else if (lieScaleFlag && consistencyScore < 67) {
    recommendation = 'REJECT';
    recommendationReason = 'Terindikasi kuat memanipulasi jawaban psikotes (pencitraan berlebihan & jawaban saling bertentangan).';
  } else if (badProfileCount > 0 || integritas < 80 || trustScore < 80 || totalGabungan < 72 || ketelitian < 60 || teknisPs < 55) {
    recommendation = 'REVIEW';
    const reasons: string[] = [];
    if (badProfileCount > 0) reasons.push(`${badProfileCount} syarat posisi belum terpenuhi`);
    if (lieScaleFlag) reasons.push('indikasi pencitraan (Lie Scale)');
    if (trustScore < 80) reasons.push(`trust score ${trustScore}%`);
    if (ketelitian < 60) reasons.push(`ketelitian kasir ${ketelitian}`);
    if (teknisPs < 55) reasons.push(`pengetahuan PS ${teknisPs}`);
    if (integritas < 80) reasons.push(`integritas ${integritas}`);
    recommendationReason =
      reasons.length > 0
        ? `Perlu dicek ulang saat interview (${reasons.join(', ')}). Disarankan jalankan Tes Ulang 5 Menit di toko.`
        : 'Integritas cukup baik, tetapi kemampuan teknis/ketelitian perlu dicek langsung saat interview di toko.';
  }

  const answeredCount = params.answers.filter((a) => Boolean(a.selectedOptionId || (a.essayText && a.essayText.trim()))).length;
  const totalDurationSec = Math.max(1, Math.round((params.finishedAt - params.startedAt) / 1000));

  // Keep reference to qMap used for sanity
  void qMap;

  return {
    integritas,
    psikologiSjt,
    ketelitian,
    teknisPs,
    totalGabungan,
    trustScore,
    lieScaleHits: Math.round(lieScaleHits * 10) / 10,
    lieScaleFlag,
    consistencyPairsTotal,
    consistencyPairsMatched,
    consistencyScore,
    fatalFlags,
    profileFlags,
    timingFlags,
    answeredCount,
    totalQuestions: params.questions.length,
    totalDurationSec,
    recommendation,
    recommendationReason,
  };
}

/**
 * Ringkasan aman untuk layar hasil akhir pelamar (sesuai permintaan "hasil di akhir").
 * Sengaja TIDAK membuka kunci jawaban, skor Lie Scale, Consistency Pairs, ataupun red-flag internal.
 */
export function buildCandidateSummary(params: {
  nama: string;
  posisi: PosisiRekrutmen;
  mode: ModeTes;
  status: 'COMPLETED' | 'TERMINATED';
  terminatedReason?: string;
  scores: SkorHasil;
  profil?: ProfilJawaban | null;
  tampilkanSkor: boolean;
}): RingkasanUntukPelamar {
  const kelayakanRingkas: { label: string; nilai: string }[] = [];
  if (params.profil?.domisili) {
    const baseDom = DOMISILI_LABEL_MAP[params.profil.domisili] || params.profil.domisili;
    const areaDetail = [params.profil.kecamatan, params.profil.kelurahan].filter(Boolean).join(', ');
    const domLabel = areaDetail ? `${baseDom} (${areaDetail})` : baseDom;
    kelayakanRingkas.push({ label: 'Domisili', nilai: domLabel });
  }
  if (params.profil?.kerja10Jam) {
    kelayakanRingkas.push({
      label: 'Kesiapan shift >= 10 jam',
      nilai: params.profil.kerja10Jam === 'keberatan' ? 'Keberatan' : 'Siap',
    });
  }
  if (params.posisi === 'jaga_antar' && params.profil?.punyaMotor) {
    kelayakanRingkas.push({
      label: 'Motor & SIM C',
      nilai: `${params.profil.punyaMotor === 'milik_sendiri' ? 'Motor sendiri' : params.profil.punyaMotor === 'pinjam_keluarga' ? 'Motor keluarga' : 'Belum ada'} · ${params.profil.punyaSimC === 'aktif' ? 'SIM C aktif' : 'Belum aktif'}`,
    });
  }
  if (params.posisi === 'jaga_live' && params.profil?.pengalamanKamera) {
    kelayakanRingkas.push({
      label: 'Kesiapan Live',
      nilai:
        params.profil.pengalamanKamera === 'pernah_live'
          ? 'Berpengalaman host live'
          : params.profil.pengalamanKamera === 'bikin_konten'
          ? 'Terbiasa depan kamera'
          : params.profil.pengalamanKamera === 'baru_coba'
          ? 'Siap belajar depan kamera'
          : 'Masih perlu adaptasi kamera',
    });
  }
  if (params.posisi === 'jaga_servis' && params.profil?.servisStik) {
    kelayakanRingkas.push({
      label: 'Pengalaman Servis',
      nilai:
        params.profil.servisStik === 'mahir_solder'
          ? 'Mahir bongkar & solder'
          : params.profil.servisStik === 'bongkar_ringan'
          ? 'Bongkar & ganti komponen ringan'
          : 'Tahap dasar',
    });
  }

  const kesesuaianUmum = Math.round(
    (params.scores.teknisPs + params.scores.ketelitian + params.scores.psikologiSjt) / 3
  );

  const pesanPenutup =
    params.status === 'TERMINATED'
      ? `Ujian dihentikan otomatis karena sistem mendeteksi pelanggaran aturan layar (${params.terminatedReason || 'keluar dari halaman ujian'}). Jawaban yang sudah masuk tetap tercatat untuk ditinjau tim URBAN Gaming Lampung.`
      : `Terima kasih, ${params.nama}. Jawaban dan hasil tesmu sudah langsung masuk ke tim URBAN Gaming Lampung. Kalau cocok dengan kebutuhan kami, kamu akan dihubungi lewat WhatsApp untuk jadwal ngobrol langsung di toko.`;

  const summary: RingkasanUntukPelamar = {
    nama: params.nama,
    posisiLabel: POSISI_LABEL[params.posisi],
    mode: params.mode,
    status: params.status,
    answeredCount: params.scores.answeredCount,
    totalQuestions: params.scores.totalQuestions,
    totalDurationSec: params.scores.totalDurationSec,
    tampilkanSkor: params.tampilkanSkor,
    kelayakanRingkas,
    pesanPenutup,
  };
  if (params.terminatedReason) {
    summary.terminatedReason = params.terminatedReason;
  }
  if (params.tampilkanSkor) {
    summary.skorRingkas = {
      penalaranKonsolGame: params.scores.teknisPs,
      ketelitianKasir: params.scores.ketelitian,
      penalaranSituasi: params.scores.psikologiSjt,
      kesesuaianUmum,
    };
  }
  return summary;
}
