import React, { useEffect, useMemo, useState } from "react";
import { Button, DateField, Footnote, ListGroup, Notice, PickerRow, SectionHeader, konfirmasi, notify } from "../../ui";
import { tanggalHariKerja } from "../../lib/dateLocal";
import { configSiap, daftarOrang, jamKerjaRentang, namaDariEmail, seninDari, tambahHari, type ConfigJadwal } from "../../lib/jadwalShift";
import { rilisJadwal, simpanConfigJadwal, useJadwalShift, usePegawaiAktif } from "../../hooks/useJadwalShift";

/**
 * Pengaturan › Jadwal kerja (owner / super admin).
 * 2 orang = format lama (bawaan). 3 orang = jadwal Full/Pagi/Sore bergilir — sebelum dirilis
 * hanya berdampak ke akun owner & super admin; tombol Rilis (sekali pakai) membukanya untuk semua admin.
 */
type Draf = { format: "2" | "3"; sore: string; g0: string; g1: string; mulai: string; nama: Record<string, string> };

const drafDari = (c: ConfigJadwal): Draf => ({
  format: c.format === "3" ? "3" : "2",
  sore: c.sore?.email || "",
  g0: c.gilir?.[0]?.email || "",
  g1: c.gilir?.[1]?.email || "",
  mulai: c.mulai || tanggalHariKerja(),
  nama: Object.fromEntries([c.sore, ...(c.gilir || [])].filter(Boolean).map((p) => [p!.email, p!.nama])),
});

const Baris: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-sep px-4 py-2 last:border-b-0 desk:min-h-[36px] desk:px-3 desk:py-1.5">
    <div className="min-w-0 text-callout text-label">{label}</div>
    <div className="shrink-0">{children}</div>
  </div>
);

