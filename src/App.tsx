import { NotifikasiWajib } from "./components/common/NotifikasiHp";
import GestureBackOverlay from "./components/common/GestureBackOverlay";
import { useBackHandler } from "./lib/gestureBack";
import PembukuanTataLetak from "./components/PembukuanTataLetak";
import RingkasanPembukuan from "./components/RingkasanPembukuan";
import { useCallback, useDeferredValue, useMemo, useState, useEffect, Suspense, lazy } from "react";
const DendaTelatSheet = lazy(() => import("./components/DendaTelatSheet"));
import Header from "./components/Header";
import Input from "./components/Input";
import RincianHarian from "./components/RincianHarian";
import RincianJajanan from "./components/RincianJajanan";
import RincianJasaAksesoris from "./components/RincianJasaAksesoris";
import RincianSewa from "./components/RincianSewa";
import RekapPemasukan from "./components/RekapPemasukan";
import RincianSetoran from "./components/RincianSetoran";
import RincianPengeluaran from "./components/RincianPengeluaran";
import FilterComp from "./components/Filter";
import HistoryPembukuan from "./components/HistoryPembukuan";
import Footer from "./components/Footer";
const GeminiReportGenerator = lazy(() => import("./components/GeminiReportGenerator"));
import Reminder from "./components/Reminder";
import PdfExporter from "./components/PdfExporter";
import { sewaItemHint } from "./lib/priceLists";
const Pengaturan = lazy(() => import("./components/Pengaturan"));
const TurFitur = lazy(() => import("./components/TurFitur"));
const EditRincian = lazy(() => import("./components/EditRincian"));
const HalamanStok = lazy(() => import("./components/HalamanStok"));
const PageOwner = lazy(() => import("./components/PageOwner"));
const AnalitikPegawai = lazy(() => import("./components/AnalitikPegawai"));
const POSModal = lazy(() => import("./components/POSModal"));
const GalleryModal = lazy(() => import("./components/GalleryModal"));
const HalamanMonitoring = lazy(() => import("./components/HalamanMonitoring"));
import HalamanLainnyaDaftar, { JUDUL_LAINNYA, KembaliLainnya, MENU_LAINNYA } from "./components/HalamanLainnya";
import useRequestEditPending from "./hooks/useRequestEditPending";
import useRekrutmenUnread from "./hooks/useRekrutmenUnread";
import { useJadwalShift } from "./hooks/useJadwalShift";
import { INFO_SHIFT, pasangAturanJemput, shiftOrang } from "./lib/jadwalShift";
const KalenderShift = lazy(() => import("./components/jadwal/KalenderShift"));
import { jumlahPerhatianBooking, sinkronDpBooking, useBookingSewa } from "./lib/bookingSewa";
import type { HalamanLainnya, TabUtama } from "./lib/navigasi";
import LiveCursors from "./components/LiveCursors";
import Login from "./components/Login";
import versionData from "./version.json";
import ChallengeButton from "./games/components/ChallengeButton";
const AdminNotes = lazy(() => import("./components/AdminNotes"));
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  BarChart3,
  BookOpen,
  Bot,
  Calendar,
  CheckCircle2,
  Ellipsis,
  Package,
  Save,
  Settings,
  User,
} from "lucide-react";
import { GAME_NAMES_ID } from "./games/constants";
import useAppController from "./hooks/useAppController";
import { AlertDialog, AppShell, notify, type NavItem, type NavSection, warnaPengguna } from "./ui";
import { petaWaPenyewa } from "./lib/pengingatSewa";
import PeringatanSewaHabis from "./components/PeringatanSewaHabis";
import { totalPemasukanHarian } from "./lib/keuangan";
import { JAM_GANTI_HARI, toLocalYmd } from "./lib/dateLocal";
import { rupiah } from "./lib/format";

const ChallengeModal = lazy(() => import("./games/components/ChallengeModal"));

