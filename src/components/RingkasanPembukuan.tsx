import { useEffect } from "react";
import { createPortal } from "react-dom";
import { rpShort, rupiah } from "../lib/format";
import { Amount, Eyebrow, LineItem, LineList, MARK, usePlatform } from "../ui";

/**
 * Ringkasan pembukuan hari ini — hanya tampilan, angka dari App (SSOT sama dengan Rekap pemasukan).
 * HP/tablet (iOS 27): bilah melekat di atas tab bar. Desktop (macOS 27): panel Inspector kanan.
 */
export function RingkasanPembukuan(p: {
  totalHarian: number;
  totalJajanan: number;
  totalJasaAks: number;
  totalSewa: number;
  totalPengeluaran: number;
  totalCash: number;
  totalTransfer: number;
  pendapatanBersih: number;
  tampil: { harian?: boolean; jajanan?: boolean; jasaAks?: boolean; sewa?: boolean };
  tanggal: string;
}) {
  const platform = usePlatform();
  const mac = platform === "mac";

  // Ruang ekstra di bawah halaman HP supaya bilah tidak menutupi konten terakhir
  useEffect(() => {
    if (mac) return;
    const el = document.documentElement;
    el.style.setProperty("--ruang-bawah-ekstra", "56px");
    return () => {
      el.style.removeProperty("--ruang-bawah-ekstra");
    };
  }, [mac]);

  if (mac) {
    const host = typeof document !== "undefined" ? document.getElementById("mac-inspector") : null;
    if (!host) return null;
    return createPortal(
      <div className="space-y-4 px-4 py-4">
        <div>
          <Eyebrow>Ringkasan · {p.tanggal}</Eyebrow>
          <Amount value={p.pendapatanBersih} size="title2" signed tone="auto" className="mt-1 block" />
          <p className="text-caption text-label-2">Pendapatan bersih hari ini</p>
        </div>
        <div className="overflow-hidden rounded-tile bg-surface ring-1 ring-edge">
          <LineList>
            {p.tampil.sewa !== false && <LineItem label="Sewa" value={rupiah(p.totalSewa)} />}
            {p.tampil.harian !== false && <LineItem label="Harian" value={rupiah(p.totalHarian)} />}
            {p.tampil.jajanan !== false && <LineItem label="Jajanan" value={rupiah(p.totalJajanan)} />}
            {p.tampil.jasaAks !== false && <LineItem label="Jasa & aksesoris" value={rupiah(p.totalJasaAks)} />}
            <LineItem label="Pengeluaran" value={`−${rupiah(p.totalPengeluaran)}`} />
          </LineList>
        </div>
        <div className="overflow-hidden rounded-tile bg-surface ring-1 ring-edge">
          <LineList>
            <LineItem label="Cash" dot={MARK.tunai} value={rupiah(p.totalCash)} />
            <LineItem label="Transfer" dot={MARK.transfer} value={rupiah(p.totalTransfer)} />
          </LineList>
        </div>
        <p className="text-caption text-label-3">Simpan: Ctrl+S / ⌘S</p>
      </div>,
      host
    );
  }

  return (
    <button
      type="button"
      onClick={() => document.getElementById("section-rekap")?.scrollIntoView({ behavior: "smooth", block: "start" })}
      aria-label={`Ringkasan: cash ${rupiah(p.totalCash)}, transfer ${rupiah(p.totalTransfer)}, bersih ${rupiah(p.pendapatanBersih)}. Ketuk untuk lihat rekap.`}
      className="fixed inset-x-0 z-[39] mx-auto flex w-[calc(100%-32px)] max-w-md items-center justify-between gap-2 rounded-full apple-glass border border-[var(--ui-glass-border)] px-4 py-2 shadow-card md:hidden bottom-[calc(80px+max(10px,env(safe-area-inset-bottom)))]"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-caption tabular-nums text-label-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: MARK.tunai }} aria-hidden />
        Cash <strong className="font-semibold text-label">{rpShort(p.totalCash)}</strong>
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-caption tabular-nums text-label-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: MARK.transfer }} aria-hidden />
        TF <strong className="font-semibold text-label">{rpShort(p.totalTransfer)}</strong>
      </span>
      <span className="flex min-w-0 items-center gap-1 text-caption tabular-nums text-label-2">
        Bersih <Amount value={p.pendapatanBersih} size="footnote" short signed tone="auto" />
      </span>
    </button>
  );
}

export default RingkasanPembukuan;
