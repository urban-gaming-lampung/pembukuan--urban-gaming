"use strict";
/**
 * CLOUD FUNCTIONS REKRUTMEN — URBAN Gaming Lampung (Asia Southeast 1).
 *
 * Keamanan:
 * - Endpoint Owner memakai `onCall` + verifikasi `owner@gmail.com` / `super admin`.
 * - Endpoint Pelamar memakai `onRequest` TANPA Firebase Auth (Zero-Auth agar tidak pernah
 *   membuka akses `request.auth != null` ke ProsperoEden maupun Storage staf URBAN).
 * - Semua validasi token, device lock, timer, soal, & penilaian berjalan 100% di server.
 */
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.rekrutmenCleanupDaily = exports.rekrutmenCleanupStale = exports.rekrutmenLogEvent = exports.rekrutmenSubmitAnswer = exports.rekrutmenStartSession = exports.rekrutmenVerifyToken = exports.rekrutmenSeedBankSoal = exports.rekrutmenCreateInvite = void 0;
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const admin = __importStar(require("firebase-admin"));
const crypto = __importStar(require("crypto"));
const rekrutmenEngine_1 = require("./rekrutmenEngine");
const LINK_APP = 'https://urban-gaming-lampung.github.io/pembukuan--urban-gaming/';
const TOKEN_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Sesi IN_PROGRESS tanpa aktivitas > 2 jam otomatis ditutup sebagai ABANDONED (Ditinggal). */
const STALE_IN_PROGRESS_MS = 2 * 3600 * 1000;
function lastActivityOfSession(s) {
    let latest = Number(s?.lastActivityAt || 0);
    const started = Number(s?.startedAt || 0);
    if (started > latest)
        latest = started;
    if (Array.isArray(s?.answers)) {
        for (const a of s.answers) {
            const t = Number(a?.answeredAt || 0);
            if (t > latest)
                latest = t;
        }
    }
    if (Array.isArray(s?.violations)) {
        for (const v of s.violations) {
            const t = Number(v?.at || 0);
            if (t > latest)
                latest = t;
        }
    }
    return latest;
}
function getDb() {
    return admin.firestore();
}
function sha256(input) {
    return crypto.createHash('sha256').update(input).digest('hex');
}
function normalizeToken(raw) {
    return String(raw ?? '')
        .toUpperCase()
        .replace(/[^A-Z0-9-]/g, '')
        .trim();
}
function normalizeWa(raw) {
    const digits = String(raw ?? '').replace(/\D/g, '');
    if (!digits)
        return '';
    if (digits.startsWith('62'))
        return '0' + digits.slice(2);
    if (digits.startsWith('8'))
        return '0' + digits;
    return digits;
}
function generateExamToken() {
    const bytes = crypto.randomBytes(8);
    let part1 = '';
    let part2 = '';
    for (let i = 0; i < 4; i++) {
        part1 += TOKEN_ALPHABET[bytes[i] % TOKEN_ALPHABET.length];
        part2 += TOKEN_ALPHABET[bytes[i + 4] % TOKEN_ALPHABET.length];
    }
    return `URB-${part1}-${part2}`;
}
function maskName(nama) {
    const parts = String(nama || '').trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0)
        return 'Pelamar';
    const first = parts[0];
    if (parts.length === 1) {
        return first.length <= 2 ? first : `${first.slice(0, 2)}${'*'.repeat(Math.min(4, first.length - 2))}`;
    }
    return `${first} ${parts[1][0]}***`;
}
function hashClientIp(req) {
    const fwd = String(req.headers?.['x-forwarded-for'] || req.ip || '').split(',')[0].trim();
    return fwd ? sha256(`urban-ip:${fwd}`).slice(0, 24) : 'unknown';
}
async function verifySalaryAdmin(auth) {
    if (!auth?.token?.email) {
        throw new https_1.HttpsError('unauthenticated', 'Silakan login terlebih dahulu.');
    }
    const email = String(auth.token.email).toLowerCase().trim();
    if (email === 'owner@gmail.com')
        return email;
    const snap = await getDb().collection('users').doc(email).get();
    if (snap.exists && String(snap.data()?.role || '').toLowerCase() === 'super admin' && snap.data()?.status !== 'nonaktif') {
        return email;
    }
    throw new https_1.HttpsError('permission-denied', 'Menu rekrutmen hanya dapat diakses oleh Owner atau Super Admin.');
}
async function loadKonfig() {
    const snap = await getDb().collection('rekrutmen_config').doc('default').get();
    if (!snap.exists)
        return { ...rekrutmenEngine_1.DEFAULT_KONFIG };
    return { ...rekrutmenEngine_1.DEFAULT_KONFIG, ...snap.data() };
}
async function loadActiveBankSoal() {
    const snap = await getDb().collection('rekrutmen_bank_soal').get();
    if (snap.empty)
        return rekrutmenEngine_1.DEFAULT_BANK_SOAL;
    return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
/** Kirim push notification FCM ke HP Owner & Super Admin (pola sama dengan pengingatSewa.ts). */
async function notifyOwnersPush(judul, isi, tag) {
    try {
        const db = getDb();
        const userSnap = await db.collection('users').where('pushAktif', '==', true).get();
        const tokens = [];
        const ownerTokens = new Map();
        userSnap.docs.forEach((d) => {
            const email = d.id.toLowerCase();
            const x = d.data();
            const isBoss = email === 'owner@gmail.com' || String(x.role || '').toLowerCase() === 'super admin';
            if (!isBoss || x.pushDimatikanOwner === true)
                return;
            const list = Object.keys(x.pushTokens || {});
            if (list.length) {
                ownerTokens.set(email, list);
                tokens.push(...list);
            }
        });
        const unique = Array.from(new Set(tokens));
        if (!unique.length)
            return;
        const res = await admin.messaging().sendEachForMulticast({
            tokens: unique,
            data: { judul, isi, tag, link: `${LINK_APP}#rekrutmen` },
            webpush: { headers: { Urgency: 'high', TTL: '3600' } },
        });
        // Bersihkan token push yang sudah tidak terdaftar
        for (let i = 0; i < res.responses.length; i++) {
            const code = res.responses[i].error?.code || '';
            if (code.includes('registration-token-not-registered') || code.includes('invalid-registration-token')) {
                const badToken = unique[i];
                for (const [email, list] of ownerTokens) {
                    if (list.includes(badToken)) {
                        await db
                            .collection('users')
                            .doc(email)
                            .update(new admin.firestore.FieldPath('pushTokens', badToken), admin.firestore.FieldValue.delete())
                            .catch(() => null);
                    }
                }
            }
        }
    }
    catch (err) {
        console.warn('[rekrutmen] Gagal kirim push ke owner:', err);
    }
}
// ============================================================================
// 1. OWNER CALLABLES (Auth Wajib: Owner / Super Admin)
// ============================================================================
exports.rekrutmenCreateInvite = (0, https_1.onCall)(async (request) => {
    const callerEmail = await verifySalaryAdmin(request.auth);
    const data = request.data || {};
    const nama = String(data.nama || '').trim();
    const wa = normalizeWa(data.wa);
    const posisi = data.posisi;
    const mode = data.mode === 'ONSITE' ? 'ONSITE' : 'REMOTE';
    const parentSessionId = typeof data.parentSessionId === 'string' && data.parentSessionId.trim() ? data.parentSessionId.trim() : null;
    if (nama.length < 2 || nama.length > 80) {
        throw new https_1.HttpsError('invalid-argument', 'Nama pelamar wajib diisi (2–80 karakter).');
    }
    if (!/^08\d{8,11}$/.test(wa)) {
        throw new https_1.HttpsError('invalid-argument', 'Nomor WhatsApp tidak valid (gunakan format 08xx).');
    }
    if (!['jaga_antar', 'jaga_live', 'jaga_servis'].includes(posisi)) {
        throw new https_1.HttpsError('invalid-argument', 'Pilihan posisi tidak dikenali.');
    }
    const konfig = await loadKonfig();
    const kebijakanStrike = data.kebijakanStrike === 'KETAT' || data.kebijakanStrike === 'STANDAR'
        ? data.kebijakanStrike
        : konfig.kebijakanStrike;
    const wajibSelfie = typeof data.wajibSelfie === 'boolean' ? data.wajibSelfie : konfig.wajibSelfie;
    const masaBerlakuJam = Math.max(1, Math.min(168, Number(data.masaBerlakuJam) || (mode === 'ONSITE' ? 4 : konfig.masaBerlakuJam)));
    const db = getDb();
    const token = generateExamToken();
    const tokenHash = sha256(token);
    const now = Date.now();
    const expiresAt = now + masaBerlakuJam * 3600 * 1000;
    const sessionRef = db.collection('rekrutmen_sessions').doc();
    const waLast4 = wa.slice(-4);
    const tokenMask = `${token.slice(0, 8)}-****`;
    const batch = db.batch();
    batch.set(sessionRef, {
        tokenMask,
        inviteToken: token,
        nama,
        wa,
        waLast4,
        posisi,
        mode,
        status: 'PENDING',
        createdAt: now,
        createdBy: callerEmail,
        expiresAt,
        kebijakanStrike,
        maxStrikes: (0, rekrutmenEngine_1.maxStrikesDariKebijakan)(kebijakanStrike),
        wajibSelfie,
        hasSelfie: false,
        strikeCount: 0,
        ownerReviewed: false,
        ownerDecision: 'BELUM',
        ownerNotes: '',
        parentSessionId,
    });
    batch.set(db.collection('rekrutmen_token_index').doc(tokenHash), {
        sessionId: sessionRef.id,
        createdAt: now,
        expiresAt,
    });
    await batch.commit();
    return {
        success: true,
        sessionId: sessionRef.id,
        token,
        expiresAt,
        wajibSelfie,
        kebijakanStrike,
    };
});
exports.rekrutmenSeedBankSoal = (0, https_1.onCall)(async (request) => {
    await verifySalaryAdmin(request.auth);
    const force = Boolean(request.data?.force);
    const db = getDb();
    const col = db.collection('rekrutmen_bank_soal');
    const existing = await col.get();
    if (!existing.empty && !force) {
        return { success: true, seeded: 0, existing: existing.size };
    }
    const now = Date.now();
    const batch = db.batch();
    if (force) {
        existing.docs.forEach((d) => batch.delete(d.ref));
    }
    rekrutmenEngine_1.DEFAULT_BANK_SOAL.forEach((item) => {
        batch.set(col.doc(item.id), (0, rekrutmenEngine_1.stripUndefinedDeep)({ ...item, updatedAt: now }));
    });
    await batch.commit();
    return { success: true, seeded: rekrutmenEngine_1.DEFAULT_BANK_SOAL.length };
});
// ============================================================================
// 2. CANDIDATE PUBLIC ENDPOINTS (Zero Firebase Auth — Token + SessionSecret)
// ============================================================================
exports.rekrutmenVerifyToken = (0, https_1.onRequest)({ cors: true, memory: '256MiB' }, async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
        return;
    }
    try {
        const body = req.body || {};
        const token = normalizeToken(body.token);
        const waLast4Input = String(body.waLast4 || '').replace(/\D/g, '').slice(-4);
        const sessionSecret = typeof body.sessionSecret === 'string' ? body.sessionSecret.trim() : '';
        const deviceBindHash = typeof body.deviceBindHash === 'string' ? body.deviceBindHash.trim() : '';
        if (!token || token.length < 8) {
            res.status(400).json({ ok: false, code: 'INVALID_TOKEN', message: 'Link tes tidak valid. Pastikan kamu membuka link lengkap dari WhatsApp URBAN Gaming.' });
            return;
        }
        const db = getDb();
        const idxSnap = await db.collection('rekrutmen_token_index').doc(sha256(token)).get();
        if (!idxSnap.exists) {
            res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Kode undangan tidak ditemukan. Cek lagi link yang dikirim admin URBAN Gaming.' });
            return;
        }
        const sessionId = String(idxSnap.data()?.sessionId || '');
        const sessionRef = db.collection('rekrutmen_sessions').doc(sessionId);
        const sessionSnap = await sessionRef.get();
        if (!sessionSnap.exists) {
            res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Data undangan tidak ditemukan.' });
            return;
        }
        const s = sessionSnap.data();
        const now = Date.now();
        if (s.status === 'REVOKED') {
            res.status(403).json({ ok: false, code: 'REVOKED', message: 'Link tes ini sudah dibatalkan oleh pihak URBAN Gaming.' });
            return;
        }
        if (s.status === 'PENDING' && now > Number(s.expiresAt || 0)) {
            await sessionRef.update({ status: 'EXPIRED', inviteToken: null }).catch(() => null);
            res.status(410).json({ ok: false, code: 'EXPIRED', message: 'Masa berlaku link tes sudah habis. Hubungi admin URBAN Gaming lewat WhatsApp kalau butuh link baru.' });
            return;
        }
        if (s.status === 'EXPIRED') {
            res.status(410).json({ ok: false, code: 'EXPIRED', message: 'Masa berlaku link tes sudah habis. Hubungi admin URBAN Gaming lewat WhatsApp kalau butuh link baru.' });
            return;
        }
        if (s.status === 'ABANDONED') {
            res.status(410).json({ ok: false, code: 'ABANDONED', message: 'Sesi ujian sebelumnya ditutup otomatis karena ditinggalkan lebih dari 2 jam tanpa diselesaikan.' });
            return;
        }
        // Jika sudah selesai / diskualifikasi: izinkan lihat ringkasan akhir bila 4 digit WA atau sessionSecret cocok
        if (s.status === 'COMPLETED' || s.status === 'TERMINATED') {
            const runtimeSnap = await sessionRef.collection('private').doc('runtime').get();
            const secretOk = Boolean(sessionSecret) &&
                runtimeSnap.exists &&
                sha256(sessionSecret) === runtimeSnap.data()?.sessionSecretHash;
            const waOk = Boolean(waLast4Input) && waLast4Input === s.waLast4;
            if (secretOk || waOk) {
                res.json({
                    ok: true,
                    stage: 'FINISHED',
                    sessionId,
                    candidateSummary: s.candidateSummary || null,
                });
                return;
            }
            res.status(409).json({
                ok: false,
                code: 'ALREADY_COMPLETED',
                message: 'Link tes ini sudah selesai dipakai. Satu link hanya berlaku untuk satu kali pengerjaan.',
                canVerifyResult: true,
            });
            return;
        }
        // Jika sedang berlangsung (IN_PROGRESS): cek dulu apakah sudah ditinggal > 2 jam
        if (s.status === 'IN_PROGRESS') {
            const lastAct = lastActivityOfSession(s);
            if (lastAct > 0 && now - lastAct > STALE_IN_PROGRESS_MS) {
                await sessionRef
                    .update({
                    status: 'ABANDONED',
                    abandonedAt: now,
                    terminatedReason: 'Ujian ditinggalkan lebih dari 2 jam tanpa diselesaikan',
                    ownerReviewed: true,
                })
                    .catch(() => null);
                res.status(410).json({
                    ok: false,
                    code: 'ABANDONED',
                    message: 'Sesi ujian ditutup otomatis karena ditinggalkan lebih dari 2 jam tanpa diselesaikan.',
                });
                return;
            }
            const runtimeRef = sessionRef.collection('private').doc('runtime');
            const runtimeSnap = await runtimeRef.get();
            const rt = runtimeSnap.exists ? runtimeSnap.data() : null;
            if (!rt || !sessionSecret || sha256(sessionSecret) !== rt.sessionSecretHash || !deviceBindHash || deviceBindHash !== rt.deviceBindHash) {
                res.status(409).json({
                    ok: false,
                    code: 'TOKEN_LOCKED',
                    message: 'Ujian sedang aktif di perangkat atau tab lain. Satu token hanya bisa dipakai di 1 HP.',
                });
                return;
            }
            // Catat reload halaman sebagai event pengawasan
            const reloadEvent = {
                type: 'PAGE_RELOAD',
                at: now,
                questionIndex: rt.currentIndex,
                detail: 'Halaman tes dimuat ulang saat ujian sedang berjalan.',
                countedAsStrike: false,
            };
            const existingViolations = Array.isArray(s.violations) ? s.violations : [];
            await sessionRef.update((0, rekrutmenEngine_1.stripUndefinedDeep)({ violations: [...existingViolations, reloadEvent] })).catch(() => null);
            const questions = Array.isArray(rt.questions) ? rt.questions : [];
            const q = questions[rt.currentIndex];
            if (!q) {
                res.status(409).json({ ok: false, code: 'ALREADY_COMPLETED', message: 'Sesi ujian sudah berakhir.' });
                return;
            }
            res.json({
                ok: true,
                stage: 'RESUME_ACTIVE',
                sessionId,
                nama: s.nama,
                waLast4: s.waLast4,
                tokenMask: s.tokenMask,
                posisi: s.posisi,
                posisiLabel: rekrutmenEngine_1.POSISI_LABEL[s.posisi],
                mode: s.mode,
                strikeCount: Number(s.strikeCount || 0),
                maxStrikes: Number(s.maxStrikes || 3),
                kebijakanStrike: s.kebijakanStrike || 'STANDAR',
                question: (0, rekrutmenEngine_1.sanitizeQuestionForClient)(q, rt.currentIndex, questions.length, rt.currentServedAt, rt.currentDeadlineAt, now),
            });
            return;
        }
        // Status PENDING — cek tahap verifikasi 4 digit WA
        if (!waLast4Input) {
            res.json({
                ok: true,
                stage: 'NEED_WA',
                sessionId,
                namaMasked: maskName(s.nama),
                posisi: s.posisi,
                posisiLabel: rekrutmenEngine_1.POSISI_LABEL[s.posisi],
                mode: s.mode,
                wajibSelfie: Boolean(s.wajibSelfie),
                kebijakanStrike: s.kebijakanStrike || 'STANDAR',
                maxStrikes: Number(s.maxStrikes || 3),
                expiresAt: s.expiresAt,
            });
            return;
        }
        // Rate-limit percobaan salah WA
        const waLockedUntil = Number(s.waLockedUntil || 0);
        if (waLockedUntil > now) {
            const waitMin = Math.max(1, Math.ceil((waLockedUntil - now) / 60000));
            res.status(429).json({
                ok: false,
                code: 'WA_RATE_LIMITED',
                message: `Terlalu banyak percobaan salah. Tunggu ${waitMin} menit lalu coba lagi.`,
            });
            return;
        }
        if (waLast4Input !== s.waLast4) {
            const fails = Number(s.waFailedAttempts || 0) + 1;
            const patch = { waFailedAttempts: fails };
            if (fails >= 5)
                patch.waLockedUntil = now + 15 * 60 * 1000;
            await sessionRef.update(patch).catch(() => null);
            res.status(403).json({
                ok: false,
                code: 'WA_MISMATCH',
                message: '4 digit terakhir nomor WhatsApp belum cocok. Pastikan memakai nomor yang kamu daftarkan ke URBAN Gaming.',
            });
            return;
        }
        res.json({
            ok: true,
            stage: 'READY_PREFLIGHT',
            sessionId,
            nama: s.nama,
            waLast4: s.waLast4,
            tokenMask: s.tokenMask,
            posisi: s.posisi,
            posisiLabel: rekrutmenEngine_1.POSISI_LABEL[s.posisi],
            mode: s.mode,
            wajibSelfie: Boolean(s.wajibSelfie),
            kebijakanStrike: s.kebijakanStrike || 'STANDAR',
            maxStrikes: Number(s.maxStrikes || 3),
            expiresAt: s.expiresAt,
            onsiteTarget: s.mode === 'ONSITE' ? { lat: rekrutmenEngine_1.TOKO_COORD.lat, lng: rekrutmenEngine_1.TOKO_COORD.lng, maxMeters: rekrutmenEngine_1.MAX_ONSITE_DISTANCE_METERS } : null,
        });
    }
    catch (err) {
        console.error('[rekrutmenVerifyToken]', err);
        res.status(500).json({ ok: false, code: 'INTERNAL', message: 'Server sedang sibuk. Coba muat ulang sebentar lagi.' });
    }
});
exports.rekrutmenStartSession = (0, https_1.onRequest)({ cors: true, memory: '512MiB' }, async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
        return;
    }
    try {
        const body = req.body || {};
        const token = normalizeToken(body.token);
        const waLast4Input = String(body.waLast4 || '').replace(/\D/g, '').slice(-4);
        const deviceBindHash = String(body.deviceBindHash || '').trim();
        const profil = (body.profil || {});
        const selfieDataUrl = typeof body.selfieDataUrl === 'string' ? body.selfieDataUrl.trim() : '';
        const gps = body.gps || null;
        const deviceInfo = body.deviceInfo || null;
        if (!token || !waLast4Input || !deviceBindHash) {
            res.status(400).json({ ok: false, code: 'INVALID_ARGS', message: 'Data verifikasi awal belum lengkap.' });
            return;
        }
        const db = getDb();
        const idxSnap = await db.collection('rekrutmen_token_index').doc(sha256(token)).get();
        if (!idxSnap.exists) {
            res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Undangan tidak ditemukan.' });
            return;
        }
        const sessionId = String(idxSnap.data()?.sessionId || '');
        const sessionRef = db.collection('rekrutmen_sessions').doc(sessionId);
        // Ambil bank soal di luar transaksi
        const customBank = await loadActiveBankSoal();
        const now = Date.now();
        const ipHash = hashClientIp(req);
        // Validasi selfie payload lebih awal
        if (selfieDataUrl) {
            const validPrefix = /^data:image\/(jpeg|jpg|png|webp);base64,/.test(selfieDataUrl);
            if (!validPrefix || selfieDataUrl.length > 360_000) {
                res.status(400).json({ ok: false, code: 'INVALID_SELFIE', message: 'Format foto selfie tidak sesuai atau ukuran terlalu besar. Coba ambil ulang.' });
                return;
            }
        }
        const result = await db.runTransaction(async (tx) => {
            const snap = await tx.get(sessionRef);
            if (!snap.exists)
                throw new Error('NOT_FOUND');
            const s = snap.data();
            if (s.status !== 'PENDING')
                throw new Error(`STATUS_${s.status}`);
            if (now > Number(s.expiresAt || 0)) {
                tx.update(sessionRef, { status: 'EXPIRED', inviteToken: null });
                throw new Error('EXPIRED');
            }
            if (waLast4Input !== s.waLast4)
                throw new Error('WA_MISMATCH');
            if (s.wajibSelfie && !selfieDataUrl)
                throw new Error('SELFIE_REQUIRED');
            // Cek GPS wajib untuk mode ONSITE (Verifikasi Toko)
            let gpsCheck = null;
            if (s.mode === 'ONSITE') {
                const lat = Number(gps?.lat);
                const lng = Number(gps?.lng);
                const accuracy = Math.max(0, Math.round(Number(gps?.accuracy) || 0));
                if (!Number.isFinite(lat) || !Number.isFinite(lng))
                    throw new Error('GPS_REQUIRED');
                const dist = Math.round((0, rekrutmenEngine_1.hitungJarakMeter)(lat, lng, rekrutmenEngine_1.TOKO_COORD.lat, rekrutmenEngine_1.TOKO_COORD.lng));
                const tolerance = Math.min(accuracy, rekrutmenEngine_1.MAX_GPS_TOLERANCE_METERS);
                const matched = dist - tolerance <= rekrutmenEngine_1.MAX_ONSITE_DISTANCE_METERS;
                if (!matched) {
                    throw new Error(`GPS_TOO_FAR:${dist}:${accuracy}`);
                }
                gpsCheck = { lat, lng, accuracy, distanceMeters: dist, matched: true };
            }
            const seed = crypto.randomInt(1, 0x7fffffff);
            const questions = (0, rekrutmenEngine_1.buildExamQuestions)(s.posisi, s.mode, customBank, seed);
            if (questions.length === 0)
                throw new Error('EMPTY_QUESTIONS');
            const sessionSecret = crypto.randomBytes(32).toString('hex');
            const firstQ = questions[0];
            const firstDeadline = now + firstQ.durationSec * 1000;
            tx.update(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({
                status: 'IN_PROGRESS',
                inviteToken: null, // Token teks dihapus begitu mulai dipakai
                startedAt: now,
                lastActivityAt: now,
                currentIndex: 0,
                totalQuestions: questions.length,
                hasSelfie: Boolean(selfieDataUrl),
                gpsCheck,
                profil: s.mode === 'ONSITE' ? s.profil || profil || null : profil,
                deviceInfo: deviceInfo
                    ? {
                        userAgent: String(deviceInfo.userAgent || '').slice(0, 220),
                        platform: String(deviceInfo.platform || '').slice(0, 60),
                        screen: String(deviceInfo.screen || '').slice(0, 40),
                        isIos: Boolean(deviceInfo.isIos),
                        isAndroid: Boolean(deviceInfo.isAndroid),
                    }
                    : null,
                answers: [],
                violations: [],
            }));
            tx.set(sessionRef.collection('private').doc('runtime'), (0, rekrutmenEngine_1.stripUndefinedDeep)({
                sessionSecretHash: sha256(sessionSecret),
                deviceBindHash,
                ipHash,
                seed,
                questions,
                currentIndex: 0,
                currentServedAt: now,
                currentDeadlineAt: firstDeadline,
            }));
            if (selfieDataUrl) {
                tx.set(sessionRef.collection('private').doc('selfie'), {
                    dataUrl: selfieDataUrl,
                    capturedAt: now,
                });
            }
            return {
                sessionSecret,
                firstQuestion: (0, rekrutmenEngine_1.sanitizeQuestionForClient)(firstQ, 0, questions.length, now, firstDeadline, now),
                totalQuestions: questions.length,
                maxStrikes: Number(s.maxStrikes || 3),
                kebijakanStrike: s.kebijakanStrike || 'STANDAR',
            };
        });
        res.json({
            ok: true,
            sessionId,
            sessionSecret: result.sessionSecret,
            maxStrikes: result.maxStrikes,
            kebijakanStrike: result.kebijakanStrike,
            question: result.firstQuestion,
        });
    }
    catch (err) {
        const msg = String(err?.message || '');
        if (msg === 'NOT_FOUND') {
            res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Undangan tidak ditemukan.' });
            return;
        }
        if (msg === 'EXPIRED') {
            res.status(410).json({ ok: false, code: 'EXPIRED', message: 'Masa berlaku link tes sudah habis.' });
            return;
        }
        if (msg === 'WA_MISMATCH') {
            res.status(403).json({ ok: false, code: 'WA_MISMATCH', message: 'Verifikasi nomor WhatsApp tidak cocok.' });
            return;
        }
        if (msg === 'SELFIE_REQUIRED') {
            res.status(400).json({ ok: false, code: 'SELFIE_REQUIRED', message: 'Ambil 1 foto selfie verifikasi terlebih dahulu sebelum mulai.' });
            return;
        }
        if (msg === 'GPS_REQUIRED') {
            res.status(400).json({ ok: false, code: 'GPS_REQUIRED', message: 'Aktifkan GPS dulu karena tes ini khusus dilakukan di lokasi toko URBAN Gaming.' });
            return;
        }
        if (msg.startsWith('GPS_TOO_FAR:')) {
            const [, dist, acc] = msg.split(':');
            res.status(403).json({
                ok: false,
                code: 'GPS_TOO_FAR',
                message: `Posisi HP masih terbaca ${dist}m dari toko URBAN Gaming (akurasi ±${acc}m). Pastikan kamu berada di dalam area toko lalu coba ulang.`,
            });
            return;
        }
        if (msg.startsWith('STATUS_')) {
            res.status(409).json({ ok: false, code: 'ALREADY_STARTED', message: 'Token ini sudah digunakan dan terkunci.' });
            return;
        }
        console.error('[rekrutmenStartSession]', err);
        res.status(500).json({ ok: false, code: 'INTERNAL', message: 'Gagal memulai ujian. Coba lagi sebentar.' });
    }
});
exports.rekrutmenSubmitAnswer = (0, https_1.onRequest)({ cors: true, memory: '512MiB' }, async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
        return;
    }
    try {
        const body = req.body || {};
        const sessionId = String(body.sessionId || '').trim();
        const sessionSecret = String(body.sessionSecret || '').trim();
        const deviceBindHash = String(body.deviceBindHash || '').trim();
        const questionIndex = Number(body.questionIndex);
        const selectedOptionId = typeof body.selectedOptionId === 'string' ? body.selectedOptionId : null;
        const essayText = typeof body.essayText === 'string' ? body.essayText : null;
        const clientTimedOut = Boolean(body.timedOut);
        const typingMetrics = body.typingMetrics || undefined;
        if (!sessionId || !sessionSecret || !deviceBindHash || !Number.isInteger(questionIndex) || questionIndex < 0) {
            res.status(400).json({ ok: false, code: 'INVALID_ARGS', message: 'Parameter jawaban tidak lengkap.' });
            return;
        }
        const db = getDb();
        const sessionRef = db.collection('rekrutmen_sessions').doc(sessionId);
        const runtimeRef = sessionRef.collection('private').doc('runtime');
        const konfig = await loadKonfig();
        const now = Date.now();
        let pushPayload = null;
        const result = await db.runTransaction(async (tx) => {
            const [sSnap, rtSnap] = await Promise.all([tx.get(sessionRef), tx.get(runtimeRef)]);
            if (!sSnap.exists || !rtSnap.exists)
                throw new Error('NOT_FOUND');
            const s = sSnap.data();
            const rt = rtSnap.data();
            if (sha256(sessionSecret) !== rt.sessionSecretHash || deviceBindHash !== rt.deviceBindHash) {
                throw new Error('UNAUTHORIZED');
            }
            if (s.status === 'COMPLETED' || s.status === 'TERMINATED') {
                return { done: true, candidateSummary: s.candidateSummary };
            }
            if (s.status !== 'IN_PROGRESS')
                throw new Error(`STATUS_${s.status}`);
            const questions = Array.isArray(rt.questions) ? rt.questions : [];
            // Idempoten: jika jaringan sempat putus dan client retry untuk soal yang sudah tersimpan
            if (questionIndex < rt.currentIndex) {
                const curQ = questions[rt.currentIndex];
                if (!curQ) {
                    return { done: true, candidateSummary: s.candidateSummary || null };
                }
                return {
                    done: false,
                    question: (0, rekrutmenEngine_1.sanitizeQuestionForClient)(curQ, rt.currentIndex, questions.length, rt.currentServedAt, rt.currentDeadlineAt, now),
                };
            }
            if (questionIndex !== rt.currentIndex) {
                throw new Error('OUT_OF_SYNC');
            }
            const activeQ = questions[rt.currentIndex];
            if (!activeQ)
                throw new Error('OUT_OF_SYNC');
            const deadlineAt = Number(rt.currentDeadlineAt || now);
            const lateMs = now - deadlineAt;
            // Toleransi 4 detik untuk jeda sinyal 4G; jika > 18 detik dianggap habis waktu tanpa jawaban
            const severeLate = lateMs > 18000;
            const effectiveTimedOut = clientTimedOut || lateMs > 4000;
            const graded = (0, rekrutmenEngine_1.gradeAnswer)(activeQ, {
                selectedOptionId: severeLate ? null : selectedOptionId,
                essayText: severeLate ? null : essayText,
                servedAt: Number(rt.currentServedAt || now),
                answeredAt: now,
                timedOut: effectiveTimedOut,
                ...(typingMetrics
                    ? {
                        typingMetrics: {
                            keystrokes: Math.max(0, Number(typingMetrics.keystrokes) || 0),
                            maxJump: Math.max(0, Number(typingMetrics.maxJump) || 0),
                            pasteBlocked: Math.max(0, Number(typingMetrics.pasteBlocked) || 0),
                            suspiciousJump: Boolean(typingMetrics.suspiciousJump),
                        },
                    }
                    : {}),
            });
            const answers = Array.isArray(s.answers) ? [...s.answers, graded] : [graded];
            const nextIndex = rt.currentIndex + 1;
            if (nextIndex < questions.length) {
                const nextQ = questions[nextIndex];
                const nextDeadline = now + nextQ.durationSec * 1000;
                tx.update(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({
                    answers,
                    currentIndex: nextIndex,
                    lastActivityAt: now,
                }));
                tx.update(runtimeRef, {
                    currentIndex: nextIndex,
                    currentServedAt: now,
                    currentDeadlineAt: nextDeadline,
                });
                return {
                    done: false,
                    question: (0, rekrutmenEngine_1.sanitizeQuestionForClient)(nextQ, nextIndex, questions.length, now, nextDeadline, now),
                };
            }
            // Soal terakhir selesai -> hitung rapor penuh di server
            const violations = Array.isArray(s.violations) ? s.violations : [];
            const scores = (0, rekrutmenEngine_1.evaluateExamSession)({
                posisi: s.posisi,
                mode: s.mode,
                status: 'COMPLETED',
                questions,
                answers,
                violations,
                profil: s.profil || null,
                konfig,
                startedAt: Number(s.startedAt || now),
                finishedAt: now,
            });
            const candidateSummary = (0, rekrutmenEngine_1.buildCandidateSummary)({
                nama: s.nama,
                posisi: s.posisi,
                mode: s.mode,
                status: 'COMPLETED',
                scores,
                profil: s.profil || null,
                tampilkanSkor: konfig.tampilkanSkorPelamar,
            });
            tx.update(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({
                answers,
                currentIndex: questions.length,
                status: 'COMPLETED',
                completedAt: now,
                scores,
                candidateSummary,
                ownerReviewed: false,
            }));
            const badge = scores.recommendation === 'RECOMMEND'
                ? 'Direkomendasikan'
                : scores.recommendation === 'REVIEW'
                    ? 'Perlu Dicek'
                    : 'Tidak Direkomendasikan';
            pushPayload = {
                judul: `Ujian Selesai · ${s.nama}`,
                isi: `${badge} · Integritas ${scores.integritas}, Skor ${scores.totalGabungan}, Trust ${scores.trustScore}% (${rekrutmenEngine_1.POSISI_LABEL[s.posisi]}).`,
                tag: `rekrutmen-done-${sessionId}`,
            };
            return { done: true, candidateSummary };
        });
        if (pushPayload) {
            await notifyOwnersPush(pushPayload.judul, pushPayload.isi, pushPayload.tag);
        }
        res.json({ ok: true, ...result });
    }
    catch (err) {
        const msg = String(err?.message || '');
        if (msg === 'UNAUTHORIZED') {
            res.status(403).json({ ok: false, code: 'UNAUTHORIZED', message: 'Sesi perangkat tidak cocok.' });
            return;
        }
        if (msg === 'OUT_OF_SYNC') {
            res.status(409).json({ ok: false, code: 'OUT_OF_SYNC', message: 'Nomor soal tidak sinkron. Muat ulang halaman.' });
            return;
        }
        if (msg === 'NOT_FOUND') {
            res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Sesi tidak ditemukan.' });
            return;
        }
        console.error('[rekrutmenSubmitAnswer]', err);
        res.status(500).json({ ok: false, code: 'INTERNAL', message: 'Gagal menyimpan jawaban. Sistem akan mencoba kirim ulang.' });
    }
});
exports.rekrutmenLogEvent = (0, https_1.onRequest)({ cors: true, memory: '256MiB' }, async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
        return;
    }
    try {
        const body = req.body || {};
        const sessionId = String(body.sessionId || '').trim();
        const sessionSecret = String(body.sessionSecret || '').trim();
        const deviceBindHash = String(body.deviceBindHash || '').trim();
        const type = body.type;
        const durationMs = typeof body.durationMs === 'number' ? Math.max(0, Math.round(body.durationMs)) : undefined;
        const questionIndex = typeof body.questionIndex === 'number' ? body.questionIndex : undefined;
        const detail = typeof body.detail === 'string' ? body.detail.slice(0, 180) : undefined;
        const allowedTypes = [
            'TAB_HIDDEN',
            'WINDOW_BLUR',
            'SOFT_BLUR',
            'VIEWPORT_SPLIT',
            'COPY_ATTEMPT',
            'PASTE_ATTEMPT',
            'PAGE_RELOAD',
            'DEVTOOLS_OR_SHORTCUT',
        ];
        if (!sessionId || !sessionSecret || !deviceBindHash || !allowedTypes.includes(type)) {
            res.status(400).json({ ok: false, code: 'INVALID_ARGS', message: 'Event tidak valid.' });
            return;
        }
        const db = getDb();
        const sessionRef = db.collection('rekrutmen_sessions').doc(sessionId);
        const runtimeRef = sessionRef.collection('private').doc('runtime');
        const konfig = await loadKonfig();
        const now = Date.now();
        let pushPayload = null;
        const result = await db.runTransaction(async (tx) => {
            const [sSnap, rtSnap] = await Promise.all([tx.get(sessionRef), tx.get(runtimeRef)]);
            if (!sSnap.exists || !rtSnap.exists)
                throw new Error('NOT_FOUND');
            const s = sSnap.data();
            const rt = rtSnap.data();
            if (sha256(sessionSecret) !== rt.sessionSecretHash || deviceBindHash !== rt.deviceBindHash) {
                throw new Error('UNAUTHORIZED');
            }
            if (s.status !== 'IN_PROGRESS') {
                return {
                    strikeCount: Number(s.strikeCount || 0),
                    maxStrikes: Number(s.maxStrikes || 3),
                    terminated: s.status === 'TERMINATED',
                    candidateSummary: s.candidateSummary || null,
                };
            }
            const maxStrikes = Number(s.maxStrikes || 3);
            const isMajorExit = (type === 'TAB_HIDDEN' || type === 'WINDOW_BLUR') && (durationMs === undefined || durationMs >= 1500);
            const isSplit = type === 'VIEWPORT_SPLIT';
            const countedAsStrike = isMajorExit || isSplit || type === 'DEVTOOLS_OR_SHORTCUT';
            const severeLongExit = (type === 'TAB_HIDDEN' || type === 'WINDOW_BLUR') && (durationMs || 0) >= 15000;
            const ev = {
                type,
                at: now,
                questionIndex: questionIndex ?? rt.currentIndex,
                countedAsStrike,
                ...(durationMs !== undefined ? { durationMs } : {}),
                ...(detail ? { detail } : {}),
            };
            const violations = Array.isArray(s.violations) ? [...s.violations, ev] : [ev];
            let strikeCount = Number(s.strikeCount || 0);
            if (countedAsStrike)
                strikeCount += 1;
            if (severeLongExit)
                strikeCount = Math.max(strikeCount, maxStrikes);
            if (strikeCount >= maxStrikes) {
                const terminatedReason = severeLongExit
                    ? `Keluar dari halaman ujian selama ${Math.round((durationMs || 0) / 1000)} detik`
                    : isSplit
                        ? 'Terdeteksi membuka layar terbagi (Split-Screen / Pop-up)'
                        : `Keluar dari halaman ujian sebanyak ${strikeCount} kali`;
                const questions = Array.isArray(rt.questions) ? rt.questions : [];
                const answers = Array.isArray(s.answers) ? s.answers : [];
                const scores = (0, rekrutmenEngine_1.evaluateExamSession)({
                    posisi: s.posisi,
                    mode: s.mode,
                    status: 'TERMINATED',
                    terminatedReason,
                    questions,
                    answers,
                    violations,
                    profil: s.profil || null,
                    konfig,
                    startedAt: Number(s.startedAt || now),
                    finishedAt: now,
                });
                const candidateSummary = (0, rekrutmenEngine_1.buildCandidateSummary)({
                    nama: s.nama,
                    posisi: s.posisi,
                    mode: s.mode,
                    status: 'TERMINATED',
                    terminatedReason,
                    scores,
                    profil: s.profil || null,
                    tampilkanSkor: konfig.tampilkanSkorPelamar,
                });
                tx.update(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({
                    violations,
                    strikeCount,
                    status: 'TERMINATED',
                    terminatedAt: now,
                    terminatedReason,
                    scores,
                    candidateSummary,
                    ownerReviewed: false,
                }));
                pushPayload = {
                    judul: `Ujian Dihentikan · ${s.nama}`,
                    isi: `Diskualifikasi otomatis: ${terminatedReason} (${rekrutmenEngine_1.POSISI_LABEL[s.posisi]}).`,
                    tag: `rekrutmen-term-${sessionId}`,
                };
                return {
                    strikeCount,
                    maxStrikes,
                    terminated: true,
                    terminatedReason,
                    candidateSummary,
                };
            }
            tx.update(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({ violations, strikeCount, lastActivityAt: now }));
            return {
                strikeCount,
                maxStrikes,
                terminated: false,
                countedAsStrike,
            };
        });
        if (pushPayload) {
            await notifyOwnersPush(pushPayload.judul, pushPayload.isi, pushPayload.tag);
        }
        res.json({ ok: true, ...result });
    }
    catch (err) {
        const msg = String(err?.message || '');
        if (msg === 'UNAUTHORIZED') {
            res.status(403).json({ ok: false, code: 'UNAUTHORIZED', message: 'Sesi tidak sah.' });
            return;
        }
        if (msg === 'NOT_FOUND') {
            res.status(404).json({ ok: false, code: 'NOT_FOUND', message: 'Sesi tidak ditemukan.' });
            return;
        }
        console.error('[rekrutmenLogEvent]', err);
        res.status(500).json({ ok: false, code: 'INTERNAL', message: 'Gagal mencatat aktivitas.' });
    }
});
// ============================================================================
// 3. CLEANUP SCHEDULERS (Sesi Ditinggal > 2 Jam, Kedaluwarsa Token & Retensi Foto)
// ============================================================================
async function closeStaleInProgressSessions(now) {
    const db = getDb();
    const snap = await db
        .collection('rekrutmen_sessions')
        .where('status', '==', 'IN_PROGRESS')
        .limit(200)
        .get();
    if (snap.empty)
        return 0;
    const staleDocs = snap.docs.filter((d) => {
        const lastAct = lastActivityOfSession(d.data());
        return lastAct > 0 && now - lastAct > STALE_IN_PROGRESS_MS;
    });
    if (!staleDocs.length)
        return 0;
    const batch = db.batch();
    staleDocs.forEach((d) => {
        batch.update(d.ref, {
            status: 'ABANDONED',
            abandonedAt: now,
            terminatedReason: 'Ujian ditinggalkan lebih dari 2 jam tanpa diselesaikan',
            ownerReviewed: true,
        });
    });
    await batch.commit();
    console.log(`[rekrutmenCleanupStale] ${staleDocs.length} sesi IN_PROGRESS terbengkalai ditandai ABANDONED.`);
    return staleDocs.length;
}
exports.rekrutmenCleanupStale = (0, scheduler_1.onSchedule)({ schedule: '0 * * * *', timeZone: 'Asia/Jakarta', retryCount: 0, memory: '256MiB' }, async () => {
    await closeStaleInProgressSessions(Date.now());
});
exports.rekrutmenCleanupDaily = (0, scheduler_1.onSchedule)({ schedule: '30 3 * * *', timeZone: 'Asia/Jakarta', retryCount: 0, memory: '256MiB' }, async () => {
    const db = getDb();
    const now = Date.now();
    await closeStaleInProgressSessions(now);
    const konfig = await loadKonfig();
    const retentionMs = Math.max(7, Number(konfig.retensiFotoHari) || 30) * 86400000;
    // 1. Tandai token PENDING yang lewat batas berlaku menjadi EXPIRED
    const expiredSnap = await db
        .collection('rekrutmen_sessions')
        .where('status', '==', 'PENDING')
        .where('expiresAt', '<', now)
        .limit(200)
        .get();
    if (!expiredSnap.empty) {
        const batch = db.batch();
        expiredSnap.docs.forEach((d) => {
            batch.update(d.ref, { status: 'EXPIRED', inviteToken: null });
        });
        await batch.commit();
        console.log(`[rekrutmenCleanupDaily] ${expiredSnap.size} token kedaluwarsa ditandai EXPIRED.`);
    }
    // 2. Hapus foto selfie pelamar yang lebih lama dari retensi (default 30 hari)
    const oldSnap = await db
        .collection('rekrutmen_sessions')
        .where('hasSelfie', '==', true)
        .where('createdAt', '<', now - retentionMs)
        .limit(100)
        .get();
    for (const d of oldSnap.docs) {
        await d.ref.collection('private').doc('selfie').delete().catch(() => null);
        await d.ref.update({ hasSelfie: false, selfieDeletedAt: now }).catch(() => null);
    }
    if (!oldSnap.empty) {
        console.log(`[rekrutmenCleanupDaily] ${oldSnap.size} foto selfie lama dibersihkan (retensi ${konfig.retensiFotoHari} hari).`);
    }
});
//# sourceMappingURL=rekrutmen.js.map