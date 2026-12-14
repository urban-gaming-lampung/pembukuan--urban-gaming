/**
 * R13 — Halaman publik unggah berkas pegawai baru (`?berkas=<token>`), dibuka dari link WA atau QR di kontrak.
 * Tanpa login; menulis hanya selama link terbuka (lihat firestore.rules `kontrak_kerja`). Berkas tidak bisa
 * dibaca kembali dari halaman ini — hanya owner / super admin.
 */
import React, { useEffect, useRef, useState } from "react";
import { getDoc, setDoc, updateDoc } from "firebase/firestore";
import { Camera, CheckCircle2, FileSignature, Lock, ShieldCheck } from "lucide-react";
import { Button, Card, FieldLabel, Footnote, IconBadge, ListGroup, Pill, Spinner, TextField, cx, notify } from "../ui";
import { rapikanWa, waValid } from "../lib/wa";
import { JENIS_BERKAS, fotoKeDataUrl, refBerkas, refKontrak, type DataPegawaiBaru, type JenisBerkas, type KontrakPublik } from "../lib/kontrakKerja";

type Tahap = "MEMUAT" | "TIDAK_ADA" | "TERKIRIM" | "FORM";
const SLOT = JENIS_BERKAS.filter((j) => j.olehPegawai);
const KOSONG: DataPegawaiBaru = { bank: "", rekening: "", atasNama: "", daruratNama: "", daruratHubungan: "", daruratWa: "" };

