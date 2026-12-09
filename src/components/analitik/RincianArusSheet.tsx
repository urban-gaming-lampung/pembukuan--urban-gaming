import React, { useEffect, useMemo, useState } from "react";
import { ChevronRight, Plus, Receipt } from "lucide-react";
import type { PosSale } from "../../lib/posSales";
import { dariYmd } from "../../lib/dateLocal";
import { rpShort, rupiah } from "../../lib/format";
import {
  AKSEN_TILE,
  Amount,
  Button,
  EmptyState,
  MARK,
  PALET_SERI,
  Pill,
  SearchField,
  Sheet,
  SplitBar,
} from "../../ui";

export type ItemArusRincian = {
  id: string;
  tanggal: string;
  timestamp?: number;
  judul: string;
  sub?: string;
  kategori: string;
  nominal: number;
  arah?: "masuk" | "keluar" | "netral" | "prive";
  metode?: "TRANSFER" | "CASH";
  badge?: string;
  /** Click-through ke NotaDetailSheet bila item berasal dari Nota POS */
  posSale?: PosSale;
  /** Aksi kustom saat baris diketuk */
  onRowClick?: () => void;
};

export type RincianArusSpec = {
  title: string;
  subtitle?: string;
  totalAmount: number;
  totalTone?: "positive" | "negative" | "auto" | "neutral";
  totalLabel?: string;
  /** Opsional: segmen kustom untuk SplitBar atas (mis. Modal / Biaya / Laba) */
  splitSegments?: { key: string; label: string; value: number; color: string; note?: string }[];
  /** Kategori awal yang otomatis terpilih saat sheet dibuka */
  initialCategory?: string | null;
  items: ItemArusRincian[];
  emptyLabel?: string;
  hint?: string;
  /** Tombol aksi monokrom tambahan di footer (mis. "+ Tarik profit") */
  extraAction?: { label: string; onClick: () => void };
};

const fmtTanggal = (tgl: string): string => {
  const clean = String(tgl || "").slice(0, 10);
  const d = dariYmd(clean);
  if (!d) return tgl || "-";
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short" });
};

/**
 * LEMBAR RINCIAN DRILL-DOWN TERPADU (SSOT) — dipakai di Analitik Keseluruhan, Rental, dan Usaha.
 * macOS & iPad mendatar: tampil di #mac-inspector (panel kanan).
 * iOS / HP: tampil sebagai Bottom Sheet lapisan kedua.
 */
