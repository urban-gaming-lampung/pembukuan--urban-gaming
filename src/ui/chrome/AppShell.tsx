import React, { createContext, useContext, useEffect, useState } from "react";
import { Keyboard, PanelLeft, PanelRight } from "lucide-react";

/** iPad: sidebar melayang di iPad tegak (768–1023px) & toggle sembunyikan sidebar di iPad mendatar (≥1024px). */
const SidebarTabletCtx = createContext<{ buka: () => void; lebar?: boolean } | null>(null);
export const useBukaSidebarTablet = () => useContext(SidebarTabletCtx)?.buka ?? null;

export function TombolSidebarTablet({ className }: { className?: string }) {
  const ctx = useContext(SidebarTabletCtx);
  if (!ctx) return null;
  return (
    <button
      type="button"
      onClick={ctx.buka}
      aria-label="Tampilkan atau sembunyikan sidebar"
      title="Sidebar"
      className={cx(
        "hidden h-10 w-10 shrink-0 items-center justify-center rounded-full text-tint transition-[transform,background-color] hover:bg-fill active:scale-95 md:flex",
        !ctx.lebar && "lg:hidden",
        className
      )}
    >
      <PanelLeft className="h-5 w-5" />
    </button>
  );
}
import { cx } from "../foundations/cn";
import { useLayoutMode, usePlatform } from "../foundations/platform";
import { InspectorProvider } from "../foundations/inspector";
import { AKSEN_TILE, type WarnaIkon } from "../foundations/tokens";
import { IconBadge } from "../surfaces/Card";
import { Sheet } from "../presentations/Sheet";

/**
 * CHROME — Shell adaptif Apple (iOS Top Bar + Bottom Tab Bar / macOS Sidebar Source List + Header Halaman).
 */

export type NavItem = {
  key: string;
  label: string;
  /** Label lebih singkat untuk tab bar bawah di layar HP */
  shortLabel?: string;
  icon: React.ReactNode;
  color?: WarnaIkon;
  badge?: number | string;
  dot?: boolean;
};

export type NavSection = {
  title?: string;
  items: NavItem[];
};

const MAX_LEBAR = {
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
  "7xl": "max-w-7xl",
} as const;

/** iOS 27: tab bar mengecil saat scroll turun, kembali saat scroll naik (seperti Safari/Music). */
function useTabBarKecil(aktif: boolean) {
  const [kecil, setKecil] = useState(false);
  useEffect(() => {
    if (!aktif) return;
    let lastY = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const y = window.scrollY;
        const dy = y - lastY;
        if (y < 80) setKecil(false);
        else if (dy > 6) setKecil(true);
        else if (dy < -6) setKecil(false);
        lastY = y;
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [aktif]);
  return kecil;
}

import { EVENT_MAC_LAYOUT, kirimPerubahanPref } from "../../lib/userPrefs";

const KUNCI_SIDEBAR = "urban.macSidebarTertutup";
const KUNCI_INSPECTOR = "urban.macInspectorTertutup";
const bacaKunci = (k: string) => {
  try {
    return localStorage.getItem(k) === "1";
  } catch {
    return false;
  }
};
const simpanKunci = (k: string, v: boolean) => {
  try {
    localStorage.setItem(k, v ? "1" : "0");
  } catch {
    /* abaikan */
  }
  if (k === KUNCI_SIDEBAR) kirimPerubahanPref({ macSidebarTertutup: v });
  else if (k === KUNCI_INSPECTOR) kirimPerubahanPref({ macInspectorTertutup: v });
};

/** true bila lebar jendela ≥ px (ikut berubah saat jendela diubah ukurannya). */
export function useLebarMinimal(px: number) {
  const q = `(min-width: ${px}px)`;
  const [cocok, setCocok] = useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setCocok(m.matches);
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, [q]);
  return cocok;
}

