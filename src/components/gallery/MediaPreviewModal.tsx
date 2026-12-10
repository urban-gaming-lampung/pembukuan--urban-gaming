import React, { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Bookmark,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  MoreHorizontal,
  Pencil,
  Share,
  Trash2,
  X,
} from "lucide-react";
import { Button, Eyebrow, IconButton, MenuButton, MOTION, Pill, cx } from "../../ui";
import { useBackHandler } from "../../lib/gestureBack";
import {
  CATEGORY_COLOR,
  formatTimeAgo,
  labelFormatRasio,
  type MediaItem,
} from "./mediaHelpers";

interface MediaPreviewModalProps {
  item: MediaItem | null;
  items: MediaItem[];
  isSuperAdminOrOwner: boolean;
  /** Nonaktifkan pintasan keyboard saat lembar/dialog lain (Edit, Share, Hapus) sedang terbuka di atasnya */
  hasOverlayAbove: boolean;
  onSelect: (item: MediaItem) => void;
  onClose: () => void;
  onShare: (item: MediaItem) => void;
  onCopyCaption: (caption: string) => void;
  onDownload: (item: MediaItem) => void;
  onTogglePin: (item: MediaItem) => void;
  onEdit: (item: MediaItem) => void;
  onDelete: (item: MediaItem) => void;
}

/**
 * Pop-up Pratinjau Story bergaya iPhone (Apple iOS 27 Liquid Glass + Product Bezel).
 * - Stage kiri/atas menampilkan frame HP iPhone Story lengkap (Dynamic Island, bar progress Story,
 *   header URBAN Gaming, caption Story, & Home Indicator).
 * - Panel inspektor kanan/bawah memakai material kaca Apple iOS 27 (.apple-sheet) adaptif Light & Dark Mode.
 */
