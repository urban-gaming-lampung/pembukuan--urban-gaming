/**
 * TIPE & KONSTANTA REKRUTMEN — URBAN Gaming Lampung.
 * Dipakai bersama oleh Dashboard Owner (Lainnya › Rekrutmen) dan Portal Ujian Pelamar (?tes=TOKEN).
 */

export type PosisiRekrutmen = "jaga_antar" | "jaga_live" | "jaga_servis";

export type ModeTes = "REMOTE" | "ONSITE";

export type KebijakanStrike = "KETAT" | "STANDAR";

export type StatusSesi =
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "TERMINATED"
  | "ABANDONED"
  | "EXPIRED"
  | "REVOKED";

export type RekomendasiKandidat = "RECOMMEND" | "REVIEW" | "REJECT";

export type KeputusanOwner = "BELUM" | "INTERVIEW" | "TES_TOKO" | "DITERIMA" | "DITOLAK";

export type ModeInterview = "DARING" | "TOKO";

export interface JadwalInterview {
  mode: ModeInterview;
  /** Format YYYY-MM-DD */
  tanggal?: string;
  /** Format HH:MM (24 jam WIB) */
  jam?: string;
  /** Khusus DARING: mis. "Video Call WhatsApp", "Google Meet", atau link meeting */
  mediaDaring?: string;
}

/** Jadwal datang ke toko untuk tanda tangan kontrak kerja (keputusan Diterima Kerja). */
export interface JadwalKontrak {
  /** Format YYYY-MM-DD */
  tanggal?: string;
  /** Format HH:MM (24 jam WIB) */
  jam?: string;
}

export type ModulSoal =
  | "INTEGRITAS"
  | "SJT"
  | "KETELITIAN"
  | "TEKNIS_PS"
  | "ESAI";

export type TipeSoal = "LIKERT" | "MCQ" | "SJT" | "ESAI";

export interface OpsiSoal {
  id: string;
  label: string;
  /** Untuk MCQ/LIKERT/SJT (hanya disimpan di server / bank soal owner, TIDAK dikirim ke pelamar). */
  score?: number;
  fatal?: boolean;
}

export interface BankSoalItem {
  id: string;
  modul: ModulSoal;
  tipe: TipeSoal;
  pertanyaan: string;
  /** Kosong / undefined = berlaku untuk semua posisi. */
  posisi?: PosisiRekrutmen[];
  opsi?: OpsiSoal[];
  /** Indeks jawaban benar (khusus MCQ). */
  correctIndex?: number;
  /** Durasi batas jawab dalam detik. */
  durationSec: number;
  aktif: boolean;
  /** Penanda khusus psikometri di Modul Integritas. */
  tag?: "NORMAL" | "LIE_SCALE" | "PAIR_A" | "PAIR_B";
  /** ID pasangan cermin (khusus PAIR_A & PAIR_B). */
  pairId?: string;
  /** true = pernyataan negatif (setuju = skor rendah). */
  reverse?: boolean;
  /** Indeks opsi yang langsung memicu Fatal Red-Flag (mis. setuju ambil uang kas). */
  fatalIndexes?: number[];
  /** Penjelasan singkat untuk owner (tidak ditampilkan ke pelamar). */
  catatanOwner?: string;
  updatedAt?: number;
}

export interface SoalUntukPelamar {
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
  serverNow?: number;
}

export interface ProfilFieldDef {
  key: string;
  label: string;
  tipe: "select" | "text" | "date";
  wajib: boolean;
  placeholder?: string;
  hint?: string;
  posisi?: PosisiRekrutmen[];
  opsi?: { value: string; label: string; tone?: "ok" | "warn" | "bad" }[];
}

export interface ProfilJawaban {
  tanggalLahir?: string;
  pendidikanTerakhir?: string;
  domisili: string;
  kecamatan: string;
  punyaKtp: string;
  merokok: string;
  kerja10Jam: string;
  siapWeekendMalam: string;
  // Khusus jaga_antar
  punyaMotor?: string;
  punyaSimC?: string;
  pahamJalan?: string;
  siapBawaTv?: string;
  // Khusus jaga_live
  aktifMedsos?: string;
  pengalamanKamera?: string;
  publicSpeaking?: string;
  akunMedsos?: string;
  // Khusus jaga_servis
  servisStik?: string;
  servisMesin?: string;
  pengalamanHen?: string;
  alatServis?: string;
  catatanTambahan?: string;
}

