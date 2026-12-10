import React, { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { useBackHandler } from "../lib/gestureBack";
import { setProgresTarik } from "../ui/presentations/lapisanIos";
import { cx, IconBadge, IconButton, ListGroup, ListRow, SearchField, UserAvatar, useLayoutMode, usePlatform, type WarnaIkon } from "../ui";

/**
 * KERANGKA PENGATURAN — perilaku & tampilan per platform (isi halaman tetap dari Pengaturan.tsx).
 * - HP (iOS 27 Settings): lembar besar (tarik turun = tutup, "Selesai"), judul besar + cari,
 *   navigasi dorong (geser masuk dari kanan), ‹ kembali, geser dari tepi kiri untuk kembali.
 * - Tablet (iPadOS): split view — sidebar daftar iOS + panel isi.
 * - Desktop (macOS 27 System Settings): jendela dengan sidebar ringkas (cari, akun, kategori),
 *   toolbar ‹ › + judul, isi group box.
 */
export type ItemMenu<K extends string> = {
  key: K;
  label: string;
  icon: React.ReactNode;
  color: WarnaIkon;
  /** kata kunci tambahan untuk pencarian */
  kata?: string;
  /** baris merah (aksi berbahaya) */
  bahaya?: boolean;
  /** aksi langsung (bukan halaman), mis. Keluar */
  aksi?: () => void;
};

type Props<K extends string> = {
  grup: ItemMenu<K>[][];
  tab: K;
  setTab: (k: K) => void;
  judul: string;
  isi: React.ReactNode;
  akunKey: K;
  akun: { email?: string | null; foto?: string; warna?: string };
  onClose: () => void;
  /** dipanggil saat lembar/halaman memasuki halaman detail (HP) */
  mulaiDiDetail?: boolean;
  /** HP: lembar sedang dianimasikan keluar */
  keluar?: boolean;
};

export function PengaturanShell<K extends string>(p: Props<K>) {
  const mac = usePlatform() === "mac";
  const mode = useLayoutMode();
  if (mac) return <ShellMac {...p} />;
  if (mode === "phone") return <ShellHp {...p} />;
  return <ShellTablet {...p} />;
}

const nama = (email?: string | null) => email?.split("@")[0] || "User";

function useCari<K extends string>(grup: ItemMenu<K>[][], q: string) {
  return useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return grup;
    const hasil = grup.flat().filter((m) => `${m.label} ${m.kata || ""}`.toLowerCase().includes(s));
    return hasil.length ? [hasil] : [];
  }, [grup, q]);
}

