import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  Calendar,
  Image,
  Plus,
  QrCode,
  Save,
  Settings,
  Share,
  ShoppingCart,
  User,
  X,
  MoreHorizontal,
} from "lucide-react";
import { PresenceData } from "../hooks/usePresence";
import { AlertDialog, MenuButton, TombolSidebarTablet, useDesktopMac, useGayaHeader, warnaPengguna } from "../ui";

type HeaderProps = {
  rootRef?: React.RefObject<HTMLDivElement>;
  tanggal: string;
  sectionTitle?: string;

  onSharePDF: () => void;
  onOpenScan: () => void;
  onOpenPOS: () => void;
  onOpenGallery?: () => void;
  onOpenSettings?: () => void;
  isSuperAdminOrOwner?: boolean;

  hasData: boolean;
  mandatoryFilled: boolean;
  isEditing: boolean;
  hasUnsavedChanges: boolean;
  onSaveEdit: () => void;
  onAddData: () => void;
  onCancelEdit: () => void;
  userEmail?: string;
  userProfilePic?: string;
  activeUsers?: PresenceData[];
  onHeightChange?: (h: number) => void;
  hasPOSUpdate?: boolean;
  /** Tombol Tambah Data / Simpan / PDF hanya tampil di halaman Pembukuan */
  aksiPembukuan?: boolean;
};

