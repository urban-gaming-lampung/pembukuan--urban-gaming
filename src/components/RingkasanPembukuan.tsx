import { memo } from "react";
import { rupiah } from "../lib/format";
import { Amount, Eyebrow, LineItem, LineList, MARK, usePlatform } from "../ui";

/**
 * Ringkasan pembukuan hari ini — hanya tampilan, angka dari App (SSOT sama dengan Rekap pemasukan).
 * Desktop (macOS 27): tampil di panel Inspector kanan.
 * HP/tablet (iOS 27): tidak melayang (Rekap pemasukan sudah tampil penuh di halaman).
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
  const mac = usePlatform() === "mac";

  if (!mac) return null;

  // Desktop: isi panel kanan (ditempatkan oleh PembukuanTataLetak)
  return (
    <div className="space-y-3">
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
    </div>
  );
}

export default memo(RingkasanPembukuan);