export default function BerkasPortal({ token }: { token: string }) {
  const [tahap, setTahap] = useState<Tahap>("MEMUAT");
  const [k, setK] = useState<KontrakPublik | null>(null);
  const [foto, setFoto] = useState<Partial<Record<JenisBerkas, string>>>({});
  const [sibuk, setSibuk] = useState<string | null>(null);
  const [data, setData] = useState<DataPegawaiBaru>(KOSONG);
  const inputRef = useRef<HTMLInputElement>(null);
  const pilih = useRef<JenisBerkas>("ktp");

  useEffect(() => {
    document.title = "Berkas Pegawai Baru — URBAN Gaming Lampung";
    (async () => {
      try {
        const snap = await getDoc(refKontrak(token));
        const d = snap.exists() ? (snap.data() as KontrakPublik) : null;
        if (!d) return setTahap("TIDAK_ADA");
        setK(d);
        const lewat = d.kadaluarsa && d.kadaluarsa.toMillis() < Date.now();
        setTahap(d.selesaiAt ? "TERKIRIM" : lewat ? "TIDAK_ADA" : "FORM");
      } catch {
        setTahap("TIDAK_ADA");
      }
    })();
  }, [token]);

  const terisi = (j: JenisBerkas) => Boolean(foto[j] || k?.terisi?.[j]);
  const onFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const jenis = pilih.current;
    setSibuk(jenis);
    try {
      const url = await fotoKeDataUrl(file);
      await setDoc(refBerkas(token, jenis), { data: url, at: Date.now(), oleh: "pegawai" });
      await updateDoc(refKontrak(token), { [`terisi.${jenis}`]: true, diubahAt: Date.now() });
      setFoto((f) => ({ ...f, [jenis]: url }));
    } catch (err: any) {
      notify(err?.message?.includes("permission") ? "Link sudah ditutup. Hubungi owner URBAN." : err?.message || "Gagal mengunggah. Coba lagi.", "negative");
    } finally {
      setSibuk(null);
    }
  };

  const ubah = (kunci: keyof DataPegawaiBaru) => (e: React.ChangeEvent<HTMLInputElement>) => setData((d) => ({ ...d, [kunci]: e.target.value }));
  const kurang = [
    ...SLOT.filter((j) => j.wajib && !terisi(j.id)).map((j) => j.label.replace("Foto ", "")),
    ...(!data.bank.trim() || !data.rekening.trim() || !data.atasNama.trim() ? ["rekening"] : []),
    ...(!data.daruratNama.trim() || !data.daruratHubungan.trim() || !waValid(data.daruratWa) ? ["kontak darurat"] : []),
  ];

  const kirim = async () => {
    if (kurang.length) return notify(`Lengkapi dulu: ${kurang.join(", ")}.`, "warning");
    setSibuk("kirim");
    try {
      const bersih = { ...data, daruratWa: rapikanWa(data.daruratWa) } as Record<string, string>;
      Object.keys(bersih).forEach((x) => (bersih[x] = bersih[x].trim().slice(0, 80)));
      await setDoc(refBerkas(token, "data"), { ...bersih, at: Date.now(), oleh: "pegawai" });
      await updateDoc(refKontrak(token), { "terisi.data": true, selesaiAt: Date.now(), diubahAt: Date.now() });
      setTahap("TERKIRIM");
    } catch {
      notify("Gagal mengirim. Periksa internet lalu coba lagi.", "negative");
    } finally {
      setSibuk(null);
    }
  };

  const wadah = "min-h-[100dvh] apple-canvas text-label flex flex-col items-center px-4 py-6 sm:py-10 pb-[max(28px,env(safe-area-inset-bottom))]";
  const kaki = <Footnote className="text-center">URBAN Gaming Lampung · Berkas hanya bisa dilihat owner dan tidak ditahan sebagai jaminan.</Footnote>;

  if (tahap === "MEMUAT")
    return (
      <div className={cx(wadah, "justify-center")}>
        <Spinner size="lg" />
      </div>
    );

  if (tahap !== "FORM")
    return (
      <div className={cx(wadah, "justify-center")}>
        <div className="w-full max-w-[520px] space-y-4">
          <Card variant="hero" accent={tahap === "TERKIRIM" ? "green" : "red"}>
            <div className="flex flex-col items-center py-3 text-center">
              <IconBadge color={tahap === "TERKIRIM" ? "green" : "red"} variant="tinted" className="mb-4 h-14 w-14 rounded-card [&>svg]:h-7 [&>svg]:w-7">
                {tahap === "TERKIRIM" ? <CheckCircle2 /> : <Lock />}
              </IconBadge>
              <h1 className="text-title2 font-bold text-label">{tahap === "TERKIRIM" ? "Berkas terkirim" : "Link tidak berlaku"}</h1>
              <p className="mt-2 text-subhead leading-relaxed text-label-2">
                {tahap === "TERKIRIM"
                  ? `Terima kasih${k?.nama ? `, ${k.nama}` : ""}. Berkas untuk kontrak ${k?.nomor || ""} sudah diterima owner URBAN.`
                  : "Link berkas salah, sudah kedaluwarsa, atau sudah ditutup. Minta link baru ke owner URBAN."}
              </p>
            </div>
          </Card>
          {kaki}
        </div>
      </div>
    );

  return (
    <div className={wadah}>
      <div className="w-full max-w-[520px] space-y-5">
        <div className="flex items-center gap-3">
          <IconBadge color="purple" variant="solid" className="h-12 w-12 rounded-card [&>svg]:h-6 [&>svg]:w-6">
            <FileSignature />
          </IconBadge>
          <div className="min-w-0">
            <h1 className="text-title2 font-bold text-label">Berkas pegawai baru</h1>
            <p className="truncate text-footnote text-label-2">{k?.nama} · {k?.posisi} · {k?.nomor}</p>
          </div>
        </div>

        <div className="space-y-1.5">
          <FieldLabel>Foto dokumen</FieldLabel>
          <ListGroup>
            {SLOT.map((j) => {
              const ada = terisi(j.id);
              return (
                <div key={j.id} className="flex items-center gap-3 border-b border-sep px-4 py-3 last:border-b-0">
                  {foto[j.id] ? (
                    <img src={foto[j.id]} alt="" className="h-11 w-16 shrink-0 rounded-md object-cover" />
                  ) : (
                    <div className="flex h-11 w-16 shrink-0 items-center justify-center rounded-md bg-fill text-label-3"><Camera className="h-5 w-5" /></div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-subhead font-medium text-label">{j.label}</p>
                    <p className="text-caption text-label-2">{j.wajib ? "Wajib" : "Bila ada"}</p>
                  </div>
                  {ada && <Pill tone="positive">Terunggah</Pill>}
                  <Button
                    variant={ada ? "gray" : "tinted"}
                    size="sm"
                    loading={sibuk === j.id}
                    onClick={() => {
                      pilih.current = j.id;
                      inputRef.current?.click();
                    }}
                  >
                    {ada ? "Ganti" : "Foto"}
                  </Button>
                </div>
              );
            })}
          </ListGroup>
          <input ref={inputRef} type="file" accept="image/*" className="sr-only" onChange={onFile} />
          <p className="px-1 text-caption text-label-2">Foto tegak lurus, semua tulisan terbaca, tidak silau.</p>
        </div>

        <div className="space-y-2.5">
          <FieldLabel>Rekening untuk gaji</FieldLabel>
          <div className="grid grid-cols-2 gap-2.5">
            <TextField label="Bank / e-wallet" placeholder="BRI, BCA, DANA…" value={data.bank} onChange={ubah("bank")} />
            <TextField label="Nomor rekening" inputMode="numeric" value={data.rekening} onChange={ubah("rekening")} />
          </div>
          <TextField label="Atas nama" value={data.atasNama} onChange={ubah("atasNama")} />
        </div>

        <div className="space-y-2.5">
          <FieldLabel>Kontak darurat</FieldLabel>
          <div className="grid grid-cols-2 gap-2.5">
            <TextField label="Nama" value={data.daruratNama} onChange={ubah("daruratNama")} />
            <TextField label="Hubungan" placeholder="Ibu, kakak…" value={data.daruratHubungan} onChange={ubah("daruratHubungan")} />
          </div>
          <TextField label="No. WhatsApp" inputMode="tel" placeholder="08…" value={data.daruratWa} onChange={ubah("daruratWa")} />
        </div>

        <div className="space-y-2">
          <Button variant="filled" size="lg" block icon={<ShieldCheck />} loading={sibuk === "kirim"} disabled={Boolean(sibuk && sibuk !== "kirim")} onClick={kirim}>
            Kirim berkas
          </Button>
          <p className="text-center text-caption text-label-2">
            {kurang.length ? `Belum lengkap: ${kurang.join(", ")}.` : "Setelah dikirim, link ini otomatis ditutup."}
          </p>
        </div>
        {kaki}
      </div>
    </div>
  );
}