export default function App() {
  const {
    pushDimatikanOwner,
    rootRef,
    appStokData,
    pdfRef,
    dark,
    themeMode,
    showChallenge,
    setShowChallenge,
    gameConfig,
    kualitasGambar,
    tableMode,
    setIsExportingPDF,
    isMobileTable,
    user,
    rekapAbsenTampil,
    authLoading,
    isSuperAdminOrOwner,
    userProfilePic,
    userProfileColor,
    customBgDark,
    customBgDarkLand,
    handleProfilePicChange,
    handleBgDarkChange,
    triggeredAssistants,
    handleRunAssistant,
    handleDismissAssistant,
    tanggal,
    setTanggal,
    hari,
    setHari,
    activeTab,
    setActiveTab,
    adminMonitoringTab,
    setAdminMonitoringTab,
    handleOpenScan,
    activeUsers,
    absenPagi,
    setAbsenPagi,
    absenSiang,
    setAbsenSiang,
    shiftPegawai,
    setShiftPegawai,
    openSettings,
    setOpenSettings,
    openPOS,
    setOpenPOS,
    openGallery,
    setOpenGallery,
    userProfileLoaded,
    isDeactivated,
    editingId,
    rukoBuka,
    setRukoBuka,
    rukoBukaDate,
    rukoTutup,
    setRukoTutup,
    rukoTutupDate,
    catatan,
    setCatatan,
    showDuplicateDateAlert,
    setShowDuplicateDateAlert,
    showUnsavedAlert,
    setShowUnsavedAlert,
    validationAlert,
    setValidationAlert,
    showSuccessAlert,
    setShowSuccessAlert,
    successMessage,
    savedSignature,
    hargaHarian,
    hargaJajanan,
    hargaJasaAks,
    hargaSewa,
    ongkirConfig,
    absenConfig,
    openEditRincian,
    setOpenEditRincian,
    rincianVisibility,
    handleUpdateRincianVisibility,
    getPrices,
    getTitle,
    handleSavePrices,
    handleResetSpecificDefault,
    rowsHarian,
    setRowsHarian,
    rowsJajanan,
    setRowsJajanan,
    rowsJasaAks,
    setRowsJasaAks,
    barisNotaJasa,
    notaBarangHari,
    salesNotaHari,
    rowsSewa,
    setRowsSewa,
    rowsSetoran,
    setRowsSetoran,
    rowsPengeluaran,
    setRowsPengeluaran,
    totalHarian,
    totalJajanan,
    totalJasaAks,
    totalSewa,
    totalCash,
    totalTransfer,
    totalPengeluaran,
    hasData,
    mandatoryFilled,
    history,
    filter,
    setFilter,
    filterMonth,
    setFilterMonth,
    rangeStart,
    setRangeStart,
    rangeEnd,
    setRangeEnd,
    filteredHistory,
    exportData,
    currentFormSignature,
    unverifiedRentals,
    paymentVerifyPrompt,
    dendaPrompt,
    setDendaPrompt,
    catatDendaTelat,
    handleVerifyReturn,
    handleCatatPengingat,
    handleShareCheck,
    addPencatatan,
    updatePencatatan,
    editHistoryItem,
    deleteHistoryItem,
    restoreInputRef,
    doBackup,
    onPickRestoreFile,
    handleBackupDrive,
    handleRestoreDrive,
    exportCSV,
    resetSetting,
    blankHarian,
    blankJajanan,
    blankJasaAks,
    newBlankSewa,
    catalogChanges,
    hasPOSUpdate,
    handleResetRukoBuka,
    handleResetRukoTutup,
    handleResetAbsenPagi,
    handleResetAbsenSiang,
    handleResetForm,
    handleUpdateOngkirConfig,
    handleUpdateAbsenConfig,
    handleUpdateThemeMode,
    handleUpdateTableMode,
    handleUpdateKualitasGambar,
    handleLogout,
    handleUpdateProfileColor,
    handlePaymentVerifyNo,
    handlePaymentVerifyYes,
    mulaiSewaBooking,
    dpHangusBooking,
    urungkanBooking
  } = useAppController();
  const [posMounted, setPosMounted] = useState(false);
  useEffect(() => {
    if (openPOS) setPosMounted(true);
  }, [openPOS]);
  const [settingsMounted, setSettingsMounted] = useState(false);
  useEffect(() => {
    if (openSettings) setSettingsMounted(true);
  }, [openSettings]);
  // Pre-warm modul jsPDF & snapshot analitik saat data wajib sudah terisi agar ketuk Export PDF langsung membuka Web Share API tanpa jeda
  useEffect(() => {
    if (activeTab === "USAHA RENTAL" && mandatoryFilled) {
      pdfRef.current?.preload();
    }
  }, [activeTab, mandatoryFilled, tanggal, pdfRef]);
  const tabFallback = (
    <div className="py-16 flex items-center justify-center">
      <div className="w-8 h-8 border-[3px] border-tint border-t-transparent rounded-full animate-spin" />
    </div>
  );
  // Saran isi cepat No. WA penyewa dari riwayat sewa (nama penyewa -> WA terakhir)
  const waPenyewaTerakhir = useMemo(() => petaWaPenyewa(history), [history]);
  // Referensi prop stabil agar React.memo pada tabel rincian, POSModal & Pengaturan tidak gugur tiap ketikan
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const blankSewaStable = useMemo(() => newBlankSewa(), []);
  const closePOS = useCallback(() => setOpenPOS(false), [setOpenPOS]);
  const closeSettings = useCallback(() => setOpenSettings(false), [setOpenSettings]);
  const openEditHarian = useCallback(() => setOpenEditRincian("harian"), [setOpenEditRincian]);
  const openEditJajanan = useCallback(() => setOpenEditRincian("jajanan"), [setOpenEditRincian]);
  const openEditJasaAks = useCallback(() => setOpenEditRincian("jasaAks"), [setOpenEditRincian]);
  const openEditSewa = useCallback(() => setOpenEditRincian("sewa"), [setOpenEditRincian]);
  const triggerRestoreClick = useCallback(() => restoreInputRef.current?.click(), [restoreInputRef]);
  const deferredHistory = useDeferredValue(filteredHistory);

  // ===== NAVIGASI SATU LAPIS (lihat src/lib/navigasi.ts) =====
  const [halLainnya, setHalLainnya] = useState<HalamanLainnya | null>(null);
  const [tabHistory, setTabHistory] = useState<Array<{ tab: TabUtama; lainnya: HalamanLainnya | null }>>([]);
  const requestPending = useRequestEditPending(isSuperAdminOrOwner);
  // Format kerja 3 orang: owner / super admin sejak beta; admin lain baru berdampak setelah owner merilis
  const jadwalShift = useJadwalShift(!!user?.email, isSuperAdminOrOwner);
  const betaTiga = jadwalShift.aktif;
  // Penjemput unit sewa sesuai jadwal & peran → dasar bagi ongkir antar/jemput (peringatan kembali & rincian sewa)
  useEffect(() => {
    pasangAturanJemput(betaTiga ? { config: jadwalShift.config, tukar: jadwalShift.tukar } : null);
  }, [betaTiga, jadwalShift.config, jadwalShift.tukar]);
  const jadwalSaya = useMemo(() => {
    if (!betaTiga || !user?.email) return null;
    const k = shiftOrang(jadwalShift.config, tanggal, user.email, jadwalShift.tukar);
    return k ? INFO_SHIFT[k].teksAbsen : null;
  }, [betaTiga, jadwalShift.config, jadwalShift.tukar, tanggal, user?.email]);
  // Nama tampil pegawai (dari susunan jadwal bila ada) untuk panel absen owner
  const namaPegawai = useMemo(() => {
    const peta = new Map<string, string>();
    const c = jadwalShift.config;
    [c.sore, ...(c.gilir || [])].forEach((p) => p?.email && p.nama && peta.set(p.email.toLowerCase().trim(), p.nama));
    return (em: string) => peta.get(String(em || "").toLowerCase().trim()) || "";
  }, [jadwalShift.config]);
  const kalenderShift = useMemo(
    () =>
      betaTiga && user?.email ? (
        <Suspense fallback={null}>
          <KalenderShift config={jadwalShift.config} tukar={jadwalShift.tukar} email={user.email} pengurus={isSuperAdminOrOwner} />
        </Suspense>
      ) : undefined,
    [betaTiga, jadwalShift.config, jadwalShift.tukar, user?.email, isSuperAdminOrOwner]
  );
  const rekrutmenUnread = useRekrutmenUnread(isSuperAdminOrOwner);
  useEffect(() => {
    if (!isSuperAdminOrOwner) return;
    const cekHash = () => {
      if (window.location.hash.toLowerCase() === "#rekrutmen") {
        setActiveTab("LAINNYA");
        setHalLainnya("REKRUTMEN");
      }
    };
    cekHash();
    window.addEventListener("hashchange", cekHash);
    return () => window.removeEventListener("hashchange", cekHash);
  }, [isSuperAdminOrOwner, setActiveTab]);
  // Booking sewa (Monitoring › Booking): satu listener untuk daftar & titik di tab Monitoring
  const bookingSewa = useBookingSewa(!!user);
  const perhatianBooking = jumlahPerhatianBooking(bookingSewa.list, Date.now());
  // DP booking aktif/diambil tidak masuk Transaksi (full masuk Pembukuan saat Mulai sewa).
  // Hanya DP hangus (booking batal) yang tercatat di owner_incomes; sinkron juga otomatis
  // memindahkan DP lama yang terlanjur masuk Transaksi ke Pembukuan (idempoten, sesi owner / super admin).
  const tandaDpBooking = useMemo(
    () =>
      JSON.stringify(
        bookingSewa.list.map((b) => [
          b.id,
          b.status,
          b.batal?.dp ?? null,
          b.batal?.ts ?? 0,
          b.diambil?.tanggal ?? "",
          b.dp?.nominal ?? 0,
          b.dp?.metode ?? "",
          b.dp?.ts ?? 0,
          b.dp?.bukti ?? "",
          b.nama,
          b.jenisPS,
          b.tanggal,
        ])
      ),
    [bookingSewa.list]
  );
  useEffect(() => {
    if (!isSuperAdminOrOwner || bookingSewa.loading || bookingSewa.error) return;
    const t = setTimeout(() => {
      sinkronDpBooking(bookingSewa.list)
        .then((res) => {
          if (res.migratedRows > 0 || res.removedIncomes > 0) {
            const bagian: string[] = [];
            if (res.removedIncomes > 0) bagian.push(`${res.removedIncomes} catatan DP dihapus dari Transaksi`);
            if (res.migratedRows > 0) bagian.push(`${res.migratedRows} baris sewa di Pembukuan dipulihkan ke nominal full`);
            notify(`Migrasi DP booking selesai: ${bagian.join(" · ")}.`, "positive");
          }
        })
        .catch((e) => console.warn("Sinkron DP booking:", e));
    }, 800);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSuperAdminOrOwner, bookingSewa.loading, bookingSewa.error, tandaDpBooking]);

  const navItems = useMemo<NavItem[]>(() => {
    const items: NavItem[] = [
      { key: "MONITORING", label: "Monitoring", icon: <Activity />, color: "teal", dot: perhatianBooking > 0 },
      { key: "USAHA RENTAL", label: "Pembukuan", icon: <BookOpen />, color: "blue" },
    ];
    if (isSuperAdminOrOwner) {
      items.push({ key: "UPDATE STOK", label: "Stok", icon: <Package />, color: "orange" });
      items.push({ key: "ANALITIK", label: "Analitik", icon: <BarChart3 />, color: "indigo" });
      items.push({ key: "LAINNYA", label: "Lainnya", icon: <Ellipsis />, color: "gray", dot: requestPending > 0 || rekrutmenUnread > 0 });
    } else {
      // Pada akun admin, menu Stok diganti menjadi Analitik (kinerja, gaji & bonus)
      items.push({ key: "ANALITIK", label: "Analitik", icon: <BarChart3 />, color: "indigo" });
    }
    return items;
  }, [isSuperAdminOrOwner, requestPending, rekrutmenUnread, perhatianBooking]);

  // Laptop: isi menu Lainnya + Pengaturan tampil langsung di sidebar (tanpa ikon pengaturan di header desktop)
  const sidebarSections = useMemo<NavSection[]>(() => {
    const appSection: NavSection = {
      title: "Aplikasi",
      items: [{ key: "ACTION:SETTINGS", label: "Pengaturan", icon: <Settings />, color: "gray" }],
    };
    if (!isSuperAdminOrOwner) return [{ title: "Menu utama", items: navItems }, appSection];
    return [
      { title: "Menu utama", items: navItems.filter((n) => n.key !== "LAINNYA") },
      {
        title: "Lainnya",
        items: MENU_LAINNYA.map((m) => ({
          key: `LAINNYA:${m.key}`,
          label: m.judul,
          icon: m.icon,
          color: m.warna,
          badge:
            m.key === "REQUEST" && requestPending > 0
              ? requestPending
              : m.key === "REKRUTMEN" && rekrutmenUnread > 0
              ? rekrutmenUnread
              : undefined,
        })),
      },
      appSection,
    ];
  }, [isSuperAdminOrOwner, navItems, requestPending, rekrutmenUnread]);

  const pilihTab = (k: string) => {
    if (k === "ACTION:SETTINGS") {
      setOpenSettings(true);
      return;
    }
    const pushRiwayat = (nextTab: TabUtama, nextLainnya: HalamanLainnya | null) => {
      if (nextTab === activeTab && nextLainnya === halLainnya) return;
      setTabHistory((prev) => [...prev.slice(-7), { tab: activeTab, lainnya: activeTab === "LAINNYA" ? halLainnya : null }]);
    };
    if (k.startsWith("LAINNYA:")) {
      const target = k.slice(8) as HalamanLainnya;
      pushRiwayat("LAINNYA", target);
      setHalLainnya(target);
      setActiveTab("LAINNYA");
      return;
    }
    // Ketuk tab Lainnya yang sedang aktif = kembali ke daftar (seperti iOS)
    if (k === "LAINNYA" && activeTab === "LAINNYA") {
      setHalLainnya(null);
      return;
    }
    const targetTab = k as TabUtama;
    pushRiwayat(targetTab, targetTab === "LAINNYA" ? halLainnya : null);
    setActiveTab(targetTab);
  };

  const subLainnya = isSuperAdminOrOwner && activeTab === "LAINNYA" ? halLainnya : null;
  const sidebarKey = subLainnya ? `LAINNYA:${subLainnya}` : activeTab;
  const activeNavLabel = subLainnya ? JUDUL_LAINNYA[subLainnya] : navItems.find((n) => n.key === activeTab)?.label ?? "Pembukuan Digital";

  const bukaSubLainnya = useCallback((h: HalamanLainnya) => {
    setHalLainnya(h);
  }, []);

  const prevHistoryEntry = tabHistory.length > 0 ? tabHistory[tabHistory.length - 1] : null;
  const prevHistoryLabel = prevHistoryEntry
    ? prevHistoryEntry.tab === "LAINNYA" && prevHistoryEntry.lainnya
      ? JUDUL_LAINNYA[prevHistoryEntry.lainnya]
      : navItems.find((n) => n.key === prevHistoryEntry.tab)?.label || "Kembali"
    : "Kembali";

  // Gesture back layar sentuh & tombol Back Android:
  // 1) Di sub-halaman Lainnya (HP/tablet) → kembali ke daftar Lainnya
  useBackHandler(Boolean(subLainnya), () => setHalLainnya(null), { priority: 25, label: "Lainnya" });
  // 2) Di tab utama lainnya → kembali ke tab sebelumnya pada riwayat navigasi
  useBackHandler(
    !subLainnya && tabHistory.length > 0,
    () => {
      const prev = tabHistory[tabHistory.length - 1];
      if (!prev) return;
      setTabHistory((list) => list.slice(0, -1));
      setActiveTab(prev.tab);
      setHalLainnya(prev.tab === "LAINNYA" ? prev.lainnya : null);
    },
    { priority: 10, label: prevHistoryLabel }
  );

  if (authLoading || (user && !userProfileLoaded && !isDeactivated)) {
    return (
      <div className="min-h-screen flex items-center justify-center apple-canvas">
        <div className="w-10 h-10 border-4 border-tint border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!user || isDeactivated) {
    return <Login deactivatedError={isDeactivated ? "Email atau Password salah." : ""} />;
  }

  const namaPendek = user?.email?.split("@")[0] || "User";

  return (
    <>
      <GestureBackOverlay />
      <PdfExporter
        ref={pdfRef}
        rootRef={rootRef}
        dark={dark}
        kualitasGambar={kualitasGambar}
        data={exportData}
        stokData={appStokData.stokState}
        masterCategories={appStokData.masterCategories}
        isSuperAdminOrOwner={isSuperAdminOrOwner}
        onStartExport={() => setIsExportingPDF(true)}
        onEndExport={() => setIsExportingPDF(false)}
      />

      <div ref={rootRef} id="urban-app" className={`relative min-h-screen text-label ${dark ? "bg-black" : "apple-canvas"}`}>
        {/* Background dark mode: tampil apa adanya tanpa frosted, hanya UI card yang frosted */}
        {dark && (
          <div
            className="urban-latar"
            style={{
              ["--latar-tegak" as any]: `url("${customBgDark || `${import.meta.env.BASE_URL}images/bg_dark.jpg`}")`,
              ["--latar-mendatar" as any]: `url("${customBgDarkLand || customBgDark || `${import.meta.env.BASE_URL}images/bg_dark.jpg`}")`,
            }}
            aria-hidden="true"
          />
        )}

        <div id="urban-isi" className="relative z-10">
          <AppShell
            activeKey={openSettings ? "ACTION:SETTINGS" : sidebarKey}
            mobileActiveKey={activeTab}
            onSelectKey={pilihTab}
            sidebarSections={sidebarSections}
            mobileTabs={navItems}
            sidebarHeader={
              <div className="flex items-center gap-3 p-2.5 rounded-tile bg-fill/60 border border-sep">
                <div className="w-10 h-10 rounded-full bg-surface-elevated ring-1 ring-edge overflow-hidden flex items-center justify-center shrink-0">
                  {userProfilePic ? (
                    <img src={userProfilePic} alt="Profile" className="w-full h-full object-cover" />
                  ) : (
                    <User className="w-4 h-4 text-label-2" />
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-subhead font-semibold text-label truncate">Hi, {namaPendek}</div>
                  <div className="mt-1 inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-surface/85 dark:bg-surface-elevated/85 border border-sep max-w-full">
                    <Calendar className="w-3 h-3 text-label-3 shrink-0" />
                    <span className="text-caption font-semibold text-label-2 tabular-nums truncate">{tanggal}</span>
                  </div>
                </div>
              </div>
            }
            sidebarFooter={
              <div className="space-y-2.5">
                {activeUsers && activeUsers.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-caption2 font-semibold uppercase tracking-wider text-label-3 px-0.5">
                      User Aktif (Live)
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {activeUsers.map((u) => {
                        return (
                          <span
                            key={u.uid}
                            style={{ backgroundColor: u.profileColor || warnaPengguna(u.email) }}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-caption2 font-semibold text-white uppercase tracking-wide"
                            title={`Sedang aktif di tab: ${u.tab}`}
                          >
                            <span className="max-w-[110px] truncate">
                              {u.email === user?.email ? "Saya" : u.email.split("@")[0]}
                            </span>
                            {u.tab === "UPDATE STOK" && (
                              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse shrink-0" />
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}
                <div className="flex items-center justify-between text-caption2 font-mono text-label-3 px-0.5">
                  <span>URBAN PS</span>
                  <span>V{versionData.version}</span>
                </div>
              </div>
            }
            topBar={
              <Header
                rootRef={rootRef}
                tanggal={tanggal}
                sectionTitle={activeNavLabel}
                onSharePDF={handleShareCheck}
                onOpenScan={handleOpenScan}
                onOpenPOS={() => setOpenPOS(true)}
                onOpenGallery={() => setOpenGallery(true)}
                onOpenSettings={() => setOpenSettings(true)}
                isSuperAdminOrOwner={isSuperAdminOrOwner}
                hasData={hasData}
                mandatoryFilled={mandatoryFilled}
                isEditing={!!editingId}
                hasUnsavedChanges={currentFormSignature !== savedSignature}
                onSaveEdit={updatePencatatan}
                onAddData={addPencatatan}
                onCancelEdit={() => window.location.reload()}
                userEmail={user?.email}
                userProfilePic={userProfilePic || undefined}
                activeUsers={activeUsers}
                hasPOSUpdate={hasPOSUpdate}
                aksiPembukuan={activeTab === "USAHA RENTAL"}
              />
            }
            floatingTopBar
          >

            {activeTab === "MONITORING" ? (
              <Suspense fallback={tabFallback}>
                <HalamanMonitoring
                  isOwner={isSuperAdminOrOwner}
                  wajibNotif={!isSuperAdminOrOwner}
                  notifDimatikan={pushDimatikanOwner}
                  segmen={adminMonitoringTab}
                  onSegmen={setAdminMonitoringTab}
                  history={history || []}
                  rowsSewa={rowsSewa}
                  activeDate={tanggal}
                  onVerifyActiveRental={handleVerifyReturn}
                  onPengingat={handleCatatPengingat}
                  hargaItems={hargaSewa}
                  isVerifyingPayment={!!paymentVerifyPrompt}
                  booking={{
                    list: bookingSewa.list,
                    loading: bookingSewa.loading,
                    error: bookingSewa.error,
                    onMulaiSewa: mulaiSewaBooking,
                    onDpHangus: dpHangusBooking,
                    onUrungkan: urungkanBooking,
                  }}
                />
              </Suspense>
            ) : isSuperAdminOrOwner && activeTab === "UPDATE STOK" ? (
              <Suspense fallback={tabFallback}>
                <HalamanStok isOwner={isSuperAdminOrOwner} tampilJajanan={rincianVisibility.jajanan !== false} />
              </Suspense>
            ) : !isSuperAdminOrOwner && activeTab === "ANALITIK" ? (
              <Suspense fallback={tabFallback}>
                <AnalitikPegawai
                  userEmail={user?.email || ""}
                  history={history}
                  absenConfig={absenConfig}
                  ongkirConfig={ongkirConfig}
                />
              </Suspense>
            ) : isSuperAdminOrOwner && activeTab === "LAINNYA" && !subLainnya ? (
              <HalamanLainnyaDaftar pending={requestPending} rekrutmenBaru={rekrutmenUnread} onBuka={bukaSubLainnya} onPengaturan={() => setOpenSettings(true)} />
            ) : isSuperAdminOrOwner && (activeTab === "ANALITIK" || activeTab === "LAINNYA") ? (
              <div className="space-y-3">
                {subLainnya && <KembaliLainnya onKembali={() => setHalLainnya(null)} />}
                <Suspense fallback={tabFallback}>
                  <PageOwner
                    bagian={subLainnya ?? "ANALITIK"}
                    onBukaPegawai={() => {
                      setActiveTab("LAINNYA");
                      setHalLainnya("PEGAWAI");
                    }}
                    totalHarian={totalHarian} totalJajanan={totalJajanan}
                    totalJasaAks={totalJasaAks} totalSewa={totalSewa}
                    totalCash={totalCash}
                    totalTransfer={totalTransfer}
                    totalPengeluaran={totalPengeluaran}
                    pendapatanBersih={totalPemasukanHarian({ totalHarian, totalJajanan, totalJasaAks, totalSewa }) - totalPengeluaran}
                    history={history}
                    rowsSewa={rowsSewa}
                    filterMode={filter}
                    setFilterMode={setFilter}
                    filterMonth={filterMonth}
                    setFilterMonth={setFilterMonth}
                    rangeStart={rangeStart}
                    setRangeStart={setRangeStart}
                    rangeEnd={rangeEnd}
                    setRangeEnd={setRangeEnd}
                    filteredHistory={filteredHistory}
                  />
                </Suspense>
              </div>
            ) : (
              <>
              <PembukuanTataLetak
                jadwal={kalenderShift}
                input={
              <Input
                tanggal={tanggal} setTanggal={setTanggal} hari={hari} setHari={setHari}
                shiftPegawai={shiftPegawai} setShiftPegawai={setShiftPegawai}
                absenPagi={absenPagi} setAbsenPagi={setAbsenPagi} absenSiang={absenSiang} setAbsenSiang={setAbsenSiang}
                rukoBuka={rukoBuka} rukoTutup={rukoTutup}
                catatan={catatan} setCatatan={setCatatan}
                absenConfig={absenConfig}
                isOwner={isSuperAdminOrOwner}
                formatTiga={betaTiga}
                jadwalSaya={jadwalSaya}
                rekapAbsen={isSuperAdminOrOwner ? rekapAbsenTampil : null}
                namaPegawai={namaPegawai}
                setRukoBuka={(v, d) => setRukoBuka(v, d)}
                rukoBukaDate={rukoBukaDate}
                setRukoTutup={(v, d) => setRukoTutup(v, d)}
                rukoTutupDate={rukoTutupDate}
                onResetRukoBuka={handleResetRukoBuka}
                onResetRukoTutup={handleResetRukoTutup}
                onResetAbsenPagi={handleResetAbsenPagi}
                onResetAbsenSiang={handleResetAbsenSiang}
                onReset={handleResetForm}
                isAbsenBlocked={(() => {
                  const wib = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));
                  const h = wib.getHours();
                  const m = wib.getMinutes();
                  const totalMin = h * 60 + m;
                  // Dini hari (masih hari kerja kemarin, toleransi checkout shift malam): tidak diblok
                  if (totalMin < JAM_GANTI_HARI * 60) return false;
                  // Mulai jam 09:45 pagi ke atas (toko buka hari baru): tidak diblok
                  if (totalMin >= 585) return false;
                  // Antara pergantian hari kerja s.d 09:45 pagi: blok jika data kemarin sudah disimpan
                  const yesterday = new Date(wib);
                  yesterday.setDate(yesterday.getDate() - 1);
                  const yStr = toLocalYmd(yesterday);
                  return history.some(h2 => h2.tanggal === yStr);
                })()}
              />
                }
                challenge={gameConfig?.nonaktif ? null : (
              <ChallengeButton
                isAbsenDone={absenPagi !== "" || isSuperAdminOrOwner}
                activeGameName={gameConfig ? (GAME_NAMES_ID[gameConfig.activeGame] || gameConfig.activeGame) : ""}
                onClick={() => setShowChallenge(true)}
              />
                )}
                catatan={
              <Suspense fallback={null}>
                <AdminNotes
                  isOwner={isSuperAdminOrOwner}
                  currentUserEmail={user?.email}
                  adminName={user?.email ? user.email.split("@")[0] : "Admin"}
                />
              </Suspense>
                }
                tabel={<>
              {rincianVisibility.harian !== false && <RincianHarian rows={rowsHarian} setRows={setRowsHarian} blank={blankHarian} hargaItems={hargaHarian} isMobileTable={isMobileTable} />}
              {rincianVisibility.jajanan !== false && <RincianJajanan rows={rowsJajanan} setRows={setRowsJajanan} blank={blankJajanan} hargaItems={hargaJajanan} isMobileTable={isMobileTable} />}
              {rincianVisibility.jasaAks !== false && <RincianJasaAksesoris rows={rowsJasaAks} setRows={setRowsJasaAks} blank={blankJasaAks} hargaItems={hargaJasaAks} isMobileTable={isMobileTable} barisNota={barisNotaJasa} notaBarang={notaBarangHari} salesNota={salesNotaHari} />}
              {rincianVisibility.sewa !== false && <div data-tur="rincian-sewa"><RincianSewa rows={rowsSewa} setRows={setRowsSewa} blank={blankSewaStable} hargaItems={hargaSewa} userEmail={user?.email} isMobileTable={isMobileTable} tanggal={tanggal} waTerakhir={waPenyewaTerakhir} /></div>}
                </>}
                keluar={
            <div className="space-y-5 sm:space-y-6">
              {rincianVisibility.pengeluaran !== false && <div id="section-pengeluaran">
                 <RincianPengeluaran 
                    rows={rowsPengeluaran} setRows={setRowsPengeluaran} 
                    currentDate={tanggal} currentDay={hari}
                    isMobileTable={isMobileTable}
                    userEmail={user?.email}
                    isOwner={isSuperAdminOrOwner}
                 />
              </div>}
              {rincianVisibility.setoran !== false && <div id="section-setoran">
                 <RincianSetoran 
                    rows={rowsSetoran} setRows={setRowsSetoran} 
                    currentDate={tanggal} currentDay={hari}
                    isMobileTable={isMobileTable}
                    ongkirMasukGaji={Boolean(ongkirConfig?.masukGaji)}
                    totalCash={totalCash}
                    rowsPengeluaran={rowsPengeluaran}
                 />
              </div>}
            </div>
                }
                rekap={
              <RekapPemasukan
                totalHarian={totalHarian} totalJajanan={totalJajanan}
                totalJasaAks={totalJasaAks} totalSewa={totalSewa}
                totalCash={totalCash} 
                totalTransfer={totalTransfer}
                totalPengeluaran={totalPengeluaran}
                pendapatanBersih={totalPemasukanHarian({ totalHarian, totalJajanan, totalJasaAks, totalSewa }) - totalPengeluaran}
              />
                }
                ringkasan={
            <RingkasanPembukuan
              totalHarian={totalHarian} totalJajanan={totalJajanan} totalJasaAks={totalJasaAks} totalSewa={totalSewa}
              totalPengeluaran={totalPengeluaran} totalCash={totalCash} totalTransfer={totalTransfer}
              pendapatanBersih={totalPemasukanHarian({ totalHarian, totalJajanan, totalJasaAks, totalSewa }) - totalPengeluaran}
              tampil={rincianVisibility}
              tanggal={tanggal}
            />
                }
                riwayat={<>
            {isSuperAdminOrOwner && (
              <FilterComp
                mode={filter} setMode={setFilter} month={filterMonth} setMonth={setFilterMonth}
                rangeStart={rangeStart} setRangeStart={setRangeStart} rangeEnd={rangeEnd} setRangeEnd={setRangeEnd}
              />
            )}
            
            <div id="section-history">
              <HistoryPembukuan
                items={deferredHistory}
                onEdit={editHistoryItem} onDelete={deleteHistoryItem}
                isOwner={isSuperAdminOrOwner}
              />
            </div>
            
            <Suspense fallback={null}>
              <GeminiReportGenerator
                history={history}
                currentDate={tanggal}
                currentData={exportData}
                stokData={appStokData.stokState}
                masterCategories={appStokData.masterCategories}
                pengurus={isSuperAdminOrOwner}
              />
            </Suspense>
                </>}
              />
            <Reminder />
              </>
            )}
            <Footer />
          </AppShell>

          {!!openEditRincian && (
            <Suspense fallback={null}>
              <EditRincian
                isOpen={!!openEditRincian}
                title={getTitle(openEditRincian)}
                initialData={openEditRincian ? getPrices(openEditRincian) : []}
                onClose={() => setOpenEditRincian(null)}
                onSave={async (items, baseline) => { if (openEditRincian) await handleSavePrices(openEditRincian, items, baseline); }}
                onResetDefault={() => openEditRincian && handleResetSpecificDefault(openEditRincian)}
                getItemHint={openEditRincian === "sewa" ? sewaItemHint : undefined}
              />
            </Suspense>
          )}

          <input ref={restoreInputRef} type="file" accept="application/json" className="hidden" onChange={(e) => onPickRestoreFile(e.target.files?.[0] ?? null)} />
          
          {user?.email && (
            <Suspense fallback={null}>
              <TurFitur email={user.email} pengurus={isSuperAdminOrOwner} pindahTab={pilihTab} jadwal={betaTiga} jadwalBaru={betaTiga && !isSuperAdminOrOwner && jadwalShift.config.rilis === true} />
            </Suspense>
          )}
          {settingsMounted && (
            <Suspense fallback={null}>
              <Pengaturan
                open={openSettings} onClose={closeSettings}
                isOwner={isSuperAdminOrOwner}
                hargaHarian={hargaHarian} hargaJajanan={hargaJajanan} hargaJasaAks={hargaJasaAks} hargaSewa={hargaSewa}
                ongkirConfig={ongkirConfig} setOngkirConfig={handleUpdateOngkirConfig}
                absenConfig={absenConfig} setAbsenConfig={handleUpdateAbsenConfig}
                themeMode={themeMode} onThemeChange={handleUpdateThemeMode}
                tableMode={tableMode} onTableModeChange={handleUpdateTableMode}
                kualitasGambar={kualitasGambar} onKualitasGambarChange={handleUpdateKualitasGambar}
                onBackupData={doBackup} onRestoreData={triggerRestoreClick}
                onBackupDrive={handleBackupDrive} onRestoreDrive={handleRestoreDrive}
                onExportCSV={exportCSV} onResetSetting={resetSetting}
                onLogout={handleLogout}
                onOpenEditHarian={openEditHarian}
                onOpenEditJajanan={openEditJajanan}
                onOpenEditJasaAks={openEditJasaAks}
                onOpenEditSewa={openEditSewa}
                rincianVisibility={rincianVisibility}
                onRincianVisibilityChange={handleUpdateRincianVisibility}
                userEmail={user?.email}
                userProfilePic={userProfilePic || undefined}
                onProfilePicChange={handleProfilePicChange}
                customBgDark={customBgDark || undefined}
                customBgDarkLand={customBgDarkLand || undefined}
                onBgDarkChange={handleBgDarkChange}
                userProfileColor={userProfileColor}
                onProfileColorChange={handleUpdateProfileColor}
                history={history}
              />
            </Suspense>
          )}

          {posMounted && (
            <Suspense fallback={null}>
              <POSModal
                open={openPOS}
                onClose={closePOS}
                isSuperAdminOrOwner={isSuperAdminOrOwner}
                adminName={user?.email ? user.email.split('@')[0] : "Admin"}
                catalogChanges={catalogChanges}
              />
            </Suspense>
          )}

          {openGallery && (
            <Suspense fallback={null}>
              <GalleryModal
                open={openGallery}
                onClose={() => setOpenGallery(false)}
                isSuperAdminOrOwner={isSuperAdminOrOwner}
                adminName={user?.email ? user.email.split('@')[0] : "Super Admin"}
              />
            </Suspense>
          )}

          {/* === POPUPS: UDS APPLE HIG === */}
          <AlertDialog
            open={triggeredAssistants.length > 0}
            onClose={() => {}}
            dismissible={false}
            zClassName="z-[501]"
            icon={<Bot />}
            iconColor="cyan"
            title="Rekomendasi Asisten"
            description={
              triggeredAssistants[0] ? (
                <div className="space-y-3">
                  <p>
                    Hari ini tanggal <strong className="font-semibold text-label">{triggeredAssistants[0].tanggal}</strong>, asisten mendeteksi jadwal pengeluaran rutin Anda:
                  </p>
                  <div className="w-full rounded-tile bg-fill border border-sep p-3.5 text-left space-y-1">
                    <div className="font-semibold text-subhead text-label leading-tight">
                      {triggeredAssistants[0].nama_pengeluaran}
                    </div>
                    <div className="text-caption2 font-semibold text-label-3 uppercase tracking-wider">
                      Kategori: {triggeredAssistants[0].kategori || "Lainnya"}
                    </div>
                    {triggeredAssistants[0].nominal ? (
                      <div className="text-callout font-bold text-tint tabular-nums pt-0.5">
                        {rupiah(Number(triggeredAssistants[0].nominal))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ) : null
            }
            actions={
              triggeredAssistants[0]
                ? [
                    {
                      label: "Lewati",
                      role: "cancel",
                      onClick: () => handleDismissAssistant(triggeredAssistants[0].id),
                    },
                    {
                      label: "Simpan",
                      role: "primary",
                      onClick: () => handleRunAssistant(triggeredAssistants[0]),
                    },
                  ]
                : []
            }
          />

          <AlertDialog
            open={showUnsavedAlert}
            onClose={() => setShowUnsavedAlert(false)}
            zClassName="z-[300]"
            icon={<Save />}
            iconColor="orange"
            title="Data Belum Disimpan"
            description="Anda memiliki perubahan yang belum disimpan. Mohon simpan data terlebih dahulu sebelum membagikan PDF."
            actions={[
              { label: "Oke, Mengerti", role: "primary", onClick: () => setShowUnsavedAlert(false) },
            ]}
          />

          <PeringatanSewaHabis
            items={unverifiedRentals}
            userEmail={user?.email}
            jeda={!!paymentVerifyPrompt}
            onVerify={handleVerifyReturn}
            onPengingat={handleCatatPengingat}
          />

          <NotifikasiWajib wajib={!!user?.email && !isSuperAdminOrOwner && !pushDimatikanOwner} />
          {!paymentVerifyPrompt && dendaPrompt && (
            <Suspense fallback={null}>
              <DendaTelatSheet
                data={dendaPrompt}
                onCatat={catatDendaTelat}
                onTutup={() => setDendaPrompt(null)}
              />
            </Suspense>
          )}

          <AlertDialog
            open={!!paymentVerifyPrompt}
            onClose={() => {}}
            dismissible={false}
            zClassName="z-[501]"
            icon={<AlertCircle />}
            iconColor="orange"
            title="Status Pembayaran?"
            description={
              paymentVerifyPrompt ? (
                <>
                  Penyewa <strong className="font-semibold text-label">{paymentVerifyPrompt.namaPenyewa}</strong> sebelumnya ditandai{" "}
                  <strong className="font-semibold text-negative">BELUM BAYAR</strong>. Apakah penyewa sudah bayar?
                </>
              ) : null
            }
            actions={[
              { label: "Tidak", role: "destructive", onClick: handlePaymentVerifyNo },
              { label: "Ya", role: "primary", onClick: handlePaymentVerifyYes },
            ]}
          />

          <AlertDialog
            open={!!validationAlert}
            onClose={() => setValidationAlert(null)}
            zClassName="z-[300]"
            icon={<AlertCircle />}
            iconColor="red"
            title={validationAlert?.title ?? ""}
            description={validationAlert?.message}
            actions={[
              { label: "Siap, Dicek", role: "primary", onClick: () => setValidationAlert(null) },
            ]}
          />

          <AlertDialog
            open={showSuccessAlert}
            onClose={() => setShowSuccessAlert(false)}
            zClassName="z-[300]"
            icon={<CheckCircle2 />}
            iconColor="green"
            title="Berhasil"
            description={successMessage}
            actions={[
              { label: "Tutup", role: "primary", onClick: () => setShowSuccessAlert(false) },
            ]}
          />

          <AlertDialog
            open={showDuplicateDateAlert}
            onClose={() => setShowDuplicateDateAlert(false)}
            zClassName="z-[300]"
            icon={<AlertTriangle />}
            iconColor="red"
            title="Tanggal Sudah Terdaftar"
            description={`Data pembukuan untuk tanggal ${tanggal} sudah ada di history. Pilih tanggal lain atau edit data lama di tabel history di bawah.`}
            actions={[
              { label: "Oke, Mengerti", role: "primary", onClick: () => setShowDuplicateDateAlert(false) },
            ]}
          />


          <LiveCursors users={activeUsers} currentUserEmail={user?.email || ""} />
          
          <Suspense fallback={null}>
            {showChallenge && (
              <ChallengeModal
                isOpen={showChallenge}
                onClose={() => setShowChallenge(false)}
              />
            )}
          </Suspense>
        </div>
      </div>
    </>
  );
}