export interface EventPelanggaran {
  type:
    | "TAB_HIDDEN"
    | "WINDOW_BLUR"
    | "SOFT_BLUR"
    | "VIEWPORT_SPLIT"
    | "COPY_ATTEMPT"
    | "PASTE_ATTEMPT"
    | "PAGE_RELOAD"
    | "DEVTOOLS_OR_SHORTCUT";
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
  profileFlags: { label: string; tone: "warn" | "bad" }[];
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
  status: "COMPLETED" | "TERMINATED";
  terminatedReason?: string;
  answeredCount: number;
  totalQuestions: number;
  totalDurationSec: number;
  tampilkanSkor: boolean;
  /** Hanya ditampilkan jika tampilkanSkor = true; TIDAK membocorkan Lie Scale / Red Flag / kunci jawaban. */
  skorRingkas?: {
    penalaranKonsolGame: number;
    ketelitianKasir: number;
    penalaranSituasi: number;
    kesesuaianUmum: number;
  };
  kelayakanRingkas: { label: string; nilai: string }[];
  pesanPenutup: string;
}

export interface SesiRekrutmen {
  id: string;
  tokenMask: string;
  /** Hanya tersimpan untuk undangan PENDING agar Owner bisa salin/kirim ulang ke WA. Dihapus saat mulai/selesai. */
  inviteToken?: string | null;
  nama: string;
  wa: string;
  waLast4: string;
  posisi: PosisiRekrutmen;
  mode: ModeTes;
  status: StatusSesi;
  createdAt: number;
  createdBy: string;
  expiresAt: number;
  startedAt?: number | null;
  lastActivityAt?: number | null;
  completedAt?: number | null;
  terminatedAt?: number | null;
  abandonedAt?: number | null;
  terminatedReason?: string | null;
  currentIndex?: number;
  totalQuestions?: number;
  strikeCount?: number;
  maxStrikes?: number;
  kebijakanStrike?: KebijakanStrike;
  wajibSelfie?: boolean;
  hasSelfie?: boolean;
  selfieDeletedAt?: number | null;
  gpsCheck?: {
    lat: number;
    lng: number;
    accuracy: number;
    distanceMeters: number;
    matched: boolean;
  } | null;
  deviceInfo?: {
    userAgent: string;
    platform?: string;
    screen?: string;
    isIos?: boolean;
    isAndroid?: boolean;
  } | null;
  profil?: ProfilJawaban | null;
  answers?: JawabanTersimpan[];
  violations?: EventPelanggaran[];
  scores?: SkorHasil | null;
  candidateSummary?: RingkasanUntukPelamar | null;
  ownerReviewed?: boolean;
  ownerDecision?: KeputusanOwner;
  ownerNotes?: string;
  interviewSchedule?: JadwalInterview | null;
  /** Jadwal tanda tangan kontrak di toko (keputusan Diterima Kerja). */
  jadwalKontrak?: JadwalKontrak | null;
  /** Waktu kontrak kerja ditandatangani; kosong = belum. */
  kontrakDitandatanganiAt?: number | null;
  linkedAccountEmail?: string | null;
  parentSessionId?: string | null;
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
  /** Batas umur internal rahasia (hanya untuk penanda di dashboard Owner, TIDAK tampil ke pelamar). */
  umurMin?: number | null;
  umurMaks?: number | null;
  updatedAt?: number;
}

export const DEFAULT_KONFIG_REKRUTMEN: KonfigRekrutmen = {
  kebijakanStrike: "STANDAR",
  wajibSelfie: true,
  masaBerlakuJam: 24,
  tampilkanSkorPelamar: true,
  bobotIntegritas: 40,
  bobotSjt: 20,
  bobotKetelitian: 20,
  bobotTeknis: 20,
  retensiFotoHari: 30,
  umurMin: null,
  umurMaks: null,
};

export const POSISI_LIST: {
  key: PosisiRekrutmen;
  label: string;
  pendek: string;
  deskripsi: string;
  fokus: string;
}[] = [
  {
    key: "jaga_antar",
    label: "Jaga Toko PS + Antar Jemput PS",
    pendek: "Jaga + Antar",
    deskripsi: "Jaga rental, kasir harian, dan antar jemput unit sewa PS/TV area Bandar Lampung.",
    fokus: "Penalaran konsol & game, ketelitian kasir, motor, SIM C, KTP, domisili Bandar Lampung.",
  },
  {
    key: "jaga_live",
    label: "Jaga Toko PS + Host Live",
    pendek: "Jaga + Live",
    deskripsi: "Jaga rental, kasir harian, sekaligus tampil live & buat konten medsos URBAN Gaming.",
    fokus: "Penalaran konsol & game, ketelitian kasir, aktif medsos, percaya diri & public speaking.",
  },
  {
    key: "jaga_servis",
    label: "Jaga Toko PS + Servis",
    pendek: "Jaga + Servis",
    deskripsi: "Jaga rental, kasir harian, plus penanganan servis stik, pasta, HEN, dan mesin PS.",
    fokus: "Penalaran konsol & game, ketelitian kasir, pengalaman servis stik/mesin & alat servis.",
  },
];

