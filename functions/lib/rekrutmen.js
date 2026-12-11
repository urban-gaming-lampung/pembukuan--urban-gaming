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
exports.rekrutmenCleanupDaily = exports.rekrutmenCleanupStale = exports.rekrutmenDeleteSession = exports.rekrutmenAllowReapply = exports.rekrutmenApproveToExam = exports.rekrutmenDeleteCvFile = exports.rekrutmenGetCvFile = exports.rekrutmenSubmitApplication = exports.rekrutmenGetPublicVacancies = exports.rekrutmenLogEvent = exports.rekrutmenSubmitAnswer = exports.rekrutmenStartSession = exports.rekrutmenVerifyToken = exports.rekrutmenSeedBankSoal = exports.rekrutmenCreateInvite = void 0;
const https_1 = require("firebase-functions/v2/https");
const scheduler_1 = require("firebase-functions/v2/scheduler");
const admin = __importStar(require("firebase-admin"));
const crypto = __importStar(require("crypto"));
const rekrutmenEngine_1 = require("./rekrutmenEngine");
const LINK_APP = 'https://urban-gaming-lampung.github.io/pembukuan--urban-gaming/';
const TOKEN_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
/** Sesi IN_PROGRESS tanpa aktivitas > 2 jam otomatis ditutup sebagai ABANDONED (Ditinggal). */
const STALE_IN_PROGRESS_MS = 2 * 3600 * 1000;
/** Batas lamaran per alamat IP per 24 jam (cadangan bila deviceBindHash dipalsukan). Longgar untuk Wi-Fi bersama. */
const MAKS_LAMARAN_PER_IP_24JAM = 10;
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
    // Akun URBAN = email + password (login lain untuk alamat Gmail yang sama bukan owner / admin)
    if (auth.token.firebase?.sign_in_provider !== 'password') {
        throw new https_1.HttpsError('permission-denied', 'Menu rekrutmen hanya dapat diakses oleh Owner atau Super Admin.');
    }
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
        source: 'MANUAL',
        profilPrefilled: false,
        status: 'PENDING',
        createdAt: now,
        createdBy: callerEmail,
        expiresAt,
        kebijakanStrike,
        maxStrikes: (0, rekrutmenEngine_1.maxStrikesDariKebijakan)(kebijakanStrike),
        wajibSelfie,
        hasSelfie: false,
        hasCv: false,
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
            // 4 digit WA ikut dibatasi percobaannya (sama dengan sesi berjalan): 5 salah -> kunci 15 menit
            const waTerkunci = Number(s.waLockedUntil || 0) > now;
            const waOk = !waTerkunci && Boolean(waLast4Input) && waLast4Input === s.waLast4;
            if (!secretOk && !waOk && waLast4Input && !waTerkunci) {
                const fails = Number(s.waFailedAttempts || 0) + 1;
                const patch = { waFailedAttempts: fails };
                if (fails >= 5)
                    patch.waLockedUntil = now + 15 * 60 * 1000;
                await sessionRef.update(patch).catch(() => null);
            }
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
            profilPrefilled: Boolean(s.profilPrefilled),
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
            const existingProfil = s.profil && typeof s.profil === 'object' ? s.profil : null;
            const incomingProfil = profil && typeof profil === 'object' ? profil : null;
            const mergedProfil = s.mode === 'ONSITE' || s.profilPrefilled
                ? { ...(incomingProfil || {}), ...(existingProfil || {}) }
                : incomingProfil || existingProfil || null;
            tx.update(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({
                status: 'IN_PROGRESS',
                inviteToken: null, // Token teks dihapus begitu mulai dipakai
                startedAt: now,
                lastActivityAt: now,
                currentIndex: 0,
                totalQuestions: questions.length,
                hasSelfie: Boolean(selfieDataUrl),
                gpsCheck,
                profil: mergedProfil,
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
// 2B. PENDAFTARAN MANDIRI (?lamar) & MANAJEMEN CV / OVERRIDE OWNER
// ============================================================================
const ALLOWED_CV_MIME = {
    'image/jpeg': { ext: 'jpg', maxBytes: 450_000 },
    'image/jpg': { ext: 'jpg', maxBytes: 450_000 },
    'image/webp': { ext: 'webp', maxBytes: 450_000 },
    'image/png': { ext: 'png', maxBytes: 450_000 },
    'application/pdf': { ext: 'pdf', maxBytes: 1_150_000 },
};
function detectRealMimeFromBuffer(buf) {
    if (buf.length < 8)
        return null;
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)
        return 'image/jpeg';
    if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)
        return 'image/png';
    if (buf.length >= 12 &&
        buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
        buf.subarray(8, 12).toString('ascii') === 'WEBP') {
        return 'image/webp';
    }
    if (buf.subarray(0, 5).toString('ascii') === '%PDF-')
        return 'application/pdf';
    return null;
}
function parseAndValidateCvPayload(rawCv) {
    if (!rawCv || typeof rawCv.dataUrl !== 'string') {
        throw new Error('CV_REQUIRED');
    }
    const dataUrl = rawCv.dataUrl.trim();
    const match = dataUrl.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/);
    if (!match) {
        throw new Error('CV_INVALID_FORMAT');
    }
    const declaredMime = match[1].toLowerCase();
    const cfg = ALLOWED_CV_MIME[declaredMime];
    if (!cfg) {
        throw new Error('CV_UNSUPPORTED_TYPE');
    }
    const b64 = match[2].replace(/\s+/g, '');
    const buffer = Buffer.from(b64, 'base64');
    if (!buffer.length) {
        throw new Error('CV_INVALID_FORMAT');
    }
    const realMime = detectRealMimeFromBuffer(buffer);
    if (!realMime || !ALLOWED_CV_MIME[realMime]) {
        throw new Error('CV_INVALID_SIGNATURE');
    }
    const realCfg = ALLOWED_CV_MIME[realMime];
    if (buffer.length > realCfg.maxBytes) {
        throw new Error(realMime === 'application/pdf' ? 'CV_PDF_TOO_LARGE' : 'CV_IMAGE_TOO_LARGE');
    }
    const rawName = String(rawCv.fileName || `cv.${realCfg.ext}`)
        .replace(/[^a-zA-Z0-9._\-\s]/g, '')
        .trim()
        .slice(0, 80);
    const fileName = rawName || `cv.${realCfg.ext}`;
    return {
        buffer,
        contentType: realMime,
        ext: realCfg.ext,
        fileName,
    };
}
function cleanStr(v, max = 200) {
    return String(v ?? '').trim().slice(0, max);
}
function sanitizeProfilInput(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    return (0, rekrutmenEngine_1.stripUndefinedDeep)({
        tempatLahir: cleanStr(src.tempatLahir, 80) || undefined,
        tanggalLahir: cleanStr(src.tanggalLahir, 16) || undefined,
        pendidikanTerakhir: cleanStr(src.pendidikanTerakhir, 40) || undefined,
        domisili: cleanStr(src.domisili, 40) || undefined,
        kabupatenLain: cleanStr(src.kabupatenLain, 80) || undefined,
        kecamatan: cleanStr(src.kecamatan, 80) || undefined,
        kelurahan: cleanStr(src.kelurahan, 80) || undefined,
        alamatLengkap: cleanStr(src.alamatLengkap, 240) || undefined,
        statusTinggal: cleanStr(src.statusTinggal, 40) || undefined,
        punyaKtp: cleanStr(src.punyaKtp, 30) || undefined,
        merokok: cleanStr(src.merokok, 30) || undefined,
        kerja10Jam: cleanStr(src.kerja10Jam, 30) || undefined,
        siapWeekendMalam: cleanStr(src.siapWeekendMalam, 30) || undefined,
        punyaMotor: cleanStr(src.punyaMotor, 30) || undefined,
        punyaSimC: cleanStr(src.punyaSimC, 30) || undefined,
        pahamJalan: cleanStr(src.pahamJalan, 30) || undefined,
        siapBawaTv: cleanStr(src.siapBawaTv, 30) || undefined,
        aktifMedsos: cleanStr(src.aktifMedsos, 30) || undefined,
        pengalamanKamera: cleanStr(src.pengalamanKamera, 30) || undefined,
        publicSpeaking: cleanStr(src.publicSpeaking, 30) || undefined,
        akunMedsos: cleanStr(src.akunMedsos, 80) || undefined,
        servisStik: cleanStr(src.servisStik, 30) || undefined,
        servisMesin: cleanStr(src.servisMesin, 30) || undefined,
        pengalamanHen: cleanStr(src.pengalamanHen, 30) || undefined,
        alatServis: cleanStr(src.alatServis, 30) || undefined,
        catatanTambahan: cleanStr(src.catatanTambahan, 600) || undefined,
    });
}
function validateRequiredProfilFields(posisi, p) {
    if (!p.tempatLahir || p.tempatLahir.length < 2)
        return 'Tempat lahir wajib diisi.';
    if (!p.tanggalLahir || !/^\d{4}-\d{2}-\d{2}$/.test(p.tanggalLahir))
        return 'Tanggal lahir wajib diisi dengan benar.';
    if (!p.pendidikanTerakhir)
        return 'Pendidikan terakhir wajib dipilih.';
    if (!p.domisili)
        return 'Kabupaten / Kota tempat tinggal wajib dipilih.';
    if ((p.domisili === 'kabupaten_lain' || p.domisili === 'luar_lampung') && (!p.kabupatenLain || p.kabupatenLain.length < 2)) {
        return 'Sebutkan nama Kabupaten / Kota tempat tinggal kamu.';
    }
    if (!p.kecamatan || p.kecamatan.length < 2)
        return 'Kecamatan tempat tinggal wajib diisi.';
    if (!p.kelurahan || p.kelurahan.length < 2)
        return 'Kelurahan / Desa tempat tinggal wajib diisi.';
    if (!p.alamatLengkap || p.alamatLengkap.length < 5)
        return 'Alamat lengkap tempat tinggal wajib diisi.';
    if (!p.statusTinggal)
        return 'Status tempat tinggal saat ini wajib dipilih.';
    if (!p.punyaKtp)
        return 'Status kepemilikan e-KTP wajib dipilih.';
    if (!p.merokok)
        return 'Pertanyaan merokok wajib dipilih.';
    if (!p.kerja10Jam)
        return 'Kesiapan kerja shift wajib dipilih.';
    if (!p.siapWeekendMalam)
        return 'Kesiapan akhir pekan & shift malam wajib dipilih.';
    if (!p.punyaMotor)
        return 'Status kepemilikan motor wajib dipilih.';
    if (posisi === 'jaga_antar') {
        if (!p.punyaSimC)
            return 'Status kepemilikan SIM C wajib dipilih.';
        if (!p.pahamJalan)
            return 'Pertanyaan pemahaman jalan wajib dipilih.';
        if (!p.siapBawaTv)
            return 'Pertanyaan kesiapan membawa unit PS + TV wajib dipilih.';
    }
    else if (posisi === 'jaga_live') {
        if (!p.aktifMedsos)
            return 'Pertanyaan keaktifan media sosial wajib dipilih.';
        if (!p.pengalamanKamera)
            return 'Pertanyaan pengalaman depan kamera wajib dipilih.';
        if (!p.publicSpeaking)
            return 'Pertanyaan kemampuan berbicara wajib dipilih.';
    }
    else if (posisi === 'jaga_servis') {
        if (!p.servisStik)
            return 'Pertanyaan pengalaman servis stik wajib dipilih.';
        if (!p.servisMesin)
            return 'Pertanyaan pengalaman servis mesin PS wajib dipilih.';
        if (!p.pengalamanHen)
            return 'Pertanyaan pengalaman HEN/CFW wajib dipilih.';
        if (!p.alatServis)
            return 'Pertanyaan penggunaan alat servis wajib dipilih.';
    }
    return null;
}
/**
 * Endpoint publik (Zero-Auth) untuk membaca daftar lowongan yang sedang dibuka Owner.
 * HANYA mengembalikan data publik aman (tidak pernah membocorkan batas umur / kriteria rahasia).
 */
