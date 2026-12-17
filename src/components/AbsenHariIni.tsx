import React, { useState } from "react";
import { ImageOff, LogIn, LogOut, Users } from "lucide-react";
import { ImagePreviewModal, LineItem, LineList, ListGroup, Notice, Sheet, cx } from "../ui";
import { fotoBuktiAbsen, jamAbsen, type EntriAbsen, type RekapAbsenHari } from "../lib/absenHari";
import { namaDariEmail } from "../lib/jadwalShift";
import { rupiah } from "../lib/format";

/**
 * Owner / super admin: siapa yang masuk hari ini + bukti foto absen (masuk & pulang).
 * Data dari rekapAbsenHari (SSOT log_absensi) — berlaku di format 2 orang maupun 3 orang.
 */

const shiftPendek = (s?: string) => String(s || "").replace(/^shift\s+/i, "") || "-";
const telatMenit = (log: any) => {
  const t = Number(log?.lateMinutes) || 0;
  const tol = typeof log?.toleransi === "number" ? log.toleransi : 15;
  return t > tol ? t : 0;
};

type Buka = { log: any; jenis: "Masuk" | "Pulang"; nama: string } | null;

/** Lembar bukti satu absen: foto absen + evidence kebersihan, jam, telat & denda. */
export function BuktiAbsenSheet({ buka, onClose }: { buka: Buka; onClose: () => void }) {
  const [foto, setFoto] = useState<{ url: string; label: string } | null>(null);
  const log = buka?.log;
  const daftar = fotoBuktiAbsen(log);
  const telat = buka?.jenis === "Masuk" ? telatMenit(log) : 0;
  const denda = Number(log?.denda) || 0;
  return (
    <>
      <Sheet
        open={!!buka}
        onClose={onClose}
        title={buka ? `Absen ${buka.jenis.toLowerCase()} · ${buka.nama}` : ""}
        subtitle={log ? `${jamAbsen(log.waktu)} · ${shiftPendek(log.shift)}` : undefined}
        size="sm"
        zClassName="z-[265]"
      >
        {log && (
          <div className="space-y-4">
            {log._isEmergency && <Notice tone="warning">Absen darurat: jam diisi manual oleh owner / super admin, tanpa foto.</Notice>}
            <ListGroup>
              <LineList className="px-4">
                <LineItem label="Waktu" value={String(log.waktu || "-").replace(" - ", " · ")} />
                <LineItem label="Shift" value={shiftPendek(log.shift)} />
                {buka?.jenis === "Masuk" && <LineItem label="Telat" value={telat ? `${telat} menit` : "Tepat waktu"} tone={telat ? "warning" : "positive"} />}
                {denda > 0 && <LineItem label="Potongan gaji" value={rupiah(denda)} tone="negative" />}
              </LineList>
            </ListGroup>

            {daftar.length > 0 ? (
              <div>
                <div className="px-1 pb-1.5 text-footnote font-semibold uppercase tracking-[0.06em] text-label-2">Bukti foto · {daftar.length}</div>
                <div className="grid grid-cols-3 gap-2">
                  {daftar.map((f) => (
                    <button key={f.key} type="button" onClick={() => setFoto({ url: f.url, label: f.label })} className="group min-w-0 text-left">
                      <img
                        src={f.url}
                        alt={f.label}
                        loading="lazy"
                        decoding="async"
                        className="aspect-[3/4] w-full rounded-tile bg-fill object-cover ring-1 ring-edge transition-opacity group-active:opacity-70"
                      />
                      <div className="mt-1 truncate px-0.5 text-caption text-label-2">{f.label}</div>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              !log._isEmergency && (
                <div className="flex items-center gap-2 px-1 text-footnote text-label-2">
                  <ImageOff className="h-4 w-4" aria-hidden /> Tidak ada foto di absen ini.
                </div>
              )
            )}
          </div>
        )}
      </Sheet>
      <ImagePreviewModal open={!!foto} onClose={() => setFoto(null)} src={foto?.url} title={foto?.label} subtitle={buka ? `${buka.nama} · absen ${buka.jenis.toLowerCase()}` : undefined} zClassName="z-[275]" />
    </>
  );
}

/** Tombol jam absen kecil (ketuk = bukti foto). */
const TombolJam: React.FC<{ log?: any; jenis: "Masuk" | "Pulang"; telat?: boolean; onClick: () => void }> = ({ log, jenis, telat, onClick }) => {
  const Ikon = jenis === "Masuk" ? LogIn : LogOut;
  if (!log) {
    return (
      <span className="inline-flex h-8 w-[68px] items-center justify-center gap-1 rounded-full bg-fill/60 text-footnote text-label-3" aria-label={`Belum absen ${jenis.toLowerCase()}`}>
        <Ikon className="h-3.5 w-3.5" aria-hidden />—
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={`Bukti absen ${jenis.toLowerCase()} ${jamAbsen(log.waktu)}`}
      className={cx(
        "hit-44 inline-flex h-8 w-[68px] items-center justify-center gap-1 rounded-full text-footnote font-semibold tabular-nums transition-colors active:opacity-70",
        telat ? "bg-warning/[0.14] text-warning" : "bg-fill text-label hover:brightness-95"
      )}
    >
      <Ikon className="h-3.5 w-3.5" aria-hidden />
      {jamAbsen(log.waktu)}
    </button>
  );
};

/** Daftar "Masuk hari ini" (owner / super admin). */
export function MasukHariIni({ rekap, className, nama }: { rekap: RekapAbsenHari; className?: string; nama?: (email: string) => string }) {
  const [buka, setBuka] = useState<Buka>(null);
  const namaOf = (em: string) => nama?.(em) || namaDariEmail(em);
  const masuk = rekap.entri.filter((e) => !e.libur || e.masuk);
  const libur = rekap.entri.filter((e) => e.libur && !e.masuk);
  const baris = [...masuk, ...libur];

  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-footnote font-medium text-label-2">
          <Users className="h-4 w-4 text-label-3" aria-hidden />
          Masuk hari ini
        </span>
        <span className="text-caption text-label-3">{masuk.length ? `${masuk.length} orang` : ""}</span>
      </div>
      {baris.length === 0 ? (
        <p className="mt-1.5 text-footnote text-label-3">Belum ada yang absen.</p>
      ) : (
        <div className="mt-1 divide-y divide-sep">
          {baris.map((e: EntriAbsen) => {
            const n = namaOf(e.email);
            const telat = telatMenit(e.masuk);
            return (
              <div key={e.email} className="flex min-h-[48px] items-center gap-2.5 py-1.5">
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-fill text-footnote font-semibold text-label">{n.charAt(0)}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-subhead font-semibold text-label">{n}</div>
                  <div className={cx("truncate text-caption", telat ? "text-warning" : "text-label-2")}>
                    {e.libur && !e.masuk ? "Libur" : shiftPendek(e.shift)}
                    {telat ? ` · telat ${telat} mnt` : ""}
                  </div>
                </div>
                {!(e.libur && !e.masuk) && (
                  <div className="flex shrink-0 gap-1">
                    <TombolJam log={e.masuk} jenis="Masuk" telat={!!telat} onClick={() => setBuka({ log: e.masuk, jenis: "Masuk", nama: n })} />
                    <TombolJam log={e.pulang} jenis="Pulang" onClick={() => setBuka({ log: e.pulang, jenis: "Pulang", nama: n })} />
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
      <BuktiAbsenSheet buka={buka} onClose={() => setBuka(null)} />
    </div>
  );
}
