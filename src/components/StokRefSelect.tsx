import React from "react";
import { Check, ChevronsUpDown } from "lucide-react";
import { cx, ListGroup, SearchField, Sheet } from "../ui";
import type { StokItemValue, StokKategori } from "../hooks/useStokData";
import { PILIH_SAAT_CHECKOUT, StokRef } from "../lib/posSales";
import { kunciStok } from "../lib/stokJualan";

const AUTO = "__auto__";
const encode = (r?: StokRef | null) => (r ? kunciStok(r) : "");
const decode = (v: string): StokRef | null => {
  if (!v) return null;
  const [kategori, item] = v.split("||");
  return { kategori, item };
};

/** Barang yang dirujuk masih ada di master stok? */
export const refAda = (r: StokRef, categories: StokKategori[]) => {
  const c = categories.find((x) => x.kategori === r.kategori);
  return !!c && (r.item === PILIH_SAAT_CHECKOUT || c.items.includes(r.item));
};

/**
 * Pilihan barang stok (dipakai di form produk & lembar Hubungkan Stok).
 * `allowAuto`: tampilkan opsi "Otomatis" (value undefined = sistem yang menentukan / membuat barang stok).
 * `dipakai`: "KATEGORI||ITEM" -> nama produk lain yang sudah memakai barang itu. Barang tersebut tidak bisa
 *   dipilih (1 produk = 1 barang stok), kecuali yang sedang terpilih.
 */
export const StokRefSelect: React.FC<{
  value?: StokRef | null;
  onChange: (r: StokRef | null | undefined) => void;
  categories: StokKategori[];
  data?: Record<string, Record<string, StokItemValue>>;
  className?: string;
  allowAuto?: boolean;
  dipakai?: Record<string, string>;
}> = ({ value, onChange, categories, data, className, allowAuto, dipakai }) => {
  // Bukan <select> bawaan: tombol seperti kolom isian → lembar daftar ber-grup dengan pencarian (iOS/macOS)
  const [buka, setBuka] = React.useState(false);
  const [cari, setCari] = React.useState("");
  const kunci = value === undefined && allowAuto ? AUTO : encode(value);
  const sisa = (k: string, it: string) => {
    const n = data?.[k]?.[it]?.jumlah;
    return typeof n === "number" ? `sisa ${n}` : "belum dihitung";
  };
  const labelAktif =
    kunci === AUTO
      ? "Otomatis — sistem hubungkan / buat barang stok"
      : !value
        ? "Tidak dihubungkan (stok tidak berkurang)"
        : value.item === PILIH_SAAT_CHECKOUT
          ? `${value.kategori} › pilih varian saat checkout`
          : `${value.kategori} › ${value.item}`;
  const q = cari.trim().toLowerCase();
  const pilih = (r: StokRef | null | undefined) => {
    onChange(r);
    setBuka(false);
    setCari("");
  };
  const Baris: React.FC<{ aktif: boolean; label: string; sub?: string; disabled?: boolean; onClick: () => void }> = ({ aktif, label, sub, disabled, onClick }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="group/row flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill disabled:opacity-40 desk:hover:bg-fill/60"
    >
      <span className="flex min-h-[48px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2 group-last/row:border-b-0 desk:min-h-[30px] desk:py-1">
        <span className="min-w-0 flex-1">
          <span className="block text-callout text-label desk:text-body">{label}</span>
          {sub && <span className="block text-caption text-label-2">{sub}</span>}
        </span>
        {aktif && <Check className="h-4 w-4 shrink-0 text-tint" aria-hidden />}
      </span>
    </button>
  );
  return (
    <>
      <button
        type="button"
        onClick={() => setBuka(true)}
        aria-haspopup="dialog"
        className={cx(
          "flex w-full items-center justify-between gap-2 text-left",
          className || "h-11 rounded-field bg-fill px-3 text-[16px] font-semibold text-label sm:text-footnote desk:h-[26px] desk:rounded-md desk:px-2 desk:text-body"
        )}
      >
        <span className="min-w-0 flex-1 truncate">{labelAktif}</span>
        <ChevronsUpDown className="h-4 w-4 shrink-0 text-label-2" aria-hidden />
      </button>
      <Sheet open={buka} onClose={() => { setBuka(false); setCari(""); }} title="Barang stok" subtitle="Dipotong saat nota dicetak" size="md" zClassName="z-[340]">
        <div className="space-y-4">
          <SearchField value={cari} onChange={setCari} placeholder="Cari barang stok" />
          {!q && (
            <ListGroup>
              {allowAuto && <Baris aktif={kunci === AUTO} label="Otomatis" sub="Sistem hubungkan / buat barang stok" onClick={() => pilih(undefined)} />}
              <Baris aktif={kunci === ""} label="Tidak dihubungkan" sub="Stok tidak berkurang" onClick={() => pilih(null)} />
            </ListGroup>
          )}
          {categories.map((c) => {
            const items = c.items.filter((it) => !q || it.toLowerCase().includes(q) || c.kategori.toLowerCase().includes(q));
            const varian = !q || c.kategori.toLowerCase().includes(q);
            if (!items.length && !varian) return null;
            return (
              <section key={c.kategori} className="space-y-1.5">
                <div className="px-4 text-footnote font-semibold uppercase tracking-wide text-label-2 desk:px-1 desk:normal-case desk:tracking-normal">{c.kategori}</div>
                <ListGroup>
                  {varian && (
                    <Baris
                      aktif={kunci === `${c.kategori}||${PILIH_SAAT_CHECKOUT}`}
                      label="Pilih varian saat checkout"
                      onClick={() => pilih({ kategori: c.kategori, item: PILIH_SAAT_CHECKOUT })}
                    />
                  )}
                  {items.map((it) => {
                    const k = `${c.kategori}||${it}`;
                    const milik = dipakai?.[k];
                    return (
                      <Baris
                        key={it}
                        aktif={kunci === k}
                        label={it}
                        sub={`${sisa(c.kategori, it)}${milik ? ` · dipakai ${milik}` : ""}`}
                        disabled={!!milik && kunci !== k}
                        onClick={() => pilih({ kategori: c.kategori, item: it })}
                      />
                    );
                  })}
                </ListGroup>
              </section>
            );
          })}
        </div>
      </Sheet>
    </>
  );
};