exports.rekrutmenGetPublicVacancies = (0, https_1.onRequest)({ cors: true, memory: '256MiB' }, async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'POST') {
        res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Metode tidak didukung.' });
        return;
    }
    try {
        const konfig = await loadKonfig();
        const validKeys = ['jaga_antar', 'jaga_live', 'jaga_servis'];
        const rawList = Array.isArray(konfig.posisiDibuka) ? konfig.posisiDibuka : ['jaga_antar'];
        const posisiDibuka = rawList.filter((p) => validKeys.includes(p));
        const pendaftaranAktif = konfig.pendaftaranAktif !== false && posisiDibuka.length > 0;
        res.json({
            ok: true,
            pendaftaranAktif,
            posisiDibuka,
            wajibSelfie: Boolean(konfig.wajibSelfie),
            masaBerlakuJam: Number(konfig.masaBerlakuJam || 24),
        });
    }
    catch (err) {
        console.error('[rekrutmenGetPublicVacancies]', err);
        res.status(500).json({ ok: false, code: 'INTERNAL', message: 'Gagal memuat info lowongan. Coba muat ulang.' });
    }
});
/**
 * Endpoint publik (Zero-Auth) pendaftaran mandiri pelamar (?lamar):
 * 1. Validasi lowongan aktif, biodata lengkap, struktur NIK 16 digit, & file CV hemat server.
 * 2. Cek anti-daftar-berulang via NIK & WA (jika ada sesi PENDING aktif, langsung resume tanpa duplikasi).
 * 3. Deteksi 1 HP dipakai banyak NIK (flag warning untuk Owner + rate limit 3/24 jam).
 * 4. Unggah CV ke Firebase Storage (folder privat `rekrutmen_cv/`).
 * 5. Jalankan Screening Tahap 1 di server; bila lolos langsung terbitkan token ujian 1x pakai (Opsi A).
 */