export const POSISI_MAP: Record<PosisiRekrutmen, (typeof POSISI_LIST)[number]> = {
  jaga_antar: POSISI_LIST[0],
  jaga_live: POSISI_LIST[1],
  jaga_servis: POSISI_LIST[2],
};

export const MODUL_LABEL: Record<ModulSoal, string> = {
  INTEGRITAS: "Kejujuran & Sikap Kerja",
  SJT: "Situasi Jaga Toko",
  KETELITIAN: "Ketelitian Kasir",
  TEKNIS_PS: "Penalaran Konsol & Game",
  ESAI: "Jawaban Singkat",
};

/**
 * Daftar pertanyaan profil & kelayakan posisi (diisi pelamar di tahap pra-ujian).
 * Bahasa dibuat santai, jelas, dan langsung ke poin seperti obrolan rekrutmen toko.
 */
export const PROFIL_FIELDS: ProfilFieldDef[] = [
  {
    key: "tanggalLahir",
    label: "Tanggal lahir (sesuai KTP)",
    tipe: "date",
    wajib: true,
  },
  {
    key: "pendidikanTerakhir",
    label: "Pendidikan terakhir",
    tipe: "select",
    wajib: true,
    opsi: [
      { value: "smp", label: "SMP / Sederajat", tone: "ok" },
      { value: "sma_smk", label: "SMA / SMK / MA / Sederajat", tone: "ok" },
      { value: "d3", label: "D1 / D2 / D3", tone: "ok" },
      { value: "s1", label: "S1 / D4 / Lebih tinggi", tone: "ok" },
      { value: "sedang_kuliah", label: "Masih kuliah aktif", tone: "warn" },
      { value: "lainnya", label: "Lainnya", tone: "ok" },
    ],
  },
  {
    key: "domisili",
    label: "Saat ini tinggal di mana?",
    tipe: "select",
    wajib: true,
    hint: "Penempatan toko ada di Jl. Purnawirawan Raya, Gn. Terang, Bandar Lampung.",
    opsi: [
      { value: "bandar_lampung", label: "Bandar Lampung", tone: "ok" },
      { value: "sekitar_balam", label: "Sekitar Bandar Lampung (Pesawaran / Lampung Selatan, <30 menit)", tone: "warn" },
      { value: "luar_kota", label: "Di luar Bandar Lampung", tone: "bad" },
    ],
  },
  {
    key: "kecamatan",
    label: "Kecamatan / area tempat tinggal sekarang",
    tipe: "text",
    wajib: true,
    placeholder: "Contoh: Kemiling, Langkapura, Kedaton, Rajabasa",
  },
  {
    key: "punyaKtp",
    label: "Apakah punya e-KTP asli?",
    tipe: "select",
    wajib: true,
    opsi: [
      { value: "ya", label: "Ya, ada e-KTP asli", tone: "ok" },
      { value: "proses", label: "Masih proses / pakai resi atau KIA", tone: "warn" },
      { value: "tidak", label: "Belum punya KTP", tone: "bad" },
    ],
  },
  {
    key: "merokok",
    label: "Apakah kamu merokok?",
    tipe: "select",
    wajib: true,
    opsi: [
      { value: "tidak", label: "Tidak merokok", tone: "ok" },
      { value: "ya_bisa_tahan", label: "Merokok, tapi siap tidak merokok di area toko & saat jam kerja", tone: "warn" },
      { value: "ya_berat", label: "Perokok aktif, agak sulit kalau harus menahan lama", tone: "bad" },
    ],
  },
  {
    key: "kerja10Jam",
    label: "Apakah bersedia kerja shift 10 jam atau lebih bila toko sedang ramai?",
    tipe: "select",
    wajib: true,
    opsi: [
      { value: "siap", label: "Siap, tidak masalah", tone: "ok" },
      { value: "terjadwal", label: "Bisa, asalkan jadwal shift jelas", tone: "ok" },
      { value: "keberatan", label: "Keberatan kalau lebih dari 8 jam", tone: "bad" },
    ],
  },
  {
    key: "siapWeekendMalam",
    label: "Siap masuk di hari Sabtu, Minggu, dan jadwal shift sore/malam?",
    tipe: "select",
    wajib: true,
    opsi: [
      { value: "siap_penuh", label: "Siap penuh (pagi, sore/malam, & akhir pekan)", tone: "ok" },
      { value: "pagi_saja", label: "Hanya bisa shift pagi/siang saja", tone: "warn" },
      { value: "tidak_bisa", label: "Tidak bisa masuk akhir pekan atau malam", tone: "bad" },
    ],
  },
  // --- Khusus Jaga Toko + Antar Jemput ---
  {
    key: "punyaMotor",
    label: "Apakah punya motor pribadi yang siap dipakai antar jemput PS?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_antar"],
    opsi: [
      { value: "milik_sendiri", label: "Ya, motor milik sendiri & kondisi sehat", tone: "ok" },
      { value: "pinjam_keluarga", label: "Ada, tapi masih bergantian dengan keluarga", tone: "warn" },
      { value: "tidak_ada", label: "Belum punya motor", tone: "bad" },
    ],
  },
  {
    key: "punyaSimC",
    label: "Apakah punya SIM C yang masih aktif?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_antar"],
    opsi: [
      { value: "aktif", label: "Ya, SIM C aktif", tone: "ok" },
      { value: "mati", label: "Punya tapi sudah lewat masa berlaku", tone: "warn" },
      { value: "tidak", label: "Belum punya SIM C", tone: "bad" },
    ],
  },
  {
    key: "pahamJalan",
    label: "Seberapa hafal jalan di Bandar Lampung?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_antar"],
    opsi: [
      { value: "hafal", label: "Hafal banyak area & lancar baca Google Maps", tone: "ok" },
      { value: "maps", label: "Belum semua hafal, tapi lancar pakai Google Maps", tone: "ok" },
      { value: "kurang", label: "Kurang hafal jalan dan jarang pakai Maps", tone: "warn" },
    ],
  },
  {
    key: "siapBawaTv",
    label: "Siap mengantar paket PS + TV 32 inch pakai motor dengan hati-hati?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_antar"],
    opsi: [
      { value: "siap", label: "Siap dan bisa membawa barang elektronik dengan aman", tone: "ok" },
      { value: "unit_saja", label: "Lebih nyaman bawa unit PS saja tanpa TV", tone: "warn" },
      { value: "tidak", label: "Tidak sanggup membawa TV dengan motor", tone: "bad" },
    ],
  },
  // --- Khusus Jaga Toko + Host Live ---
  {
    key: "aktifMedsos",
    label: "Seberapa aktif kamu di media sosial (TikTok, Instagram, Shopee, FB)?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_live"],
    opsi: [
      { value: "sangat_aktif", label: "Sangat aktif, terbiasa bikin video/story dan paham tren", tone: "ok" },
      { value: "cukup_aktif", label: "Aktif posting sesekali dan suka ikut tren game", tone: "ok" },
      { value: "penonton_saja", label: "Lebih sering cuma nonton dan scroll saja", tone: "warn" },
      { value: "jarang", label: "Jarang main media sosial", tone: "bad" },
    ],
  },
  {
    key: "pengalamanKamera",
    label: "Pengalaman tampil di depan kamera atau jadi host live",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_live"],
    opsi: [
      { value: "pernah_live", label: "Sudah pernah jadi host live jualan / live gaming", tone: "ok" },
      { value: "bikin_konten", label: "Belum pernah live, tapi terbiasa ngomong depan kamera", tone: "ok" },
      { value: "baru_coba", label: "Belum pernah, tapi percaya diri kalau dilatih", tone: "warn" },
      { value: "grogi", label: "Masih malu atau kaku di depan kamera", tone: "bad" },
    ],
  },
  {
    key: "publicSpeaking",
    label: "Bagaimana kemampuan bicaramu (public speaking) saat ngobrol dengan orang baru?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_live"],
    opsi: [
      { value: "lancar_spontan", label: "Lancar, santai, spontan, dan mudah mencairkan suasana", tone: "ok" },
      { value: "lancar_panduan", label: "Cukup lancar kalau sudah tahu poin yang dibahas", tone: "ok" },
      { value: "pendiam", label: "Cenderung pendiam dan bingung cari bahan obrolan", tone: "bad" },
    ],
  },
  {
    key: "akunMedsos",
    label: "Username TikTok / Instagram kamu (opsional)",
    tipe: "text",
    wajib: false,
    posisi: ["jaga_live"],
    placeholder: "Contoh: @namaakun (tidak wajib, untuk lihat gaya bicaramu)",
  },
  // --- Khusus Jaga Toko + Servis ---
  {
    key: "servisStik",
    label: "Sejauh mana kemampuanmu memperbaiki stik PS3 / PS4 / PS5?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_servis"],
    opsi: [
      { value: "mahir_solder", label: "Bisa bongkar total, ganti analog pakai solder, karet, fleksibel, dan cek PCB", tone: "ok" },
      { value: "bongkar_ringan", label: "Bisa bongkar, bersihkan, ganti karet/tombol/fleksibel (belum solder)", tone: "ok" },
      { value: "dasar", label: "Baru bisa cek kerusakan dan reset dasar saja", tone: "warn" },
      { value: "belum", label: "Belum pernah bongkar stik", tone: "bad" },
    ],
  },
  {
    key: "servisMesin",
    label: "Sejauh mana pengalamanmu soal servis mesin konsol (PS3 / PS4 / PS5)?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_servis"],
    opsi: [
      { value: "mahir_mesin", label: "Bisa bongkar mesin, ganti pasta termal, cek PSU/port HDMI/IC dasar", tone: "ok" },
      { value: "pasta_bersih", label: "Bisa bongkar ringan, bersihkan debu, dan ganti pasta termal", tone: "ok" },
      { value: "software_saja", label: "Baru pernah pegang isi game / software saja", tone: "warn" },
      { value: "belum", label: "Belum pernah bongkar mesin PS", tone: "bad" },
    ],
  },
  {
    key: "pengalamanHen",
    label: "Paham soal HEN / GoldHEN / CFW dan isi game PS3 / PS4?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_servis"],
    opsi: [
      { value: "terbiasa", label: "Sudah terbiasa pasang, aktifkan, dan atasi kendala HEN/CFW", tone: "ok" },
      { value: "paham_alur", label: "Pernah coba atau paham alurnya", tone: "ok" },
      { value: "belum", label: "Belum pernah, tapi siap belajar cepat", tone: "warn" },
    ],
  },
  {
    key: "alatServis",
    label: "Terbiasa menggunakan alat servis (obeng Torx T8/T9, solder, multitester)?",
    tipe: "select",
    wajib: true,
    posisi: ["jaga_servis"],
    opsi: [
      { value: "lengkap", label: "Terbiasa pakai obeng khusus, solder, dan multitester", tone: "ok" },
      { value: "obeng_saja", label: "Terbiasa bongkar pasang pakai obeng saja", tone: "ok" },
      { value: "belum", label: "Belum terbiasa memegang alat servis", tone: "warn" },
    ],
  },
];

