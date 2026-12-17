"use strict";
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
exports.notifTukarShiftJawab = exports.notifTukarShiftBaru = void 0;
/**
 * NOTIFIKASI TUKAR SHIFT / LIBUR (push) — jadwal kerja 3 orang.
 * - Permintaan baru (MENUNGGU)          → rekan yang diajak tukar.
 * - Dijawab (DISETUJUI / DITOLAK)       → pemohon.
 * Beta (data/jadwal_shift.rilis belum true): hanya ke owner & super admin (penerima asli disebut di judul),
 * supaya akun admin tidak menerima apa pun sebelum rilis penuh.
 * Token HP: users/{email}.pushTokens (sama dengan pengingat sewa).
 */
const firestore_1 = require("firebase-functions/v2/firestore");
const admin = __importStar(require("firebase-admin"));
const EMAIL_OWNER = 'owner@gmail.com';
const LINK_APP = 'https://pembukuan-digital-urban.web.app/';
// Firestore di asia-southeast2 → trigger harus di region yang sama
const OPSI = { region: 'asia-southeast2', memory: '256MiB', retry: false };
const LABEL = { FULL: 'Full', PAGI: 'Pagi', SORE: 'Sore', LIBUR: 'Libur' };
const tgl = (ymd) => ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '-';
const jenisTeks = (t) => (t.jenis === 'SHIFT' ? 'tukar shift' : 'tukar libur');
async function konteks() {
    const db = admin.firestore();
    const [cfgSnap, userSnap] = await Promise.all([
        db.collection('data').doc('jadwal_shift').get(),
        db.collection('users').where('pushAktif', '==', true).get(),
    ]);
    const cfg = (cfgSnap.data() || {});
    const peta = new Map();
    [cfg.sore, ...(cfg.gilir || [])].forEach((p) => p?.email && peta.set(String(p.email).toLowerCase(), String(p.nama || '')));
    const token = new Map();
    const pengurus = [];
    userSnap.docs.forEach((d) => {
        const email = d.id.toLowerCase();
        const x = d.data();
        const t = x.pushDimatikanOwner === true ? [] : Object.keys(x.pushTokens || {});
        if (t.length)
            token.set(email, t);
        if (email === EMAIL_OWNER || String(x.role || '').toLowerCase() === 'super admin')
            pengurus.push(email);
    });
    const nama = (e) => peta.get(String(e || '').toLowerCase()) || String(e || '').split('@')[0];
    return { rilis: cfg.rilis === true, nama, token, pengurus };
}
async function kirim(k, ke, judul, isi, tag) {
    const tokens = Array.from(new Set(ke.flatMap((e) => k.token.get(e.toLowerCase()) || [])));
    if (!tokens.length)
        return;
    const res = await admin.messaging().sendEachForMulticast({
        tokens,
        data: { judul, isi, tag, link: LINK_APP },
        webpush: { headers: { Urgency: 'high', TTL: '86400' } },
    });
    console.log(`[tukar] ${tag} → ${res.successCount}/${tokens.length} HP`);
}
const besar = (s) => s.charAt(0).toUpperCase() + s.slice(1);
exports.notifTukarShiftBaru = (0, firestore_1.onDocumentCreated)({ document: 'tukar_shift/{id}', ...OPSI }, async (ev) => {
    const t = ev.data?.data();
    if (!t || t.status !== 'MENUNGGU')
        return;
    const k = await konteks();
    const detail = t.jenis === 'SHIFT'
        ? `${tgl(t.tanggal)}: kamu jadi ${LABEL[t.shiftPemohon] || t.shiftPemohon}, ${k.nama(t.pemohon)} jadi ${LABEL[t.shiftRekan] || t.shiftRekan}`
        : `kamu masuk ${tgl(t.tanggal)} (${LABEL[t.shiftPemohon] || t.shiftPemohon}) menggantikan ${k.nama(t.pemohon)}, lalu kamu libur ${tgl(t.tanggalBalas)}`;
    const isi = `${k.nama(t.pemohon)} minta ${jenisTeks(t)}: ${detail}. Buka Jadwal kerja untuk setujui atau tolak.`;
    const tag = `tukar-${ev.params.id}`;
    if (k.rilis)
        await kirim(k, [t.rekan], `Permintaan ${jenisTeks(t)}`, isi, tag);
    else
        await kirim(k, k.pengurus, `[Beta] Permintaan ${jenisTeks(t)} untuk ${k.nama(t.rekan)}`, isi, tag);
});
exports.notifTukarShiftJawab = (0, firestore_1.onDocumentUpdated)({ document: 'tukar_shift/{id}', ...OPSI }, async (ev) => {
    const a = ev.data?.before.data();
    const b = ev.data?.after.data();
    if (!a || !b || a.status !== 'MENUNGGU' || (b.status !== 'DISETUJUI' && b.status !== 'DITOLAK'))
        return;
    const k = await konteks();
    const setuju = b.status === 'DISETUJUI';
    const oleh = b.dijawabOleh && b.dijawabOleh.toLowerCase() !== b.rekan.toLowerCase() ? ` (dijawab ${k.nama(b.dijawabOleh)})` : '';
    const isi = `${k.nama(b.rekan)} ${setuju ? 'menyetujui' : 'menolak'} ${jenisTeks(b)} ${tgl(b.tanggal)}${oleh}.${setuju ? ' Jadwal sudah diperbarui.' : ''}`;
    const judul = `${besar(jenisTeks(b))} ${setuju ? 'disetujui' : 'ditolak'}`;
    const tag = `tukar-${ev.params.id}`;
    if (k.rilis)
        await kirim(k, [b.pemohon], judul, isi, tag);
    else
        await kirim(k, k.pengurus, `[Beta] ${judul} untuk ${k.nama(b.pemohon)}`, isi, tag);
});
//# sourceMappingURL=notifTukarShift.js.map