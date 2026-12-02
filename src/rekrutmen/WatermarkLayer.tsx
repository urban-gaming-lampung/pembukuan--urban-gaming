import React, { useMemo } from "react";

/**
 * Watermark halus berulang di latar kartu soal (nama pelamar + 4 digit WA + kode sesi).
 * Tujuannya: mengganggu pemindaian OCR foto HP ke-2 dan melacak sumber bila soal disebar,
 * tanpa menurunkan kenyamanan baca pelamar.
 */
const WatermarkLayer: React.FC<{ label: string }> = ({ label }) => {
  const bgUrl = useMemo(() => {
    const clean = label.replace(/[<>&"']/g, "").slice(0, 42);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120" viewBox="0 0 240 120"><text x="12" y="64" fill="rgba(120,120,128,0.11)" font-family="-apple-system,Inter,sans-serif" font-size="11" font-weight="600" transform="rotate(-18 120 60)">${clean}</text></svg>`;
    return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
  }, [label]);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 z-0 overflow-hidden rounded-card"
      style={{ backgroundImage: bgUrl, backgroundRepeat: "repeat" }}
    />
  );
};

export default WatermarkLayer;
