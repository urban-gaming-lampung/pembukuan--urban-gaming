/**
 * R13 — Kontrak kerja & berkas pegawai baru (Rekrutmen › Diterima kerja).
 * Owner / super admin: siapkan & cetak kontrak (PDF ber-QR), kirim link berkas, lampirkan berkas sendiri.
 */
import React, { useEffect, useRef, useState } from "react";
import { collection, doc, getCountFromServer, getDoc, onSnapshot, setDoc, Timestamp, updateDoc } from "firebase/firestore";
import { Check, Copy, FileSignature, Link2, Paperclip, Printer, RotateCcw, Send } from "lucide-react";
import { db } from "../lib/firebase";
import { bukaWa } from "../lib/wa";
import { formatRibuanInput, toInt } from "../lib/format";
import { bacaKonfigIku } from "../lib/kesejahteraan";
import { POSISI_MAP, labelJawabanProfil, type SesiRekrutmen } from "../lib/rekrutmenTypes";
import {
  JENIS_BERKAS,
  MASA_LINK_HARI,
  NILAI_BAWAAN,
  berkasKurang,
  berkasLengkap,
  buatToken,
  fotoKeDataUrl,
  linkBerkas,
  nomorKontrak,
  refBerkas,
  refKontrak,
  rp,
  tglPanjang,
  ymd,
  type DataPegawaiBaru,
  type JenisBerkas,
  type KontrakPublik,
  type NilaiSistemKontrak,
  type SyaratKontrak,
} from "../lib/kontrakKerja";
import { Button, DateField, FieldLabel, ImagePreviewModal, ListGroup, ListRow, Pill, SelectField, Sheet, TextField, notify } from "../ui";

export type InfoKontrak = { link: string | null; lengkap: boolean; kurang: string[] };

const tglLahir = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? tglPanjang(v) : v || "");

async function identitas(s: SesiRekrutmen) {
  let nik = "";
  try {
    const snap = await getDoc(doc(db, "rekrutmen_sessions", s.id, "private", "identity"));
    nik = String(snap.data()?.nik || "");
  } catch {
    /* NIK boleh kosong — diisi tangan di kertas */
  }
  const p = s.profil;
  const kota = p?.domisili ? (p.domisili === "lainnya" ? p.kabupatenLain || "" : labelJawabanProfil("domisili", p.domisili)) : "";
  const alamat = [p?.alamatLengkap, p?.kelurahan && `Kel. ${p.kelurahan}`, p?.kecamatan && `Kec. ${p.kecamatan}`, kota].filter(Boolean).join(", ");
  const ttl = [p?.tempatLahir, tglLahir(p?.tanggalLahir)].filter(Boolean).join(", ");
  return { nama: s.nama, nik, ttl, alamat, wa: s.wa };
}

async function cetak(s: SesiRekrutmen, k: SyaratKontrak) {
  const { buatPdfKontrak, namaFilePdfKontrak } = await import("../lib/kontrakPdf");
  const pdf = await buatPdfKontrak(k, await identitas(s), s.jadwalKontrak?.tanggal || ymd(new Date()));
  pdf.save(namaFilePdfKontrak(s.nama, k.nomor));
}

export function pesanLinkBerkas(nama: string, link: string) {
  return [
    `Halo ${nama},`,
    ``,
    `Sebelum tanda tangan kontrak, tolong unggah berkas pegawai baru lewat link ini ya:`,
    link,
    ``,
    `Yang perlu disiapkan: foto KTP, foto Kartu Keluarga, foto SIM (bila ada), nomor rekening, dan kontak darurat. Berkas hanya bisa dilihat owner URBAN.`,
  ].join("\n");
}