// ============================================================ HP (iOS)
function ShellHp<K extends string>({ grup, tab, setTab, judul, isi, akunKey, akun, onClose, mulaiDiDetail, keluar }: Props<K>) {
  const [detail, setDetail] = useState(!!mulaiDiDetail);
  const [q, setQ] = useState("");
  const [headerAktif, setHeaderAktif] = useState(false);
  const [tarikTutup, setTarikTutup] = useState(0);
  const [masukSelesai, setMasukSelesai] = useState(false);
  const lembarRef = useRef<HTMLDivElement>(null);
  const rootPaneRef = useRef<HTMLDivElement>(null);
  const detailPaneRef = useRef<HTMLDivElement>(null);
  const sheetHeightRef = useRef(700);
  const tarikYRef = useRef(0);
  const geserXRef = useRef(0);
  const rafTarikRef = useRef<number | null>(null);
  const rafGeserRef = useRef<number | null>(null);
  const awalY = useRef<number | null>(null);
  const awalX = useRef<{ x: number; w: number } | null>(null);
  const daftar = useCari(grup, q);

  useBackHandler(detail, () => setDetail(false), { priority: 68, label: "Pengaturan" });

  useEffect(() => {
    return () => {
      if (rafTarikRef.current !== null) cancelAnimationFrame(rafTarikRef.current);
      if (rafGeserRef.current !== null) cancelAnimationFrame(rafGeserRef.current);
    };
  }, []);

  const buka = (m: ItemMenu<K>) => {
    if (m.aksi) return m.aksi();
    setTab(m.key);
    setDetail(true);
  };

  // Tarik lembar ke bawah dari gagang / bilah atas → tutup (manipulasi DOM langsung di rAF tanpa re-render per-piksel)
  const mulaiTarik = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse" || (e.target as HTMLElement).closest("button")) return;
    awalY.current = e.clientY;
    tarikYRef.current = 0;
    sheetHeightRef.current = Math.max(240, lembarRef.current?.offsetHeight || 700);
    if (lembarRef.current) {
      lembarRef.current.style.transition = "none";
      lembarRef.current.style.willChange = "transform";
    }
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const tarik = (e: React.PointerEvent) => {
    if (awalY.current === null) return;
    const dy = Math.max(0, e.clientY - awalY.current);
    tarikYRef.current = dy;
    if (rafTarikRef.current !== null) return;
    rafTarikRef.current = requestAnimationFrame(() => {
      rafTarikRef.current = null;
      const v = tarikYRef.current;
      if (lembarRef.current) lembarRef.current.style.transform = v ? `translate3d(0, ${v}px, 0)` : "";
      setProgresTarik(v > 0 ? v / sheetHeightRef.current : 0);
    });
  };
  const lepasTarik = () => {
    if (awalY.current === null) return;
    awalY.current = null;
    if (rafTarikRef.current !== null) {
      cancelAnimationFrame(rafTarikRef.current);
      rafTarikRef.current = null;
    }
    const dy = tarikYRef.current;
    tarikYRef.current = 0;
    if (lembarRef.current) {
      lembarRef.current.style.transition = "";
      lembarRef.current.style.willChange = "";
    }
    if (dy > 120) {
      setTarikTutup(dy);
      if (lembarRef.current) lembarRef.current.style.transform = "";
      onClose();
    } else {
      if (lembarRef.current) lembarRef.current.style.transform = "";
      setProgresTarik(0);
    }
  };

  // Geser dari tepi kiri halaman detail → kembali (rAF langsung tanpa setState per-piksel)
  const mulaiGeser = (e: React.PointerEvent) => {
    if (e.pointerType === "mouse") return;
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    if (e.clientX - r.left > 38) return;
    awalX.current = { x: e.clientX, w: r.width };
    geserXRef.current = 0;
    if (rootPaneRef.current) rootPaneRef.current.style.transition = "none";
    if (detailPaneRef.current) detailPaneRef.current.style.transition = "none";
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const geser = (e: React.PointerEvent) => {
    if (!awalX.current) return;
    geserXRef.current = Math.max(0, e.clientX - awalX.current.x);
    if (rafGeserRef.current !== null) return;
    rafGeserRef.current = requestAnimationFrame(() => {
      rafGeserRef.current = null;
      const gx = geserXRef.current;
      if (detailPaneRef.current) detailPaneRef.current.style.transform = `translate3d(${gx}px, 0, 0)`;
      if (rootPaneRef.current) rootPaneRef.current.style.transform = `translate3d(${-30 + gx / 4}%, 0, 0)`;
    });
  };
  const lepasGeser = () => {
    if (!awalX.current) return;
    const lebar = awalX.current.w;
    awalX.current = null;
    if (rafGeserRef.current !== null) {
      cancelAnimationFrame(rafGeserRef.current);
      rafGeserRef.current = null;
    }
    const gx = geserXRef.current;
    geserXRef.current = 0;
    if (rootPaneRef.current) rootPaneRef.current.style.transition = "";
    if (detailPaneRef.current) detailPaneRef.current.style.transition = "";
    if (gx > lebar / 3) {
      setDetail(false);
    } else {
      if (detailPaneRef.current) detailPaneRef.current.style.transform = "translate3d(0, 0, 0)";
      if (rootPaneRef.current) rootPaneRef.current.style.transform = "translate3d(-30%, 0, 0)";
    }
  };

  const animasi = "transition-transform duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]";

  return (
    <div
      ref={lembarRef}
      className={cx(
        "absolute inset-x-0 bottom-0 top-[calc(env(safe-area-inset-top)+14px)] overflow-hidden rounded-t-[20px] apple-sheet-grouped shadow-float",
        keluar ? "ios-anim-sheet-keluar" : !masukSelesai ? "ios-anim-sheet" : animasi
      )}
      onAnimationEnd={(e) => {
        if (e.target === e.currentTarget && !keluar) setMasukSelesai(true);
      }}
      style={keluar ? ({ ["--tarik-awal" as any]: `${tarikTutup}px` } as React.CSSProperties) : undefined}
    >
      {/* Halaman akar */}
      <div
        ref={rootPaneRef}
        className={cx("absolute inset-0 flex flex-col", animasi)}
        style={{ transform: detail ? "translate3d(-30%, 0, 0)" : "translate3d(0, 0, 0)" }}
        aria-hidden={detail}
      >
        <header
          className={cx("relative shrink-0 touch-none border-b px-4 pb-2 pt-2 transition-colors", headerAktif ? "apple-bar border-sep" : "border-transparent")}
          onPointerDown={mulaiTarik}
          onPointerMove={tarik}
          onPointerUp={lepasTarik}
          onPointerCancel={lepasTarik}
        >
          <div className="mx-auto mb-1.5 h-[5px] w-9 rounded-full bg-label-3/50" aria-hidden />
          <div className="grid h-8 grid-cols-[1fr_auto_1fr] items-center">
            <span />
            <h2 className={cx("text-headline text-label transition-opacity", headerAktif ? "opacity-100" : "opacity-0")}>Pengaturan</h2>
            <button type="button" onClick={onClose} className="justify-self-end text-callout font-semibold text-tint active:opacity-60">
              Selesai
            </button>
          </div>
        </header>
        <div
          className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[max(24px,env(safe-area-inset-bottom))]"
          onScroll={(e) => {
            const aktif = (e.currentTarget as HTMLElement).scrollTop > 40;
            setHeaderAktif((prev) => (prev === aktif ? prev : aktif));
          }}
        >
          <h1 className="px-1 pb-2 pt-1 text-title1 text-label">Pengaturan</h1>
          <SearchField value={q} onChange={setQ} placeholder="Cari pengaturan" className="mb-4" />
          {!q && (
            <ListGroup>
              <button
                type="button"
                onClick={() => buka({ key: akunKey, label: "Akun", icon: null, color: "gray" })}
                className="flex w-full items-center gap-3.5 p-4 text-left transition-colors active:bg-fill"
              >
                <UserAvatar photoUrl={akun.foto} email={akun.email || ""} profileColor={akun.warna} size="xl" showStatusBadge />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-headline text-label">{nama(akun.email)}</span>
                  <span className="block truncate text-footnote text-label-2">Akun, foto, warna & latar</span>
                </span>
                <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
              </button>
            </ListGroup>
          )}
          {daftar.length === 0 ? (
            <p className="py-10 text-center text-callout text-label-2">Tidak ada pengaturan "{q}".</p>
          ) : (
            daftar.map((g, i) => (
              <div key={i} className="mt-6">
                <ListGroup>
                  {g.map((m) => (
                    <ListRow key={m.key} icon={m.icon} iconColor={m.color} title={m.label} destructive={m.bahaya} onClick={() => buka(m)} chevron={!m.aksi} />
                  ))}
                </ListGroup>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Halaman detail (didorong dari kanan) */}
      <div
        ref={detailPaneRef}
        data-swipe-back-handled={detail ? "true" : undefined}
        className={cx("absolute inset-0 flex flex-col apple-sheet-grouped shadow-[-8px_0_24px_rgba(0,0,0,0.18)]", animasi)}
        style={{ transform: detail ? "translate3d(0, 0, 0)" : "translate3d(100%, 0, 0)" }}
        aria-hidden={!detail}
        onPointerDown={mulaiGeser}
        onPointerMove={geser}
        onPointerUp={lepasGeser}
        onPointerCancel={lepasGeser}
      >
        <header className="shrink-0 border-b border-sep apple-bar px-2 pb-2 pt-[calc(0.5rem+5px+0.375rem)]">
          <div className="grid h-8 grid-cols-[1fr_auto_1fr] items-center">
            <button type="button" onClick={() => setDetail(false)} className="inline-flex items-center gap-0.5 justify-self-start text-callout text-tint active:opacity-60">
              <ChevronLeft className="h-5 w-5" aria-hidden /> Pengaturan
            </button>
            <h2 className="max-w-[48vw] truncate text-headline text-label">{judul}</h2>
            <span />
          </div>
        </header>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(24px,env(safe-area-inset-bottom))]">{detail && isi}</div>
      </div>
    </div>
  );
}

// ============================================================ Tablet (iPadOS split view)
function ShellTablet<K extends string>({ grup, tab, setTab, judul, isi, akunKey, akun, onClose }: Props<K>) {
  const [q, setQ] = useState("");
  const daftar = useCari(grup, q);
  return (
    <div className="relative z-10 flex h-[min(720px,calc(100vh-48px))] w-[min(920px,calc(100vw-48px))] overflow-hidden rounded-[28px] apple-sheet-grouped shadow-float ring-1 ring-black/10 dark:ring-white/15">
      <aside className="flex w-[300px] shrink-0 flex-col border-r border-sep apple-bar">
        <div className="px-4 pb-2 pt-5">
          <h2 className="px-1 pb-3 text-title2 text-label">Pengaturan</h2>
          <SearchField value={q} onChange={setQ} placeholder="Cari" />
        </div>
        <nav aria-label="Kategori pengaturan" className="flex-1 overflow-y-auto px-4 pb-4">
          {!q && (
            <ListGroup>
              <button
                type="button"
                onClick={() => setTab(akunKey)}
                aria-current={tab === akunKey ? "page" : undefined}
                className={cx("flex w-full items-center gap-3 p-3 text-left transition-colors", tab === akunKey ? "bg-tint/15" : "active:bg-fill")}
              >
                <UserAvatar photoUrl={akun.foto} email={akun.email || ""} profileColor={akun.warna} size="lg" showStatusBadge />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-subhead font-semibold text-label">{nama(akun.email)}</span>
                  <span className="block truncate text-caption text-label-2">Akun, foto, warna & latar</span>
                </span>
              </button>
            </ListGroup>
          )}
          {daftar.map((g, i) => (
            <div key={i} className="mt-5">
              <ListGroup>
                {g.map((m) => (
                  <div key={m.key} className={tab === m.key ? "bg-tint/15" : undefined} aria-current={tab === m.key ? "page" : undefined}>
                    <ListRow icon={m.icon} iconColor={m.color} title={m.label} destructive={m.bahaya} onClick={() => (m.aksi ? m.aksi() : setTab(m.key))} chevron={false} />
                  </div>
                ))}
              </ListGroup>
            </div>
          ))}
        </nav>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-sep apple-bar px-6">
          <h3 className="truncate text-title3 text-label">{judul}</h3>
          <button type="button" onClick={onClose} className="text-callout font-semibold text-tint active:opacity-60">
            Selesai
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-6">
          <div className="mx-auto max-w-2xl">{isi}</div>
        </div>
      </section>
    </div>
  );
}

// ============================================================ Desktop (macOS System Settings)
function ShellMac<K extends string>({ grup, tab, setTab, judul, isi, akunKey, akun, onClose }: Props<K>) {
  const [q, setQ] = useState("");
  const daftar = useCari(grup, q);
  const semua = useMemo(() => [akunKey, ...grup.flat().filter((m) => !m.aksi).map((m) => m.key)], [grup, akunKey]);
  // Riwayat halaman untuk tombol ‹ ›
  const [riwayat, setRiwayat] = useState<{ list: K[]; i: number }>({ list: [tab], i: 0 });
  const pindah = (k: K) => {
    if (k === tab) return;
    setRiwayat((r) => ({ list: [...r.list.slice(0, r.i + 1), k], i: r.i + 1 }));
    setTab(k);
  };
  const mundur = () => riwayat.i > 0 && (setRiwayat((r) => ({ ...r, i: r.i - 1 })), setTab(riwayat.list[riwayat.i - 1]));
  const maju = () => riwayat.i < riwayat.list.length - 1 && (setRiwayat((r) => ({ ...r, i: r.i + 1 })), setTab(riwayat.list[riwayat.i + 1]));

  useBackHandler(riwayat.i > 0, mundur, { priority: 65, label: "Kembali" });

  // ↑↓ di sidebar pindah kategori; ⌘F / Ctrl+F fokus ke kolom cari pengaturan
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key.toLowerCase() === "f") {
        const el = document.getElementById("cari-pengaturan") as HTMLInputElement | null;
        if (el) {
          e.preventDefault();
          el.focus();
          el.select();
          return;
        }
      }
      const t = e.target as HTMLElement;
      if (!navRef.current?.contains(t)) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      e.preventDefault();
      const i = semua.indexOf(tab);
      const n = e.key === "ArrowDown" ? Math.min(semua.length - 1, i + 1) : Math.max(0, i - 1);
      pindah(semua[n]);
      requestAnimationFrame(() => navRef.current?.querySelector<HTMLElement>(`[data-kunci="${semua[n]}"]`)?.focus());
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [semua, tab, riwayat]);

  const baris = (aktif: boolean) =>
    cx(
      "flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-body outline-none focus-visible:ring-2 focus-visible:ring-tint/50",
      aktif ? "bg-tint text-white" : "text-label hover:bg-fill/70"
    );

  return (
    <div className="relative z-10 flex h-[min(640px,calc(100vh-64px))] w-[min(820px,calc(100vw-48px))] overflow-hidden rounded-[14px] apple-sheet-grouped shadow-float ring-1 ring-black/15 dark:ring-white/15">
      <aside className="flex w-[220px] shrink-0 flex-col border-r border-sep bg-fill/35 px-2.5 pb-3 pt-3">
        <SearchField value={q} onChange={setQ} placeholder="Cari" inputId="cari-pengaturan" />
        <nav ref={navRef} aria-label="Kategori pengaturan" className="mt-3 flex-1 space-y-3 overflow-y-auto">
          {!q && (
            <button type="button" data-kunci={akunKey} onClick={() => pindah(akunKey)} aria-current={tab === akunKey ? "page" : undefined} className={cx(baris(tab === akunKey), "h-11")}>
              <UserAvatar photoUrl={akun.foto} email={akun.email || ""} profileColor={akun.warna} size="md" showStatusBadge />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-semibold">{nama(akun.email)}</span>
                <span className={cx("block truncate text-caption", tab === akunKey ? "text-white/80" : "text-label-2")}>Akun URBAN</span>
              </span>
            </button>
          )}
          {daftar.length === 0 && <p className="px-2 py-4 text-caption text-label-2">Tidak ada hasil.</p>}
          {daftar.map((g, i) => (
            <div key={i} className="space-y-px">
              {g.map((m) => {
                const aktif = tab === m.key && !m.aksi;
                return (
                  <button
                    key={m.key}
                    type="button"
                    data-kunci={m.key}
                    onClick={() => (m.aksi ? m.aksi() : pindah(m.key))}
                    aria-current={aktif ? "page" : undefined}
                    className={cx(baris(aktif), m.bahaya && !aktif && "text-negative")}
                  >
                    <IconBadge color={m.bahaya ? "red" : m.color} size="sm" className="!h-5 !w-5 !rounded-[5px] [&>svg]:!h-3 [&>svg]:!w-3">
                      {m.icon}
                    </IconBadge>
                    <span className="truncate">{m.label}</span>
                  </button>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
      <section className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-[52px] shrink-0 items-center gap-1.5 border-b border-sep px-3">
          <IconButton label="Kembali" variant="plain" size="sm" disabled={riwayat.i === 0} onClick={mundur}>
            <ChevronLeft />
          </IconButton>
          <IconButton label="Maju" variant="plain" size="sm" disabled={riwayat.i >= riwayat.list.length - 1} onClick={maju}>
            <ChevronRight />
          </IconButton>
          <h2 className="ml-1 min-w-0 flex-1 truncate text-headline text-label">{judul}</h2>
          <IconButton label="Tutup (Esc)" variant="gray" size="sm" onClick={onClose}>
            <X />
          </IconButton>
        </header>
        <div className="flex-1 overflow-y-auto px-6 py-5">
          <div className="mx-auto max-w-[560px] [&_.desk-tight]:space-y-4">{isi}</div>
        </div>
      </section>
    </div>
  );
}

export default PengaturanShell;