export function profilFieldsForPosisi(posisi: PosisiRekrutmen): ProfilFieldDef[] {
  return PROFIL_FIELDS.filter((f) => !f.posisi || f.posisi.includes(posisi));
}

export function hitungUmurTahun(ymd?: string | null): number | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const now = new Date();
  let age = now.getFullYear() - y;
  const curM = now.getMonth() + 1;
  const curD = now.getDate();
  if (curM < m || (curM === m && curD < d)) age -= 1;
  return age >= 0 && age <= 100 ? age : null;
}

export function formatTanggalLahirDenganUmur(ymd?: string | null): string {
  if (!ymd) return "—";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return ymd;
  const tgl = dt.toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" });
  const umur = hitungUmurTahun(ymd);
  return umur !== null ? `${tgl} (${umur} tahun)` : tgl;
}

export function labelJawabanProfil(key: string, value: string | undefined): string {
  if (!value) return "—";
  if (key === "tanggalLahir") return formatTanggalLahirDenganUmur(value);
  const def = PROFIL_FIELDS.find((f) => f.key === key);
  if (!def || def.tipe === "text" || def.tipe === "date") return value;
  return def.opsi?.find((o) => o.value === value)?.label ?? value;
}

export function toneJawabanProfil(key: string, value: string | undefined): "ok" | "warn" | "bad" {
  if (!value) return "warn";
  const def = PROFIL_FIELDS.find((f) => f.key === key);
  return def?.opsi?.find((o) => o.value === value)?.tone ?? "ok";
}

