/**
 * Layar wajib "Pasang URBAN" (iOS 27) — tampil di HP & tablet yang membuka URBAN lewat browser.
 * Semua akun wajib memakai aplikasi terpasang (PWA): layar penuh, buka cepat, notifikasi sewa tetap jalan.
 */
import { useEffect, useState, useSyncExternalStore } from "react";
import { Check, Copy, ExternalLink, MoreHorizontal, MoreVertical, PlusSquare, Share, Smartphone } from "lucide-react";
import { Button } from "../ui";
import { jenisPeramban, mintaPasang, statusPasang, subscribePwa, sudahTerpasang } from "../lib/pwa";

const ALAMAT = "https://pembukuan-digital-urban.web.app/";

type Langkah = { ikon?: React.ReactNode; teks: React.ReactNode };

function Ikon({ children }: { children: React.ReactNode }) {
  return <span className="mx-0.5 inline-flex h-6 min-w-[24px] translate-y-[3px] items-center justify-center rounded-md bg-fill px-1 text-tint [&>svg]:h-4 [&>svg]:w-4">{children}</span>;
}

function DaftarLangkah({ judul, langkah }: { judul: string; langkah: Langkah[] }) {
  return (
    <section className="w-full">
      <h2 className="mb-1.5 px-4 text-footnote font-medium text-label-2">{judul}</h2>
      <ol className="overflow-hidden rounded-card bg-surface ring-1 ring-sep">
        {langkah.map((l, i) => (
          <li key={i} className="flex items-start gap-3 border-b border-sep px-4 py-3 last:border-b-0">
            <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-action text-caption font-semibold text-action-label tabular-nums">{i + 1}</span>
            <span className="min-w-0 flex-1 text-callout leading-relaxed text-label">{l.teks}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function PasangAplikasi() {
  const jenis = jenisPeramban();
  const status = useSyncExternalStore(subscribePwa, () => JSON.stringify(statusPasang()), () => "{}");
  const { bisaLangsung, baruTerpasang } = JSON.parse(status) as ReturnType<typeof statusPasang>;
  const [terpasang, setTerpasang] = useState(false);
  const [disalin, setDisalin] = useState(false);
  const [sibuk, setSibuk] = useState(false);

  useEffect(() => {
    if (jenis.startsWith("android")) sudahTerpasang().then(setTerpasang);
  }, [jenis]);

  const salin = async () => {
    try {
      await navigator.clipboard.writeText(ALAMAT);
    } catch {
      /* abaikan */
    }
    setDisalin(true);
    setTimeout(() => setDisalin(false), 1800);
  };

  const pasang = async () => {
    setSibuk(true);
    try {
      await mintaPasang();
    } finally {
      setSibuk(false);
    }
  };

  const sudah = terpasang || baruTerpasang;
  const bukaDariIkon: Langkah[] = [
    { teks: <>Tutup browser ini.</> },
    { teks: <>Buka <b>URBAN</b> dari ikon di layar utama HP.</> },
  ];

  let isi: React.ReactNode;
  if (sudah) {
    isi = <DaftarLangkah judul="Aplikasi sudah terpasang" langkah={bukaDariIkon} />;
  } else if (jenis === "android-chrome" && bisaLangsung) {
    isi = (
      <div className="w-full space-y-3">
        <Button variant="filled" size="lg" block loading={sibuk} onClick={pasang} icon={<Smartphone />}>
          Pasang aplikasi
        </Button>
        <p className="px-4 text-center text-footnote text-label-2">Setelah terpasang, buka URBAN dari ikon di layar utama.</p>
      </div>
    );
  } else if (jenis === "android-chrome" || jenis === "android-lain") {
    isi = (
      <DaftarLangkah
        judul="Pasang lewat Chrome"
        langkah={[
          { teks: <>Ketuk menu <Ikon><MoreVertical /></Ikon> di kanan atas.</> },
          { teks: <>Pilih <b>Instal aplikasi</b> atau <b>Tambahkan ke layar utama</b>.</> },
          { teks: <>Ketuk <b>Instal</b>, lalu buka <b>URBAN</b> dari layar utama.</> },
        ]}
      />
    );
  } else if (jenis === "android-samsung") {
    isi = (
      <DaftarLangkah
        judul="Pasang lewat Samsung Internet"
        langkah={[
          { teks: <>Ketuk menu <Ikon>≡</Ikon> di kanan bawah.</> },
          { teks: <>Pilih <b>Tambahkan halaman ke</b> → <b>Layar Utama</b>.</> },
          { teks: <>Buka <b>URBAN</b> dari layar utama.</> },
        ]}
      />
    );
  } else if (jenis === "ios-safari" || jenis === "ios-lain") {
    isi = (
      <DaftarLangkah
        judul={jenis === "ios-safari" ? "Pasang lewat Safari" : "Pasang lewat browser ini"}
        langkah={[
          { teks: <>Ketuk <Ikon><Share /></Ikon> <b>Bagikan</b> (di iOS terbaru ada di menu <Ikon><MoreHorizontal /></Ikon> bilah alamat).</> },
          { teks: <>Gulir lalu pilih <Ikon><PlusSquare /></Ikon> <b>Tambah ke Layar Utama</b>.</> },
          { teks: <>Ketuk <b>Tambah</b>, lalu buka <b>URBAN</b> dari layar utama.</> },
        ]}
      />
    );
  } else {
    // Browser di dalam aplikasi (WhatsApp, Instagram, dll.) / browser lain: pindah ke Chrome / Safari dulu
    const iphone = jenis.startsWith("ios");
    isi = (
      <div className="w-full space-y-3">
        <DaftarLangkah
          judul={`Buka di ${iphone ? "Safari" : "Chrome"} dulu`}
          langkah={[
            { teks: <>Halaman ini terbuka di browser yang tidak bisa memasang aplikasi.</> },
            { teks: <>Salin tautan, lalu tempel di <b>{iphone ? "Safari" : "Chrome"}</b>.</> },
          ]}
        />
        {jenis === "android-inapp" && (
          <Button
            variant="filled"
            size="lg"
            block
            icon={<ExternalLink />}
            onClick={() => (location.href = "intent://pembukuan-digital-urban.web.app/#Intent;scheme=https;package=com.android.chrome;end")}
          >
            Buka di Chrome
          </Button>
        )}
      </div>
    );
  }

  return (
    <main className="apple-canvas flex min-h-[100dvh] flex-col items-center px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(48px,calc(env(safe-area-inset-top)+32px))] text-label">
      <div className="flex w-full max-w-[440px] flex-1 flex-col items-center">
        <img
          src={`${import.meta.env.BASE_URL}apple-touch-icon.png`}
          alt=""
          width={84}
          height={84}
          className="h-[84px] w-[84px] rounded-[20px] shadow-card ring-1 ring-sep"
        />
        <h1 className="mt-4 text-center text-title1 font-bold tracking-tight">Pasang URBAN</h1>
        <p className="mt-1.5 max-w-[340px] text-center text-subhead text-label-2">
          Wajib untuk semua akun. URBAN dibuka dari ikon di layar utama — layar penuh, terbuka lebih cepat, dan notifikasi sewa tetap jalan.
        </p>

        <div className="mt-7 w-full">{isi}</div>

        <div className="mt-auto w-full pt-8">
          <button
            type="button"
            onClick={salin}
            className="flex w-full items-center justify-between gap-3 rounded-card bg-surface px-4 py-3 text-left ring-1 ring-sep transition-[transform,opacity] active:scale-[0.99] active:opacity-80"
          >
            <span className="min-w-0">
              <span className="block text-caption text-label-2">Alamat aplikasi</span>
              <span className="block truncate text-callout font-medium text-label">pembukuan-digital-urban.web.app</span>
            </span>
            <span className="flex shrink-0 items-center gap-1 text-subhead font-medium text-tint">
              {disalin ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {disalin ? "Disalin" : "Salin"}
            </span>
          </button>
        </div>
      </div>
    </main>
  );
}