export default function PengaturanFormatKerja({ email }: { email?: string | null }) {
  const { config, siap } = useJadwalShift(true);
  const pegawai = usePegawaiAktif(true);
  const [draf, setDraf] = useState<Draf>(() => drafDari(config));
  const [sibuk, setSibuk] = useState(false);
  const [sibukRilis, setSibukRilis] = useState(false);
  const sudahRilis = config.rilis === true;
  const bisaRilis = siap && !sudahRilis && config.format === "3" && configSiap(config);
  const rilis = async () => {
    const ok = await konfirmasi(
      "Semua akun admin akan memakai jadwal kerja 3 orang: kalender di Pembukuan, shift absen otomatis sesuai jadwal, tukar shift & libur, notifikasi tukar, pilihan penjemput sesuai jadwal, dan tur fitur kalender. Tombol rilis hanya bisa dipakai sekali.",
      { judul: "Rilis ke semua admin?", ya: "Rilis sekarang", batal: "Nanti" }
    );
    if (!ok) return;
    setSibukRilis(true);
    try {
      await rilisJadwal(email || "");
      notify("Jadwal kerja 3 orang dirilis ke semua admin.", "positive");
    } catch (e: any) {
      notify(e?.message || "Gagal merilis.", "negative");
    } finally {
      setSibukRilis(false);
    }
  };
  useEffect(() => {
    if (siap) setDraf(drafDari(config));
  }, [siap, config]);

  const awal = useMemo(() => JSON.stringify(drafDari(config)), [config]);
  const berubah = JSON.stringify(draf) !== awal;
  const set = (p: Partial<Draf>) => setDraf((d) => ({ ...d, ...p }));
  const namaOf = (em: string) => draf.nama[em] || pegawai.find((p) => p.email === em)?.nama || namaDariEmail(em);

  const opsiAkun = [{ key: "", label: "Pilih akun" }, ...pegawai.map((p) => ({ key: p.email, label: p.nama, desc: p.email }))];
  const dipilih = [draf.sore, draf.g0, draf.g1];
  const unik = new Set(dipilih.filter(Boolean)).size === 3;
  const lengkap = draf.format === "2" || (unik && !!draf.mulai);

  const calon: ConfigJadwal = useMemo(
    () => ({
      format: "3",
      sore: draf.sore ? { email: draf.sore, nama: namaOf(draf.sore) } : null,
      gilir: [draf.g0, draf.g1].map((em) => ({ email: em, nama: em ? namaOf(em) : "" })),
      mulai: draf.mulai,
    }),
    [draf, pegawai] // eslint-disable-line react-hooks/exhaustive-deps
  );

  // Perkiraan jam kerja rata-rata per minggu (4 minggu sejak siklus mulai)
  const perkiraan = useMemo(() => {
    if (draf.format !== "3" || !configSiap(calon)) return [];
    const dari = seninDari(tambahHari(draf.mulai, 7));
    const sampai = tambahHari(dari, 27);
    return daftarOrang(calon).map((o) => ({ ...o, rata: Math.round(jamKerjaRentang(calon, o.email, dari, sampai).jam / 4) }));
  }, [calon, draf.format, draf.mulai]);

  const simpan = async () => {
    if (!lengkap) return;
    setSibuk(true);
    try {
      const data: ConfigJadwal =
        draf.format === "2"
          ? { ...config, format: "2" }
          : { format: "3", sore: { email: draf.sore, nama: namaOf(draf.sore) }, gilir: [draf.g0, draf.g1].map((em) => ({ email: em, nama: namaOf(em) })), mulai: draf.mulai };
      await simpanConfigJadwal(data, email || "");
      notify(draf.format === "3" ? (sudahRilis ? "Jadwal kerja 3 orang disimpan." : "Format 3 orang (beta) aktif di akun owner & super admin.") : "Format kerja kembali ke 2 orang.", "positive");
    } catch (e: any) {
      notify(e?.message || "Gagal menyimpan format kerja.", "negative");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="mb-5">
      <SectionHeader title="Format kerja" className="pt-0" />
      <ListGroup>
        <PickerRow<"2" | "3">
          title="Format kerja"
          value={draf.format}
          onChange={(v) => set({ format: v })}
          options={[
            { key: "2", label: "2 orang", desc: "Bawaan · Pagi 10–20, Sore 15–24" },
            { key: "3", label: sudahRilis ? "3 orang" : "3 orang (beta)", desc: "Full, Pagi, Sore bergilir + tukar shift/libur" },
          ]}
        />
      </ListGroup>
      <Footnote className="mt-1.5">
        {draf.format === "3"
          ? sudahRilis
            ? "Dipakai semua akun: kalender jadwal di Pembukuan dan shift Full / Pagi / Sore."
            : "Beta hanya berdampak ke akun owner & super admin: kalender jadwal di Pembukuan dan pilihan shift Full / Pagi / Sore. Akun admin tetap format 2 orang sampai dirilis."
          : "Format yang dipakai semua akun saat ini."}
      </Footnote>

      {draf.format === "3" && (
        <>
          {pegawai.length < 3 && <Notice tone="warning" className="mt-3">Butuh 3 akun pegawai aktif (bukan owner / super admin). Baru ada {pegawai.length}.</Notice>}

          <SectionHeader title="Susunan 3 orang" className="pt-4" />
          <ListGroup>
            <PickerRow<string> title="Sore tetap" value={draf.sore} onChange={(v) => set({ sore: v })} options={opsiAkun} />
            <PickerRow<string> title="Bergiliran 1" value={draf.g0} onChange={(v) => set({ g0: v })} options={opsiAkun} />
            <PickerRow<string> title="Bergiliran 2" value={draf.g1} onChange={(v) => set({ g1: v })} options={opsiAkun} />
            <Baris label="Mulai siklus">
              <div className="w-[150px]">
                <DateField value={draf.mulai} onChange={(v) => set({ mulai: v })} ariaLabel="Tanggal mulai siklus" />
              </div>
            </Baris>
          </ListGroup>
          <Footnote className="mt-1.5">
            Sore tetap: 15.00–24.00, libur 1× seminggu (di hari kedua orang bergiliran masuk, Senin–Jumat). Bergiliran: kerja 2 hari, libur 1 hari — Bergiliran 1 libur di tanggal mulai siklus.
          </Footnote>
          {!unik && dipilih.some(Boolean) && <Notice tone="warning" className="mt-2">Pilih 3 akun yang berbeda.</Notice>}

          {unik && (
            <>
              <SectionHeader title="Nama di jadwal" className="pt-4" />
              <ListGroup>
                {dipilih.map((em) => (
                  <Baris key={em} label={em}>
                    <input
                      value={namaOf(em)}
                      onChange={(e) => set({ nama: { ...draf.nama, [em]: e.target.value } })}
                      aria-label={`Nama tampil ${em}`}
                      className="w-28 bg-transparent text-right text-[16px] text-label-2 placeholder:text-label-3 focus:text-label focus:outline-none desk:text-callout"
                      placeholder="Nama"
                      maxLength={16}
                    />
                  </Baris>
                ))}
              </ListGroup>
            </>
          )}

          {perkiraan.length > 0 && (
            <>
              <SectionHeader title="Perkiraan jam kerja" className="pt-4" />
              <ListGroup>
                {perkiraan.map((o) => (
                  <Baris key={o.email} label={o.nama}>
                    <span className="text-callout tabular-nums text-label-2">±{o.rata} jam / minggu</span>
                  </Baris>
                ))}
              </ListGroup>
              <Footnote className="mt-1.5">Rata-rata 4 minggu, sebelum ada tukar shift / libur.</Footnote>
            </>
          )}
        </>
      )}

      <div className="mt-3 space-y-1 px-4 desk:flex desk:flex-row-reverse desk:gap-2 desk:space-y-0 desk:px-0">
        <Button variant="filled" size="lg" block disabled={!berubah || !lengkap} loading={sibuk} onClick={simpan}>
          Simpan
        </Button>
        {berubah && (
          <Button variant="plain" size="lg" block onClick={() => setDraf(drafDari(config))}>
            Batal
          </Button>
        )}
      </div>

      {/* Rilis ke semua admin — sekali pakai, hilang setelah dirilis */}
      {bisaRilis && (
        <>
          <SectionHeader title="Rilis" className="pt-6" />
          <div className="px-4 desk:px-0">
            <Button variant="gray" size="lg" block loading={sibukRilis} disabled={berubah} onClick={rilis}>
              Rilis ke semua admin
            </Button>
          </div>
          <Footnote className="mt-1.5">
            {berubah ? "Simpan perubahan dulu sebelum merilis." : "Setelah dirilis, semua admin memakai jadwal ini dan mendapat tur fitur kalender. Tombol ini hanya sekali pakai."}
          </Footnote>
        </>
      )}
      {sudahRilis && config.format === "3" && (
        <Footnote className="mt-4">
          Dirilis ke semua admin{config.rilisAt ? ` ${new Date(config.rilisAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}` : ""}.
        </Footnote>
      )}
    </div>
  );
}
