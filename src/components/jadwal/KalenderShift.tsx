import React, { useEffect, useMemo, useState } from "react";
import { ArrowLeftRight, ChevronLeft, ChevronRight } from "lucide-react";
import { AKSEN_TILE, Button, IconButton, ListGroup, Notice, Pill, Sheet, cx, kartu, konfirmasi, notify, tile } from "../../ui";
import { dariYmd, tanggalHariKerja, toLocalYmd } from "../../lib/dateLocal";
import {
  INFO_SHIFT,
  KUOTA_TUKAR_PER_BULAN,
  bulanDari,
  cakupanHari,
  calonTanggalBalas,
  calonTukarLibur,
  calonTukarShift,
  configSiap,
  daftarOrang,
  jadwalHari,
  jamKerjaRentang,
  jamTeks,
  seninDari,
  sisaKuota,
  tambahHari,
  teksTukar,
  type BarisJadwal,
  type ConfigJadwal,
  type JenisTukar,
  type KodeShift,
  type TukarShift,
} from "../../lib/jadwalShift";
import { ajukanTukar, jawabTukar } from "../../hooks/useJadwalShift";

/**
 * Kalender shift 3 orang (beta) — kartu ringkas di atas Input Pembukuan.
 * Strip 1 minggu (ketuk tanggal = detail), jadwal hari ini, lembar bulan, tukar shift & tukar libur.
 */

const HARI = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const fmt = (ymd: string, o: Intl.DateTimeFormatOptions) => {
  const d = dariYmd(ymd);
  return d ? d.toLocaleDateString("id-ID", o) : ymd;
};
const fmtPendek = (ymd: string) => fmt(ymd, { weekday: "short", day: "numeric", month: "short" });
const fmtPanjang = (ymd: string) => fmt(ymd, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtBulan = (ymd: string) => fmt(ymd, { month: "long", year: "numeric" });
const fmtBulanPendek = (ymd: string) => fmt(ymd, { month: "short", year: "numeric" });

const LABEL_CAKUPAN = ["Kosong", "Sendirian", "Berdua", "Bertiga"];
const TEKS_CAKUPAN = ["text-negative", "text-warning", "text-positive", "text-tint"];
const LATAR_CAKUPAN = ["bg-negative", "bg-warning", "bg-positive", "bg-tint"];
const LABEL_STATUS: Record<TukarShift["status"], string> = { MENUNGGU: "Menunggu", DISETUJUI: "Disetujui", DITOLAK: "Ditolak", DIBATALKAN: "Dibatalkan" };
const NADA_STATUS = { MENUNGGU: "warning", DISETUJUI: "positive", DITOLAK: "negative", DIBATALKAN: "neutral" } as const;

/** Hari kerja sekarang (berganti pukul 06.00), diperbarui tiap menit. */
function useHariIni() {
  const [h, setH] = useState(tanggalHariKerja());
  useEffect(() => {
    const t = window.setInterval(() => setH(tanggalHariKerja()), 60000);
    return () => window.clearInterval(t);
  }, []);
  return h;
}

/** Tiga garis kecil warna shift (urut orang di jadwal). */
const GarisShift: React.FC<{ baris: BarisJadwal[] | null }> = ({ baris }) => (
  <span className="flex h-1 items-center gap-0.5" aria-hidden>
    {baris?.map((b) => (
      <span
        key={b.email}
        className={cx("h-1 w-1.5 rounded-full", b.shift === "LIBUR" && "bg-fill")}
        style={b.shift === "LIBUR" ? undefined : { background: AKSEN_TILE[INFO_SHIFT[b.shift].warna].bar }}
      />
    ))}
  </span>
);

const LabelShift: React.FC<{ shift: KodeShift; className?: string }> = ({ shift, className }) => (
  <span className={cx("font-semibold", AKSEN_TILE[INFO_SHIFT[shift].warna].iconText, className)}>{INFO_SHIFT[shift].label}</span>
);

const Chip: React.FC<{ aktif: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }> = ({ aktif, disabled, onClick, children }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    aria-pressed={aktif}
    className={cx(
      "hit-44 inline-flex h-8 items-center gap-1 rounded-full px-3 text-footnote font-semibold transition-colors disabled:opacity-40",
      aktif ? "bg-tint text-white" : "bg-fill text-label hover:brightness-95"
    )}
  >
    {children}
  </button>
);

const LabelBagian: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="px-1 pb-1.5 text-footnote font-semibold uppercase tracking-[0.06em] text-label-2">{children}</div>
);

