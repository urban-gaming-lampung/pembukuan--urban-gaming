import React, { useEffect, useState } from "react";
import { InspectorIsi, SubTabs, ToolbarSlot, useInspector, usePlatform } from "../ui";

/**
 * Susunan halaman Pembukuan — hanya tata letak, semua isi & data dari App (tidak berubah).
 *
 * HP/tablet (iOS 27): urutan lama — Input → Challenge & Catatan admin → tabel → Pengeluaran/Setoran → Rekap → Riwayat.
 * Desktop (macOS 27): toolbar [Hari ini | Riwayat]; panel kanan = Absensi & toko + Ringkasan hari ini;
 *   halaman = tabel rincian lebar penuh → Pengeluaran/Setoran → Catatan admin & Challenge.
 *   Bila panel kanan disembunyikan, Input & Rekap kembali tampil di halaman.
 */
/** Permintaan membuka riwayat pembukuan (dari halaman lain), sekali pakai. */
export const EVENT_BUKA_RIWAYAT = "urban:buka-riwayat-pembukuan";
function ambilPermintaanRiwayat() {
  const w = window as any;
  const ada = !!w.__urbanBukaRiwayat;
  w.__urbanBukaRiwayat = false;
  if (ada) w.__urbanScrollRiwayat = true;
  return ada;
}

export function PembukuanTataLetak(p: {
  /** Kalender shift (format 3 orang beta) — di atas Input; kosong = tata letak lama */
  jadwal?: React.ReactNode;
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
  // Dibuka dari Analitik › Rental ("Buka riwayat pembukuan") → langsung ke riwayat
  const [tampilan, setTampilan] = useState<"hari" | "riwayat">(() => (ambilPermintaanRiwayat() ? "riwayat" : "hari"));
  useEffect(() => {
    const timer: number[] = [];
    // HP: gulir ke riwayat setelah halaman (dan gulir-ke-atas pergantian tab) selesai
    const gulir = () => {
      [500, 1100].forEach((ms) =>
        timer.push(window.setTimeout(() => document.getElementById("section-history")?.scrollIntoView({ behavior: "smooth", block: "start" }), ms))
      );
    };
    if (!mac && (window as any).__urbanScrollRiwayat) {
      (window as any).__urbanScrollRiwayat = false;
      gulir();
    }
    // Halaman Pembukuan sudah terpasang (tidak dipasang ulang) → dengarkan permintaan langsung
    const buka = () => {
      (window as any).__urbanBukaRiwayat = false;
      if (mac) setTampilan("riwayat");
      else gulir();
    };
    window.addEventListener(EVENT_BUKA_RIWAYAT, buka);
    return () => {
      window.removeEventListener(EVENT_BUKA_RIWAYAT, buka);
      timer.forEach((t) => window.clearTimeout(t));
    };
  }, [mac]);

  if (!mac) {
    return (
      <div className="space-y-5 sm:space-y-6 animate-in fade-in">
        {p.jadwal ? (
          <div id="section-input" className="space-y-2">
            {p.jadwal}
            {p.input}
          </div>
        ) : (
          <div id="section-input">{p.input}</div>
        )}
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
            {p.jadwal}
            {React.cloneElement(p.input, { panel: true })}
            {p.ringkasan}
          </div>
        </InspectorIsi>
      )}

      {tampilan === "hari" ? (
        <>
          {!panelKanan && (
            <div id="section-input" className={p.jadwal ? "space-y-2" : undefined}>
              {p.jadwal}
              {p.input}
            </div>
          )}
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
