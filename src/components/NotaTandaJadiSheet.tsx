import React, { useEffect, useState } from "react";
import { CheckCircle2, ClipboardCheck, Download, PlusCircle, Printer, Wrench } from "lucide-react";
import { commitPosSale, PosSale } from "../lib/posSales";
import { buildNotaPdf, notaFileName, preloadNotaAssets, printNotaThermal } from "../lib/posReceipt";
import { rapikanWa } from "../lib/wa";
import { NotaActionButtons, NotaPreview, useNotaActions } from "./PosCheckoutSheet";
import { Button, Card, Eyebrow, Footnote, IconBadge, Notice, Sheet, TextAreaField, TextField } from "../ui";

const PRESET_LAYANAN = [
  "Servis PS4",
  "Servis PS3",
  "Servis PS5",
  "Servis Stik PS4",
  "Servis Stik PS3",
  "Servis Stik PS5",
  "Cek / Diagnosa Unit",
];

type Props = {
  open: boolean;
  onClose: () => void;
  kasirNama: string;
};

/**
 * NOTA TANDA JADI (Quick Sheet) — buat nota tanda terima / tanda jadi tanpa harga terlebih dahulu
 * (mis. servis PS, cek unit, penitipan perbaikan) langsung dari menu POS tanpa perlu isi keranjang.
 */
