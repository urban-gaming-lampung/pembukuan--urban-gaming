/**
 * KOMPRESOR CV CLIENT-SIDE (HEMAT SERVER) — URBAN Gaming Lampung.
 * - Gambar (JPG/PNG/WebP): otomatis diperkecil ke sisi panjang maks 1280px dan dikompres
 *   ke WebP/JPEG (~80–220 KB) di browser pelamar sebelum dikirim ke server.
 * - PDF: divalidasi header %PDF- dan dibatasi maks 1 MB.
 */

export interface CompressedCvResult {
  dataUrl: string;
  fileName: string;
  contentType: string;
  originalBytes: number;
  compressedBytes: number;
  isImage: boolean;
}

const MAX_PDF_BYTES = 1_048_576; // 1 MB
const MAX_IMAGE_INPUT_BYTES = 18 * 1024 * 1024; // 18 MB batas input aman di HP
const MAX_IMAGE_OUTPUT_BYTES = 340_000; // target ketat <= 340 KB di server
const MAX_LONG_SIDE_PX = 1280;

export function formatUkuranBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2).replace(".", ",")} MB`;
}

function approxBase64Bytes(dataUrl: string): number {
  const comma = dataUrl.indexOf(",");
  if (comma < 0) return 0;
  const b64Len = dataUrl.length - comma - 1;
  return Math.floor((b64Len * 3) / 4);
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Gagal membaca file CV. Coba pilih ulang."));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Gambar CV tidak bisa dibaca. Pastikan format JPG, PNG, atau WebP."));
    };
    img.src = url;
  });
}

function canvasSupportsWebp(canvas: HTMLCanvasElement): boolean {
  try {
    return canvas.toDataURL("image/webp", 0.7).startsWith("data:image/webp");
  } catch {
    return false;
  }
}

export async function prosesDanKompresCv(file: File): Promise<CompressedCvResult> {
  const mime = (file.type || "").toLowerCase();
  const nameLower = (file.name || "").toLowerCase();
  const isPdf = mime === "application/pdf" || nameLower.endsWith(".pdf");
  const isImage =
    mime.startsWith("image/") ||
    /\.(jpe?g|png|webp)$/i.test(nameLower);

  if (!isPdf && !isImage) {
    throw new Error("Format CV harus berupa gambar (JPG, PNG, WebP) atau file PDF.");
  }

  if (isPdf) {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error(
        `Ukuran PDF kamu ${formatUkuranBytes(file.size)} (batas maksimal 1 MB). Kompres PDF dulu atau simpan CV sebagai gambar/screenshot lalu unggah lagi.`
      );
    }
    const headerBuf = await file.slice(0, 5).arrayBuffer();
    const header = new TextDecoder("ascii").decode(headerBuf);
    if (header !== "%PDF-") {
      throw new Error("File PDF tidak valid atau rusak. Coba ekspor ulang CV kamu.");
    }
    const rawDataUrl = await readFileAsDataUrl(file);
    const comma = rawDataUrl.indexOf(",");
    const dataUrl = comma >= 0 ? `data:application/pdf;base64,${rawDataUrl.slice(comma + 1)}` : rawDataUrl;
    return {
      dataUrl,
      fileName: file.name || "cv.pdf",
      contentType: "application/pdf",
      originalBytes: file.size,
      compressedBytes: file.size,
      isImage: false,
    };
  }

  // Gambar CV -> resize & kompres client-side
  if (file.size > MAX_IMAGE_INPUT_BYTES) {
    throw new Error("Ukuran file gambar terlalu besar (>18 MB). Pilih foto CV yang lebih kecil.");
  }

  const img = await loadImageElement(file);
  const origW = img.naturalWidth || img.width || 1000;
  const origH = img.naturalHeight || img.height || 1000;
  const scale = Math.min(1, MAX_LONG_SIDE_PX / Math.max(origW, origH));

  let targetW = Math.max(1, Math.round(origW * scale));
  let targetH = Math.max(1, Math.round(origH * scale));

  const canvas = document.createElement("canvas");
  const useWebp = canvasSupportsWebp(canvas);
  const outMime = useWebp ? "image/webp" : "image/jpeg";
  const outExt = useWebp ? "webp" : "jpg";

  const renderAt = (w: number, h: number, quality: number): string => {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Browser gagal memproses gambar CV.");
    // Latar putih bersih agar PNG transparan tetap terbaca tajam
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL(outMime, quality);
  };

  let dataUrl = renderAt(targetW, targetH, 0.76);
  let outBytes = approxBase64Bytes(dataUrl);

  // Turunkan kualitas bertahap hanya jika hasil masih di atas target hemat server
  if (outBytes > MAX_IMAGE_OUTPUT_BYTES) {
    dataUrl = renderAt(targetW, targetH, 0.62);
    outBytes = approxBase64Bytes(dataUrl);
  }
  if (outBytes > MAX_IMAGE_OUTPUT_BYTES) {
    targetW = Math.max(1, Math.round(targetW * 0.82));
    targetH = Math.max(1, Math.round(targetH * 0.82));
    dataUrl = renderAt(targetW, targetH, 0.56);
    outBytes = approxBase64Bytes(dataUrl);
  }
  if (outBytes > 420_000) {
    throw new Error("Gambar CV tetap terlalu besar setelah dikompres. Coba pakai gambar dengan resolusi lebih ringan.");
  }

  const baseName = (file.name || "cv").replace(/\.[^.]+$/, "").slice(0, 60) || "cv";
  return {
    dataUrl,
    fileName: `${baseName}.${outExt}`,
    contentType: outMime,
    originalBytes: file.size,
    compressedBytes: outBytes,
    isImage: true,
  };
}
