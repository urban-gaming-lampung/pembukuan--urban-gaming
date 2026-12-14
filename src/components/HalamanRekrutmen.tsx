import React, { useEffect, useMemo, useState } from "react";
import { kirimPerubahanPref } from "../lib/userPrefs";
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import { getFunctions, httpsCallable } from "firebase/functions";
import {
  AlertTriangle,
  Ban,
  BookOpen,
  Briefcase,
  Camera,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  EyeOff,
  FilePen,
  FileText,
  Gamepad2,
  Link2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { auth, db } from "../lib/firebase";
import { StripStok } from "./common/StokUI";
import { bukaWa, formatWa, rapikanWa, waValid } from "../lib/wa";
import {
  DECISION_WA_META,
  DEFAULT_KONFIG_REKRUTMEN,
  MODUL_LABEL,
  POSISI_LIST,
  POSISI_MAP,
  buildApplyUrl,
  buildApplyWaTemplate,
  buildDecisionWaMessage,
  buildExamUrl,
  buildInviteWaMessage,
  hitungUmurTahun,
  jadwalSudahLewat,
  LINK_MAPS_URBAN,
  labelJawabanProfil,
  profilFieldsForPosisi,
  toneJawabanProfil,
  type BankSoalItem,
  type JadwalInterview,
  type JadwalKontrak,
  type KebijakanStrike,
  type KeputusanOwner,
  type KonfigRekrutmen,
  type ModeInterview,
  type ModePascaTahap1,
  type ModeTes,
  type ModulSoal,
  type PosisiRekrutmen,
  type SesiRekrutmen,
  type TipeSoal,
} from "../lib/rekrutmenTypes";
import { formatUkuranBytes } from "../rekrutmen/cvCompress";
import { PanelKontrakBerkas, type InfoKontrak } from "./KontrakKerja";
import {
  Button,
  Card,
  DataTable,
  DateField,
  EmptyState,
  InspectorIsi,
  TimeField,
  ToolbarSlot,
  useDesktopMac,
  type KolomData,
  FieldLabel,
  Footnote,
  ImagePreviewModal,
  LineItem,
  LineList,
  ListGroup,
  ListRow,
  Notice,
  Pill,
  SearchField,
  SelectField,
  Sheet,
  Spinner,
  StatTile,
  SubTabs,
  TextAreaField,
  TextField,
  TileValue,
  Toggle,
  cx,
  konfirmasi,
  notify,
  tile,
} from "../ui";

type Props = {
  onBukaPegawai?: () => void;
};

type FilterPeserta = "SEMUA" | "SIAP" | "SELESAI" | "MENUNGGU" | "GUGUR";
type BagianDetail = "RINGKASAN" | "JAWABAN" | "DATA" | "INTERVIEW";
type FilterModulBank = "SEMUA" | "INTEGRITAS" | "SJT" | "TEKNIS_PS" | "ESAI";

function fmtTanggalJam(ts?: number | null): string {
  if (!ts) return "—";
  return new Date(ts).toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Jakarta",
  });
}

function fmtDurasi(sec?: number): string {
  if (!sec || sec <= 0) return "—";
  const m = Math.floor(sec / 60);
  const r = sec % 60;
  return m > 0 ? `${m} mnt ${r} dtk` : `${r} dtk`;
}

const STALE_IN_PROGRESS_MS = 2 * 3600 * 1000;

function lastActivityOf(s: SesiRekrutmen): number {
  let latest = Number(s.lastActivityAt || 0);
  if (s.startedAt && s.startedAt > latest) latest = s.startedAt;
  if (Array.isArray(s.answers)) {
    for (const a of s.answers) {
      if (a.answeredAt > latest) latest = a.answeredAt;
    }
  }
  if (Array.isArray(s.violations)) {
    for (const v of s.violations) {
      if (v.at > latest) latest = v.at;
    }
  }
  return latest;
}

function isStaleInProgress(s: SesiRekrutmen): boolean {
  if (s.status !== "IN_PROGRESS") return false;
  const last = lastActivityOf(s);
  return last > 0 && Date.now() - last > STALE_IN_PROGRESS_MS;
}

function statusPillInfo(s: SesiRekrutmen): { label: string; tone: "positive" | "warning" | "negative" | "tint" | "neutral" } {
  if (s.status === "SCREENING_REJECTED") return { label: "Gugur Tahap 1", tone: "negative" };
  if (s.status === "SCREENING_PASSED") return { label: "Lolos Tahap 1", tone: "tint" };
  if (s.status === "PENDING") {
    if (Date.now() > s.expiresAt) return { label: "Kedaluwarsa", tone: "neutral" };
    return { label: s.source === "SELF_APPLY" ? "Siap Ujian" : "Menunggu", tone: s.source === "SELF_APPLY" ? "tint" : "neutral" };
  }
  if (s.status === "IN_PROGRESS") {
    if (isStaleInProgress(s)) {
      return { label: `Ditinggal (${(s.currentIndex || 0)}/${s.totalQuestions || "?"})`, tone: "neutral" };
    }
    return { label: `Mengerjakan ${(s.currentIndex || 0) + 1}/${s.totalQuestions || "?"}`, tone: "tint" };
  }
  if (s.status === "ABANDONED") return { label: "Ditinggal", tone: "neutral" };
  if (s.status === "EXPIRED") return { label: "Kedaluwarsa", tone: "neutral" };
  if (s.status === "REVOKED") return { label: "Dibatalkan", tone: "neutral" };
  if (s.status === "TERMINATED") return { label: "Diskualifikasi", tone: "negative" };
  const rec = s.scores?.recommendation;
  if (rec === "RECOMMEND") return { label: "Direkomendasikan", tone: "positive" };
  if (rec === "REVIEW") return { label: "Perlu Dicek", tone: "warning" };
  return { label: "Tidak Cocok", tone: "negative" };
}

type NadaPill = "positive" | "warning" | "negative" | "tint" | "neutral";

/** Pill di daftar peserta: keputusan owner (bila sudah ada) lebih penting dari rekomendasi tes. */
function pillDaftar(s: SesiRekrutmen): { label: string; tone: NadaPill } {
  switch (s.ownerDecision) {
    case "INTERVIEW":
      return { label: "Interview", tone: "tint" };
    case "TES_TOKO":
      return { label: "Tes toko", tone: "warning" };
    case "DITERIMA":
      return s.kontrakDitandatanganiAt ? { label: "Sudah TTD", tone: "positive" } : { label: "Tunggu TTD", tone: "positive" };
    case "DITOLAK":
      return { label: "Ditolak", tone: "negative" };
    default:
      return statusPillInfo(s);
  }
}

/** Gugur: ditolak owner, gugur Tahap 1, atau gugur di tes dan owner belum memutuskan lain. */
function isGugur(s: SesiRekrutmen): boolean {
  const dec = s.ownerDecision || "BELUM";
  if (dec === "DITOLAK") return true;
  if (dec !== "BELUM") return false;
  return (
    s.status === "SCREENING_REJECTED" ||
    s.status === "TERMINATED" ||
    s.status === "ABANDONED" ||
    isStaleInProgress(s) ||
    s.scores?.recommendation === "REJECT"
  );
}

function isAktif(s: SesiRekrutmen): boolean {
  return (
    s.status === "SCREENING_PASSED" ||
    (s.status === "PENDING" && Date.now() <= s.expiresAt) ||
    (s.status === "IN_PROGRESS" && !isStaleInProgress(s))
  );
}

/** Badge unggulan umur <= 25 tahun (dan memenuhi umur min 18 thn serta tidak gugur). */
function isPrioritasUmur(s: SesiRekrutmen, konfig: KonfigRekrutmen): boolean {
  if (isGugur(s)) return false;
  if (s.screening?.prioritasUmur) return true;
  const umur = hitungUmurTahun(s.profil?.tanggalLahir);
  if (umur === null) return false;
  const minU = typeof konfig.umurMin === "number" && konfig.umurMin > 0 ? konfig.umurMin : 18;
  const prioMax = typeof konfig.umurPrioritasMaks === "number" && konfig.umurPrioritasMaks > 0 ? konfig.umurPrioritasMaks : 25;
  return umur >= minU && umur <= prioMax;
}

const PILIHAN_MASA_BERLAKU = [2, 4, 6, 12, 24, 48, 72];
const labelJam = (j: number) => (j === 24 ? "24 jam (1 hari)" : j === 48 ? "48 jam (2 hari)" : j === 72 ? "72 jam (3 hari)" : `${j} jam`);

const KEPUTUSAN_OPTIONS: { key: KeputusanOwner; label: string }[] = [
  { key: "BELUM", label: "Belum diputuskan" },
  { key: "INTERVIEW", label: "Undang Interview" },
  { key: "TES_TOKO", label: "Tes Ulang Toko" },
  { key: "DITERIMA", label: "Diterima Kerja" },
  { key: "DITOLAK", label: "Ditolak" },
];

const LS_INTERVIEW_MODE_KEY = "urban_rekrutmen_interview_mode";

function loadDefaultInterviewMode(): ModeInterview {
  try {
    const v = localStorage.getItem(LS_INTERVIEW_MODE_KEY);
    return v === "TOKO" ? "TOKO" : "DARING";
  } catch {
    return "DARING";
  }
}

function saveDefaultInterviewMode(mode: ModeInterview) {
  try {
    localStorage.setItem(LS_INTERVIEW_MODE_KEY, mode);
  } catch {
    /* mode privat */
  }
  kirimPerubahanPref({ interviewMode: mode });
}