/**
 * macOS 27 — jendela: sidebar kaca mengambang (Kit: Sidebars Medium, baris 32pt, radius 8)
 * + unified toolbar 52pt + konten selebar jendela. Scroll tetap di dokumen (window).
 */
const MacShell: React.FC<{
  activeKey: string;
  onSelectKey: (key: string) => void;
  sidebarSections: NavSection[];
  sidebarHeader?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  topBar?: React.ReactNode;
  children: React.ReactNode;
}> = ({ activeKey, onSelectKey, sidebarSections, sidebarHeader, sidebarFooter, topBar, children }) => {
  const [tertutup, setTertutup] = useState(() => {
    try {
      return localStorage.getItem(KUNCI_SIDEBAR) === "1";
    } catch {
      return false;
    }
  });
  const toggle = () =>
    setTertutup((v) => {
      simpanKunci(KUNCI_SIDEBAR, !v);
      return !v;
    });

  // Inspector kanan: tetap ada; disembunyikan pengguna atau otomatis bila jendela < 1360px (ruang konten minimal ±780px)
  const [inspTutup, setInspTutup] = useState(() => bacaKunci(KUNCI_INSPECTOR));
  const lebar = useLebarMinimal(1360);
  const inspTerlihat = lebar && !inspTutup;
  const toggleInsp = () =>
    setInspTutup((v) => {
      simpanKunci(KUNCI_INSPECTOR, !v);
      return !v;
    });

  // Sinkron otomatis ketika preferensi sidebar/inspector datang dari Firestore lintas perangkat
  useEffect(() => {
    const syncLayout = () => {
      setTertutup(bacaKunci(KUNCI_SIDEBAR));
      setInspTutup(bacaKunci(KUNCI_INSPECTOR));
    };
    window.addEventListener(EVENT_MAC_LAYOUT, syncLayout);
    return () => window.removeEventListener(EVENT_MAC_LAYOUT, syncLayout);
  }, []);

  const [pintasan, setPintasan] = useState(false);
  // Shortcut: ⌃⌘S / Ctrl+Alt+S sidebar; ⌘1–9 (Mac) / Alt+1–9 (Windows) pindah menu sidebar
  const semua = sidebarSections.flatMap((s) => s.items);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      if (e.key.toLowerCase() === "s" && e.ctrlKey && (e.metaKey || e.altKey)) {
        e.preventDefault();
        toggle();
        return;
      }
      if (e.key.toLowerCase() === "i" && ((e.metaKey && e.altKey) || (e.ctrlKey && e.altKey))) {
        e.preventDefault();
        toggleInsp();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "/") {
        e.preventDefault();
        setPintasan((v) => !v);
        return;
      }
      if ((e.metaKey || (e.altKey && !e.ctrlKey)) && /^[1-9]$/.test(e.key)) {
        const item = semua[Number(e.key) - 1];
        if (item) {
          e.preventDefault();
          onSelectKey(item.key);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [semua.map((i) => i.key).join("|"), onSelectKey]);

  let nomor = 0;
  const mac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const daftarPintasan: [string, string][] = [
    [mac ? "⌘1 – ⌘9" : "Alt+1 – Alt+9", "Pindah menu sidebar (urutan dari atas)"],
    [mac ? "⌘F" : "Ctrl+F", "Cari di halaman"],
    [mac ? "⌘S" : "Ctrl+S", "Simpan (pembukuan, form, edit)"],
    [mac ? "⌘," : "Ctrl+,", "Buka Pengaturan"],
    [mac ? "⌃⌘S" : "Ctrl+Alt+S", "Tampilkan / sembunyikan sidebar"],
    [mac ? "⌥⌘I" : "Ctrl+Alt+I", "Tampilkan / sembunyikan panel kanan"],
    ["↑ ↓  Enter", "Pilih & buka baris tabel"],
    ["Esc", "Tutup lapisan teratas"],
    [mac ? "⌘/" : "Ctrl+/", "Daftar pintasan ini"],
  ];
  return (
    <InspectorProvider value={{ terlihat: inspTerlihat, toggle: toggleInsp }}>
    <Sheet open={pintasan} onClose={() => setPintasan(false)} title="Pintasan keyboard" size="sm" lekat>
      <div className="divide-y divide-sep overflow-hidden rounded-[10px] bg-surface ring-1 ring-edge">
        {daftarPintasan.map(([k, d]) => (
          <div key={k} className="flex items-center justify-between gap-3 px-3 py-1.5 text-body">
            <span className="text-label">{d}</span>
            <kbd className="shrink-0 rounded-md bg-fill px-1.5 py-0.5 font-sans text-caption font-semibold tabular-nums text-label-2">{k}</kbd>
          </div>
        ))}
      </div>
    </Sheet>
    <div className="flex min-h-screen bg-transparent text-label">
      {!tertutup && (
        <aside aria-label="Navigasi utama" className="sticky top-0 z-20 h-screen w-[248px] shrink-0 select-none p-2 pr-0">
          <div className="flex h-full flex-col overflow-hidden rounded-[18px] apple-glass ring-1 ring-edge shadow-card">
            <div className="flex h-[44px] shrink-0 items-center justify-end gap-1 px-2">
              <button
                type="button"
                onClick={() => setPintasan((v) => !v)}
                title={mac ? "Pintasan keyboard (⌘/)" : "Pintasan keyboard (Ctrl+/)"}
                aria-label="Pintasan keyboard"
                className="flex h-7 w-7 items-center justify-center rounded-md text-label-2 transition-colors hover:bg-fill hover:text-label"
              >
                <Keyboard className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={toggle}
                title={mac ? "Sembunyikan sidebar (⌃⌘S)" : "Sembunyikan sidebar (Ctrl+Alt+S)"}
                aria-label="Sembunyikan sidebar"
                className="flex h-7 w-7 items-center justify-center rounded-md text-label-2 transition-colors hover:bg-fill hover:text-label"
              >
                <PanelLeft className="h-4 w-4" />
              </button>
            </div>
            {sidebarHeader && <div className="shrink-0 px-2.5 pb-2">{sidebarHeader}</div>}
            <nav className="flex-1 space-y-3 overflow-y-auto px-2.5 pb-2">
              {sidebarSections.map((sec, sIdx) => (
                <div key={sec.title ?? sIdx}>
                  {sec.title && <div className="px-2 pb-1 pt-1 text-caption2 font-semibold text-label-3">{sec.title}</div>}
                  <div className="space-y-px">
                    {sec.items.map((item) => {
                      nomor += 1;
                      const active = item.key === activeKey;
                      const warna = AKSEN_TILE[item.color ?? "blue"];
                      return (
                        <button
                          key={item.key}
                          data-tur={`nav-${item.key}`}
                          type="button"
                          onClick={() => onSelectKey(item.key)}
                          aria-current={active ? "page" : undefined}
                          title={nomor <= 9 ? `${item.label} (${mac ? `⌘${nomor}` : `Alt+${nomor}`})` : item.label}
                          className={cx(
                            "flex h-8 w-full items-center gap-2 rounded-lg px-2 text-left text-body transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                            active ? "bg-label/[0.09] font-medium text-label dark:bg-white/[0.12]" : "text-label hover:bg-label/[0.05] dark:hover:bg-white/[0.06]"
                          )}
                        >
                          <span className={cx("flex h-4 w-4 shrink-0 items-center justify-center [&>svg]:h-4 [&>svg]:w-4", warna.iconText)}>{item.icon}</span>
                          <span className="min-w-0 flex-1 truncate">{item.label}</span>
                          {item.dot && <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full bg-negative" />}
                          {item.badge !== undefined && (
                            <span className="shrink-0 rounded-full bg-label/[0.08] px-1.5 text-caption2 font-semibold tabular-nums text-label-2 dark:bg-white/[0.12]">
                              {item.badge}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>
            {sidebarFooter && <div className="shrink-0 border-t border-sep px-3 py-2.5">{sidebarFooter}</div>}
          </div>
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-[52px] items-center gap-2 border-b border-sep apple-bar px-4">
          {tertutup && (
            <button
              type="button"
              onClick={toggle}
              title={mac ? "Tampilkan sidebar (⌃⌘S)" : "Tampilkan sidebar (Ctrl+Alt+S)"}
              aria-label="Tampilkan sidebar"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-label-2 transition-colors hover:bg-fill hover:text-label"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
          )}
          <div className="min-w-0 flex-1">{topBar}</div>
          {tertutup && (
            <button
              type="button"
              onClick={() => setPintasan((v) => !v)}
              title={mac ? "Pintasan keyboard (⌘/)" : "Pintasan keyboard (Ctrl+/)"}
              aria-label="Pintasan keyboard"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-label-2 transition-colors hover:bg-fill hover:text-label"
            >
              <Keyboard className="h-4 w-4" />
            </button>
          )}
          {lebar && (
            <button
              type="button"
              onClick={toggleInsp}
              title={inspTutup ? `Tampilkan panel kanan (${mac ? "⌥⌘I" : "Ctrl+Alt+I"})` : `Sembunyikan panel kanan (${mac ? "⌥⌘I" : "Ctrl+Alt+I"})`}
              aria-label={inspTutup ? "Tampilkan panel kanan" : "Sembunyikan panel kanan"}
              aria-pressed={!inspTutup}
              className={cx(
                "flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-fill",
                inspTutup ? "text-label-2" : "text-tint"
              )}
            >
              <PanelRight className="h-4 w-4" />
            </button>
          )}
        </header>
        <div className="flex flex-1 items-start">
          <main className="mx-auto w-full min-w-0 max-w-[1440px] flex-1 space-y-4 px-6 py-5 pb-10">{children}</main>
          {/* Inspector kanan: Sheet ber-prop `inspector` dirender ke sini di desktop */}
          <aside
            id="mac-inspector"
            aria-label="Panel kanan"
            data-tersembunyi={inspTerlihat ? "0" : "1"}
            className="sticky top-[52px] h-[calc(100vh-52px)] w-[320px] shrink-0 overflow-y-auto border-l border-sep bg-surface/60 backdrop-blur-xl"
          />
        </div>
      </div>
    </div>
    </InspectorProvider>
  );
};

/** Pembungkus halaman utama adaptif (macOS Sidebar + Toolbar / iOS Top Bar + Bottom Tab Bar). */
export const AppShell: React.FC<{
  activeKey: string;
  /** Kunci aktif untuk tab bar bawah bila berbeda dari sidebar (mis. sidebar memilih sub-menu). */
  mobileActiveKey?: string;
  onSelectKey: (key: string) => void;
  sidebarSections?: NavSection[];
  sidebarHeader?: React.ReactNode;
  sidebarFooter?: React.ReactNode;
  mobileTabs?: NavItem[];
  topBar?: React.ReactNode;
  floatingTopBar?: boolean;
  maxWidth?: keyof typeof MAX_LEBAR;
  children: React.ReactNode;
}> = ({
  activeKey,
  mobileActiveKey,
  onSelectKey,
  sidebarSections = [],
  sidebarHeader,
  sidebarFooter,
  mobileTabs = [],
  topBar,
  floatingTopBar = false,
  maxWidth = "6xl",
  children,
}) => {
  const platform = usePlatform();
  const mode = useLayoutMode();
  const lebar1024 = useLebarMinimal(1024);
  const tabletMendatar = mode === "tablet" && lebar1024;
  const hasSidebar = sidebarSections.length > 0;
  const hasBottomTabs = mobileTabs.length > 0;
  const tabKecil = useTabBarKecil(hasBottomTabs && platform === "ios" && mode === "phone");
  const [sidebarBuka, setSidebarBuka] = useState(false);
  const [sidebarTabletTutup, setSidebarTabletTutup] = useState(false);
  // Ganti menu: konten baru masuk dengan pudar halus (opacity saja, ±180ms)
  const mainRef = React.useRef<HTMLElement>(null);
  const kunciAktif = mobileActiveKey ?? activeKey;
  const pertama = React.useRef(true);
  useEffect(() => {
    if (pertama.current) {
      pertama.current = false;
      return;
    }
    const el = mainRef.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    el.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "cubic-bezier(0.32,0.72,0,1)" });
  }, [kunciAktif]);
  const pilih = (key: string) => {
    setSidebarBuka(false);
    onSelectKey(key);
  };
  useEffect(() => {
    if (lebar1024) setSidebarBuka(false);
  }, [lebar1024]);
  useEffect(() => {
    if (!sidebarBuka) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setSidebarBuka(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [sidebarBuka]);

  if (platform === "mac" && hasSidebar) {
    return (
      <MacShell
        activeKey={activeKey}
        onSelectKey={onSelectKey}
        sidebarSections={sidebarSections}
        sidebarHeader={sidebarHeader}
        sidebarFooter={sidebarFooter}
        topBar={topBar}
      >
        {children}
      </MacShell>
    );
  }

  const sidebarTampilTetap = hasSidebar && !(tabletMendatar && sidebarTabletTutup);
  const toggleSidebarTablet = () => {
    if (tabletMendatar) setSidebarTabletTutup((v) => !v);
    else setSidebarBuka((v) => !v);
  };

  return (
    <InspectorProvider value={{ terlihat: tabletMendatar, toggle: () => {} }}>
    <SidebarTabletCtx.Provider value={hasSidebar ? { buka: toggleSidebarTablet, lebar: tabletMendatar } : null}>
    <div className="flex min-h-screen bg-transparent text-label">
      {hasSidebar && sidebarBuka && (
        <div aria-hidden onClick={() => setSidebarBuka(false)} className="fixed inset-0 z-[45] hidden bg-black/30 ios-anim-backdrop md:block lg:hidden" />
      )}
      {hasSidebar && (
        <aside
          aria-label="Navigasi utama"
          className={cx(
            "hidden shrink-0 top-0 h-screen flex-col border-r border-sep apple-bar select-none",
            sidebarTampilTetap && "lg:flex lg:w-[260px] lg:sticky",
            sidebarBuka && "md:fixed md:inset-y-0 md:left-0 md:z-50 md:flex md:w-[300px] md:rounded-r-[22px] md:shadow-float md:animate-[iosSidebarMasuk_320ms_cubic-bezier(0.32,0.72,0,1)] lg:sticky lg:z-auto lg:w-[260px] lg:rounded-none lg:shadow-none lg:animate-none"
          )}
        >
          {sidebarBuka && (
            <div className="hidden items-center justify-end px-3 pt-3 md:flex lg:hidden">
              <button
                type="button"
                onClick={() => setSidebarBuka(false)}
                aria-label="Sembunyikan sidebar"
                title="Sembunyikan sidebar"
                className="flex h-9 w-9 items-center justify-center rounded-full text-label-2 transition-colors hover:bg-fill hover:text-label"
              >
                <PanelLeft className="h-5 w-5" />
              </button>
            </div>
          )}
          {sidebarHeader && <div className="shrink-0 px-4 pt-4 pb-3">{sidebarHeader}</div>}

          <nav className="flex-1 overflow-y-auto px-3 py-2 space-y-4">
            {sidebarSections.map((sec, sIdx) => (
              <div key={sec.title ?? sIdx}>
                {sec.title && (
                  <div className="px-2.5 pb-1.5 text-caption2 font-semibold uppercase tracking-[0.06em] text-label-3">
                    {sec.title}
                  </div>
                )}
                <div className="space-y-0.5">
                  {sec.items.map((item) => {
                    const active = item.key === activeKey;
                    const color = item.color ?? "blue";
                    return (
                      <button
                        key={item.key}
                        data-tur={`nav-${item.key}`}
                        type="button"
                        onClick={() => pilih(item.key)}
                        aria-current={active ? "page" : undefined}
                        className={cx(
                          "group flex min-h-[44px] w-full items-center gap-2.5 rounded-full px-3 py-2 text-left text-subhead transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                          active
                            ? cx("font-semibold", AKSEN_TILE[color].pill)
                            : "font-medium text-label-2 hover:bg-fill/70 hover:text-label"
                        )}
                      >
                        <IconBadge color={color} size="sm" variant={active ? "solid" : "tinted"}>
                          {item.icon}
                        </IconBadge>
                        <span className="min-w-0 flex-1 truncate">{item.label}</span>
                        {item.dot && <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-positive" />}
                        {item.badge !== undefined && (
                          <span className="shrink-0 rounded-full bg-fill px-1.5 py-0.5 text-caption2 font-semibold tabular-nums text-label-2">
                            {item.badge}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </nav>

          {sidebarFooter && <div className="shrink-0 border-t border-sep px-3 py-3">{sidebarFooter}</div>}
        </aside>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        {topBar && (
          floatingTopBar ? (
            <header
              className={cx(
                "urban-lapis-gpu fixed top-0 right-0 z-30 pointer-events-none",
                sidebarTampilTetap ? "left-0 lg:left-[260px]" : "left-0"
              )}
            >
              <div className="pointer-events-auto">{topBar}</div>
            </header>
          ) : (
            <header className="sticky top-0 z-30 border-b border-sep apple-bar pt-[env(safe-area-inset-top)]">
              <div className={cx("mx-auto w-full px-4 md:px-6 lg:px-8", MAX_LEBAR[maxWidth])}>{topBar}</div>
            </header>
          )
        )}

        <div className="flex flex-1 items-start">
          <main
            ref={mainRef}
            style={floatingTopBar && topBar ? { paddingTop: "calc(var(--app-header-height, 148px) + 14px)" } : undefined}
            className={cx(
              "mx-auto w-full min-w-0 flex-1 px-4 py-4 md:px-6 md:py-6 lg:px-8 space-y-5 sm:space-y-6",
              hasBottomTabs ? "pb-[calc(92px+var(--ruang-bawah-ekstra,0px)+env(safe-area-inset-bottom))] md:pb-[calc(40px+var(--ruang-bawah-ekstra,0px))] lg:pb-10" : "pb-10",
              MAX_LEBAR[maxWidth]
            )}
          >
            {children}
          </main>
          {/* iPad mendatar (≥1024px): panel detail berdampingan (tersembunyi otomatis via :empty saat tidak ada detail terbuka) */}
          {tabletMendatar && (
            <aside
              id="mac-inspector"
              aria-label="Panel detail"
              data-tablet-split="1"
              style={
                floatingTopBar && topBar
                  ? {
                      top: "calc(var(--app-header-height, 108px) + 14px)",
                      height: "calc(100vh - var(--app-header-height, 108px) - 14px)",
                    }
                  : undefined
              }
              className={cx(
                "sticky w-[360px] shrink-0 overflow-y-auto border-l border-sep bg-surface/85 backdrop-blur-xl",
                !(floatingTopBar && topBar) && "top-0 h-screen"
              )}
            />
          )}
        </div>
      </div>

      {/* iOS 27 scroll edge effect: konten yang lewat di bawah status bar (PWA) ikut buram */}
      <div aria-hidden className={cx("pointer-events-none fixed inset-x-0 top-0 z-[29] apple-bar urban-tepi-gulir lg:hidden", floatingTopBar && topBar ? "h-[calc(env(safe-area-inset-top)+22px)]" : "h-[env(safe-area-inset-top)]")} />

      {/* Bottom tab bar hanya untuk HP (<768px); iPad tegak (768–1023px) memakai sidebar melayang */}
      {hasBottomTabs && (
        <nav
          aria-label="Tab navigasi"
          className="urban-lapis-gpu md:hidden fixed inset-x-0 bottom-0 z-40 px-4 pt-1 pb-[max(10px,env(safe-area-inset-bottom))] pointer-events-none select-none"
        >
          <div
            className={cx(
              "mx-auto pointer-events-auto rounded-full apple-glass border border-[var(--ui-glass-border)] shadow-float p-1 transition-[max-width,transform] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
              tabKecil ? "max-w-[300px] translate-y-1" : "max-w-md"
            )}
          >
            {/* 5 tab: celah & padding dirapatkan supaya label (Monitoring, Pembukuan) tetap utuh di HP 360px */}
            <div className={cx("grid", mobileTabs.length >= 5 ? "gap-0.5" : "gap-1")} style={{ gridTemplateColumns: `repeat(${mobileTabs.length}, minmax(0, 1fr))` }}>
              {mobileTabs.map((item) => {
                const active = item.key === (mobileActiveKey ?? activeKey);
                return (
                  <button
                    key={item.key}
                    data-tur={`nav-${item.key}`}
                    type="button"
                    onClick={() => onSelectKey(item.key)}
                    aria-current={active ? "page" : undefined}
                    className={cx(
                      "relative flex flex-col items-center justify-center gap-0.5 rounded-full py-1 transition-[min-height,color,background-color,transform] duration-200",
                      tabKecil ? "min-h-[40px]" : "min-h-[52px]",
                      mobileTabs.length >= 5 ? "px-0" : "px-2",
                      " active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                      active
                        ? "bg-[var(--ui-fill-2)] text-tint shadow-[inset_0_1px_0_rgba(255,255,255,0.45)] dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]"
                        : "text-label-2 hover:text-label"
                    )}
                  >
                    <span className="relative flex h-6 w-6 items-center justify-center [&>svg]:h-5 [&>svg]:w-5">
                      {item.icon}
                      {item.dot && <span aria-hidden className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-negative ring-2 ring-surface" />}
                    </span>
                    <span className={cx("max-w-full truncate text-caption2 leading-tight", active ? "font-semibold" : "font-medium", tabKecil && "sr-only")}>
                      {item.shortLabel ?? item.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </nav>
      )}
    </div>
    </SidebarTabletCtx.Provider>
    </InspectorProvider>
  );
};

/** Kepala halaman bergaya iOS Large Title / macOS View Header. */
export const PageHeader: React.FC<{
  eyebrow?: React.ReactNode;
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  icon?: React.ReactNode;
  iconColor?: WarnaIkon;
  badge?: React.ReactNode;
  right?: React.ReactNode;
  className?: string;
}> = ({ eyebrow, title, subtitle, icon, iconColor = "blue", badge, right, className }) => (
  <div className={cx("flex flex-wrap items-center justify-between gap-3", className)}>
    <div className="flex min-w-0 items-center gap-3">
      {icon && (
        <IconBadge color={iconColor} className="h-9 w-9 rounded-[10px] [&>svg]:h-5 [&>svg]:w-5">
          {icon}
        </IconBadge>
      )}
      <div className="min-w-0">
        {eyebrow && <div className="text-caption2 font-semibold uppercase tracking-[0.06em] text-label-2">{eyebrow}</div>}
        <div className="flex items-center gap-2">
          <h1 className="truncate font-display text-title2 sm:text-title1 text-label">{title}</h1>
          {badge}
        </div>
        {subtitle && <p className="truncate text-footnote text-label-2">{subtitle}</p>}
      </div>
    </div>
    {right && <div className="flex shrink-0 items-center gap-2">{right}</div>}
  </div>
);
