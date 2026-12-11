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
exports.tambahDendaAbsen = exports.NOMINAL_MAKS_DENDA = void 0;
exports.normalisasiBulanTahun = normalisasiBulanTahun;
exports.validasiDenda = validasiDenda;
exports.terapkanDenda = terapkanDenda;
/**
 * DENDA ABSEN OTOMATIS — ditulis server (Admin SDK).
 *
 * Dulu HP pegawai menulis langsung ke `gaji_pegawai/{email}` miliknya, sehingga aturan Firestore
 * harus mengizinkan pegawai mengubah SELURUH dokumen gajinya (gaji pokok, tambahan, menghapus denda).
 * Sekarang pegawai hanya bisa memanggil fungsi ini, yang cuma MENAMBAH satu denda otomatis
 * (telat masuk / tidak full absen) ke dokumen gajinya sendiri, dengan kunci idempoten.
 */
const https_1 = require("firebase-functions/v2/https");
const admin = __importStar(require("firebase-admin"));
const getDb = () => admin.firestore();
exports.NOMINAL_MAKS_DENDA = 1_000_000;
const GAJI_POKOK_DEFAULT = 1_500_000;
const OWNER_EMAIL = 'owner@gmail.com';
/** Sama dengan `normalizeBulanTahun` di src/lib/absenPeriod.ts: format kanonik MM/YY. */
function normalisasiBulanTahun(str) {
    const trimmed = String(str ?? '').trim();
    const parts = trimmed.split('/');
    if (parts.length === 2) {
        const m = parseInt(parts[0], 10);
        let y = parseInt(parts[1], 10);
        if (!isNaN(m) && !isNaN(y) && m >= 1 && m <= 12) {
            if (y >= 2000)
                y = y % 100;
            return `${String(m).padStart(2, '0')}/${String(y).padStart(2, '0')}`;
        }
    }
    return trimmed;
}
const teks = (v, maks) => String(v ?? '').trim().slice(0, maks);
const angkaOpsional = (v) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 && n <= 24 * 60 ? n : undefined;
};
/** Validasi input dari HP pegawai. Melempar HttpsError bila tidak valid. */
function validasiDenda(email, raw, now = Date.now()) {
    const jenis = raw?.jenis;
    if (jenis !== 'TELAT' && jenis !== 'BOLOS')
        throw new https_1.HttpsError('invalid-argument', 'Jenis denda tidak dikenal.');
    const bulanTahun = normalisasiBulanTahun(raw?.bulanTahun);
    if (!/^(0[1-9]|1[0-2])\/\d{2}$/.test(bulanTahun))
        throw new https_1.HttpsError('invalid-argument', 'Bulan gaji tidak valid.');
    const nominal = Math.round(Number(raw?.nominal));
    if (!Number.isFinite(nominal) || nominal <= 0 || nominal > exports.NOMINAL_MAKS_DENDA) {
        throw new https_1.HttpsError('invalid-argument', 'Nominal denda tidak valid.');
    }
    const idempKey = teks(raw?.idempKey, 200);
    const awalan = jenis === 'TELAT' ? 'lateCheckin_' : 'dendaBolos_';
    if (!idempKey.startsWith(awalan) || !idempKey.toLowerCase().includes(email)) {
        throw new https_1.HttpsError('invalid-argument', 'Kunci denda tidak valid.');
    }
    const ket = teks(raw?.ket, 300);
    if (!ket.startsWith('[Auto-Sistem]'))
        throw new https_1.HttpsError('invalid-argument', 'Keterangan denda tidak valid.');
    const photoUrl = teks(raw?.photoUrl, 1000);
    if (photoUrl && !/^https:\/\//.test(photoUrl))
        throw new https_1.HttpsError('invalid-argument', 'Tautan foto tidak valid.');
    const denda = {
        id: `${now}${Math.random().toString(36).slice(2, 6)}`,
        nominal,
        ket,
        photoUrl,
        dateStr: new Date(now).toISOString(),
        _isAutoSistem: true,
        _idempKey: idempKey,
    };
    if (jenis === 'TELAT') {
        const late = angkaOpsional(raw?.lateMinutes);
        const efektif = angkaOpsional(raw?.effectiveLate);
        if (late !== undefined)
            denda._lateMinutes = late;
        if (efektif !== undefined)
            denda._effectiveLate = efektif;
        const shift = teks(raw?.shift, 40);
        const waktu = teks(raw?.waktuAbsen, 40);
        if (shift)
            denda._shift = shift;
        if (waktu)
            denda._waktuAbsen = waktu;
    }
    return { jenis, bulanTahun, denda };
}
/**
 * Tambahkan denda ke dokumen gaji (logika sama dengan versi klien lama).
 * Murni: tidak menyentuh Firestore, mudah dites.
 */
function terapkanDenda(data, bulanTahun, denda, nowIso) {
    if (!data) {
        const bulanBaru = { id: `rec-${Date.now()}`, bulanTahun, gajiPokok: GAJI_POKOK_DEFAULT, gajiTambahan: [], gajiPengurangan: [denda], isAutoGenerated: true };
        return { status: 'DITAMBAH', payload: { salaryRevision: 1, records: [bulanBaru], gajiPokok: GAJI_POKOK_DEFAULT, lastUpdated: nowIso } };
    }
    let records = Array.isArray(data.records) ? data.records.map((r) => ({ ...r })) : [];
    const sudahAda = records.some((r) => Array.isArray(r?.gajiPengurangan) && r.gajiPengurangan.some((p) => p?._idempKey === denda._idempKey));
    if (sudahAda)
        return { status: 'SUDAH_ADA' };
    let basePokok = 0;
    for (const r of records) {
        const v = Number(r?.gajiPokok) || 0;
        if (v > 0) {
            basePokok = v;
            break;
        }
    }
    if (basePokok === 0)
        basePokok = Number(data.gajiPokok) || GAJI_POKOK_DEFAULT;
    const idx = records.findIndex((r) => normalisasiBulanTahun(r?.bulanTahun) === bulanTahun);
    if (idx >= 0) {
        const bulan = records[idx];
        if (bulan.tutupBuku)
            return { status: 'TUTUP_BUKU' };
        const lama = Array.isArray(bulan.gajiPengurangan) ? bulan.gajiPengurangan : [];
        records[idx] = { ...bulan, gajiPengurangan: [...lama, denda] };
    }
    else {
        records = [{ id: `rec-${Date.now()}`, bulanTahun, gajiPokok: basePokok, gajiTambahan: [], gajiPengurangan: [denda], isAutoGenerated: true }, ...records];
    }
    return {
        status: 'DITAMBAH',
        payload: { salaryRevision: (Number(data.salaryRevision) || 0) + 1, records, gajiPokok: basePokok, lastUpdated: nowIso },
    };
}
/** Pegawai URBAN aktif (atau owner). Mengembalikan email huruf kecil. */
async function verifikasiPegawai(auth) {
    const email = String(auth?.token?.email || '').toLowerCase().trim();
    if (!email)
        throw new https_1.HttpsError('unauthenticated', 'Silakan login terlebih dahulu.');
    // Akun URBAN = email + password (login lain untuk alamat yang sama bukan pegawai)
    if (auth?.token?.firebase?.sign_in_provider !== 'password') {
        throw new https_1.HttpsError('permission-denied', 'Akun ini bukan pegawai URBAN aktif.');
    }
    if (email === OWNER_EMAIL)
        return email;
    const snap = await getDb().collection('users').doc(email).get();
    if (!snap.exists || snap.data()?.status === 'nonaktif') {
        throw new https_1.HttpsError('permission-denied', 'Akun ini bukan pegawai URBAN aktif.');
    }
    return email;
}
exports.tambahDendaAbsen = (0, https_1.onCall)(async (request) => {
    const email = await verifikasiPegawai(request.auth);
    const { bulanTahun, denda } = validasiDenda(email, request.data);
    const ref = getDb().collection('gaji_pegawai').doc(email);
    const status = await getDb().runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const hasil = terapkanDenda(snap.exists ? snap.data() : undefined, bulanTahun, denda, new Date().toISOString());
        if (hasil.status === 'DITAMBAH')
            tx.set(ref, hasil.payload, { merge: true });
        return hasil.status;
    });
    return { status, nominal: denda.nominal };
});
//# sourceMappingURL=dendaAbsen.js.map