/**
 * Membangun URL publik ujian pelamar berbasis query string (?tes=TOKEN)
 * agar 100% kompatibel dengan Vercel maupun GitHub Pages (/pembukuan--urban-gaming/).
 */
export function buildExamUrl(token: string): string {
  if (typeof window === "undefined") {
    return `https://urban-gaming-lampung.github.io/pembukuan--urban-gaming/?tes=${encodeURIComponent(token)}`;
  }
  const base = `${window.location.origin}${window.location.pathname}`;
  return `${base}?tes=${encodeURIComponent(token)}`;
}

/** Template pesan chat undangan tes (humanis, sopan, jelas, siap tempel ke WA/DM/SMS). */
export function buildInviteWaMessage(params: {
  nama: string;
  posisi: PosisiRekrutmen;
  mode: ModeTes;
  token: string;
  expiresAt: number;
  wajibSelfie: boolean;
}): string {
  const pos = POSISI_MAP[params.posisi];
  const url = buildExamUrl(params.token);
  const batas = new Date(params.expiresAt).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
  const introTahap =
    params.mode === "ONSITE"
      ? `Selamat ya, kamu lolos ke tahap *tes verifikasi di toko* untuk posisi *${pos.label}* di *URBAN Gaming Lampung*.`
      : `Kabar baik, lamaran kamu untuk posisi *${pos.label}* di *URBAN Gaming Lampung* dinyatakan *lolos ke tahap selanjutnya*.`;
  const ajakanUjian =
    params.mode === "ONSITE"
      ? `Silakan kerjakan ujian verifikasi singkat (±5 menit, wajib GPS aktif di lokasi toko) lewat link khusus di bawah ini:`
      : `Tahap berikutnya adalah mengerjakan ujian seleksi online (±20–25 menit langsung dari HP). Silakan mulai ujian lewat link khusus kamu di bawah ini (1 link hanya untuk 1 orang & 1 kali pengerjaan):`;

  return [
    `Halo ${params.nama},`,
    ``,
    introTahap,
    ``,
    ajakanUjian,
    url,
    ``,
    `Sebelum mulai, perhatikan beberapa hal ini ya:`,
    `- Masukkan 4 angka terakhir nomor WhatsApp kamu saat membuka link untuk verifikasi.`,
    `- Buka link lewat *Google Chrome* (Android) atau *Safari* (iPhone), jangan dari browser bawaan WA.`,
    `- Aktifkan mode *Jangan Ganggu (Do Not Disturb)* supaya telepon atau chat tidak mengganggu saat ujian berjalan.`,
    `- Kerjakan sendiri, fokus sampai selesai, dan jangan keluar dari halaman ujian.`,
    params.wajibSelfie ? `- Siapkan kamera depan HP untuk 1 kali foto selfie verifikasi di awal.` : null,
    `- Link aktif sampai *${batas} WIB*.`,
    ``,
    `Kalau ada kendala saat membuka link, langsung balas pesan ini ya. Semangat dan semoga lancar!`,
  ]
    .filter((line) => line !== null)
    .join("\n");
}

