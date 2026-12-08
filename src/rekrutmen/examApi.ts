/**
 * KLIEN API PORTAL UJIAN PELAMAR (Zero Firebase Auth / Zero Firestore SDK).
 * Seluruh komunikasi pelamar dikirim langsung ke Cloud Functions v2 (asia-southeast1)
 * memakai token 1x pakai + sessionSecret agar 100% terisolasi dari data pembukuan & ProsperoEden.
 */

import type {
  EventPelanggaran,
  KebijakanStrike,
  ModeTes,
  PosisiRekrutmen,
  ProfilJawaban,
  RingkasanUntukPelamar,
  SoalUntukPelamar,
} from "../lib/rekrutmenTypes";

const PROJECT_ID = (import.meta.env.VITE_FIREBASE_PROJECT_ID as string) || "pembukuan-app-digital-urban";
const API_BASE =
  (import.meta.env.VITE_REKRUTMEN_API_BASE as string)?.replace(/\/$/, "") ||
  `https://asia-southeast1-${PROJECT_ID}.cloudfunctions.net`;

const DEVICE_STORAGE_KEY = "urban_rekrutmen_device_id";
const SECRET_STORAGE_PREFIX = "urban_rekrutmen_secret_";
const PREFILL_WA_PREFIX = "urban_rekrutmen_prefill_wa_";

export function saveApplyResumeWa(token: string, waLast4: string) {
  try {
    sessionStorage.setItem(`${PREFILL_WA_PREFIX}${token.toUpperCase()}`, waLast4);
  } catch {
    /* mode privat */
  }
}

export function consumeApplyResumeWa(token: string): string | null {
  try {
    const key = `${PREFILL_WA_PREFIX}${token.toUpperCase()}`;
    const v = sessionStorage.getItem(key);
    if (v) sessionStorage.removeItem(key);
    return v && /^\d{4}$/.test(v) ? v : null;
  } catch {
    return null;
  }
}

/** ID perangkat lokal persisten untuk mengunci 1 sesi = 1 perangkat. */
export function getOrCreateDeviceBindHash(): string {
  try {
    const existing = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (existing && existing.length >= 16) return existing;
    const raw =
      typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}-${Math.random().toString(36).slice(2)}`;
    const uaPart = typeof navigator !== "undefined" ? navigator.userAgent.slice(0, 40) : "web";
    const scr = typeof window !== "undefined" ? `${window.screen.width}x${window.screen.height}` : "0x0";
    const id = `dev_${raw}_${scr}_${uaPart.length}`;
    localStorage.setItem(DEVICE_STORAGE_KEY, id);
    return id;
  } catch {
    return `dev_ephemeral_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }
}

export function saveSessionSecret(token: string, sessionId: string, secret: string) {
  try {
    sessionStorage.setItem(
      `${SECRET_STORAGE_PREFIX}${token.toUpperCase()}`,
      JSON.stringify({ sessionId, secret })
    );
  } catch {
    /* mode privat: abaikan */
  }
}

export function loadSessionSecret(token: string): { sessionId: string; secret: string } | null {
  try {
    const raw = sessionStorage.getItem(`${SECRET_STORAGE_PREFIX}${token.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed?.sessionId && parsed?.secret) return parsed;
    return null;
  } catch {
    return null;
  }
}

export function clearSessionSecret(token: string) {
  try {
    sessionStorage.removeItem(`${SECRET_STORAGE_PREFIX}${token.toUpperCase()}`);
  } catch {
    /* abaikan */
  }
}

export function getClientDeviceInfo() {
  const ua = typeof navigator !== "undefined" ? navigator.userAgent || "" : "";
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  const isAndroid = /Android/i.test(ua);
  const isInAppBrowser =
    /FBAN|FBAV|Instagram|Line\/|TikTok|BytedanceWebview|Musical_ly|WhatsApp|Snapchat|\bwv\b/i.test(ua) ||
    (isIos && !/Safari/i.test(ua) && /AppleWebKit/i.test(ua));

  return {
    userAgent: ua.slice(0, 220),
    platform: typeof navigator !== "undefined" ? navigator.platform || "" : "",
    screen: typeof window !== "undefined" ? `${window.screen.width}x${window.screen.height}` : "",
    isIos,
    isAndroid,
    isInAppBrowser,
  };
}

async function postJson<T>(endpoint: string, payload: Record<string, unknown>, retries = 1): Promise<T> {
  let lastErr: Error | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 18000);
      const res = await fetch(`${API_BASE}/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      window.clearTimeout(timer);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const err = new Error(data?.message || `Gagal terhubung ke server (${res.status}).`) as Error & {
          code?: string;
          canVerifyResult?: boolean;
          status?: number;
        };
        err.code = data?.code || "HTTP_ERROR";
        err.canVerifyResult = Boolean(data?.canVerifyResult);
        err.status = res.status;
        // Jangan retry untuk error bisnis (4xx)
        if (res.status >= 400 && res.status < 500) throw err;
        lastErr = err;
      } else {
        return data as T;
      }
    } catch (e: any) {
      if (e?.status && e.status >= 400 && e.status < 500) throw e;
      lastErr = e?.name === "AbortError" ? new Error("Koneksi terasa lambat. Coba cek sinyal HP kamu.") : e;
    }
    if (attempt < retries) {
      await new Promise((r) => setTimeout(r, 700 * (attempt + 1)));
    }
  }
  throw lastErr || new Error("Tidak dapat menghubungi server ujian. Cek koneksi internet kamu.");
}