async function salinTeks(teks: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(teks);
      return true;
    }
  } catch {
    /* fallback */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = teks;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function HalamanRekrutmen({ onBukaPegawai }: Props) {
  const [subTab, setSubTab] = useState<"PESERTA" | "BANK" | "ATURAN">("PESERTA");

  // Data Firestore real-time
  const [sessions, setSessions] = useState<SesiRekrutmen[]>([]);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [bankSoal, setBankSoal] = useState<BankSoalItem[]>([]);
  const [loadingBank, setLoadingBank] = useState(true);
  const [konfig, setKonfig] = useState<KonfigRekrutmen>(DEFAULT_KONFIG_REKRUTMEN);
  const [savingKonfig, setSavingKonfig] = useState(false);

  // Filter peserta
  const [filterPeserta, setFilterPeserta] = useState<FilterPeserta>("SEMUA");
  const [cari, setCari] = useState("");

  // Sheet Link Pendaftaran & Lowongan Aktif
  const [linkLokerOpen, setLinkLokerOpen] = useState(false);
  const [savingVacancyQuick, setSavingVacancyQuick] = useState(false);

  // Sheet Undang Pelamar (Input Manual — tetap dipertahankan)
  const [inviteOpen, setInviteOpen] = useState(false);
  const [invNama, setInvNama] = useState("");
  const [invWa, setInvWa] = useState("");
  const [invPosisi, setInvPosisi] = useState<PosisiRekrutmen>("jaga_antar");
  const [invMode, setInvMode] = useState<ModeTes>("REMOTE");
  const [invJam, setInvJam] = useState<number>(24);
  const [invParentId, setInvParentId] = useState<string | null>(null);
  const [creatingInvite, setCreatingInvite] = useState(false);
  const [lastCreated, setLastCreated] = useState<{
    nama: string;
    wa: string;
    posisi: PosisiRekrutmen;
    mode: ModeTes;
    token: string;
    expiresAt: number;
    wajibSelfie: boolean;
  } | null>(null);

  // Detail Rapor Kandidat
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bagianDetail, setBagianDetail] = useState<BagianDetail>("RINGKASAN");
  useEffect(() => setBagianDetail("RINGKASAN"), [selectedId]);
  const mac = useDesktopMac();
  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f" && !document.querySelector('[aria-modal="true"]')) {
        const el = document.getElementById("cari-rekrutmen") as HTMLInputElement | null;
        if (el) {
          e.preventDefault();
          el.focus();
          el.select();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac]);
  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedId) || null,
    [sessions, selectedId]
  );
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);
  const [loadingSelfie, setLoadingSelfie] = useState(false);
  const [previewSelfieOpen, setPreviewSelfieOpen] = useState(false);
  const [cvPreviewSrc, setCvPreviewSrc] = useState<string | null>(null);
  const [cvPreviewTitle, setCvPreviewTitle] = useState("");
  const [loadingCv, setLoadingCv] = useState(false);
  const [deletingCv, setDeletingCv] = useState(false);
  const [revealedNik, setRevealedNik] = useState<string | null>(null);
  const [loadingNik, setLoadingNik] = useState(false);
  const [approvingExam, setApprovingExam] = useState(false);
  const [allowingReapply, setAllowingReapply] = useState(false);
  const [ownerNotesDraft, setOwnerNotesDraft] = useState("");
  const [ownerDecisionDraft, setOwnerDecisionDraft] = useState<KeputusanOwner>("BELUM");
  const [interviewModeDraft, setInterviewModeDraft] = useState<ModeInterview>(loadDefaultInterviewMode);
  const [interviewTanggalDraft, setInterviewTanggalDraft] = useState("");
  const [interviewJamDraft, setInterviewJamDraft] = useState("");
  const [interviewMediaDraft, setInterviewMediaDraft] = useState("");
  const [kontrakTanggalDraft, setKontrakTanggalDraft] = useState("");
  const [kontrakJamDraft, setKontrakJamDraft] = useState("");
  const [savingKontrak, setSavingKontrak] = useState(false);
  const [infoKontrak, setInfoKontrak] = useState<(InfoKontrak & { id: string }) | null>(null);
  const [savingReview, setSavingReview] = useState(false);

  // Bank Soal Editor
  const [filterModul, setFilterModul] = useState<FilterModulBank>("SEMUA");
  const [seedingBank, setSeedingBank] = useState(false);
  const [editSoalOpen, setEditSoalOpen] = useState(false);
  const [editSoal, setEditSoal] = useState<Partial<BankSoalItem> | null>(null);
  const [savingSoal, setSavingSoal] = useState(false);

  // ---------- Listeners Firestore ----------
  useEffect(() => {
    setLoadingSessions(true);
    const q = query(collection(db, "rekrutmen_sessions"), orderBy("createdAt", "desc"));
    const unsub = onSnapshot(
      q,
      (snap) => {
        setSessions(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SesiRekrutmen, "id">) })));
        setLoadingSessions(false);
      },
      (err) => {
        console.error("[Rekrutmen] sessions:", err);
        setLoadingSessions(false);
      }
    );
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsubCfg = onSnapshot(doc(db, "rekrutmen_config", "default"), (snap) => {
      if (snap.exists()) {
        setKonfig({ ...DEFAULT_KONFIG_REKRUTMEN, ...(snap.data() as Partial<KonfigRekrutmen>) });
      }
    });
    return () => unsubCfg();
  }, []);

  useEffect(() => {
    if (subTab !== "BANK") return;
    setLoadingBank(true);
    const unsub = onSnapshot(
      collection(db, "rekrutmen_bank_soal"),
      (snap) => {
        const list = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<BankSoalItem, "id">) }))
          .sort((a, b) => a.modul.localeCompare(b.modul) || a.id.localeCompare(b.id));
        setBankSoal(list);
        setLoadingBank(false);
      },
      (err) => {
        console.error("[Rekrutmen] bank_soal:", err);
        setLoadingBank(false);
      }
    );
    return () => unsub();
  }, [subTab]);

  // Saat membuka detail peserta: ambil foto selfie (jika ada) & tandai sudah dibaca owner
  // Draf keputusan hanya di-reset saat ganti peserta (bukan tiap snapshot), supaya ketikan owner tidak hilang
  useEffect(() => {
    setRevealedNik(null);
    if (!selectedSession) return;
    setOwnerNotesDraft(selectedSession.ownerNotes || "");
    setOwnerDecisionDraft(selectedSession.ownerDecision || "BELUM");
    const savedSched = selectedSession.interviewSchedule;
    setInterviewModeDraft(savedSched?.mode === "TOKO" || savedSched?.mode === "DARING" ? savedSched.mode : loadDefaultInterviewMode());
    setInterviewTanggalDraft(savedSched?.tanggal || "");
    setInterviewJamDraft(savedSched?.jam || "");
    setInterviewMediaDraft(savedSched?.mediaDaring || "");
    setKontrakTanggalDraft(selectedSession.jadwalKontrak?.tanggal || "");
    setKontrakJamDraft(selectedSession.jadwalKontrak?.jam || "");

    if (
      (selectedSession.status === "COMPLETED" ||
        selectedSession.status === "TERMINATED" ||
        selectedSession.status === "SCREENING_PASSED") &&
      selectedSession.ownerReviewed === false
    ) {
      updateDoc(doc(db, "rekrutmen_sessions", selectedSession.id), { ownerReviewed: true }).catch(() => null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedSession?.id]);

  useEffect(() => {
    if (!selectedSession) {
      setSelfieUrl(null);
      return;
    }
    if (selectedSession.hasSelfie) {
      setLoadingSelfie(true);
      getDoc(doc(db, "rekrutmen_sessions", selectedSession.id, "private", "selfie"))
        .then((snap) => {
          setSelfieUrl(snap.exists() ? (snap.data()?.dataUrl as string) || null : null);
        })
        .catch(() => setSelfieUrl(null))
        .finally(() => setLoadingSelfie(false));
    } else {
      setSelfieUrl(null);
    }
  }, [selectedSession?.id, selectedSession?.hasSelfie]);

  // ---------- Statistik Ringkas ----------
  const stats = useMemo(() => {
    let recommend = 0;
    let activeOrPending = 0;
    let rejected = 0;
    for (const s of sessions) {
      if (isGugur(s)) rejected++;
      else if (isAktif(s)) activeOrPending++;
      else if ((s.ownerDecision || "BELUM") === "BELUM" && s.scores?.recommendation === "RECOMMEND") recommend++;
    }
    return { total: sessions.length, recommend, activeOrPending, rejected };
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const kw = cari.trim().toLowerCase();
    return sessions.filter((s) => {
      if (filterPeserta === "SELESAI" && s.status !== "COMPLETED") return false;
      if (filterPeserta === "SIAP" && !(!isGugur(s) && !isAktif(s) && (s.ownerDecision || "BELUM") === "BELUM" && s.scores?.recommendation === "RECOMMEND")) return false;
      if (filterPeserta === "MENUNGGU" && !isAktif(s)) return false;
      if (filterPeserta === "GUGUR" && !isGugur(s)) return false;
      if (kw) {
        const hay = `${s.nama} ${s.wa} ${s.nikMask || ""} ${s.profil?.kecamatan || ""} ${s.profil?.kelurahan || ""} ${POSISI_MAP[s.posisi]?.label || ""}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }, [sessions, filterPeserta, cari]);

  // ---------- Aksi Buat Undangan ----------
  const openInviteModal = (preset?: { nama: string; wa: string; posisi: PosisiRekrutmen; mode: ModeTes; parentSessionId?: string }) => {
    setLastCreated(null);
    setInvNama(preset?.nama || "");
    setInvWa(preset?.wa || "");
    setInvPosisi(preset?.posisi || "jaga_antar");
    setInvMode(preset?.mode || "REMOTE");
    setInvJam(preset?.mode === "ONSITE" ? 4 : konfig.masaBerlakuJam || 24);
    setInvParentId(preset?.parentSessionId || null);
    setInviteOpen(true);
  };

  const handleCreateInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    const nama = invNama.trim();
    const wa = rapikanWa(invWa);
    if (nama.length < 2) {
      notify("Isi nama pelamar dulu ya.", "warning");
      return;
    }
    if (!waValid(wa)) {
      notify("Nomor WhatsApp belum valid (gunakan format 08xx).", "warning");
      return;
    }
    setCreatingInvite(true);
    try {
      const fns = getFunctions(auth.app, "asia-southeast1");
      const call = httpsCallable<any, any>(fns, "rekrutmenCreateInvite");
      const res = await call({
        nama,
        wa,
        posisi: invPosisi,
        mode: invMode,
        masaBerlakuJam: invJam,
        kebijakanStrike: konfig.kebijakanStrike,
        wajibSelfie: konfig.wajibSelfie,
        parentSessionId: invParentId,
      });
      const d = res.data;
      setLastCreated({
        nama,
        wa,
        posisi: invPosisi,
        mode: invMode,
        token: d.token,
        expiresAt: d.expiresAt,
        wajibSelfie: d.wajibSelfie,
      });
      notify(`Link tes untuk ${nama} berhasil dibuat.`, "positive");
    } catch (err: any) {
      console.error("[rekrutmenCreateInvite]", err);
      notify(err?.message || "Gagal membuat undangan. Pastikan Cloud Functions rekrutmen sudah di-deploy.", "negative");
    } finally {
      setCreatingInvite(false);
    }
  };

  const handleRevokeSession = async (s: SesiRekrutmen) => {
    if (
      !(await konfirmasi(`Link tes untuk ${s.nama} akan dibatalkan dan tidak bisa dipakai lagi.`, {
        judul: "Batalkan link undangan?",
        ya: "Batalkan link",
        bahaya: true,
      }))
    ) {
      return;
    }
    try {
      const ref = doc(db, "rekrutmen_sessions", s.id);
      const hasil = await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return "HILANG";
        if (snap.data()?.status !== "PENDING") return "SUDAH_MULAI";
        tx.update(ref, { status: "REVOKED", inviteToken: null });
        return "OK";
      });
      if (hasil === "OK") notify("Link undangan dibatalkan.", "info");
      else if (hasil === "SUDAH_MULAI") notify(`${s.nama} sudah mulai mengerjakan tes, link tidak bisa dibatalkan.`, "warning");
      else notify("Data undangan sudah tidak ada.", "warning");
    } catch {
      notify("Gagal membatalkan link.", "negative");
    }
  };

  // ---------- Aksi Lowongan Terbuka, CV, NIK & Override Tahap 1 ----------
  const posisiDibukaAktif = useMemo<PosisiRekrutmen[]>(() => {
    const raw = Array.isArray(konfig.posisiDibuka) ? konfig.posisiDibuka : DEFAULT_KONFIG_REKRUTMEN.posisiDibuka || ["jaga_antar"];
    return raw.filter((p): p is PosisiRekrutmen => p === "jaga_antar" || p === "jaga_live" || p === "jaga_servis");
  }, [konfig.posisiDibuka]);

  const handleQuickSaveVacancy = async (patch: Partial<KonfigRekrutmen>) => {
    const next = { ...konfig, ...patch, updatedAt: Date.now() };
    setKonfig(next);
    setSavingVacancyQuick(true);
    try {
      await setDoc(doc(db, "rekrutmen_config", "default"), next, { merge: true });
      notify("Pengaturan lowongan aktif diperbarui.", "positive");
    } catch {
      notify("Gagal menyimpan perubahan lowongan.", "negative");
    } finally {
      setSavingVacancyQuick(false);
    }
  };

  const handleTogglePosisiDibuka = (key: PosisiRekrutmen, aktif: boolean, immediateSave = false) => {
    const cur = posisiDibukaAktif;
    const nextList = aktif ? Array.from(new Set([...cur, key])) : cur.filter((p) => p !== key);
    if (immediateSave) {
      handleQuickSaveVacancy({ posisiDibuka: nextList });
    } else {
      setKonfig((p) => ({ ...p, posisiDibuka: nextList }));
    }
  };

  const handleOpenCv = async (s: SesiRekrutmen, forceDownload = false) => {
    if (!s.hasCv) return;
    setLoadingCv(true);
    try {
      const fns = getFunctions(auth.app, "asia-southeast1");
      const call = httpsCallable<any, any>(fns, "rekrutmenGetCvFile");
      const res = await call({ sessionId: s.id });
      const d = res.data;
      const contentType = String(d.contentType || "application/octet-stream");
      const fileName = String(d.fileName || `CV-${s.nama}`);
      const b64 = String(d.base64 || "");
      const dataUrl = `data:${contentType};base64,${b64}`;

      if (!forceDownload && contentType.startsWith("image/")) {
        setCvPreviewTitle(`CV · ${s.nama} (${formatUkuranBytes(Number(d.sizeBytes) || 0)})`);
        setCvPreviewSrc(dataUrl);
        return;
      }

      // Konversi ke Blob URL untuk PDF atau unduhan langsung
      const binStr = atob(b64);
      const bytes = new Uint8Array(binStr.length);
      for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i);
      const blob = new Blob([bytes], { type: contentType });
      const blobUrl = URL.createObjectURL(blob);

      if (forceDownload) {
        const a = document.createElement("a");
        a.href = blobUrl;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 15000);
      } else {
        window.open(blobUrl, "_blank", "noopener");
        window.setTimeout(() => URL.revokeObjectURL(blobUrl), 120000);
      }
    } catch (err: any) {
      notify(err?.message || "Gagal memuat file CV pelamar.", "negative");
    } finally {
      setLoadingCv(false);
    }
  };

  const handleDeleteCv = async (s: SesiRekrutmen) => {
    if (
      !(await konfirmasi(`File CV milik ${s.nama} akan dihapus dari server untuk menghemat ruang. Biodata & nilai tes tetap tersimpan.`, {
        judul: "Hapus file CV saja?",
        ya: "Hapus CV",
        bahaya: true,
      }))
    ) {
      return;
    }
    setDeletingCv(true);
    try {
      const fns = getFunctions(auth.app, "asia-southeast1");
      const call = httpsCallable<any, any>(fns, "rekrutmenDeleteCvFile");
      await call({ sessionId: s.id });
      notify("File CV dihapus dari server.", "info");
    } catch (err: any) {
      notify(err?.message || "Gagal menghapus file CV.", "negative");
    } finally {
      setDeletingCv(false);
    }
  };

  const handleRevealNik = async (s: SesiRekrutmen) => {
    if (revealedNik) {
      setRevealedNik(null);
      return;
    }
    setLoadingNik(true);
    try {
      const snap = await getDoc(doc(db, "rekrutmen_sessions", s.id, "private", "identity"));
      if (snap.exists() && snap.data()?.nik) {
        setRevealedNik(String(snap.data()!.nik));
      } else {
        notify("Data NIK penuh tidak ditemukan untuk sesi ini.", "warning");
      }
    } catch {
      notify("Gagal membaca data NIK.", "negative");
    } finally {
      setLoadingNik(false);
    }
  };

  const handleApproveToExam = async (s: SesiRekrutmen) => {
    const isOverride = s.status === "SCREENING_REJECTED";
    if (
      isOverride &&
      !(await konfirmasi(
        `${s.nama} sebelumnya tidak lolos filter Tahap 1. Terbitkan link ujian manual agar pelamar tetap bisa mengikuti tes?`,
        { judul: "Loloskan manual ke ujian?", ya: "Buat Link Ujian" }
      ))
    ) {
      return;
    }
    setApprovingExam(true);
    try {
      const fns = getFunctions(auth.app, "asia-southeast1");
      const call = httpsCallable<any, any>(fns, "rekrutmenApproveToExam");
      const res = await call({ sessionId: s.id, masaBerlakuJam: konfig.masaBerlakuJam || 24 });
      const d = res.data;
      setLastCreated({
        nama: s.nama,
        wa: s.wa,
        posisi: s.posisi,
        mode: "REMOTE",
        token: d.token,
        expiresAt: d.expiresAt,
        wajibSelfie: Boolean(d.wajibSelfie),
      });
      setInviteOpen(true);
      notify(`Link ujian untuk ${s.nama} berhasil diterbitkan.`, "positive");
    } catch (err: any) {
      notify(err?.message || "Gagal menerbitkan link ujian.", "negative");
    } finally {
      setApprovingExam(false);
    }
  };

  const handleAllowReapply = async (s: SesiRekrutmen) => {
    if (
      !(await konfirmasi(
        `Kunci NIK & nomor WA milik ${s.nama} akan dibuka sehingga pelamar bisa mendaftar ulang lewat link lowongan.`,
        { judul: "Izinkan daftar ulang?", ya: "Izinkan Daftar Ulang" }
      ))
    ) {
      return;
    }
    setAllowingReapply(true);
    try {
      const fns = getFunctions(auth.app, "asia-southeast1");
      const call = httpsCallable<any, any>(fns, "rekrutmenAllowReapply");
      await call({ sessionId: s.id });
      notify(`${s.nama} kini diizinkan mendaftar ulang.`, "positive");
    } catch (err: any) {
      notify(err?.message || "Gagal membuka kunci daftar ulang.", "negative");
    } finally {
      setAllowingReapply(false);
    }
  };

  const handleDeleteSession = async (s: SesiRekrutmen) => {
    if (
      !(await konfirmasi(`Seluruh data tes, CV, NIK, dan foto selfie ${s.nama} akan dihapus permanen.`, {
        judul: "Hapus data pelamar?",
        ya: "Hapus permanen",
        bahaya: true,
      }))
    ) {
      return;
    }
    try {
      try {
        const fns = getFunctions(auth.app, "asia-southeast1");
        const call = httpsCallable<any, any>(fns, "rekrutmenDeleteSession");
        await call({ sessionId: s.id });
      } catch {
        // Fallback pembersihan langsung Firestore bila callable belum di-deploy
        await deleteDoc(doc(db, "rekrutmen_sessions", s.id, "private", "selfie")).catch(() => null);
        await deleteDoc(doc(db, "rekrutmen_sessions", s.id, "private", "runtime")).catch(() => null);
        await deleteDoc(doc(db, "rekrutmen_sessions", s.id, "private", "identity")).catch(() => null);
        await deleteDoc(doc(db, "rekrutmen_sessions", s.id));
      }
      setSelectedId(null);
      notify("Data pelamar dihapus.", "info");
    } catch {
      notify("Gagal menghapus data pelamar.", "negative");
    }
  };

  const buildCurrentSchedule = (decision: KeputusanOwner): JadwalInterview | null => {
    if (decision === "INTERVIEW") {
      const out: JadwalInterview = { mode: interviewModeDraft };
      if (interviewTanggalDraft.trim()) out.tanggal = interviewTanggalDraft.trim();
      if (interviewJamDraft.trim()) out.jam = interviewJamDraft.trim();
      if (interviewModeDraft === "DARING" && interviewMediaDraft.trim()) {
        out.mediaDaring = interviewMediaDraft.trim();
      }
      return out;
    }
    if (decision === "TES_TOKO") {
      if (!interviewTanggalDraft.trim() && !interviewJamDraft.trim()) return null;
      const out: JadwalInterview = { mode: "TOKO" };
      if (interviewTanggalDraft.trim()) out.tanggal = interviewTanggalDraft.trim();
      if (interviewJamDraft.trim()) out.jam = interviewJamDraft.trim();
      return out;
    }
    return null;
  };

  const buildKontrakSchedule = (): JadwalKontrak | null => {
    const out: JadwalKontrak = {};
    if (kontrakTanggalDraft.trim()) out.tanggal = kontrakTanggalDraft.trim();
    if (kontrakJamDraft.trim()) out.jam = kontrakJamDraft.trim();
    return out.tanggal || out.jam ? out : null;
  };

  const buildReviewPatch = (decision: KeputusanOwner) => {
    const patch: Record<string, any> = {
      ownerDecision: decision,
      ownerNotes: ownerNotesDraft.trim(),
      ownerReviewed: true,
    };
    if (decision === "INTERVIEW" || decision === "TES_TOKO") {
      patch.interviewSchedule = buildCurrentSchedule(decision);
    }
    if (decision === "DITERIMA") {
      patch.jadwalKontrak = buildKontrakSchedule();
    }
    return patch;
  };

  const handleToggleKontrak = async (signed: boolean) => {
    if (!selectedSession) return;
    setSavingKontrak(true);
    try {
      await updateDoc(doc(db, "rekrutmen_sessions", selectedSession.id), {
        ...buildReviewPatch("DITERIMA"),
        kontrakDitandatanganiAt: signed ? Date.now() : null,
      });
      notify(signed ? "Kontrak ditandai sudah ditandatangani." : "Tanda kontrak dibatalkan.", signed ? "positive" : "info");
    } catch {
      notify("Gagal menyimpan status kontrak.", "negative");
    } finally {
      setSavingKontrak(false);
    }
  };

  const handleSaveReview = async () => {
    if (!selectedSession) return;
    setSavingReview(true);
    try {
      await updateDoc(doc(db, "rekrutmen_sessions", selectedSession.id), buildReviewPatch(ownerDecisionDraft));
      notify("Catatan dan keputusan disimpan.", "positive");
    } catch {
      notify("Gagal menyimpan keputusan.", "negative");
    } finally {
      setSavingReview(false);
    }
  };

  // ---------- Bank Soal Actions ----------
  const handleSeedBank = async (force = false) => {
    if (
      force &&
      !(await konfirmasi("Semua perubahan soal kustom akan diganti ulang dengan paket soal bawaan URBAN Gaming.", {
        judul: "Reset bank soal ke bawaan?",
        ya: "Reset",
        bahaya: true,
      }))
    ) {
      return;
    }
    setSeedingBank(true);
    try {
      const fns = getFunctions(auth.app, "asia-southeast1");
      const call = httpsCallable<any, any>(fns, "rekrutmenSeedBankSoal");
      const res = await call({ force });
      notify(`Bank soal siap (${res.data?.seeded || bankSoal.length} butir).`, "positive");
    } catch (err: any) {
      notify(err?.message || "Gagal memuat bank soal. Pastikan Cloud Functions sudah di-deploy.", "negative");
    } finally {
      setSeedingBank(false);
    }
  };

  const handleToggleSoal = async (item: BankSoalItem, next: boolean) => {
    try {
      await updateDoc(doc(db, "rekrutmen_bank_soal", item.id), { aktif: next, updatedAt: Date.now() });
    } catch {
      notify("Gagal mengubah status soal.", "negative");
    }
  };

  const openNewSoal = () => {
    setEditSoal({
      id: `custom_${Date.now().toString(36)}`,
      modul: "TEKNIS_PS",
      tipe: "MCQ",
      pertanyaan: "",
      posisi: [],
      durationSec: 24,
      aktif: true,
      opsi: [
        { id: "o0", label: "", score: 1 },
        { id: "o1", label: "", score: 0 },
        { id: "o2", label: "", score: 0 },
        { id: "o3", label: "", score: 0 },
      ],
      correctIndex: 0,
    });
    setEditSoalOpen(true);
  };

  const handleSaveSoal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editSoal?.id || !editSoal.pertanyaan?.trim()) {
      notify("Teks pertanyaan wajib diisi.", "warning");
      return;
    }
    setSavingSoal(true);
    try {
      const payload: BankSoalItem = {
        id: editSoal.id,
        modul: (editSoal.modul || "TEKNIS_PS") as ModulSoal,
        tipe: (editSoal.tipe || "MCQ") as TipeSoal,
        pertanyaan: editSoal.pertanyaan.trim(),
        posisi: editSoal.posisi && editSoal.posisi.length > 0 ? editSoal.posisi : [],
        durationSec: Math.max(10, Math.min(180, Number(editSoal.durationSec) || 24)),
        aktif: editSoal.aktif !== false,
        tag: editSoal.tag || "NORMAL",
        reverse: Boolean(editSoal.reverse),
        catatanOwner: editSoal.catatanOwner || "",
        updatedAt: Date.now(),
      };
      if (payload.tipe === "MCQ" || payload.tipe === "SJT") {
        const cleanOpsi = (editSoal.opsi || []).filter((o) => o.label.trim().length > 0);
        if (cleanOpsi.length < 2) {
          notify("Minimal isi 2 pilihan jawaban.", "warning");
          setSavingSoal(false);
          return;
        }
        payload.opsi = cleanOpsi;
        if (payload.tipe === "MCQ") payload.correctIndex = Number(editSoal.correctIndex) || 0;
      }
      if (editSoal.pairId) payload.pairId = editSoal.pairId;
      if (editSoal.fatalIndexes) payload.fatalIndexes = editSoal.fatalIndexes;

      await setDoc(doc(db, "rekrutmen_bank_soal", payload.id), payload);
      notify("Soal berhasil disimpan.", "positive");
      setEditSoalOpen(false);
      setEditSoal(null);
    } catch {
      notify("Gagal menyimpan soal.", "negative");
    } finally {
      setSavingSoal(false);
    }
  };

  const handleDeleteSoal = async (item: BankSoalItem) => {
    if (
      !(await konfirmasi("Soal ini akan dihapus permanen dari bank soal.", {
        judul: "Hapus soal?",
        ya: "Hapus",
        bahaya: true,
      }))
    ) {
      return;
    }
    try {
      await deleteDoc(doc(db, "rekrutmen_bank_soal", item.id));
      notify("Soal dihapus.", "info");
    } catch {
      notify("Gagal menghapus soal.", "negative");
    }
  };

  // ---------- Simpan Aturan ----------
  const handleSaveKonfig = async () => {
    setSavingKonfig(true);
    try {
      await setDoc(doc(db, "rekrutmen_config", "default"), { ...konfig, updatedAt: Date.now() }, { merge: true });
      notify("Pengaturan rekrutmen disimpan.", "positive");
    } catch {
      notify("Gagal menyimpan pengaturan.", "negative");
    } finally {
      setSavingKonfig(false);
    }
  };

  const filteredBank = useMemo(
    () => bankSoal.filter((b) => (filterModul === "SEMUA" ? true : b.modul === filterModul)),
    [bankSoal, filterModul]
  );

  // Mac: Bank soal = tabel; klik baris → edit di panel kanan
  const kolomBank: KolomData<BankSoalItem>[] = [
    { key: "modul", label: "Modul", width: "104px", sort: (it) => it.modul, render: (it) => <Pill color="blue">{MODUL_LABEL[it.modul]}</Pill> },
    { key: "soal", label: "Soal", sort: (it) => it.pertanyaan, render: (it) => <span className="block truncate" title={it.pertanyaan}>{it.pertanyaan}</span> },
    {
      key: "benar", label: "Jawaban benar", width: "200px",
      render: (it) => {
        const o = typeof it.correctIndex === "number" ? it.opsi?.[it.correctIndex] : undefined;
        return o ? <span className="block truncate text-label-2" title={o.label}>{o.label}</span> : <span className="text-label-3">{it.tipe === "ESAI" ? "Esai" : it.tag === "LIE_SCALE" ? "Lie scale" : "Skor per opsi"}</span>;
      },
    },
    { key: "durasi", label: "Durasi", width: "72px", align: "right", sort: (it) => it.durationSec, render: (it) => <span className="tabular-nums text-label-2">{it.durationSec} dtk</span> },
    { key: "aktif", label: "Aktif", width: "64px", align: "right", render: (it) => <span onClick={(e) => e.stopPropagation()}><Toggle on={it.aktif !== false} onChange={(v) => handleToggleSoal(it, v)} label={`Aktifkan soal ${it.id}`} /></span> },
  ];

  // Isi rapor pelamar — HP/tablet di lembar, Mac di panel detail (3 kolom ala Mail)
  const isiDetailPelamar = selectedSession ? (() => {
          const s = selectedSession;
          const sc = s.scores;
          const pill = statusPillInfo(s);
          const posFields = profilFieldsForPosisi(s.posisi);
          const essays = (s.answers || []).filter((a) => a.tipe === "ESAI");

          return (
            <div className="space-y-4">
              <SubTabs<BagianDetail>
                size="sm"
                ariaLabel="Bagian rapor pelamar"
                value={bagianDetail}
                onChange={setBagianDetail}
                options={[
                  { key: "RINGKASAN", label: "Ringkasan" },
                  { key: "JAWABAN", label: "Jawaban" },
                  { key: "DATA", label: "Data diri" },
                  { key: "INTERVIEW", label: "Interview" },
                ]}
              />
              {bagianDetail === "RINGKASAN" && (<>
              {/* Banner Status & Rekomendasi */}
              <Card
                variant="hero"
                accent={
                  pill.tone === "positive"
                    ? "green"
                    : pill.tone === "negative"
                    ? "red"
                    : pill.tone === "warning"
                    ? "orange"
                    : "blue"
                }
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Pill tone={pill.tone} icon={pill.tone === "positive" ? <ShieldCheck /> : pill.tone === "negative" ? <ShieldAlert /> : <Clock />}>
                      {pill.label}
                    </Pill>
                    {isPrioritasUmur(s, konfig) && (
                      <Pill color="green" icon={<Sparkles />}>
                        Prioritas ≤{konfig.umurPrioritasMaks || 25} thn
                      </Pill>
                    )}
                    {s.source === "SELF_APPLY" && <Pill color="blue">Daftar Mandiri</Pill>}
                  </div>
                  <span className="text-caption text-label-2 tabular-nums">
                    {s.mode === "ONSITE" ? "Tes Toko (GPS)" : "Tes Online"} · {fmtTanggalJam(s.createdAt)}
                  </span>
                </div>

                {sc ? (
                  <>
                    <div className="mt-3 flex items-baseline gap-3">
                      <span className="text-display font-bold tabular-nums text-label">{sc.totalGabungan}</span>
                      <span className="text-subhead text-label-2">/ 100 skor gabungan · Trust {sc.trustScore}%</span>
                    </div>
                    <p className="mt-1.5 text-subhead text-label leading-snug">{sc.recommendationReason}</p>
                  </>
                ) : (
                  <p className="mt-2.5 text-subhead text-label-2">
                    {s.status === "SCREENING_REJECTED"
                      ? "Tidak lolos filter administrasi Tahap 1. Kamu tetap bisa meninjau biodata & CV atau meloloskan secara manual."
                      : s.status === "SCREENING_PASSED"
                      ? "Lolos seleksi administrasi Tahap 1. Siap ditinjau CV-nya dan diterbitkan link ujian."
                      : s.status === "PENDING"
                      ? `Belum mulai dikerjakan. Link aktif sampai ${fmtTanggalJam(s.expiresAt)} WIB.`
                      : s.status === "ABANDONED" || isStaleInProgress(s)
                      ? `Pelamar berhenti di soal ${s.currentIndex || 0} dari ${s.totalQuestions || "?"} dan meninggalkan ujian >2 jam.`
                      : s.status === "IN_PROGRESS"
                      ? `Sedang mengerjakan soal ${(s.currentIndex || 0) + 1} dari ${s.totalQuestions || "?"}.`
                      : `Status: ${pill.label}.`}
                  </p>
                )}

                {/* Aksi cepat untuk SCREENING_PASSED / SCREENING_REJECTED / EXPIRED */}
                {(s.status === "SCREENING_PASSED" || s.status === "SCREENING_REJECTED" || s.status === "EXPIRED") && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      variant={s.status === "SCREENING_PASSED" ? "filled" : "tinted"}
                      size="sm"
                      icon={<Send />}
                      loading={approvingExam}
                      onClick={() => handleApproveToExam(s)}
                    >
                      {s.status === "SCREENING_REJECTED"
                        ? "Loloskan Manual → Buat Link Ujian"
                        : s.status === "EXPIRED"
                        ? "Buat Link Ujian Baru"
                        : "Terbitkan Link Ujian"}
                    </Button>
                    {s.hasCv && (
                      <Button
                        variant="gray"
                        size="sm"
                        icon={<FileText />}
                        loading={loadingCv}
                        onClick={() => handleOpenCv(s, false)}
                      >
                        Lihat CV
                      </Button>
                    )}
                    {s.source === "SELF_APPLY" && !s.reapplyAllowedAt && (
                      <Button
                        variant="gray"
                        size="sm"
                        icon={<Unlock />}
                        loading={allowingReapply}
                        onClick={() => handleAllowReapply(s)}
                      >
                        Izinkan Daftar Ulang
                      </Button>
                    )}
                  </div>
                )}

                {/* Aksi cepat untuk PENDING */}
                {s.status === "PENDING" && s.inviteToken && Date.now() <= s.expiresAt && (
                  <div className="mt-4 flex flex-wrap gap-2">
                    <Button
                      variant="filled"
                      size="sm"
                      icon={<Copy />}
                      onClick={async () => {
                        const pesan = buildInviteWaMessage({
                          nama: s.nama,
                          posisi: s.posisi,
                          mode: s.mode,
                          token: s.inviteToken!,
                          expiresAt: s.expiresAt,
                          wajibSelfie: Boolean(s.wajibSelfie),
                        });
                        const ok = await salinTeks(pesan);
                        notify(ok ? "Pesan undangan disalin. Siap ditempel ke chat pelamar." : "Gagal menyalin pesan.", ok ? "positive" : "warning");
                      }}
                    >
                      Salin Pesan
                    </Button>
                    <Button
                      variant="tinted"
                      size="sm"
                      icon={<MessageCircle />}
                      onClick={() =>
                        bukaWa(
                          s.wa,
                          buildInviteWaMessage({
                            nama: s.nama,
                            posisi: s.posisi,
                            mode: s.mode,
                            token: s.inviteToken!,
                            expiresAt: s.expiresAt,
                            wajibSelfie: Boolean(s.wajibSelfie),
                          })
                        )
                      }
                    >
                      Kirim ke WA
                    </Button>
                    <Button
                      variant="gray"
                      size="sm"
                      icon={<Copy />}
                      onClick={async () => {
                        const ok = await salinTeks(buildExamUrl(s.inviteToken!));
                        notify(ok ? "Link tes disalin." : "Gagal menyalin.", ok ? "positive" : "warning");
                      }}
                    >
                      Salin Link
                    </Button>
                    <Button variant="destructive" size="sm" icon={<Ban />} onClick={() => handleRevokeSession(s)}>
                      Batalkan Link
                    </Button>
                  </div>
                )}
              </Card>

              {/* Peringatan Perangkat Sama / Anti-Cheating Daftar Berulang */}
              {s.sameDeviceWarning && s.sameDeviceWarning.count > 0 && (
                <Notice tone="warning">
                  <div className="space-y-1">
                    <p className="font-semibold text-label">Indikasi Perangkat Sama (Anti-Cheating)</p>
                    <p className="text-caption text-label leading-relaxed">
                      HP/browser ini juga pernah dipakai mendaftar dengan identitas lain
                      {s.sameDeviceWarning.otherNames?.length ? ` (${s.sameDeviceWarning.otherNames.join(", ")})` : ""}. Pastikan cek e-KTP asli saat interview.
                    </p>
                  </div>
                </Notice>
              )}

              {/* Ringkasan Seleksi Tahap 1 Administrasi */}
              {s.screening && (
                <Card
                  title="Hasil seleksi Tahap 1 (Administrasi)"
                  subtitle={
                    s.screening.passed
                      ? s.screening.prioritasUmur
                        ? `Lolos syarat awal · Prioritas umur ${s.screening.umur} thn`
                        : `Lolos syarat awal${s.screening.umur !== null ? ` · Umur ${s.screening.umur} thn` : ""}`
                      : `Tidak lolos (${s.screening.failedReasons.length} syarat belum terpenuhi)`
                  }
                  icon={s.screening.passed ? <CheckCircle2 /> : <ShieldAlert />}
                  iconColor={s.screening.passed ? "green" : "red"}
                >
                  <div className="space-y-3">
                    {s.screening.failedReasons.length > 0 && (
                      <div className={cx(tile, "p-3 space-y-1")}>
                        <p className="text-caption font-semibold text-negative">Alasan gugur Tahap 1 (hanya terlihat Owner):</p>
                        <ul className="list-disc pl-4 space-y-1 text-caption text-label">
                          {s.screening.failedReasons.map((r, i) => (
                            <li key={i}>{r}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {s.screening.considerations.length > 0 && (
                      <div className={cx(tile, "p-3 space-y-1")}>
                        <p className="text-caption font-semibold text-warning">Catatan pertimbangan Owner:</p>
                        <ul className="list-disc pl-4 space-y-1 text-caption text-label">
                          {s.screening.considerations.map((c, i) => (
                            <li key={i}>{c}</li>
                          ))}
                        </ul>
                      </div>
                    )}
                    {s.screening.failedReasons.length === 0 && s.screening.considerations.length === 0 && (
                      <p className="text-subhead text-positive font-medium">
                        Semua syarat utama terpenuhi tanpa catatan pertimbangan.
                      </p>
                    )}
                  </div>
                </Card>
              )}

              {/* Bendera Bahaya / Fatal Red Flags */}
              {sc && (sc.fatalFlags.length > 0 || sc.lieScaleFlag || sc.timingFlags.length > 0) && (
                <Notice tone="negative">
                  <div className="space-y-1.5">
                    <p className="font-semibold text-label">Temuan Kritis & Indikasi Risiko</p>
                    <ul className="list-disc pl-4 space-y-1 text-caption text-label">
                      {sc.fatalFlags.map((f, i) => (
                        <li key={`f-${i}`}>{f}</li>
                      ))}
                      {sc.lieScaleFlag && (
                        <li>
                          <b>Lie Scale Tinggi ({sc.lieScaleHits} hit):</b> pelamar memilih jawaban terlalu sempurna (indikasi pencitraan / dibantu AI).
                        </li>
                      )}
                      {sc.timingFlags.map((t, i) => (
                        <li key={`t-${i}`}>{t}</li>
                      ))}
                    </ul>
                  </div>
                </Notice>
              )}

              {/* 4 Pilar Skor + Konsistensi */}
              {sc && (
                <Card title="Rincian skor 4 pilar & psikometri">
                  <div className="grid grid-cols-2 gap-2.5">
                    <StatTile
                      label="Integritas"
                      accent={sc.integritas >= 80 ? "green" : sc.integritas >= 70 ? "orange" : "red"}
                      value={<TileValue tone={sc.integritas >= 80 ? "positive" : sc.integritas < 70 ? "negative" : "warning"}>{sc.integritas}</TileValue>}
                      sub={`Konsistensi cermin ${sc.consistencyPairsMatched}/${sc.consistencyPairsTotal}`}
                      progress={sc.integritas / 100}
                    />
                    <StatTile
                      label="Situasi Toko"
                      accent="teal"
                      value={<TileValue>{sc.psikologiSjt}</TileValue>}
                      sub="Penalaran SJT harian"
                      progress={sc.psikologiSjt / 100}
                    />
                    <StatTile
                      label="Ketelitian Kasir"
                      accent="blue"
                      value={<TileValue>{sc.ketelitian}</TileValue>}
                      sub="Hitung & cek angka unik"
                      progress={sc.ketelitian / 100}
                    />
                    <StatTile
                      label="Konsol & Game"
                      accent="indigo"
                      value={<TileValue>{sc.teknisPs}</TileValue>}
                      sub="PS3/PS4/PS5 & posisi"
                      progress={sc.teknisPs / 100}
                    />
                  </div>

                  <div className="mt-3.5 pt-3 border-t border-sep grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                    <div className={cx(tile, "p-2.5")}>
                      <p className="text-caption2 text-label-2">Trust Score</p>
                      <p className={cx("text-headline font-bold tabular-nums", sc.trustScore >= 80 ? "text-positive" : sc.trustScore < 60 ? "text-negative" : "text-warning")}>
                        {sc.trustScore}%
                      </p>
                    </div>
                    <div className={cx(tile, "p-2.5")}>
                      <p className="text-caption2 text-label-2">Terjawab</p>
                      <p className="text-headline font-bold tabular-nums text-label">
                        {sc.answeredCount}/{sc.totalQuestions}
                      </p>
                    </div>
                    <div className={cx(tile, "p-2.5")}>
                      <p className="text-caption2 text-label-2">Durasi</p>
                      <p className="text-headline font-bold tabular-nums text-label">{fmtDurasi(sc.totalDurationSec)}</p>
                    </div>
                    <div className={cx(tile, "p-2.5")}>
                      <p className="text-caption2 text-label-2">Lie Scale</p>
                      <p className={cx("text-headline font-bold tabular-nums", sc.lieScaleFlag ? "text-negative" : "text-positive")}>
                        {sc.lieScaleFlag ? "Curiga" : "Wajar"}
                      </p>
                    </div>
                  </div>
                </Card>
              )}

              </>)}
              {bagianDetail === "DATA" && (<>
              {/* Kartu CV Pelamar (Firebase Storage — Hemat Server) */}
              {(s.hasCv || s.cvMeta || s.cvDeletedAt) && (
                <Card
                  title="Curriculum Vitae (CV)"
                  subtitle={
                    s.hasCv && s.cvMeta
                      ? `${s.cvMeta.fileName} · ${formatUkuranBytes(s.cvMeta.sizeBytes)}`
                      : "File CV sudah dibersihkan"
                  }
                  icon={<FileText />}
                  iconColor="indigo"
                >
                  {s.hasCv && s.cvMeta ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        variant="filled"
                        size="sm"
                        icon={<Eye />}
                        loading={loadingCv}
                        onClick={() => handleOpenCv(s, false)}
                      >
                        {s.cvMeta.contentType.startsWith("image/") ? "Lihat CV" : "Buka PDF CV"}
                      </Button>
                      <Button
                        variant="gray"
                        size="sm"
                        icon={<Download />}
                        loading={loadingCv}
                        onClick={() => handleOpenCv(s, true)}
                      >
                        Unduh
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        icon={<Trash2 />}
                        loading={deletingCv}
                        onClick={() => handleDeleteCv(s)}
                      >
                        Hapus CV
                      </Button>
                    </div>
                  ) : (
                    <p className="text-caption text-label-2">
                      File CV telah dihapus otomatis/manual{s.cvDeletedAt ? ` pada ${fmtTanggalJam(s.cvDeletedAt)} WIB` : ""} untuk menghemat kapasitas server.
                    </p>
                  )}
                </Card>
              )}

              {/* Kartu Verifikasi NIK & Anti Daftar Berulang */}
              {(s.nikMask || s.nikMeta) && (
                <Card
                  title="Identitas NIK (Anti-Duplikat)"
                  subtitle={s.nikMeta?.kabKota || s.nikMeta?.provinsi || "Terverifikasi format 16 digit"}
                  icon={<ShieldCheck />}
                  iconColor={s.nikMeta?.dobMatchesNik === false ? "red" : "green"}
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-caption text-label-2">Nomor NIK</p>
                        <p className="font-mono text-headline font-bold text-label tracking-wider">
                          {revealedNik || s.nikMask || "—"}
                        </p>
                      </div>
                      <Button
                        variant="gray"
                        size="sm"
                        icon={revealedNik ? <EyeOff /> : <Eye />}
                        loading={loadingNik}
                        onClick={() => handleRevealNik(s)}
                      >
                        {revealedNik ? "Sembunyikan" : "Tampilkan NIK"}
                      </Button>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {s.nikMeta?.kabKota && <Pill color="blue">KTP {s.nikMeta.kabKota}</Pill>}
                      {!s.nikMeta?.kabKota && s.nikMeta?.provinsi && <Pill color="gray">KTP Prov. {s.nikMeta.provinsi}</Pill>}
                      {s.nikMeta?.gender && (
                        <Pill color="indigo">{s.nikMeta.gender === "L" ? "Laki-laki (NIK)" : "Perempuan (NIK)"}</Pill>
                      )}
                      {s.nikMeta?.dobMatchesNik === true && <Pill tone="positive">Tgl Lahir Cocok dgn NIK</Pill>}
                      {s.nikMeta?.dobMatchesNik === false && (
                        <Pill tone="negative">
                          Tgl Lahir BEDA dgn NIK ({s.nikMeta.nikDobYmd || "?"})
                        </Pill>
                      )}
                    </div>

                    {s.reapplyAllowedAt ? (
                      <p className="text-caption text-positive">
                        Kunci daftar ulang sudah dibuka pada {fmtTanggalJam(s.reapplyAllowedAt)} WIB.
                      </p>
                    ) : (
                      s.source === "SELF_APPLY" && (
                        <div className="pt-2 border-t border-sep">
                          <Button
                            variant="gray"
                            size="sm"
                            icon={<Unlock />}
                            loading={allowingReapply}
                            onClick={() => handleAllowReapply(s)}
                          >
                            Izinkan Daftar Ulang (Buka Kunci NIK/WA)
                          </Button>
                        </div>
                      )
                    )}
                  </div>
                </Card>
              )}

              {/* Foto Selfie Verifikasi & Info Perangkat */}
              {(s.hasSelfie || s.gpsCheck || s.deviceInfo) && (
                <Card title="Identitas selfie & perangkat" icon={<Camera />} iconColor="teal">
                  <div className="flex flex-col sm:flex-row gap-4 items-start">
                    {s.hasSelfie && (
                      <div className="shrink-0">
                        {loadingSelfie ? (
                          <div className={cx(tile, "h-28 w-28 flex items-center justify-center")}>
                            <Spinner size="sm" />
                          </div>
                        ) : selfieUrl ? (
                          <button
                            type="button"
                            onClick={() => setPreviewSelfieOpen(true)}
                            className="h-28 w-28 overflow-hidden rounded-tile ring-1 ring-edge hover:opacity-90 transition-opacity"
                          >
                            <img src={selfieUrl} alt={`Selfie ${s.nama}`} className="h-full w-full object-cover" loading="lazy" decoding="async" />
                          </button>
                        ) : (
                          <div className={cx(tile, "h-28 w-28 flex items-center justify-center text-caption text-label-3 p-2 text-center")}>
                            Foto sudah dihapus otomatis
                          </div>
                        )}
                      </div>
                    )}
                    <div className="min-w-0 flex-1 w-full">
                      <LineList>
                        <LineItem
                          label="Perangkat"
                          value={s.deviceInfo?.isIos ? "iPhone / iPad (iOS)" : s.deviceInfo?.isAndroid ? "HP Android" : "Laptop / Browser"}
                          note={s.deviceInfo?.screen ? `Layar ${s.deviceInfo.screen}` : undefined}
                        />
                        {s.gpsCheck && (
                          <LineItem
                            label="Verifikasi Lokasi Toko"
                            value={`${s.gpsCheck.distanceMeters} m (±${s.gpsCheck.accuracy}m)`}
                            tone={s.gpsCheck.matched ? "positive" : "negative"}
                          />
                        )}
                        <LineItem label="Mulai tes" value={fmtTanggalJam(s.startedAt)} />
                        <LineItem label="Selesai tes" value={fmtTanggalJam(s.completedAt || s.terminatedAt)} />
                      </LineList>
                    </div>
                  </div>
                </Card>
              )}

              {/* Data Profil & Kelayakan Posisi */}
              {s.profil && (
                <Card title="Data kelayakan posisi" icon={<UserCheck />} iconColor="blue">
                  {sc && sc.profileFlags.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mb-3">
                      {sc.profileFlags.map((pf, i) => (
                        <Pill key={i} tone={pf.tone === "bad" ? "negative" : "warning"}>
                          {pf.label}
                        </Pill>
                      ))}
                    </div>
                  )}
                  <div className="divide-y divide-sep">
                    {posFields.map((f) => {
                      const rawVal = String((s.profil as any)?.[f.key] || "");
                      if (f.key === "kabupatenLain" && !rawVal) return null;
                      let tone: "ok" | "warn" | "bad" = f.tipe === "select" ? toneJawabanProfil(f.key, rawVal) : "ok";
                      if (f.key === "tanggalLahir") {
                        const umur = hitungUmurTahun(rawVal);
                        if (umur !== null) {
                          if ((konfig.umurMin && umur < konfig.umurMin) || (konfig.umurMaks && umur > konfig.umurMaks)) {
                            tone = "bad";
                          }
                        }
                      }
                      return (
                        <div key={f.key} className="py-2.5 space-y-0.5">
                          <p className="text-caption text-label-2 leading-snug">{f.label}</p>
                          <p
                            className={cx(
                              "text-subhead font-semibold leading-snug",
                              tone === "bad" ? "text-negative" : tone === "warn" ? "text-warning" : "text-label"
                            )}
                          >
                            {labelJawabanProfil(f.key, rawVal)}
                          </p>
                        </div>
                      );
                    })}
                    {s.profil.catatanTambahan && (
                      <div className="py-2.5 space-y-0.5">
                        <p className="text-caption text-label-2">Catatan pelamar</p>
                        <p className="text-subhead text-label whitespace-pre-wrap leading-relaxed">{s.profil.catatanTambahan}</p>
                      </div>
                    )}
                  </div>
                </Card>
              )}

              </>)}
              {bagianDetail === "JAWABAN" && (<>
              {/* Jawaban Esai Singkat */}
              {essays.length > 0 && (
                <Card title="Jawaban singkat pelamar" icon={<FileText />} iconColor="indigo">
                  <div className="space-y-3.5">
                    {essays.map((es, idx) => (
                      <div key={es.questionId} className={cx(tile, "p-3.5 space-y-2")}>
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-caption font-semibold text-label-2">Pertanyaan #{idx + 1}</span>
                          {es.typingMetrics && (
                            <Pill tone={es.typingMetrics.suspiciousJump || es.typingMetrics.pasteBlocked > 0 ? "warning" : "positive"}>
                              {es.typingMetrics.suspiciousJump || es.typingMetrics.pasteBlocked > 0
                                ? `Curiga tempel (lonjakan ${es.typingMetrics.maxJump} kar)`
                                : `Ketikan natural (${es.typingMetrics.keystrokes} ketik)`}
                            </Pill>
                          )}
                        </div>
                        <p className="text-caption text-label-2 leading-snug">{es.pertanyaan}</p>
                        <p className="text-subhead text-label whitespace-pre-wrap leading-relaxed">
                          {es.essayText?.trim() || "(Kosong / habis waktu)"}
                        </p>
                      </div>
                    ))}
                  </div>
                </Card>
              )}

              {/* Log Pengawasan Layar (Anti-Cheat) */}
              {(s.status === "COMPLETED" || s.status === "TERMINATED" || s.status === "IN_PROGRESS") && (
                <Card
                  title="Log pengawasan layar"
                  subtitle={`Peringatan tercatat: ${s.strikeCount || 0} dari batas ${s.maxStrikes || 3}`}
                  icon={<AlertTriangle />}
                  iconColor={(s.violations?.length || 0) > 0 ? "orange" : "green"}
                >
                  {!s.violations || s.violations.length === 0 ? (
                    <p className="text-subhead text-positive font-medium">
                      Bersih — tidak ada aktivitas keluar layar, split-screen, maupun salin teks.
                    </p>
                  ) : (
                    <div className="divide-y divide-sep">
                      {s.violations.map((v, idx) => (
                        <div key={idx} className="py-2.5 flex items-start justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            <p className="text-subhead text-label leading-snug">{v.detail || v.type}</p>
                            <p className="mt-0.5 text-caption text-label-2">
                              {fmtTanggalJam(v.at)} · Soal #{(v.questionIndex ?? 0) + 1}
                            </p>
                          </div>
                          <Pill tone={v.countedAsStrike ? "negative" : "warning"}>
                            {v.countedAsStrike ? "Strike" : "Catatan"}
                          </Pill>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              )}

              </>)}
              {bagianDetail === "INTERVIEW" && (<>
              {/* Keputusan & Catatan Owner */}
              {(() => {
                const decMeta = DECISION_WA_META[ownerDecisionDraft];
                const currentSched = buildCurrentSchedule(ownerDecisionDraft);
                const decLabel =
                  ownerDecisionDraft === "INTERVIEW"
                    ? interviewModeDraft === "DARING"
                      ? "Interview Daring"
                      : "Interview Toko"
                    : decMeta.label;
                const decBtnLabel =
                  ownerDecisionDraft === "INTERVIEW"
                    ? interviewModeDraft === "DARING"
                      ? "Chat WA · Interview Daring"
                      : "Chat WA · Interview Toko"
                    : decMeta.buttonLabel;
                const isDiterima = ownerDecisionDraft === "DITERIMA";
                const kontrakSigned = isDiterima && Boolean(s.kontrakDitandatanganiAt);
                const currentKontrak = buildKontrakSchedule();
                const decMsg = buildDecisionWaMessage({
                  nama: s.nama,
                  posisi: s.posisi,
                  decision: ownerDecisionDraft,
                  sessionStatus: s.status,
                  interviewSchedule: currentSched,
                  jadwalKontrak: currentKontrak,
                  kontrakSigned,
                  linkBerkas: infoKontrak?.id === s.id ? infoKontrak.link : null,
                });
                const savedSched = s.interviewSchedule || null;
                const schedChanged =
                  ((ownerDecisionDraft === "INTERVIEW" || ownerDecisionDraft === "TES_TOKO") &&
                    JSON.stringify(currentSched) !== JSON.stringify(savedSched)) ||
                  (isDiterima && JSON.stringify(currentKontrak) !== JSON.stringify(s.jadwalKontrak || null));
                const hasUnsavedDecision =
                  ownerDecisionDraft !== (s.ownerDecision || "BELUM") ||
                  ownerNotesDraft.trim() !== (s.ownerNotes || "") ||
                  schedChanged;
                const handleOpenDecisionWa = () => {
                  if (hasUnsavedDecision) {
                    updateDoc(doc(db, "rekrutmen_sessions", s.id), buildReviewPatch(ownerDecisionDraft)).catch(() =>
                      notify("Pesan dibuka, tapi keputusan gagal tersimpan. Ketuk Simpan keputusan.", "warning")
                    );
                  }
                  bukaWa(s.wa, decMsg);
                };
                const jadwalLewat = isDiterima
                  ? jadwalSudahLewat(kontrakTanggalDraft, kontrakJamDraft)
                  : (ownerDecisionDraft === "INTERVIEW" || ownerDecisionDraft === "TES_TOKO") &&
                    jadwalSudahLewat(interviewTanggalDraft, interviewJamDraft);
                const tesSelesai = s.status !== "PENDING" && !(s.status === "IN_PROGRESS" && !isStaleInProgress(s));
                const bolehTesToko =
                  s.mode === "REMOTE" && tesSelesai && ownerDecisionDraft !== "DITERIMA" && ownerDecisionDraft !== "DITOLAK";
                const bolehJadikanPegawai = Boolean(onBukaPegawai) && s.ownerDecision === "DITERIMA";

                return (
                  <Card title="Keputusan & tindak lanjut owner">
                    <div className="space-y-3">
                      <SelectField
                        label="Status keputusan"
                        value={ownerDecisionDraft}
                        onChange={(e) => setOwnerDecisionDraft(e.target.value as KeputusanOwner)}
                      >
                        {KEPUTUSAN_OPTIONS.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.label}
                          </option>
                        ))}
                      </SelectField>

                      {/* Opsi Jadwal & Metode Interview (Daring / Langsung ke Toko) */}
                      {ownerDecisionDraft === "INTERVIEW" && (
                        <div className={cx(tile, "p-3.5 space-y-3")}>
                          <div className="space-y-1.5">
                            <FieldLabel className="mb-0">Metode interview</FieldLabel>
                            <SubTabs
                              size="sm"
                              ariaLabel="Metode interview"
                              value={interviewModeDraft}
                              onChange={(next) => {
                                setInterviewModeDraft(next);
                                saveDefaultInterviewMode(next);
                              }}
                              options={[
                                { key: "DARING", label: "Daring (Online)" },
                                { key: "TOKO", label: "Langsung ke Toko" },
                              ]}
                            />
                          </div>

                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 desk:grid-cols-1 desk:gap-1.5">
                            <DateField label="Tanggal interview" value={interviewTanggalDraft} onChange={setInterviewTanggalDraft} />
                            <TimeField label="Jam (WIB)" value={interviewJamDraft} onChange={setInterviewJamDraft} />
                          </div>

                          {interviewModeDraft === "DARING" && (
                            <TextField
                              label="Media / Link daring (opsional)"
                              placeholder="Kosong = Video Call WA, atau tempel link Meet/Zoom"
                              value={interviewMediaDraft}
                              onChange={(e) => setInterviewMediaDraft(e.target.value)}
                            />
                          )}
                        </div>
                      )}

                      {/* Opsi Jadwal Tes Ulang di Toko */}
                      {ownerDecisionDraft === "TES_TOKO" && (
                        <div className={cx(tile, "p-3.5 space-y-2.5")}>
                          <FieldLabel className="mb-0">Jadwal tes di toko (opsional)</FieldLabel>
                          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 desk:grid-cols-1 desk:gap-1.5">
                            <DateField label="Tanggal" value={interviewTanggalDraft} onChange={setInterviewTanggalDraft} />
                            <TimeField label="Jam (WIB)" value={interviewJamDraft} onChange={setInterviewJamDraft} />
                          </div>
                        </div>
                      )}

                      {/* Diterima kerja: tinggal tanda tangan kontrak di toko */}
                      {isDiterima && (
                        <div className={cx(tile, "p-3.5 space-y-3")}>
                          <div className="flex items-start gap-2.5">
                            <FilePen className="mt-0.5 h-4 w-4 shrink-0 text-positive" aria-hidden />
                            <div className="min-w-0">
                              <p className="text-subhead font-semibold text-label">Tanda tangan kontrak di toko</p>
                              <p className="text-caption text-label-2">
                                Pesan WA mengundang datang ke URBAN Gaming beserta link Maps.{" "}
                                <a href={LINK_MAPS_URBAN} target="_blank" rel="noreferrer" className="text-tint">
                                  Cek Maps
                                </a>
                              </p>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2.5 desk:grid-cols-1 desk:gap-1.5">
                            <DateField label="Tanggal datang" value={kontrakTanggalDraft} onChange={setKontrakTanggalDraft} />
                            <TimeField label="Jam (WIB)" value={kontrakJamDraft} onChange={setKontrakJamDraft} />
                          </div>
                          <p className="text-caption text-label-2">
                            Kosongkan bila ingin pelamar yang memilih waktunya.
                            {(kontrakTanggalDraft || kontrakJamDraft) && (
                              <button type="button" onClick={() => { setKontrakTanggalDraft(""); setKontrakJamDraft(""); }} className="ml-1.5 font-semibold text-tint">Kosongkan</button>
                            )}
                          </p>

                          <div className="flex items-center justify-between gap-3 border-t border-sep pt-3">
                            <div className="min-w-0">
                              <p className="text-subhead font-medium text-label">Kontrak sudah ditandatangani</p>
                              <p className="text-caption text-label-2">
                                {kontrakSigned
                                  ? `Ditandatangani ${fmtTanggalJam(s.kontrakDitandatanganiAt)} WIB · lanjut Jadikan pegawai`
                                  : "Nyalakan setelah kontrak ditandatangani di toko."}
                              </p>
                            </div>
                            <Toggle
                              on={kontrakSigned}
                              disabled={savingKontrak}
                              onChange={handleToggleKontrak}
                              label="Kontrak sudah ditandatangani"
                            />
                          </div>
                        </div>
                      )}

                      {/* R13: kontrak kerja PDF + berkas pegawai baru */}
                      {isDiterima && s.ownerDecision === "DITERIMA" && (
                        <div className={cx(tile, "p-3.5")}>
                          <PanelKontrakBerkas sesi={s} onInfo={(i) => setInfoKontrak({ ...i, id: s.id })} />
                        </div>
                      )}

                      {jadwalLewat && (
                        <Notice tone="warning">Tanggal atau jam jadwal sudah lewat. Periksa lagi sebelum mengirim pesan.</Notice>
                      )}

                      <TextAreaField
                        label="Catatan pribadi owner (hasil interview / kesan)"
                        placeholder="Contoh: Orangnya sopan, siap shift sore, lanjut tes ulang 5 menit di toko besok jam 14.00."
                        rows={3}
                        value={ownerNotesDraft}
                        onChange={(e) => setOwnerNotesDraft(e.target.value)}
                      />

                      <Button variant="filled" size="md" block loading={savingReview} onClick={handleSaveReview}>
                        Simpan Keputusan
                      </Button>

                      {/* Pratinjau otomatis template pesan WA sesuai keputusan yang dipilih */}
                      <div className={cx(tile, "p-3 space-y-1.5")}>
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-caption font-semibold text-label-2">Template pesan WhatsApp</p>
                          <Pill tone={decMeta.tone}>{decLabel}</Pill>
                        </div>
                        <p className="text-caption text-label whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto select-all">
                          {decMsg}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-sep grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Button
                          variant="tinted"
                          size="md"
                          icon={<MessageCircle />}
                          onClick={handleOpenDecisionWa}
                        >
                          {kontrakSigned ? "Chat WA · Sambut Pegawai Baru" : decBtnLabel}
                        </Button>

                        <Button
                          variant="gray"
                          size="md"
                          icon={<Copy />}
                          onClick={async () => {
                            const ok = await salinTeks(decMsg);
                            notify(
                              ok ? `Template "${decLabel}" disalin. Siap ditempel ke WhatsApp.` : "Gagal menyalin pesan.",
                              ok ? "positive" : "warning"
                            );
                          }}
                        >
                          Salin Pesan
                        </Button>

                        {bolehTesToko && (
                          <Button
                            variant="tinted"
                            size="md"
                            icon={<MapPin />}
                            onClick={() => {
                              setSelectedId(null);
                              openInviteModal({
                                nama: s.nama,
                                wa: s.wa,
                                posisi: s.posisi,
                                mode: "ONSITE",
                                parentSessionId: s.id,
                              });
                            }}
                          >
                            Buat Tes Ulang Toko (5 mnt)
                          </Button>
                        )}

                        {bolehJadikanPegawai && onBukaPegawai && (
                          <Button
                            variant={s.kontrakDitandatanganiAt ? "filled" : "tinted"}
                            size="md"
                            icon={<UserPlus />}
                            disabled={!(infoKontrak?.id === s.id && infoKontrak.lengkap)}
                            onClick={() => {
                              setSelectedId(null);
                              onBukaPegawai();
                              notify(`Buka tab Akun di menu Pegawai untuk mendaftarkan akun ${s.nama}.`, "info");
                            }}
                          >
                            Jadikan pegawai
                          </Button>
                        )}
                        {bolehJadikanPegawai && onBukaPegawai && !(infoKontrak?.id === s.id && infoKontrak.lengkap) && (
                          <p className="-mt-1 text-center text-caption text-label-2">
                            Jadikan pegawai terbuka setelah {infoKontrak?.id === s.id ? infoKontrak.kurang.join(", ") : "kontrak & berkas"} lengkap.
                          </p>
                        )}

                        <Button
                          variant="destructive"
                          size="md"
                          icon={<Trash2 />}
                          onClick={() => handleDeleteSession(s)}
                        >
                          Hapus data
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })()}
              </>)}
            </div>
          );
        })() : null;

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      {(() => {
        const seg = (
          <SubTabs
            ariaLabel="Bagian halaman rekrutmen"
            value={subTab}
            onChange={setSubTab}
            options={[
              { key: "PESERTA", label: "Peserta" },
              { key: "BANK", label: "Bank soal" },
              { key: "ATURAN", label: "Aturan" },
            ]}
          />
        );
        return mac ? <ToolbarSlot><div className="order-1">{seg}</div></ToolbarSlot> : seg;
      })()}

      {/* ================= TAB 1: PESERTA ================= */}
      {subTab === "PESERTA" && (() => {
        const tiles = [
          { key: "SEMUA", title: "Semua", value: stats.total, sub: "pelamar", cls: "text-label" },
          { key: "SIAP", title: "Siap", value: stats.recommend, sub: "siap interview", cls: stats.recommend ? "text-positive" : "text-label" },
          { key: "MENUNGGU", title: "Aktif", value: stats.activeOrPending, sub: "tes / tunggu", cls: "text-tint" },
          { key: "GUGUR", title: "Gugur", value: stats.rejected, sub: "gugur / tolak", cls: stats.rejected ? "text-negative" : "text-label" },
        ];
        const nadaIkon = (t: string) => (t === "positive" ? "green" : t === "negative" ? "red" : t === "warning" ? "orange" : t === "tint" ? "blue" : "gray") as any;
        const kosong = (
          <EmptyState icon={<Users />} title={sessions.length ? "Tidak ada pelamar yang cocok" : "Belum ada peserta"}>
            {sessions.length ? "Ubah filter status atau kata kunci pencarian." : <>Ketuk <b>Undang</b> untuk membuat link tes khusus 1x pakai dan langsung kirim ke WhatsApp pelamar.</>}
          </EmptyState>
        );
        const sub = (s: SesiRekrutmen) => {
          const umur = hitungUmurTahun(s.profil?.tanggalLahir);
          const kec = s.profil?.kecamatan ? ` · ${s.profil.kecamatan}` : "";
          return `${POSISI_MAP[s.posisi]?.pendek || s.posisi}${umur !== null ? ` · ${umur} thn` : ""}${kec}${s.mode === "ONSITE" ? " · Tes toko" : ""}`;
        };
        const skor = (s: SesiRekrutmen) =>
          s.scores
            ? `Skor ${s.scores.totalGabungan} · Trust ${s.scores.trustScore}%`
            : s.status === "SCREENING_REJECTED" && s.screening?.failedReasons?.[0]
            ? s.screening.failedReasons[0]
            : formatWa(s.wa);
        const unread = (s: SesiRekrutmen) =>
          (s.status === "COMPLETED" || s.status === "TERMINATED" || s.status === "SCREENING_PASSED") &&
          s.ownerReviewed === false;

        /* ── Mac: 3 kolom ala Mail ── */
        if (mac) {
          const idx = filteredSessions.findIndex((x) => x.id === selectedId);
          const s = selectedSession;
          return (
            <>
              <div className="flex h-[calc(100vh-52px-40px)] min-h-[480px] overflow-hidden rounded-card apple-card shadow-card ring-1 ring-edge">
                <aside
                  className="flex w-[340px] shrink-0 flex-col border-r border-sep outline-none"
                  tabIndex={0}
                  aria-label="Daftar pelamar"
                  onKeyDown={(e) => {
                    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                      e.preventDefault();
                      const n = Math.max(0, Math.min(filteredSessions.length - 1, idx + (e.key === "ArrowDown" ? 1 : -1)));
                      if (filteredSessions[n]) setSelectedId(filteredSessions[n].id);
                    }
                  }}
                >
                  <div className="space-y-2 border-b border-sep p-2.5">
                    <div className="flex items-center gap-1.5">
                      <SearchField value={cari} onChange={setCari} inputId="cari-rekrutmen" placeholder="Cari nama, WA, area" className="min-w-0 flex-1" />
                      <Button variant="gray" size="sm" icon={<Link2 />} onClick={() => setLinkLokerOpen(true)}>Link</Button>
                      <Button variant="filled" size="sm" icon={<Plus />} onClick={() => openInviteModal()}>Undang</Button>
                    </div>
                    <SubTabs<FilterPeserta>
                      size="sm"
                      ariaLabel="Saring status peserta"
                      value={filterPeserta}
                      onChange={setFilterPeserta}
                      options={[
                        { key: "SEMUA", label: "Semua" },
                        { key: "SIAP", label: "Siap" },
                        { key: "MENUNGGU", label: "Aktif" },
                        { key: "GUGUR", label: "Gugur" },
                      ]}
                    />
                  </div>
                  <div className="min-h-0 flex-1 overflow-y-auto">
                    {loadingSessions ? (
                      <div className="flex justify-center py-10"><Spinner label="Memuat daftar pelamar..." /></div>
                    ) : filteredSessions.length === 0 ? (
                      <div className="p-4">{kosong}</div>
                    ) : (
                      filteredSessions.map((x) => {
                        const pill = pillDaftar(x);
                        const aktif = x.id === selectedId;
                        const prio = isPrioritasUmur(x, konfig);
                        return (
                          <button
                            key={x.id}
                            type="button"
                            onClick={() => setSelectedId(x.id)}
                            className={cx("block w-full border-b border-sep px-3 py-2 text-left transition-colors", aktif ? "bg-tint text-white" : "hover:bg-fill/60")}
                          >
                            <span className="flex items-center gap-1.5">
                              {unread(x) && <span className={cx("h-2 w-2 shrink-0 rounded-full", aktif ? "bg-white" : "bg-tint")} aria-label="Baru" />}
                              <span className={cx("min-w-0 flex-1 truncate text-body font-semibold", aktif ? "text-white" : "text-label")}>{x.nama}</span>
                              {prio && (
                                <span
                                  className={cx(
                                    "shrink-0 rounded-full px-1.5 py-0.5 text-caption2 font-semibold",
                                    aktif ? "bg-white/20 text-white" : "bg-positive/15 text-positive"
                                  )}
                                >
                                  ≤{konfig.umurPrioritasMaks || 25}
                                </span>
                              )}
                              <span className={cx("shrink-0 text-caption tabular-nums", aktif ? "text-white/80" : "text-label-2")}>{x.scores ? x.scores.totalGabungan : ""}</span>
                            </span>
                            <span className={cx("mt-0.5 flex items-center justify-between gap-2 text-callout", aktif ? "text-white/85" : "text-label-2")}>
                              <span className="min-w-0 truncate">{sub(x)}</span>
                              {aktif ? <span className="shrink-0 text-caption">{pill.label}</span> : <Pill tone={pill.tone}>{pill.label}</Pill>}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </aside>

                <section className="flex min-w-0 flex-1 flex-col" aria-label="Rapor pelamar">
                  {s ? (
                    <>
                      <div className="flex h-12 shrink-0 items-center gap-3 border-b border-sep px-4">
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-headline text-label">{s.nama}</div>
                          <div className="truncate text-caption text-label-2">{POSISI_MAP[s.posisi]?.label || s.posisi} · {formatWa(s.wa)}</div>
                        </div>
                        {s.hasCv && (
                          <Button variant="gray" size="sm" icon={<FileText />} loading={loadingCv} onClick={() => handleOpenCv(s, false)}>
                            CV
                          </Button>
                        )}
                        <Button variant="gray" size="sm" onClick={() => bukaWa(s.wa, "")}>Chat WA</Button>
                        <Button variant="filled" size="sm" onClick={() => setBagianDetail("INTERVIEW")}>Keputusan…</Button>
                      </div>
                      <div className="min-h-0 flex-1 overflow-y-auto p-4">{isiDetailPelamar}</div>
                    </>
                  ) : (
                    <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                      <Users className="h-8 w-8 text-label-3" />
                      <p className="text-callout text-label-2">Pilih pelamar untuk membuka rapor.</p>
                      <p className="text-caption text-label-3">↑ ↓ untuk pindah pelamar</p>
                    </div>
                  )}
                </section>
              </div>
              <InspectorIsi bawaan>
                <div className="space-y-3 p-3">
                  <div className="flex items-center gap-2 text-headline text-label"><UserCheck className="h-4 w-4 text-label-2" />Seleksi calon karyawan</div>
                  <ListGroup>
                    <ListRow title="Total pelamar" value={String(stats.total)} />
                    <ListRow title="Siap interview" value={String(stats.recommend)} />
                    <ListRow title="Aktif / tunggu" value={String(stats.activeOrPending)} />
                    <ListRow title="Gugur / tolak" value={String(stats.rejected)} />
                  </ListGroup>
                  <div className={cx(tile, "p-2.5 space-y-1.5")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-caption font-semibold text-label">Pendaftaran mandiri</span>
                      <Pill tone={konfig.pendaftaranAktif !== false && posisiDibukaAktif.length > 0 ? "positive" : "neutral"}>
                        {konfig.pendaftaranAktif !== false && posisiDibukaAktif.length > 0 ? "Dibuka" : "Ditutup"}
                      </Pill>
                    </div>
                    <p className="text-caption text-label-2 leading-snug">
                      {posisiDibukaAktif.length > 0
                        ? posisiDibukaAktif.map((p) => POSISI_MAP[p].pendek).join(", ")
                        : "Belum ada posisi dibuka"}
                    </p>
                  </div>
                  <div className="flex flex-col gap-2">
                    <Button variant="filled" size="sm" icon={<Link2 />} onClick={() => setLinkLokerOpen(true)}>Link pendaftaran (?lamar)</Button>
                    <Button variant="gray" size="sm" icon={<Plus />} onClick={() => openInviteModal()}>Undang manual</Button>
                  </div>
                </div>
              </InspectorIsi>
            </>
          );
        }

        /* ── HP & tablet ── */
        return (
          <>
            <div className="flex items-center gap-2 px-1">
              <span className="min-w-0 flex-1 text-subhead text-label-2">
                <b className="text-label">{stats.total} pelamar</b> · {posisiDibukaAktif.length > 0 && konfig.pendaftaranAktif !== false ? `${posisiDibukaAktif.length} loker buka` : "loker tutup"}
              </span>
              <Button variant="gray" size="md" icon={<Link2 />} onClick={() => setLinkLokerOpen(true)}>Link</Button>
              <Button variant="filled" size="md" icon={<Plus />} onClick={() => openInviteModal()}>Undang</Button>
            </div>
            <StripStok items={tiles} active={filterPeserta} onPilih={(k) => setFilterPeserta((f) => (f === k ? "SEMUA" : (k as FilterPeserta)))} />
            <div className="sticky top-[calc(var(--app-header-live,148px)+8px)] z-20 -mx-1 rounded-full p-1 apple-bar ring-1 ring-edge shadow-card">
              <SearchField value={cari} onChange={setCari} placeholder="Cari nama, WA, area, atau posisi" className="min-w-0 bg-transparent" />
            </div>
            {loadingSessions ? (
              <Card className="flex justify-center py-10"><Spinner label="Memuat daftar pelamar..." /></Card>
            ) : filteredSessions.length === 0 ? (
              kosong
            ) : (
              <ListGroup>
                {filteredSessions.map((x) => {
                  const pill = pillDaftar(x);
                  const prio = isPrioritasUmur(x, konfig);
                  return (
                    <ListRow
                      key={x.id}
                      icon={x.mode === "ONSITE" ? <MapPin /> : <Gamepad2 />}
                      iconColor={nadaIkon(pill.tone)}
                      title={
                        <span className="inline-flex min-w-0 items-center gap-1.5">
                          {unread(x) && <span className="h-2 w-2 shrink-0 rounded-full bg-tint" aria-label="Baru" />}
                          <span className="truncate font-semibold">{x.nama}</span>
                          {prio && (
                            <Pill color="green">≤{konfig.umurPrioritasMaks || 25}</Pill>
                          )}
                        </span>
                      }
                      subtitle={
                        <span className="block">
                          <span className="block truncate">{sub(x)}</span>
                          <span className="block truncate text-label-3">{skor(x)}</span>
                        </span>
                      }
                      value={<Pill tone={pill.tone}>{pill.label}</Pill>}
                      onClick={() => setSelectedId(x.id)}
                    />
                  );
                })}
              </ListGroup>
            )}
          </>
        );
      })()}

      {/* ================= TAB 2: BANK SOAL ================= */}
      {subTab === "BANK" && (
        <>
          <Card
            title="Bank soal URBAN Gaming"
            subtitle="Tersimpan & dinilai di server"
            icon={<BookOpen />}
            iconColor="indigo"
            accessory={
              <Button variant="filled" size="sm" icon={<Plus />} onClick={openNewSoal}>
                Tambah
              </Button>
            }
          >
            <div className="flex flex-wrap gap-2">
              {bankSoal.length === 0 ? (
                <Button variant="filled" size="md" loading={seedingBank} onClick={() => handleSeedBank(false)}>
                  Muat paket soal bawaan URBAN
                </Button>
              ) : (
                <Button variant="gray" size="sm" icon={<RefreshCw />} loading={seedingBank} onClick={() => handleSeedBank(true)}>
                  Reset ke bawaan
                </Button>
              )}
            </div>
            <Notice tone="info" className="mt-3">
              Jika bank soal di sini masih kosong, sistem otomatis memakai paket soal bawaan server (16 Integritas + Lie Scale + Cermin, 14 Situasi Toko, 8 Hitung Kasir Dinamis, 24 Penalaran PS/Antar/Live/Servis, & 4 Esai). Muat paket bawaan kalau ingin mengedit teks soalnya.
            </Notice>
          </Card>

          {bankSoal.length > 0 && (
            <>
              <SubTabs
                size="sm"
                ariaLabel="Filter modul bank soal"
                value={filterModul}
                onChange={setFilterModul}
                options={[
                  { key: "SEMUA", label: "Semua" },
                  { key: "INTEGRITAS", label: "Jujur" },
                  { key: "SJT", label: "Situasi" },
                  { key: "TEKNIS_PS", label: "Game" },
                  { key: "ESAI", label: "Esai" },
                ]}
              />

              {loadingBank ? (
                <Card className="py-10 flex justify-center">
                  <Spinner label="Memuat bank soal..." />
                </Card>
              ) : mac ? (
                <DataTable<BankSoalItem>
                  ariaLabel="Bank soal"
                  columns={kolomBank}
                  groups={[{ key: "soal", title: "", rows: filteredBank }]}
                  rowKey={(it) => it.id}
                  selectedKey={editSoalOpen ? editSoal?.id || null : null}
                  onSelect={(it) => { setEditSoal(it); setEditSoalOpen(true); }}
                  onOpen={(it) => { setEditSoal(it); setEditSoalOpen(true); }}
                  menu={(it) => [
                    { label: "Edit soal…", icon: <Edit3 />, onSelect: () => { setEditSoal(it); setEditSoalOpen(true); } },
                    { label: it.aktif !== false ? "Nonaktifkan" : "Aktifkan", onSelect: () => handleToggleSoal(it, it.aktif === false) },
                    "separator",
                    { label: "Hapus soal…", icon: <Trash2 />, destructive: true, onSelect: () => handleDeleteSoal(it) },
                  ]}
                  empty="Belum ada soal di modul ini."
                />
              ) : (
                <div className="space-y-2.5">
                  {filteredBank.map((item) => (
                    <Card key={item.id}>
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <Pill color="blue">{MODUL_LABEL[item.modul]}</Pill>
                            <Pill>{item.durationSec} dtk</Pill>
                            {item.tag && item.tag !== "NORMAL" && (
                              <Pill color="purple">{item.tag === "LIE_SCALE" ? "Lie Scale" : `Cermin ${item.pairId || ""}`}</Pill>
                            )}
                            {item.posisi && item.posisi.length > 0 && (
                              <Pill color="orange">{item.posisi.map((p) => POSISI_MAP[p]?.pendek || p).join(", ")}</Pill>
                            )}
                          </div>
                          <p className="text-subhead font-medium text-label leading-snug">{item.pertanyaan}</p>
                          {item.catatanOwner && <p className="text-caption text-label-2">{item.catatanOwner}</p>}
                        </div>
                        <Toggle
                          on={item.aktif !== false}
                          onChange={(v) => handleToggleSoal(item, v)}
                          label={`Aktifkan soal ${item.id}`}
                        />
                      </div>
                      <div className="mt-3 pt-2.5 border-t border-sep flex items-center justify-end gap-2">
                        <Button
                          variant="gray"
                          size="sm"
                          icon={<Edit3 />}
                          onClick={() => {
                            setEditSoal(item);
                            setEditSoalOpen(true);
                          }}
                        >
                          Edit
                        </Button>
                        <Button variant="destructive" size="sm" icon={<Trash2 />} onClick={() => handleDeleteSoal(item)}>
                          Hapus
                        </Button>
                      </div>
                    </Card>
                  ))}
                </div>
              )}
            </>
          )}
        </>
      )}

      {/* ================= TAB 3: ATURAN ================= */}
      {subTab === "ATURAN" && (
        <div className="space-y-4">
          <Card
            title="Lowongan terbuka & link pendaftaran"
            subtitle="Pilih posisi yang aktif di link ?lamar (siap untuk Bot WA / iklan)"
            icon={<Briefcase />}
            iconColor="blue"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">Aktifkan pendaftaran mandiri (?lamar)</p>
                  <p className="text-caption text-label-2">
                    Jika dimatikan, pelamar yang membuka link akan melihat info lowongan sedang ditutup.
                  </p>
                </div>
                <Toggle
                  on={konfig.pendaftaranAktif !== false}
                  onChange={(v) => setKonfig((p) => ({ ...p, pendaftaranAktif: v }))}
                  label="Aktifkan pendaftaran mandiri"
                />
              </div>

              <div className="border-t border-sep pt-3 space-y-2.5">
                <FieldLabel className="mb-0">Posisi pekerjaan yang sedang dibuka</FieldLabel>
                <div className="divide-y divide-sep rounded-tile apple-tile ring-1 ring-edge">
                  {POSISI_LIST.map((pos) => {
                    const checked = posisiDibukaAktif.includes(pos.key);
                    return (
                      <div key={pos.key} className="flex items-center justify-between gap-3 px-3.5 py-3">
                        <div className="min-w-0 flex-1">
                          <p className="text-subhead font-semibold text-label">{pos.label}</p>
                          <p className="text-caption text-label-2 leading-snug">{pos.deskripsi}</p>
                        </div>
                        <Toggle
                          on={checked}
                          onChange={(v) => handleTogglePosisiDibuka(pos.key, v, false)}
                          label={`Buka posisi ${pos.label}`}
                        />
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="border-t border-sep pt-3 desk:grid desk:grid-cols-[minmax(88px,30%)_minmax(0,1fr)] desk:items-center desk:gap-x-3">
                <FieldLabel>Alur setelah lolos Tahap 1</FieldLabel>
                <SubTabs<ModePascaTahap1>
                  size="sm"
                  ariaLabel="Alur pasca lolos Tahap 1"
                  value={konfig.modePascaTahap1 === "TUNGGU_OWNER" ? "TUNGGU_OWNER" : "LANGSUNG_UJIAN"}
                  onChange={(v) => setKonfig((p) => ({ ...p, modePascaTahap1: v }))}
                  options={[
                    { key: "LANGSUNG_UJIAN", label: "Langsung Ujian" },
                    { key: "TUNGGU_OWNER", label: "Tunggu Review" },
                  ]}
                />
                <p className="mt-1.5 text-caption text-label-2 leading-relaxed desk:col-start-2">
                  {konfig.modePascaTahap1 === "TUNGGU_OWNER"
                    ? "Pelamar lolos Tahap 1 menunggu persetujuan Owner dulu sebelum mendapat link ujian."
                    : "Otomatis: pelamar yang lolos syarat Tahap 1 langsung mendapat tombol mulai ujian online."}
                </p>
              </div>

              <div className="border-t border-sep pt-3 flex flex-wrap gap-2">
                <Button
                  variant="filled"
                  size="sm"
                  icon={<Copy />}
                  onClick={async () => {
                    const ok = await salinTeks(buildApplyUrl());
                    notify(ok ? "Link pendaftaran (?lamar) disalin." : "Gagal menyalin link.", ok ? "positive" : "warning");
                  }}
                >
                  Salin Link Utama (?lamar)
                </Button>
                <Button
                  variant="gray"
                  size="sm"
                  icon={<MessageCircle />}
                  onClick={async () => {
                    const ok = await salinTeks(buildApplyWaTemplate(posisiDibukaAktif));
                    notify(ok ? "Template salam otomatis WA disalin." : "Gagal menyalin pesan.", ok ? "positive" : "warning");
                  }}
                >
                  Salin Template Bot WA
                </Button>
                <Button
                  variant="gray"
                  size="sm"
                  icon={<ExternalLink />}
                  onClick={() => window.open(buildApplyUrl(undefined, true), "_blank", "noopener")}
                >
                  Pratinjau Form
                </Button>
              </div>
            </div>
          </Card>

          <Card
            title="Syarat seleksi Tahap 1 & hemat server"
            subtitle="Kriteria otomatis rahasia (TIDAK pernah dibocorkan ke pelamar)"
            icon={<ShieldCheck />}
            iconColor="green"
          >
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">Wajib wilayah Kota Bandar Lampung</p>
                  <p className="text-caption text-label-2">Domisili luar Kota Bandar Lampung otomatis gugur di Tahap 1.</p>
                </div>
                <Toggle
                  on={konfig.tahap1WajibBandarLampung !== false}
                  onChange={(v) => setKonfig((p) => ({ ...p, tahap1WajibBandarLampung: v }))}
                  label="Wajib domisili Bandar Lampung"
                />
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-sep pt-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">Wajib tinggal bersama orang tua</p>
                  <p className="text-caption text-label-2">
                    Rumah milik sendiri tetap lolos dengan catatan pertimbangan; kost / kontrak otomatis gugur.
                  </p>
                </div>
                <Toggle
                  on={konfig.tahap1WajibTinggalOrtu !== false}
                  onChange={(v) => setKonfig((p) => ({ ...p, tahap1WajibTinggalOrtu: v }))}
                  label="Wajib tinggal bersama orang tua"
                />
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-sep pt-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">Wajib punya motor</p>
                  <p className="text-caption text-label-2">
                    Motor milik sendiri lolos penuh; bergantian keluarga lolos dengan pertimbangan; belum punya motor gugur.
                  </p>
                </div>
                <Toggle
                  on={konfig.tahap1WajibMotor !== false}
                  onChange={(v) => setKonfig((p) => ({ ...p, tahap1WajibMotor: v }))}
                  label="Wajib punya motor"
                />
              </div>

              {konfig.tahap1WajibMotor !== false && (
                <div className="flex items-center justify-between gap-3 border-t border-sep pt-3">
                  <div className="min-w-0">
                    <p className="text-subhead font-medium text-label">Wajib motor berlaku untuk semua posisi</p>
                    <p className="text-caption text-label-2">Jika mati, syarat wajib motor hanya berlaku untuk posisi Antar Jemput.</p>
                  </div>
                  <Toggle
                    on={konfig.tahap1WajibMotorSemuaPosisi === true}
                    onChange={(v) => setKonfig((p) => ({ ...p, tahap1WajibMotorSemuaPosisi: v }))}
                    label="Wajib motor semua posisi"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-sep pt-3">
                <TextField
                  label="Umur minimal (thn)"
                  type="number"
                  min={15}
                  max={50}
                  placeholder="18"
                  value={konfig.umurMin ? String(konfig.umurMin) : ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setKonfig((p) => ({ ...p, umurMin: v ? Number(v) : null }));
                  }}
                />
                <TextField
                  label="Umur maksimal (thn)"
                  type="number"
                  min={18}
                  max={65}
                  placeholder="30"
                  value={konfig.umurMaks ? String(konfig.umurMaks) : ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setKonfig((p) => ({ ...p, umurMaks: v ? Number(v) : null }));
                  }}
                />
                <TextField
                  label="Prioritas umur ≤ (thn)"
                  type="number"
                  min={18}
                  max={50}
                  placeholder="25"
                  value={konfig.umurPrioritasMaks ? String(konfig.umurPrioritasMaks) : ""}
                  onChange={(e) => {
                    const v = e.target.value.trim();
                    setKonfig((p) => ({ ...p, umurPrioritasMaks: v ? Number(v) : null }));
                  }}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 border-t border-sep pt-3">
                <SelectField
                  label="Blokir daftar ulang NIK/WA"
                  value={String(konfig.cooldownDaftarHari || 90)}
                  onChange={(e) => setKonfig((p) => ({ ...p, cooldownDaftarHari: Number(e.target.value) || 90 }))}
                >
                  <option value="30">30 hari</option>
                  <option value="60">60 hari</option>
                  <option value="90">90 hari (3 bulan)</option>
                  <option value="180">180 hari (6 bulan)</option>
                </SelectField>
                <SelectField
                  label="Auto-hapus CV gugur"
                  value={String(konfig.retensiCvGugurHari || 14)}
                  onChange={(e) => setKonfig((p) => ({ ...p, retensiCvGugurHari: Number(e.target.value) || 14 }))}
                >
                  <option value="7">Setelah 7 hari</option>
                  <option value="14">Setelah 14 hari</option>
                  <option value="30">Setelah 30 hari</option>
                </SelectField>
                <SelectField
                  label="Auto-hapus CV selesai"
                  value={String(konfig.retensiCvSelesaiHari || 30)}
                  onChange={(e) => setKonfig((p) => ({ ...p, retensiCvSelesaiHari: Number(e.target.value) || 30 }))}
                >
                  <option value="14">Setelah 14 hari</option>
                  <option value="30">Setelah 30 hari</option>
                  <option value="60">Setelah 60 hari</option>
                </SelectField>
              </div>
              <p className="text-caption text-label-2">
                CV pelamar berstatus <b>Diterima Kerja</b> tidak ikut dihapus otomatis. Belum punya SIM C dan merokok tidak menggugurkan Tahap 1 (tampil sebagai pertimbangan Owner).
              </p>
            </div>
          </Card>

          <Card title="Keamanan & pengawasan ujian" icon={<Sliders />} iconColor="teal">
            <div className="space-y-4">
              <div className="desk:grid desk:grid-cols-[minmax(88px,30%)_minmax(0,1fr)] desk:items-center desk:gap-x-3">
                <FieldLabel>Batas pelanggaran keluar layar / split-screen</FieldLabel>
                <SubTabs
                  size="sm"
                  ariaLabel="Kebijakan strike pelanggaran"
                  value={konfig.kebijakanStrike}
                  onChange={(v) => setKonfig((p) => ({ ...p, kebijakanStrike: v as KebijakanStrike }))}
                  options={[
                    { key: "STANDAR", label: "Standar (2x)" },
                    { key: "KETAT", label: "Ketat (1x)" },
                  ]}
                />
                <p className="mt-1.5 text-caption text-label-2 leading-relaxed desk:col-start-2">
                  {konfig.kebijakanStrike === "STANDAR"
                    ? "Standar: 2x peringatan, pelanggaran ke-3 ujian otomatis ditutup. Keluar layar >15 detik sekali saja juga langsung ditutup."
                    : "Ketat: 1x peringatan, pelanggaran ke-2 ujian otomatis ditutup. Keluar layar >15 detik sekali saja juga langsung ditutup."}
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 py-1 border-t border-sep pt-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">Wajib 1x selfie awal sebelum mulai</p>
                  <p className="text-caption text-label-2">Foto otomatis terhapus setelah {konfig.retensiFotoHari} hari.</p>
                </div>
                <Toggle
                  on={konfig.wajibSelfie}
                  onChange={(v) => setKonfig((p) => ({ ...p, wajibSelfie: v }))}
                  label="Wajib selfie awal"
                />
              </div>

              <div className="flex items-center justify-between gap-3 py-1 border-t border-sep pt-3">
                <div className="min-w-0">
                  <p className="text-subhead font-medium text-label">Tampilkan ringkasan hasil ke pelamar di akhir</p>
                  <p className="text-caption text-label-2">
                    Hanya menampilkan skor teknis, kasir & situasi (tidak membuka kunci jawaban maupun jebakan Lie Scale).
                  </p>
                </div>
                <Toggle
                  on={konfig.tampilkanSkorPelamar}
                  onChange={(v) => setKonfig((p) => ({ ...p, tampilkanSkorPelamar: v }))}
                  label="Tampilkan ringkasan hasil ke pelamar"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 border-t border-sep pt-3">
                <SelectField
                  label="Masa berlaku link undangan"
                  value={String(konfig.masaBerlakuJam)}
                  onChange={(e) => setKonfig((p) => ({ ...p, masaBerlakuJam: Number(e.target.value) || 24 }))}
                >
                  <option value="6">6 jam</option>
                  <option value="12">12 jam</option>
                  <option value="24">24 jam (1 hari)</option>
                  <option value="48">48 jam (2 hari)</option>
                  <option value="72">72 jam (3 hari)</option>
                </SelectField>

                <SelectField
                  label="Auto-hapus foto selfie pelamar"
                  value={String(konfig.retensiFotoHari)}
                  onChange={(e) => setKonfig((p) => ({ ...p, retensiFotoHari: Number(e.target.value) || 30 }))}
                >
                  <option value="14">Setelah 14 hari</option>
                  <option value="30">Setelah 30 hari</option>
                  <option value="60">Setelah 60 hari</option>
                </SelectField>
              </div>
            </div>
          </Card>

          <Card title="Bobot nilai 4 pilar" subtitle="Disarankan Integritas paling besar (default 40%).">
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Integritas (%)"
                type="number"
                min={10}
                max={70}
                value={String(konfig.bobotIntegritas)}
                onChange={(e) => setKonfig((p) => ({ ...p, bobotIntegritas: Number(e.target.value) || 0 }))}
              />
              <TextField
                label="Situasi Toko (%)"
                type="number"
                min={0}
                max={50}
                value={String(konfig.bobotSjt)}
                onChange={(e) => setKonfig((p) => ({ ...p, bobotSjt: Number(e.target.value) || 0 }))}
              />
              <TextField
                label="Ketelitian Kasir (%)"
                type="number"
                min={0}
                max={50}
                value={String(konfig.bobotKetelitian)}
                onChange={(e) => setKonfig((p) => ({ ...p, bobotKetelitian: Number(e.target.value) || 0 }))}
              />
              <TextField
                label="Penalaran PS (%)"
                type="number"
                min={0}
                max={50}
                value={String(konfig.bobotTeknis)}
                onChange={(e) => setKonfig((p) => ({ ...p, bobotTeknis: Number(e.target.value) || 0 }))}
              />
            </div>

            <div className="mt-4">
              <Button variant="filled" size="lg" block loading={savingKonfig} onClick={handleSaveKonfig}>
                Simpan Pengaturan
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* ================= SHEET: UNDANG PELAMAR ================= */}
      <Sheet
        open={inviteOpen}
        onClose={() => setInviteOpen(false)}
        title={lastCreated ? "Link Undangan Siap Dikirim" : "Undang Pelamar Baru"}
        subtitle={lastCreated ? "Berlaku 1 orang & 1 kali pakai" : "Pilih posisi dan mode ujian"}
        icon={<Send />}
        iconColor="purple"
        size="md"
      >
        {lastCreated ? (
          <div className="space-y-4">
            <Card variant="tinted" accent="green">
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Pelamar</span>
                  <span className="text-subhead font-semibold text-label">{lastCreated.nama}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Posisi</span>
                  <Pill color="indigo">{POSISI_MAP[lastCreated.posisi].pendek}</Pill>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Token unik</span>
                  <span className="font-mono text-subhead font-bold text-label">{lastCreated.token}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Aktif sampai</span>
                  <span className="text-caption font-semibold tabular-nums text-label">
                    {fmtTanggalJam(lastCreated.expiresAt)} WIB
                  </span>
                </div>
              </div>
            </Card>

            <div className={cx(tile, "p-3 space-y-1.5")}>
              <p className="text-caption font-semibold text-label-2">Pratinjau pesan undangan</p>
              <p className="text-caption text-label whitespace-pre-wrap leading-relaxed max-h-40 overflow-y-auto select-all">
                {buildInviteWaMessage(lastCreated)}
              </p>
            </div>

            <div className="space-y-2.5">
              <Button
                variant="filled"
                size="lg"
                block
                icon={<Copy />}
                onClick={async () => {
                  const ok = await salinTeks(buildInviteWaMessage(lastCreated));
                  notify(ok ? "Pesan undangan disalin. Siap ditempel ke chat pelamar." : "Gagal menyalin pesan.", ok ? "positive" : "warning");
                }}
              >
                Salin Pesan
              </Button>
              <Button
                variant="tinted"
                size="md"
                block
                icon={<MessageCircle />}
                onClick={() => {
                  const pesan = buildInviteWaMessage(lastCreated);
                  bukaWa(lastCreated.wa, pesan);
                }}
              >
                Buka & Kirim via WhatsApp
              </Button>
              <Button
                variant="gray"
                size="md"
                block
                icon={<Copy />}
                onClick={async () => {
                  const ok = await salinTeks(buildExamUrl(lastCreated.token));
                  notify(ok ? "Link tes disalin." : "Gagal menyalin link.", ok ? "positive" : "warning");
                }}
              >
                Salin Link Saja
              </Button>
              <Button
                variant="plain"
                size="md"
                block
                onClick={() => {
                  setLastCreated(null);
                  setInvNama("");
                  setInvWa("");
                  setInvParentId(null);
                }}
              >
                Buat Undangan untuk Pelamar Lain
              </Button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleCreateInvite} className="space-y-4">
            <TextField
              label="Nama lengkap pelamar"
              placeholder="Contoh: Dimas Pratama"
              value={invNama}
              onChange={(e) => setInvNama(e.target.value)}
              required
            />

            <TextField
              label="Nomor WhatsApp pelamar"
              hint="4 angka terakhir WA otomatis dipakai sebagai kunci verifikasi pelamar."
              inputMode="tel"
              placeholder="08xxxxxxxxxx"
              value={invWa}
              onChange={(e) => setInvWa(e.target.value)}
              required
            />

            <div>
              <FieldLabel required>Pilihan Posisi (Fokus Jaga Toko)</FieldLabel>
              <div className="space-y-2">
                {POSISI_LIST.map((p) => {
                  const active = invPosisi === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => setInvPosisi(p.key)}
                      className={cx(
                        "w-full rounded-tile p-3.5 text-left transition-colors",
                        active
                          ? "bg-tint/[0.13] dark:bg-tint/[0.22] ring-2 ring-tint"
                          : "apple-tile ring-1 ring-edge hover:bg-fill/70"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-subhead font-semibold text-label">{p.label}</span>
                        {active && <Pill color="blue">Dipilih</Pill>}
                      </div>
                      <p className="mt-1 text-caption text-label-2 leading-snug">{p.fokus}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <FieldLabel>Jenis Ujian</FieldLabel>
              <SubTabs
                size="sm"
                ariaLabel="Mode ujian"
                value={invMode}
                onChange={(v) => {
                  const m = v as ModeTes;
                  setInvMode(m);
                  setInvJam(m === "ONSITE" ? 4 : konfig.masaBerlakuJam || 24);
                }}
                options={[
                  { key: "REMOTE", label: "Online (±22 mnt)" },
                  { key: "ONSITE", label: "Tes Toko (5 mnt)" },
                ]}
              />
              <p className="mt-1.5 text-caption text-label-2">
                {invMode === "ONSITE"
                  ? "Khusus saat interview di toko: 10 soal cepat + wajib GPS radius 50m URBAN Gaming Lampung untuk membuktikan kejujuran tahap awal."
                  : "Ujian penuh 5 modul dari HP pelamar sebelum dipanggil interview ke toko."}
              </p>
            </div>

            <SelectField
              label="Batas masa berlaku link"
              value={String(invJam)}
              onChange={(e) => setInvJam(Number(e.target.value) || 24)}
            >
              {PILIHAN_MASA_BERLAKU.map((j) => (
                <option key={j} value={j}>
                  {labelJam(j)}
                </option>
              ))}
            </SelectField>

            <Button type="submit" variant="filled" size="lg" block loading={creatingInvite} icon={<Send />}>
              Buat Link 1x Pakai
            </Button>
          </form>
        )}
      </Sheet>

      {/* ================= SHEET: DETAIL RAPOR KANDIDAT ================= */}
      <Sheet
        open={Boolean(selectedSession) && !mac}
        onClose={() => setSelectedId(null)}
        title={selectedSession?.nama || "Rapor pelamar"}
        subtitle={
          selectedSession
            ? `${POSISI_MAP[selectedSession.posisi]?.label || selectedSession.posisi} · ${formatWa(selectedSession.wa)}`
            : ""
        }
        icon={<FileText />}
        iconColor="purple"
        size="lg"
      >
        {!mac && isiDetailPelamar}
      </Sheet>

      {/* ================= SHEET: TAMBAH / EDIT SOAL ================= */}
      <Sheet
        open={editSoalOpen && Boolean(editSoal)}
        onClose={() => {
          setEditSoalOpen(false);
          setEditSoal(null);
        }}
        title={editSoal?.updatedAt ? "Edit soal" : "Tambah soal"}
        icon={<Edit3 />}
        iconColor="indigo"
        size="md"
        inspector
      >
        {editSoal && (
          <form onSubmit={handleSaveSoal} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <SelectField
                label="Modul"
                value={editSoal.modul || "TEKNIS_PS"}
                onChange={(e) => {
                  const m = e.target.value as ModulSoal;
                  const t: TipeSoal =
                    m === "INTEGRITAS" ? "LIKERT" : m === "SJT" ? "SJT" : m === "ESAI" ? "ESAI" : "MCQ";
                  setEditSoal((p) => ({ ...p, modul: m, tipe: t }));
                }}
              >
                <option value="INTEGRITAS">Kejujuran & Sikap</option>
                <option value="SJT">Situasi Jaga Toko</option>
                <option value="TEKNIS_PS">Penalaran Konsol & Game</option>
                <option value="ESAI">Jawaban Singkat (Esai)</option>
              </SelectField>

              <TextField
                label="Batas waktu (detik)"
                type="number"
                min={10}
                max={180}
                value={String(editSoal.durationSec || 24)}
                onChange={(e) => setEditSoal((p) => ({ ...p, durationSec: Number(e.target.value) || 24 }))}
              />
            </div>

            <TextAreaField
              label="Teks pertanyaan"
              rows={3}
              required
              placeholder="Tulis pertanyaan dengan bahasa yang jelas dan mudah dipahami..."
              value={editSoal.pertanyaan || ""}
              onChange={(e) => setEditSoal((p) => ({ ...p, pertanyaan: e.target.value }))}
            />

            <div>
              <FieldLabel>Berlaku untuk posisi (kosongkan = semua posisi)</FieldLabel>
              <div className="flex flex-wrap gap-2">
                {POSISI_LIST.map((pos) => {
                  const list = editSoal.posisi || [];
                  const checked = list.includes(pos.key);
                  return (
                    <button
                      key={pos.key}
                      type="button"
                      onClick={() => {
                        const next = checked ? list.filter((x) => x !== pos.key) : [...list, pos.key];
                        setEditSoal((p) => ({ ...p, posisi: next }));
                      }}
                      className={cx(
                        "rounded-full px-3 py-1.5 text-caption font-semibold transition-colors",
                        checked ? "bg-action text-action-label" : "bg-fill text-label-2"
                      )}
                    >
                      {pos.pendek}
                    </button>
                  );
                })}
              </div>
            </div>

            {(editSoal.tipe === "MCQ" || editSoal.tipe === "SJT") && (
              <div className="space-y-2.5">
                <FieldLabel>Pilihan Jawaban</FieldLabel>
                {(editSoal.opsi || []).map((opt, idx) => (
                  <div key={opt.id || idx} className={cx(tile, "p-3 space-y-2")}>
                    <TextField
                      placeholder={`Pilihan ${idx + 1}`}
                      value={opt.label}
                      onChange={(e) => {
                        const next = [...(editSoal.opsi || [])];
                        next[idx] = { ...opt, label: e.target.value };
                        setEditSoal((p) => ({ ...p, opsi: next }));
                      }}
                    />
                    <div className="flex items-center justify-between gap-2 text-caption">
                      {editSoal.tipe === "MCQ" ? (
                        <label className="inline-flex items-center gap-1.5 cursor-pointer">
                          <input
                            type="radio"
                            name="mcq-correct"
                            checked={Number(opt.score) > 0}
                            onChange={() => {
                              const next = (editSoal.opsi || []).map((o, j) => ({ ...o, score: j === idx ? 1 : 0 }));
                              setEditSoal((p) => ({ ...p, opsi: next, correctIndex: idx }));
                            }}
                          />
                          <span>Jawaban benar</span>
                        </label>
                      ) : (
                        <div className="flex items-center gap-3">
                          <label className="inline-flex items-center gap-1.5">
                            <span>Bobot (0–3):</span>
                            <input
                              type="number"
                              min={0}
                              max={3}
                              value={opt.score ?? 0}
                              onChange={(e) => {
                                const next = [...(editSoal.opsi || [])];
                                next[idx] = { ...opt, score: Math.max(0, Math.min(3, Number(e.target.value) || 0)) };
                                setEditSoal((p) => ({ ...p, opsi: next }));
                              }}
                              className="w-12 rounded bg-fill px-2 py-0.5 text-center text-label"
                            />
                          </label>
                          <label className="inline-flex items-center gap-1 cursor-pointer text-negative">
                            <input
                              type="checkbox"
                              checked={Boolean(opt.fatal)}
                              onChange={(e) => {
                                const next = [...(editSoal.opsi || [])];
                                next[idx] = { ...opt, fatal: e.target.checked };
                                setEditSoal((p) => ({ ...p, opsi: next }));
                              }}
                            />
                            <span>Fatal Red-Flag</span>
                          </label>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <TextField
              label="Catatan untuk owner (opsional)"
              placeholder="Tidak ditampilkan ke pelamar"
              value={editSoal.catatanOwner || ""}
              onChange={(e) => setEditSoal((p) => ({ ...p, catatanOwner: e.target.value }))}
            />

            <Button type="submit" variant="filled" size="lg" block loading={savingSoal}>
              Simpan Soal
            </Button>
          </form>
        )}
      </Sheet>

      {/* ================= SHEET: LINK PENDAFTARAN & LOWONGAN AKTIF ================= */}
      <Sheet
        open={linkLokerOpen}
        onClose={() => setLinkLokerOpen(false)}
        title="Link Pendaftaran Mandiri"
        subtitle="Siap dipasang di Bot WA / Iklan Facebook"
        icon={<Link2 />}
        iconColor="blue"
        size="md"
      >
        <div className="space-y-4">
          <Card variant="tinted" accent={konfig.pendaftaranAktif !== false && posisiDibukaAktif.length > 0 ? "green" : "gray"}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-subhead font-semibold text-label">Status pendaftaran publik</p>
                <p className="text-caption text-label-2">
                  {konfig.pendaftaranAktif !== false && posisiDibukaAktif.length > 0
                    ? `${posisiDibukaAktif.length} posisi sedang dibuka`
                    : "Pendaftaran ditutup sementara"}
                </p>
              </div>
              <Toggle
                on={konfig.pendaftaranAktif !== false}
                disabled={savingVacancyQuick}
                onChange={(v) => handleQuickSaveVacancy({ pendaftaranAktif: v })}
                label="Buka pendaftaran mandiri"
              />
            </div>
          </Card>

          <div className="space-y-2">
            <FieldLabel className="mb-0">Pilih posisi yang sedang dibuka</FieldLabel>
            <div className="divide-y divide-sep rounded-tile apple-tile ring-1 ring-edge">
              {POSISI_LIST.map((pos) => {
                const checked = posisiDibukaAktif.includes(pos.key);
                return (
                  <div key={pos.key} className="flex items-center justify-between gap-3 px-3.5 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-subhead font-semibold text-label">{pos.pendek}</p>
                      <p className="text-caption text-label-2 truncate">{pos.label}</p>
                    </div>
                    <Toggle
                      on={checked}
                      disabled={savingVacancyQuick}
                      onChange={(v) => handleTogglePosisiDibuka(pos.key, v, true)}
                      label={`Buka posisi ${pos.pendek}`}
                    />
                  </div>
                );
              })}
            </div>
          </div>

          <div className={cx(tile, "p-3 space-y-2")}>
            <div className="flex items-center justify-between gap-2">
              <p className="text-caption font-semibold text-label-2">Link utama</p>
              <Pill color="blue">Permanen</Pill>
            </div>
            <p className="font-mono text-caption text-label break-all select-all">
              {buildApplyUrl()}
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                variant="filled"
                size="sm"
                icon={<Copy />}
                onClick={async () => {
                  const ok = await salinTeks(buildApplyUrl());
                  notify(ok ? "Link pendaftaran disalin. Siap dipasang di Bot WA." : "Gagal menyalin link.", ok ? "positive" : "warning");
                }}
              >
                Salin Link
              </Button>
              <Button
                variant="tinted"
                size="sm"
                icon={<MessageCircle />}
                onClick={async () => {
                  const ok = await salinTeks(buildApplyWaTemplate(posisiDibukaAktif));
                  notify(ok ? "Template pesan auto-reply WA disalin." : "Gagal menyalin pesan.", ok ? "positive" : "warning");
                }}
              >
                Salin Template Bot WA
              </Button>
              <Button
                variant="gray"
                size="sm"
                icon={<ExternalLink />}
                onClick={() => window.open(buildApplyUrl(undefined, true), "_blank", "noopener")}
              >
                Buka
              </Button>
            </div>
          </div>

          {posisiDibukaAktif.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-caption font-semibold text-label-2">Link khusus per posisi (opsional bila pasang iklan terpisah)</p>
              <div className="space-y-1.5">
                {posisiDibukaAktif.map((pKey) => (
                  <div key={pKey} className={cx(tile, "px-3 py-2 flex items-center justify-between gap-2")}>
                    <div className="min-w-0 flex-1">
                      <p className="text-caption font-semibold text-label truncate">{POSISI_MAP[pKey].pendek}</p>
                      <p className="font-mono text-caption2 text-label-2 truncate">{buildApplyUrl(pKey)}</p>
                    </div>
                    <Button
                      variant="gray"
                      size="sm"
                      icon={<Copy />}
                      onClick={async () => {
                        const ok = await salinTeks(buildApplyUrl(pKey));
                        notify(ok ? `Link ${POSISI_MAP[pKey].pendek} disalin.` : "Gagal menyalin.", ok ? "positive" : "warning");
                      }}
                    >
                      Salin
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <Notice tone="info">
            Pelamar yang lolos Tahap 1 (Kota Bandar Lampung, 18–30 thn, bersama orang tua/rumah sendiri, punya motor) akan otomatis lanjut ke ujian online. Input manual lewat tombol <b>Undang</b> tetap tersedia kapan saja.
          </Notice>
        </div>
      </Sheet>

      {/* Lightbox Foto Selfie */}
      <ImagePreviewModal
        open={previewSelfieOpen && Boolean(selfieUrl)}
        onClose={() => setPreviewSelfieOpen(false)}
        src={selfieUrl}
        title={selectedSession ? `Selfie Verifikasi · ${selectedSession.nama}` : "Selfie Verifikasi"}
      />

      {/* Lightbox CV Gambar */}
      <ImagePreviewModal
        open={Boolean(cvPreviewSrc)}
        onClose={() => setCvPreviewSrc(null)}
        src={cvPreviewSrc}
        title={cvPreviewTitle || "Curriculum Vitae (CV)"}
      />

      <Footnote>
        Semua soal, screening Tahap 1, pengacakan angka kasir, dan penilaian berjalan di server Firebase Cloud Functions. Karyawan biasa tidak dapat membuka halaman ini.
      </Footnote>
    </div>
  );
}
