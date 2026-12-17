import React, { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown, ChevronLeft, ChevronRight, Motorbike, Pencil, Repeat, Store } from "lucide-react";
import { AKSEN_TILE, Button, IconButton, ListGroup, Notice, Pill, PopUpButton, Sheet, SubTabs, cx, kartu, konfirmasi, notify, tile } from "../../ui";
import { dariYmd, tanggalHariKerja, toLocalYmd } from "../../lib/dateLocal";
import {
  INFO_SHIFT,
  KUOTA_TUKAR_PER_BULAN,
  LABEL_PERAN,
  LABEL_PERAN_PENDEK,
  WARNA_PERAN,
  bolehPegang,
  bulanDari,
  cakupanHari,
  calonTanggalBalas,
  calonTukarLibur,
  calonTukarShift,
  configSiap,
  daftarOrang,
  jadwalHari,
  jamTeks,
  mulaiAntar,
  peranDibalikDi,
  peranDibalikManual,
  peranHari,
  seninDari,
  sisaKuota,
  tambahHari,
  teksTukar,
  tukarKedaluwarsa,
  type BarisJadwal,
  type ConfigJadwal,
  type JenisTukar,
  type KodeShift,
  type Peran,
  type TukarShift,
} from "../../lib/jadwalShift";
import { ajukanTukar, balikPeran, jawabTukar, simpanUbahJadwal } from "../../hooks/useJadwalShift";

/**
 * Kalender shift 3 orang (beta) — kartu ringkas di atas Input Pembukuan.
 * Tampilan Minggu / Bulan, filter per pegawai, peran jaga toko / kurir, detail tanggal, tukar shift & libur.
 */