exports.rekrutmenSubmitApplication = (0, https_1.onRequest)({ cors: true, memory: '512MiB' }, async (req, res) => {
    if (req.method !== 'POST') {
        res.status(405).json({ ok: false, code: 'METHOD_NOT_ALLOWED', message: 'Gunakan metode POST.' });
        return;
    }
    try {
        const body = req.body || {};
        const nama = cleanStr(body.nama, 80);
        const wa = normalizeWa(body.wa);
        const nik = (0, rekrutmenEngine_1.bersihkanNik)(body.nik);
        const posisi = String(body.posisi || '');
        const deviceBindHash = cleanStr(body.deviceBindHash, 140);
        const deviceInfo = body.deviceInfo || null;
        const profil = sanitizeProfilInput(body.profil);
        if (nama.length < 2) {
            res.status(400).json({ ok: false, code: 'INVALID_NAMA', message: 'Nama lengkap wajib diisi (minimal 2 karakter).' });
            return;
        }
        if (!/^08\d{8,11}$/.test(wa)) {
            res.status(400).json({ ok: false, code: 'INVALID_WA', message: 'Nomor HP / WhatsApp tidak valid (gunakan format 08xx).' });
            return;
        }
        if (!['jaga_antar', 'jaga_live', 'jaga_servis'].includes(posisi)) {
            res.status(400).json({ ok: false, code: 'INVALID_POSISI', message: 'Pilihan posisi tidak dikenali.' });
            return;
        }
        const konfig = await loadKonfig();
        const posisiDibuka = Array.isArray(konfig.posisiDibuka) ? konfig.posisiDibuka : ['jaga_antar'];
        if (konfig.pendaftaranAktif === false || !posisiDibuka.includes(posisi)) {
            res.status(403).json({
                ok: false,
                code: 'VACANCY_CLOSED',
                message: 'Maaf, pendaftaran untuk posisi tersebut saat ini sedang ditutup.',
            });
            return;
        }
        const nikAnalysis = (0, rekrutmenEngine_1.analisisNik)(nik, profil.tanggalLahir);
        if (!nikAnalysis.validFormat) {
            res.status(400).json({
                ok: false,
                code: 'INVALID_NIK',
                message: nikAnalysis.error || 'Nomor NIK tidak valid.',
            });
            return;
        }
        const profilErr = validateRequiredProfilFields(posisi, profil);
        if (profilErr) {
            res.status(400).json({ ok: false, code: 'INVALID_PROFIL', message: profilErr });
            return;
        }
        let parsedCv;
        try {
            parsedCv = parseAndValidateCvPayload(body.cv);
        }
        catch (cvErr) {
            const code = String(cvErr?.message || 'CV_INVALID_FORMAT');
            const msgMap = {
                CV_REQUIRED: 'File CV wajib diunggah terlebih dahulu.',
                CV_UNSUPPORTED_TYPE: 'Format CV harus berupa gambar (JPG, PNG, WebP) atau PDF.',
                CV_PDF_TOO_LARGE: 'Ukuran file PDF melebihi 1 MB. Kompres dulu atau unggah dalam bentuk gambar/screenshot.',
                CV_IMAGE_TOO_LARGE: 'Ukuran gambar CV terlalu besar. Coba pilih ulang agar dikompres otomatis.',
                CV_INVALID_SIGNATURE: 'Isi file CV tidak sesuai format gambar atau PDF yang valid.',
            };
            res.status(400).json({
                ok: false,
                code,
                message: msgMap[code] || 'Format file CV tidak valid. Unggah ulang file gambar (JPG/PNG/WebP) atau PDF.',
            });
            return;
        }
        const db = getDb();
        const now = Date.now();
        const ipHash = hashClientIp(req);
        const nikHash = sha256(`urban-nik:${nik}`);
        const waHash = sha256(`urban-wa:${wa}`);
        const cooldownDays = Math.max(1, Math.min(365, Number(konfig.cooldownDaftarHari) || 90));
        const cooldownMs = cooldownDays * 86400000;
        // 1. Cek anti-daftar-berulang berdasarkan NIK dan WA
        const [nikIdxSnap, waIdxSnap] = await Promise.all([
            db.collection('rekrutmen_nik_index').doc(nikHash).get(),
            db.collection('rekrutmen_wa_index').doc(waHash).get(),
        ]);
        const candidateExistingIds = Array.from(new Set([
            nikIdxSnap.exists ? String(nikIdxSnap.data()?.sessionId || '') : '',
            waIdxSnap.exists ? String(waIdxSnap.data()?.sessionId || '') : '',
        ].filter(Boolean)));
        for (const prevId of candidateExistingIds) {
            const prevSnap = await db.collection('rekrutmen_sessions').doc(prevId).get();
            if (!prevSnap.exists)
                continue;
            const prev = prevSnap.data();
            if (prev.reapplyAllowedAt)
                continue; // Owner memberi izin daftar ulang
            // Poin 4: Jika pelamar sebelumnya lolos Tahap 1 dan sesi ujiannya masih PENDING aktif, langsung lanjutkan!
            if (prev.status === 'PENDING' &&
                prev.inviteToken &&
                now <= Number(prev.expiresAt || 0)) {
                res.json({
                    ok: true,
                    stage: 'RESUME_INVITE',
                    sessionId: prevSnap.id,
                    token: prev.inviteToken,
                    nama: prev.nama,
                    waLast4: prev.waLast4,
                    posisi: prev.posisi,
                    posisiLabel: rekrutmenEngine_1.POSISI_LABEL[prev.posisi] || prev.posisi,
                    expiresAt: prev.expiresAt,
                    wajibSelfie: Boolean(prev.wajibSelfie),
                });
                return;
            }
            if (prev.status === 'IN_PROGRESS') {
                const lastAct = lastActivityOfSession(prev);
                if (lastAct > 0 && now - lastAct <= STALE_IN_PROGRESS_MS) {
                    res.status(409).json({
                        ok: false,
                        code: 'EXAM_IN_PROGRESS',
                        message: 'Sesi ujian atas data ini sedang berlangsung. Silakan kembali ke tab ujian sebelumnya untuk menyelesaikannya.',
                    });
                    return;
                }
            }
            // Masih dalam masa blokir daftar ulang
            const prevCreated = Number(prev.createdAt || 0);
            if (prevCreated > 0 && now - prevCreated < cooldownMs) {
                res.status(409).json({
                    ok: false,
                    code: 'ALREADY_APPLIED',
                    message: 'Lamaran dengan NIK atau nomor WhatsApp ini sudah tercatat di sistem URBAN Gaming. Setiap pelamar hanya dapat mendaftar 1 kali pada periode pembukaan ini.',
                });
                return;
            }
        }
        // 2. Cek deteksi 1 HP banyak NIK + rate limit 24 jam
        let sameDeviceWarning = null;
        const deviceKey = deviceBindHash ? sha256(`urban-dev:${deviceBindHash}`) : `ip_${ipHash}`;
        const deviceRef = db.collection('rekrutmen_device_index').doc(deviceKey);
        const deviceSnap = await deviceRef.get();
        const existingEntries = deviceSnap.exists && Array.isArray(deviceSnap.data()?.entries) ? deviceSnap.data().entries : [];
        const recent24h = existingEntries.filter((e) => now - Number(e.at || 0) < 24 * 3600000);
        // deviceBindHash dikirim browser (bisa dipalsukan): batasi juga per alamat IP.
        const ipRef = db.collection('rekrutmen_device_index').doc(`ip_${ipHash}`);
        const ipSnap = deviceKey === ipRef.id ? deviceSnap : await ipRef.get();
        const ipEntries = ipSnap.exists && Array.isArray(ipSnap.data()?.entries) ? ipSnap.data().entries : [];
        const ipRecent24h = ipEntries.filter((e) => now - Number(e.at || 0) < 24 * 3600000);
        if (recent24h.length >= 3 || (ipHash !== 'unknown' && ipRecent24h.length >= MAKS_LAMARAN_PER_IP_24JAM)) {
            res.status(429).json({
                ok: false,
                code: 'RATE_LIMITED',
                message: 'Terlalu banyak percobaan pendaftaran dari perangkat ini dalam 24 jam terakhir. Coba lagi besok.',
            });
            return;
        }
        const otherNikEntries = existingEntries.filter((e) => e.nikHash !== nikHash && now - Number(e.at || 0) < cooldownMs);
        if (otherNikEntries.length > 0) {
            const otherNames = Array.from(new Set(otherNikEntries.map((e) => e.nama).filter(Boolean))).slice(0, 5);
            sameDeviceWarning = {
                count: otherNikEntries.length,
                otherNames,
            };
        }
        // 3. Evaluasi Screening Tahap 1 di Server
        const screening = (0, rekrutmenEngine_1.evaluateTahap1Screening)({
            posisi,
            profil,
            nikAnalysis,
            konfig,
            nowMs: now,
        });
        // 4. Unggah CV hemat server ke Firebase Storage (`rekrutmen_cv/{sessionId}.{ext}`)
        const sessionRef = db.collection('rekrutmen_sessions').doc();
        const sessionId = sessionRef.id;
        const storagePath = `rekrutmen_cv/${sessionId}.${parsedCv.ext}`;
        try {
            const bucket = admin.storage().bucket();
            await bucket.file(storagePath).save(parsedCv.buffer, {
                contentType: parsedCv.contentType,
                resumable: false,
                metadata: {
                    cacheControl: 'private, max-age=3600',
                    metadata: {
                        sessionId,
                        uploadedAt: String(now),
                    },
                },
            });
        }
        catch (storageErr) {
            console.error('[rekrutmenSubmitApplication] Gagal unggah CV ke Storage:', storageErr);
            res.status(500).json({
                ok: false,
                code: 'CV_UPLOAD_FAILED',
                message: 'Gagal menyimpan file CV di server. Coba kirim ulang sebentar lagi.',
            });
            return;
        }
        const cvMeta = {
            storagePath,
            fileName: parsedCv.fileName,
            contentType: parsedCv.contentType,
            sizeBytes: parsedCv.buffer.length,
            uploadedAt: now,
        };
        const waLast4 = wa.slice(-4);
        const nikMaskValue = (0, rekrutmenEngine_1.maskNik)(nik);
        const modePasca = konfig.modePascaTahap1 === 'TUNGGU_OWNER' ? 'TUNGGU_OWNER' : 'LANGSUNG_UJIAN';
        const masaBerlakuJam = Math.max(1, Math.min(168, Number(konfig.masaBerlakuJam) || 24));
        const kebijakanStrike = konfig.kebijakanStrike === 'KETAT' ? 'KETAT' : 'STANDAR';
        const wajibSelfie = Boolean(konfig.wajibSelfie);
        const directExam = screening.passed && modePasca === 'LANGSUNG_UJIAN';
        const token = directExam ? generateExamToken() : null;
        const tokenHash = token ? sha256(token) : null;
        const tokenMask = token ? `${token.slice(0, 8)}-****` : 'ADM-****';
        const expiresAt = directExam ? now + masaBerlakuJam * 3600000 : now;
        const status = !screening.passed
            ? 'SCREENING_REJECTED'
            : directExam
                ? 'PENDING'
                : 'SCREENING_PASSED';
        const batch = db.batch();
        batch.set(sessionRef, (0, rekrutmenEngine_1.stripUndefinedDeep)({
            tokenMask,
            inviteToken: token,
            nama,
            wa,
            waLast4,
            posisi,
            mode: 'REMOTE',
            source: 'SELF_APPLY',
            profilPrefilled: true,
            status,
            createdAt: now,
            createdBy: 'self-apply',
            expiresAt,
            kebijakanStrike,
            maxStrikes: (0, rekrutmenEngine_1.maxStrikesDariKebijakan)(kebijakanStrike),
            wajibSelfie,
            hasSelfie: false,
            hasCv: true,
            cvMeta,
            nikMask: nikMaskValue,
            nikMeta: nikAnalysis,
            screening,
            sameDeviceWarning,
            profil,
            deviceInfo: deviceInfo
                ? {
                    userAgent: cleanStr(deviceInfo.userAgent, 220),
                    platform: cleanStr(deviceInfo.platform, 60),
                    screen: cleanStr(deviceInfo.screen, 40),
                    isIos: Boolean(deviceInfo.isIos),
                    isAndroid: Boolean(deviceInfo.isAndroid),
                }
                : null,
            strikeCount: 0,
            ownerReviewed: !screening.passed, // Gugur Tahap 1 tidak memicu titik biru unread
            ownerDecision: 'BELUM',
            ownerNotes: '',
            parentSessionId: null,
        }));
        // Simpan NIK penuh secara terpisah di subkoleksi private (hanya Owner / Super Admin)
        batch.set(sessionRef.collection('private').doc('identity'), {
            nik,
            nikHash,
            waHash,
            ipHash,
            recordedAt: now,
        });
        if (token && tokenHash) {
            batch.set(db.collection('rekrutmen_token_index').doc(tokenHash), {
                sessionId,
                createdAt: now,
                expiresAt,
            });
        }
        batch.set(db.collection('rekrutmen_nik_index').doc(nikHash), {
            sessionId,
            createdAt: now,
        });
        batch.set(db.collection('rekrutmen_wa_index').doc(waHash), {
            sessionId,
            createdAt: now,
        });
        const nextDeviceEntries = [
            ...existingEntries.filter((e) => now - Number(e.at || 0) < cooldownMs).slice(-14),
            { sessionId, nama, nikHash, at: now },
        ];
        batch.set(deviceRef, {
            entries: nextDeviceEntries,
            updatedAt: now,
        });
        if (deviceKey !== ipRef.id && ipHash !== 'unknown') {
            batch.set(ipRef, {
                entries: [...ipRecent24h.slice(-(MAKS_LAMARAN_PER_IP_24JAM * 2)), { sessionId, at: now }],
                updatedAt: now,
            });
        }
        await batch.commit();
        if (status === 'SCREENING_PASSED') {
            await notifyOwnersPush(`Pelamar Lolos Tahap 1 · ${nama}`, `${rekrutmenEngine_1.POSISI_LABEL[posisi]} · Menunggu review CV & undangan ujian.`, `rekrutmen-adm-${sessionId}`);
            res.json({
                ok: true,
                stage: 'SCREENING_PASSED',
                sessionId,
                nama,
                posisi,
                posisiLabel: rekrutmenEngine_1.POSISI_LABEL[posisi],
                message: `Terima kasih ${nama}! Data dan CV kamu sudah kami terima dan lolos tahap administrasi awal. Tim URBAN Gaming akan menghubungi kamu lewat WhatsApp untuk tahap selanjutnya.`,
            });
            return;
        }
        if (!screening.passed) {
            // PENTING: Pesan sopan & netral, TIDAK membocorkan kriteria rahasia agar mencegah manipulasi.
            res.json({
                ok: true,
                stage: 'SCREENING_REJECTED',
                sessionId,
                nama,
                posisi,
                posisiLabel: rekrutmenEngine_1.POSISI_LABEL[posisi],
                message: `Terima kasih ${nama} sudah melamar di URBAN Gaming Lampung. Data dan CV kamu sudah kami terima dengan baik. Untuk saat ini profil lamaran kamu belum sesuai dengan kebutuhan pembukaan tahap ini. Data tetap kami simpan apabila ada pembukaan yang sesuai di kemudian hari.`,
            });
            return;
        }
        res.json({
            ok: true,
            stage: 'READY_EXAM',
            sessionId,
            token,
            nama,
            waLast4,
            posisi,
            posisiLabel: rekrutmenEngine_1.POSISI_LABEL[posisi],
            expiresAt,
            wajibSelfie,
        });
    }
    catch (err) {
        console.error('[rekrutmenSubmitApplication]', err);
        res.status(500).json({
            ok: false,
            code: 'INTERNAL',
            message: 'Server sedang sibuk saat mengirim lamaran. Coba kirim ulang sebentar lagi.',
        });
    }
});
/** Owner / Super Admin: ambil file CV dari Firebase Storage (aman, tanpa signed URL IAM). */
exports.rekrutmenGetCvFile = (0, https_1.onCall)({ memory: '256MiB' }, async (request) => {
    await verifySalaryAdmin(request.auth);
    const sessionId = cleanStr(request.data?.sessionId, 120);
    if (!sessionId)
        throw new https_1.HttpsError('invalid-argument', 'sessionId wajib diisi.');
    const db = getDb();
    const snap = await db.collection('rekrutmen_sessions').doc(sessionId).get();
    if (!snap.exists)
        throw new https_1.HttpsError('not-found', 'Data pelamar tidak ditemukan.');
    const s = snap.data();
    const storagePath = String(s.cvMeta?.storagePath || '');
    if (!s.hasCv || !storagePath || !storagePath.startsWith('rekrutmen_cv/')) {
        throw new https_1.HttpsError('not-found', 'File CV tidak tersedia atau sudah dihapus otomatis.');
    }
    try {
        const file = admin.storage().bucket().file(storagePath);
        const [exists] = await file.exists();
        if (!exists) {
            await snap.ref.update({ hasCv: false, cvDeletedAt: Date.now() }).catch(() => null);
            throw new https_1.HttpsError('not-found', 'File CV sudah tidak ada di server.');
        }
        const [buf] = await file.download();
        return {
            ok: true,
            fileName: String(s.cvMeta?.fileName || 'cv'),
            contentType: String(s.cvMeta?.contentType || 'application/octet-stream'),
            sizeBytes: buf.length,
            base64: buf.toString('base64'),
        };
    }
    catch (err) {
        if (err instanceof https_1.HttpsError)
            throw err;
        console.error('[rekrutmenGetCvFile]', err);
        throw new https_1.HttpsError('internal', 'Gagal memuat file CV dari server.');
    }
});
/** Owner / Super Admin: hapus file CV pelamar dari Storage untuk menghemat ruang secara manual. */
exports.rekrutmenDeleteCvFile = (0, https_1.onCall)(async (request) => {
    await verifySalaryAdmin(request.auth);
    const sessionId = cleanStr(request.data?.sessionId, 120);
    if (!sessionId)
        throw new https_1.HttpsError('invalid-argument', 'sessionId wajib diisi.');
    const db = getDb();
    const ref = db.collection('rekrutmen_sessions').doc(sessionId);
    const snap = await ref.get();
    if (!snap.exists)
        throw new https_1.HttpsError('not-found', 'Data pelamar tidak ditemukan.');
    const s = snap.data();
    const storagePath = String(s.cvMeta?.storagePath || '');
    if (storagePath && storagePath.startsWith('rekrutmen_cv/')) {
        await admin.storage().bucket().file(storagePath).delete({ ignoreNotFound: true }).catch(() => null);
    }
    await ref.update({ hasCv: false, cvDeletedAt: Date.now() });
    return { success: true };
});
/**
 * Owner / Super Admin: loloskan pelamar Tahap 1 secara manual (override SCREENING_REJECTED)
 * atau kirimkan undangan ujian untuk pelamar berstatus SCREENING_PASSED.
 */