export default function MediaPreviewModal({
  item,
  items,
  isSuperAdminOrOwner,
  hasOverlayAbove,
  onSelect,
  onClose,
  onShare,
  onCopyCaption,
  onDownload,
  onTogglePin,
  onEdit,
  onDelete,
}: MediaPreviewModalProps) {
  useBackHandler(Boolean(item) && !hasOverlayAbove, onClose, { priority: 75, label: "Galeri" });
  const [justCopied, setJustCopied] = useState(false);
  // Story: geser kiri/kanan (isi berganti, bingkai diam), ketuk tepi = sebelumnya/berikutnya, tarik turun = tutup
  const [geser, setGeser] = useState({ dx: 0, dy: 0, animasi: false });
  const layarRef = useRef<HTMLDivElement>(null);
  const awalGeser = useRef<{ x: number; y: number; t: number; arah: "" | "x" | "y"; target: EventTarget | null } | null>(null);

  const currentIdx = item ? items.findIndex((x) => x.id === item.id) : -1;
  const canPrev = currentIdx > 0;
  const canNext = currentIdx >= 0 && currentIdx < items.length - 1;

  useEffect(() => {
    setJustCopied(false);
  }, [item?.id]);

  useEffect(() => {
    if (!item || hasOverlayAbove) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowLeft" && canPrev) {
        e.preventDefault();
        onSelect(items[currentIdx - 1]);
      } else if (e.key === "ArrowRight" && canNext) {
        e.preventDefault();
        onSelect(items[currentIdx + 1]);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [item, hasOverlayAbove, onClose, canPrev, canNext, items, currentIdx, onSelect]);

  const lebarLayar = () => layarRef.current?.offsetWidth || 300;
  const pindah = (arah: 1 | -1) => {
    const tujuan = items[currentIdx + arah];
    if (!tujuan) {
      setGeser({ dx: 0, dy: 0, animasi: true });
      return;
    }
    setGeser({ dx: -arah * lebarLayar(), dy: 0, animasi: true });
    window.setTimeout(() => {
      onSelect(tujuan);
      setGeser({ dx: 0, dy: 0, animasi: false });
    }, 260);
  };
  const story = {
    onPointerDown: (e: React.PointerEvent) => {
      if (geser.animasi) return;
      awalGeser.current = { x: e.clientX, y: e.clientY, t: performance.now(), arah: "", target: e.target };
    },
    onPointerMove: (e: React.PointerEvent) => {
      const a = awalGeser.current;
      if (!a) return;
      const dx = e.clientX - a.x;
      const dy = e.clientY - a.y;
      if (!a.arah && Math.hypot(dx, dy) > 8) {
        a.arah = Math.abs(dx) > Math.abs(dy) ? "x" : dy > 0 ? "y" : "";
        if (a.arah) (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
      }
      if (a.arah === "x") {
        const ujung = (dx > 0 && !canPrev) || (dx < 0 && !canNext);
        setGeser({ dx: ujung ? dx / 3 : dx, dy: 0, animasi: false });
      } else if (a.arah === "y") setGeser({ dx: 0, dy: Math.max(0, dy), animasi: false });
    },
    onPointerUp: (e: React.PointerEvent) => {
      const a = awalGeser.current;
      awalGeser.current = null;
      if (!a) return;
      const dx = e.clientX - a.x;
      const dy = e.clientY - a.y;
      const v = Math.abs(dx) / Math.max(1, performance.now() - a.t);
      if (a.arah === "x") {
        if ((dx < -lebarLayar() * 0.22 || (dx < -30 && v > 0.5)) && canNext) pindah(1);
        else if ((dx > lebarLayar() * 0.22 || (dx > 30 && v > 0.5)) && canPrev) pindah(-1);
        else setGeser({ dx: 0, dy: 0, animasi: true });
      } else if (a.arah === "y") {
        if (dy > 120) onClose();
        else setGeser({ dx: 0, dy: 0, animasi: true });
      } else if ((a.target as HTMLElement | null)?.tagName !== "VIDEO") {
        // Ketuk: sepertiga kiri = sebelumnya, sepertiga kanan = berikutnya
        const r = layarRef.current?.getBoundingClientRect();
        if (!r) return;
        const x = (e.clientX - r.left) / r.width;
        if (x < 0.33 && canPrev) pindah(-1);
        else if (x > 0.67 && canNext) pindah(1);
      }
    },
    onPointerCancel: () => {
      awalGeser.current = null;
      setGeser({ dx: 0, dy: 0, animasi: true });
    },
  };

  if (!item || typeof document === "undefined") return null;

  const isVideo = item.mediaType === "video";

  const handleQuickCopy = () => {
    onCopyCaption(item.caption || "");
    setJustCopied(true);
    setTimeout(() => setJustCopied(false), 1800);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[140] flex items-end sm:items-center justify-center sm:p-5 md:p-6 font-sans"
      role="dialog"
      aria-modal="true"
      aria-label={`Pratinjau Story ${item.title}`}
    >
      {/* Backdrop Apple iOS 27 — scrim redup ringan tanpa GPU blur layar penuh agar zoom & pratinjau mulus */}
      <div
        className={cx("absolute inset-0 bg-black/75 dark:bg-black/85", MOTION.backdrop)}
        onClick={onClose}
        aria-hidden
      />

      {/* Container Split Sheet (Mobile: Bottom Sheet, Desktop: Floating iOS 27 Split Window) */}
      <div
        className={cx(
          "relative z-10 w-full max-w-5xl h-[100dvh] sm:h-auto sm:max-h-[94vh] md:h-[min(88vh,740px)] flex flex-col md:flex-row overflow-hidden rounded-none sm:rounded-[34px] shadow-float ring-1 ring-white/25 dark:ring-white/[0.14] border border-white/20 dark:border-white/[0.10] bg-black",
          MOTION.sheet
        )}
      >
        {/* Mobile grabber */}
        <div className="hidden justify-center pt-2 pb-1 bg-black sm:flex md:hidden shrink-0" aria-hidden>
          <div className="h-[5px] w-9 rounded-full bg-white/30" />
        </div>

        {/* ============================================================
            LEFT / TOP: STAGE PREVIEW STORY IPHONE (APPLE PRODUCT BEZEL)
            ============================================================ */}
        <div className="relative min-h-0 flex-1 bg-black flex items-center justify-center px-4 pb-3.5 pt-[max(52px,calc(env(safe-area-inset-top)+44px))] sm:py-5 sm:shrink-0 md:flex-1 md:shrink md:p-6 overflow-hidden select-none">
          {/* Ambient soft glow di belakang HP iPhone */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                "radial-gradient(62% 58% at 50% 48%, rgba(97, 85, 245, 0.16), transparent 72%), radial-gradient(46% 42% at 84% 85%, rgba(255, 45, 85, 0.11), transparent 70%)",
            }}
          />

          {/* Counter posisi media (top-left stage) */}
          {items.length > 1 && currentIdx >= 0 && (
            <span className="absolute top-[max(12px,env(safe-area-inset-top))] left-3.5 sm:top-4 sm:left-4 z-20 hidden sm:inline-flex items-center px-2.5 py-1 rounded-full bg-white/[0.12] backdrop-blur-xl border border-white/15 text-caption2 font-semibold text-white/85 tabular-nums">
              {currentIdx + 1} / {items.length}
            </span>
          )}

          {/* Tombol tutup mobile mengambang (top-right stage) */}
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup pratinjau"
            title="Tutup pratinjau (Esc)"
            className="md:hidden hit-44 absolute top-[max(12px,env(safe-area-inset-top))] right-3.5 z-20 w-9 h-9 rounded-full bg-white/[0.14] hover:bg-white/[0.22] backdrop-blur-xl border border-white/20 flex items-center justify-center text-white active:scale-95 transition"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Tombol Navigasi Prev / Next (Liquid Glass) */}
          {canPrev && (
            <button
              type="button"
              onClick={() => onSelect(items[currentIdx - 1])}
              aria-label="Media sebelumnya"
              className="hit-44 absolute left-2.5 sm:left-4 top-1/2 hidden sm:flex -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.14] hover:bg-white/[0.24] backdrop-blur-xl border border-white/20 text-white flex items-center justify-center shadow-float active:scale-95 transition"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          {canNext && (
            <button
              type="button"
              onClick={() => onSelect(items[currentIdx + 1])}
              aria-label="Media berikutnya"
              className="hit-44 absolute right-2.5 sm:right-4 top-1/2 hidden sm:flex -translate-y-1/2 z-20 w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white/[0.14] hover:bg-white/[0.24] backdrop-blur-xl border border-white/20 text-white flex items-center justify-center shadow-float active:scale-95 transition"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}

          {/* Bingkai iPhone asli 9 : 19.5 — DIAM; isi (media, profil, caption) bergeser seperti story */}
          <div
            className="relative z-10 aspect-[9/19.5] h-full max-h-[min(80dvh,760px)] w-auto touch-none rounded-[44px] bg-black p-[5px] shadow-[0_24px_60px_rgba(0,0,0,0.78)] ring-1 ring-white/25 sm:h-auto sm:w-[236px] md:h-full md:max-h-[640px] md:w-auto"
            style={{
              transform: geser.dy ? `translateY(${geser.dy}px) scale(${1 - Math.min(0.15, geser.dy / 1600)})` : undefined,
              transition: geser.animasi ? "transform 260ms cubic-bezier(0.32,0.72,0,1)" : undefined,
            }}
            {...story}
          >
            <div ref={layarRef} className="relative h-full w-full overflow-hidden rounded-[39px] bg-black">
              <div
                className="flex h-full w-full"
                style={{
                  transform: `translate3d(calc(${canPrev ? -100 : 0}% + ${geser.dx}px), 0, 0)`,
                  transition: geser.animasi ? "transform 260ms cubic-bezier(0.32,0.72,0,1)" : undefined,
                }}
              >
                {[canPrev ? items[currentIdx - 1] : null, item, canNext ? items[currentIdx + 1] : null].map((it, n) =>
                  it ? (
                    <div key={it.id} className="relative h-full w-full shrink-0 overflow-hidden bg-black">
                      {/* Media: selalu utuh (object-contain), sisa layar jadi bar hitam */}
                      {it.mediaType === "video" && n === 1 ? (
                        <video
                          key={it.id}
                          src={it.mediaUrl}
                          poster={it.thumbnailUrl}
                          controls
                          autoPlay
                          loop
                          playsInline
                          className="absolute inset-0 h-full w-full bg-black object-contain"
                        />
                      ) : (
                        <img
                          src={it.mediaType === "video" ? it.thumbnailUrl || "" : it.mediaUrl}
                          alt={n === 1 ? it.title : ""}
                          draggable={false}
                          className="absolute inset-0 h-full w-full bg-black object-contain"
                        />
                      )}
                      {/* Profil (di bawah garis progres) */}
                      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 bg-gradient-to-b from-black/70 via-black/30 to-transparent px-[5%] pb-4 pt-[calc(19%+12px)]">
                        <div className="flex items-center gap-1.5 text-white sm:gap-2">
                          <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/40 bg-tint text-[9px] font-bold sm:h-7 sm:w-7 sm:text-[10px]">UG</div>
                          <div className="min-w-0">
                            <p className="truncate text-[10px] font-bold leading-none tracking-tight sm:text-[11px]">URBAN Gaming</p>
                            <p className="mt-0.5 truncate text-[8.5px] leading-none text-white/75 sm:text-[9.5px]">{it.category}</p>
                          </div>
                        </div>
                      </div>
                      {/* Bawah: caption + home indicator */}
                      <div className={cx("pointer-events-none absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-black/80 via-black/40 to-transparent px-[5%] pt-6", it.mediaType === "video" && n === 1 ? "pb-12" : "pb-2.5")}>
                        {it.caption?.trim() && (
                          <p className="line-clamp-2 text-[10.5px] font-medium leading-snug text-white drop-shadow sm:text-[11.5px]">{it.caption}</p>
                        )}
                        {!(it.mediaType === "video" && n === 1) && <div className="mx-auto mt-2 h-[4px] w-[36%] rounded-full bg-white/60" />}
                      </div>
                    </div>
                  ) : null
                )}
              </div>

              {/* Garis progres story (diam) — posisi dalam daftar yang sedang difilter */}
              {items.length > 1 && currentIdx >= 0 && (() => {
                const maks = 20;
                const mulai = Math.max(0, Math.min(currentIdx - Math.floor(maks / 2), items.length - maks));
                const potong = items.slice(mulai, mulai + maks);
                return (
                  <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex gap-[3px] px-[5%] pt-[19%]" aria-hidden>
                    {potong.map((x, n) => (
                      <span key={x.id} className={cx("h-[2.5px] flex-1 rounded-full transition-colors duration-200", mulai + n <= currentIdx ? "bg-white" : "bg-white/30")} />
                    ))}
                  </div>
                );
              })()}

              {/* Dynamic Island — kaca + Live Activity musik (sampul berputar & equalizer), diam di tempat */}
              <div
                className="urban-island pointer-events-none absolute left-1/2 top-[1.6%] z-30 flex h-[5.4%] min-h-[22px] -translate-x-1/2 items-center justify-between overflow-hidden rounded-full bg-black px-[1.6%] shadow-[0_2px_10px_rgba(0,0,0,0.6)] ring-1 ring-white/[0.12]"
                aria-hidden
              >
                <span className="absolute inset-0 rounded-full bg-gradient-to-b from-white/[0.16] via-white/[0.04] to-transparent" />
                <span className="relative aspect-square h-[72%] overflow-hidden rounded-full ring-1 ring-white/25 urban-putar">
                  {(item.thumbnailUrl || (!isVideo && item.mediaUrl)) ? (
                    <img src={item.thumbnailUrl || item.mediaUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <span className="block h-full w-full bg-gradient-to-br from-tint to-black" />
                  )}
                  <span className="absolute left-1/2 top-1/2 h-[22%] w-[22%] -translate-x-1/2 -translate-y-1/2 rounded-full bg-black ring-1 ring-white/30" />
                </span>
                <span className="urban-eq relative flex h-[46%] items-end gap-[2px]">
                  <span className="h-full w-[2.5px] rounded-full bg-positive" />
                  <span className="h-full w-[2.5px] rounded-full bg-positive" />
                  <span className="h-full w-[2.5px] rounded-full bg-positive" />
                  <span className="h-full w-[2.5px] rounded-full bg-positive" />
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* ============================================================
            RIGHT / BOTTOM: APPLE iOS 27 LIQUID GLASS INSPECTOR PANE
            ============================================================ */}
        <aside className="apple-sheet w-full md:w-[370px] lg:w-[396px] flex flex-col border-t md:border-t-0 md:border-l border-sep min-h-0 flex-none sm:flex-1 md:flex-none">
          {/* Inspector Scrollable Body */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-5 pt-3 pb-2.5 space-y-2.5 sm:pt-4 sm:pb-3 sm:space-y-3.5">
            {/* Badges & Desktop Close */}
            <div className="flex items-start justify-between gap-2">
              <div className="hidden items-center gap-1.5 flex-wrap sm:flex">
                <Pill color={CATEGORY_COLOR[item.category] || "pink"}>{item.category}</Pill>
                <Pill color={isVideo ? "purple" : "blue"}>{isVideo ? "Video" : "Foto"}</Pill>
                <Pill tone="neutral">{item.aspectRatio}</Pill>
                {item.pinned && (
                  <Pill color="orange" icon={<Bookmark className="w-3 h-3 fill-current" />}>
                    Disematkan
                  </Pill>
                )}
              </div>

              <IconButton
                label="Tutup Pratinjau"
                variant="gray"
                size="sm"
                onClick={onClose}
                className="hidden md:inline-flex"
              >
                <X />
              </IconButton>
            </div>

            {/* Title & Metadata */}
            <div>
              <h3 className="text-headline sm:text-title3 font-bold tracking-tight text-label leading-snug">{item.title}</h3>
              <p className="text-caption text-label-2 mt-0.5">
                <span className="sm:hidden">{item.category} · </span>
                {labelFormatRasio(item.aspectRatio)} · {formatTimeAgo(item.createdAt)}
                {item.uploadedBy ? ` · oleh ${item.uploadedBy}` : ""}
              </p>
            </div>

            {/* Caption Box (Nested Concentric Liquid Tile) */}
            <div className="hidden apple-tile rounded-tile border border-sep overflow-hidden sm:block">
              <div className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-sep">
                <Eyebrow>Caption promosi</Eyebrow>
                <button
                  type="button"
                  onClick={handleQuickCopy}
                  className="inline-flex items-center gap-1 text-caption2 font-semibold text-tint hover:opacity-80 transition-opacity"
                >
                  {justCopied ? <Check className="w-3 h-3 text-positive" /> : <Copy className="w-3 h-3" />}
                  <span className={justCopied ? "text-positive" : undefined}>
                    {justCopied ? "Tersalin" : "Salin"}
                  </span>
                </button>
              </div>
              <div className="px-3.5 py-2.5 max-h-20 sm:max-h-48 overflow-y-auto">
                <p className="text-footnote text-label whitespace-pre-wrap leading-relaxed">
                  {item.caption?.trim() || "Belum ada caption promosi."}
                </p>
              </div>
            </div>
          </div>

          {/* Bilah aksi — HP: satu baris (Bagikan · Salin caption · Unduh · ⋯), tablet/desktop: tombol berlabel */}
          <div className="apple-bar shrink-0 border-t border-sep px-4 sm:px-5 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
            <div className="flex items-center gap-2 sm:hidden">
              <Button variant="filled" size="lg" icon={<Share />} onClick={() => onShare(item)} className="min-w-0 flex-1">
                Bagikan
              </Button>
              <IconButton label={justCopied ? "Caption tersalin" : "Salin caption"} variant="gray" size="lg" onClick={handleQuickCopy}>
                {justCopied ? <Check className="text-positive" /> : <Copy />}
              </IconButton>
              <IconButton label="Unduh media" variant="gray" size="lg" onClick={() => onDownload(item)}>
                <Download />
              </IconButton>
              {isSuperAdminOrOwner && (
                <MenuButton
                  label="Aksi lain"
                  items={[
                    { label: item.pinned ? "Lepas sematan" : "Sematkan ke atas", icon: <Bookmark />, onSelect: () => onTogglePin(item) },
                    { label: "Edit", icon: <Pencil />, onSelect: () => onEdit(item) },
                    "separator",
                    { label: "Hapus", icon: <Trash2 />, destructive: true, onSelect: () => onDelete(item) },
                  ]}
                >
                  <MoreHorizontal />
                </MenuButton>
              )}
            </div>

            <div className="hidden space-y-2 sm:block">
              <Button variant="filled" size="lg" block icon={<Share />} onClick={() => onShare(item)} className="desk:w-full">
                Bagikan ke Story &amp; Chat
              </Button>
              <div className="grid grid-cols-2 gap-2">
                <Button variant="gray" size="md" icon={<Copy />} onClick={handleQuickCopy} block className="desk:w-full">
                  Salin caption
                </Button>
                <Button variant="gray" size="md" icon={<Download />} onClick={() => onDownload(item)} block className="desk:w-full">
                  Unduh media
                </Button>
              </div>
              {isSuperAdminOrOwner && (
                <div className="grid grid-cols-3 gap-1.5 border-t border-sep pt-2">
                  <Button variant="tinted" size="sm" icon={<Pencil />} onClick={() => onEdit(item)} block className="desk:w-full">Edit</Button>
                  <Button variant="gray" size="sm" icon={<Bookmark className={cx(item.pinned && "fill-current text-warning")} />} onClick={() => onTogglePin(item)} block className="desk:w-full">
                    {item.pinned ? "Lepas" : "Sematkan"}
                  </Button>
                  <Button variant="destructive" size="sm" icon={<Trash2 />} onClick={() => onDelete(item)} block className="desk:w-full">Hapus</Button>
                </div>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>,
    document.body
  );
}