const ALAMAT_TOKO_URBAN =
  "URBAN Gaming Lampung, Jl. Purnawirawan Raya No.114, Gn. Terang, Langkapura, Bandar Lampung";

/** Link Google Maps toko (profil bisnis). Dipakai di semua pesan yang meminta pelamar datang ke toko. */
export const LINK_MAPS_URBAN = "https://g.page/r/CZLzxWSsiz-AEAE";

/** true bila tanggal (dan jam, bila diisi) jadwal sudah lewat dari sekarang. */
export function jadwalSudahLewat(tanggal?: string | null, jam?: string | null): boolean {
  if (!tanggal || !/^\d{4}-\d{2}-\d{2}$/.test(tanggal)) return false;
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  const hariIni = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (tanggal !== hariIni) return tanggal < hariIni;
  if (!jam || !/^\d{1,2}:\d{2}$/.test(jam)) return false;
  const [h, m] = jam.split(":").map(Number);
  return h * 60 + m < now.getHours() * 60 + now.getMinutes();
}

/** Baris detail jadwal datang ke toko (tanggal, jam, alamat, Maps) untuk pesan WA. */
function barisJadwalToko(tglText: string | null, jamText: string | null): string[] {
  const out: string[] = [];
  if (tglText) out.push(`Hari/Tanggal: *${tglText}*`);
  if (jamText) out.push(`Waktu: *${jamText}*`);
  out.push(`Lokasi: ${ALAMAT_TOKO_URBAN}`);
  out.push(`Google Maps: ${LINK_MAPS_URBAN}`);
  return out;
}