exports.rekrutmenApproveToExam = (0, https_1.onCall)(async (request) => {
    const callerEmail = await verifySalaryAdmin(request.auth);
    const sessionId = cleanStr(request.data?.sessionId, 120);
    if (!sessionId)
        throw new https_1.HttpsError('invalid-argument', 'sessionId wajib diisi.');
    const db = getDb();
    const ref = db.collection('rekrutmen_sessions').doc(sessionId);
    const snap = await ref.get();
    if (!snap.exists)
        throw new https_1.HttpsError('not-found', 'Data pelamar tidak ditemukan.');
    const s = snap.data();
    if (s.status !== 'SCREENING_REJECTED' && s.status !== 'SCREENING_PASSED' && s.status !== 'EXPIRED') {
        throw new https_1.HttpsError('failed-precondition', 'Sesi ini tidak dapat diterbitkan link ujian baru dari status saat ini.');
    }
    const konfig = await loadKonfig();
    const masaBerlakuJam = Math.max(1, Math.min(168, Number(request.data?.masaBerlakuJam) || konfig.masaBerlakuJam || 24));
    const now = Date.now();
    const expiresAt = now + masaBerlakuJam * 3600000;
    const token = generateExamToken();
    const tokenHash = sha256(token);
    const tokenMask = `${token.slice(0, 8)}-****`;
    const batch = db.batch();
    batch.update(ref, {
        status: 'PENDING',
        inviteToken: token,
        tokenMask,
        expiresAt,
        approvedToExamBy: callerEmail,
        approvedToExamAt: now,
        ownerReviewed: true,
    });
    batch.set(db.collection('rekrutmen_token_index').doc(tokenHash), {
        sessionId,
        createdAt: now,
        expiresAt,
    });
    await batch.commit();
    return {
        success: true,
        sessionId,
        token,
        expiresAt,
        wajibSelfie: Boolean(s.wajibSelfie ?? konfig.wajibSelfie),
    };
});
/** Owner / Super Admin: buka kunci anti-daftar-berulang NIK & WA untuk 1 pelamar. */
exports.rekrutmenAllowReapply = (0, https_1.onCall)(async (request) => {
    await verifySalaryAdmin(request.auth);
    const sessionId = cleanStr(request.data?.sessionId, 120);
    if (!sessionId)
        throw new https_1.HttpsError('invalid-argument', 'sessionId wajib diisi.');
    const db = getDb();
    const ref = db.collection('rekrutmen_sessions').doc(sessionId);
    const [snap, idSnap] = await Promise.all([ref.get(), ref.collection('private').doc('identity').get()]);
    if (!snap.exists)
        throw new https_1.HttpsError('not-found', 'Data pelamar tidak ditemukan.');
    const now = Date.now();
    const batch = db.batch();
    batch.update(ref, { reapplyAllowedAt: now });
    if (idSnap.exists) {
        const idData = idSnap.data();
        if (idData?.nikHash) {
            const nRef = db.collection('rekrutmen_nik_index').doc(String(idData.nikHash));
            const nSnap = await nRef.get();
            if (nSnap.exists && nSnap.data()?.sessionId === sessionId)
                batch.delete(nRef);
        }
        if (idData?.waHash) {
            const wRef = db.collection('rekrutmen_wa_index').doc(String(idData.waHash));
            const wSnap = await wRef.get();
            if (wSnap.exists && wSnap.data()?.sessionId === sessionId)
                batch.delete(wRef);
        }
    }
    await batch.commit();
    return { success: true };
});
/** Owner / Super Admin: hapus permanen 1 sesi beserta subkoleksi private, indeks NIK/WA, dan file CV Storage. */
exports.rekrutmenDeleteSession = (0, https_1.onCall)(async (request) => {
    await verifySalaryAdmin(request.auth);
    const sessionId = cleanStr(request.data?.sessionId, 120);
    if (!sessionId)
        throw new https_1.HttpsError('invalid-argument', 'sessionId wajib diisi.');
    const db = getDb();
    const ref = db.collection('rekrutmen_sessions').doc(sessionId);
    const [snap, idSnap] = await Promise.all([ref.get(), ref.collection('private').doc('identity').get()]);
    if (snap.exists) {
        const s = snap.data();
        const storagePath = String(s.cvMeta?.storagePath || '');
        if (storagePath && storagePath.startsWith('rekrutmen_cv/')) {
            await admin.storage().bucket().file(storagePath).delete({ ignoreNotFound: true }).catch(() => null);
        }
    }
    if (idSnap.exists) {
        const idData = idSnap.data();
        if (idData?.nikHash) {
            const nRef = db.collection('rekrutmen_nik_index').doc(String(idData.nikHash));
            const nSnap = await nRef.get();
            if (nSnap.exists && nSnap.data()?.sessionId === sessionId)
                await nRef.delete().catch(() => null);
        }
        if (idData?.waHash) {
            const wRef = db.collection('rekrutmen_wa_index').doc(String(idData.waHash));
            const wSnap = await wRef.get();
            if (wSnap.exists && wSnap.data()?.sessionId === sessionId)
                await wRef.delete().catch(() => null);
        }
    }
    await ref.collection('private').doc('selfie').delete().catch(() => null);
    await ref.collection('private').doc('runtime').delete().catch(() => null);
    await ref.collection('private').doc('identity').delete().catch(() => null);
    await ref.delete().catch(() => null);
    return { success: true };
});
// ============================================================================
// 3. CLEANUP SCHEDULERS (Sesi Ditinggal > 2 Jam, Kedaluwarsa Token, Selfie & CV)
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
    // 3. Auto-hapus file CV di Storage agar hemat ruang (Gugur: 14 hari, Selesai: 30 hari, DITERIMA: dipertahankan)
    const cvGugurMs = Math.max(3, Number(konfig.retensiCvGugurHari) || 14) * 86400000;
    const cvSelesaiMs = Math.max(7, Number(konfig.retensiCvSelesaiHari) || 30) * 86400000;
    const minCutoffMs = Math.min(cvGugurMs, cvSelesaiMs);
    const oldCvSnap = await db
        .collection('rekrutmen_sessions')
        .where('hasCv', '==', true)
        .where('createdAt', '<', now - minCutoffMs)
        .limit(100)
        .get();
    let cvDeletedCount = 0;
    const bucket = admin.storage().bucket();
    for (const d of oldCvSnap.docs) {
        const s = d.data();
        if (s.ownerDecision === 'DITERIMA')
            continue;
        const isGugurDoc = s.ownerDecision === 'DITOLAK' ||
            s.status === 'SCREENING_REJECTED' ||
            s.status === 'TERMINATED' ||
            s.status === 'ABANDONED' ||
            s.status === 'EXPIRED' ||
            s.status === 'REVOKED' ||
            s.scores?.recommendation === 'REJECT';
        const limitMs = isGugurDoc ? cvGugurMs : cvSelesaiMs;
        if (now - Number(s.createdAt || 0) < limitMs)
            continue;
        const storagePath = String(s.cvMeta?.storagePath || '');
        if (storagePath && storagePath.startsWith('rekrutmen_cv/')) {
            await bucket.file(storagePath).delete({ ignoreNotFound: true }).catch(() => null);
        }
        await d.ref.update({ hasCv: false, cvDeletedAt: now }).catch(() => null);
        cvDeletedCount += 1;
    }
    if (cvDeletedCount > 0) {
        console.log(`[rekrutmenCleanupDaily] ${cvDeletedCount} file CV lama dibersihkan dari Storage.`);
    }
});
//# sourceMappingURL=rekrutmen.js.map