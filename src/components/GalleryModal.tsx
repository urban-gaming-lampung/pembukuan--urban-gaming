import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { addDoc, collection, deleteDoc, doc, onSnapshot, orderBy, query, updateDoc } from "firebase/firestore";
import { deleteObject, ref } from "firebase/storage";
import {
  Bookmark,
  Copy,
  Download,
  Film,
  Images,
  Maximize2,
  Pencil,
  Play,
  Plus,
  Share,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { db, storage } from "../lib/firebase";
import { useBodyScrollLock } from "../hooks/useBodyScrollLock";
import { useBackHandler } from "../lib/gestureBack";
import {
  AlertDialog,
  Button,
  ContextMenu,
  EmptyState,
  ListGroup,
  ListRow,
  MenuButton,
  PopUpButton,
  useDesktopMac,
  type MenuEntry,
  IconBadge,
  IconButton,
  MOTION,
  SearchField,
  Spinner,
  SubTabs,
  Toast,
  cx,
} from "../ui";
import MediaFormSheet, { type MediaFormState } from "./gallery/MediaFormSheet";
import MediaPreviewModal from "./gallery/MediaPreviewModal";
import MediaShareSheet from "./gallery/MediaShareSheet";
import {
  ASPECT_RATIO_TABS,
  CATEGORIES,
  GALLERY_TITLE,
  INITIAL_MEDIA_SEEDS,
  buildShareFile,
  copyCaptionQuietly,
  copyCaptionWithFeedback,
  formatTimeAgo,
  kelasAspekPoster,
  labelFormatRasio,
  mediaBlobCache,
  prefetchMediaBlob,
  supportsNativeFileShare,
  type MediaAspectRatio,
  type MediaItem,
  type RatioFilter,
} from "./gallery/mediaHelpers";

export type { MediaItem };

interface GalleryModalProps {
  open: boolean;
  onClose: () => void;
  isSuperAdminOrOwner: boolean;
  adminName: string;
}

export default function GalleryModal({
  open,
  onClose,
  isSuperAdminOrOwner,
  adminName,
}: GalleryModalProps) {
  useBodyScrollLock(open);
  useBackHandler(open, onClose, { priority: 55, label: "Tutup" });

  const [mediaList, setMediaList] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Tab switch: 9:16 paling awal (default), Semua paling akhir
  const [activeRatio, setActiveRatio] = useState<RatioFilter>("9:16");
  const [activeCategory, setActiveCategory] = useState<string>("Semua");
  const [searchQuery, setSearchQuery] = useState("");
  const [hanyaPin, setHanyaPin] = useState(false);
  const [pilihId, setPilihId] = useState<string | null>(null);
  const mac = useDesktopMac();

  // Pop-ups & SSOT Form State (Tambah & Edit satu sumber)
  const [formState, setFormState] = useState<MediaFormState>(null);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [shareTargetItem, setShareTargetItem] = useState<MediaItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<MediaItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [confirmSeedOpen, setConfirmSeedOpen] = useState(false);
  const [seedLoading, setSeedLoading] = useState(false);

  // Toast feedback
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastTone, setToastTone] = useState<"positive" | "negative" | "info">("positive");

  // Persiapan file Web Share API
  const [sharePrepState, setSharePrepState] = useState<"idle" | "preparing" | "ready" | "error">("idle");
  const [shareRetryKey, setShareRetryKey] = useState(0);

  const showToast = (msg: string, tone?: "positive" | "negative" | "info") => {
    setToastTone(tone ?? (msg.startsWith("Gagal") ? "negative" : "positive"));
    setToastMsg(msg);
  };

  useEffect(() => {
    if (!toastMsg) return;
    const timer = setTimeout(() => setToastMsg(null), 3200);
    return () => clearTimeout(timer);
  }, [toastMsg]);

  // Sinkronkan pratinjau aktif secara realtime dengan Firestore mediaList
  const openPreview = useMemo(
    () => (previewId ? mediaList.find((m) => m.id === previewId) ?? null : null),
    [mediaList, previewId]
  );

  // Tutup modal utama dengan Escape saat tidak ada pop-up lain terbuka di atasnya
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const lapisanLain = confirmSeedOpen || deleteTarget || shareTargetItem || formState || openPreview;
      if (e.key === "Escape") {
        if (lapisanLain) return;
        onClose();
        return;
      }
      if (!mac || lapisanLain) return;
      const tag = (e.target as HTMLElement)?.tagName;
      const mengetik = tag === "INPUT" || tag === "TEXTAREA";
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        (document.getElementById("cari-galeri") as HTMLInputElement | null)?.focus();
      } else if (e.key === " " && !mengetik && pilihId) {
        e.preventDefault();
        setPreviewId(pilihId);
      } else if ((e.key === "Delete" || e.key === "Backspace") && !mengetik && pilihId && isSuperAdminOrOwner) {
        const it = mediaList.find((m) => m.id === pilihId);
        if (it) { e.preventDefault(); setDeleteTarget(it); }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, confirmSeedOpen, deleteTarget, shareTargetItem, formState, openPreview, onClose, mac, pilihId, mediaList, isSuperAdminOrOwner]);

  // Prefetch blob untuk lembar Share
  useEffect(() => {
    if (!shareTargetItem?.mediaUrl) {
      setSharePrepState("idle");
      return;
    }
    if (mediaBlobCache.has(shareTargetItem.mediaUrl)) {
      setSharePrepState("ready");
      return;
    }
    let cancelled = false;
    setSharePrepState("preparing");
    prefetchMediaBlob(shareTargetItem).then((blob) => {
      if (!cancelled) setSharePrepState(blob ? "ready" : "error");
    });
    return () => {
      cancelled = true;
    };
  }, [shareTargetItem, shareRetryKey]);

  useEffect(() => {
    if (openPreview?.mediaUrl) {
      void prefetchMediaBlob(openPreview);
    }
  }, [openPreview]);

  useEffect(() => {
    if (mediaList.length > 0) {
      // Prefetch terbatas untuk gambar agar hemat kuota HP (video diunduh saat akan di-share)
      mediaList
        .filter((item) => item.mediaType !== "video")
        .slice(0, 8)
        .forEach((item) => {
          void prefetchMediaBlob(item);
        });
    }
  }, [mediaList]);

  // Listener Firestore koleksi media_gallery
  useEffect(() => {
    if (!open) return;
    setLoading(true);

    try {
      const galleryRef = collection(db, "media_gallery");
      const q = query(galleryRef, orderBy("createdAt", "desc"));

      let unsubFallback: (() => void) | null = null;
      const unsub = onSnapshot(
        q,
        (snapshot) => {
          const items: MediaItem[] = [];
          snapshot.forEach((d) => {
            items.push({ id: d.id, ...(d.data() as any) });
          });
          setMediaList(items);
          setLoading(false);
        },
        (err) => {
          console.warn("Firestore gallery query fallback to simple collection:", err);
          unsubFallback?.();
          unsubFallback = onSnapshot(
            galleryRef,
            (snapshot) => {
              const items: MediaItem[] = [];
              snapshot.forEach((d) => {
                items.push({ id: d.id, ...(d.data() as any) });
              });
              items.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
              setMediaList(items);
              setLoading(false);
            },
            (fallbackErr) => {
              console.error("Gagal memuat galeri:", fallbackErr);
              setLoading(false);
            }
          );
        }
      );

      return () => {
        unsub();
        unsubFallback?.();
      };
    } catch (e) {
      console.error("Error loading media gallery:", e);
      setLoading(false);
    }
  }, [open]);

  // Daftar media berdasarkan rasio aktif (untuk hitung badge kategori secara akurat)
  const ratioScopedMedia = useMemo(() => {
    if (activeRatio === "all") return mediaList;
    return mediaList.filter((item) => item.aspectRatio === activeRatio);
  }, [mediaList, activeRatio]);

  // Filter akhir (rasio + kategori + pencarian + urut pin lalu terbaru)
  const filteredMedia = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return ratioScopedMedia
      .filter((item) => {
        if (activeCategory !== "Semua" && item.category !== activeCategory) return false;
        if (q) {
          const matchTitle = item.title?.toLowerCase().includes(q);
          const matchCaption = item.caption?.toLowerCase().includes(q);
          const matchCategory = item.category?.toLowerCase().includes(q);
          if (!matchTitle && !matchCaption && !matchCategory) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.pinned && !b.pinned) return -1;
        if (!a.pinned && b.pinned) return 1;
        return (b.createdAt || 0) - (a.createdAt || 0);
      });
  }, [ratioScopedMedia, activeCategory, searchQuery]);

  // SSOT Pembuka Form Tambah & Edit
  const openAddForm = () => {
    const defaultRatio: MediaAspectRatio = activeRatio === "all" ? "9:16" : activeRatio;
    setFormState({ mode: "add", defaultRatio });
  };

  const openEditForm = (item: MediaItem) => {
    setFormState({ mode: "edit", item });
  };

  const handleFormSaved = (info: { mode: "add" | "edit"; aspectRatio: MediaAspectRatio; title: string }) => {
    if (activeRatio !== "all" && activeRatio !== info.aspectRatio) {
      setActiveRatio(info.aspectRatio);
    }
    showToast(
      info.mode === "edit"
        ? `Perubahan "${info.title}" berhasil disimpan.`
        : `"${info.title}" berhasil ditambahkan ke galeri.`
    );
  };

  const executeSeedDefaults = async () => {
    try {
      setSeedLoading(true);
      setLoading(true);
      for (const item of INITIAL_MEDIA_SEEDS) {
        await addDoc(collection(db, "media_gallery"), {
          ...item,
          createdAt: Date.now(),
          uploadedBy: adminName,
        });
      }
      setConfirmSeedOpen(false);
      showToast("Template bawaan berhasil ditambahkan.");
    } catch (e: any) {
      showToast("Gagal inisialisasi: " + (e?.message || e), "negative");
    } finally {
      setSeedLoading(false);
      setLoading(false);
    }
  };

  const handleTogglePin = async (item: MediaItem) => {
    try {
      await updateDoc(doc(db, "media_gallery", item.id), {
        pinned: !item.pinned,
      });
      showToast(item.pinned ? "Pin dilepas." : "Disematkan ke paling atas.");
    } catch (e: any) {
      showToast("Gagal mengubah pin: " + (e?.message || e), "negative");
    }
  };

  const confirmDeleteItem = async () => {
    if (!deleteTarget) return;
    const item = deleteTarget;
    try {
      setDeleteBusy(true);
      await deleteDoc(doc(db, "media_gallery", item.id));
      if (item.storagePath) {
        try {
          await deleteObject(ref(storage, item.storagePath));
          if (item.thumbStoragePath) {
            await deleteObject(ref(storage, item.thumbStoragePath));
          }
        } catch (storageErr) {
          console.warn("Storage deletion skipped:", storageErr);
        }
      }
      if (item.mediaUrl) mediaBlobCache.delete(item.mediaUrl);
      setDeleteTarget(null);
      if (previewId === item.id) setPreviewId(null);
      showToast("Media berhasil dihapus.");
    } catch (e: any) {
      showToast("Gagal menghapus media: " + (e?.message || e), "negative");
    } finally {
      setDeleteBusy(false);
    }
  };

  const handleCopyCaption = async (caption: string) => {
    const ok = await copyCaptionWithFeedback(caption);
    showToast(ok ? "Caption promosi berhasil disalin." : "Gagal menyalin caption.", ok ? "positive" : "negative");
  };

  const handleDownloadMedia = async (item: MediaItem) => {
    const ext = item.mediaType === "video" ? "mp4" : "jpg";
    const filename = `URBAN_GAMING_${(item.title || "media").replace(/\s+/g, "_")}.${ext}`;
    try {
      showToast("Mengunduh media...", "info");
      const blob = await prefetchMediaBlob(item);
      if (!blob) throw new Error("CORS or fetch error");
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      showToast(`Media ${ext.toUpperCase()} berhasil diunduh.`);
    } catch {
      const a = document.createElement("a");
      a.href = item.mediaUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast("Mengunduh media ke perangkat...", "info");
    }
  };

  // ============================================================
  // SHARE → STORY WHATSAPP BUSINESS (gambar/video + caption)
  // ============================================================
  const supportsFileShare = supportsNativeFileShare();

  const shareToWAStory = async (item: MediaItem) => {
    const file = buildShareFile(item);
    if (!supportsFileShare || !file) {
      setShareTargetItem(item);
      return;
    }

    const caption = (item.caption || "").trim();
    const withCaption: ShareData = caption ? { files: [file], text: caption } : { files: [file] };
    const filesOnly: ShareData = { files: [file] };
    const data = navigator.canShare(withCaption) ? withCaption : filesOnly;
    if (!navigator.canShare(data)) {
      setShareTargetItem(item);
      showToast("Browser ini belum bisa kirim file langsung. Pakai Simpan Media + Salin Caption.", "info");
      return;
    }

    const copied = await copyCaptionQuietly(caption);
    try {
      await navigator.share(data);
      setShareTargetItem(null);
      showToast(
        copied
          ? "Pilih Status saya di WA Business. Caption juga sudah disalin."
          : "Pilih Status saya di WA Business."
      );
    } catch (err: any) {
      if (err?.name === "AbortError") return;
      console.warn("navigator.share error:", err);
      setShareTargetItem(item);
      showToast(
        err?.name === "NotAllowedError"
          ? "File sudah siap — ketuk tombol Kirim sekali lagi."
          : "Gagal membuka menu share. Coba lagi.",
        err?.name === "NotAllowedError" ? "info" : "negative"
      );
    }
  };

  const handleShareClick = (item: MediaItem) => {
    if (supportsFileShare && mediaBlobCache.has(item.mediaUrl)) {
      void shareToWAStory(item);
      return;
    }
    setShareTargetItem(item);
  };

  const resetAllFilters = () => {
    setActiveRatio("all");
    setActiveCategory("Semua");
    setSearchQuery("");
  };

  const hasActiveFilter = activeRatio !== "all" || activeCategory !== "Semua" || searchQuery.trim().length > 0 || hanyaPin;

  /* ───────── tampilan (iOS Photos / macOS Photos) ───────── */
  const tampilMedia = hanyaPin ? filteredMedia.filter((m) => m.pinned) : filteredMedia;
  const dipilih = pilihId ? mediaList.find((m) => m.id === pilihId) ?? null : null;
  const aspekGrid = (it: MediaItem) => (activeRatio === "all" ? "aspect-square" : kelasAspekPoster(it.aspectRatio));

  const menuMedia = (item: MediaItem): MenuEntry[] => [
    { label: "Bagikan…", icon: <Share />, onSelect: () => handleShareClick(item) },
    { label: "Salin caption", icon: <Copy />, onSelect: () => handleCopyCaption(item.caption) },
    { label: "Unduh", icon: <Download />, onSelect: () => handleDownloadMedia(item) },
    { label: "Pratinjau", icon: <Maximize2 />, shortcut: mac ? "Spasi" : undefined, onSelect: () => setPreviewId(item.id) },
    ...(isSuperAdminOrOwner
      ? ([
          "separator",
          { label: item.pinned ? "Lepas sematan" : "Sematkan ke atas", icon: <Bookmark />, onSelect: () => handleTogglePin(item) },
          { label: "Edit…", icon: <Pencil />, onSelect: () => openEditForm(item) },
          { label: "Hapus…", icon: <Trash2 />, destructive: true, onSelect: () => setDeleteTarget(item) },
        ] as MenuEntry[])
      : []),
  ];

  const gambarMedia = (item: MediaItem, muat = false) => {
    const src = item.mediaType === "video" ? item.thumbnailUrl : item.mediaUrl;
    return (
      <>
        {src ? (
          <img
            src={src}
            alt={item.title}
            loading="lazy"
            className={cx("h-full w-full", muat ? "object-contain" : "object-cover")}
            onError={(e) => {
              e.currentTarget.style.display = "none";
              e.currentTarget.parentElement?.querySelector(".media-fallback")?.classList.remove("hidden");
            }}
          />
        ) : null}
        <div className={cx("media-fallback absolute inset-0 flex flex-col items-center justify-center gap-1 bg-gradient-to-br from-white/10 to-black text-white/70", src && "hidden")}>
          {item.mediaType === "video" ? <Film className="h-6 w-6" /> : <Images className="h-6 w-6" />}
          <span className="text-caption2">{item.mediaType === "video" ? "Video" : "Gagal memuat"}</span>
        </div>
        {item.mediaType === "video" && (
          <span className="absolute bottom-1.5 left-1.5 flex h-5 items-center gap-0.5 rounded-full bg-black/70 px-1.5 text-caption2 font-semibold text-white">
            <Play className="h-2.5 w-2.5 fill-white" />
          </span>
        )}
        {item.pinned && (
          <span className="absolute right-1.5 top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-warning text-white shadow-card" aria-label="Disematkan">
            <Bookmark className="h-2.5 w-2.5 fill-current" />
          </span>
        )}
      </>
    );
  };

  const kosongGaleri = (
    <EmptyState
      icon={<Images />}
      title={mediaList.length === 0 ? "Galeri masih kosong" : activeRatio !== "all" && ratioScopedMedia.length === 0 ? `Belum ada media rasio ${activeRatio}` : "Tidak ada media yang cocok"}
      className="mx-auto my-6 max-w-lg"
    >
      <p>
        {mediaList.length === 0
          ? "Unggah poster promosi, video gameplay, atau pricelist rental URBAN untuk dibagikan ke Story WhatsApp Business dan Instagram."
          : "Coba ubah rasio, kategori, atau kata kunci pencarian."}
      </p>
      <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
        {mediaList.length > 0 && hasActiveFilter && (
          <Button variant="gray" size="md" onClick={() => { resetAllFilters(); setHanyaPin(false); }}>Lihat semua ({mediaList.length})</Button>
        )}
        {isSuperAdminOrOwner && <Button variant="filled" size="md" icon={<Plus />} onClick={openAddForm}>Tambah media</Button>}
        {isSuperAdminOrOwner && mediaList.length === 0 && (
          <Button variant="gray" size="md" icon={<Sparkles />} onClick={() => setConfirmSeedOpen(true)}>Muat template awal</Button>
        )}
      </div>
    </EmptyState>
  );
  const memuat = (
    <div className="flex flex-col items-center justify-center gap-3 py-24 text-label-2">
      <Spinner size="lg" />
      <p className="text-footnote font-medium">Memuat galeri…</p>
    </div>
  );
  const jumlahKat = (cat: string) => (cat === "Semua" ? ratioScopedMedia.length : ratioScopedMedia.filter((m) => m.category === cat).length);
  const opsiRasio = ASPECT_RATIO_TABS.map((r) => ({ key: r.key, label: r.key === "all" ? "Semua rasio" : `${r.label} · ${labelFormatRasio(r.key)}` }));

  const lapisan = (
    <>
      {/* ============================================================
          POP-UP 1: PRATINJAU MEDIA & INSPEKTOR (Apple iOS 27 Photos Style)
          ============================================================ */}
      <MediaPreviewModal
        item={openPreview}
        items={filteredMedia}
        isSuperAdminOrOwner={isSuperAdminOrOwner}
        hasOverlayAbove={Boolean(formState || shareTargetItem || deleteTarget || confirmSeedOpen)}
        onSelect={(it) => setPreviewId(it.id)}
        onClose={() => setPreviewId(null)}
        onShare={handleShareClick}
        onCopyCaption={handleCopyCaption}
        onDownload={handleDownloadMedia}
        onTogglePin={handleTogglePin}
        onEdit={openEditForm}
        onDelete={(it) => setDeleteTarget(it)}
      />

      {/* ============================================================
          POP-UP 2: SHARE ACTIVITY VIEW → STORY WA BUSINESS
          ============================================================ */}
      <MediaShareSheet
        item={shareTargetItem}
        supportsFileShare={supportsFileShare}
        prepState={sharePrepState}
        onClose={() => setShareTargetItem(null)}
        onShareNow={shareToWAStory}
        onRetryPrep={() => setShareRetryKey((k) => k + 1)}
        onCopyCaption={handleCopyCaption}
        onDownload={handleDownloadMedia}
      />

      {/* ============================================================
          POP-UP 3: SSOT TAMBAH & EDIT MEDIA SHEET
          ============================================================ */}
      <MediaFormSheet
        state={formState}
        adminName={adminName}
        onClose={() => setFormState(null)}
        onNotify={(msg) => showToast(msg, "info")}
        onSaved={handleFormSaved}
      />

      {/* ============================================================
          POP-UP 4 & 5: KONFIRMASI (Apple iOS 27 AlertDialog)
          ============================================================ */}
      <AlertDialog
        open={confirmSeedOpen}
        onClose={() => !seedLoading && setConfirmSeedOpen(false)}
        title="Muat Template Promosi Awal?"
        description="Tambahkan 4 template media promosi bawaan URBAN Gaming ke Galeri Media Sosial URBAN?"
        zClassName="z-[180]"
        actions={[
          { label: "Batal", onClick: () => setConfirmSeedOpen(false), role: "cancel", disabled: seedLoading },
          {
            label: seedLoading ? "Menambahkan..." : "Tambahkan",
            onClick: executeSeedDefaults,
            role: "primary",
            disabled: seedLoading,
          },
        ]}
      />

      <AlertDialog
        open={Boolean(deleteTarget)}
        onClose={() => !deleteBusy && setDeleteTarget(null)}
        title="Hapus Media dari Galeri?"
        description={deleteTarget ? `Media "${deleteTarget.title}" akan dihapus permanen dari galeri.` : ""}
        zClassName="z-[180]"
        actions={[
          { label: "Batal", onClick: () => setDeleteTarget(null), role: "cancel", disabled: deleteBusy },
          {
            label: deleteBusy ? "Menghapus..." : "Hapus",
            onClick: confirmDeleteItem,
            role: "destructive",
            disabled: deleteBusy,
          },
        ]}
      />

      {/* FLOATING TOAST NOTIFICATION */}
      <Toast
        open={Boolean(toastMsg)}
        message={toastMsg}
        tone={toastTone}
        onClose={() => setToastMsg(null)}
        zClassName="z-[200]"
      />
    </>
  );

  if (!open || typeof document === "undefined") return null;

  /* ═════════ Mac ═════════ */
  if (mac) {
    return createPortal(
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-6 font-sans" role="dialog" aria-modal="true" aria-label="Galeri">
        <div className={cx("absolute inset-0 bg-black/20 dark:bg-black/45", MOTION.backdrop)} onClick={onClose} aria-hidden />
        <div className={cx("relative z-10 flex h-[min(92vh,880px)] w-full max-w-[1240px] flex-col overflow-hidden rounded-[14px] apple-canvas shadow-float ring-1 ring-black/15 dark:ring-white/15", MOTION.sheet)}>
          <header className="relative flex h-[52px] shrink-0 items-center gap-3 border-b border-sep px-3 apple-bar">
            <IconButton label="Tutup galeri (Esc)" variant="gray" size="sm" onClick={onClose}><X /></IconButton>
            <div className="min-w-0">
              <h2 className="truncate text-headline leading-tight text-label">Galeri</h2>
              <p className="truncate text-caption tabular-nums text-label-2">{loading ? "Menyinkronkan…" : `${tampilMedia.length} dari ${mediaList.length} konten`}</p>
            </div>
            <div className="absolute left-1/2 -translate-x-1/2">
              <SubTabs size="sm" ariaLabel="Rasio" value={activeRatio} onChange={setActiveRatio} options={ASPECT_RATIO_TABS.map((r) => ({ key: r.key, label: r.label }))} />
            </div>
            <div className="ml-auto flex items-center gap-2">
              <SearchField inputId="cari-galeri" value={searchQuery} onChange={setSearchQuery} placeholder="Cari judul, game, promo" className="w-52" />
              {isSuperAdminOrOwner && mediaList.length === 0 && !loading && (
                <Button variant="gray" size="sm" icon={<Sparkles />} onClick={() => setConfirmSeedOpen(true)}>Template awal</Button>
              )}
              {isSuperAdminOrOwner && <Button variant="filled" size="sm" icon={<Plus />} onClick={openAddForm}>Tambah</Button>}
            </div>
          </header>

          <div className="flex min-h-0 flex-1">
            <aside className="w-[200px] shrink-0 space-y-0.5 overflow-y-auto border-r border-sep bg-surface/40 p-2" aria-label="Kategori">
              <div className="px-2 pb-1 text-caption font-semibold text-label-3">Kategori</div>
              {CATEGORIES.map((cat) => {
                const aktif = activeCategory === cat && !hanyaPin;
                return (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => { setActiveCategory(cat); setHanyaPin(false); }}
                    className={cx("flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-body transition-colors", aktif ? "bg-tint/[0.16]" : "hover:bg-fill/70")}
                  >
                    <span className="min-w-0 flex-1 truncate text-label">{cat === "Semua" ? "Semua media" : cat}</span>
                    <span className="text-callout tabular-nums text-label-2">{jumlahKat(cat)}</span>
                  </button>
                );
              })}
              <div className="px-2 pb-1 pt-3 text-caption font-semibold text-label-3">Koleksi</div>
              <button
                type="button"
                onClick={() => { setHanyaPin((v) => !v); setActiveCategory("Semua"); }}
                className={cx("flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-body transition-colors", hanyaPin ? "bg-tint/[0.16]" : "hover:bg-fill/70")}
              >
                <Bookmark className="h-3.5 w-3.5 text-warning" />
                <span className="min-w-0 flex-1 truncate text-label">Disematkan</span>
                <span className="text-callout tabular-nums text-label-2">{ratioScopedMedia.filter((m) => m.pinned).length}</span>
              </button>
            </aside>

            <main className="min-w-0 flex-1 overflow-y-auto p-4" onClick={() => setPilihId(null)}>
              {loading ? memuat : tampilMedia.length === 0 ? kosongGaleri : (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(140px,1fr))] gap-3">
                  {tampilMedia.map((item) => (
                    <ContextMenu key={item.id} items={() => menuMedia(item)} label={item.title}>
                      <button
                        type="button"
                        onClick={(e) => { e.stopPropagation(); setPilihId(item.id); }}
                        onDoubleClick={() => setPreviewId(item.id)}
                        onContextMenu={() => setPilihId(item.id)}
                        onMouseEnter={() => prefetchMediaBlob(item)}
                        aria-pressed={pilihId === item.id}
                        className="group w-full text-left outline-none"
                      >
                        <div className={cx("relative w-full overflow-hidden rounded-[8px] bg-black ring-1 ring-black/10 transition dark:ring-white/10", aspekGrid(item), pilihId === item.id && "ring-[3px] ring-tint dark:ring-tint")}>
                          {gambarMedia(item)}
                        </div>
                        <div className={cx("mx-auto mt-1 w-fit max-w-full truncate rounded px-1.5 text-callout", pilihId === item.id ? "bg-tint text-white" : "text-label")}>{item.title}</div>
                        <div className="truncate text-center text-caption text-label-2">{labelFormatRasio(item.aspectRatio)} · {formatTimeAgo(item.createdAt)}</div>
                      </button>
                    </ContextMenu>
                  ))}
                </div>
              )}
            </main>

            <aside className="flex w-[300px] shrink-0 flex-col border-l border-sep apple-bar" aria-label="Info media">
              {dipilih ? (
                <>
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3">
                    <button type="button" onClick={() => setPreviewId(dipilih.id)} className="relative block h-[260px] w-full overflow-hidden rounded-[8px] bg-black ring-1 ring-edge" aria-label="Pratinjau penuh">
                      {gambarMedia(dipilih, true)}
                    </button>
                    <div>
                      <div className="text-headline text-label">{dipilih.title}</div>
                      <div className="text-callout text-label-2">{dipilih.category}</div>
                    </div>
                    <ListGroup>
                      <ListRow title="Format" value={`${labelFormatRasio(dipilih.aspectRatio)} · ${dipilih.aspectRatio}`} />
                      <ListRow title="Jenis" value={dipilih.mediaType === "video" ? "Video" : "Gambar"} />
                      <ListRow title="Diunggah" value={formatTimeAgo(dipilih.createdAt)} />
                    </ListGroup>
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <span className="text-caption font-semibold text-label-3">Caption</span>
                        <button type="button" onClick={() => handleCopyCaption(dipilih.caption)} className="text-callout text-tint hover:underline">Salin</button>
                      </div>
                      <p className="whitespace-pre-wrap rounded-md bg-fill/60 p-2 text-callout text-label">{dipilih.caption || "Belum ada caption"}</p>
                    </div>
                  </div>
                  <div className="shrink-0 space-y-2 border-t border-sep p-3">
                    <Button variant="filled" size="md" block icon={<Share />} onClick={() => handleShareClick(dipilih)} className="desk:w-full">Bagikan</Button>
                    <div className="flex flex-wrap gap-1.5">
                      <Button variant="gray" size="sm" icon={<Download />} onClick={() => handleDownloadMedia(dipilih)}>Unduh</Button>
                      {isSuperAdminOrOwner && (
                        <>
                          <Button variant="gray" size="sm" icon={<Pencil />} onClick={() => openEditForm(dipilih)}>Edit</Button>
                          <IconButton label={dipilih.pinned ? "Lepas sematan" : "Sematkan ke atas"} variant="gray" size="sm" onClick={() => handleTogglePin(dipilih)} className={dipilih.pinned ? "text-warning" : ""}>
                            <Bookmark className={dipilih.pinned ? "fill-current" : ""} />
                          </IconButton>
                          <IconButton label="Hapus media" variant="destructive" size="sm" onClick={() => setDeleteTarget(dipilih)}><Trash2 /></IconButton>
                        </>
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
                  <Images className="h-8 w-8 text-label-3" />
                  <p className="text-callout text-label-2">Pilih media untuk melihat info, caption, dan tombol bagikan.</p>
                  <p className="text-caption text-label-3">Klik dua kali atau Spasi untuk pratinjau penuh · klik kanan untuk menu</p>
                </div>
              )}
            </aside>
          </div>
        </div>
        {lapisan}
      </div>,
      document.body
    );
  }

  /* ═════════ HP & tablet (iOS Photos) ═════════ */
  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-center justify-center font-sans md:p-4 lg:p-6" role="dialog" aria-modal="true" aria-label="Galeri">
      <div className={cx("absolute inset-0 bg-black/45 dark:bg-black/70", MOTION.backdrop)} onClick={onClose} aria-hidden />
      <div className={cx("relative z-10 flex h-full w-full flex-col overflow-hidden apple-canvas shadow-float md:h-[min(92vh,880px)] md:max-w-5xl md:rounded-[34px] md:ring-1 md:ring-edge", MOTION.sheet)}>
        <header className="relative z-20 box-content flex h-[52px] shrink-0 items-center justify-between border-b border-sep px-2 pt-[env(safe-area-inset-top)] apple-bar">
          <Button variant="plain" size="md" onClick={onClose} className="text-tint">Tutup</Button>
          <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-center">
            <h2 className="text-headline leading-tight text-label">Galeri</h2>
            <p className="text-caption2 tabular-nums text-label-2">{loading ? "Menyinkronkan…" : `${tampilMedia.length} konten`}</p>
          </div>
          {isSuperAdminOrOwner ? (
            <MenuButton
              label="Tambah media"
              className="mr-1 h-9 w-9 bg-transparent text-tint"
              items={[
                { label: "Tambah media", icon: <Plus />, onSelect: openAddForm },
                ...(mediaList.length === 0 && !loading ? [{ label: "Muat template awal", icon: <Sparkles />, onSelect: () => setConfirmSeedOpen(true) }] : []),
              ]}
            >
              <Plus />
            </MenuButton>
          ) : (
            <span className="w-11" />
          )}
        </header>

        <div className="relative z-10 shrink-0 space-y-2.5 border-b border-sep px-4 pb-2.5 pt-2 apple-bar">
          <SearchField value={searchQuery} onChange={setSearchQuery} placeholder="Cari judul, game, atau promo" />
          <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 no-scrollbar">
            <PopUpButton<RatioFilter> label="Rasio" value={activeRatio} options={opsiRasio} onChange={setActiveRatio} className="bg-surface ring-1 ring-edge" />
            <span className="mx-0.5 h-5 w-px shrink-0 bg-sep" aria-hidden />
            {CATEGORIES.map((cat) => {
              const aktif = activeCategory === cat && !hanyaPin;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => { setActiveCategory(cat); setHanyaPin(false); }}
                  aria-pressed={aktif}
                  className={cx("inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-footnote font-semibold transition active:scale-95", aktif ? "bg-action text-action-label" : "bg-surface text-label-2 ring-1 ring-edge")}
                >
                  {cat}
                  <span className={cx("tabular-nums", aktif ? "opacity-70" : "text-label-3")}>{jumlahKat(cat)}</span>
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => { setHanyaPin((v) => !v); setActiveCategory("Semua"); }}
              aria-pressed={hanyaPin}
              className={cx("inline-flex h-8 shrink-0 items-center gap-1 whitespace-nowrap rounded-full px-3 text-footnote font-semibold transition active:scale-95", hanyaPin ? "bg-action text-action-label" : "bg-surface text-label-2 ring-1 ring-edge")}
            >
              <Bookmark className="h-3.5 w-3.5" /> Disematkan
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-1 pb-10 pt-1 scrollbar-ios">
          {loading ? memuat : tampilMedia.length === 0 ? <div className="px-3">{kosongGaleri}</div> : (
            <div className="grid grid-cols-3 gap-1 min-[600px]:grid-cols-4 md:grid-cols-5">
              {tampilMedia.map((item) => (
                <ContextMenu key={item.id} items={() => menuMedia(item)} label={item.title}>
                  <button
                    type="button"
                    onClick={() => setPreviewId(item.id)}
                    onTouchStart={() => prefetchMediaBlob(item)}
                    aria-label={`Buka ${item.title}`}
                    className="block w-full text-left outline-none focus-visible:ring-2 focus-visible:ring-tint"
                  >
                    <div className={cx("relative w-full overflow-hidden rounded-[4px] bg-black", aspekGrid(item))}>{gambarMedia(item)}</div>
                    <div className="truncate px-1 pb-1.5 pt-1 text-caption font-medium text-label">{item.title}</div>
                  </button>
                </ContextMenu>
              ))}
            </div>
          )}
          {!loading && tampilMedia.length > 0 && (
            <p className="pb-4 pt-3 text-center text-caption text-label-3">Ketuk untuk pratinjau &amp; bagikan · tekan lama untuk menu</p>
          )}
        </div>
      </div>
      {lapisan}
    </div>,
    document.body
  );
}