// =====================================================================
// Kartu ringkas di Pembukuan
// =====================================================================
export default function KalenderShift({ config, tukar, email, pengurus }: { config: ConfigJadwal; tukar: TukarShift[]; email: string; pengurus: boolean }) {
  const hariIni = useHariIni();
  const [senin, setSenin] = useState(() => seninDari(tanggalHariKerja()));
  const [buka, setBuka] = useState<string | null>(null);
  const [bulanBuka, setBulanBuka] = useState(false);
  const saya = email.toLowerCase().trim();

  useEffect(() => setSenin(seninDari(hariIni)), [hariIni]);

  const siap = configSiap(config);
  const minggu = useMemo(() => Array.from({ length: 7 }, (_, i) => tambahHari(senin, i)), [senin]);
  const barisMinggu = useMemo(() => minggu.map((h) => (siap ? jadwalHari(config, h, tukar) : null)), [minggu, config, tukar, siap]);
  const barisHariIni = useMemo(() => (siap ? jadwalHari(config, hariIni, tukar) : null), [config, tukar, hariIni, siap]);
  const menunggu = useMemo(
    () => tukar.filter((t) => t.status === "MENUNGGU" && (t.tanggal >= hariIni || (t.tanggalBalas || "") >= hariIni)).sort((a, b) => a.tanggal.localeCompare(b.tanggal)),
    [tukar, hariIni]
  );
  const adaMenunggu = (h: string) => menunggu.some((t) => t.tanggal === h || t.tanggalBalas === h);

  if (!siap) {
    return (
      <section className={cx(kartu, "px-4 py-3")} aria-label="Jadwal kerja">
        <div className="flex items-center gap-2">
          <span className="text-footnote font-semibold text-label">Jadwal kerja</span>
          <Pill tone="tint">Beta</Pill>
        </div>
        <p className="mt-1 text-caption text-label-2">Susunan 3 orang belum lengkap. Atur di Pengaturan › Absensi & denda › Format kerja.</p>
      </section>
    );
  }

  return (
    <section className={cx(kartu, "px-2.5 pb-2.5 pt-2")} aria-label="Jadwal kerja">
      {/* Kepala: judul · bulan · navigasi minggu */}
      <div className="flex items-center gap-1.5 pl-1.5">
        <span className="text-footnote font-semibold text-label">Jadwal kerja</span>
        <Pill tone="tint">Beta</Pill>
        <div className="ml-auto flex items-center">
          <IconButton size="sm" variant="plain" label="Minggu sebelumnya" onClick={() => setSenin(tambahHari(senin, -7))}>
            <ChevronLeft />
          </IconButton>
          <button
            type="button"
            onClick={() => setBulanBuka(true)}
            className="hit-44 rounded-full px-2 py-1 text-footnote font-semibold capitalize text-tint transition-colors hover:bg-fill/60"
            aria-label={`Buka kalender ${fmtBulan(minggu[3])}`}
          >
            {fmtBulanPendek(minggu[3])}
          </button>
          <IconButton size="sm" variant="plain" label="Minggu berikutnya" onClick={() => setSenin(tambahHari(senin, 7))}>
            <ChevronRight />
          </IconButton>
        </div>
      </div>

      {/* Strip minggu */}
      <div className="mt-0.5 grid grid-cols-7">
        {minggu.map((h, i) => {
          const b = barisMinggu[i];
          const ini = h === hariIni;
          return (
            <button
              key={h}
              type="button"
              onClick={() => setBuka(h)}
              aria-label={`${fmtPanjang(h)}${b ? ": " + b.map((x) => `${x.nama} ${INFO_SHIFT[x.shift].label}`).join(", ") : ""}`}
              className="relative flex min-h-[54px] flex-col items-center justify-center gap-1 rounded-tile transition-colors hover:bg-fill/60 active:bg-fill"
            >
              <span className={cx("text-caption2", ini ? "font-semibold text-tint" : "text-label-3")}>{HARI[i]}</span>
              <span className={cx("flex h-7 w-7 items-center justify-center rounded-full text-subhead tabular-nums", ini ? "bg-tint font-semibold text-white" : b ? "text-label" : "text-label-3")}>
                {dariYmd(h)?.getDate()}
              </span>
              <GarisShift baris={b} />
              {adaMenunggu(h) && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />}
            </button>
          );
        })}
      </div>

      {/* Hari ini */}
      {barisHariIni ? (
        <div className="mt-1.5 grid grid-cols-3 gap-1">
          {barisHariIni.map((b) => (
            <button key={b.email} type="button" onClick={() => setBuka(hariIni)} className={cx(tile, "min-w-0 px-2.5 py-1.5 text-left transition-colors active:bg-fill")}>
              <div className="truncate text-caption2 text-label-2">
                {b.nama}
                {b.email === saya ? " · kamu" : ""}
              </div>
              <div className="flex items-baseline gap-1 truncate text-footnote">
                <LabelShift shift={b.shift} />
                {b.shift !== "LIBUR" && (
                  <span className="text-caption2 tabular-nums text-label-3">
                    {INFO_SHIFT[b.shift].mulai}–{INFO_SHIFT[b.shift].selesai}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <p className="mt-1 px-1.5 text-caption text-label-2">Jadwal mulai {fmtPendek(config.mulai || hariIni)}.</p>
      )}

      {menunggu.length > 0 && (
        <button
          type="button"
          onClick={() => setBuka(menunggu[0].tanggal)}
          className="mt-1.5 flex w-full items-center gap-1.5 rounded-full px-2 py-1 text-caption font-semibold text-warning transition-colors hover:bg-fill/60"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
          {menunggu.length} permintaan tukar menunggu persetujuan
          <ChevronRight className="ml-auto h-3.5 w-3.5 text-label-3" aria-hidden />
        </button>
      )}

      <BulanSheet open={bulanBuka} onClose={() => setBulanBuka(false)} config={config} tukar={tukar} hariIni={hariIni} awal={minggu[3]} onPilih={setBuka} adaMenunggu={adaMenunggu} />
      <DetailTanggal ymd={buka} onClose={() => setBuka(null)} onPindah={setBuka} config={config} tukar={tukar} hariIni={hariIni} saya={saya} pengurus={pengurus} />
    </section>
  );
}

// =====================================================================
// Lembar bulan
// =====================================================================
function BulanSheet({
  open,
  onClose,
  config,
  tukar,
  hariIni,
  awal,
  onPilih,
  adaMenunggu,
}: {
  open: boolean;
  onClose: () => void;
  config: ConfigJadwal;
  tukar: TukarShift[];
  hariIni: string;
  awal: string;
  onPilih: (ymd: string) => void;
  adaMenunggu: (ymd: string) => boolean;
}) {
  const [bulan, setBulan] = useState(() => `${bulanDari(awal)}-01`);
  useEffect(() => {
    if (open) setBulan(`${bulanDari(awal)}-01`);
  }, [open, awal]);
  const d = dariYmd(bulan) || new Date();
  const akhir = toLocalYmd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const mulaiGrid = seninDari(bulan);
  const sel = useMemo(() => {
    const out: string[] = [];
    for (let h = mulaiGrid; h <= akhir || out.length % 7 !== 0; h = tambahHari(h, 1)) out.push(h);
    return out;
  }, [mulaiGrid, akhir]);
  const orang = useMemo(() => (configSiap(config) ? daftarOrang(config) : []), [config]);
  const dari = config.mulai && config.mulai > bulan ? config.mulai : bulan;
  const jam = useMemo(() => orang.map((o) => ({ ...o, ...jamKerjaRentang(config, o.email, dari, akhir, tukar) })), [orang, config, tukar, dari, akhir]);
  const geser = (n: number) => setBulan(toLocalYmd(new Date(d.getFullYear(), d.getMonth() + n, 1)));

  return (
    <Sheet open={open} onClose={onClose} title="Jadwal kerja" subtitle="Format 3 orang · beta" size="md" zClassName="z-[255]">
      <div className="space-y-4">
        <div className={cx(kartu, "px-2.5 pb-2.5 pt-2")}>
          <div className="flex items-center justify-between px-1">
            <IconButton size="sm" variant="plain" label="Bulan sebelumnya" onClick={() => geser(-1)}>
              <ChevronLeft />
            </IconButton>
            <span className="text-headline capitalize text-label">{fmtBulan(bulan)}</span>
            <IconButton size="sm" variant="plain" label="Bulan berikutnya" onClick={() => geser(1)}>
              <ChevronRight />
            </IconButton>
          </div>
          <div className="mt-1 grid grid-cols-7">
            {HARI.map((h) => (
              <div key={h} className="py-1 text-center text-caption2 text-label-3">
                {h}
              </div>
            ))}
            {sel.map((h) => {
              const diBulan = h >= bulan && h <= akhir;
              const b = diBulan ? jadwalHari(config, h, tukar) : null;
              const ini = h === hariIni;
              return (
                <button
                  key={h}
                  type="button"
                  disabled={!diBulan}
                  onClick={() => onPilih(h)}
                  className={cx("relative flex min-h-[52px] flex-col items-center justify-center gap-1 rounded-tile transition-colors hover:bg-fill/60 active:bg-fill disabled:pointer-events-none", !diBulan && "opacity-0")}
                  aria-label={fmtPanjang(h)}
                >
                  <span className={cx("flex h-7 w-7 items-center justify-center rounded-full text-subhead tabular-nums", ini ? "bg-tint font-semibold text-white" : b ? "text-label" : "text-label-3")}>
                    {dariYmd(h)?.getDate()}
                  </span>
                  <GarisShift baris={b} />
                  {diBulan && adaMenunggu(h) && <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>

        {/* Keterangan */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-1 text-caption text-label-2">
          {(["FULL", "PAGI", "SORE"] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className="h-1 w-3 rounded-full" style={{ background: AKSEN_TILE[INFO_SHIFT[k].warna].bar }} aria-hidden />
              {INFO_SHIFT[k].label} {INFO_SHIFT[k].jam}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1 w-3 rounded-full bg-fill" aria-hidden />
            Libur
          </span>
        </div>
        <p className="px-1 text-caption text-label-2">Urutan garis: {orang.map((o) => o.nama).join(" · ")}.</p>

        <div>
          <LabelBagian>Jam kerja {fmtBulan(bulan)}</LabelBagian>
          <ListGroup>
            {jam.map((o) => (
              <div key={o.email} className="flex min-h-[48px] items-center gap-3 border-b border-sep px-4 py-2 last:border-b-0">
                <div className="min-w-0 flex-1">
                  <div className="truncate text-callout text-label">{o.nama}</div>
                  <div className="text-caption text-label-2">
                    {o.hariKerja} hari kerja · {o.libur} libur{o.peran === "sore" ? " · sore tetap" : ""}
                  </div>
                </div>
                <div className="text-callout font-semibold tabular-nums text-label">{o.jam} jam</div>
              </div>
            ))}
          </ListGroup>
        </div>
      </div>
    </Sheet>
  );
}

// =====================================================================
// Detail tanggal + tukar shift / libur
// =====================================================================
type Mode = "lihat" | JenisTukar;

function DetailTanggal({
  ymd,
  onClose,
  onPindah,
  config,
  tukar,
  hariIni,
  saya,
  pengurus,
}: {
  ymd: string | null;
  onClose: () => void;
  onPindah: (ymd: string) => void;
  config: ConfigJadwal;
  tukar: TukarShift[];
  hariIni: string;
  saya: string;
  pengurus: boolean;
}) {
  const [mode, setMode] = useState<Mode>("lihat");
  const [tgl, setTgl] = useState(ymd || hariIni);
  useEffect(() => {
    if (ymd) {
      setTgl(ymd);
      setMode("lihat");
    }
  }, [ymd]);

  const baris = useMemo(() => jadwalHari(config, tgl, tukar), [config, tgl, tukar]);
  const namaDari = (em: string) => baris?.find((b) => b.email === em)?.nama || em.split("@")[0];
  const terkait = useMemo(
    () => tukar.filter((t) => (t.tanggal === tgl || t.tanggalBalas === tgl) && (t.status === "MENUNGGU" || t.status === "DISETUJUI")).sort((a, b) => b.dibuatAt - a.dibuatAt),
    [tukar, tgl]
  );
  const lampau = tgl < hariIni;
  const seg = baris ? cakupanHari(baris) : [];
  const pindah = (n: number) => {
    const h = tambahHari(tgl, n);
    setTgl(h);
    setMode("lihat");
    onPindah(h);
  };

  return (
    <Sheet
      open={!!ymd}
      onClose={onClose}
      title={mode === "lihat" ? fmtPanjang(tgl) : mode === "SHIFT" ? "Tukar shift" : "Tukar libur"}
      subtitle={mode === "lihat" ? (tgl === hariIni ? "Hari ini · jadwal kerja" : "Jadwal kerja") : fmtPanjang(tgl)}
      size="sm"
      zClassName="z-[262]"
      headerLeft={
        mode !== "lihat" ? (
          <IconButton size="sm" variant="plain" label="Kembali" onClick={() => setMode("lihat")}>
            <ChevronLeft />
          </IconButton>
        ) : undefined
      }
    >
      {!baris ? (
        <Notice tone="info">Belum ada jadwal di tanggal ini (siklus mulai {fmtPendek(config.mulai || hariIni)}).</Notice>
      ) : mode === "lihat" ? (
        <div className="space-y-4">
          {/* Navigasi hari */}
          <div className="flex items-center justify-between">
            <Button variant="plain" size="sm" icon={<ChevronLeft />} onClick={() => pindah(-1)}>
              {fmtPendek(tambahHari(tgl, -1))}
            </Button>
            <Button variant="plain" size="sm" onClick={() => pindah(1)}>
              {fmtPendek(tambahHari(tgl, 1))}
              <ChevronRight />
            </Button>
          </div>

          {/* Orang & shift */}
          <ListGroup>
            {baris.map((b) => {
              const w = AKSEN_TILE[INFO_SHIFT[b.shift].warna];
              return (
                <div key={b.email} className="flex min-h-[56px] items-center gap-3 border-b border-sep px-4 py-2.5 last:border-b-0">
                  <span className={cx("flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-subhead font-semibold", w.iconBg, w.iconText)} aria-hidden>
                    {b.nama.charAt(0)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-callout text-label">
                      {b.nama}
                      {b.email === saya ? <span className="text-label-3"> · kamu</span> : null}
                    </div>
                    <div className="truncate text-caption text-label-2">
                      {b.shift === "LIBUR" ? "Libur" : `${INFO_SHIFT[b.shift].jam} · ${INFO_SHIFT[b.shift].jamKerja} jam`}
                      {b.tukar ? ` · hasil tukar ${b.tukar.jenis === "SHIFT" ? "shift" : "libur"}` : ""}
                    </div>
                  </div>
                  <Pill color={INFO_SHIFT[b.shift].warna}>{INFO_SHIFT[b.shift].label}</Pill>
                </div>
              );
            })}
          </ListGroup>

          {/* Cakupan jaga toko */}
          <div>
            <LabelBagian>Jaga toko</LabelBagian>
            <div className={cx(kartu, "px-4 py-3")}>
              <div
                className="flex h-2 gap-0.5 overflow-hidden rounded-full"
                role="img"
                aria-label={seg.map((s) => `${jamTeks(s.dari)}–${jamTeks(s.sampai)} ${LABEL_CAKUPAN[Math.min(3, s.jumlah)].toLowerCase()}`).join(", ")}
              >
                {seg.map((s) => (
                  <span key={s.dari} className={cx("h-full", LATAR_CAKUPAN[Math.min(3, s.jumlah)])} style={{ flexGrow: s.sampai - s.dari }} />
                ))}
              </div>
              <div className="mt-1 flex justify-between text-caption2 tabular-nums text-label-3">
                <span>10.00</span>
                <span>17.00</span>
                <span>24.00</span>
              </div>
              <div className="mt-2 space-y-0.5">
                {seg.map((s) => {
                  const n = Math.min(3, s.jumlah);
                  return (
                    <div key={s.dari} className="flex items-center justify-between text-footnote">
                      <span className="tabular-nums text-label-2">
                        {jamTeks(s.dari)}–{jamTeks(s.sampai)}
                      </span>
                      <span className={cx("font-semibold", TEKS_CAKUPAN[n])}>{LABEL_CAKUPAN[n]}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Permintaan tukar di tanggal ini */}
          {terkait.length > 0 && (
            <div>
              <LabelBagian>Tukar</LabelBagian>
              <div className="space-y-2">
                {terkait.map((t) => (
                  <KartuTukar key={t.id} t={t} config={config} tukar={tukar} saya={saya} pengurus={pengurus} nama={namaDari} />
                ))}
              </div>
            </div>
          )}

          {/* Aksi */}
          <div className="grid grid-cols-2 gap-2">
            <Button variant="gray" size="md" icon={<ArrowLeftRight />} disabled={lampau} onClick={() => setMode("SHIFT")}>
              Tukar shift
            </Button>
            <Button variant="gray" size="md" icon={<ArrowLeftRight />} disabled={lampau} onClick={() => setMode("LIBUR")}>
              Tukar libur
            </Button>
          </div>
          <p className="px-1 text-caption text-label-2">
            {lampau
              ? "Tanggal sudah lewat, jadwal tidak bisa ditukar."
              : `Wajib disetujui rekan yang ditukar. Tiap orang maks. ${KUOTA_TUKAR_PER_BULAN}× tukar shift dan ${KUOTA_TUKAR_PER_BULAN}× tukar libur per bulan.`}
          </p>
        </div>
      ) : (
        <FormTukar jenis={mode} tanggal={tgl} baris={baris} config={config} tukar={tukar} hariIni={hariIni} saya={saya} pengurus={pengurus} onSelesai={() => setMode("lihat")} />
      )}
    </Sheet>
  );
}

/** Satu permintaan tukar + tombol jawab. */
function KartuTukar({ t, config, tukar, saya, pengurus, nama }: { t: TukarShift; config: ConfigJadwal; tukar: TukarShift[]; saya: string; pengurus: boolean; nama: (em: string) => string }) {
  const [sibuk, setSibuk] = useState(false);
  const bisaJawab = t.status === "MENUNGGU" && (t.rekan === saya || pengurus);
  const bisaBatal = (t.status === "MENUNGGU" && (t.pemohon === saya || pengurus)) || (t.status === "DISETUJUI" && pengurus);

  // Jadwal masih sama seperti saat diajukan? (dihitung tanpa tukar ini)
  const masihCocok = () => {
    const lain = tukar.filter((x) => x.id !== t.id);
    const a = jadwalHari(config, t.tanggal, lain);
    const okA = a?.find((b) => b.email === t.pemohon)?.shift === t.shiftPemohon && a?.find((b) => b.email === t.rekan)?.shift === t.shiftRekan;
    if (t.jenis === "SHIFT" || !t.tanggalBalas) return okA;
    const b = jadwalHari(config, t.tanggalBalas, lain);
    return okA && b?.find((x) => x.email === t.pemohon)?.shift === t.shiftPemohonBalas && b?.find((x) => x.email === t.rekan)?.shift === t.shiftRekanBalas;
  };

  const jawab = async (status: "DISETUJUI" | "DITOLAK" | "DIBATALKAN") => {
    if (status === "DISETUJUI" && !masihCocok()) {
      notify("Jadwal sudah berubah sejak permintaan dibuat. Tolak lalu ajukan ulang.", "warning");
      return;
    }
    if (status === "DIBATALKAN" && t.status === "DISETUJUI") {
      const ok = await konfirmasi("Jadwal kembali seperti sebelum ditukar.", { judul: "Batalkan tukar?", ya: "Batalkan tukar", batal: "Tidak", bahaya: true });
      if (!ok) return;
    }
    setSibuk(true);
    try {
      await jawabTukar(t.id, status, saya);
      notify(status === "DISETUJUI" ? "Tukar disetujui, jadwal diperbarui." : status === "DITOLAK" ? "Permintaan ditolak." : "Tukar dibatalkan.", status === "DISETUJUI" ? "positive" : "info");
    } catch (e: any) {
      notify(e?.message || "Gagal menyimpan.", "negative");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className={cx(kartu, "px-4 py-3")}>
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <div className="text-subhead font-semibold text-label">
            {t.jenis === "SHIFT" ? "Tukar shift" : "Tukar libur"} · {nama(t.pemohon)} ⇄ {nama(t.rekan)}
          </div>
          <div className="mt-0.5 text-caption text-label-2">{teksTukar(t, nama, fmtPendek)}</div>
        </div>
        <Pill tone={NADA_STATUS[t.status]}>{LABEL_STATUS[t.status]}</Pill>
      </div>
      {t.status === "MENUNGGU" && <div className="mt-1 text-caption text-label-2">Menunggu persetujuan {nama(t.rekan)}.</div>}
      {(bisaJawab || bisaBatal) && (
        <div className="mt-2.5 flex flex-wrap gap-2">
          {bisaJawab && (
            <>
              <Button variant="filled" size="sm" loading={sibuk} onClick={() => jawab("DISETUJUI")}>
                {t.rekan === saya ? "Setujui" : `Setujui (${nama(t.rekan)})`}
              </Button>
              <Button variant="gray" size="sm" disabled={sibuk} onClick={() => jawab("DITOLAK")}>
                Tolak
              </Button>
            </>
          )}
          {bisaBatal && (
            <Button variant="destructive" size="sm" disabled={sibuk} onClick={() => jawab("DIBATALKAN")}>
              Batalkan
            </Button>
          )}
        </div>
      )}
      {bisaJawab && t.rekan !== saya && (
        <div className="mt-1.5 text-caption text-label-3">
          Beta: owner bisa menyetujui atas nama {nama(t.rekan)}. Saat rilis penuh, tombol ini muncul di akun {nama(t.rekan)}.
        </div>
      )}
    </div>
  );
}

/** Form ajukan tukar shift / tukar libur. */
function FormTukar({
  jenis,
  tanggal,
  baris,
  config,
  tukar,
  hariIni,
  saya,
  pengurus,
  onSelesai,
}: {
  jenis: JenisTukar;
  tanggal: string;
  baris: BarisJadwal[];
  config: ConfigJadwal;
  tukar: TukarShift[];
  hariIni: string;
  saya: string;
  pengurus: boolean;
  onSelesai: () => void;
}) {
  const bulan = bulanDari(tanggal);
  const masuk = baris.filter((b) => b.shift !== "LIBUR");
  const sayaDiJadwal = baris.some((b) => b.email === saya);
  const pemohonBoleh = pengurus ? masuk : masuk.filter((b) => b.email === saya);
  const [pemohon, setPemohon] = useState<string>(() => (pemohonBoleh.find((b) => b.email === saya) || pemohonBoleh[0])?.email || "");
  const [rekan, setRekan] = useState("");
  const [balas, setBalas] = useState("");
  const [sibuk, setSibuk] = useState(false);

  const nama = (em: string) => baris.find((b) => b.email === em)?.nama || em.split("@")[0];
  const shiftDi = (em: string): KodeShift => baris.find((b) => b.email === em)?.shift || "LIBUR";
  const kuota = (em: string) => sisaKuota(tukar, em, bulan, jenis);
  const calon = useMemo(() => (pemohon ? (jenis === "SHIFT" ? calonTukarShift(config, baris, pemohon) : calonTukarLibur(config, baris, pemohon)) : []), [jenis, config, baris, pemohon]);
  const tanggalBalas = useMemo(
    () => (jenis === "LIBUR" && pemohon && rekan ? calonTanggalBalas(config, tukar, tanggal, pemohon, rekan, hariIni) : []),
    [jenis, config, tukar, tanggal, pemohon, rekan, hariIni]
  );
  const dobel = tukar.some((t) => t.status === "MENUNGGU" && (t.tanggal === tanggal || t.tanggalBalas === tanggal) && (t.pemohon === pemohon || t.rekan === pemohon));

  useEffect(() => setRekan(""), [pemohon]);
  useEffect(() => setBalas(""), [rekan]);

  const pilihBalas = tanggalBalas.find((x) => x.tanggal === balas);
  const siap = !!pemohon && !!rekan && (jenis === "SHIFT" || !!pilihBalas) && kuota(pemohon) > 0 && kuota(rekan) > 0 && !dobel;

  const kirim = async () => {
    if (!siap) return;
    setSibuk(true);
    try {
      const data: Omit<TukarShift, "id"> = {
        jenis,
        bulan,
        tanggal,
        pemohon,
        rekan,
        shiftPemohon: shiftDi(pemohon),
        shiftRekan: shiftDi(rekan),
        status: "MENUNGGU",
        dibuatAt: Date.now(),
        dibuatOleh: saya,
      };
      if (jenis === "LIBUR" && pilihBalas) {
        data.tanggalBalas = pilihBalas.tanggal;
        data.shiftPemohonBalas = "LIBUR";
        data.shiftRekanBalas = pilihBalas.shiftRekan;
      }
      await ajukanTukar(data);
      notify(`Permintaan dikirim. Menunggu persetujuan ${nama(rekan)}.`, "positive");
      onSelesai();
    } catch (e: any) {
      notify(e?.message || "Gagal mengirim permintaan.", "negative");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Pemohon */}
      <div>
        <LabelBagian>{pengurus ? "Yang mengajukan" : "Kamu"}</LabelBagian>
        {pemohonBoleh.length === 0 ? (
          <Notice tone="info">{sayaDiJadwal ? "Kamu libur di tanggal ini." : "Kamu tidak ada di jadwal ini."}</Notice>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {pemohonBoleh.map((b) => (
              <Chip key={b.email} aktif={pemohon === b.email} disabled={kuota(b.email) === 0} onClick={() => setPemohon(b.email)}>
                {b.nama} · <LabelShift shift={b.shift} className={pemohon === b.email ? "!text-white" : ""} />
              </Chip>
            ))}
          </div>
        )}
      </div>

      {/* Rekan */}
      {pemohon && (
        <div>
          <LabelBagian>{jenis === "SHIFT" ? "Tukar dengan" : "Yang menggantikan"}</LabelBagian>
          {calon.length === 0 ? (
            <Notice tone="info">
              {jenis === "SHIFT"
                ? "Tidak ada rekan yang bisa ditukar shift di tanggal ini. Rekan harus sama-sama masuk dengan shift berbeda, dan shift sore tetap hanya bisa Sore."
                : "Tidak ada rekan yang libur dan bisa memegang shift ini di tanggal ini."}
            </Notice>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {calon.map((b) => (
                <Chip key={b.email} aktif={rekan === b.email} disabled={kuota(b.email) === 0} onClick={() => setRekan(b.email)}>
                  {b.nama} · <LabelShift shift={b.shift} className={rekan === b.email ? "!text-white" : ""} />
                </Chip>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tanggal balasan */}
      {jenis === "LIBUR" && rekan && (
        <div>
          <LabelBagian>{nama(pemohon)} masuk gantinya tanggal</LabelBagian>
          {tanggalBalas.length === 0 ? (
            <Notice tone="info">
              Tidak ada tanggal di bulan ini saat {nama(pemohon)} libur dan {nama(rekan)} masuk.
            </Notice>
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {tanggalBalas.map((x) => (
                <Chip key={x.tanggal} aktif={balas === x.tanggal} onClick={() => setBalas(x.tanggal)}>
                  {fmtPendek(x.tanggal)}
                </Chip>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pratinjau */}
      {rekan && (jenis === "SHIFT" || pilihBalas) && (
        <div className={cx(kartu, "space-y-1.5 px-4 py-3 text-footnote")}>
          <div className="text-caption font-semibold uppercase tracking-[0.06em] text-label-2">Setelah ditukar</div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-label-2">{fmtPendek(tanggal)}</span>
            <span className="text-right text-label">
              {nama(pemohon)} <LabelShift shift={shiftDi(rekan)} /> · {nama(rekan)} <LabelShift shift={shiftDi(pemohon)} />
            </span>
          </div>
          {pilihBalas && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-label-2">{fmtPendek(pilihBalas.tanggal)}</span>
              <span className="text-right text-label">
                {nama(pemohon)} <LabelShift shift={pilihBalas.shiftRekan} /> · {nama(rekan)} <LabelShift shift="LIBUR" />
              </span>
            </div>
          )}
        </div>
      )}

      {pemohon && (
        <p className="px-1 text-caption text-label-2">
          Sisa kuota {jenis === "SHIFT" ? "tukar shift" : "tukar libur"} {fmtBulan(tanggal)}: {nama(pemohon)} {kuota(pemohon)}×{rekan ? ` · ${nama(rekan)} ${kuota(rekan)}×` : ""}
        </p>
      )}
      {dobel && <Notice tone="warning">{nama(pemohon)} sudah punya permintaan tukar yang menunggu di tanggal ini.</Notice>}

      <div className="space-y-1.5">
        <Button variant="filled" size="lg" block disabled={!siap} loading={sibuk} onClick={kirim}>
          Kirim permintaan
        </Button>
        <p className="px-1 text-center text-caption text-label-3">Jadwal berubah setelah {rekan ? nama(rekan) : "rekan"} menyetujui.</p>
      </div>
    </div>
  );
}
