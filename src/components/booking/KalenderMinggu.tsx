import React, { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Truck } from "lucide-react";
import { BookingSewa, fmtJam, rentangBooking } from "../../lib/bookingSewa";
import { AKSEN_TILE, cx, type WarnaIkon } from "../../ui";

const HARI = ["Sen", "Sel", "Rab", "Kam", "Jum", "Sab", "Min"];
const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const HARI_MS = 86400000;
const awalMinggu = (ms: number) => {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); // Senin
  return d.getTime();
};

/**
 * Kalender minggu (macOS Calendar): tiap booking = bar dari jam ambil sampai jam kembali,
 * melintasi hari bila sewa 1–3 hari. Lajur disusun otomatis agar bar tidak bertumpuk.
 */
const KalenderMinggu: React.FC<{
  bookings: BookingSewa[];
  now: number;
  pilihId: string | null;
  onPilih: (id: string) => void;
  onBuka: (b: BookingSewa) => void;
  warnaUnit: (jenisPS?: string) => WarnaIkon;
}> = ({ bookings, now, pilihId, onPilih, onBuka, warnaUnit }) => {
  const [mulai, setMulai] = useState(() => awalMinggu(now));
  const selesai = mulai + 7 * HARI_MS;
  const hari = Array.from({ length: 7 }, (_, i) => new Date(mulai + i * HARI_MS));
  const hariIniIdx = hari.findIndex((d) => d.toDateString() === new Date(now).toDateString());

  const { lajur, tanpaJadwal } = useMemo(() => {
    const isi: { b: BookingSewa; a: number; z: number; lajur: number; potongKiri: boolean; potongKanan: boolean }[] = [];
    const tanpa: BookingSewa[] = [];
    const akhirLajur: number[] = [];
    bookings
      .map((b) => ({ b, r: rentangBooking(b) }))
      .filter(({ b, r }) => (r ? r.selesai > mulai && r.mulai < selesai : (tanpa.push(b), false)))
      .sort((x, y) => x.r!.mulai - y.r!.mulai)
      .forEach(({ b, r }) => {
        const a = Math.max(r!.mulai, mulai);
        const z = Math.min(r!.selesai, selesai);
        let l = akhirLajur.findIndex((akhir) => akhir <= a);
        if (l < 0) { l = akhirLajur.length; akhirLajur.push(z); } else akhirLajur[l] = z;
        isi.push({ b, a, z, lajur: l, potongKiri: r!.mulai < mulai, potongKanan: r!.selesai > selesai });
      });
    return { lajur: isi, tanpaJadwal: tanpa, jumlahLajur: akhirLajur.length };
  }, [bookings, mulai, selesai]);
  const jumlahLajur = Math.max(4, ...lajur.map((x) => x.lajur + 1));
  const TINGGI = 26;
  const pct = (ms: number) => ((ms - mulai) / (7 * HARI_MS)) * 100;
  const judul = `${hari[0].getDate()} ${BULAN[hari[0].getMonth()]} – ${hari[6].getDate()} ${BULAN[hari[6].getMonth()]} ${hari[6].getFullYear()}`;

  return (
    <div className="overflow-hidden rounded-card apple-card shadow-card ring-1 ring-edge">
      <div className="flex h-10 items-center gap-2 border-b border-sep px-3">
        <span className="text-headline text-label">{judul}</span>
        <span className="text-callout text-label-2">· {lajur.length} booking</span>
        <div className="ml-auto flex items-center gap-1">
          <button type="button" aria-label="Minggu sebelumnya" title="Minggu sebelumnya" onClick={() => setMulai((m) => m - 7 * HARI_MS)} className="flex h-6 w-6 items-center justify-center rounded-md text-label-2 hover:bg-fill"><ChevronLeft className="h-4 w-4" /></button>
          <button type="button" title="Lompat ke minggu ini" onClick={() => setMulai(awalMinggu(now))} className="h-6 rounded-md px-2 text-callout text-label hover:bg-fill">Hari ini</button>
          <button type="button" aria-label="Minggu berikutnya" title="Minggu berikutnya" onClick={() => setMulai((m) => m + 7 * HARI_MS)} className="flex h-6 w-6 items-center justify-center rounded-md text-label-2 hover:bg-fill"><ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="grid grid-cols-7 border-b border-sep">
        {hari.map((d, i) => (
          <div key={i} className={cx("flex items-baseline justify-center gap-1 py-1.5 text-callout", i > 0 && "border-l border-sep", i >= 5 && "bg-fill/30")}>
            <span className="text-label-2">{HARI[i]}</span>
            <span className={cx("flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 font-semibold tabular-nums", i === hariIniIdx ? "bg-negative text-white" : "text-label")}>{d.getDate()}</span>
          </div>
        ))}
      </div>

      <div className="relative" style={{ height: jumlahLajur * (TINGGI + 4) + 12 }}>
        {hari.map((_, i) => (
          <div key={i} className={cx("absolute inset-y-0", i > 0 && "border-l border-sep", i >= 5 && "bg-fill/30")} style={{ left: `${(i / 7) * 100}%`, width: `${100 / 7}%` }}>
            <div className="absolute inset-y-0 left-1/2 border-l border-dashed border-sep/60" />
          </div>
        ))}
        {now >= mulai && now < selesai && (
          <div className="absolute inset-y-0 z-10 w-px bg-negative" style={{ left: `${pct(now)}%` }}>
            <span className="absolute -left-[3px] -top-[3px] h-[7px] w-[7px] rounded-full bg-negative" />
          </div>
        )}
        {lajur.map(({ b, a, z, lajur: l, potongKiri, potongKanan }) => {
          const warna = AKSEN_TILE[warnaUnit(b.jenisPS)].bar;
          const dp = b.dp && b.dp.nominal > 0;
          const r = rentangBooking(b)!;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => onPilih(b.id)}
              onDoubleClick={() => onBuka(b)}
              title={`${b.nama} · ${b.jenisPS} · ${fmtJam(r.mulai)} → ${fmtJam(r.selesai)}`}
              className={cx(
                "absolute z-[5] flex items-center gap-1 overflow-hidden px-1.5 text-left text-callout transition",
                potongKiri ? "rounded-r-md" : "rounded-md",
                potongKanan && "rounded-r-none",
                pilihId === b.id ? "ring-2 ring-tint" : "hover:brightness-110"
              )}
              style={{
                left: `calc(${pct(a)}% + 2px)`,
                width: `max(28px, calc(${pct(z) - pct(a)}% - 4px))`,
                top: 6 + l * (TINGGI + 4),
                height: TINGGI,
                backgroundColor: `color-mix(in srgb, ${warna} 24%, transparent)`,
                borderLeft: potongKiri ? undefined : `3px solid ${warna}`,
              }}
            >
              <span className="shrink-0 tabular-nums text-label-2">{potongKiri ? "…" : fmtJam(r.mulai)}</span>
              <span className="truncate font-semibold text-label">{b.nama || "Tanpa nama"}</span>
              <span className="truncate text-label-2">· {b.jenisPS}</span>
              {b.antar && <Truck className="h-3 w-3 shrink-0 text-label-2" aria-label="Diantar" />}
              {!dp && <span className="ml-auto shrink-0 rounded-full bg-fill px-1.5 text-caption2 text-label-2">Belum DP</span>}
            </button>
          );
        })}
        {lajur.length === 0 && (
          <div className="absolute inset-0 flex items-center justify-center text-callout text-label-2">Tidak ada booking di minggu ini.</div>
        )}
      </div>

      {tanpaJadwal.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 border-t border-sep px-3 py-2 text-callout">
          <span className="text-label-2">Tanpa jadwal:</span>
          {tanpaJadwal.map((b) => (
            <button key={b.id} type="button" onClick={() => onPilih(b.id)} className="rounded-md bg-fill px-1.5 text-label hover:bg-fill/70">{b.nama || "Tanpa nama"}</button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-sep px-3 py-1.5 text-caption text-label-2">
        {(["PS5", "PS4", "PS3", "PORTABEL", "TV"] as const).map((u) => {
          const c = AKSEN_TILE[warnaUnit(u === "PORTABEL" ? "PS4 Portable" : u === "TV" ? "Hanya TV" : u)].bar;
          return (
            <span key={u} className="inline-flex items-center gap-1">
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: c }} />
              {u === "PORTABEL" ? "Portabel" : u === "TV" ? "Hanya TV" : u}
            </span>
          );
        })}
        <span className="ml-auto">Klik bar untuk detail · klik dua kali untuk ubah</span>
      </div>
    </div>
  );
};

export default KalenderMinggu;