export function PanelKontrakBerkas({ sesi, onInfo }: { sesi: SesiRekrutmen; onInfo?: (i: InfoKontrak) => void }) {
  const k = sesi.kontrak || null;
  const [pub, setPub] = useState<KontrakPublik | null>(null);
  const [sheet, setSheet] = useState(false);
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [lihat, setLihat] = useState<{ judul: string; src: string } | null>(null);
  const [dataPeg, setDataPeg] = useState<DataPegawaiBaru | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const jenisPilih = useRef<JenisBerkas>("ktp");
  const infoRef = useRef(onInfo);
  infoRef.current = onInfo;

  useEffect(() => {
    setPub(null);
    setDataPeg(null);
    if (!k?.token) return;
    return onSnapshot(refKontrak(k.token), (snap) => setPub(snap.exists() ? (snap.data() as KontrakPublik) : null), () => setPub(null));
  }, [k?.token]);

  useEffect(() => {
    infoRef.current?.({ link: k ? linkBerkas(k.token) : null, lengkap: Boolean(k) && berkasLengkap(pub?.terisi), kurang: k ? berkasKurang(pub?.terisi) : ["kontrak"] });
  }, [k, pub]);

  const terisi = pub?.terisi || {};
  const jalan = async (kunci: string, fn: () => Promise<void>) => {
    setSibuk(kunci);
    try {
      await fn();
    } catch (e: any) {
      notify(e?.message || "Gagal. Coba lagi.", "negative");
    } finally {
      setSibuk(null);
    }
  };

  const lampirkan = (jenis: JenisBerkas) => {
    jenisPilih.current = jenis;
    inputRef.current?.click();
  };
  const onPilihFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !k) return;
    const jenis = jenisPilih.current;
    void jalan(jenis, async () => {
      const data = await fotoKeDataUrl(file);
      await setDoc(refBerkas(k.token, jenis), { data, at: Date.now(), oleh: "owner" });
      await updateDoc(refKontrak(k.token), { [`terisi.${jenis}`]: true, diubahAt: Date.now() });
      notify(`${JENIS_BERKAS.find((x) => x.id === jenis)?.label} tersimpan.`, "positive");
    });
  };
  const buka = (jenis: JenisBerkas) =>
    k &&
    void jalan(`lihat-${jenis}`, async () => {
      const snap = await getDoc(refBerkas(k.token, jenis));
      const src = String(snap.data()?.data || "");
      if (!src) throw new Error("Berkas belum ada.");
      setLihat({ judul: JENIS_BERKAS.find((x) => x.id === jenis)?.label || "Berkas", src });
    });
  const bukaData = () =>
    k &&
    void jalan("lihat-data", async () => {
      if (dataPeg) return setDataPeg(null);
      const snap = await getDoc(refBerkas(k.token, "data"));
      setDataPeg((snap.data() as DataPegawaiBaru) || null);
    });

  if (!k) {
    return (
      <div className="space-y-2">
        <Button variant="filled" size="md" block icon={<Printer />} onClick={() => setSheet(true)}>
          Cetak kontrak kerja
        </Button>
        <p className="text-caption text-label-2">Isi gaji & tanggal mulai; sisanya diambil dari aturan di aplikasi.</p>
        <SiapkanKontrakSheet open={sheet} onClose={() => setSheet(false)} sesi={sesi} />
      </div>
    );
  }

  const link = linkBerkas(k.token);
  const linkTutup = Boolean(pub?.selesaiAt);
  return (
    <div className="space-y-2.5">
      <FieldLabel>Kontrak & berkas</FieldLabel>
      <ListGroup>
        <ListRow
          icon={<FileSignature />}
          iconColor="purple"
          title={`Kontrak ${k.nomor}`}
          subtitle={`Mulai ${tglPanjang(k.tanggalMulai)} · uji coba ${k.bulanUji} bln ${rp(k.gajiUji)} → ${rp(k.gajiTetap)}`}
          chevron
          onClick={() => setSheet(true)}
        />
        {JENIS_BERKAS.map((j) => {
          const ada = Boolean(terisi[j.id]);
          return (
            <div key={j.id} className="flex items-center gap-3 border-b border-sep px-4 py-2.5 last:border-b-0 desk:px-3 desk:py-1.5">
              <button type="button" disabled={!ada} onClick={() => buka(j.id)} className="min-w-0 flex-1 text-left disabled:cursor-default">
                <span className="block text-subhead text-label">{j.label}</span>
                <span className="block text-caption text-label-2">
                  {ada ? "Ketuk untuk melihat" : j.wajib ? (j.olehPegawai ? "Wajib · dari pegawai atau owner" : "Wajib · difoto owner setelah TTD") : "Opsional"}
                </span>
              </button>
              {ada && <Pill tone="positive">Ada</Pill>}
              <Button variant={ada ? "gray" : "tinted"} size="sm" icon={<Paperclip />} loading={sibuk === j.id} onClick={() => lampirkan(j.id)}>
                {ada ? "Ganti" : "Lampirkan"}
              </Button>
            </div>
          );
        })}
        <ListRow
          title="Rekening & kontak darurat"
          subtitle={terisi.data ? "Ketuk untuk melihat" : "Diisi pegawai lewat link berkas"}
          value={terisi.data ? <Pill tone="positive">Ada</Pill> : <Pill tone="neutral">Belum</Pill>}
          onClick={terisi.data ? bukaData : undefined}
        />
        {dataPeg && (
          <div className="space-y-0.5 border-t border-sep px-4 py-2.5 text-subhead text-label desk:px-3">
            <p>{dataPeg.bank} · {dataPeg.rekening} · a.n. {dataPeg.atasNama}</p>
            <p className="text-label-2">Darurat: {dataPeg.daruratNama} ({dataPeg.daruratHubungan}) · {dataPeg.daruratWa}</p>
          </div>
        )}
      </ListGroup>
      <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={onPilihFile} />

      <div className="grid grid-cols-2 gap-2">
        <Button variant="tinted" size="md" icon={<Printer />} loading={sibuk === "cetak"} onClick={() => void jalan("cetak", () => cetak(sesi, k))}>
          Cetak kontrak
        </Button>
        <Button variant="tinted" size="md" icon={<Send />} disabled={linkTutup} onClick={() => bukaWa(sesi.wa, pesanLinkBerkas(sesi.nama, link))}>
          Kirim link berkas
        </Button>
        <Button
          variant="gray"
          size="md"
          icon={<Copy />}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              notify("Link berkas disalin.", "positive");
            } catch {
              notify(link, "info");
            }
          }}
        >
          Salin link
        </Button>
        {linkTutup ? (
          <Button
            variant="gray"
            size="md"
            icon={<RotateCcw />}
            loading={sibuk === "buka"}
            onClick={() => void jalan("buka", () => updateDoc(refKontrak(k.token), { selesaiAt: null, kadaluarsa: Timestamp.fromMillis(Date.now() + MASA_LINK_HARI * 864e5) }))}
          >
            Buka lagi link
          </Button>
        ) : (
          <Button variant="gray" size="md" icon={<Link2 />} onClick={() => window.open(link, "_blank", "noopener")}>
            Buka link
          </Button>
        )}
      </div>
      <p className="text-caption text-label-2">
        {linkTutup ? "Pegawai sudah mengirim berkas; link ditutup." : `Link berlaku ${MASA_LINK_HARI} hari. QR di PDF membuka link yang sama.`}
        {berkasLengkap(terisi) ? " Berkas wajib lengkap." : ` Belum ada: ${berkasKurang(terisi).join(", ")}.`}
      </p>

      <SiapkanKontrakSheet open={sheet} onClose={() => setSheet(false)} sesi={sesi} />
      <ImagePreviewModal open={Boolean(lihat)} onClose={() => setLihat(null)} src={lihat?.src} title={lihat?.judul} subtitle={sesi.nama} />
    </div>
  );
}

