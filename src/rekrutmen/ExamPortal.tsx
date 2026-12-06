import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  BellOff,
  Camera,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Gamepad2,
  Lock,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  UserCheck,
} from "lucide-react";
import {
  AlertDialog,
  Button,
  Card,
  Eyebrow,
  Footnote,
  IconBadge,
  ListGroup,
  MARK,
  Meter,
  Notice,
  Pill,
  SectionHeader,
  SelectField,
  Spinner,
  StatTile,
  TextAreaField,
  TextField,
  TileValue,
  cx,
  notify,
  tile,
} from "../ui";
import {
  POSISI_MAP,
  profilFieldsForPosisi,
  type KebijakanStrike,
  type ModeTes,
  type PosisiRekrutmen,
  type ProfilJawaban,
  type RingkasanUntukPelamar,
  type SoalUntukPelamar,
} from "../lib/rekrutmenTypes";
import {
  apiLogEvent,
  apiStartSession,
  apiSubmitAnswer,
  apiVerifyToken,
  clearSessionSecret,
  getClientDeviceInfo,
  getOrCreateDeviceBindHash,
  loadSessionSecret,
  saveSessionSecret,
} from "./examApi";
import { useAntiCheat, type AntiCheatEventPayload } from "./useAntiCheat";
import WatermarkLayer from "./WatermarkLayer";

type Stage =
  | "LOADING"
  | "ERROR"
  | "NEED_WA"
  | "KETENTUAN"
  | "PROFIL"
  | "VERIFIKASI"
  | "ACTIVE"
  | "RESULT";

type SessionMeta = {
  sessionId: string;
  nama: string;
  namaMasked?: string;
  waLast4: string;
  tokenMask: string;
  posisi: PosisiRekrutmen;
  posisiLabel: string;
  mode: ModeTes;
  wajibSelfie: boolean;
  kebijakanStrike: KebijakanStrike;
  maxStrikes: number;
  expiresAt: number;
  onsiteTarget: { lat: number; lng: number; maxMeters: number } | null;
};

function formatDurasi(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  if (m <= 0) return `${r} detik`;
  return r > 0 ? `${m} mnt ${r} dtk` : `${m} menit`;
}

function hitungJarakMeter(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const p = 0.017453292519943295;
  const a =
    0.5 -
    Math.cos((lat2 - lat1) * p) / 2 +
    (Math.cos(lat1 * p) * Math.cos(lat2 * p) * (1 - Math.cos((lon2 - lon1) * p))) / 2;
  return 12742 * Math.asin(Math.sqrt(a)) * 1000;
}

/** Cincin skor gaya Apple Health iOS 27 untuk layar hasil akhir pelamar. */
const RingSkorPelamar: React.FC<{ skor: number; tone?: "positive" | "warning" | "negative" }> = ({
  skor,
  tone = "positive",
}) => {
  const size = 104;
  const r = (size - 10) / 2;
  const kel = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, skor / 100));
  const c = size / 2;
  const stroke =
    tone === "negative"
      ? MARK.keluar
      : tone === "warning"
      ? "rgb(var(--ui-warning))"
      : MARK.masuk;

  return (
    <div className="relative shrink-0" style={{ width: size, height: size }} role="img" aria-label={`Skor ${skor} dari 100`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={c} cy={c} r={r} fill="none" stroke="var(--ui-fill)" strokeWidth={9} />
        <circle
          cx={c}
          cy={c}
          r={r}
          fill="none"
          strokeWidth={9}
          strokeLinecap="round"
          stroke={stroke}
          strokeDasharray={`${kel * f} ${kel}`}
          transform={`rotate(-90 ${c} ${c})`}
          className="transition-[stroke-dasharray] duration-700 ease-out motion-reduce:transition-none"
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-title1 font-bold tabular-nums text-label leading-none">{Math.round(skor)}</span>
        <span className="mt-0.5 text-caption2 text-label-3">dari 100</span>
      </div>
    </div>
  );
};

