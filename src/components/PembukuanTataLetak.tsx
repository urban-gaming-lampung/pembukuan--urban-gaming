import React, { useState } from "react";
import { InspectorIsi, SubTabs, ToolbarSlot, useInspector, usePlatform } from "../ui";

/**
 * Susunan halaman Pembukuan — hanya tata letak, semua isi & data dari App (tidak berubah).
 *
 * HP/tablet (iOS 27): urutan lama — Input → Challenge & Catatan admin → tabel → Pengeluaran/Setoran → Rekap → Riwayat.
 * Desktop (macOS 27): toolbar [Hari ini | Riwayat]; panel kanan = Absensi & toko + Ringkasan hari ini;
 *   halaman = tabel rincian lebar penuh → Pengeluaran/Setoran → Catatan admin & Challenge.
 *   Bila panel kanan disembunyikan, Input & Rekap kembali tampil di halaman.
 */
export function PembukuanTataLetak(p: {
  input: React.ReactElement;
  challenge: React.ReactNode;
  catatan: React.ReactNode;
  tabel: React.ReactNode;
  keluar: React.ReactNode;
  rekap: React.ReactNode;
  ringkasan: React.ReactNode;
  riwayat: React.ReactNode;
}) {
  const mac = usePlatform() === "mac";
  const { terlihat: panelKanan } = useInspector();
  const [tampilan, setTampilan] = useState<"hari" | "riwayat">("hari");

  if (!mac) {
    return (
      <div className="space-y-5 sm:space-y-6 animate-in fade-in slide-in-from-bottom-4 duration-500 ease-out fill-mode-both">
        <div id="section-input">{p.input}</div>
        <div id="section-rincian" className="space-y-5 sm:space-y-6">
          {p.challenge}
          {p.catatan}
          {p.tabel}
        </div>
        {p.keluar}
        <div id="section-rekap">{p.rekap}</div>
        {p.ringkasan}
        {p.riwayat}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <ToolbarSlot>
        <SubTabs<"hari" | "riwayat">
          ariaLabel="Tampilan pembukuan"
          value={tampilan}
          onChange={setTampilan}
          options={[
            { key: "hari", label: "Hari ini" },
            { key: "riwayat", label: "Riwayat" },
          ]}
        />
      </ToolbarSlot>

      {panelKanan && (
        <InspectorIsi bawaan>
          <div id="section-input" className="space-y-3 p-3">
            {React.cloneElement(p.input, { panel: true })}
            {p.ringkasan}
          </div>
        </InspectorIsi>
      )}

      {tampilan === "hari" ? (
        <>
          {!panelKanan && <div id="section-input">{p.input}</div>}
          <div id="section-rincian" className="space-y-4">
            {p.tabel}
          </div>
          {p.keluar}
          {!panelKanan && <div id="section-rekap">{p.rekap}</div>}
          {p.catatan}
          {p.challenge}
        </>
      ) : (
        p.riwayat
      )}
    </div>
  );
}

export default PembukuanTataLetak;