export const RincianArusSheet: React.FC<{
  spec: RincianArusSpec | null;
  onClose: () => void;
  onOpenPosSale?: (sale: PosSale) => void;
  /** Sembunyikan sementara di Inspector macOS saat lembar anak (mis. Nota / Catat Prive) sedang aktif. */
  suppressed?: boolean;
}> = ({ spec, onClose, onOpenPosSale, suppressed = false }) => {
  const [selectedCat, setSelectedCat] = useState<string | null>(null);
  const [cari, setCari] = useState("");
  const [showN, setShowN] = useState(40);

  useEffect(() => {
    if (!spec) return;
    setSelectedCat(spec.initialCategory ?? null);
    setCari("");
    setShowN(40);
  }, [spec]);

  const categories = useMemo(() => {
    if (!spec) return [];
    const m = new Map<string, { name: string; total: number; count: number }>();
    spec.items.forEach((it) => {
      const k = it.kategori || "Lainnya";
      const cur = m.get(k) || { name: k, total: 0, count: 0 };
      cur.total += Math.abs(it.nominal);
      cur.count += 1;
      m.set(k, cur);
    });
    return Array.from(m.values()).sort((a, b) => b.total - a.total);
  }, [spec]);

  const filtered = useMemo(() => {
    if (!spec) return [];
    const q = cari.trim().toLowerCase();
    return spec.items
      .filter((it) => !selectedCat || (it.kategori || "Lainnya") === selectedCat)
      .filter(
        (it) =>
          !q ||
          (it.judul || "").toLowerCase().includes(q) ||
          (it.sub || "").toLowerCase().includes(q) ||
          (it.kategori || "").toLowerCase().includes(q)
      )
      .sort(
        (a, b) =>
          String(b.tanggal || "").localeCompare(String(a.tanggal || "")) ||
          (b.timestamp || 0) - (a.timestamp || 0)
      );
  }, [spec, selectedCat, cari]);

  const filteredTotal = useMemo(() => {
    if (!spec) return 0;
    if (!selectedCat && !cari.trim()) return spec.totalAmount;
    return filtered.reduce((acc, it) => {
      if (it.arah === "keluar") return acc - Math.abs(it.nominal);
      if (it.arah === "masuk") return acc + Math.abs(it.nominal);
      return acc + it.nominal;
    }, 0);
  }, [spec, selectedCat, cari, filtered]);

  const autoSplitSegments = useMemo(() => {
    if (!spec) return [];
    if (spec.splitSegments && spec.splitSegments.length > 0) return spec.splitSegments;
    if (categories.length < 2) return [];
    const top = categories.slice(0, 4);
    const sisa = categories.slice(4).reduce((s, c) => s + c.total, 0);
    const out: { key: string; label: string; value: number; color: string; note?: string }[] = top.map((c, idx) => ({
      key: c.name,
      label: c.name,
      value: c.total,
      color: PALET_SERI[idx % PALET_SERI.length],
      note: rpShort(c.total),
    }));
    if (sisa > 0) {
      out.push({
        key: "__lainnya",
        label: "Lainnya",
        value: sisa,
        color: MARK.netral.dark,
        note: rpShort(sisa),
      });
    }
    return out;
  }, [spec, categories]);

  const hasPosLink = useMemo(() => Boolean(onOpenPosSale && filtered.some((x) => x.posSale)), [filtered, onOpenPosSale]);
  const showAmount = selectedCat || cari.trim() ? filteredTotal : spec?.totalAmount ?? 0;
  const amountTone =
    spec?.totalTone === "auto"
      ? "auto"
      : spec?.totalTone === "positive"
      ? "positive"
      : spec?.totalTone === "negative"
      ? "negative"
      : "neutral";

  return (
    <Sheet
      open={Boolean(spec) && !suppressed}
      onClose={onClose}
      inspector
      size="md"
      title={spec?.title || "Rincian"}
      subtitle={spec?.subtitle || `${spec?.items.length || 0} transaksi`}
      footer={
        spec?.extraAction ? (
          <div className="space-y-2">
            <Button variant="filled" size="lg" block icon={<Plus />} onClick={spec.extraAction.onClick}>
              {spec.extraAction.label}
            </Button>
            <Button variant="gray" size="md" block onClick={onClose}>
              Tutup
            </Button>
          </div>
        ) : (
          <Button variant="gray" size="lg" block onClick={onClose}>
            Tutup
          </Button>
        )
      }
    >
      {spec && (
        <div className="space-y-3.5">
          {/* Kartu ringkasan atas + SplitBar proporsi */}
          <div className="rounded-tile apple-tile p-3.5 space-y-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-caption font-medium text-label-2">
                {selectedCat ? selectedCat : spec.totalLabel || "Total periode"}
              </span>
              <Amount
                value={showAmount}
                size="title3"
                tone={amountTone}
                signed={amountTone === "auto"}
              />
            </div>
            {autoSplitSegments.length > 0 && !selectedCat && (
              <SplitBar
                ariaLabel={`Proporsi ${spec.title}`}
                segments={autoSplitSegments}
              />
            )}
          </div>

          {/* Filter kategori horizontal tanpa scrollbar (monokrom aktif) */}
          {categories.length > 1 && (
            <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 no-scrollbar">
              <button
                type="button"
                onClick={() => setSelectedCat(null)}
                className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-caption font-medium transition ${
                  selectedCat === null
                    ? "bg-action text-action-label font-semibold"
                    : "bg-fill text-label-2 hover:text-label"
                }`}
              >
                Semua ({spec.items.length})
              </button>
              {categories.map((c) => {
                const aktif = selectedCat === c.name;
                return (
                  <button
                    key={c.name}
                    type="button"
                    onClick={() => setSelectedCat(aktif ? null : c.name)}
                    className={`h-8 shrink-0 whitespace-nowrap rounded-full px-3 text-caption font-medium transition ${
                      aktif
                        ? "bg-action text-action-label font-semibold"
                        : "bg-fill text-label-2 hover:text-label"
                    }`}
                  >
                    {c.name} ({c.count})
                  </button>
                );
              })}
            </div>
          )}

          {/* Pencarian cepat bila daftar panjang */}
          {spec.items.length > 8 && (
            <SearchField value={cari} onChange={setCari} placeholder="Cari nama, nota, atau kategori" />
          )}

          {/* Daftar transaksi kronologis */}
          {filtered.length === 0 ? (
            <EmptyState icon={<Receipt />} title={cari ? "Tidak ditemukan" : "Belum ada data"}>
              {spec.emptyLabel || "Tidak ada transaksi yang cocok pada periode ini."}
            </EmptyState>
          ) : (
            <div className="overflow-hidden rounded-tile apple-tile">
              <div className="divide-y divide-sep">
                {filtered.slice(0, showN).map((it) => {
                  const clickable = Boolean((it.posSale && onOpenPosSale) || it.onRowClick);
                  const arah = it.arah || (it.nominal < 0 ? "keluar" : "masuk");
                  const colorCls =
                    arah === "masuk"
                      ? "text-positive"
                      : arah === "keluar"
                      ? "text-negative"
                      : arah === "prive"
                      ? AKSEN_TILE.indigo.iconText
                      : "text-label";
                  const prefix =
                    arah === "masuk" && it.nominal > 0
                      ? "+"
                      : arah === "keluar" && it.nominal > 0
                      ? "−"
                      : arah === "prive" && it.nominal > 0
                      ? "−"
                      : "";
                  const nominalText = `${prefix}${rupiah(Math.abs(it.nominal))}`;

                  const isi = (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-subhead font-semibold text-label">{it.judul}</span>
                          {it.badge && (
                            <Pill
                              tone="neutral"
                              color={it.arah === "prive" ? "indigo" : undefined}
                              className="shrink-0"
                            >
                              {it.badge}
                            </Pill>
                          )}
                        </div>
                        <div className="mt-0.5 truncate text-caption text-label-2">
                          {fmtTanggal(it.tanggal)}
                          {it.metode ? ` · ${it.metode === "TRANSFER" ? "Transfer" : "Tunai"}` : ""}
                          {it.sub ? ` · ${it.sub}` : ""}
                        </div>
                      </div>
                      <span className={`shrink-0 text-subhead font-semibold tabular-nums ${colorCls}`}>
                        {nominalText}
                      </span>
                      {clickable && <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />}
                    </>
                  );

                  if (clickable) {
                    return (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => {
                          if (it.onRowClick) it.onRowClick();
                          else if (it.posSale && onOpenPosSale) onOpenPosSale(it.posSale);
                        }}
                        className="flex w-full items-center gap-2.5 px-3.5 py-2.5 text-left transition-colors hover:bg-fill/60 active:bg-fill"
                      >
                        {isi}
                      </button>
                    );
                  }
                  return (
                    <div key={it.id} className="flex w-full items-center gap-2.5 px-3.5 py-2.5">
                      {isi}
                    </div>
                  );
                })}
              </div>
              {filtered.length > showN && (
                <div className="border-t border-sep p-2.5">
                  <Button variant="gray" size="sm" block onClick={() => setShowN((n) => n + 40)}>
                    Tampilkan lebih banyak ({filtered.length - showN})
                  </Button>
                </div>
              )}
            </div>
          )}

          {(spec.hint || hasPosLink) && (
            <p className="rounded-tile bg-fill/60 px-3 py-2 text-caption text-label-2 leading-relaxed">
              {spec.hint || "Ketuk baris Nota POS berpanah (›) untuk langsung membuka pratinjau nota & bukti transfer."}
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
};