export default function ExamPortal({ token }: { token: string }) {
  const deviceBindHash = useMemo(() => getOrCreateDeviceBindHash(), []);
  const deviceInfo = useMemo(() => getClientDeviceInfo(), []);

  const [stage, setStage] = useState<Stage>("LOADING");
  const [errorMsg, setErrorMsg] = useState("");
  const [errorCanVerifyResult, setErrorCanVerifyResult] = useState(false);

  const [meta, setMeta] = useState<SessionMeta | null>(null);
  const [waLast4, setWaLast4] = useState("");
  const [waError, setWaError] = useState("");
  const [submittingWa, setSubmittingWa] = useState(false);
  const [agreedRules, setAgreedRules] = useState(false);

  // Profil posisi
  const [profil, setProfil] = useState<Partial<ProfilJawaban>>({});
  const [profilError, setProfilError] = useState("");

  // Selfie & GPS
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [selfieDataUrl, setSelfieDataUrl] = useState("");
  const [gpsState, setGpsState] = useState<{
    checking: boolean;
    matched: boolean;
    distance?: number;
    accuracy?: number;
    coord?: { lat: number; lng: number; accuracy: number };
    error?: string;
  }>({ checking: false, matched: false });
  const [startingExam, setStartingExam] = useState(false);

  // Active exam state
  const [sessionSecret, setSessionSecret] = useState("");
  const [question, setQuestion] = useState<SoalUntukPelamar | null>(null);
  const [selectedOption, setSelectedOption] = useState<string | null>(null);
  const [essayText, setEssayText] = useState("");
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [strikeCount, setStrikeCount] = useState(0);
  const [warningPopup, setWarningPopup] = useState<{ title: string; body: string } | null>(null);
  const [summary, setSummary] = useState<RingkasanUntukPelamar | null>(null);

  // Typing forensics for essay
  const typingRef = useRef({
    keystrokes: 0,
    maxJump: 0,
    pasteBlocked: 0,
    prevLen: 0,
  });
  const autoSubmittedForIndexRef = useRef<number>(-1);
  const submittingRef = useRef<boolean>(false);
  const questionRef = useRef<SoalUntukPelamar | null>(null);
  questionRef.current = question;

  // ---------- Stop kamera bersih ----------
  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setCameraActive(false);
  }, []);

  useEffect(() => () => stopCamera(), [stopCamera]);

  // ---------- Validasi token saat halaman dibuka ----------
  const loadTokenInitial = useCallback(async () => {
    setStage("LOADING");
    setErrorMsg("");
    setErrorCanVerifyResult(false);
    try {
      const saved = loadSessionSecret(token);
      const res = await apiVerifyToken({
        token,
        sessionSecret: saved?.secret,
        deviceBindHash,
      });

      if (res.stage === "NEED_WA") {
        setMeta({
          sessionId: res.sessionId,
          nama: res.namaMasked,
          namaMasked: res.namaMasked,
          waLast4: "",
          tokenMask: "",
          posisi: res.posisi,
          posisiLabel: res.posisiLabel,
          mode: res.mode,
          wajibSelfie: res.wajibSelfie,
          kebijakanStrike: res.kebijakanStrike,
          maxStrikes: res.maxStrikes,
          expiresAt: res.expiresAt,
          onsiteTarget: null,
        });
        setStage("NEED_WA");
        return;
      }

      if (res.stage === "RESUME_ACTIVE" && saved) {
        setSessionSecret(saved.secret);
        setMeta({
          sessionId: res.sessionId,
          nama: res.nama,
          waLast4: res.waLast4,
          tokenMask: res.tokenMask,
          posisi: res.posisi,
          posisiLabel: res.posisiLabel,
          mode: res.mode,
          wajibSelfie: false,
          kebijakanStrike: res.kebijakanStrike,
          maxStrikes: res.maxStrikes,
          expiresAt: 0,
          onsiteTarget: null,
        });
        setStrikeCount(res.strikeCount);
        setQuestion(res.question);
        setSelectedOption(null);
        setEssayText("");
        setStage("ACTIVE");
        notify("Halaman dimuat ulang. Waktu soal tetap berjalan di server.", "warning");
        return;
      }

      if (res.stage === "FINISHED") {
        clearSessionSecret(token);
        setSummary(res.candidateSummary);
        setStage("RESULT");
        return;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Link tes tidak bisa dibuka.");
      setErrorCanVerifyResult(Boolean(err?.canVerifyResult));
      setStage("ERROR");
    }
  }, [token, deviceBindHash]);

  useEffect(() => {
    loadTokenInitial();
  }, [loadTokenInitial]);

  // ---------- Verifikasi 4 digit terakhir WA ----------
  const handleVerifyWa = async (e: React.FormEvent) => {
    e.preventDefault();
    const digits = waLast4.replace(/\D/g, "");
    if (digits.length !== 4) {
      setWaError("Masukkan tepat 4 angka terakhir nomor WhatsApp kamu.");
      return;
    }
    setWaError("");
    setSubmittingWa(true);
    try {
      const res = await apiVerifyToken({ token, waLast4: digits, deviceBindHash });
      if (res.stage === "FINISHED") {
        setSummary(res.candidateSummary);
        setStage("RESULT");
        return;
      }
      if (res.stage === "READY_PREFLIGHT") {
        setMeta({
          sessionId: res.sessionId,
          nama: res.nama,
          waLast4: res.waLast4,
          tokenMask: res.tokenMask,
          posisi: res.posisi,
          posisiLabel: res.posisiLabel,
          mode: res.mode,
          wajibSelfie: res.wajibSelfie,
          kebijakanStrike: res.kebijakanStrike,
          maxStrikes: res.maxStrikes,
          expiresAt: res.expiresAt,
          onsiteTarget: res.onsiteTarget,
        });
        setStage("KETENTUAN");
        window.scrollTo({ top: 0, behavior: "smooth" });
      }
    } catch (err: any) {
      setWaError(err?.message || "Verifikasi gagal.");
    } finally {
      setSubmittingWa(false);
    }
  };

  // ---------- Kamera Selfie Awal ----------
  const startCamera = async () => {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Browser ini tidak mendukung akses kamera. Buka link di Google Chrome atau Safari.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
        audio: false,
      });
      streamRef.current = stream;
      setCameraActive(true);
      requestAnimationFrame(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => null);
        }
      });
    } catch {
      setCameraError("Izin kamera ditolak atau sedang dipakai aplikasi lain. Izinkan kamera di pengaturan browser lalu coba lagi.");
    }
  };

  const captureSelfie = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    const vw = video.videoWidth || 480;
    const vh = video.videoHeight || 480;
    const maxDim = 480;
    const scale = Math.min(1, maxDim / Math.max(vw, vh));
    canvas.width = Math.round(vw * scale);
    canvas.height = Math.round(vh * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    // Un-mirror agar foto tersimpan normal
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL("image/jpeg", 0.72);
    setSelfieDataUrl(dataUrl);
    stopCamera();
  };

  // ---------- GPS Check (Khusus Mode ONSITE di Toko) ----------
  const handleCheckGps = () => {
    if (!navigator.geolocation) {
      setGpsState({ checking: false, matched: false, error: "HP ini tidak mendukung deteksi lokasi GPS." });
      return;
    }
    setGpsState({ checking: true, matched: false });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        const accuracy = Math.round(pos.coords.accuracy || 0);
        const target = meta?.onsiteTarget || { lat: -5.3794733, lng: 105.2410961, maxMeters: 50 };
        const dist = Math.round(hitungJarakMeter(lat, lng, target.lat, target.lng));
        const tolerance = Math.min(accuracy, 30);
        const matched = dist - tolerance <= target.maxMeters;
        setGpsState({
          checking: false,
          matched,
          distance: dist,
          accuracy,
          coord: { lat, lng, accuracy },
          error: matched
            ? undefined
            : `Lokasi terbaca ${dist}m dari toko URBAN Gaming (akurasi ±${accuracy}m). Coba geser dekat pintu/jendela lalu cek ulang.`,
        });
      },
      () => {
        setGpsState({
          checking: false,
          matched: false,
          error: "Gagal membaca lokasi. Aktifkan GPS dan izinkan akses lokasi di browser.",
        });
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 }
    );
  };

  // ---------- Validasi Profil Posisi ----------
  const profilFields = useMemo(
    () => (meta ? profilFieldsForPosisi(meta.posisi) : []),
    [meta]
  );

  const handleLanjutDariProfil = (e: React.FormEvent) => {
    e.preventDefault();
    for (const f of profilFields) {
      if (!f.wajib) continue;
      const val = String((profil as any)[f.key] || "").trim();
      if (!val) {
        setProfilError(`Bagian "${f.label}" wajib diisi dulu ya.`);
        return;
      }
      if (f.tipe === "date") {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
          setProfilError("Isi tanggal lahir sesuai KTP dengan benar ya.");
          return;
        }
        const yr = Number(val.slice(0, 4));
        if (yr < 1960 || yr > 2015) {
          setProfilError("Isi tanggal lahir sesuai KTP dengan benar ya.");
          return;
        }
      }
    }
    setProfilError("");
    setStage("VERIFIKASI");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // ---------- Mulai Ujian (Lock Token di Server) ----------
  const handleStartExam = async () => {
    if (!meta) return;
    if (meta.wajibSelfie && !selfieDataUrl) {
      notify("Ambil 1 foto selfie verifikasi dulu sebelum mulai.", "warning");
      return;
    }
    if (meta.mode === "ONSITE" && !gpsState.matched) {
      notify("Verifikasi lokasi di toko URBAN Gaming dulu ya.", "warning");
      return;
    }

    setStartingExam(true);
    try {
      const res = await apiStartSession({
        token,
        waLast4: meta.waLast4 || waLast4.replace(/\D/g, ""),
        profil,
        selfieDataUrl: selfieDataUrl || undefined,
        gps: meta.mode === "ONSITE" ? gpsState.coord || null : null,
        deviceInfo,
        deviceBindHash,
      });

      saveSessionSecret(token, res.sessionId, res.sessionSecret);
      setSessionSecret(res.sessionSecret);
      setStrikeCount(0);
      setQuestion(res.question);
      setSelectedOption(null);
      setEssayText("");
      typingRef.current = { keystrokes: 0, maxJump: 0, pasteBlocked: 0, prevLen: 0 };
      autoSubmittedForIndexRef.current = -1;
      setStage("ACTIVE");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      notify(err?.message || "Gagal memulai ujian. Coba lagi.", "negative");
    } finally {
      setStartingExam(false);
    }
  };

  // ---------- Submit Jawaban 1-per-1 ----------
  const handleSubmitCurrent = useCallback(
    async (forcedTimeout = false) => {
      const q = questionRef.current;
      if (!q || !meta || !sessionSecret || submittingRef.current) return;

      if (!forcedTimeout) {
        if (q.tipe !== "ESAI" && !selectedOption) {
          notify("Pilih salah satu jawaban dulu ya.", "warning");
          return;
        }
        if (q.tipe === "ESAI" && essayText.trim().length < 10) {
          notify("Tulis jawaban minimal 10 karakter dulu ya.", "warning");
          return;
        }
      }

      submittingRef.current = true;
      setSubmittingAnswer(true);
      try {
        const res = await apiSubmitAnswer({
          sessionId: meta.sessionId,
          sessionSecret,
          deviceBindHash,
          questionIndex: q.index,
          selectedOptionId: q.tipe === "ESAI" ? null : selectedOption,
          essayText: q.tipe === "ESAI" ? essayText : null,
          timedOut: forcedTimeout,
          typingMetrics:
            q.tipe === "ESAI"
              ? {
                  keystrokes: typingRef.current.keystrokes,
                  maxJump: typingRef.current.maxJump,
                  pasteBlocked: typingRef.current.pasteBlocked,
                  suspiciousJump: typingRef.current.maxJump >= 22,
                }
              : undefined,
        });

        if (res.done) {
          clearSessionSecret(token);
          setSummary(res.candidateSummary);
          setQuestion(null);
          setStage("RESULT");
          window.scrollTo({ top: 0, behavior: "smooth" });
        } else {
          setQuestion(res.question);
          setSelectedOption(null);
          setEssayText("");
          typingRef.current = { keystrokes: 0, maxJump: 0, pasteBlocked: 0, prevLen: 0 };
          window.scrollTo({ top: 0, behavior: "smooth" });
        }
      } catch (err: any) {
        notify(err?.message || "Sinyal sedang tidak stabil. Coba ketuk lagi.", "negative");
        autoSubmittedForIndexRef.current = -1;
      } finally {
        submittingRef.current = false;
        setSubmittingAnswer(false);
      }
    },
    [meta, sessionSecret, deviceBindHash, selectedOption, essayText, token]
  );

  // ---------- Countdown Timer Tahan Selisih Jam HP (Berbasis Selisih Server) ----------
  const localDeadlineRef = useRef<number>(0);
  useEffect(() => {
    if (stage !== "ACTIVE" || !question) return;
    const serverRefNow = question.serverNow ?? question.servedAt;
    const remainingFromServerMs = Math.max(0, question.deadlineAt - serverRefNow);
    localDeadlineRef.current = Date.now() + remainingFromServerMs;
  }, [stage, question?.index, question?.id, question?.deadlineAt, question?.serverNow, question?.servedAt]);

  useEffect(() => {
    if (stage !== "ACTIVE" || !question) return;
    const tick = () => {
      const remMs = localDeadlineRef.current - Date.now();
      const remSec = Math.max(0, Math.ceil(remMs / 1000));
      setSecondsLeft(remSec);
      if (remMs <= 0 && autoSubmittedForIndexRef.current !== question.index && !submittingRef.current) {
        autoSubmittedForIndexRef.current = question.index;
        handleSubmitCurrent(true);
      }
    };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [stage, question, handleSubmitCurrent]);

  // ---------- Anti-Cheat Listener Selama ACTIVE ----------
  const handleAntiCheatEvent = useCallback(
    async (ev: AntiCheatEventPayload) => {
      if (!meta || !sessionSecret || stage !== "ACTIVE") return;
      try {
        const res = await apiLogEvent({
          sessionId: meta.sessionId,
          sessionSecret,
          deviceBindHash,
          type: ev.type,
          durationMs: ev.durationMs,
          questionIndex: questionRef.current?.index,
          detail: ev.detail,
        });

        setStrikeCount(res.strikeCount);
        if (res.terminated) {
          clearSessionSecret(token);
          setWarningPopup(null);
          setQuestion(null);
          if (res.candidateSummary) setSummary(res.candidateSummary);
          setStage("RESULT");
          return;
        }

        if (res.countedAsStrike) {
          const sisa = Math.max(0, res.maxStrikes - res.strikeCount);
          setWarningPopup({
            title:
              sisa <= 1
                ? `Peringatan Terakhir (${res.strikeCount}/${res.maxStrikes - 1})`
                : `Peringatan ${res.strikeCount} dari ${res.maxStrikes - 1}`,
            body:
              sisa <= 1
                ? `${ev.detail || "Terdeteksi keluar dari layar ujian."} Kalau terulang 1 kali lagi atau keluar terlalu lama, ujian langsung ditutup otomatis.`
                : `${ev.detail || "Terdeteksi keluar dari layar ujian."} Tetap berada di halaman ini sampai seluruh soal selesai.`,
          });
        } else if (ev.type === "COPY_ATTEMPT" || ev.type === "PASTE_ATTEMPT") {
          notify("Salin dan tempel teks dinonaktifkan selama ujian berlangsung.", "warning");
        }
      } catch {
        /* abaikan bila sinyal putus sesaat */
      }
    },
    [meta, sessionSecret, deviceBindHash, stage, token]
  );

  useAntiCheat({
    enabled: stage === "ACTIVE",
    isEssayQuestion: question?.tipe === "ESAI",
    onEvent: handleAntiCheatEvent,
  });

  // ---------- Copy Link Helper (Bila terjebak In-App Browser) ----------
  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify("Link tes disalin. Tempel di Google Chrome atau Safari.", "positive");
    } catch {
      notify("Salin link dari bilah alamat browser, lalu buka di Chrome atau Safari.", "info");
    }
  };

  // ============================================================================
  // RENDER UI (Apple iOS 27 Liquid Glass — Mobile-First 390px)
  // ============================================================================

  const containerCls =
    "min-h-[100dvh] apple-canvas text-label flex flex-col items-center px-4 py-6 sm:py-10 pb-[max(28px,env(safe-area-inset-bottom))]";

  // 1. LOADING
  if (stage === "LOADING") {
    return (
      <div className={cx(containerCls, "justify-center")}>
        <Card className="w-full max-w-[560px] py-10 text-center">
          <div className="flex flex-col items-center gap-3">
            <Spinner size="lg" />
            <p className="text-headline text-label">Memeriksa undangan tes...</p>
            <p className="text-footnote text-label-2">Tunggu sebentar, sedang menyambungkan ke URBAN Gaming.</p>
          </div>
        </Card>
      </div>
    );
  }

  // 2. ERROR / DITOLAK
  if (stage === "ERROR") {
    return (
      <div className={cx(containerCls, "justify-center")}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in zoom-in-95 duration-300">
          <Card variant="hero" accent="red">
            <div className="flex flex-col items-center text-center py-3">
              <IconBadge color="red" variant="tinted" className="h-14 w-14 rounded-card [&>svg]:h-7 [&>svg]:w-7 mb-4">
                <Lock />
              </IconBadge>
              <h1 className="text-title2 font-bold text-label">Undangan tidak bisa dibuka</h1>
              <p className="mt-2 text-subhead text-label-2 leading-relaxed">{errorMsg}</p>
            </div>

            {errorCanVerifyResult && (
              <form onSubmit={handleVerifyWa} className="mt-4 pt-4 border-t border-sep space-y-3">
                <p className="text-footnote text-label-2">
                  Sudah menyelesaikan tes? Masukkan 4 angka terakhir nomor WhatsApp kamu untuk melihat ringkasan hasil.
                </p>
                <TextField
                  label="4 angka terakhir nomor WA"
                  inputMode="numeric"
                  maxLength={4}
                  placeholder="Contoh: 4821"
                  value={waLast4}
                  onChange={(e) => setWaLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  error={waError}
                />
                <Button type="submit" variant="filled" size="lg" block loading={submittingWa}>
                  Lihat Ringkasan Hasil
                </Button>
              </form>
            )}
          </Card>
          <Footnote className="text-center">URBAN Gaming Lampung · Portal Seleksi Calon Karyawan</Footnote>
        </div>
      </div>
    );
  }

  // 3. NEED_WA (Verifikasi 4 Digit WA + Deteksi In-App Browser)
  if (stage === "NEED_WA" && meta) {
    const pos = POSISI_MAP[meta.posisi];
    const batasTeks = new Date(meta.expiresAt).toLocaleString("id-ID", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Jakarta",
    });

    return (
      <div className={cx(containerCls, "justify-center")}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <Card variant="hero" accent="blue">
            <div className="flex items-center gap-3.5 mb-4">
              <IconBadge color="blue" variant="solid" className="h-12 w-12 rounded-tile [&>svg]:h-6 [&>svg]:w-6">
                <Gamepad2 />
              </IconBadge>
              <div className="min-w-0">
                <Eyebrow>URBAN Gaming Lampung</Eyebrow>
                <h1 className="text-title2 font-bold text-label truncate">Tes Seleksi Kerja</h1>
              </div>
            </div>

            <div className={cx(tile, "p-3.5 space-y-2 mb-4")}>
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-label-2">Undangan untuk</span>
                <span className="text-subhead font-semibold text-label">{meta.namaMasked}</span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-label-2">Posisi</span>
                <Pill color="indigo">{pos.pendek}</Pill>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-label-2">Jenis tes</span>
                <Pill color={meta.mode === "ONSITE" ? "orange" : "blue"}>
                  {meta.mode === "ONSITE" ? "Verifikasi di Toko (5 mnt)" : "Online Tahap Awal (±22 mnt)"}
                </Pill>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-caption text-label-2">Link aktif sampai</span>
                <span className="text-caption font-semibold tabular-nums text-label">{batasTeks} WIB</span>
              </div>
            </div>

            {deviceInfo.isInAppBrowser && (
              <Notice tone="warning" className="mb-4">
                <div className="space-y-2">
                  <p className="font-semibold text-label">Jangan kerjakan di browser bawaan WhatsApp / IG</p>
                  <p className="text-caption text-label-2 leading-relaxed">
                    Kamera selfie dan pengawas layar sering bermasalah di browser dalam aplikasi. Ketuk tombol di bawah untuk menyalin link, lalu buka di <b>Google Chrome</b> (Android) atau <b>Safari</b> (iPhone).
                  </p>
                  <Button variant="gray" size="sm" icon={<Copy />} onClick={handleCopyCurrentUrl}>
                    Salin Link Tes
                  </Button>
                </div>
              </Notice>
            )}

            <form onSubmit={handleVerifyWa} className="space-y-4">
              <TextField
                label="Verifikasi 4 angka terakhir WhatsApp"
                hint="Masukkan 4 angka terakhir dari nomor WA yang kamu pakai melamar."
                inputMode="numeric"
                autoComplete="off"
                maxLength={4}
                size="lg"
                placeholder="Contoh: 4821"
                value={waLast4}
                onChange={(e) => {
                  setWaLast4(e.target.value.replace(/\D/g, "").slice(0, 4));
                  setWaError("");
                }}
                error={waError}
                required
              />

              <Button type="submit" variant="filled" size="lg" block loading={submittingWa}>
                Lanjut ke Ketentuan Tes
              </Button>
            </form>
          </Card>

          <Footnote className="text-center">
            Token tes ini bersifat pribadi (1 link hanya untuk 1 orang dan 1 HP). Jangan bagikan ke orang lain.
          </Footnote>
        </div>
      </div>
    );
  }

  // 4. KETENTUAN & TATA CARA DI AWAL
  if (stage === "KETENTUAN" && meta) {
    const pos = POSISI_MAP[meta.posisi];
    const maksPeringatan = Math.max(1, meta.maxStrikes - 1);

    return (
      <div className={containerCls}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <Eyebrow>Langkah 1 dari {meta.mode === "ONSITE" ? "2" : "3"}</Eyebrow>
              <h1 className="text-title2 font-bold text-label mt-0.5">Ketentuan & Tata Cara</h1>
            </div>
            <Pill color="indigo">{pos.pendek}</Pill>
          </div>

          <Card variant="hero" accent="blue">
            <p className="text-callout text-label">
              Halo <span className="font-semibold">{meta.nama}</span>, terima kasih sudah melamar untuk posisi{" "}
              <span className="font-semibold">{pos.label}</span> di URBAN Gaming Lampung.
            </p>
            <p className="mt-2 text-footnote text-label-2 leading-relaxed">
              Baca aturan di bawah sebentar ya supaya pengerjaanmu lancar tanpa kendala teknis. Ujian ini belum dimulai dan waktunya belum berjalan.
            </p>
          </Card>

          <SectionHeader title="Alur pengerjaan" />
          <ListGroup>
            {[
              ...(meta.mode === "REMOTE"
                ? [
                    {
                      icon: <UserCheck />,
                      color: "blue" as const,
                      title: "1. Isi data kelayakan singkat",
                      desc: "Domisili Bandar Lampung, kesiapan shift kerja, dan info dasar posisi yang dilamar.",
                    },
                  ]
                : []),
              {
                icon: <Camera />,
                color: "teal" as const,
                title: meta.mode === "ONSITE" ? "1. Foto selfie & cek lokasi toko" : "2. Ambil 1 foto selfie verifikasi",
                desc:
                  meta.mode === "ONSITE"
                    ? "1x selfie wajah + pastikan GPS aktif di dalam area toko URBAN Gaming Lampung."
                    : "Cukup 1 kali foto wajah di awal sebelum masuk ke soal pertama.",
              },
              {
                icon: <Clock />,
                color: "indigo" as const,
                title: meta.mode === "ONSITE" ? "2. Kerjakan 10 soal cepat (±5 menit)" : "3. Kerjakan soal satu per satu (±20–25 menit)",
                desc: "Kejujuran kerja, situasi jaga toko, ketelitian kasir, dan pengetahuan konsol & dunia game.",
              },
              {
                icon: <CheckCircle2 />,
                color: "green" as const,
                title: meta.mode === "ONSITE" ? "3. Langsung lihat hasil akhir" : "4. Langsung lihat ringkasan hasil",
                desc: "Hasil langsung tampil di layar begitu selesai dan otomatis masuk ke tim URBAN Gaming.",
              },
            ].map((item, idx) => (
              <div key={idx} className="flex items-start gap-3 px-4 py-3.5 border-b border-sep last:border-b-0">
                <IconBadge color={item.color} className="mt-0.5">
                  {item.icon}
                </IconBadge>
                <div className="min-w-0 flex-1">
                  <p className="text-subhead font-semibold text-label leading-snug">{item.title}</p>
                  <p className="mt-0.5 text-footnote text-label-2 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </ListGroup>

          <SectionHeader title="Aturan penting (Wajib dipatuhi)" />
          <ListGroup>
            {[
              {
                icon: <Smartphone />,
                color: "red" as const,
                title: "Jangan keluar dari halaman tes",
                desc: `Dilarang pindah aplikasi, buka tab baru, atau pakai layar terbagi (split-screen / pop-up). Batas peringatan ${maksPeringatan} kali — jika terulang lagi atau keluar lebih dari 15 detik, ujian langsung ditutup otomatis.`,
              },
              {
                icon: <BellOff />,
                color: "orange" as const,
                title: "Aktifkan mode Jangan Ganggu (DND)",
                desc: "Nyalakan mode Jangan Ganggu di HP sekarang supaya telepon masuk atau banner chat WhatsApp tidak tidak sengaja membuatmu keluar layar.",
              },
              {
                icon: <Clock />,
                color: "purple" as const,
                title: "Waktu per soal & tidak bisa mundur",
                desc: "Setiap soal punya hitung mundur sendiri. Kalau waktu habis, sistem otomatis lanjut ke soal berikutnya.",
              },
              {
                icon: <ShieldCheck />,
                color: "green" as const,
                title: "Kerjakan jujur oleh diri sendiri",
                desc: "1 link hanya berlaku 1 kali di 1 HP tanpa bantuan orang lain atau AI. Sistem mencatat pola pengerjaan untuk menjaga keadilan semua pelamar.",
              },
            ].map((item, idx) => (
              <div key={idx} className="flex items-start gap-3 px-4 py-3.5 border-b border-sep last:border-b-0">
                <IconBadge color={item.color} className="mt-0.5">
                  {item.icon}
                </IconBadge>
                <div className="min-w-0 flex-1">
                  <p className="text-subhead font-semibold text-label leading-snug">{item.title}</p>
                  <p className="mt-0.5 text-footnote text-label-2 leading-relaxed">{item.desc}</p>
                </div>
              </div>
            ))}
          </ListGroup>

          <Card>
            <label className="flex items-start gap-3 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={agreedRules}
                onChange={(e) => setAgreedRules(e.target.checked)}
                className="mt-1 h-5 w-5 shrink-0 rounded accent-tint"
              />
              <span className="text-subhead text-label leading-snug">
                Saya sudah membaca ketentuan dan tata cara di atas, sudah mengaktifkan mode Jangan Ganggu di HP, dan siap mengerjakan ujian ini sendiri dengan jujur.
              </span>
            </label>

            <div className="mt-4">
              <Button
                variant="filled"
                size="lg"
                block
                disabled={!agreedRules}
                onClick={() => {
                  setStage(meta.mode === "ONSITE" ? "VERIFIKASI" : "PROFIL");
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                {meta.mode === "ONSITE" ? "Lanjut ke Verifikasi Selfie & Lokasi" : "Lanjut Isi Data Kelayakan"}
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // 5. DATA KELAYAKAN & PROFIL POSISI (REMOTE)
  if (stage === "PROFIL" && meta) {
    const pos = POSISI_MAP[meta.posisi];
    return (
      <div className={containerCls}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <Eyebrow>Langkah 2 dari 3</Eyebrow>
              <h1 className="text-title2 font-bold text-label mt-0.5">Data Kelayakan Posisi</h1>
            </div>
            <Pill color="indigo">{pos.pendek}</Pill>
          </div>

          <Notice tone="info">
            Isi sejujurnya sesuai kondisimu sekarang ya. Data ini belum dihitung waktunya dan membantu kami melihat kecocokan jadwal serta posisi <b>{pos.label}</b>.
          </Notice>

          <form onSubmit={handleLanjutDariProfil} className="space-y-4">
            <Card>
              <div className="space-y-4">
                {profilFields.map((f) => {
                  const val = String((profil as any)[f.key] ?? "");
                  if (f.tipe === "select") {
                    return (
                      <SelectField
                        key={f.key}
                        label={f.label}
                        hint={f.hint}
                        required={f.wajib}
                        value={val}
                        onChange={(e) => {
                          setProfil((prev) => ({ ...prev, [f.key]: e.target.value }));
                          setProfilError("");
                        }}
                      >
                        <option value="">-- Pilih jawaban --</option>
                        {(f.opsi || []).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </SelectField>
                    );
                  }
                  if (f.tipe === "date") {
                    return (
                      <TextField
                        key={f.key}
                        type="date"
                        min="1960-01-01"
                        max="2015-12-31"
                        label={f.label}
                        hint={f.hint}
                        required={f.wajib}
                        inputClassName="w-full min-h-[44px]"
                        value={val}
                        onChange={(e) => {
                          setProfil((prev) => ({ ...prev, [f.key]: e.target.value }));
                          setProfilError("");
                        }}
                      />
                    );
                  }
                  return (
                    <TextField
                      key={f.key}
                      label={f.label}
                      hint={f.hint}
                      required={f.wajib}
                      placeholder={f.placeholder}
                      value={val}
                      onChange={(e) => {
                        setProfil((prev) => ({ ...prev, [f.key]: e.target.value }));
                        setProfilError("");
                      }}
                    />
                  );
                })}

                <TextAreaField
                  label="Catatan tambahan / pengalaman kerja singkat (opsional)"
                  placeholder="Contoh: Pernah jaga konter HP 1 tahun, terbiasa pakai kasir HP, dan hobi main PS4/PS5."
                  rows={3}
                  value={profil.catatanTambahan || ""}
                  onChange={(e) => setProfil((prev) => ({ ...prev, catatanTambahan: e.target.value }))}
                />
              </div>

              {profilError && (
                <Notice tone="negative" className="mt-4">
                  {profilError}
                </Notice>
              )}

              <div className="mt-5 flex gap-2.5">
                <Button
                  variant="gray"
                  size="lg"
                  onClick={() => {
                    setStage("KETENTUAN");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Kembali
                </Button>
                <Button type="submit" variant="filled" size="lg" block>
                  Lanjut ke Foto Selfie
                </Button>
              </div>
            </Card>
          </form>
        </div>
      </div>
    );
  }

  // 6. VERIFIKASI SELFIE AWAL (+ GPS BILA ONSITE)
  if (stage === "VERIFIKASI" && meta) {
    const canStart = (!meta.wajibSelfie || Boolean(selfieDataUrl)) && (meta.mode !== "ONSITE" || gpsState.matched);
    return (
      <div className={containerCls}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <Eyebrow>Langkah Terakhir Sebelum Mulai</Eyebrow>
              <h1 className="text-title2 font-bold text-label mt-0.5">Verifikasi Wajah{meta.mode === "ONSITE" ? " & Lokasi" : ""}</h1>
            </div>
            <Pill color="teal">1x Selfie</Pill>
          </div>

          {meta.wajibSelfie && (
            <Card
              title="Foto Selfie Awal"
              subtitle="1 foto verifikasi sebelum mulai"
              icon={<Camera />}
              iconColor="teal"
            >
              <canvas ref={canvasRef} className="hidden" />
              <p className="mb-3.5 text-footnote text-label-2 leading-relaxed">
                Pastikan wajah terlihat jelas di tempat terang. Foto hanya disimpan sementara untuk pencocokan identitas saat interview.
              </p>

              {selfieDataUrl ? (
                <div className="space-y-3">
                  <div className="relative mx-auto w-full max-w-[280px] aspect-square overflow-hidden rounded-card ring-1 ring-edge">
                    <img src={selfieDataUrl} alt="Selfie verifikasi" className="h-full w-full object-cover" />
                    <div className="absolute bottom-2.5 left-2.5 rounded-full bg-white/92 dark:bg-surface/90 backdrop-blur-md shadow-sm">
                      <Pill tone="positive" icon={<Check />}>
                        Foto siap
                      </Pill>
                    </div>
                  </div>
                  <div className="flex justify-center">
                    <Button
                      variant="gray"
                      size="sm"
                      icon={<RefreshCw />}
                      onClick={() => {
                        setSelfieDataUrl("");
                        startCamera();
                      }}
                    >
                      Foto Ulang
                    </Button>
                  </div>
                </div>
              ) : cameraActive ? (
                <div className="space-y-3">
                  <div className="relative mx-auto w-full max-w-[280px] aspect-square overflow-hidden rounded-card bg-black ring-1 ring-edge">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="h-full w-full object-cover -scale-x-100"
                    />
                  </div>
                  <Button variant="filled" size="lg" block icon={<Camera />} onClick={captureSelfie}>
                    Ambil Foto Selfie
                  </Button>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className={cx(tile, "p-6 text-center space-y-2")}>
                    <IconBadge color="teal" variant="tinted" className="mx-auto h-12 w-12 rounded-full [&>svg]:h-6 [&>svg]:w-6">
                      <Camera />
                    </IconBadge>
                    <p className="text-subhead font-medium text-label">Kamera depan belum dinyalakan</p>
                    <p className="text-caption text-label-2">Hanya mengambil 1 foto verifikasi sebelum soal dimulai.</p>
                  </div>
                  {cameraError && <Notice tone="negative">{cameraError}</Notice>}
                  <Button variant="filled" size="lg" block icon={<Camera />} onClick={startCamera}>
                    Buka Kamera Depan
                  </Button>
                </div>
              )}
            </Card>
          )}

          {meta.mode === "ONSITE" && (
            <Card
              title="Cek Lokasi Toko URBAN Gaming"
              subtitle="Radius 50m area toko"
              icon={<MapPin />}
              iconColor="orange"
            >
              <div className="space-y-3">
                <p className="text-footnote text-label-2 leading-relaxed">
                  Tes verifikasi ini khusus dikerjakan di dalam area toko Jl. Purnawirawan Raya No.114, Bandar Lampung.
                </p>
                {gpsState.matched ? (
                  <Notice tone="info">
                    Lokasi cocok! Terbaca <b>{gpsState.distance} meter</b> dari toko URBAN Gaming (akurasi ±{gpsState.accuracy}m).
                  </Notice>
                ) : gpsState.error ? (
                  <Notice tone="negative">{gpsState.error}</Notice>
                ) : (
                  <p className="text-footnote text-label-2">
                    Ketuk tombol di bawah untuk memastikan kamu sudah berada di lokasi toko.
                  </p>
                )}
                <Button
                  variant={gpsState.matched ? "gray" : "filled"}
                  size="md"
                  block
                  icon={<MapPin />}
                  loading={gpsState.checking}
                  onClick={handleCheckGps}
                >
                  {gpsState.matched ? "Cek Ulang Lokasi" : "Verifikasi Lokasi Sekarang"}
                </Button>
              </div>
            </Card>
          )}

          <Card>
            <Notice tone="warning" className="mb-4">
              Begitu kamu ketuk <b>Mulai Ujian Sekarang</b>, timer soal pertama langsung berjalan dan link ini terkunci khusus di HP ini.
            </Notice>
            <div className="flex gap-2.5">
              <Button
                variant="gray"
                size="lg"
                onClick={() => {
                  stopCamera();
                  setStage(meta.mode === "ONSITE" ? "KETENTUAN" : "PROFIL");
                }}
              >
                Kembali
              </Button>
              <Button
                variant="filled"
                size="lg"
                block
                disabled={!canStart}
                loading={startingExam}
                onClick={handleStartExam}
              >
                Mulai Ujian Sekarang
              </Button>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  // 7. LAYAR UJIAN AKTIF (1-SOAL-1-KIRIM, FOKUS PENUH, WATERMARK, TIMER SERVER)
  if (stage === "ACTIVE" && meta && question) {
    const progressFrac = (question.index + 1) / Math.max(1, question.total);
    const urgentRed = secondsLeft <= 4;
    const urgentOrange = !urgentRed && secondsLeft <= 7;
    const maksPeringatan = Math.max(1, meta.maxStrikes - 1);
    const letters = ["A", "B", "C", "D", "E"];
    const watermarkLabel = `${meta.nama} · ****${meta.waLast4} · URBAN`;

    return (
      <div
        translate="no"
        className="min-h-[100dvh] apple-canvas text-label flex flex-col select-none"
        onDragStart={(e) => e.preventDefault()}
      >
        {/* Top Bar Translucent Sticky (Apple iOS 27 .apple-bar) */}
        <header className="sticky top-0 z-30 apple-bar border-b border-sep px-4 py-3">
          <div className="mx-auto max-w-[560px] space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex items-center gap-2">
                <Pill color="blue">{question.modulLabel}</Pill>
                <span className="text-caption font-semibold tabular-nums text-label-2 shrink-0">
                  {question.index + 1}/{question.total}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {strikeCount > 0 && (
                  <Pill tone="warning" icon={<AlertTriangle />}>
                    Peringatan {strikeCount}/{maksPeringatan}
                  </Pill>
                )}
                <span
                  className={cx(
                    "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-subhead font-bold tabular-nums transition-colors",
                    urgentRed
                      ? "bg-negative text-white animate-pulse"
                      : urgentOrange
                      ? "bg-warning/20 text-warning"
                      : "bg-fill text-label"
                  )}
                  aria-live="polite"
                >
                  <Clock className="h-3.5 w-3.5" aria-hidden />
                  {secondsLeft} dtk
                </span>
              </div>
            </div>
            <Meter
              size="sm"
              fraction={progressFrac}
              color={urgentRed ? MARK.keluar : "rgb(var(--ui-tint))"}
              label={`Soal ${question.index + 1} dari ${question.total}`}
            />
          </div>
        </header>

        {/* Area Soal */}
        <main className="flex-1 px-4 py-5 pb-28">
          <div className="mx-auto max-w-[560px] space-y-4">
            <Card className="relative overflow-hidden">
              <WatermarkLayer label={watermarkLabel} />
              <div className="relative z-10 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <Eyebrow>Soal nomor {question.index + 1}</Eyebrow>
                  <span className="text-caption text-label-3 tabular-nums">
                    Batas {question.durationSec} detik
                  </span>
                </div>

                <p className="text-headline sm:text-title3 font-semibold text-label leading-snug">
                  {question.pertanyaan}
                </p>

                {question.tipe === "ESAI" ? (
                  <div className="pt-1 space-y-2 select-text">
                    <TextAreaField
                      rows={5}
                      placeholder="Ketik jawabanmu langsung di sini dengan bahasa sendiri (fitur tempel/paste dimatikan)..."
                      value={essayText}
                      onPaste={(e) => {
                        e.preventDefault();
                        typingRef.current.pasteBlocked += 1;
                        notify("Tempel teks tidak diperbolehkan. Ketik langsung dengan bahasamu sendiri.", "warning");
                      }}
                      onDrop={(e) => e.preventDefault()}
                      onChange={(e) => {
                        const next = e.target.value;
                        const delta = next.length - typingRef.current.prevLen;
                        if (delta > 0) {
                          typingRef.current.keystrokes += 1;
                          if (delta > typingRef.current.maxJump) typingRef.current.maxJump = delta;
                        }
                        typingRef.current.prevLen = next.length;
                        setEssayText(next);
                      }}
                    />
                    <div className="flex items-center justify-between text-caption text-label-2">
                      <span>Tulis jujur dan jelas, cukup 2–4 kalimat.</span>
                      <span className="tabular-nums">{essayText.trim().length} karakter</span>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-2.5 pt-1">
                    {(question.opsi || []).map((opt, idx) => {
                      const active = selectedOption === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setSelectedOption(opt.id)}
                          className={cx(
                            "w-full min-h-[54px] rounded-tile px-3.5 py-3 text-left flex items-start gap-3 transition-[background-color,transform,box-shadow] duration-150 active:scale-[0.99] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                            active
                              ? "bg-tint/[0.14] dark:bg-tint/[0.24] ring-2 ring-tint text-label"
                              : "apple-tile ring-1 ring-edge hover:bg-fill/70 text-label"
                          )}
                        >
                          <span
                            className={cx(
                              "mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-caption font-bold transition-colors",
                              active ? "bg-tint text-white" : "bg-fill text-label-2"
                            )}
                          >
                            {letters[idx] || idx + 1}
                          </span>
                          <span className="text-subhead font-medium leading-snug">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </main>

        {/* Sticky Bottom Action Bar */}
        <footer className="fixed bottom-0 inset-x-0 z-30 apple-bar border-t border-sep px-4 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
          <div className="mx-auto max-w-lg">
            <Button
              variant="filled"
              size="lg"
              block
              loading={submittingAnswer}
              disabled={question.tipe === "ESAI" ? essayText.trim().length < 10 : !selectedOption}
              onClick={() => handleSubmitCurrent(false)}
            >
              {question.index + 1 >= question.total ? "Kirim & Lihat Hasil Akhir" : "Lanjut Soal Berikutnya"}
            </Button>
          </div>
        </footer>

        {/* Peringatan Strike Pelanggaran Layar */}
        <AlertDialog
          open={Boolean(warningPopup)}
          onClose={() => setWarningPopup(null)}
          dismissible={false}
          icon={<ShieldAlert />}
          iconColor="orange"
          title={warningPopup?.title || "Peringatan Layar"}
          description={warningPopup?.body}
          actions={[
            {
              label: "Saya Mengerti, Lanjut Kerjakan",
              role: "primary",
              onClick: () => setWarningPopup(null),
            },
          ]}
        />
      </div>
    );
  }

  // 8. HASIL DI AKHIR (Layar Rapor Ringkas & Humanis untuk Pelamar)
  if (stage === "RESULT") {
    const isTerm = summary?.status === "TERMINATED";
    const skorUtama = summary?.skorRingkas?.kesesuaianUmum ?? 0;
    const toneUtama: "positive" | "warning" | "negative" = isTerm
      ? "negative"
      : skorUtama >= 75
      ? "positive"
      : "warning";

    return (
      <div className={containerCls}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <Card variant="hero" accent={isTerm ? "red" : "green"}>
            <div className="flex flex-col items-center text-center py-2">
              <Pill tone={isTerm ? "negative" : "positive"} icon={isTerm ? <ShieldAlert /> : <CheckCircle2 />}>
                {isTerm ? "Ujian Dihentikan Sistem" : "Ujian Selesai"}
              </Pill>
              <h1 className="mt-3 text-title2 font-bold text-label">
                {summary ? `Hasil Tes · ${summary.nama}` : "Ujian Sudah Selesai"}
              </h1>
              {summary?.posisiLabel && (
                <p className="mt-1 text-footnote text-label-2">
                  {summary.posisiLabel} · {summary.mode === "ONSITE" ? "Verifikasi Toko" : "Tahap Awal"}
                </p>
              )}

              {summary?.tampilkanSkor && summary.skorRingkas && !isTerm && (
                <div className="mt-5 flex flex-col items-center">
                  <RingSkorPelamar skor={skorUtama} tone={toneUtama} />
                  <p className="mt-2 text-caption font-semibold text-label-2">
                    Skor Gabungan Teknis, Kasir & Situasi
                  </p>
                </div>
              )}
            </div>

            {summary && (
              <div className="mt-4 grid grid-cols-2 gap-2.5">
                <StatTile
                  label="Soal terjawab"
                  accent="blue"
                  value={
                    <TileValue>
                      {summary.answeredCount}/{summary.totalQuestions}
                    </TileValue>
                  }
                />
                <StatTile
                  label="Waktu tempuh"
                  accent="teal"
                  value={<TileValue>{formatDurasi(summary.totalDurationSec)}</TileValue>}
                />
              </div>
            )}
          </Card>

          {summary?.tampilkanSkor && summary.skorRingkas && (
            <Card title="Rincian Hasil Pengerjaan" icon={<Gamepad2 />} iconColor="indigo">
              <div className="space-y-3.5">
                {[
                  {
                    label: "Penalaran Konsol & Dunia Game",
                    val: summary.skorRingkas.penalaranKonsolGame,
                    color: "rgb(var(--ui-indigo, 97 85 245))",
                  },
                  {
                    label: "Ketelitian & Hitung Kasir",
                    val: summary.skorRingkas.ketelitianKasir,
                    color: "rgb(var(--ui-tint))",
                  },
                  {
                    label: "Penalaran Situasi Jaga Toko",
                    val: summary.skorRingkas.penalaranSituasi,
                    color: MARK.masuk,
                  },
                ].map((row) => (
                  <div key={row.label}>
                    <div className="flex items-baseline justify-between gap-2 mb-1.5">
                      <span className="text-subhead font-medium text-label">{row.label}</span>
                      <span className="text-subhead font-bold tabular-nums text-label">{row.val}%</span>
                    </div>
                    <Meter fraction={row.val / 100} color={row.color} label={row.label} />
                  </div>
                ))}
              </div>
              <p className="mt-3.5 text-caption text-label-2 leading-relaxed">
                Penilaian akhir dari tim URBAN Gaming juga menggabungkan hasil kuesioner sikap kerja, jawaban singkat, dan kecocokan jadwal toko.
              </p>
            </Card>
          )}

          {summary?.kelayakanRingkas && summary.kelayakanRingkas.length > 0 && (
            <Card title="Ringkasan Profil Posisi" icon={<UserCheck />} iconColor="blue">
              <div className="divide-y divide-sep">
                {summary.kelayakanRingkas.map((k) => (
                  <div key={k.label} className="py-2.5 flex flex-col gap-0.5 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                    <span className="text-footnote text-label-2">{k.label}</span>
                    <span className="text-subhead font-semibold text-label sm:text-right">{k.nilai}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <Card>
            <Notice tone={isTerm ? "negative" : "info"}>
              {summary?.pesanPenutup ||
                "Terima kasih sudah menyelesaikan tes seleksi URBAN Gaming Lampung. Tim kami akan menghubungi kandidat yang sesuai lewat WhatsApp."}
            </Notice>
            <p className="mt-3 text-center text-caption text-label-2">
              Link ini sudah selesai dipakai. Kamu bisa menutup halaman browser ini sekarang.
            </p>
          </Card>

          <Footnote className="text-center">
            URBAN Gaming Lampung · Jl. Purnawirawan Raya No.114, Gn. Terang, Bandar Lampung
          </Footnote>
        </div>
      </div>
    );
  }

  return null;
}