export function formatHariTanggalIndo(ymd?: string | null): string | null {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const [y, m, d] = ymd.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  if (isNaN(dt.getTime())) return null;
  return dt.toLocaleDateString("id-ID", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export function formatJamWib(hhmm?: string | null): string | null {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm.trim())) return null;
  const [hRaw, mRaw] = hhmm.trim().split(":");
  const h = Number(hRaw);
  const m = Number(mRaw);
  if (!Number.isInteger(h) || !Number.isInteger(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
  return `${String(h).padStart(2, "0")}.${String(m).padStart(2, "0")} WIB`;
}

export const DECISION_WA_META: Record<
  KeputusanOwner,
  { label: string; buttonLabel: string; tone: "positive" | "warning" | "negative" | "tint" | "neutral" }
> = {
  BELUM: { label: "Belum diputuskan", buttonLabel: "Chat WhatsApp", tone: "neutral" },
  INTERVIEW: { label: "Undang Interview", buttonLabel: "Chat WA · Undang Interview", tone: "tint" },
  TES_TOKO: { label: "Tes Ulang Toko", buttonLabel: "Chat WA · Tes Ulang Toko", tone: "warning" },
  DITERIMA: { label: "Diterima Kerja", buttonLabel: "Chat WA · Undang TTD Kontrak", tone: "positive" },
  DITOLAK: { label: "Ditolak", buttonLabel: "Chat WA · Info Hasil", tone: "negative" },
};

/**
 * Template pesan WhatsApp otomatis mengikuti Keputusan Owner & jadwal interview di Detail Rapor.
 * Bahasa humanis, sopan, langsung bisa dikirim, dan TIDAK membocorkan catatan pribadi,
 * batas umur internal, Lie Scale, maupun red-flag psikometri.
 */
export function buildDecisionWaMessage(params: {
  nama: string;
  posisi: PosisiRekrutmen;
  decision: KeputusanOwner;
  sessionStatus?: StatusSesi;
  interviewSchedule?: JadwalInterview | null;
  /** Khusus DITERIMA: jadwal datang tanda tangan kontrak. */
  jadwalKontrak?: JadwalKontrak | null;
  /** Khusus DITERIMA: kontrak sudah ditandatangani (pesan berganti jadi sambutan). */
  kontrakSigned?: boolean;
}): string {
  const pos = POSISI_MAP[params.posisi];
  const nama = params.nama.trim();
  const sched = params.interviewSchedule || null;
  const tglText = formatHariTanggalIndo(sched?.tanggal);
  const jamText = formatJamWib(sched?.jam);

  if (params.decision === "INTERVIEW") {
    const mode: ModeInterview = sched?.mode === "DARING" ? "DARING" : "TOKO";
    const dokumen =
      params.posisi === "jaga_antar"
        ? "e-KTP asli dan SIM C aktif"
        : "e-KTP asli";

    if (mode === "DARING") {
      const mediaRaw = (sched?.mediaDaring || "").trim();
      const isUrl = /^https?:\/\//i.test(mediaRaw);
      const detailLines: string[] = [];
      if (tglText) detailLines.push(`Hari/Tanggal: *${tglText}*`);
      if (jamText) detailLines.push(`Waktu: *${jamText}*`);
      if (isUrl) {
        detailLines.push(`Media: *Online (Daring)*`);
        detailLines.push(`Link: ${mediaRaw}`);
      } else {
        detailLines.push(`Media: *${mediaRaw || "Video Call WhatsApp"}*`);
      }

      const penutupJadwal =
        tglText && jamText
          ? `Tolong balas chat ini untuk konfirmasi apakah kamu siap hadir sesuai jadwal di atas ya. Terima kasih!`
          : tglText
          ? `Kira-kira jam berapa di tanggal tersebut kamu senggang? Balas chat ini biar kita kunci jamnya ya. Terima kasih!`
          : jamText
          ? `Kira-kira hari apa kamu bisa di jam tersebut? Balas chat ini biar kita jadwalkan ya. Terima kasih!`
          : `Kira-kira besok atau lusa jam berapa kamu senggang? Balas chat ini supaya kita jadwalkan ya. Terima kasih!`;

      return [
        `Halo ${nama},`,
        ``,
        `Kabar baik, hasil tes seleksi kamu untuk posisi *${pos.label}* di *URBAN Gaming Lampung* dinyatakan *lolos ke tahap interview online (daring)*.`,
        ``,
        `Detail jadwal interview:`,
        ...detailLines,
        ``,
        `Saat interview nanti pastikan berada di tempat yang tenang dengan sinyal stabil, dan siapkan ${dokumen} untuk ditunjukkan sebentar di kamera ya.`,
        ``,
        penutupJadwal,
      ].join("\n");
    }

    // Mode TOKO (Langsung ke Toko)
    const detailLines = barisJadwalToko(tglText, jamText);

    const penutupJadwal =
      tglText && jamText
        ? `Tolong balas chat ini untuk konfirmasi kehadiran sesuai jadwal di atas ya. Terima kasih, ditunggu di toko!`
        : tglText
        ? `Kira-kira jam berapa di tanggal tersebut kamu bisa datang ke toko? Balas chat ini biar kita jadwalkan ya.`
        : jamText
        ? `Kira-kira hari apa kamu bisa hadir di jam tersebut? Balas chat ini biar kita jadwalkan ya.`
        : `Kira-kira besok atau lusa jam berapa kamu bisa hadir ke toko? Balas chat ini supaya kita jadwalkan ya.`;

    return [
      `Halo ${nama},`,
      ``,
      `Kabar baik, hasil tes seleksi kamu untuk posisi *${pos.label}* di *URBAN Gaming Lampung* dinyatakan *lolos ke tahap interview langsung di toko*.`,
      ``,
      `Detail interview:`,
      ...detailLines,
      ``,
      `Saat datang nanti mohon bawa ${dokumen} ya. ${penutupJadwal}`,
    ].join("\n");
  }

  if (params.decision === "TES_TOKO") {
    const dokumen =
      params.posisi === "jaga_antar"
        ? "HP pribadi (GPS aktif), e-KTP asli, dan SIM C"
        : "HP pribadi (GPS aktif) dan e-KTP asli";
    const detailLines = barisJadwalToko(tglText, jamText);

    const penutupJadwal =
      tglText && jamText
        ? `Tolong balas pesan ini untuk konfirmasi kehadiran sesuai jadwal di atas ya.`
        : tglText
        ? `Kira-kira jam berapa di tanggal tersebut kamu bisa mampir ke toko? Langsung balas pesan ini ya.`
        : `Kira-kira kapan dan jam berapa kamu bisa mampir ke toko? Langsung balas pesan ini ya.`;

    return [
      `Halo ${nama},`,
      ``,
      `Terima kasih sudah mengerjakan tes seleksi posisi *${pos.label}* di *URBAN Gaming Lampung*. Hasil kamu masuk tahap pertimbangan lanjut.`,
      ``,
      `Kami ingin mengundang kamu datang langsung ke toko untuk *tes verifikasi singkat (±5 menit)* sekaligus ngobrol sebentar.`,
      ``,
      `Detail jadwal:`,
      ...detailLines,
      ``,
      `Mohon bawa ${dokumen} ya. ${penutupJadwal}`,
    ].join("\n");
  }

  if (params.decision === "DITERIMA") {
    if (params.kontrakSigned) {
      return [
        `Halo ${nama},`,
        ``,
        `Terima kasih sudah tanda tangan kontrak kerja. Selamat resmi bergabung di tim *URBAN Gaming Lampung* sebagai *${pos.label}*!`,
        ``,
        `Jadwal shift dan hari pertama kerja akan kami kabari lewat chat ini. Kalau ada yang ingin ditanyakan, langsung balas saja ya.`,
        ``,
        `Semangat kerja bareng!`,
      ].join("\n");
    }

    const jk = params.jadwalKontrak || null;
    const tglKontrak = formatHariTanggalIndo(jk?.tanggal);
    const jamKontrak = formatJamWib(jk?.jam);
    const dokumen = params.posisi === "jaga_antar" ? "e-KTP asli dan SIM C" : "e-KTP asli";
    const penutup =
      tglKontrak && jamKontrak
        ? `Tolong balas pesan ini untuk konfirmasi kehadiran sesuai jadwal di atas ya.`
        : tglKontrak
        ? `Kira-kira jam berapa di tanggal tersebut kamu bisa datang ke toko? Balas pesan ini ya.`
        : jamKontrak
        ? `Kira-kira hari apa kamu bisa datang di jam tersebut? Balas pesan ini ya.`
        : `Kira-kira kapan kamu bisa datang ke toko? Balas pesan ini supaya kita jadwalkan ya.`;

    return [
      `Halo ${nama},`,
      ``,
      `Selamat ya! Setelah melalui tahapan seleksi, kamu dinyatakan *diterima kerja* di *URBAN Gaming Lampung* untuk posisi *${pos.label}*.`,
      ``,
      `Tahap terakhir tinggal *tanda tangan kontrak kerja*. Silakan datang langsung ke toko URBAN Gaming:`,
      ...barisJadwalToko(tglKontrak, jamKontrak),
      ``,
      `Mohon bawa ${dokumen} untuk data kontrak. Sekalian kita briefing singkat soal jadwal shift dan hari pertama kerja.`,
      ``,
      penutup,
      ``,
      `Selamat bergabung!`,
    ].join("\n");
  }

  if (params.decision === "DITOLAK") {
    return [
      `Halo ${nama},`,
      ``,
      `Terima kasih sudah meluangkan waktu untuk melamar dan mengikuti tahapan seleksi posisi *${pos.label}* di *URBAN Gaming Lampung*.`,
      ``,
      `Setelah kami pertimbangkan seluruh tahapan seleksi, mohon maaf untuk saat ini kamu belum bisa kami lanjutkan ke tahap berikutnya karena kami memilih kandidat yang paling sesuai dengan kebutuhan tim saat ini.`,
      ``,
      `Sekali lagi terima kasih banyak atas antusiasmenya, semoga segera mendapat kesempatan kerja yang terbaik ya.`,
    ].join("\n");
  }

  // BELUM diputuskan
  if (params.sessionStatus === "COMPLETED") {
    return [
      `Halo ${nama},`,
      ``,
      `Terima kasih sudah menyelesaikan tes seleksi posisi *${pos.label}* di *URBAN Gaming Lampung*. Hasil tes kamu sudah kami terima dan saat ini masih dalam tahap peninjauan tim kami.`,
      ``,
      `Nanti akan kami kabari lagi lewat WhatsApp begitu ada perkembangan selanjutnya ya. Terima kasih!`,
    ].join("\n");
  }

  return `Halo ${nama}, saya dari *URBAN Gaming Lampung* terkait lamaran posisi *${pos.label}*. Apakah ada yang ingin ditanyakan?`;
}
