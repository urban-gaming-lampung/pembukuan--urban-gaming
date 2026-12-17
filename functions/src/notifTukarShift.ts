/**
 * NOTIFIKASI TUKAR SHIFT / LIBUR (push) — jadwal kerja 3 orang.
 * - Permintaan baru (MENUNGGU)          → rekan yang diajak tukar.
 * - Dijawab (DISETUJUI / DITOLAK)       → pemohon.
 * Beta (data/jadwal_shift.rilis belum true): hanya ke owner & super admin (penerima asli disebut di judul),
 * supaya akun admin tidak menerima apa pun sebelum rilis penuh.
 * Token HP: users/{email}.pushTokens (sama dengan pengingat sewa).
 */
import { onDocumentCreated, onDocumentUpdated } from 'firebase-functions/v2/firestore';
import * as admin from 'firebase-admin';

const EMAIL_OWNER = 'owner@gmail.com';
const LINK_APP = 'https://pembukuan-digital-urban.web.app/';
// Firestore di asia-southeast2 → trigger harus di region yang sama
const OPSI = { region: 'asia-southeast2', memory: '256MiB' as const, retry: false };
const LABEL: Record<string, string> = { FULL: 'Full', PAGI: 'Pagi', SORE: 'Sore', LIBUR: 'Libur' };

type Tukar = {
  jenis: 'SHIFT' | 'LIBUR';
  tanggal: string;
  tanggalBalas?: string;
  pemohon: string;
  rekan: string;
  shiftPemohon: string;
  shiftRekan: string;
  status: string;
  dijawabOleh?: string;
};

const tgl = (ymd?: string) =>
  ymd ? new Date(`${ymd}T12:00:00Z`).toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : '-';
const jenisTeks = (t: Tukar) => (t.jenis === 'SHIFT' ? 'tukar shift' : 'tukar libur');

async function konteks() {
  const db = admin.firestore();
  const [cfgSnap, userSnap] = await Promise.all([
    db.collection('data').doc('jadwal_shift').get(),
    db.collection('users').where('pushAktif', '==', true).get(),
  ]);
  const cfg = (cfgSnap.data() || {}) as any;
  const peta = new Map<string, string>();
  [cfg.sore, ...(cfg.gilir || [])].forEach((p: any) => p?.email && peta.set(String(p.email).toLowerCase(), String(p.nama || '')));
  const token = new Map<string, string[]>();
  const pengurus: string[] = [];
  userSnap.docs.forEach((d) => {
    const email = d.id.toLowerCase();
    const x = d.data() as any;
    const t = x.pushDimatikanOwner === true ? [] : Object.keys(x.pushTokens || {});
    if (t.length) token.set(email, t);
    if (email === EMAIL_OWNER || String(x.role || '').toLowerCase() === 'super admin') pengurus.push(email);
  });
  const nama = (e?: string) => peta.get(String(e || '').toLowerCase()) || String(e || '').split('@')[0];
  return { rilis: cfg.rilis === true, nama, token, pengurus };
}

type Konteks = Awaited<ReturnType<typeof konteks>>;

async function kirim(k: Konteks, ke: string[], judul: string, isi: string, tag: string) {
  const tokens = Array.from(new Set(ke.flatMap((e) => k.token.get(e.toLowerCase()) || [])));
  if (!tokens.length) return;
  const res = await admin.messaging().sendEachForMulticast({
    tokens,
    data: { judul, isi, tag, link: LINK_APP },
    webpush: { headers: { Urgency: 'high', TTL: '86400' } },
  });
  console.log(`[tukar] ${tag} → ${res.successCount}/${tokens.length} HP`);
}

const besar = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

export const notifTukarShiftBaru = onDocumentCreated({ document: 'tukar_shift/{id}', ...OPSI }, async (ev) => {
  const t = ev.data?.data() as Tukar | undefined;
  if (!t || t.status !== 'MENUNGGU') return;
  const k = await konteks();
  const detail =
    t.jenis === 'SHIFT'
      ? `${tgl(t.tanggal)}: kamu jadi ${LABEL[t.shiftPemohon] || t.shiftPemohon}, ${k.nama(t.pemohon)} jadi ${LABEL[t.shiftRekan] || t.shiftRekan}`
      : `kamu masuk ${tgl(t.tanggal)} (${LABEL[t.shiftPemohon] || t.shiftPemohon}) menggantikan ${k.nama(t.pemohon)}, lalu kamu libur ${tgl(t.tanggalBalas)}`;
  const isi = `${k.nama(t.pemohon)} minta ${jenisTeks(t)}: ${detail}. Buka Jadwal kerja untuk setujui atau tolak.`;
  const tag = `tukar-${ev.params.id}`;
  if (k.rilis) await kirim(k, [t.rekan], `Permintaan ${jenisTeks(t)}`, isi, tag);
  else await kirim(k, k.pengurus, `[Beta] Permintaan ${jenisTeks(t)} untuk ${k.nama(t.rekan)}`, isi, tag);
});

export const notifTukarShiftJawab = onDocumentUpdated({ document: 'tukar_shift/{id}', ...OPSI }, async (ev) => {
  const a = ev.data?.before.data() as Tukar | undefined;
  const b = ev.data?.after.data() as Tukar | undefined;
  if (!a || !b || a.status !== 'MENUNGGU' || (b.status !== 'DISETUJUI' && b.status !== 'DITOLAK')) return;
  const k = await konteks();
  const setuju = b.status === 'DISETUJUI';
  const oleh = b.dijawabOleh && b.dijawabOleh.toLowerCase() !== b.rekan.toLowerCase() ? ` (dijawab ${k.nama(b.dijawabOleh)})` : '';
  const isi = `${k.nama(b.rekan)} ${setuju ? 'menyetujui' : 'menolak'} ${jenisTeks(b)} ${tgl(b.tanggal)}${oleh}.${setuju ? ' Jadwal sudah diperbarui.' : ''}`;
  const judul = `${besar(jenisTeks(b))} ${setuju ? 'disetujui' : 'ditolak'}`;
  const tag = `tukar-${ev.params.id}`;
  if (k.rilis) await kirim(k, [b.pemohon], judul, isi, tag);
  else await kirim(k, k.pengurus, `[Beta] ${judul} untuk ${k.nama(b.pemohon)}`, isi, tag);
});