export type VerifyTokenResponse =
  | {
      ok: true;
      stage: "NEED_WA";
      sessionId: string;
      namaMasked: string;
      posisi: PosisiRekrutmen;
      posisiLabel: string;
      mode: ModeTes;
      wajibSelfie: boolean;
      kebijakanStrike: KebijakanStrike;
      maxStrikes: number;
      expiresAt: number;
    }
  | {
      ok: true;
      stage: "READY_PREFLIGHT";
      sessionId: string;
      nama: string;
      waLast4: string;
      tokenMask: string;
      posisi: PosisiRekrutmen;
      posisiLabel: string;
      mode: ModeTes;
      profilPrefilled?: boolean;
      wajibSelfie: boolean;
      kebijakanStrike: KebijakanStrike;
      maxStrikes: number;
      expiresAt: number;
      onsiteTarget: { lat: number; lng: number; maxMeters: number } | null;
    }
  | {
      ok: true;
      stage: "RESUME_ACTIVE";
      sessionId: string;
      nama: string;
      waLast4: string;
      tokenMask: string;
      posisi: PosisiRekrutmen;
      posisiLabel: string;
      mode: ModeTes;
      strikeCount: number;
      maxStrikes: number;
      kebijakanStrike: KebijakanStrike;
      question: SoalUntukPelamar;
    }
  | {
      ok: true;
      stage: "FINISHED";
      sessionId: string;
      candidateSummary: RingkasanUntukPelamar | null;
    };

export interface PublicVacanciesResponse {
  ok: true;
  pendaftaranAktif: boolean;
  posisiDibuka: PosisiRekrutmen[];
  wajibSelfie: boolean;
  masaBerlakuJam: number;
}

export type SubmitApplicationResponse =
  | {
      ok: true;
      stage: "READY_EXAM" | "RESUME_INVITE";
      sessionId: string;
      token: string;
      nama: string;
      waLast4: string;
      posisi: PosisiRekrutmen;
      posisiLabel: string;
      expiresAt: number;
      wajibSelfie: boolean;
    }
  | {
      ok: true;
      stage: "SCREENING_REJECTED" | "SCREENING_PASSED";
      sessionId: string;
      nama: string;
      posisi: PosisiRekrutmen;
      posisiLabel: string;
      message: string;
    };

export async function apiGetPublicVacancies(): Promise<PublicVacanciesResponse> {
  return postJson<PublicVacanciesResponse>("rekrutmenGetPublicVacancies", {}, 1);
}

export function apiSubmitApplication(params: {
  nama: string;
  wa: string;
  nik: string;
  posisi: PosisiRekrutmen;
  profil: Partial<ProfilJawaban>;
  cv: { dataUrl: string; fileName: string };
  deviceInfo: ReturnType<typeof getClientDeviceInfo>;
  deviceBindHash: string;
}) {
  return postJson<SubmitApplicationResponse>("rekrutmenSubmitApplication", params, 0);
}

export function apiVerifyToken(params: {
  token: string;
  waLast4?: string;
  sessionSecret?: string;
  deviceBindHash?: string;
}) {
  return postJson<VerifyTokenResponse>("rekrutmenVerifyToken", params, 1);
}

export function apiStartSession(params: {
  token: string;
  waLast4: string;
  profil: Partial<ProfilJawaban>;
  selfieDataUrl?: string;
  gps?: { lat: number; lng: number; accuracy: number } | null;
  deviceInfo: ReturnType<typeof getClientDeviceInfo>;
  deviceBindHash: string;
}) {
  return postJson<{
    ok: true;
    sessionId: string;
    sessionSecret: string;
    maxStrikes: number;
    kebijakanStrike: KebijakanStrike;
    question: SoalUntukPelamar;
  }>("rekrutmenStartSession", params, 0);
}

export function apiSubmitAnswer(params: {
  sessionId: string;
  sessionSecret: string;
  deviceBindHash: string;
  questionIndex: number;
  selectedOptionId?: string | null;
  essayText?: string | null;
  timedOut?: boolean;
  typingMetrics?: {
    keystrokes: number;
    maxJump: number;
    pasteBlocked: number;
    suspiciousJump: boolean;
  };
}) {
  return postJson<
    | { ok: true; done: false; question: SoalUntukPelamar }
    | { ok: true; done: true; candidateSummary: RingkasanUntukPelamar }
  >("rekrutmenSubmitAnswer", params, 2);
}

export function apiLogEvent(params: {
  sessionId: string;
  sessionSecret: string;
  deviceBindHash: string;
  type: EventPelanggaran["type"];
  durationMs?: number;
  questionIndex?: number;
  detail?: string;
}) {
  return postJson<{
    ok: true;
    strikeCount: number;
    maxStrikes: number;
    terminated: boolean;
    countedAsStrike?: boolean;
    terminatedReason?: string;
    candidateSummary?: RingkasanUntukPelamar | null;
  }>("rekrutmenLogEvent", params, 1);
}
