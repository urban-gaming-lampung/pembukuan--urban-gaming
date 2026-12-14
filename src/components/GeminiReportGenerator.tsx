import { useState } from "react";
import { Check, CheckCircle2, Copy, Package, RotateCcw, Sparkles } from "lucide-react";
import type { MasterStokCategories, StokData } from "../hooks/useStokData";
import { dariYmd } from "../lib/dateLocal";
import { bacaFormatLaporan, buatLaporanRental, simpanFormatLaporan, type FormatLaporan } from "../lib/laporan";
import { buildStokReport } from "../lib/stokReport";
import { HistoryItem } from "../lib/types";
import { Button, Card, Pill, SubTabs, notify } from "../ui";

async function salinTeks(teks: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(teks);
      return true;
    }
  } catch {
    /* fallback execCommand di bawah */
  }
  try {
    const ta = document.createElement("textarea");
    ta.value = teks;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

export default function GeminiReportGenerator({
  history,
  currentDate,
  currentData,
  stokData,
  masterCategories,
  pengurus = false,
}: {
  history: HistoryItem[];
  currentDate: string; // Format YYYY-MM-DD
  currentData?: any;
  stokData?: StokData;
  masterCategories?: MasterStokCategories;
  /** Owner / super admin: boleh memilih format Harian / Bulanan. */
  pengurus?: boolean;
}) {
  const [rentalReport, setRentalReport] = useState("");
  const [usahaReport, setUsahaReport] = useState("");
  const [activePreview, setActivePreview] = useState<"rental" | "usaha">("rental");
  const [loading, setLoading] = useState(false);
  const [format, setFormat] = useState<FormatLaporan>(() => bacaFormatLaporan(pengurus));
  const [copiedRental, setCopiedRental] = useState(false);
  const [copiedUsaha, setCopiedUsaha] = useState(false);

  const hasReport = Boolean(rentalReport || usahaReport);
  const copiedCount = (copiedRental ? 1 : 0) + (copiedUsaha ? 1 : 0);

  const generateLaporan = () => {
    setLoading(true);
    setCopiedRental(false);
    setCopiedUsaha(false);
    setTimeout(() => {
      const anchorDate = dariYmd(currentDate) || new Date();
      const teksRental = buatLaporanRental(history, currentDate, currentData, format);
      const teksUsaha = buildStokReport(
        masterCategories?.jualan || [],
        (stokData?.jualan || {}) as Record<string, Record<string, { jumlah?: number; catatan?: string; dalamPerjalanan?: number }>>,
        anchorDate
      );
      setRentalReport(teksRental);
      setUsahaReport(teksUsaha);
      setActivePreview("rental");
      setLoading(false);
    }, 350);
  };

  const gantiFormat = (f: FormatLaporan) => {
    setFormat(f);
    simpanFormatLaporan(f);
    if (rentalReport) {
      setRentalReport(buatLaporanRental(history, currentDate, currentData, f));
      setCopiedRental(false);
      setActivePreview("rental");
    }
  };

  const resetLaporan = () => {
    setRentalReport("");
    setUsahaReport("");
    setCopiedRental(false);
    setCopiedUsaha(false);
  };

  const handleCopy = async (jenis: "rental" | "usaha") => {
    const teks = jenis === "rental" ? rentalReport : usahaReport;
    if (!teks) return;
    const ok = await salinTeks(teks);
    if (!ok) {
      notify("Gagal menyalin laporan. Coba salin manual dari pratinjau.", "warning");
      return;
    }
    if (jenis === "rental") {
      setCopiedRental(true);
      notify(
        copiedUsaha
          ? "Laporan Rental disalin. Kedua laporan tutup buku sudah lengkap."
          : "Laporan Rental disalin. Jangan lupa salin Laporan Usaha.",
        "positive"
      );
    } else {
      setCopiedUsaha(true);
      notify(
        copiedRental
          ? "Laporan Usaha disalin. Kedua laporan tutup buku sudah lengkap."
          : "Laporan Usaha disalin. Jangan lupa salin Laporan Rental.",
        "positive"
      );
    }
  };

  const activeText = activePreview === "rental" ? rentalReport : usahaReport;

  return (
    <div className="w-full">
      <Card
        variant="hero"
        accent="indigo"
        icon={<Sparkles />}
        iconColor="indigo"
        title="Laporan tutup buku"
        subtitle="Wajib salin 2 laporan sekaligus: Laporan Rental & Laporan Usaha"
        accessory={
          <div className="flex flex-wrap items-center gap-2">
            {hasReport && (
              <Pill
                tone={copiedCount === 2 ? "positive" : copiedCount === 1 ? "warning" : "neutral"}
                icon={copiedCount === 2 ? <CheckCircle2 className="h-3 w-3" /> : undefined}
              >
                {copiedCount}/2 disalin
              </Pill>
            )}
            {!hasReport ? (
              <Button
                variant="filled"
                size="md"
                onClick={generateLaporan}
                loading={loading}
                icon={!loading ? <Sparkles className="w-4 h-4" /> : undefined}
              >
                {loading ? "Menyiapkan..." : "Buat 2 Laporan"}
              </Button>
            ) : (
              <Button variant="gray" size="sm" icon={<RotateCcw className="w-3.5 h-3.5" />} onClick={resetLaporan}>
                Reset
              </Button>
            )}
          </div>
        }
      >
        {pengurus && (
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-subhead font-medium text-label">Format laporan rental</p>
            <p className="text-caption text-label-2">{format === "harian" ? "Hari ini saja: target harian, setoran & pengeluaran hari ini" : "Rekap bulan berjalan per minggu s.d. hari ini"}</p>
          </div>
          <SubTabs<FormatLaporan>
            size="sm"
            ariaLabel="Format laporan rental"
            value={format}
            onChange={gantiFormat}
            options={[
              { key: "harian", label: "Harian" },
              { key: "bulanan", label: "Bulanan" },
            ]}
          />
        </div>
        )}
        {hasReport && (
          <div className={pengurus ? "mt-3 space-y-3" : "space-y-3"}>
            {/* Dua tombol salin wajib */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <Button
                variant={copiedRental ? "gray" : "filled"}
                size="md"
                block
                onClick={() => {
                  setActivePreview("rental");
                  handleCopy("rental");
                }}
                icon={copiedRental ? <Check className="w-4 h-4 text-positive" /> : <Copy className="w-4 h-4" />}
              >
                {copiedRental ? "1. Laporan Rental Disalin" : "1. Salin Laporan Rental"}
              </Button>
              <Button
                variant={copiedUsaha ? "gray" : "filled"}
                size="md"
                block
                onClick={() => {
                  setActivePreview("usaha");
                  handleCopy("usaha");
                }}
                icon={copiedUsaha ? <Check className="w-4 h-4 text-positive" /> : <Package className="w-4 h-4" />}
              >
                {copiedUsaha ? "2. Laporan Usaha Disalin" : "2. Salin Laporan Usaha"}
              </Button>
            </div>

            {/* Pemilih pratinjau Apple segmented control */}
            <SubTabs<"rental" | "usaha">
              size="sm"
              className="w-full"
              ariaLabel="Pratinjau laporan tutup pembukuan"
              value={activePreview}
              onChange={setActivePreview}
              options={[
                { key: "rental", label: copiedRental ? "Laporan Rental ✓" : "Laporan Rental" },
                { key: "usaha", label: copiedUsaha ? "Laporan Usaha ✓" : "Laporan Usaha" },
              ]}
            />

            {/* Pratinjau teks WhatsApp */}
            <div className="rounded-tile apple-tile ring-1 ring-edge overflow-hidden">
              <div className="h-9 apple-bar border-b border-sep flex items-center justify-between px-4">
                <div className="flex items-center gap-1.5 text-caption2 font-semibold uppercase tracking-[0.06em] text-label-3">
                  {activePreview === "rental" ? (
                    <Sparkles aria-hidden className="h-3.5 w-3.5 text-tint" />
                  ) : (
                    <Package aria-hidden className="h-3.5 w-3.5 text-warning" />
                  )}
                  <span>{activePreview === "rental" ? `Laporan Rental · ${format === "harian" ? "Harian" : "Bulanan"}` : "Laporan Stok Usaha (Ready)"}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handleCopy(activePreview)}
                  className="text-caption font-semibold text-tint hover:opacity-80 active:opacity-60"
                >
                  Salin teks ini
                </button>
              </div>
              <textarea
                readOnly
                value={activeText}
                aria-label={activePreview === "rental" ? "Hasil Laporan Rental" : "Hasil Laporan Usaha"}
                className="w-full h-[360px] p-4 sm:p-5 text-[16px] sm:text-footnote leading-relaxed font-mono text-label bg-transparent focus:outline-none resize-none selection:bg-tint/20"
              />
            </div>
          </div>
        )}
      </Card>
    </div>
  );
}
