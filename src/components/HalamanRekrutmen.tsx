import React, { useEffect, useMemo, useState } from "react";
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
  Camera,
  Clock,
  Copy,
  Edit3,
  FilePen,
  FileText,
  Gamepad2,
  MapPin,
  MessageCircle,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
} from "lucide-react";
import { auth, db } from "../lib/firebase";
import { bukaWa, formatWa, rapikanWa, waValid } from "../lib/wa";
import {
  DECISION_WA_META,
  DEFAULT_KONFIG_REKRUTMEN,
  MODUL_LABEL,
  POSISI_LIST,
  POSISI_MAP,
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
  type ModeTes,
  type ModulSoal,
  type PosisiRekrutmen,
  type SesiRekrutmen,
  type TipeSoal,
} from "../lib/rekrutmenTypes";
import {
  Button,
  Card,
  EmptyState,
  Eyebrow,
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

type FilterPeserta = "SEMUA" | "SELESAI" | "MENUNGGU" | "GUGUR";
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
  if (s.status === "PENDING") {
    if (Date.now() > s.expiresAt) return { label: "Kedaluwarsa", tone: "neutral" };
    return { label: "Menunggu", tone: "neutral" };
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

/** Gugur: ditolak owner, atau gugur di tes dan owner belum memutuskan lain. */
function isGugur(s: SesiRekrutmen): boolean {
  const dec = s.ownerDecision || "BELUM";
  if (dec === "DITOLAK") return true;
  if (dec !== "BELUM") return false;
  return s.status === "TERMINATED" || s.status === "ABANDONED" || isStaleInProgress(s) || s.scores?.recommendation === "REJECT";
}

function isAktif(s: SesiRekrutmen): boolean {
  return (s.status === "PENDING" && Date.now() <= s.expiresAt) || (s.status === "IN_PROGRESS" && !isStaleInProgress(s));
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

  // Sheet Undang Pelamar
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
  const selectedSession = useMemo(
    () => sessions.find((s) => s.id === selectedId) || null,
    [sessions, selectedId]
  );
  const [selfieUrl, setSelfieUrl] = useState<string | null>(null);
  const [loadingSelfie, setLoadingSelfie] = useState(false);
  const [previewSelfieOpen, setPreviewSelfieOpen] = useState(false);
  const [ownerNotesDraft, setOwnerNotesDraft] = useState("");
  const [ownerDecisionDraft, setOwnerDecisionDraft] = useState<KeputusanOwner>("BELUM");
  const [interviewModeDraft, setInterviewModeDraft] = useState<ModeInterview>(loadDefaultInterviewMode);
  const [interviewTanggalDraft, setInterviewTanggalDraft] = useState("");
  const [interviewJamDraft, setInterviewJamDraft] = useState("");
  const [interviewMediaDraft, setInterviewMediaDraft] = useState("");
  const [kontrakTanggalDraft, setKontrakTanggalDraft] = useState("");
  const [kontrakJamDraft, setKontrakJamDraft] = useState("");
  const [savingKontrak, setSavingKontrak] = useState(false);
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
      (selectedSession.status === "COMPLETED" || selectedSession.status === "TERMINATED") &&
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
      if (filterPeserta === "MENUNGGU" && !isAktif(s)) return false;
      if (filterPeserta === "GUGUR" && !isGugur(s)) return false;
      if (kw) {
        const hay = `${s.nama} ${s.wa} ${POSISI_MAP[s.posisi]?.label || ""}`.toLowerCase();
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

  const handleDeleteSession = async (s: SesiRekrutmen) => {
    if (
      !(await konfirmasi(`Seluruh data tes dan foto selfie ${s.nama} akan dihapus permanen.`, {
        judul: "Hapus data pelamar?",
        ya: "Hapus permanen",
        bahaya: true,
      }))
    ) {
      return;
    }
    try {
      await deleteDoc(doc(db, "rekrutmen_sessions", s.id, "private", "selfie")).catch(() => null);
      await deleteDoc(doc(db, "rekrutmen_sessions", s.id, "private", "runtime")).catch(() => null);
      await deleteDoc(doc(db, "rekrutmen_sessions", s.id));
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

  return (
    <div className="space-y-4 animate-in fade-in duration-200">
      <SubTabs
        ariaLabel="Bagian halaman rekrutmen"
        value={subTab}
        onChange={setSubTab}
        options={[
          { key: "PESERTA", label: "Peserta" },
          { key: "BANK", label: "Bank Soal" },
          { key: "ATURAN", label: "Aturan" },
        ]}
      />

      {/* ================= TAB 1: PESERTA ================= */}
      {subTab === "PESERTA" && (
        <>
          <Card variant="hero" accent="purple">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Eyebrow icon={<UserCheck />}>Seleksi Calon Karyawan</Eyebrow>
                <p className="mt-1 text-title2 font-bold text-label tabular-nums">{stats.total} pelamar</p>
                <p className="mt-0.5 text-footnote text-label-2">
                  Token 1x pakai · Fokus Jaga Toko (Antar, Host Live, Servis)
                </p>
              </div>
              <Button variant="filled" size="md" icon={<Plus />} onClick={() => openInviteModal()}>
                Undang
              </Button>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2">
              <StatTile
                label="Siap Interview"
                accent="green"
                value={<TileValue tone="positive">{stats.recommend}</TileValue>}
              />
              <StatTile
                label="Aktif / Tunggu"
                accent="blue"
                value={<TileValue>{stats.activeOrPending}</TileValue>}
              />
              <StatTile
                label="Gugur / Tolak"
                accent="red"
                value={<TileValue tone={stats.rejected > 0 ? "negative" : "neutral"}>{stats.rejected}</TileValue>}
              />
            </div>
          </Card>

          <div className="space-y-2.5">
            <SubTabs
              size="sm"
              ariaLabel="Saring status peserta"
              value={filterPeserta}
              onChange={setFilterPeserta}
              options={[
                { key: "SEMUA", label: "Semua" },
                { key: "SELESAI", label: "Selesai" },
                { key: "MENUNGGU", label: "Aktif" },
                { key: "GUGUR", label: "Gugur" },
              ]}
            />
            <SearchField
              value={cari}
              onChange={setCari}
              placeholder="Cari nama pelamar, nomor WA, atau posisi..."
            />
          </div>

          {loadingSessions ? (
            <Card className="py-10 flex justify-center">
              <Spinner label="Memuat daftar pelamar..." />
            </Card>
          ) : filteredSessions.length === 0 ? (
            <EmptyState icon={<Users />} title="Belum ada peserta">
              Ketuk tombol <b>Undang</b> di atas untuk membuat link tes khusus 1x pakai dan langsung kirim ke WhatsApp pelamar.
            </EmptyState>
          ) : (
            <ListGroup>
              {filteredSessions.map((s) => {
                const pill = pillDaftar(s);
                const pos = POSISI_MAP[s.posisi];
                const unread = (s.status === "COMPLETED" || s.status === "TERMINATED") && s.ownerReviewed === false;
                const umur = hitungUmurTahun(s.profil?.tanggalLahir);
                const scoreText = s.scores ? `Skor ${s.scores.totalGabungan} · Trust ${s.scores.trustScore}%` : null;
                return (
                  <ListRow
                    key={s.id}
                    icon={s.mode === "ONSITE" ? <MapPin /> : <Gamepad2 />}
                    iconColor={
                      pill.tone === "positive"
                        ? "green"
                        : pill.tone === "negative"
                        ? "red"
                        : pill.tone === "warning"
                        ? "orange"
                        : pill.tone === "tint"
                        ? "blue"
                        : "gray"
                    }
                    title={
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        {unread && <span className="h-2 w-2 rounded-full bg-tint shrink-0" aria-label="Baru" />}
                        <span className="truncate font-semibold">{s.nama}</span>
                      </span>
                    }
                    subtitle={
                      <span>
                        {pos?.pendek || s.posisi}
                        {umur !== null ? ` · ${umur} thn` : ""}
                        {s.mode === "ONSITE" ? " · Tes Toko" : ""}
                        {scoreText ? ` · ${scoreText}` : ` · ${formatWa(s.wa)}`}
                      </span>
                    }
                    value={<Pill tone={pill.tone}>{pill.label}</Pill>}
                    onClick={() => setSelectedId(s.id)}
                  />
                );
              })}
            </ListGroup>
          )}
        </>
      )}

      {/* ================= TAB 2: BANK SOAL ================= */}
      {subTab === "BANK" && (
        <>
          <Card
            title="Bank Soal URBAN Gaming"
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
                  Muat Paket Soal Bawaan URBAN
                </Button>
              ) : (
                <Button variant="gray" size="sm" icon={<RefreshCw />} loading={seedingBank} onClick={() => handleSeedBank(true)}>
                  Reset ke Bawaan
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
          <Card title="Keamanan & Pengawasan Ujian" icon={<Sliders />} iconColor="teal">
            <div className="space-y-4">
              <div>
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
                <p className="mt-1.5 text-caption text-label-2 leading-relaxed">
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

          <Card
            title="Batas Umur Internal (Rahasia)"
            subtitle="Hanya tampil sebagai penanda di dashboard Owner"
          >
            <p className="mb-3 text-caption text-label-2 leading-relaxed">
              Kosongkan bila hanya ingin melihat umur pelamar tanpa penanda otomatis. Batas umur ini <b>tidak pernah ditampilkan</b> ke pelamar.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <TextField
                label="Umur minimal (thn)"
                type="number"
                min={15}
                max={60}
                placeholder="Kosong = bebas"
                value={konfig.umurMin ? String(konfig.umurMin) : ""}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setKonfig((p) => ({ ...p, umurMin: v ? Number(v) : null }));
                }}
              />
              <TextField
                label="Umur maksimal (thn)"
                type="number"
                min={15}
                max={65}
                placeholder="Kosong = bebas"
                value={konfig.umurMaks ? String(konfig.umurMaks) : ""}
                onChange={(e) => {
                  const v = e.target.value.trim();
                  setKonfig((p) => ({ ...p, umurMaks: v ? Number(v) : null }));
                }}
              />
            </div>
          </Card>

          <Card title="Bobot Nilai 4 Pilar" subtitle="Disarankan Integritas paling besar (default 40%).">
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
        open={Boolean(selectedSession)}
        onClose={() => setSelectedId(null)}
        title={selectedSession?.nama || "Rapor Pelamar"}
        subtitle={
          selectedSession
            ? `${POSISI_MAP[selectedSession.posisi]?.label || selectedSession.posisi} · ${formatWa(selectedSession.wa)}`
            : ""
        }
        icon={<FileText />}
        iconColor="purple"
        size="lg"
      >
        {selectedSession && (() => {
          const s = selectedSession;
          const sc = s.scores;
          const pill = statusPillInfo(s);
          const posFields = profilFieldsForPosisi(s.posisi);
          const essays = (s.answers || []).filter((a) => a.tipe === "ESAI");

          return (
            <div className="space-y-4">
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
                  <Pill tone={pill.tone} icon={pill.tone === "positive" ? <ShieldCheck /> : pill.tone === "negative" ? <ShieldAlert /> : <Clock />}>
                    {pill.label}
                  </Pill>
                  <span className="text-caption text-label-2 tabular-nums">
                    {s.mode === "ONSITE" ? "Tes Toko (GPS)" : "Tes Online"} · Dibuat {fmtTanggalJam(s.createdAt)}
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
                    {s.status === "PENDING"
                      ? `Belum mulai dikerjakan. Link aktif sampai ${fmtTanggalJam(s.expiresAt)} WIB.`
                      : s.status === "ABANDONED" || isStaleInProgress(s)
                      ? `Pelamar berhenti di soal ${s.currentIndex || 0} dari ${s.totalQuestions || "?"} dan meninggalkan ujian >2 jam.`
                      : s.status === "IN_PROGRESS"
                      ? `Sedang mengerjakan soal ${(s.currentIndex || 0) + 1} dari ${s.totalQuestions || "?"}.`
                      : `Status: ${pill.label}.`}
                  </p>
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
                <Card title="Rincian Skor 4 Pilar & Psikometri">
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

              {/* Foto Selfie Verifikasi & Info Perangkat */}
              {(s.hasSelfie || s.gpsCheck || s.deviceInfo) && (
                <Card title="Identitas Selfie & Perangkat" icon={<Camera />} iconColor="teal">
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
                            <img src={selfieUrl} alt={`Selfie ${s.nama}`} className="h-full w-full object-cover" />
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
                <Card title="Data Kelayakan Posisi" icon={<UserCheck />} iconColor="blue">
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

              {/* Jawaban Esai Singkat */}
              {essays.length > 0 && (
                <Card title="Jawaban Singkat Pelamar" icon={<FileText />} iconColor="indigo">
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
                  title="Log Pengawasan Layar"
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
                  <Card title="Keputusan & Tindak Lanjut Owner">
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

                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <TextField
                              type="date"
                              label="Tanggal interview"
                              inputClassName="w-full min-h-[44px]"
                              value={interviewTanggalDraft}
                              onChange={(e) => setInterviewTanggalDraft(e.target.value)}
                            />
                            <TextField
                              type="time"
                              label="Jam (WIB)"
                              inputClassName="w-full min-h-[44px]"
                              value={interviewJamDraft}
                              onChange={(e) => setInterviewJamDraft(e.target.value)}
                            />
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
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                            <TextField
                              type="date"
                              label="Tanggal"
                              inputClassName="w-full min-h-[44px]"
                              value={interviewTanggalDraft}
                              onChange={(e) => setInterviewTanggalDraft(e.target.value)}
                            />
                            <TextField
                              type="time"
                              label="Jam (WIB)"
                              inputClassName="w-full min-h-[44px]"
                              value={interviewJamDraft}
                              onChange={(e) => setInterviewJamDraft(e.target.value)}
                            />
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

                          <div className="grid grid-cols-2 gap-2.5">
                            <TextField
                              type="date"
                              label="Tanggal datang"
                              inputClassName="w-full min-h-[44px]"
                              value={kontrakTanggalDraft}
                              onChange={(e) => setKontrakTanggalDraft(e.target.value)}
                            />
                            <TextField
                              type="time"
                              label="Jam (WIB)"
                              inputClassName="w-full min-h-[44px]"
                              value={kontrakJamDraft}
                              onChange={(e) => setKontrakJamDraft(e.target.value)}
                            />
                          </div>
                          <p className="text-caption text-label-2">Kosongkan bila ingin pelamar yang memilih waktunya.</p>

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
                            onClick={() => {
                              setSelectedId(null);
                              onBukaPegawai();
                              notify(`Buka tab Akun di menu Pegawai untuk mendaftarkan akun ${s.nama}.`, "info");
                            }}
                          >
                            Jadikan Pegawai
                          </Button>
                        )}

                        <Button
                          variant="destructive"
                          size="md"
                          icon={<Trash2 />}
                          onClick={() => handleDeleteSession(s)}
                        >
                          Hapus Data
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })()}
            </div>
          );
        })()}
      </Sheet>

      {/* ================= SHEET: TAMBAH / EDIT SOAL ================= */}
      <Sheet
        open={editSoalOpen && Boolean(editSoal)}
        onClose={() => {
          setEditSoalOpen(false);
          setEditSoal(null);
        }}
        title={editSoal?.updatedAt ? "Edit Soal" : "Tambah Soal Baru"}
        icon={<Edit3 />}
        iconColor="indigo"
        size="md"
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
              label="Teks Pertanyaan"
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

      {/* Lightbox Foto Selfie */}
      <ImagePreviewModal
        open={previewSelfieOpen && Boolean(selfieUrl)}
        onClose={() => setPreviewSelfieOpen(false)}
        src={selfieUrl}
        title={selectedSession ? `Selfie Verifikasi · ${selectedSession.nama}` : "Selfie Verifikasi"}
      />

      <Footnote>
        Semua soal, pengacakan angka kasir, dan penilaian berjalan di server Firebase Cloud Functions. Karyawan biasa tidak dapat membuka halaman ini.
      </Footnote>
    </div>
  );
}