export default function Header({
  tanggal,
  sectionTitle,
  onSharePDF,
  onOpenScan,
  onOpenPOS,
  onOpenGallery,
  onOpenSettings,
  isSuperAdminOrOwner,
  hasData,
  mandatoryFilled,
  isEditing,
  hasUnsavedChanges,
  onSaveEdit,
  onAddData,
  onCancelEdit,
  userEmail,
  userProfilePic,
  activeUsers,
  onHeightChange,
  hasPOSUpdate,
  aksiPembukuan = true,
}: HeaderProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [openConfirm, setOpenConfirm] = useState(false);
  const [openEmptyAlert, setOpenEmptyAlert] = useState(false);
  const [openMandatoryAlert, setOpenMandatoryAlert] = useState(false);

  const scrolledRef = useRef(false);
  const ticking = useRef(false);

  useEffect(() => {
    const onScroll = () => {
      if (!ticking.current) {
        window.requestAnimationFrame(() => {
          const y = window.scrollY;
          if (y > 50 && !scrolledRef.current) {
            scrolledRef.current = true;
            setScrolled(true);
          } else if (y < 20 && scrolledRef.current) {
            scrolledRef.current = false;
            setScrolled(false);
          }
          ticking.current = false;
        });
        ticking.current = true;
      }
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Ganti halaman (tombol Tambah data/Export muncul-hilang): ukur sebelum paint — konten tidak bergoyang
  const measureRef = useRef<() => void>();
  useLayoutEffect(() => {
    measureRef.current?.();
  }, [aksiPembukuan, sectionTitle]);

  // Rekam tinggi header hanya saat posisi normal (belum menyusut) agar tidak terjadi scroll jump
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let lastHeight = 0;

    const measure = () => {
      // Tinggi header saat ini (termasuk mode ringkas saat menggulir) — untuk elemen melekat di bawahnya
      const live = el.offsetHeight;
      if (live > 0) document.documentElement.style.setProperty("--app-header-live", `${live}px`);
      if (scrolledRef.current) return;
      const h = el.offsetHeight;
      if (h > 0 && Math.abs(h - lastHeight) > 2) {
        lastHeight = h;
        document.documentElement.style.setProperty("--app-header-height", `${h}px`);
        if (onHeightChange) onHeightChange(h);
      }
    };

    measure();

    // Ukur di frame yang sama (bukan ditunda 320ms) — konten tidak lagi "melompat" belakangan saat header berubah tinggi
    measureRef.current = measure;
    // Saat header menyusut/membesar (animasi gulir) jangan ukur tiap frame — tunggu animasi selesai.
    // Ganti halaman tetap diukur seketika lewat useLayoutEffect di atas.
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    const ro = new ResizeObserver(() => {
      clearTimeout(timeoutId);
      timeoutId = setTimeout(measure, 320);
    });

    ro.observe(el);

    return () => {
      ro.disconnect();
      clearTimeout(timeoutId);
    };
  }, [onHeightChange]);

  const handleCreateCheck = () => {
    if (!hasData) {
      setOpenEmptyAlert(true);
    } else if (!mandatoryFilled) {
      setOpenMandatoryAlert(true);
    } else {
      setOpenConfirm(true);
    }
  };

  const handleConfirmOk = () => {
    setOpenConfirm(false);
    onAddData();
  };

  const namaPendek = userEmail?.split("@")[0] || "User";
  // macOS 27 (desktop beta): header menjadi isi unified toolbar 52pt — tanpa panel kaca, tombol ringkas
  const mac = useDesktopMac();
  const isAppleOs = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);
  const ringkas = scrolled || mac;

  // Desktop macOS: Ctrl+S / ⌘S = tombol Simpan / Tambah Data yang sedang tampil (hanya saat tidak ada modal di atasnya)
  const simpanRef = useRef<() => void>(() => {});
  simpanRef.current = () => {
    if (hasData && isEditing && hasUnsavedChanges) onSaveEdit();
    else handleCreateCheck();
  };
  useEffect(() => {
    if (!mac || !aksiPembukuan) return;
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "s") {
        if (document.querySelector('[aria-modal="true"]')) return;
        e.preventDefault();
        simpanRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mac, aksiPembukuan]);

  const utilityIcons = (compact?: boolean, showSettings?: boolean) => (
    <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
      {isSuperAdminOrOwner && onOpenGallery && (
        <IconButton
          onClick={onOpenGallery}
          icon={<Image className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" />}
          title="Galeri Media Sosial URBAN"
          compact={compact}
        />
      )}
      <IconButton
        onClick={onOpenPOS}
        icon={<ShoppingCart className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" />}
        title="Kasir URBAN"
        hasBadge={hasPOSUpdate}
        compact={compact}
      />
      <IconButton
        onClick={onOpenScan}
        icon={<QrCode className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" />}
        title="Scan QR Code"
        compact={compact}
      />
      {showSettings && onOpenSettings && (
        <IconButton
          tur="pengaturan"
          onClick={onOpenSettings}
          icon={<Settings className="w-[18px] h-[18px] sm:w-[19px] sm:h-[19px]" />}
          title={mac ? `Pengaturan (${isAppleOs ? "⌘," : "Ctrl+,"})` : "Pengaturan"}
          compact={compact}
        />
      )}
    </div>
  );

  const renderActionButtons = () => (
    <div className="flex flex-col gap-1.5 w-full md:w-auto">
      {hasData && isEditing && hasUnsavedChanges ? (
        <>
          <div className="flex items-center gap-2">
            <ActionButton
              onClick={onCancelEdit}
              icon={<X className="w-4 h-4" />}
              label="Batal"
              variant="secondary"
              compact={ringkas}
              className="flex-1 md:flex-none justify-center"
            />
            <ActionButton
              onClick={onSaveEdit}
              icon={<Save className="w-4 h-4" />}
              label="Simpan"
              variant="primary"
              compact={ringkas}
              className="flex-1 md:flex-none justify-center"
            />
          </div>
          <div className="flex items-center gap-2">
            <ActionButton
              onClick={handleCreateCheck}
              icon={<Plus className="w-4 h-4" />}
              label="Baru"
              variant="tinted"
              compact={ringkas}
              className="flex-1 md:flex-none justify-center"
            />
            <ActionButton
              onClick={onSharePDF}
              icon={<Share className="w-4 h-4" />}
              label={ringkas ? "PDF" : "Export PDF"}
              variant="secondary"
              compact={ringkas}
              className="flex-1 md:flex-none justify-center"
            />
          </div>
        </>
      ) : (
        <div className="flex items-center gap-2">
          <ActionButton
            onClick={handleCreateCheck}
            icon={<Plus className="w-4 h-4" />}
            label={ringkas ? "Catat" : hasData ? "Tambah Data" : "Catatan"}
            variant="primary"
            compact={ringkas}
            className="flex-1 md:flex-none justify-center"
          />
          <ActionButton
            onClick={onSharePDF}
            icon={<Share className="w-4 h-4" />}
            label={ringkas ? "PDF" : "Export PDF"}
            variant="secondary"
            compact={ringkas}
            className="flex-1 md:flex-none justify-center"
          />
        </div>
      )}
    </div>
  );

  const gaya = useGayaHeader();
  const chipInfo = (
    <>
                    <div data-tur="tanggal" className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-fill/85 border border-sep shrink-0">
                      <Calendar className="w-3 h-3 text-label-3" />
                      <span className="text-caption font-semibold text-label-2 tabular-nums">{tanggal}</span>
                    </div>

                    {activeUsers && activeUsers.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1" title="User Aktif (Live)">
                        {activeUsers.map((u) => {
                          return (
                            <div
                              key={u.uid}
                              style={{ backgroundColor: u.profileColor || warnaPengguna(u.email) }}
                              className="flex items-center gap-1 px-2 py-0.5 rounded-full shadow-xs text-white"
                              title={`Sedang aktif di tab: ${u.tab}`}
                            >
                              <span
                                className="text-caption2 font-bold tracking-wide uppercase max-w-[96px] truncate"
                                style={{ textShadow: "0 1px 2px rgba(0,0,0,0.2)" }}
                              >
                                {u.email === userEmail ? "SAYA" : u.email.split("@")[0]}
                              </span>
                              {u.tab === "UPDATE STOK" && (
                                <span
                                  className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shadow-[0_0_5px_rgba(255,255,255,0.8)] shrink-0"
                                  title="Sedang mengedit stok"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
    </>
  );
  const editBerubah = hasData && isEditing && hasUnsavedChanges;
  const aksiJudul = (
    <>
      <button
        type="button"
        onClick={editBerubah ? onSaveEdit : handleCreateCheck}
        aria-label={editBerubah ? "Simpan" : "Tambah data"}
        title={mac ? `${editBerubah ? "Simpan" : "Tambah data"} (${isAppleOs ? "⌘S" : "Ctrl+S"})` : editBerubah ? "Simpan" : "Tambah data"}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-action text-action-label transition-[transform,opacity] active:scale-95 active:opacity-80"
      >
        {editBerubah ? <Save className="h-[18px] w-[18px]" /> : <Plus className="h-5 w-5" />}
      </button>
      <MenuButton
        label="Aksi pembukuan"
        className="!h-9 !w-9"
        items={[
          ...(editBerubah
            ? [
                { label: "Batal ubah", icon: <X className="h-4 w-4" />, onSelect: onCancelEdit },
                { label: "Pembukuan baru", icon: <Plus className="h-4 w-4" />, onSelect: handleCreateCheck },
              ]
            : []),
          { label: "Export PDF", icon: <Share className="h-4 w-4" />, onSelect: onSharePDF },
        ]}
      >
        <MoreHorizontal />
      </MenuButton>
    </>
  );

  // Floating frosted-glass panel
  const glassContainer = mac ? "w-full" : [
    "mx-auto w-full max-w-6xl px-4 md:px-8 transition-[padding] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
    scrolled ? "pt-[max(0.65rem,env(safe-area-inset-top))] sm:pt-4" : "pt-[max(1rem,env(safe-area-inset-top))] sm:pt-6",
  ].join(" ");

  const glassPanel = mac ? "relative" : [
    "relative overflow-hidden apple-glass",
    "border border-[var(--ui-glass-border)] ring-1 ring-edge",
    "transition-[padding,border-radius,background-color] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)]",
    scrolled
      ? "rounded-card md:rounded-full p-3 sm:px-5 sm:py-2.5 shadow-float"
      : gaya === "judul" ? "rounded-card sm:rounded-[28px] px-4 py-3 sm:p-6 shadow-card" : "rounded-card sm:rounded-[28px] p-4 sm:p-6 shadow-card",
  ].join(" ");

  return (
    <>
      <div ref={containerRef} className={glassContainer}>
        <div className={glassPanel}>
          {/* Subtle glass top-left highlight */}
          {!mac && <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/50 via-transparent to-transparent dark:from-white/5" />}

          {/* MOBILE HEADER (< md) — opsi "Judul besar" (iOS): judul halaman yang menyusut + aksi ＋ / ⋯ */}
          {gaya === "judul" && !mac ? (
            <div className="relative z-10 md:hidden">
              {/* Baris bilah: info (atau judul ringkas saat menggulir) + aksi; judul besar di baris sendiri seperti iOS */}
              <div className="flex min-h-[36px] items-center justify-between gap-2">
                {scrolled ? (
                  <h1 className="min-w-0 truncate text-headline font-semibold text-label">{sectionTitle || "Pembukuan"}</h1>
                ) : (
                  <div className="flex min-w-0 flex-wrap items-center gap-1.5">{chipInfo}</div>
                )}
                <div className="flex shrink-0 items-center gap-1">
                  {utilityIcons(true, !isSuperAdminOrOwner)}
                  {aksiPembukuan && <div data-tur="aksi" className="contents">{aksiJudul}</div>}
                </div>
              </div>
              <h1
                className={`truncate text-display font-bold tracking-tight text-label transition-[max-height,opacity,margin] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                  scrolled ? "mt-0 max-h-0 overflow-hidden opacity-0" : "mt-1 max-h-12 opacity-100"
                }`}
                aria-hidden={scrolled}
              >
                {sectionTitle || "Pembukuan"}
              </h1>
            </div>
          ) : (
          /* Klasik (bawaan): Avatar + sapaan + presence + ikon utilitas di atas, aksi penuh di bawah */
          <div className="flex flex-col gap-3 md:hidden relative z-10">
            <div className="flex items-start justify-between gap-2 w-full min-w-0">
              <div className="flex items-center gap-3 min-w-0 flex-1">
                <div
                  className={`relative shrink-0 overflow-hidden rounded-full bg-fill shadow-inner flex items-center justify-center border border-white/40 dark:border-white/10 transition-[width,height] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    scrolled ? "w-10 h-10" : "w-14 h-14"
                  }`}
                >
                  {userProfilePic ? (
                    <img src={userProfilePic} alt="Profile" className="w-full h-full object-cover" decoding="async" />
                  ) : (
                    <User className={scrolled ? "w-4 h-4 text-label-2" : "w-6 h-6 text-label-2"} />
                  )}
                </div>

                <div className="flex flex-col min-w-0 flex-1">
                  <h1
                    className={`font-bold tracking-tight text-label truncate transition-[font-size] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      scrolled ? "text-headline" : "text-title3"
                    }`}
                  >
                    Hi, {namaPendek}
                  </h1>
                  <span
                    className={`text-caption sm:text-footnote font-normal text-label-2 truncate transition-[max-height,opacity,margin] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      scrolled ? "opacity-0 max-h-0 overflow-hidden mt-0" : "opacity-100 max-h-6 mt-0.5"
                    }`}
                  >
                    Pembukuan Digital, URBAN Gaming
                  </span>

                  <div
                    className={`flex flex-wrap items-center gap-1.5 transition-[max-height,opacity,margin] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                      scrolled ? "opacity-0 max-h-0 overflow-hidden mt-0" : "opacity-100 max-h-24 mt-1.5"
                    }`}
                  >
                    {chipInfo}
                  </div>
                </div>
              </div>

              <div className="flex items-center shrink-0">{utilityIcons(ringkas, !isSuperAdminOrOwner)}</div>
            </div>

            {aksiPembukuan && <div data-tur="aksi" className="contents">{renderActionButtons()}</div>}
          </div>
          )}

          {/* DESKTOP TOPBAR (md+): Dioptimalkan tanpa profil, tanggal & presence ganda (sudah tampil di Sidebar) */}
          <div className="hidden md:flex items-center justify-between gap-4 w-full relative z-10 min-w-0">
            <div className="flex items-center gap-3 min-w-0">
              {!mac && <TombolSidebarTablet className="-ml-1.5" />}
              <div className="min-w-0">
                <h1
                  className={`font-bold tracking-tight text-label truncate transition-[font-size] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    mac ? "text-title3" : scrolled ? "text-headline" : "text-title2 lg:text-title1"
                  }`}
                >
                  {sectionTitle || "Pembukuan Digital"}
                </h1>
                <div
                  className={`text-footnote text-label-2 truncate transition-[max-height,opacity] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    scrolled || mac ? "opacity-0 max-h-0 overflow-hidden" : "opacity-100 max-h-6"
                  }`}
                >
                  URBAN Gaming · Pembukuan Digital
                </div>
              </div>
            </div>

            {/* macOS: slot tengah toolbar untuk kontrol halaman (segmen, filter) */}
            {mac && <div id="mac-toolbar-tengah" className="flex min-w-0 flex-1 items-center justify-center gap-2" />}
            <div className="flex items-center gap-2 shrink-0">
              {aksiPembukuan && <div data-tur="aksi" className="contents">{renderActionButtons()}</div>}
              {aksiPembukuan && <div className="w-px h-7 bg-sep mx-1" aria-hidden />}
              {utilityIcons(ringkas, false)}
            </div>
          </div>
        </div>
      </div>

      <AlertDialog
        open={openConfirm}
        onClose={() => setOpenConfirm(false)}
        zClassName="z-[270]"
        icon={<Save />}
        iconColor="blue"
        title="Simpan Data?"
        description="Pastikan Anda sudah melakukan screenshot bukti jika diperlukan. Data ini akan disimpan permanen."
        actions={[
          { label: "Batal", role: "cancel", onClick: () => setOpenConfirm(false) },
          { label: "Simpan", role: "primary", onClick: handleConfirmOk },
        ]}
      />

      <AlertDialog
        open={openEmptyAlert}
        onClose={() => setOpenEmptyAlert(false)}
        zClassName="z-[270]"
        icon={<AlertTriangle />}
        iconColor="yellow"
        title="Form Masih Kosong"
        description="Isi setidaknya satu nilai atau rincian sebelum menyimpan."
        actions={[
          { label: "Mengerti", role: "primary", onClick: () => setOpenEmptyAlert(false) },
        ]}
      />

      <AlertDialog
        open={openMandatoryAlert}
        onClose={() => setOpenMandatoryAlert(false)}
        zClassName="z-[270]"
        icon={<AlertTriangle />}
        iconColor="yellow"
        title="Data Belum Lengkap"
        description={
          <>
            Absen Pagi, Absen Siang, Ruko Buka, dan Ruko Tutup{" "}
            <strong className="font-semibold text-label">wajib diisi</strong> sebelum menyimpan data (untuk shift Libur cukup isi Ruko Buka &amp; Ruko Tutup).
          </>
        }
        actions={[
          { label: "Mengerti", role: "primary", onClick: () => setOpenMandatoryAlert(false) },
        ]}
      />
    </>
  );
}

type ButtonVariant = "primary" | "tinted" | "secondary";

const ActionButton = ({
  onClick,
  icon,
  label,
  variant = "secondary",
  compact = false,
  className = "",
}: {
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  variant?: ButtonVariant;
  compact?: boolean;
  className?: string;
}) => {
  const base =
    "group relative flex items-center gap-1.5 rounded-full transition-[transform,opacity,background-color,padding] duration-200 active:scale-[0.97] disabled:opacity-50 font-semibold select-none overflow-hidden whitespace-nowrap desk:min-h-[30px] desk:py-1 desk:text-callout desk:font-medium";
  const size = compact ? "px-3.5 py-1.5 text-footnote" : "px-4 py-2.5 min-h-[42px] text-subhead";
  const variants: Record<ButtonVariant, string> = {
    primary: "bg-action text-action-label hover:opacity-90 shadow-card",
    tinted: "bg-action/[0.08] text-action dark:bg-action/[0.15] hover:bg-action/[0.13] border border-sep",
    secondary: "bg-fill text-label hover:brightness-95 border border-sep",
  };
  return (
    <button type="button" onClick={onClick} className={`${base} ${size} ${variants[variant]} ${className}`}>
      {variant === "primary" && (
        <div className="pointer-events-none absolute inset-0 -translate-x-full group-hover:animate-[shimmer_1.5s_infinite] bg-gradient-to-r from-transparent via-white/15 dark:via-black/15 to-transparent z-10" />
      )}
      <span className="relative z-0">{icon}</span>
      <span className="relative z-0">{label}</span>
    </button>
  );
};

const IconButton = ({
  onClick,
  icon,
  title,
  hasBadge,
  compact,
  tur,
}: {
  onClick: () => void;
  icon: React.ReactNode;
  title: string;
  hasBadge?: boolean;
  compact?: boolean;
  tur?: string;
}) => (
  <button
    type="button"
    data-tur={tur}
    onClick={onClick}
    title={title}
    aria-label={title}
    className={`relative rounded-full text-label-2 hover:text-label hover:bg-fill active:scale-95 border border-transparent hover:border-sep transition-[transform,color,background-color,padding] duration-200 ${
      compact ? "p-2" : "p-2 sm:p-2.5"
    }`}
  >
    {icon}
    {hasBadge && (
      <span className="absolute top-1.5 right-1.5 w-2 h-2 bg-negative rounded-full ring-2 ring-surface animate-pulse pointer-events-none" />
    )}
  </button>
);