const NotaTandaJadiSheet: React.FC<Props> = ({ open, onClose, kasirNama }) => {
  const [pembeli, setPembeli] = useState("");
  const [pembeliWa, setPembeliWa] = useState("");
  const [layanan, setLayanan] = useState("");
  const [kelengkapan, setKelengkapan] = useState("");
  const [keluhan, setKeluhan] = useState("");
  const [saving, setSaving] = useState<"" | "thermal" | "pdf" | "none">("");
  const [error, setError] = useState("");
  const [sale, setSale] = useState<PosSale | null>(null);
  const actions = useNotaActions(sale);

  useEffect(() => {
    if (open) preloadNotaAssets();
  }, [open]);

  const reset = () => {
    setPembeli("");
    setPembeliWa("");
    setLayanan("");
    setKelengkapan("");
    setKeluhan("");
    setSaving("");
    setError("");
    setSale(null);
    actions.setMsg("");
  };

  const close = () => {
    if (saving) return;
    if (sale) reset();
    onClose();
  };

  const simpan = async (mode: "thermal" | "pdf" | "none") => {
    if (saving) return;
    const judulLayanan = layanan.trim();
    if (!judulLayanan) {
      setError("Isi nama unit / layanan terlebih dahulu (mis. Servis PS4 Slim 500GB).");
      return;
    }
    setSaving(mode);
    setError("");

    const infoNota: { l: string; r: string }[] = [];
    if (kelengkapan.trim()) infoNota.push({ l: "Kelengkapan", r: kelengkapan.trim() });
    if (keluhan.trim()) infoNota.push({ l: "Keluhan / Catatan", r: keluhan.trim() });

    let created: PosSale;
    try {
      created = await commitPosSale(
        {
          kasirNama,
          pembeli: pembeli.trim() || "Pelanggan",
          pembeliWa: rapikanWa(pembeliWa) || undefined,
          metode: "CASH",
          items: [
            {
              id: `tj_${Date.now()}`,
              nama: judulLayanan,
              kategori: "SERVIS",
              subkategori: null,
              platform: null,
              harga: 0,
              qty: 1,
              subtotal: 0,
              stokRef: null,
            },
          ],
          subtotal: 0,
          diskonPersen: 0,
          diskon: 0,
          total: 0,
          ...(infoNota.length ? { infoNota } : {}),
        },
        { tandaJadi: true }
      );
    } catch (e: any) {
      setError("Gagal menyimpan nota tanda jadi: " + (e?.message || e));
      setSaving("");
      return;
    }

    setSale(created);
    try {
      if (mode === "pdf") (await buildNotaPdf(created)).save(notaFileName(created));
      if (mode === "thermal") {
        const r = await printNotaThermal(created);
        actions.setMsg(
          r === "bluetooth"
            ? "Nota terkirim ke printer"
            : r === "rawbt"
              ? "Nota dibuka di aplikasi RawBT"
              : "Cetak dibatalkan — ketuk Cetak Thermal untuk mencoba lagi."
        );
      }
    } catch (e: any) {
      actions.setMsg((e?.message || String(e)) + " — nota tetap tersimpan.");
    }
    setSaving("");
  };

  const footer = !sale ? (
    <div className="space-y-2">
      {error && <Notice tone="negative">{error}</Notice>}
      <div className="grid grid-cols-2 gap-2">
        <Button
          variant="filled"
          size="lg"
          loading={saving === "thermal"}
          disabled={!!saving || !layanan.trim()}
          icon={<Printer />}
          onClick={() => simpan("thermal")}
        >
          Cetak Struk
        </Button>
        <Button
          variant="tinted"
          size="lg"
          loading={saving === "pdf"}
          disabled={!!saving || !layanan.trim()}
          icon={<Download />}
          onClick={() => simpan("pdf")}
        >
          Nota PDF
        </Button>
      </div>
      <Button
        variant="plain"
        size="sm"
        block
        disabled={!!saving || !layanan.trim()}
        onClick={() => simpan("none")}
        className="text-label-2"
      >
        {saving === "none" ? "Menyimpan…" : "Simpan tanpa cetak"}
      </Button>
      <p className="text-caption2 text-center text-label-3">
        Harga belum ditentukan · tidak memotong stok &amp; tidak masuk omzet sebelum nota final dibuat.
      </p>
    </div>
  ) : (
    <div className="space-y-2">
      <NotaActionButtons sale={sale} actions={actions} />
      <Button variant="filled" size="lg" block icon={<PlusCircle />} onClick={reset}>
        Buat Tanda Jadi Baru
      </Button>
    </div>
  );

  return (
    <Sheet
      open={open}
      onClose={close}
      size="sm"
      variant="grouped"
      zClassName="z-[255]"
      icon={sale ? <CheckCircle2 /> : <ClipboardCheck />}
      iconColor={sale ? "green" : "blue"}
      title={sale ? "Nota Tanda Jadi Tersimpan" : "Buat Nota Tanda Jadi"}
      subtitle={sale ? `${sale.noNota} · Harga menyusul` : `Belum ada harga (mis. servis PS) · kasir ${kasirNama}`}
      footer={footer}
    >
      {!sale ? (
        <div className="space-y-3">
          <div className="rounded-card bg-action text-action-label px-4 py-3.5 shadow-card">
            <div className="flex items-center gap-2 text-caption2 font-semibold uppercase tracking-[0.06em] opacity-75">
              <Wrench className="w-3.5 h-3.5" />
              <span>Nota Tanda Jadi</span>
            </div>
            <div className="text-title2 font-bold tracking-tight mt-1">Harga Menyusul</div>
            <p className="text-caption mt-1 opacity-80">
              Cocok untuk servis PS, cek kerusakan, atau penitipan barang yang biayanya ditentukan setelah pengecekan.
            </p>
          </div>

          <Card bodyClassName="space-y-3">
            <Eyebrow>Unit / Layanan</Eyebrow>
            <div className="flex flex-wrap gap-1.5">
              {PRESET_LAYANAN.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => {
                    setLayanan(p);
                    setError("");
                  }}
                  className={`hit-44 h-8 rounded-full px-3 text-caption font-semibold transition-colors ${
                    layanan === p
                      ? "bg-action text-action-label"
                      : "bg-fill text-label-2 hover:text-label"
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
            <TextField
              label="Nama unit / layanan"
              required
              placeholder="Misal: Servis PS4 Slim 500GB (tidak tampil)"
              value={layanan}
              onChange={(e) => {
                setLayanan(e.target.value);
                setError("");
              }}
            />
            <TextField
              label="Kelengkapan (opsional)"
              placeholder="Misal: Unit PS4 + 1 stik hitam + kabel power"
              value={kelengkapan}
              onChange={(e) => setKelengkapan(e.target.value)}
            />
            <TextAreaField
              label="Keluhan / catatan (opsional)"
              rows={2}
              placeholder="Misal: Lampu biru kedip, cek IC HDMI / hardisk"
              value={keluhan}
              onChange={(e) => setKeluhan(e.target.value)}
            />
          </Card>

          <Card bodyClassName="space-y-3">
            <Eyebrow>Data Pelanggan</Eyebrow>
            <TextField
              label="Nama pelanggan"
              placeholder="Kosong = Pelanggan"
              value={pembeli}
              onChange={(e) => setPembeli(e.target.value)}
            />
            <TextField
              label="No. WhatsApp (opsional)"
              inputMode="tel"
              placeholder="08xx (untuk kirim PDF nota via WA)"
              value={pembeliWa}
              onChange={(e) => setPembeliWa(e.target.value)}
            />
            <Footnote>
              Nota tersimpan di daftar Belum Lunas › Tanda Jadi agar mudah dicetak ulang atau dikirim ke WhatsApp pelanggan.
            </Footnote>
          </Card>
        </div>
      ) : (
        <div className="space-y-3">
          {actions.msg && <Notice tone="info">{actions.msg}</Notice>}
          <div className="rounded-card apple-tile ring-1 ring-edge p-3">
            <NotaPreview sale={sale} />
          </div>
        </div>
      )}
    </Sheet>
  );
};

export default NotaTandaJadiSheet;