function SiapkanKontrakSheet({ open, onClose, sesi }: { open: boolean; onClose: () => void; sesi: SesiRekrutmen }) {
  const lama = sesi.kontrak || null;
  const [nomor, setNomor] = useState("");
  const [posisi, setPosisi] = useState("");
  const [mulai, setMulai] = useState("");
  const [bulanUji, setBulanUji] = useState(3);
  const [gajiUji, setGajiUji] = useState("");
  const [gajiTetap, setGajiTetap] = useState("");
  const [nilai, setNilai] = useState<NilaiSistemKontrak>(lama?.nilai || NILAI_BAWAAN);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    if (!open) return;
    const hari = ymd(new Date());
    setPosisi(lama?.posisi || POSISI_MAP[sesi.posisi]?.label || "");
    setMulai(lama?.tanggalMulai || sesi.jadwalKontrak?.tanggal || hari);
    setBulanUji(lama?.bulanUji || 3);
    setGajiUji(lama ? formatRibuanInput(lama.gajiUji) : "");
    setGajiTetap(lama ? formatRibuanInput(lama.gajiTetap) : "");
    setNomor(lama?.nomor || "");
    let batal = false;
    (async () => {
      const [set, iku] = await Promise.all([getDoc(doc(db, "data", "settings")).catch(() => null), bacaKonfigIku()]);
      const d: any = set?.data() || {};
      const a = d.absenConfig || {};
      const o = d.ongkirConfig || {};
      const num = (v: unknown, b: number) => (typeof v === "number" && Number.isFinite(v) ? v : b);
      if (!batal)
        setNilai({
          cutoff: num(a.tanggalMulaiHitung, NILAI_BAWAAN.cutoff),
          toleransi: num(a.waktuToleransi, NILAI_BAWAAN.toleransi),
          dendaTelat: num(a.nominalDenda, NILAI_BAWAAN.dendaTelat),
          blok: num(a.durasiWaktuPotongan, NILAI_BAWAAN.blok),
          dendaPulang: num(a.dendaTidakAbsenPulang, NILAI_BAWAAN.dendaPulang),
          ikuPersen: num(iku?.persenMaks, NILAI_BAWAAN.ikuPersen),
          persenPegawai: num(o.pegawaiPersen, NILAI_BAWAAN.persenPegawai),
        });
      if (!lama) {
        // Nomor 001 dipakai kontrak manual sebelum aplikasi; lanjut dari 002.
        const c = await getCountFromServer(collection(db, "kontrak_kerja")).catch(() => null);
        if (!batal) setNomor(nomorKontrak((c?.data().count || 0) + 2, hari));
      }
    })();
    return () => {
      batal = true;
    };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  const simpan = async () => {
    const gu = toInt(gajiUji), gt = toInt(gajiTetap);
    if (!mulai || gu <= 0 || gt <= 0 || !nomor.trim() || !posisi.trim()) {
      notify("Lengkapi nomor, posisi, tanggal mulai, dan kedua gaji.", "warning");
      return;
    }
    setSibuk(true);
    try {
      const token = lama?.token || buatToken();
      const syarat: SyaratKontrak = { token, nomor: nomor.trim(), posisi: posisi.trim(), tanggalMulai: mulai, bulanUji, gajiUji: gu, gajiTetap: gt, nilai, dibuatAt: lama?.dibuatAt || Date.now() };
      const kadaluarsa = Timestamp.fromMillis(Date.now() + MASA_LINK_HARI * 864e5);
      if (lama) await updateDoc(refKontrak(token), { nama: sesi.nama, posisi: syarat.posisi, nomor: syarat.nomor, kadaluarsa });
      else await setDoc(refKontrak(token), { sesiId: sesi.id, nama: sesi.nama, posisi: syarat.posisi, nomor: syarat.nomor, terisi: {}, selesaiAt: null, kadaluarsa, dibuatAt: Date.now() });
      await updateDoc(doc(db, "rekrutmen_sessions", sesi.id), { kontrak: syarat });
      await cetak(sesi, syarat);
      notify("Kontrak tersimpan dan PDF diunduh.", "positive");
      onClose();
    } catch (e: any) {
      notify(e?.message || "Gagal menyiapkan kontrak.", "negative");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={lama ? "Ubah kontrak kerja" : "Siapkan kontrak kerja"}
      subtitle={sesi.nama}
      icon={<FileSignature />}
      iconColor="purple"
      size="md"
      footer={
        <Button variant="filled" size="lg" block icon={<Check />} loading={sibuk} onClick={simpan}>
          Simpan & cetak kontrak
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2.5">
          <TextField label="Nomor kontrak" value={nomor} onChange={(e) => setNomor(e.target.value)} />
          <SelectField label="Masa uji coba" value={String(bulanUji)} onChange={(e) => setBulanUji(Number(e.target.value))}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>{n} bulan</option>
            ))}
          </SelectField>
        </div>
        <TextField label="Posisi" value={posisi} onChange={(e) => setPosisi(e.target.value)} />
        <DateField label="Tanggal mulai kerja" value={mulai} onChange={setMulai} />
        <div className="grid grid-cols-2 gap-2.5">
          <TextField label="Gaji uji coba / bulan" inputMode="numeric" placeholder="Rp" value={gajiUji} onChange={(e) => setGajiUji(formatRibuanInput(e.target.value))} />
          <TextField label="Gaji setelah uji coba" inputMode="numeric" placeholder="Rp" value={gajiTetap} onChange={(e) => setGajiTetap(formatRibuanInput(e.target.value))} />
        </div>
        <div className="space-y-1.5">
          <FieldLabel>Diambil dari aturan aplikasi</FieldLabel>
          <ListGroup>
            <ListRow title="Periode gaji mulai" value={`Tanggal ${nilai.cutoff}`} />
            <ListRow title="Toleransi telat" value={`${nilai.toleransi} menit`} />
            <ListRow title="Denda telat" value={`${rp(nilai.dendaTelat)} / ${nilai.blok} mnt`} />
            <ListRow title="Tidak absen pulang" value={rp(nilai.dendaPulang)} />
            <ListRow title="Tunjangan kesejahteraan" value={`Maks ${nilai.ikuPersen}% gaji pokok`} />
            <ListRow title="Bagi hasil ongkir" value={`Pegawai ${nilai.persenPegawai}% · URBAN ${100 - nilai.persenPegawai}%`} />
          </ListGroup>
        </div>
      </div>
    </Sheet>
  );
}