const HARI = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const fmt = (ymd: string, o: Intl.DateTimeFormatOptions) => {
  const d = dariYmd(ymd);
  return d ? d.toLocaleDateString("id-ID", o) : ymd;
};
const fmtPendek = (ymd: string) => fmt(ymd, { weekday: "short", day: "numeric", month: "short" });
const fmtPanjang = (ymd: string) => fmt(ymd, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const fmtBulan = (ymd: string) => fmt(ymd, { month: "long", year: "numeric" });
/** "14–20 Des 2026" / "28 Des – 3 Jan 2027" */
const fmtRentangMinggu = (senin: string) => {
  const a = dariYmd(senin), b = dariYmd(tambahHari(senin, 6));
  if (!a || !b) return senin;
  const bln = (d: Date) => d.toLocaleDateString("id-ID", { month: "short" });
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${bln(b)} ${b.getFullYear()}` : `${a.getDate()} ${bln(a)} – ${b.getDate()} ${bln(b)} ${b.getFullYear()}`;
};
const akhirBulan = (ymd: string) => {
  const d = dariYmd(ymd) || new Date();
  return toLocalYmd(new Date(d.getFullYear(), d.getMonth() + 1, 0));
};
const geserBulan = (ymd: string, n: number) => {
  const d = dariYmd(ymd) || new Date();
  return toLocalYmd(new Date(d.getFullYear(), d.getMonth() + n, 1));
};

const LABEL_CAKUPAN = ["Kosong", "Sendirian", "Berdua", "Bertiga"];
const TEKS_CAKUPAN = ["text-negative", "text-warning", "text-positive", "text-tint"];
const LATAR_CAKUPAN = ["bg-negative", "bg-warning", "bg-positive", "bg-tint"];
const LABEL_STATUS: Record<TukarShift["status"], string> = { MENUNGGU: "Menunggu", DISETUJUI: "Disetujui", DITOLAK: "Ditolak", DIBATALKAN: "Dibatalkan" };
const NADA_STATUS = { MENUNGGU: "warning", DISETUJUI: "positive", DITOLAK: "negative", DIBATALKAN: "neutral" } as const;

type ModeTampil = "minggu" | "bulan";
// Disimpan per akun (HP bisa dipakai bergantian). orang null = belum pernah dipilih → bawaan: diri sendiri
const kunciTampil = (email: string) => `urban_jadwal_tampilan_${email}`;
type Tampilan = { mode: ModeTampil; orang: string | null; ciut: boolean };
const bacaTampilan = (email: string): Tampilan => {
  try {
    const v = JSON.parse(localStorage.getItem(kunciTampil(email)) || "{}");
    // Kalender selalu mulai tertutup (tiap buka / reload); mode & filter tetap diingat
    return { mode: v.mode === "bulan" ? "bulan" : "minggu", orang: typeof v.orang === "string" ? v.orang : null, ciut: true };
  } catch {
    return { mode: "minggu", orang: null, ciut: true };
  }
};
const simpanTampilan = (email: string, v: Tampilan) => {
  try {
    localStorage.setItem(kunciTampil(email), JSON.stringify(v));
  } catch {
    /* abaikan */
  }
};

/** Hari kerja sekarang (berganti pukul 06.00), diperbarui tiap menit. */
function useHariIni() {
  const [h, setH] = useState(tanggalHariKerja());
  useEffect(() => {
    const t = window.setInterval(() => setH(tanggalHariKerja()), 60000);
    return () => window.clearInterval(t);
  }, []);
  return h;
}

/** Lencana peran: lingkaran warna (jaga = biru ikon toko, antar = hijau ikon motor). */
const IkonPeran: React.FC<{ peran?: Peran; besar?: boolean; className?: string }> = ({ peran, besar, className }) => {
  if (!peran || peran === "LIBUR") return null;
  const Ikon = peran === "JAGA" ? Store : Motorbike;
  return (
    <span
      role="img"
      aria-label={LABEL_PERAN[peran]}
      title={LABEL_PERAN[peran]}
      className={cx("inline-flex shrink-0 items-center justify-center rounded-full text-white", besar ? "h-5 w-5" : "h-4 w-4", className)}
      style={{ background: AKSEN_TILE[WARNA_PERAN[peran]].bar }}
    >
      <Ikon className={besar ? "h-3 w-3" : "h-2.5 w-2.5"} strokeWidth={2.4} aria-hidden />
    </span>
  );
};

/** Lencana + label peran ("Jaga" / "Antar") berwarna. */
const LabelPeran: React.FC<{ peran?: Peran; panjang?: boolean }> = ({ peran, panjang }) =>
  !peran || peran === "LIBUR" ? null : (
    <span className={cx("inline-flex min-w-0 items-center gap-1 font-semibold", AKSEN_TILE[WARNA_PERAN[peran]].iconText)}>
      <IkonPeran peran={peran} />
      <span className="truncate">{panjang ? LABEL_PERAN[peran] : LABEL_PERAN_PENDEK[peran]}</span>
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

/** Inisial unik tiap orang (1 huruf; 2 huruf bila ada yang sama). */
const buatInisial = (baris: { email: string; nama: string }[]) => {
  const satu = baris.map((b) => b.nama.charAt(0).toUpperCase());
  return Object.fromEntries(baris.map((b, i) => [b.email, satu.filter((x) => x === satu[i]).length > 1 ? b.nama.slice(0, 2) : satu[i]]));
};

/** Satu sel tanggal: semua orang = kotak inisial berwarna shift; satu orang = sel berwarna + label shift. */
const SelHari: React.FC<{
  h: string;
  baris: BarisJadwal[] | null;
  orang: string;
  inisial: Record<string, string>;
  /** Peran tiap orang di tanggal ini */
  peran: Record<string, Peran> | null;
  ini: boolean;
  redup: boolean;
  menunggu: boolean;
  onClick: () => void;
}> = ({ h, baris, orang, inisial, peran, ini, redup, menunggu, onClick }) => {
  const satu = orang !== "semua" ? baris?.find((b) => b.email === orang) : undefined;
  const aksen = satu ? AKSEN_TILE[INFO_SHIFT[satu.shift].warna] : null;
  const angka = (
    <span className={cx("flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-footnote tabular-nums leading-none", ini ? "bg-tint font-semibold text-white" : baris ? "font-semibold text-label" : "text-label-3")}>
      {dariYmd(h)?.getDate()}
    </span>
  );

  // Satu orang: angka kiri atas + lencana peran kanan atas, jam kerja di tengah, label shift di bawah
  if (satu && aksen) {
    const info = INFO_SHIFT[satu.shift];
    return (
      <button
        type="button"
        disabled={redup}
        onClick={onClick}
        aria-label={`${fmtPanjang(h)}: ${info.label}${satu.shift !== "LIBUR" ? ` ${jamTeks(info.mulai)}–${jamTeks(info.selesai)}` : ""}${peran?.[satu.email] && peran[satu.email] !== "LIBUR" ? `, ${LABEL_PERAN[peran[satu.email]]}` : ""}`}
        className={cx("relative flex min-h-[88px] flex-col justify-between gap-1 rounded-control p-1 pb-1.5 text-left transition-colors disabled:pointer-events-none", aksen.bg, redup && "opacity-30")}
      >
        <span className="flex items-start justify-between gap-0.5">
          {angka}
          <IkonPeran peran={peran?.[satu.email]} className="mt-1" />
        </span>
        {satu.shift !== "LIBUR" ? (
          <span className="flex flex-wrap pl-1 text-caption2 font-medium tabular-nums leading-tight text-label">
            <span className="whitespace-nowrap">{jamTeks(info.mulai)}</span>
            <span className="whitespace-nowrap">–{jamTeks(info.selesai)}</span>
          </span>
        ) : (
          <span aria-hidden />
        )}
        <span className={cx("pl-1 text-caption2 font-semibold leading-none", aksen.iconText)}>{info.label}</span>
        {menunggu && <span className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />}
      </button>
    );
  }

  return (
    <button
      type="button"
      disabled={redup}
      onClick={onClick}
      aria-label={`${fmtPanjang(h)}${baris ? ": " + baris.map((b) => `${b.nama} ${INFO_SHIFT[b.shift].label}`).join(", ") : ""}`}
      className={cx(
        "relative flex min-h-[66px] flex-col items-center justify-center gap-1.5 rounded-control py-1 transition-colors hover:bg-fill/60 active:bg-fill disabled:pointer-events-none",
        redup && "opacity-30"
      )}
    >
      {angka}
      {baris && (
          <span className="flex gap-px" aria-hidden>
            {baris.map((b) => (
              <span
                key={b.email}
                className={cx("flex h-3.5 min-w-3.5 items-center justify-center rounded px-px text-caption2 font-semibold leading-none", b.shift === "LIBUR" ? "bg-fill text-label-3" : "text-white")}
                style={b.shift === "LIBUR" ? undefined : { background: AKSEN_TILE[INFO_SHIFT[b.shift].warna].bar }}
              >
                {inisial[b.email]}
              </span>
            ))}
          </span>
      )}
      {menunggu && <span className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-warning" aria-hidden />}
    </button>
  );
};

// =====================================================================
// Kartu di Pembukuan
// =====================================================================
export default function KalenderShift({ config, tukar, email, pengurus }: { config: ConfigJadwal; tukar: TukarShift[]; email: string; pengurus: boolean }) {
  const hariIni = useHariIni();
  const [fokus, setFokus] = useState(() => tanggalHariKerja());
  const [tampil, setTampil] = useState(() => bacaTampilan(email.toLowerCase().trim()));
  const [buka, setBuka] = useState<string | null>(null);
  const [arah, setArah] = useState<"kanan" | "kiri" | null>(null);
  const sentuh = useRef<{ x: number; y: number; t: number } | null>(null);
  const abaikanKlik = useRef(false);
  const saya = email.toLowerCase().trim();
  useEffect(() => setFokus(hariIni), [hariIni]);
  useEffect(() => simpanTampilan(saya, tampil), [saya, tampil]);

  const siap = configSiap(config);
  const orangList = useMemo(() => (siap ? daftarOrang(config) : []), [config, siap]);
  const inisial = useMemo(() => buatInisial(orangList), [orangList]);
  // Filter bawaan = pegawai itu sendiri (bila ada di jadwal); owner / super admin = Semua
  const orang =
    tampil.orang === "semua" || orangList.some((o) => o.email === tampil.orang)
      ? (tampil.orang as string)
      : orangList.some((o) => o.email === saya)
        ? saya
        : "semua";
  const bulan = tampil.mode === "bulan";

  // Rentang tampilan
  const awalBulan = `${bulanDari(fokus)}-01`;
  const senin = seninDari(fokus);
  const sel = useMemo(() => {
    if (!bulan) return Array.from({ length: 7 }, (_, i) => tambahHari(senin, i));
    const akhir = akhirBulan(awalBulan);
    const out: string[] = [];
    for (let h = seninDari(awalBulan); h <= akhir || out.length % 7 !== 0; h = tambahHari(h, 1)) out.push(h);
    return out;
  }, [bulan, senin, awalBulan]);
  const dari = bulan ? awalBulan : senin;
  const sampai = bulan ? akhirBulan(awalBulan) : tambahHari(senin, 6);
  const memuatHariIni = hariIni >= dari && hariIni <= sampai;

  const barisSel = useMemo(() => sel.map((h) => (siap ? jadwalHari(config, h, tukar) : null)), [sel, config, tukar, siap]);
  const peranSel = useMemo(() => barisSel.map((b, i) => (b ? peranHari(b, peranDibalikDi(config, sel[i])) : null)), [barisSel, sel, config]);
  const barisHariIni = useMemo(() => (siap ? jadwalHari(config, hariIni, tukar) : null), [config, tukar, hariIni, siap]);
  const peranIni = useMemo(() => (barisHariIni ? peranHari(barisHariIni, peranDibalikDi(config, hariIni)) : {}), [barisHariIni, config, hariIni]);
  const menunggu = useMemo(
    () => tukar.filter((t) => t.status === "MENUNGGU" && !tukarKedaluwarsa(t, hariIni)).sort((a, b) => a.tanggal.localeCompare(b.tanggal)),
    [tukar, hariIni]
  );
  const adaMenunggu = (h: string) => menunggu.some((t) => t.tanggal === h || t.tanggalBalas === h);

  if (!siap) {
    return (
      <section className={cx(kartu, "px-4 py-3")} aria-label="Jadwal kerja">
        <div className="flex items-center gap-2">
          <span className="text-footnote font-semibold text-label">Jadwal kerja</span>
          {!config.rilis && <Pill tone="tint">Beta</Pill>}
        </div>
        <p className="mt-1 text-caption text-label-2">Susunan 3 orang belum lengkap. Atur di Pengaturan › Absensi & denda › Format kerja.</p>
      </section>
    );
  }

  // Sorotan "Hari ini": shift akun ini (bila ada di jadwal), atau pegawai yang sedang difilter
  const sorotan = (() => {
    if (!barisHariIni) return null;
    const diri = barisHariIni.find((b) => b.email === saya);
    if (diri) return { b: diri, judul: "Hari ini kamu" };
    const dipilih = orang !== "semua" ? barisHariIni.find((b) => b.email === orang) : undefined;
    return dipilih ? { b: dipilih, judul: `Hari ini ${dipilih.nama}` } : null;
  })();

  const geser = (n: number) => {
    setArah(n > 0 ? "kanan" : "kiri");
    setFokus(bulan ? geserBulan(fokus, n) : tambahHari(fokus, 7 * n));
  };
  const keHariIni = () => {
    setArah(hariIni > fokus ? "kanan" : "kiri");
    setFokus(hariIni);
  };
  // Geser kiri/kanan di kalender = bulan / minggu berikutnya / sebelumnya
  const mulaiSentuh = (e: React.TouchEvent) => {
    const t = e.touches[0];
    sentuh.current = { x: t.clientX, y: t.clientY, t: Date.now() };
  };
  const akhirSentuh = (e: React.TouchEvent) => {
    const s = sentuh.current;
    sentuh.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - s.t < 800) {
      abaikanKlik.current = true;
      window.setTimeout(() => (abaikanKlik.current = false), 400);
      geser(dx < 0 ? 1 : -1);
    }
  };
  const ciut = tampil.ciut;

  return (
    <section className={cx(kartu, "px-2.5 pt-2", ciut ? "pb-2" : "pb-2.5")} aria-label="Jadwal kerja" data-tur="jadwal-kerja">
      {/* Baris 1: judul (ketuk = buka/tutup) + Minggu/Bulan */}
      <div className="flex min-h-[34px] items-center gap-1.5">
        <button
          type="button"
          onClick={() => setTampil((t) => ({ ...t, ciut: !t.ciut }))}
          aria-expanded={!ciut}
          aria-label={ciut ? "Tampilkan jadwal kerja" : "Sembunyikan jadwal kerja"}
          className="hit-44 flex min-w-0 items-center gap-1.5 rounded-full py-1 pl-1.5 pr-1 transition-colors hover:bg-fill/60 active:bg-fill"
        >
          <span className="text-footnote font-semibold text-label">Jadwal kerja</span>
          {!config.rilis && <Pill tone="tint">Beta</Pill>}
          <ChevronDown className={cx("h-4 w-4 shrink-0 text-label-3 transition-transform duration-200", ciut && "-rotate-90")} aria-hidden />
        </button>
        {ciut && <span className="ml-auto pr-1.5 text-caption text-label-3">Hari ini</span>}
        {!ciut && (
        <SubTabs<ModeTampil>
          size="sm"
          ariaLabel="Tampilan kalender"
          className="ml-auto w-[156px]"
          value={tampil.mode}
          onChange={(m) => {
            setArah(null);
            setTampil((t) => ({ ...t, mode: m }));
          }}
          options={[
            { key: "minggu", label: "Minggu" },
            { key: "bulan", label: "Bulan" },
          ]}
        />
        )}
      </div>

      {/* Ringkas: jadwal hari ini satu baris */}
      {ciut && barisHariIni && (
        <button type="button" onClick={() => setBuka(hariIni)} className="flex w-full flex-wrap items-center gap-x-3 gap-y-0.5 rounded-control px-1.5 py-0.5 text-left text-footnote transition-colors active:bg-fill" aria-label="Detail jadwal hari ini">
          {barisHariIni.map((b) => (
            <span key={b.email} className="inline-flex items-center gap-1">
              <span className="text-label-2">{b.nama}</span>
              <LabelShift shift={b.shift} />
              <IkonPeran peran={peranIni[b.email]} />
            </span>
          ))}
        </button>
      )}

      {!ciut && (
      <>
      {/* Baris 2: navigasi periode + filter pegawai */}
      <div className="mt-1 flex items-center gap-0.5">
        <IconButton size="sm" variant="plain" label={bulan ? "Bulan sebelumnya" : "Minggu sebelumnya"} onClick={() => geser(-1)}>
          <ChevronLeft />
        </IconButton>
        <span className="min-w-0 truncate text-subhead font-semibold capitalize text-label">{bulan ? fmtBulan(awalBulan) : fmtRentangMinggu(senin)}</span>
        <IconButton size="sm" variant="plain" label={bulan ? "Bulan berikutnya" : "Minggu berikutnya"} onClick={() => geser(1)}>
          <ChevronRight />
        </IconButton>
        {!sorotan && !memuatHariIni && (
          <button type="button" onClick={keHariIni} className="hit-44 shrink-0 rounded-full px-1.5 text-footnote font-semibold text-tint">
            Hari ini
          </button>
        )}
        <div className="ml-auto flex min-w-0 items-center gap-1.5">
          {sorotan && (
            <button
              type="button"
              onClick={() => (memuatHariIni ? setBuka(hariIni) : keHariIni())}
              aria-label={`${sorotan.judul}: ${INFO_SHIFT[sorotan.b.shift].label}${memuatHariIni ? "" : ", ketuk untuk kembali ke hari ini"}`}
              className={cx("flex min-w-0 flex-col items-start rounded-control px-2.5 py-1 text-left transition-opacity active:opacity-70", AKSEN_TILE[INFO_SHIFT[sorotan.b.shift].warna].bg)}
            >
              <span className="max-w-full truncate text-caption2 leading-tight text-label-2">{sorotan.judul}</span>
              <span className={cx("flex items-center gap-1 text-subhead font-bold leading-tight", AKSEN_TILE[INFO_SHIFT[sorotan.b.shift].warna].iconText)}>
                {INFO_SHIFT[sorotan.b.shift].label}
                <IkonPeran peran={peranIni[sorotan.b.email]} />
              </span>
            </button>
          )}
          <PopUpButton<string>
            label="Tampilkan pegawai"
            value={orang}
            onChange={(v) => setTampil((t) => ({ ...t, orang: v }))}
            options={[{ key: "semua", label: "Semua" }, ...orangList.map((o) => ({ key: o.email, label: o.nama }))]}
          />
        </div>
      </div>

      {/* Kalender (geser kiri/kanan untuk pindah bulan / minggu) */}
      <div className="mt-1.5 grid grid-cols-7 gap-x-1">
        {HARI.map((h, i) => (
          <div key={h} className={cx("pb-1 text-center text-caption2", i >= 5 ? "text-label-2" : "text-label-3")}>
            {h}
          </div>
        ))}
      </div>
      <div
        key={`${tampil.mode}-${dari}`}
        data-no-swipe-back
        onTouchStart={mulaiSentuh}
        onTouchEnd={akhirSentuh}
        style={{ touchAction: "pan-y" }}
        className={cx("grid grid-cols-7 gap-x-1 gap-y-1.5", arah === "kanan" && "kalender-dari-kanan", arah === "kiri" && "kalender-dari-kiri")}
      >
        {sel.map((h, i) => (
          <SelHari
            key={h}
            h={h}
            baris={barisSel[i]}
            orang={orang}
            inisial={inisial}
            peran={peranSel[i]}
            ini={h === hariIni}
            redup={bulan && (h < awalBulan || h > sampai)}
            menunggu={adaMenunggu(h)}
            onClick={() => !abaikanKlik.current && setBuka(h)}
          />
        ))}
      </div>

      {/* Keterangan ikon peran (tampilan satu orang) */}
      {orang !== "semua" && (
        <div className="mt-2 flex items-center justify-center gap-4 text-caption">
          <LabelPeran peran="JAGA" panjang />
          <LabelPeran peran="KURIR" panjang />
        </div>
      )}

      {/* Keterangan warna (tampilan semua orang) */}
      {orang === "semua" && (
        <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-2.5 gap-y-0.5 text-caption2 text-label-2">
          {(["FULL", "PAGI", "SORE"] as const).map((k) => (
            <span key={k} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-sm" style={{ background: AKSEN_TILE[INFO_SHIFT[k].warna].bar }} aria-hidden />
              {INFO_SHIFT[k].label} {INFO_SHIFT[k].mulai}–{INFO_SHIFT[k].selesai}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span className="h-2 w-2 rounded-sm bg-fill" aria-hidden />
            Libur
          </span>
        </div>
      )}

      {/* Hari ini + peran (tampilan minggu, semua orang) */}
      {!bulan && orang === "semua" && barisHariIni && (
        <div className="mt-2 grid grid-cols-3 gap-1">
          {barisHariIni.map((b) => (
            <button key={b.email} type="button" onClick={() => setBuka(hariIni)} className={cx(tile, "min-w-0 px-2.5 py-1.5 text-left transition-colors active:bg-fill")}>
              <div className="truncate text-caption2 text-label-2">
                {b.nama}
                {b.email === saya ? " · kamu" : ""}
              </div>
              <div className="flex items-center gap-1.5 truncate text-footnote">
                <LabelShift shift={b.shift} />
                <LabelPeran peran={peranIni[b.email]} />
              </div>
            </button>
          ))}
        </div>
      )}

      </>
      )}

      {menunggu.length > 0 && (
        <button
          type="button"
          onClick={() => setBuka(menunggu[0].tanggal)}
          className="mt-1 flex w-full items-center gap-1.5 rounded-full px-1.5 py-1 text-caption font-semibold text-warning transition-colors hover:bg-fill/60"
        >
          <ArrowLeftRight className="h-3.5 w-3.5" aria-hidden />
          {menunggu.length} permintaan tukar menunggu persetujuan
          <ChevronRight className="ml-auto h-3.5 w-3.5 text-label-3" aria-hidden />
        </button>
      )}

      <DetailTanggal ymd={buka} onClose={() => setBuka(null)} onPindah={setBuka} config={config} tukar={tukar} hariIni={hariIni} saya={saya} pengurus={pengurus} />
    </section>
  );
}

// =====================================================================
// Detail tanggal + peran + tukar shift / libur
// =====================================================================
type Mode = "lihat" | JenisTukar | "UBAH";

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
  const [sibukPeran, setSibukPeran] = useState(false);
  useEffect(() => {
    if (ymd) {
      setTgl(ymd);
      setMode("lihat");
    }
  }, [ymd]);

  const baris = useMemo(() => jadwalHari(config, tgl, tukar), [config, tgl, tukar]);
  const dibalik = peranDibalikDi(config, tgl);
  const manual = peranDibalikManual(config, tgl);
  const peran = useMemo(() => (baris ? peranHari(baris, dibalik) : {}), [baris, dibalik]);
  const namaDari = (em: string) => baris?.find((b) => b.email === em)?.nama || em.split("@")[0];
  const terkait = useMemo(
    () => tukar.filter((t) => (t.tanggal === tgl || t.tanggalBalas === tgl) && (t.status === "MENUNGGU" || t.status === "DISETUJUI")).sort((a, b) => b.dibuatAt - a.dibuatAt),
    [tukar, tgl]
  );
  const lampau = tgl < hariIni;
  const seg = baris ? cakupanHari(baris) : [];
  const sendirian = seg.filter((s) => s.jumlah === 1);
  const bisaBalik = pengurus && !lampau && (baris?.filter((b) => b.shift !== "LIBUR").length || 0) >= 2;
  const pindah = (n: number) => {
    const h = tambahHari(tgl, n);
    setTgl(h);
    setMode("lihat");
    onPindah(h);
  };
  const ubahPeran = async () => {
    setSibukPeran(true);
    try {
      await balikPeran(tgl, !manual);
      notify(manual ? "Peran kembali otomatis." : "Peran jaga toko & antar/jemput dibalik untuk hari ini.", "positive");
    } catch (e: any) {
      notify(e?.message || "Gagal mengubah peran.", "negative");
    } finally {
      setSibukPeran(false);
    }
  };

  return (
    <Sheet
      open={!!ymd}
      onClose={onClose}
      title={mode === "lihat" ? fmtPanjang(tgl) : mode === "SHIFT" ? "Tukar shift" : mode === "LIBUR" ? "Tukar libur" : "Ubah jadwal"}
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

          {/* Orang, shift & peran */}
          <div>
            <ListGroup>
              {baris.map((b) => {
                const w = AKSEN_TILE[INFO_SHIFT[b.shift].warna];
                const p = peran[b.email];
                const antarDari = p === "KURIR" ? mulaiAntar(baris, b.email) : null;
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
                      <div className="flex min-w-0 items-center gap-1.5 text-caption text-label-2">
                        <LabelPeran peran={p} panjang />
                        <span className="truncate">
                          {b.shift === "LIBUR" ? "Libur" : `${p !== "LIBUR" ? "· " : ""}${INFO_SHIFT[b.shift].jam}${antarDari ? ` · antar mulai ${jamTeks(antarDari)}` : ""}`}
                          {b.tukar ? ` · hasil tukar ${b.tukar.jenis === "SHIFT" ? "shift" : "libur"}` : ""}
                          {b.diubah ? " · diubah owner" : ""}
                        </span>
                      </div>
                    </div>
                    <Pill color={INFO_SHIFT[b.shift].warna}>{INFO_SHIFT[b.shift].label}</Pill>
                  </div>
                );
              })}
            </ListGroup>
            <div className="mt-1.5 flex items-center justify-between gap-2 px-1">
              <p className="text-caption text-label-2">
                {dibalik ? "Hari ini yang Full antar/jemput, yang lain jaga toko." : "Hari ini yang Full jaga toko, yang lain antar/jemput."}{" "}
                {manual ? "Dibalik manual." : "Dibagi otomatis supaya merata."}
              </p>
              {bisaBalik && (
                <Button variant="plain" size="sm" icon={<Repeat />} loading={sibukPeran} onClick={ubahPeran} className="shrink-0 text-tint">
                  {manual ? "Kembalikan" : "Balik peran"}
                </Button>
              )}
            </div>
          </div>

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
              {sendirian.length > 0 && (
                <p className="mt-2 border-t border-sep pt-2 text-caption text-label-2">
                  Jam {sendirian.map((s) => `${jamTeks(s.dari)}–${jamTeks(s.sampai)}`).join(", ")} tidak ada yang antar/jemput: geser ke jam berdua atau sebelum toko buka.
                </p>
              )}
            </div>
          </div>

          {/* Permintaan tukar di tanggal ini */}
          {terkait.length > 0 && (
            <div>
              <LabelBagian>Tukar</LabelBagian>
              <div className="space-y-2">
                {terkait.map((t) => (
                  <KartuTukar key={t.id} t={t} config={config} tukar={tukar} saya={saya} pengurus={pengurus} nama={namaDari} hariIni={hariIni} />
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
          {pengurus && (
            <Button variant="gray" size="md" block icon={<Pencil />} onClick={() => setMode("UBAH")}>
              Ubah jadwal (darurat)
            </Button>
          )}
        </div>
      ) : mode === "UBAH" ? (
        <FormUbahJadwal tanggal={tgl} baris={baris} config={config} tukar={tukar} onSelesai={() => setMode("lihat")} />
      ) : (
        <FormTukar jenis={mode} tanggal={tgl} baris={baris} config={config} tukar={tukar} hariIni={hariIni} saya={saya} pengurus={pengurus} onSelesai={() => setMode("lihat")} />
      )}
    </Sheet>
  );
}

/** Satu permintaan tukar + tombol jawab. */
function KartuTukar({ t, config, tukar, saya, pengurus, nama, hariIni }: { t: TukarShift; config: ConfigJadwal; tukar: TukarShift[]; saya: string; pengurus: boolean; nama: (em: string) => string; hariIni: string }) {
  const [sibuk, setSibuk] = useState(false);
  const basi = tukarKedaluwarsa(t, hariIni);
  const bisaJawab = t.status === "MENUNGGU" && !basi && (t.rekan === saya || pengurus);
  const bisaBatal = (t.status === "MENUNGGU" && !basi && (t.pemohon === saya || pengurus)) || (t.status === "DISETUJUI" && pengurus);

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
        <Pill tone={basi ? "neutral" : NADA_STATUS[t.status]}>{basi ? "Kedaluwarsa" : LABEL_STATUS[t.status]}</Pill>
      </div>
      {t.status === "MENUNGGU" && (
        <div className="mt-1 text-caption text-label-2">
          {basi ? `Tidak dijawab ${nama(t.rekan)} sampai tanggalnya lewat. Jadwal tetap, kuota tidak terpakai.` : `Menunggu persetujuan ${nama(t.rekan)}.`}
        </div>
      )}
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
          {config.rilis
            ? `Owner / super admin bisa menyetujui atas nama ${nama(t.rekan)}.`
            : `Beta: owner bisa menyetujui atas nama ${nama(t.rekan)}. Saat rilis penuh, tombol ini muncul di akun ${nama(t.rekan)}.`}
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
  const kuota = (em: string) => sisaKuota(tukar, em, bulan, jenis, hariIni);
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

/** Ubah jadwal darurat satu tanggal (owner / super admin): tanpa kuota & tanpa persetujuan rekan. */
function FormUbahJadwal({ tanggal, baris, config, tukar, onSelesai }: { tanggal: string; baris: BarisJadwal[]; config: ConfigJadwal; tukar: TukarShift[]; onSelesai: () => void }) {
  const [draf, setDraf] = useState<Record<string, KodeShift>>(() => Object.fromEntries(baris.map((b) => [b.email, b.shift])));
  const [sibuk, setSibuk] = useState(false);
  const adaUbah = !!config.ubahJadwal?.[tanggal];
  const asli = useMemo(() => jadwalHari({ ...config, ubahJadwal: undefined }, tanggal, tukar) || [], [config, tanggal, tukar]);
  const seg = cakupanHari(baris.map((b) => ({ ...b, shift: draf[b.email] })));
  const kosong = seg.filter((s) => s.jumlah === 0);
  const sore1 = seg.filter((s) => s.jumlah === 1 && s.sampai > 15);
  const samaAsli = asli.every((b) => draf[b.email] === b.shift);
  const berubah = baris.some((b) => draf[b.email] !== b.shift);

  const simpan = async (kembali: boolean) => {
    setSibuk(true);
    try {
      await simpanUbahJadwal(tanggal, kembali || samaAsli ? null : draf, config.ubahJadwal);
      notify(kembali || samaAsli ? "Jadwal kembali seperti semula." : "Jadwal diubah. Shift absen pegawai ikut berubah bila belum absen.", "positive");
      onSelesai();
    } catch (e: any) {
      notify(e?.message || "Gagal menyimpan.", "negative");
    } finally {
      setSibuk(false);
    }
  };

  return (
    <div className="space-y-4">
      <Notice tone="info">Untuk keadaan darurat (sakit, pengganti mendadak). Tanpa kuota dan tanpa persetujuan rekan.</Notice>
      {baris.map((b) => {
        const awal = asli.find((x) => x.email === b.email)?.shift;
        return (
          <div key={b.email}>
            <LabelBagian>
              {b.nama}
              {awal && awal !== draf[b.email] ? <span className="normal-case tracking-normal text-label-3"> · jadwal awal {INFO_SHIFT[awal].label}</span> : null}
            </LabelBagian>
            <div className="flex flex-wrap gap-1.5">
              {(["FULL", "PAGI", "SORE", "LIBUR"] as const).filter((k) => bolehPegang(config, b.email, k)).map((k) => (
                <Chip key={k} aktif={draf[b.email] === k} onClick={() => setDraf((d) => ({ ...d, [b.email]: k }))}>
                  {INFO_SHIFT[k].label}
                  {k !== "LIBUR" && <span className="font-normal opacity-70">{INFO_SHIFT[k].mulai}–{INFO_SHIFT[k].selesai}</span>}
                </Chip>
              ))}
            </div>
          </div>
        );
      })}
      {kosong.length > 0 && <Notice tone="negative">Toko kosong jam {kosong.map((s) => `${jamTeks(s.dari)}–${jamTeks(s.sampai)}`).join(", ")}.</Notice>}
      {!kosong.length && sore1.length > 0 && <Notice tone="warning">Jam {sore1.map((s) => `${jamTeks(s.dari)}–${jamTeks(s.sampai)}`).join(", ")} hanya 1 orang jaga.</Notice>}
      <div className="space-y-2">
        <Button variant="filled" size="lg" block disabled={!berubah} loading={sibuk} onClick={() => simpan(false)}>
          Simpan
        </Button>
        {adaUbah && (
          <Button variant="gray" size="lg" block disabled={sibuk} onClick={() => simpan(true)}>
            Kembalikan ke jadwal awal
          </Button>
        )}
      </div>
    </div>
  );
}
