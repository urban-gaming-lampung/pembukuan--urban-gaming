import { runSalaryTransaction } from "../lib/salaryPersistence";
import { bacaBetaDesktop, punyaBetaDesktopLokal, setBetaDesktop, usePlatform } from "../ui/foundations/platform";
import { bacaGayaHeader, punyaGayaHeaderLokal, setGayaHeader } from "../ui/foundations/gayaHeader";
import { EVENT_INTERVIEW_MODE, EVENT_MAC_LAYOUT, EVENT_PREF_CHANGE, type UserPrefsPatch } from "../lib/userPrefs";
import { setTampilRincian } from "../lib/tampilRincian";
import { useEffect, useMemo, useRef, useState, useCallback } from "react";
import { konfirmasi, notify } from "../ui/presentations/Pemberitahuan";
import { barisSewaDariBooking, ubahBooking, type BookingSewa } from "../lib/bookingSewa";
import type { SegmenMonitoring, TabUtama } from "../lib/navigasi";
import { runTransaction, collection, doc, setDoc, deleteDoc, onSnapshot, addDoc, updateDoc, query, getDocs, getDoc, where, orderBy, serverTimestamp, arrayUnion } from "firebase/firestore";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { db, auth, listGameDb, storage } from "../lib/firebase";
import { ref as storageRef, uploadString, getDownloadURL } from "firebase/storage";
import { usePresence } from "./usePresence";
import { useFormDraft } from "./useFormDraft";
import { useBodyScrollLock } from "./useBodyScrollLock";
import { uploadBackupToDrive, downloadBackupFromDrive } from "../lib/googleDrive";
import versionData from "../version.json";
import { useGameConfig } from "../games/hooks/useGameConfig";
import { RowHarian, RowJajanan, RowJasaAks, RowSewa, HistoryItem } from "../lib/types";
import { DEFAULT_HARGA_HARIAN, DEFAULT_HARGA_JAJANAN, DEFAULT_HARGA_JASA_AKS, DEFAULT_HARGA_SEWA } from "../constants/prices";
import { checkCatalogBaselineAndLogUpdates, isVersionLower, SavedCatalogState } from "../lib/catalog";
import useStokData from "./useStokData";
import { pulihkanKategoriStokHilangDariRiwayat, pulihkanStokJualanDariRiwayat } from "../lib/stokJualan";
import { isBarisNota, sinkronNotaKePembukuan, useNotaHariKerja } from "../lib/posPembukuan";
import { CatatanPengingat, hitungDendaTelat, wajibWaPenyewa } from "../lib/pengingatSewa";
import { getAplikasiWa, punyaAplikasiWaLokal, setAplikasiWa, waValid } from "../lib/wa";
import { cariBarisSewa, daftarSewaBerjalan, dpBookingBaris, hargaDasarSewa, ONGKIR_BAGI_HASIL_SEJAK, ongkirBaris, ongkirPengantar, penerimaOngkir, perluKonfirmasiKembali, siapkanOngkirSimpan, tagihanBelumBayar, waBaris } from "../lib/sewa";
import { bayarCash, bayarTransfer, catatLogPembukuan, periodRange, saringPeriode, totalBaris } from "../lib/keuangan";
import { pad, rupiah, toInt } from "../lib/format";
import { PdfExporterHandle } from "../components/PdfExporter";
import { getAbsenCycleInfo, normalizeBulanTahun, normalizeDateStr, isLogForDate } from "../lib/absenPeriod";
import { dariYmd, jamDiniHari, menitHariKerja, namaHari, tanggalHariKerja, toLocalYmd } from "../lib/dateLocal";
import { sinkronIku } from "../lib/kesejahteraan";
import { segarkanPush } from "../lib/pushNotif";
import { buildSewaTable, effectiveSewaPrices, effectiveJasaPrices, cleanPriceList } from "../lib/priceLists";

type ImageQuality = "Tinggi" | "Hemat";
type Price = { label: string; price: number };
type PriceListKey = "harian" | "jajanan" | "jasaAks" | "sewa";

const getWibDate = () => new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Jakarta" }));

/** Tanggal hari kerja saat ini (WIB): dini hari (sebelum JAM_GANTI_HARI) masih hari kerja kemarin. */
const getBusinessDate = () => {
  const wib = getWibDate();
  if (jamDiniHari(wib.getHours())) {
    wib.setDate(wib.getDate() - 1); // Mundur 1 hari
  }
  return wib;
};

/**
 * Tanggal form pembukuan otomatis: hari kerja sekarang; bila pembukuan hari kerja itu
 * sudah disimpan (mis. ruko tutup lewat tengah malam), tanggal kalender sekarang.
 */
const tanggalFormOtomatis = (sudahDisimpan: (tanggal: string) => boolean): Date => {
  const hariKerja = getBusinessDate();
  return sudahDisimpan(toLocalYmd(hariKerja)) ? getWibDate() : hariKerja;
};

/** Dokumen history_pembukuan -> HistoryItem (total selalu angka). */
const bacaDokHistory = (snap: { forEach: (cb: (d: any) => void) => void }): HistoryItem[] => {
  const items: HistoryItem[] = [];
  snap.forEach((d) => {
    const data = d.data();
    items.push({
      id: d.id, ...data,
      totalHarian: toInt(data.totalHarian),
      totalJajanan: toInt(data.totalJajanan),
      totalJasaAks: toInt(data.totalJasaAks),
      totalSewa: toInt(data.totalSewa),
      totalCash: toInt(data.totalCash),
      totalTransfer: toInt(data.totalTransfer),
    } as HistoryItem);
  });
  return items;
};

/** Semua dokumen pembukuan (untuk backup lengkap, tidak tergantung filter). */
const ambilSemuaHistory = async () => bacaDokHistory(await getDocs(collection(db, "history_pembukuan")));

export default function useAppController() {
  const rootRef = useRef<HTMLDivElement>(null);
  const appStokData = useStokData();
  const pdfRef = useRef<PdfExporterHandle>(null);
  const [hydrated, setHydrated] = useState(false);
  const [themeMode, setThemeMode] = useState<"light"|"dark"|"auto">(() => {
    try {
      const stored = localStorage.getItem("urban_theme_mode");
      if (stored === "light" || stored === "dark" || stored === "auto") return stored;
    } catch { /* abaikan */ }
    return "dark";
  });
  const [dark, setDark] = useState(() => {
    try {
      const m = localStorage.getItem("urban_theme_mode") || "dark";
      if (m === "light") return false;
      if (m === "auto") {
        const h = new Date().getHours();
        return h >= 18 || h < 6;
      }
    } catch { /* abaikan */ }
    return true;
  });
  const [showChallenge, setShowChallenge] = useState(false);
  const [kualitasGambar, setKualitasGambar] = useState<ImageQuality>("Tinggi");

  // ===== MODE & EXPORT STATE =====
  const [tableMode, setTableMode] = useState<"Lama" | "Baru">("Baru");
  const [isExportingPDF, setIsExportingPDF] = useState(false);
  // Desktop macOS (beta) selalu memakai tabel (edit langsung di sel); mode Kartu untuk HP/tablet
  const platformUi = usePlatform();
  const isMobileTable = tableMode === "Baru" && !isExportingPDF && platformUi !== "mac";

  // ===== AUTH STATE =====
  const [user, setUser] = useState<any>(null);
  const { config: gameConfig } = useGameConfig(Boolean(user));
  const [authLoading, setAuthLoading] = useState(true);
  const [userRole, setUserRole] = useState<string>("admin");
  /** Super admin mematikan notifikasi HP untuk akun ini */
  const [pushDimatikanOwner, setPushDimatikanOwner] = useState(false);
  const isSuperAdminOrOwner = user?.email?.toLowerCase().trim() === "owner@gmail.com" || userRole === "super admin";
  // Notifikasi HP: perbarui token push tiap aplikasi dibuka (token FCM bisa berganti)
  useEffect(() => {
    if (!user?.email) return;
    const t = setTimeout(() => { segarkanPush(user.email); }, 5000);
    return () => clearTimeout(t);
  }, [user?.email]);
  // Indeks kesejahteraan: owner memperbarui skor karyawan sekali tiap buka aplikasi (tanpa membuka menu Pegawai).
  const isPemilik = user?.email?.toLowerCase().trim() === "owner@gmail.com";
  useEffect(() => {
    if (!isPemilik) return;
    const t = setTimeout(() => { sinkronIku().catch((e) => console.warn("[iku]", e)); }, 8000);
    return () => clearTimeout(t);
  }, [isPemilik]);

  // ===== PROFILE & BG STATE =====
  const [userProfilePic, setUserProfilePic] = useState<string | null>(null);
  const [userProfileColor, setUserProfileColor] = useState<string>("#0088FF");
  const [customBgDark, setCustomBgDark] = useState<string | null>(() => {
    try { return localStorage.getItem('custom_bg_dark'); } catch(e) { return null; }
  });
  const [customBgDarkLand, setCustomBgDarkLand] = useState<string | null>(() => {
    try { return localStorage.getItem('custom_bg_dark_land'); } catch(e) { return null; }
  });

  // ===== ASSISTANT STATE =====
  const [triggeredAssistants, setTriggeredAssistants] = useState<any[]>([]);

  useEffect(() => {
    if (user?.email && isSuperAdminOrOwner) {
      const q = query(collection(db, "owner_assistants"), where("status", "==", "aktif"));
      getDocs(q).then(snap => {
        const triggers = snap.docs.map(d => ({ id: d.id, ...d.data() })).filter((a: any) => {
          const today = new Date();
          if (a.tanggal === today.getDate()) {
            if (!a.last_triggered) return true;
            const last = new Date(a.last_triggered);
            return last.getMonth() !== today.getMonth() || last.getFullYear() !== today.getFullYear();
          }
          return false;
        });
        setTriggeredAssistants(triggers);
      }).catch(console.error);
    }
  }, [user, isSuperAdminOrOwner]);

  const handleRunAssistant = async (a: any) => {
    try {
      const expenseRef = collection(db, "owner_expenses");
      await addDoc(expenseRef, {
        nama: a.nama_pengeluaran,
        kategori: a.kategori || "Lainnya",
        harga: Number(a.nominal || 0),
        tanggal: toLocalYmd(),
        // Asisten = tagihan rutin; tandai usahanya (default Rental) agar analitik terpisah benar
        bisnis: a.bisnis === "USAHA" ? "USAHA" : "RENTAL",
        timestamp: Date.now()
      });
      await updateDoc(doc(db, "owner_assistants", a.id), {
        last_triggered: Date.now()
      });
      setTriggeredAssistants(prev => prev.filter(x => x.id !== a.id));
      alert(`Berhasil menambahkan pengeluaran: ${a.nama_pengeluaran}`);
    } catch(e: any) {
      alert("Gagal menjalankan asisten: " + e.message);
    }
  };

  const handleDismissAssistant = async (id: string) => {
    try {
      await updateDoc(doc(db, "owner_assistants", id), {
        last_triggered: Date.now()
      });
      setTriggeredAssistants(prev => prev.filter(x => x.id !== id));
    } catch(e: any) {
      console.error("Gagal melewati asisten:", e);
    }
  };

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (currentUser) => {
      setUser(currentUser);
      setAuthLoading(false);
      if (currentUser?.email) {
          const email = currentUser.email.toLowerCase().trim();
          if (email === "owner@gmail.com") {
              setActiveTab("MONITORING");
          } else {
              try {
                  const logRef = doc(db, "pegawai_logs", email);
                  await setDoc(logRef, {
                      email: email,
                      logins: arrayUnion(Date.now())
                  }, { merge: true });
              } catch(e) { console.error("Pegawai log failed", e) }
          }
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    setIsDeactivated(false);
    setUserProfileLoaded(false);
    if (user?.email) {
      const email = user.email.toLowerCase().trim();
      const profileRef = doc(db, "users", email);
      const unsub = onSnapshot(profileRef, (snap) => {
          if (snap.exists()) {
             const data = snap.data();
             if (data.status === "nonaktif" && email !== "owner@gmail.com") {
                setIsDeactivated(true);
                signOut(auth).catch(console.error);
                return;
             }
             setUserProfilePic(data.photoUrl || null);
             setPushDimatikanOwner(data.pushDimatikanOwner === true);
             if (data.role) {
                setUserRole(data.role);
             } else {
                setUserRole("admin");
             }
             if (data.customBgDark !== undefined) {
                setCustomBgDark(data.customBgDark || null);
                try { 
                  if (data.customBgDark) localStorage.setItem('custom_bg_dark', data.customBgDark);
                  else localStorage.removeItem('custom_bg_dark');
                } catch(e) {}
             }
             if (data.customBgDarkLandscape !== undefined) {
                setCustomBgDarkLand(data.customBgDarkLandscape || null);
                try {
                  if (data.customBgDarkLandscape) localStorage.setItem('custom_bg_dark_land', data.customBgDarkLandscape);
                  else localStorage.removeItem('custom_bg_dark_land');
                } catch(e) {}
             }
             if (typeof data.themeMode === "string") {
                setThemeMode(data.themeMode as any);
             } else if (typeof data.dark === "boolean") {
                setThemeMode(data.dark ? "dark" : "light");
                setDark(data.dark);
             }
             if (data.profileColor) setUserProfileColor(data.profileColor);

             if (data.kualitasGambar) setKualitasGambar(data.kualitasGambar as ImageQuality);
             if (data.tableMode) setTableMode(data.tableMode as "Lama" | "Baru");

             // Sinkronisasi seluruh preferensi akun dari Firestore `users/{email}` (lintas perangkat)
             // + auto-migrasi satu kali bila perangkat lama sudah punya nilai lokal namun belum ada di DB.
             const migrasiPref: UserPrefsPatch = {};
             if (data.gayaHeader === "klasik" || data.gayaHeader === "judul") {
               setGayaHeader(data.gayaHeader, { simpanCloud: false });
             } else if (punyaGayaHeaderLokal()) {
               migrasiPref.gayaHeader = bacaGayaHeader();
             }
             if (typeof data.betaDesktop === "boolean") {
               setBetaDesktop(data.betaDesktop, { simpanCloud: false });
             } else if (punyaBetaDesktopLokal()) {
               migrasiPref.betaDesktop = bacaBetaDesktop();
             }
             if (data.aplikasiWa === "otomatis" || data.aplikasiWa === "bisnis" || data.aplikasiWa === "biasa") {
               setAplikasiWa(data.aplikasiWa, { simpanCloud: false });
             } else if (punyaAplikasiWaLokal()) {
               migrasiPref.aplikasiWa = getAplikasiWa();
             }
             let layoutBerubah = false;
             if (typeof data.macSidebarTertutup === "boolean") {
               try { localStorage.setItem("urban.macSidebarTertutup", data.macSidebarTertutup ? "1" : "0"); layoutBerubah = true; } catch { /* */ }
             } else {
               try {
                 const v = localStorage.getItem("urban.macSidebarTertutup");
                 if (v === "0" || v === "1") migrasiPref.macSidebarTertutup = v === "1";
               } catch { /* */ }
             }
             if (typeof data.macInspectorTertutup === "boolean") {
               try { localStorage.setItem("urban.macInspectorTertutup", data.macInspectorTertutup ? "1" : "0"); layoutBerubah = true; } catch { /* */ }
             } else {
               try {
                 const v = localStorage.getItem("urban.macInspectorTertutup");
                 if (v === "0" || v === "1") migrasiPref.macInspectorTertutup = v === "1";
               } catch { /* */ }
             }
             if (layoutBerubah && typeof window !== "undefined") {
               window.dispatchEvent(new Event(EVENT_MAC_LAYOUT));
             }
             if (data.interviewMode === "DARING" || data.interviewMode === "TOKO") {
               try { localStorage.setItem("urban_rekrutmen_interview_mode", data.interviewMode); } catch { /* */ }
               if (typeof window !== "undefined") window.dispatchEvent(new Event(EVENT_INTERVIEW_MODE));
             } else {
               try {
                 const v = localStorage.getItem("urban_rekrutmen_interview_mode");
                 if (v === "DARING" || v === "TOKO") migrasiPref.interviewMode = v;
               } catch { /* */ }
             }
             if (typeof data.gameMuted === "boolean") {
               try { localStorage.setItem("game_muted", String(data.gameMuted)); } catch { /* */ }
             } else {
               try {
                 const v = localStorage.getItem("game_muted");
                 if (v === "true" || v === "false") migrasiPref.gameMuted = v === "true";
               } catch { /* */ }
             }
             if (Object.keys(migrasiPref).length > 0) {
               setDoc(profileRef, migrasiPref, { merge: true }).catch((e) => console.warn("Migrasi preferensi akun:", e));
             }

             if (data.posCatalogState) {
                setDbCatalogState(data.posCatalogState);
             } else {
                setDbCatalogState(null);
             }
             setUserProfileLoaded(true);
          } else {
             setUserProfilePic(null);
             setUserRole("admin");
             setDbCatalogState(null);
             if (email !== "owner@gmail.com") {
                setIsDeactivated(true);
                signOut(auth).catch(console.error);
             } else {
                setUserProfileLoaded(true);
             }
          }
      }, (err) => {
         console.error("Error listening to user profile:", err);
         setUserProfileLoaded(true);
      });
      return () => unsub();
    } else {
      setUserProfilePic(null);
      setUserRole("admin");
      setDbCatalogState(null);
      setUserProfileLoaded(false);
    }
  }, [user?.email]);

  // Dengarkan perubahan preferensi dari modul UI ringan (gayaHeader, betaDesktop, aplikasiWa, layout Mac, dll.) -> simpan ke Firestore
  useEffect(() => {
    const email = user?.email?.toLowerCase().trim();
    if (!email) return;
    const onPrefChange = (e: Event) => {
      const patch = (e as CustomEvent<UserPrefsPatch>).detail;
      if (!patch || typeof patch !== "object" || Object.keys(patch).length === 0) return;
      setDoc(doc(db, "users", email), patch, { merge: true }).catch((err) => console.warn("Gagal simpan preferensi:", err));
    };
    window.addEventListener(EVENT_PREF_CHANGE, onPrefChange);
    return () => window.removeEventListener(EVENT_PREF_CHANGE, onPrefChange);
  }, [user?.email]);

  // Simpan gambar ke Storage lalu simpan URL-nya (bukan base64) di dokumen users, supaya
  // koleksi users tetap ringan. Kalau upload gagal, jatuh ke cara lama (base64).
  const persistUserImage = async (kind: "avatar" | "bg" | "bg_land", dataUrl: string): Promise<string> => {
    if (!user?.email || !dataUrl || !dataUrl.startsWith("data:image/")) return dataUrl;
    try {
      const email = user.email.toLowerCase().trim();
      const r = storageRef(storage, `profile_photos/${email}/${kind}_${Date.now()}.jpg`);
      await uploadString(r, dataUrl, "data_url");
      return await getDownloadURL(r);
    } catch (e) {
      console.warn("Upload gambar profil gagal, simpan base64:", e);
      return dataUrl;
    }
  };

  const handleProfilePicChange = async (dataUrl: string) => {
    setUserProfilePic(dataUrl);
    if (user?.email) {
      const email = user.email.toLowerCase().trim();
      const photoUrl = await persistUserImage("avatar", dataUrl);
      setDoc(doc(db, "users", email), { photoUrl }, { merge: true }).catch(console.error);
    }
  };

  const handleBgDarkChange = async (dataUrl: string | null, orientasi: "tegak" | "mendatar" = "tegak") => {
    const land = orientasi === "mendatar";
    const kunciLokal = land ? 'custom_bg_dark_land' : 'custom_bg_dark';
    (land ? setCustomBgDarkLand : setCustomBgDark)(dataUrl || null);
    try {
       if (dataUrl) localStorage.setItem(kunciLokal, dataUrl);
       else localStorage.removeItem(kunciLokal);
    } catch(e) { console.error(e); }

    if (user?.email) {
      const email = user.email.toLowerCase().trim();
      persistUserImage(land ? "bg_land" : "bg", dataUrl || "").then((url) =>
        setDoc(doc(db, "users", email), { [land ? "customBgDarkLandscape" : "customBgDark"]: url || null }, { merge: true })
      ).catch(console.error);
    }
  };


  const today = getBusinessDate();
  const [tanggal, setTanggal] = useState(toLocalYmd(today));
  const [hari, setHari] = useState(() => namaHari(today));

  /** Tanggal terakhir yang dipilih OTOMATIS oleh sistem (tanggal pilihan manual admin tidak ditimpa). */
  const tanggalSistemRef = useRef(toLocalYmd(today));
  /** Form berisi input manual (absen, jam ruko, catatan, baris rincian) — bukan baris nota POS. */
  const adaInputManualRef = useRef(false);
  const editingRef = useRef<string | null>(null);
  const historyRef = useRef<any[]>([]);

  /**
   * Pindah tanggal form otomatis bila hari kerja berganti atau pembukuan tanggal ini sudah
   * disimpan (dari HP ini atau HP lain). Tidak berjalan selama ada input manual / mode edit.
   */
  const gantiTanggalOtomatis = useCallback(() => {
    if (adaInputManualRef.current || editingRef.current) return;
    const target = tanggalFormOtomatis((t) => historyRef.current.some((h) => h.tanggal === t));
    const ymd = toLocalYmd(target);
    if (ymd === tanggalSistemRef.current) return;
    tanggalSistemRef.current = ymd;
    setTanggal(ymd);
    setHari(namaHari(target));
  }, []);

  useEffect(() => {
    const interval = setInterval(gantiTanggalOtomatis, 10000);
    return () => clearInterval(interval);
  }, [gantiTanggalOtomatis]);

  // ===== TAB STATE =====
  // Tab bar utama (satu lapis). Admin: Monitoring · Pembukuan · Analitik.
  // Owner / super admin: Monitoring · Pembukuan · Stok · Analitik · Lainnya.
  const [activeTab, setActiveTab] = useState<TabUtama>("USAHA RENTAL");
  // Segmen halaman Monitoring (sama untuk semua akun; "stiker" khusus owner)
  const [adminMonitoringTab, setAdminMonitoringTab] = useState<SegmenMonitoring>("status");
  // Tab khusus owner tidak boleh tertinggal saat akun turun jadi admin
  useEffect(() => {
    if (!isSuperAdminOrOwner && (activeTab === "UPDATE STOK" || activeTab === "LAINNYA")) setActiveTab("USAHA RENTAL");
    if (!isSuperAdminOrOwner && adminMonitoringTab === "stiker") setAdminMonitoringTab("device");
  }, [isSuperAdminOrOwner, activeTab, adminMonitoringTab]);

  // Stok › Rental (desktop) → Monitoring › Kondisi alat
  useEffect(() => {
    const buka = () => {
      setActiveTab("MONITORING");
      setAdminMonitoringTab("device");
    };
    window.addEventListener("urban:buka-kondisi", buka);
    // Analitik › Rental → Pembukuan › Riwayat
    const bukaRiwayat = () => {
      (window as any).__urbanBukaRiwayat = true;
      setActiveTab("USAHA RENTAL");
    };
    window.addEventListener("urban:buka-riwayat-pembukuan", bukaRiwayat);
    return () => {
      window.removeEventListener("urban:buka-kondisi", buka);
      window.removeEventListener("urban:buka-riwayat-pembukuan", bukaRiwayat);
    };
  }, []);

  const handleOpenScan = () => {
    setActiveTab("MONITORING");
    setAdminMonitoringTab("device");
    setTimeout(() => {
      window.dispatchEvent(new CustomEvent("trigger-device-scan"));
    }, 100);
  };

  const { activeUsers, setFocusedField } = usePresence(user, activeTab, userProfileColor, isSuperAdminOrOwner);

  useEffect(() => {
    const handleFocus = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      const fieldId = target.dataset?.fieldid || (target.closest?.("[data-fieldid]") as HTMLElement | null)?.dataset?.fieldid || target.getAttribute("name");
      if (fieldId) setFocusedField(fieldId);
    };
    const handleBlur = () => setFocusedField(null);

    document.addEventListener("focusin", handleFocus);
    document.addEventListener("focusout", handleBlur);
    return () => {
      document.removeEventListener("focusin", handleFocus);
      document.removeEventListener("focusout", handleBlur);
    };
  }, [setFocusedField]);

  // ===== INPUT FIELD STATE =====
  const [absenPagi, setAbsenPagi] = useState("");
  const [absenSiang, setAbsenSiang] = useState("");
  const [shiftPegawai, _setShiftPegawai] = useState("");
  const [openSettings, setOpenSettings] = useState(false);
  // ⌘, / Ctrl+, membuka Pengaturan (standar macOS)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && !e.altKey && e.key === ",") {
        e.preventDefault();
        setOpenSettings(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const [openPOS, setOpenPOS] = useState(false);
  const [openGallery, setOpenGallery] = useState(false);
  const [hasVersionUpdate, setHasVersionUpdate] = useState(false);
  const [posUpdates, setPosUpdates] = useState<Record<string, { type: "baru" | "update harga" | "update", timestamp: string }>>({});
  const [posBaseline, setPosBaseline] = useState<SavedCatalogState | null>(null);
  const posBaselineRef = useRef<SavedCatalogState | null>(null);
  const [posBaselineLoaded, setPosBaselineLoaded] = useState(false);

  useEffect(() => {
    posBaselineRef.current = posBaseline;
  }, [posBaseline]);

  const catalogChanges = useMemo(() => {
    const activeChanges: Record<string, "baru" | "update harga" | "update"> = {};
    const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;

    Object.entries(posUpdates).forEach(([id, upd]) => {
      if (upd && upd.timestamp) {
        const time = new Date(upd.timestamp).getTime();
        if (time > sevenDaysAgo) {
          activeChanges[id] = upd.type;
        }
      }
    });
    return activeChanges;
  }, [posUpdates]);

  const hasPOSUpdate = useMemo(() => Object.keys(catalogChanges).length > 0 || hasVersionUpdate, [catalogChanges, hasVersionUpdate]);

  const openPOSRef = useRef(openPOS);
  const productsListRef = useRef<any[]>([]);
  const gamesListRef = useRef<any[]>([]);
  const [dbCatalogState, setDbCatalogState] = useState<SavedCatalogState | null>(null);
  const dbCatalogStateRef = useRef<SavedCatalogState | null>(null);
  useEffect(() => {
    dbCatalogStateRef.current = dbCatalogState;
  }, [dbCatalogState]);
  const [userProfileLoaded, setUserProfileLoaded] = useState(false);
  const [isDeactivated, setIsDeactivated] = useState(false);
  const autoStokRecoveredRef = useRef(false);
  const autoCatRecoveredRef = useRef(false);

  // Pulihkan stok jualan dari riwayat log jika dokumen data/stok.jualan di server sempat kosong
  // atau ada kategori aktif di Master Inventaris yang petanya sempat hilang.
  useEffect(() => {
    if (!user) {
      autoStokRecoveredRef.current = false;
      autoCatRecoveredRef.current = false;
      return;
    }
    if (
      !userProfileLoaded ||
      isDeactivated ||
      !isSuperAdminOrOwner ||
      !appStokData.stokLoaded ||
      !appStokData.masterLoaded
    ) {
      return;
    }
    const jualanStok = (appStokData.stokState?.jualan || {}) as Record<string, Record<string, unknown>>;
    const masterJualan = Array.isArray(appStokData.masterCategories?.jualan) ? appStokData.masterCategories.jualan : [];
    if (Object.keys(jualanStok).length === 0) {
      if (autoStokRecoveredRef.current) return;
      autoStokRecoveredRef.current = true;
      pulihkanStokJualanDariRiwayat().catch((e) => console.warn("Pemulihan otomatis stok jualan gagal:", e));
      return;
    }
    const adaKategoriHilang = masterJualan.some(
      (c) => Array.isArray(c.items) && c.items.length > 0 && Object.keys(jualanStok[c.kategori] || {}).length === 0
    );
    if (adaKategoriHilang && !autoCatRecoveredRef.current) {
      autoCatRecoveredRef.current = true;
      pulihkanKategoriStokHilangDariRiwayat(masterJualan).catch((e) =>
        console.warn("Pemulihan kategori stok hilang gagal:", e)
      );
    }
  }, [user, userProfileLoaded, isDeactivated, isSuperAdminOrOwner, appStokData.stokLoaded, appStokData.masterLoaded, appStokData.stokState, appStokData.masterCategories]);


  useEffect(() => {
    openPOSRef.current = openPOS;
  }, [openPOS]);
  const [editingId, setEditingId] = useState<string | null>(null);
  useEffect(() => { editingRef.current = editingId; }, [editingId]);

  const setShiftPegawai = useCallback((val: string) => {
    _setShiftPegawai(val);
    if (!editingId && user?.email) {
      setDoc(doc(db, "data", `shift_${user.email.toLowerCase().trim()}`), { shift: val, tanggal }, { merge: true }).catch(console.error);
    }
  }, [editingId, tanggal, user?.email]);

  // ===== REALTIME SSOT ABSENSI LISTENER =====
  const [allLogAbsensi, setAllLogAbsensi] = useState<any[]>([]);

  // Hanya ambil log beberapa hari di sekitar tanggal pembukuan aktif (bukan seluruh koleksi
  // yang terus membesar). Semua pemakai allLogAbsensi memfilter per `tanggal`.
  const logWindowStart = useMemo(() => {
    const now = new Date();
    const base = /^\d{4}-\d{2}-\d{2}$/.test(tanggal || "") ? new Date(`${tanggal}T00:00:00`) : now;
    const start = new Date(Math.min(base.getTime(), now.getTime()));
    start.setDate(start.getDate() - 3);
    return toLocalYmd(start);
  }, [tanggal]);

  useEffect(() => {
    if (!user) return;
    const q = query(
      collection(db, "log_absensi"),
      where("timestamp", ">=", new Date(`${logWindowStart}T00:00:00`).toISOString())
    );
    const unsub = onSnapshot(q, (snap) => {
      const data = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setAllLogAbsensi(data);
    }, (err) => console.error("Error fetching log_absensi:", err));
    return () => unsub();
  }, [logWindowStart, user?.uid]);

  // Sync absenPagi, absenSiang, shiftPegawai, and initial rukoBuka/Tutup with log_absensi SSOT (Identical to TabPegawai)
  useEffect(() => {
    if (!tanggal || editingId) return;

    const currentUserEmail = user?.email?.toLowerCase().trim() || "";
    // Owner / super admin / akun tes. JANGAN pakai includes("admin"): pegawai yang emailnya
    // mengandung "admin" ikut tersaring.
    const isSuperAdminOrOwner = (em: string) => {
      if (!em) return false;
      const lower = em.toLowerCase().trim();
      return lower === "owner@gmail.com"
        || lower.includes("superadmin")
        || lower.includes("fauzanazim56")
        || (lower === currentUserEmail && userRole === "super admin");
    };

    const logsForToday = allLogAbsensi.filter((l: any) => isLogForDate(l, tanggal) && l.status !== "deleted" && l.status !== "completed");

    // If no active logs exist today (e.g. fresh day or owner reset logs), reset all attendance states
    if (logsForToday.length === 0) {
      setAbsenPagi("");
      setAbsenSiang("");
      _setRukoBuka("");
      _setRukoBukaDate("");
      _setRukoTutup("");
      _setRukoTutupDate("");
      return;
    }

    // Check if there are real employee logs vs owner test logs
    const hasEmployeeLogs = logsForToday.some((l: any) => l.email && !isSuperAdminOrOwner(l.email));

    // Aggregate logs per employee (SSOT identical to TabPegawai)
    const empMap = new Map<string, { email: string; masuk?: any; pulang?: any; libur?: any; shift?: string }>();

    logsForToday.forEach((l: any) => {
      const em = l.email ? l.email.toLowerCase().trim() : "";
      if (!em) return;
      if (hasEmployeeLogs && isSuperAdminOrOwner(em)) return; // Filter out owner test logs when real employee logs exist

      if (!empMap.has(em)) {
        empMap.set(em, { email: em });
      }
      const entry = empMap.get(em)!;
      if (l.jenisAbsen === "Masuk") {
        entry.masuk = l;
        if (l.shift) entry.shift = l.shift;
      } else if (l.jenisAbsen === "Pulang") {
        entry.pulang = l;
        if (!entry.shift && l.shift) entry.shift = l.shift;
      } else if (l.jenisAbsen === "Libur") {
        entry.libur = l;
        entry.shift = "Libur";
      }
    });

    const entries = Array.from(empMap.values());

    // 1. Urutkan semua Absen Masuk hari ini secara kronologis: PALING PAGI ada di index 0
    const allMasukLogs = logsForToday
      .filter((l: any) => l.jenisAbsen === "Masuk" && l.waktu)
      .sort((a: any, b: any) => menitHariKerja(a.waktu) - menitHariKerja(b.waktu));
    const earliestMasukLog = allMasukLogs[0];

    // 2. Urutkan semua Absen Pulang hari ini secara kronologis: PALING MALAM / DINI HARI (toleransi s.d 03:00) ada di index 0
    const allPulangLogs = logsForToday
      .filter((l: any) => l.jenisAbsen === "Pulang" && l.waktu)
      .sort((a: any, b: any) => menitHariKerja(b.waktu) - menitHariKerja(a.waktu));
    const latestPulangLog = allPulangLogs[0];

    if (currentUserEmail && !isSuperAdminOrOwner(currentUserEmail)) {
      // CURRENT USER IS AN EMPLOYEE (e.g. galang@gmail.com, fauzan@gmail.com)
      if (empMap.has(currentUserEmail)) {
        // This specific employee HAS checked in today!
        const empEntry = empMap.get(currentUserEmail)!;
        setAbsenPagi(empEntry.masuk?.waktu || "");
        setAbsenSiang(empEntry.pulang?.waktu || "");
        if (empEntry.shift) {
          _setShiftPegawai(empEntry.shift);
        }
      } else {
        // This employee has NOT checked in today!
        // NEVER fall back to another employee! Keep attendance clean so they can check in.
        setAbsenPagi("");
        setAbsenSiang("");
      }
    } else {
      // CURRENT USER IS OWNER OR SUPER ADMIN (Tampilan Utama Pembukuan Harian)
      // Wajib mengambil:
      // - Absen Masuk: PALING PAGI (earliest check-in of the day)
      // - Absen Pulang: PALING MALAM / DINI HARI (latest check-out of the day s.d 03:00)
      const pagiPalingPagi = earliestMasukLog?.waktu || "";
      const siangPalingMalam = latestPulangLog?.waktu || "";
      const shiftPagi = earliestMasukLog?.shift || entries[0]?.shift || "";

      setAbsenPagi(pagiPalingPagi);
      setAbsenSiang(siangPalingMalam);
      if (shiftPagi) {
        _setShiftPegawai(shiftPagi);
      }
    }

    // Realtime auto-fill Ruko Buka (Earliest Masuk of the day store-wide)
    if (earliestMasukLog?.waktu) {
      const timePart = earliestMasukLog.waktu.split(" - ")[0]?.trim().replace(':', '.');
      if (timePart) {
        _setRukoBuka(timePart);
        _setRukoBukaDate(normalizeDateStr(tanggal));
      }
    } else {
      _setRukoBuka("");
      _setRukoBukaDate("");
    }

    // Realtime auto-fill Ruko Tutup (Latest Pulang of the day store-wide)
    if (latestPulangLog?.waktu) {
      const timePart = latestPulangLog.waktu.split(" - ")[0]?.trim().replace(':', '.');
      if (timePart) {
        _setRukoTutup(timePart);
        const datePart = latestPulangLog.waktu.split(" - ")[1]?.replace(/\//g, "-");
        _setRukoTutupDate(datePart ? normalizeDateStr(datePart) : normalizeDateStr(tanggal));
      }
    } else {
      _setRukoTutup("");
      _setRukoTutupDate("");
    }
  }, [allLogAbsensi, tanggal, user?.email, editingId, userRole]);

  useEffect(() => {
    if (!user?.email || !tanggal || editingId) return;

    const emailKey = user.email.toLowerCase().trim();
    const unsub = onSnapshot(doc(db, "data", `shift_${emailKey}`), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        if (data.tanggal === tanggal && data.shift) {
          _setShiftPegawai(data.shift);
        }
      }
    });
    return () => unsub();
  }, [user?.email, tanggal, editingId]);

  const [rukoBuka, _setRukoBuka] = useState("");
  const [rukoBukaDate, _setRukoBukaDate] = useState("");
  const [rukoTutup, _setRukoTutup] = useState("");
  const [rukoTutupDate, _setRukoTutupDate] = useState("");
  const [rukoStatusDbTanggal, _setRukoStatusDbTanggal] = useState("");
  const [catatan, setCatatan] = useState("");

  const setRukoBuka = useCallback((val: string, dateStr?: string) => {
    _setRukoBuka(val);
    const dStr = dateStr || new Date().toLocaleString("en-CA", { timeZone: "Asia/Jakarta" }).slice(0, 10);
    if (val) _setRukoBukaDate(dStr);
    if (!editingId && val) {
      const isNewDay = rukoStatusDbTanggal !== tanggal;
      const updateData: any = {
        rukoBuka: val,
        rukoBukaDate: dStr,
        tanggal
      };
      if (isNewDay) {
        updateData.rukoTutup = "";
        updateData.rukoTutupDate = "";
      }
      setDoc(doc(db, "data", "ruko_status"), updateData, { merge: true }).catch(console.error);
    }
  }, [editingId, tanggal, rukoStatusDbTanggal]);

  const setRukoTutup = useCallback((val: string, dateStr?: string) => {
    _setRukoTutup(val);
    const dStr = dateStr || new Date().toLocaleString("en-CA", { timeZone: "Asia/Jakarta" }).slice(0, 10);
    if (val) _setRukoTutupDate(dStr);
    if (!editingId && val) {
      const isNewDay = rukoStatusDbTanggal !== tanggal;
      const updateData: any = {
        rukoTutup: val,
        rukoTutupDate: dStr,
        tanggal
      };
      if (isNewDay) {
        updateData.rukoBuka = "";
        updateData.rukoBukaDate = "";
      }
      setDoc(doc(db, "data", "ruko_status"), updateData, { merge: true }).catch(console.error);
    }
  }, [editingId, tanggal, rukoStatusDbTanggal]);

  useEffect(() => {
    if (!user) return;

    const unsubUpdates = onSnapshot(doc(db, "data", "pos_updates"), (snap) => {
      if (snap.exists()) {
        const data = snap.data() || {};
        const parsedUpdates: Record<string, any> = {};
        if (data.updates) {
          Object.assign(parsedUpdates, data.updates);
        }
        Object.entries(data).forEach(([key, val]) => {
          if (key.startsWith("updates.")) {
            const id = key.substring(8);
            parsedUpdates[id] = val;
          }
        });
        setPosUpdates(parsedUpdates);
      } else {
        setPosUpdates({});
      }
    }, (err) => {
      console.error("Error listening to pos_updates:", err);
    });

    const unsubBaseline = onSnapshot(doc(db, "data", "pos_baseline"), (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        setPosBaseline({
          products: data.products || {},
          games: data.games || {}
        });
      } else {
        setPosBaseline(null);
      }
      setPosBaselineLoaded(true);
    }, (err) => {
      console.error("Error listening to pos_baseline:", err);
      setPosBaselineLoaded(true);
    });

    return () => {
      unsubUpdates();
      unsubBaseline();
    };
  }, [user]);

  const posBaselineLoadedRef = useRef(posBaselineLoaded);
  posBaselineLoadedRef.current = posBaselineLoaded;

  useEffect(() => {
    if (!user?.uid) return;

    let productsLoaded = false;
    let gamesLoaded = false;

    const triggerBaselineCheck = () => {
      if (productsLoaded && gamesLoaded && posBaselineLoadedRef.current) {
        checkCatalogBaselineAndLogUpdates(
          productsListRef.current,
          gamesListRef.current,
          posBaselineRef.current
        );
      }
    };

    const qProducts = query(collection(db, "products"));
    const unsubProducts = onSnapshot(qProducts, (snap) => {
      const currentList: any[] = [];
      snap.forEach((docSnap) => {
        currentList.push({ id: docSnap.id, ...docSnap.data() });
      });
      productsListRef.current = currentList;
      productsLoaded = true;
      triggerBaselineCheck();
    }, (err) => {
      console.error("Firestore onSnapshot error (products notification):", err);
    });

    const qGames = query(collection(listGameDb, "games"));
    const unsubGames = onSnapshot(qGames, (snap) => {
      const currentList: any[] = [];
      snap.forEach((docSnap) => {
        const data = docSnap.data();
        currentList.push({
          id: docSnap.id,
          name: data.name || "",
          price: data.price || 0,
        });
      });
      gamesListRef.current = currentList;
      gamesLoaded = true;
      triggerBaselineCheck();
    }, (err) => {
      console.error("Firestore onSnapshot error (games notification):", err);
    });

    const unsubVersion = onSnapshot(doc(db, "data", "app_version"), (snap) => {
      const clientVersion = versionData.version || "4.0.0";
      if (snap.exists()) {
        const data = snap.data();
        const dbVersion = data.version || "4.0.0";

        if (dbVersion !== clientVersion) {
          if (isVersionLower(clientVersion, dbVersion)) {
            setHasVersionUpdate(true);
          } else {
            setDoc(doc(db, "data", "app_version"), {
              version: clientVersion,
              updatedAt: serverTimestamp(),
              updatedBy: user.email || "System"
            }, { merge: true }).catch(console.error);
          }
        }
      } else {
        setDoc(doc(db, "data", "app_version"), {
          version: clientVersion,
          updatedAt: serverTimestamp(),
          updatedBy: user.email || "System"
        }, { merge: true }).catch(console.error);
      }
    }, (err) => {
      console.error("Firestore onSnapshot error (app_version notification):", err);
    });

    return () => {
      unsubProducts();
      unsubGames();
      unsubVersion();
    };
  }, [user?.uid]);

  useEffect(() => {
    if (productsListRef.current.length > 0 && gamesListRef.current.length > 0 && posBaselineLoaded) {
      checkCatalogBaselineAndLogUpdates(
        productsListRef.current,
        gamesListRef.current,
        posBaselineRef.current
      );
    }
  }, [posBaseline, posBaselineLoaded]);

  useEffect(() => {
    if (!user) return;
    const unsub = onSnapshot(doc(db, "data", "ruko_status"), (snap) => {
      if (snap.exists() && !editingId) {
        const data = snap.data();
        _setRukoStatusDbTanggal(data.tanggal || "");
        if (data.tanggal && normalizeDateStr(data.tanggal) === normalizeDateStr(tanggal)) {
           if (data.rukoBuka) {
             _setRukoBuka(data.rukoBuka.split(" - ")[0]);
             _setRukoBukaDate(data.rukoBukaDate || normalizeDateStr(tanggal));
           }
           if (data.rukoTutup) {
             _setRukoTutup(data.rukoTutup.split(" - ")[0]);
             _setRukoTutupDate(data.rukoTutupDate || normalizeDateStr(tanggal));
           }
        }
      }
    }, (err) => console.error("Error fetching ruko_status:", err));
    return () => unsub();
  }, [tanggal, editingId, user?.uid]);

  // State untuk Alert (UI Apple Style)
  const [showDuplicateDateAlert, setShowDuplicateDateAlert] = useState(false);
  const [showUnsavedAlert, setShowUnsavedAlert] = useState(false);
  const [validationAlert, setValidationAlert] = useState<{title: string, message: string} | null>(null);
  const [showSuccessAlert, setShowSuccessAlert] = useState(false);
  const [successMessage, setSuccessMessage] = useState("Data berhasil disimpan!");
  const isSavingPencatatanRef = useRef(false);

  const triggerValidationError = (status: string) => {
      let title = "Data Tidak Lengkap";
      let message = "";
      let targetId = "";

      switch(status) {
          case "mandatory_empty":
              title = "Data Belum Lengkap";
              message = "Absen Pagi, Absen Siang, Ruko Buka, dan Ruko Tutup wajib diisi sebelum export PDF.";
              targetId = "section-input";
              break;
          case "transfer_proof_empty":
              title = "Bukti Transfer Belum Diupload";
              message = "Semua transaksi pemasukan dengan metode pembayaran Transfer wajib meng-upload bukti transfer!";
              targetId = "section-rincian";
              break;
          case "transfer_proof_pengeluaran_empty":
              title = "Bukti Transfer Pengeluaran Kosong";
              message = "Pengeluaran dengan metode pembayaran Transfer wajib meng-upload bukti transfer!";
              targetId = "section-pengeluaran";
              break;
          case "payment_empty":
              title = "Data Tidak Valid";
              message = "Ada item dengan harga tapi tanpa metode bayar.";
              targetId = "section-rincian";
              break;
          case "keterangan_empty_sewa":
              message = "Nama Penyewa wajib diisi pada baris Sewa PS!";
              targetId = "section-rincian";
              break;
          case "wa_penyewa_empty":
              title = "No. WA Penyewa Kosong";
              message = "No. WA penyewa wajib diisi pada setiap baris Sewa PS — dipakai untuk mengingatkan pengembalian unit.";
              targetId = "section-rincian";
              break;
          case "wa_penyewa_invalid":
              title = "No. WA Penyewa Tidak Valid";
              message = "Periksa No. WA penyewa: gunakan nomor HP 08xx / 628xx (10–13 angka).";
              targetId = "section-rincian";
              break;
          case "setoran_ket_empty":
              message = "Keterangan Setoran wajib diisi jika ada nominal!";
              targetId = "section-setoran";
              break;
          case "setoran_tf_empty":
              message = "Status Transfer Setoran (Ya/Belum) wajib dipilih!";
              targetId = "section-setoran";
              break;
          case "pengeluaran_invalid":
              title = "Pengeluaran Tidak Valid";
              message = "Pastikan baris Pengeluaran yang diisi memiliki Keterangan, Nominal yang valid, dan Metode (CASH/TF)!";
              targetId = "section-pengeluaran";
              break;
          case "isPaid_empty":
              title = "Status Pembayaran Kosong";
              message = "Pilihan 'Sudah Bayar?' wajib diisi pada baris Sewa PS yang terisi!";
              targetId = "section-rincian";
              break;
          case "harga_sewa_empty":
              title = "Harga Sewa Kosong";
              message = "Harga Sewa atau durasinya wajib terisi/kalkulasi meskipun unit belum dibayar!";
              targetId = "section-rincian";
              break;
          case "ongkir_empty":
              title = "Ongkir Tidak Valid";
              message = "Pilihan 'Apakah Ada ongkir?' wajib diisi pada baris Sewa PS yang terisi!";
              targetId = "section-rincian";
              break;
          case "ongkir_invalid":
              title = "Ongkir Tidak Valid";
              message = "Nominal Ongkir dan Metode (Cash/TF) wajib diisi jika ada ongkir!";
              targetId = "section-rincian";
              break;
          case "diantar_oleh_empty":
              title = "Pengantar Belum Dipilih";
              message = "Kolom 'Diantar Oleh' wajib diisi pada setiap baris Sewa PS yang memiliki data!";
              targetId = "section-rincian";
              break;
          case "jam_masuk_sewa_empty":
              title = "Jam Masuk Kosong";
              message = "Jam Masuk Sewa pada tabel Pemasukan Sewa wajib diisi sebelum Export/Simpan!";
              targetId = "section-rincian";
              break;
      }

      setValidationAlert({ title, message });

      if (targetId) {
          setTimeout(() => {
              const el = document.getElementById(targetId);
              if (el) {
                  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                  el.classList.add("ring-2", "ring-negative", "ring-offset-2", "transition", "duration-500", "rounded-card");
                  setTimeout(() => {
                      el.classList.remove("ring-2", "ring-negative", "ring-offset-2");
                  }, 2500);
              }
          }, 100);
      }
  };

  const [savedSignature, setSavedSignature] = useState("");
  const isJustSavedOrLoaded = useRef(true);

  // ===== PRICE SETTINGS =====
  const [hargaHarian, setHargaHarian] = useState<Price[]>(DEFAULT_HARGA_HARIAN as Price[]);
  const [hargaJajanan, setHargaJajanan] = useState<Price[]>(DEFAULT_HARGA_JAJANAN as Price[]);
  const [hargaJasaAks, setHargaJasaAks] = useState<Price[]>(DEFAULT_HARGA_JASA_AKS as Price[]);
  const [hargaSewa, setHargaSewa] = useState<Price[]>(DEFAULT_HARGA_SEWA as Price[]);

  const [ongkirConfig, setOngkirConfig] = useState({ pegawaiPersen: 70, masukGaji: false });
  const [absenConfig, setAbsenConfig] = useState({ durasiWaktuPotongan: 15, waktuToleransi: 15, nominalDenda: 1500, dendaTidakAbsenPulang: 40000, tanggalMulaiHitung: 1 });

  const [openEditRincian, setOpenEditRincian] = useState<PriceListKey | null>(null);

  // Edit Rincian menampilkan daftar yang SAMA PERSIS dengan yang dipakai tabel.
  const getPrices = (key: PriceListKey): Price[] => {
    if (key === "harian") return hargaHarian;
    if (key === "jajanan") return hargaJajanan;
    if (key === "jasaAks") return effectiveJasaPrices(hargaJasaAks);
    return effectiveSewaPrices(hargaSewa);
  };

  // ===== Tampil / sembunyikan tabel rincian di Usaha Rental (diatur super admin) =====
  const DEFAULT_RINCIAN_VISIBILITY = { harian: true, jajanan: true, jasaAks: true, sewa: true, pengeluaran: true, setoran: true };
  type RincianKey = keyof typeof DEFAULT_RINCIAN_VISIBILITY;
  const [rincianVisibility, setRincianVisibility] = useState<Record<RincianKey, boolean>>(DEFAULT_RINCIAN_VISIBILITY);
  useEffect(() => { setTampilRincian(rincianVisibility); }, [rincianVisibility]);
  const handleUpdateRincianVisibility = async (key: RincianKey, visible: boolean) => {
    if (!isSuperAdminOrOwner) { alert("Hanya super admin yang dapat mengatur tabel rincian."); return; }
    const next = { ...rincianVisibility, [key]: visible };
    setRincianVisibility(next);
    try {
      await setDoc(doc(db, "data", "settings"), { rincianVisibility: next }, { merge: true });
    } catch (e: any) {
      setRincianVisibility(rincianVisibility);
      alert("Gagal menyimpan pengaturan tabel: " + (e?.message || e));
    }
  };

  // Harga sewa dari SUMBER TUNGGAL yang sama dengan tabel (lib/priceLists).
  const sewaPriceTable = useMemo(() => buildSewaTable(hargaSewa), [hargaSewa]);

  const getTitle = (key: PriceListKey | null) => {
    switch (key) {
      case "harian": return "Pemasukan Harian";
      case "jajanan": return "Jajanan";
      case "jasaAks": return "Pemasukan Usaha";
      case "sewa": return "Sewa PS";
      default: return "";
    }
  };

  // Write only explicit edits; snapshots and initial defaults never trigger writes.
  const priceDefaults = { hargaHarian: DEFAULT_HARGA_HARIAN, hargaJajanan: DEFAULT_HARGA_JAJANAN, hargaJasaAks: DEFAULT_HARGA_JASA_AKS, hargaSewa: DEFAULT_HARGA_SEWA };
  const priceFields = { harian: "hargaHarian", jajanan: "hargaJajanan", jasaAks: "hargaJasaAks", sewa: "hargaSewa" } as const;
  const samePriceList = (a: unknown, b: unknown) =>
    JSON.stringify(cleanPriceList(a as Price[])) === JSON.stringify(cleanPriceList(b as Price[]));
  const persistPrices = async (patch: Partial<Record<keyof typeof priceDefaults, Price[]>>, expected = { hargaHarian, hargaJajanan, hargaJasaAks, hargaSewa }) => {
    if (!user || !isSuperAdminOrOwner) {
      throw new Error("Hanya super admin yang dapat mengubah rincian harga.");
    }
    const settingsRef = doc(db, "data", "settings");
    await runTransaction(db, async transaction => {
      const snap = await transaction.get(settingsRef);
      const data = snap.data() || {};
      const current = { ...data.settings?.priceLists, ...data.priceLists };
      for (const field of Object.keys(patch) as (keyof typeof priceDefaults)[]) {
        if (!Array.isArray(patch[field])) throw new Error("Format rincian harga tidak valid.");
        // Bandingkan ISI (nama + harga), bukan teks JSON mentah: urutan key / tipe angka dari
        // Firestore bisa berbeda walau datanya sama, dulu membuat simpan selalu gagal.
        if (!samePriceList(current[field] ?? priceDefaults[field], expected[field])) {
          console.warn("[Edit Rincian] konflik", field, { server: current[field], lokal: expected[field] });
          throw new Error("Rincian berubah di perangkat lain. Salin perubahan Anda dan buka ulang Edit Rincian sebelum menyimpan.");
        }
      }
      transaction.set(settingsRef, { priceLists: patch, priceListsRevision: (Number(data.priceListsRevision) || 0) + 1 }, { merge: true });
    });
  };

  const handleSavePrices = async (key: PriceListKey, next: Price[], baseline: Price[]) => {
    const field = priceFields[key];
    const cleaned = cleanPriceList(next);
    // Label kembar membuat salah satu harga tidak pernah terpakai di tabel
    const seen = new Set<string>();
    const dupes = cleaned.filter((x) => { const k = x.label.toLowerCase(); if (seen.has(k)) return true; seen.add(k); return false; });
    if (dupes.length) throw new Error(`Ada nama item kembar: ${dupes.map((d) => d.label).join(", ")}. Hapus salah satunya.`);
    // Editor dibuka dengan daftar "efektif" (sama dengan tabel); bandingkan dengan data mentah tersimpan.
    const raw = { hargaHarian, hargaJajanan, hargaJasaAks, hargaSewa }[field];
    const effective = key === "sewa" ? effectiveSewaPrices(raw) : key === "jasaAks" ? effectiveJasaPrices(raw) : raw;
    const expectedRaw = samePriceList(baseline, effective) ? raw : baseline;
    await persistPrices({ [field]: cleaned }, { hargaHarian, hargaJajanan, hargaJasaAks, hargaSewa, [field]: expectedRaw });
    setOpenEditRincian(null);
  };

  const handleResetSpecificDefault = async (key: PriceListKey) => {
    try {
      const field = priceFields[key];
      await persistPrices({ [field]: priceDefaults[field] });
      setOpenEditRincian(null);
      setSuccessMessage(`List ${getTitle(key)} berhasil di-reset ke default!`);
      setShowSuccessAlert(true);
    } catch (error: any) { alert(error?.message || "Gagal menyimpan rincian."); }
  };

  // ===== TABLE ROWS STATE =====
  const blankHarian: RowHarian = useMemo(() => ({ jenisPS: "", jamMasuk: "", jumlahJam: "", harga: "", bayar: "" }), []);
  const blankJajanan: RowJajanan = useMemo(() => ({ jenisJajanan: "", qtyJam: "", harga: "", bayar: "" }), []);
  const blankJasaAks: RowJasaAks = useMemo(() => ({ tipe: "", ket: "", harga: "", bayar: "" }), []);
  const blankSewa: RowSewa & { _customBase?: string | number } = useMemo(() => ({ jenisPS: "", lamaSewa: "", jamMasukSewa: "", ket: "", waPenyewa: "", isPaid: "", harga: "", isOngkir: "", _ongkir: "", _bayarOngkir: "", bayar: "", _customDurasi: "", _customBase: "", diantarOleh: "", dijemputOleh: "" }), []);

  const genRowId = () =>
    (typeof crypto !== 'undefined' && crypto.randomUUID)
      ? crypto.randomUUID().slice(0, 8)
      : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

  const newBlankSewa = () => ({ ...blankSewa, _rowId: genRowId() });

  const [rowsHarian, setRowsHarian] = useState(Array.from({ length: 5 }, () => ({ ...blankHarian })));
  const [rowsJajanan, setRowsJajanan] = useState(Array.from({ length: 5 }, () => ({ ...blankJajanan })));
  const [rowsJasaAks, setRowsJasaAks] = useState(Array.from({ length: 5 }, () => ({ ...blankJasaAks })));
  const [rowsSewa, setRowsSewa] = useState<(RowSewa & { _customBase?: string | number })[]>(Array.from({ length: 5 }, () => newBlankSewa()));

  const [rowsSetoran, setRowsSetoran] = useState<any[]>([
    { ket: "", harga: "", bayar: "" }
  ]);
  const [rowsPengeluaran, setRowsPengeluaran] = useState<any[]>([
    { ket: "", harga: "", bayar: "", buktiTransfer: "" }
  ]);

  const totalHarian = useMemo(() => rowsHarian.reduce((s, r) => s + toInt(r.harga), 0), [rowsHarian]);
  const totalJajanan = useMemo(() => rowsJajanan.reduce((s, r) => s + toInt(r.harga), 0), [rowsJajanan]);
  // Rincian Pemasukan Usaha = baris manual (form) + baris jasa dari nota POS hari kerja ini (terkunci)
  const notaHariKerja = useNotaHariKerja(tanggal);
  const barisNotaJasa = notaHariKerja.baris;
  const notaBarangHari = notaHariKerja.barang;
  const salesNotaHari = notaHariKerja.sales;
  const totalNotaJasa = useMemo(() => totalBaris(barisNotaJasa), [barisNotaJasa]);
  const totalJasaAksManual = useMemo(() => rowsJasaAks.reduce((s, r) => s + toInt(r.harga), 0), [rowsJasaAks]);
  const totalJasaAks = totalJasaAksManual + totalNotaJasa.total;
  /** Baris rincian usaha yang disimpan: manual + nota POS (SSOT untuk history, PDF & laporan). */
  const rowsJasaAksLengkap = useMemo(
    () => [...rowsJasaAks.filter((r: any) => !isBarisNota(r)), ...barisNotaJasa] as RowJasaAks[],
    [rowsJasaAks, barisNotaJasa]
  );
  const totalSewa = useMemo(() => rowsSewa.reduce((s, r) => s + toInt(r.harga), 0), [rowsSewa]);

  // Kas manual (semua rincian form) — aturan tunai / transfer SSOT lib/keuangan
  const kasManual = useMemo(() => totalBaris([...rowsHarian, ...rowsJajanan, ...rowsJasaAks, ...rowsSewa]), [rowsHarian, rowsJajanan, rowsJasaAks, rowsSewa]);
  const totalCashManual = kasManual.cash;
  const totalTransferManual = kasManual.transfer;

  // Kas harian ikut jasa dari nota POS (barang jualan tidak — langsung disetor ke owner)
  const totalCash = totalCashManual + totalNotaJasa.cash;
  const totalTransfer = totalTransferManual + totalNotaJasa.transfer;

  const totalPengeluaran = useMemo(() => rowsPengeluaran.reduce((s, r) => s + toInt(r.harga), 0), [rowsPengeluaran]);
  const totalPengeluaranCash = useMemo(() => rowsPengeluaran.reduce((sum, r) => (r.bayar === "Cash" ? sum + toInt(r.harga) : sum), 0), [rowsPengeluaran]);
  const manualPengeluaranCash = useMemo(() => rowsPengeluaran.reduce((sum, r: any) => (r.bayar === "Cash" && !r._autoOngkirKey ? sum + toInt(r.harga) : sum), 0), [rowsPengeluaran]);

  useEffect(() => {
    // Ongkir bagi hasil: SEMUA uang cash disetor dulu ke owner — bagian ongkir pengantar TIDAK diambil
    // dari kas harian (owner membayarkannya ke pengantar sesudah setor / lewat gaji). Yang memotong setoran
    // hanya pengeluaran cash manual.
    const isNewPolicy = tanggal >= ONGKIR_BAGI_HASIL_SEJAK;

    let sisaKas: number;

    if (isNewPolicy) {
      sisaKas = Math.max(0, totalCash - manualPengeluaranCash);
    } else {
      const ongkirIncomeCash = rowsSewa.reduce((sum, r: any) => (bayarCash(r.bayar) ? sum + ongkirBaris(r) : sum), 0);
      const ongkirExpenseCash = rowsSewa.reduce((sum, r: any) => (r._bayarOngkir === "Cash" ? sum + ongkirPengantar(r, ongkirConfig.pegawaiPersen) : sum), 0);

      const baseIncomeCash = totalCash - ongkirIncomeCash;
      const baseExpenseCash = totalPengeluaranCash - ongkirExpenseCash;
      sisaKas = Math.max(0, baseIncomeCash - baseExpenseCash);
    }

    setRowsSetoran(prev => {
        const newRows = [...prev];
        if (newRows.length > 0) {
            if (newRows[0].harga !== sisaKas) {
                newRows[0] = { ...newRows[0], harga: sisaKas };
                return newRows;
            }
        }
        return prev;
    });
  }, [totalCash, totalPengeluaranCash, manualPengeluaranCash, rowsSewa, ongkirConfig.pegawaiPersen, ongkirConfig.masukGaji, tanggal]);

  useEffect(() => {
     const ongkirEntries: { key: string; ket: string; harga: number; bayar: string; _namaPengantar?: string; buktiSewa?: string }[] = [];

     rowsSewa.forEach((r) => {
       // Pelunasan sewa dari hari lain: ongkir pengantarnya sudah dicatat di pembukuan hari sewa
       if ((r as any)._ongkirSudahDicatat) return;
       if (ongkirBaris(r) > 0 && ((r as any).diantarOleh || (r as any).dijemputOleh)) {
         const ongkirCustomer = ongkirBaris(r);
         const rowId = (r as any)._rowId || `legacy_${(r as any).ket}_${(r as any).jamMasukSewa}`;
         const pegawaiNominal = ongkirPengantar(r, ongkirConfig.pegawaiPersen);
         const fmtOngkir = ongkirCustomer.toLocaleString("id-ID");

         // Antar & jemput beda orang -> bagian pegawai dibagi rata jadi 2 baris (total pengeluaran tetap sama)
         penerimaOngkir(r, pegawaiNominal).forEach((p) => {
           const nama = p.email.split("@")[0] || "Admin";
           ongkirEntries.push({
             key: p.peran === "jemput" ? `_autoOngkir_${rowId}_jemput` : `_autoOngkir_${rowId}`,
             ket: p.peran === "antar-jemput" ? `Ongkir (${nama}) ${fmtOngkir}` : `Ongkir ${p.peran} (${nama}) ½ dari ${fmtOngkir}`,
             harga: p.nominal,
             bayar: (r as any)._bayarOngkir || "",
             _namaPengantar: nama,
             // Ongkir & sewa sama-sama Transfer -> bukti TF penyewa di Rincian Sewa dipakai juga untuk baris ongkir
             buktiSewa: bayarTransfer((r as any).bayar) && (r as any).buktiTransfer ? String((r as any).buktiTransfer) : "",
           });
         });
       }
     });

     setRowsPengeluaran(prev => {
       const manual = prev.filter(r => !r._autoOngkirKey && r.ket !== "Ongkir ");
       const prevAuto = new Map(prev.filter(r => r._autoOngkirKey).map(r => [r._autoOngkirKey, r]));
       const result = [
         ...manual,
         ...ongkirEntries.map(e => {
           const old = prevAuto.get(e.key);
           return {
             ket: e.ket,
             harga: e.harga,
             bayar: e.bayar,
             ...(e.bayar === "Transfer" && (e.buktiSewa || old?.buktiTransfer) ? { buktiTransfer: e.buktiSewa || old.buktiTransfer } : {}),
             _autoOngkirKey: e.key,
             _namaPengantar: e._namaPengantar,
           };
         })
       ];
       if (result.length === 0) result.push({ ket: "", harga: "", bayar: "" });

       const prevStr = JSON.stringify(prev.map(r => ({ k: r.ket, h: r.harga, b: r.bayar, a: r._autoOngkirKey, bt: r.buktiTransfer || "" })));
       const nextStr = JSON.stringify(result.map(r => ({ k: r.ket, h: r.harga, b: r.bayar, a: r._autoOngkirKey, bt: (r as any).buktiTransfer || "" })));
       return prevStr === nextStr ? prev : result;
     });
  }, [rowsSewa, ongkirConfig.pegawaiPersen]);

  // Input manual di form ini. Baris nota POS TIDAK dihitung: baris itu mengikuti tanggal form,
  // jadi tidak boleh menahan form di tanggal yang pembukuannya sudah disimpan.
  const adaInputManual = useMemo(
    () => !!(absenPagi || absenSiang || rukoBuka || rukoTutup || catatan) || totalHarian > 0 || totalJajanan > 0 || totalJasaAksManual > 0 || totalSewa > 0 || totalPengeluaran > 0,
    [absenPagi, absenSiang, rukoBuka, rukoTutup, catatan, totalHarian, totalJajanan, totalJasaAksManual, totalSewa, totalPengeluaran]
  );
  /** Form punya isian / pemasukan (termasuk nota POS) — dipakai tombol Tambah Data. */
  const hasData = adaInputManual || totalNotaJasa.total > 0;

  useEffect(() => {
    adaInputManualRef.current = adaInputManual;
    // Form baru saja kosong (mis. disinkronkan sesudah HP lain menyimpan) -> cek tanggal form
    if (!adaInputManual) gantiTanggalOtomatis();
  }, [adaInputManual, gantiTanggalOtomatis]);

  const mandatoryFilled = useMemo(() => {
    if (shiftPegawai === "Libur") return !!(rukoBuka && rukoTutup);
    return !!(absenPagi && absenSiang && rukoBuka && rukoTutup);
  }, [absenPagi, absenSiang, rukoBuka, rukoTutup, shiftPegawai]);

  // ===== HISTORY & FILTER =====
  const [histTerbaru, setHistTerbaru] = useState<HistoryItem[]>([]);
  const [histFilter, setHistFilter] = useState<HistoryItem[]>([]);
  const history = useMemo(() => {
    const m = new Map<string, HistoryItem>();
    [...histFilter, ...histTerbaru].forEach((h) => m.set(h.id, h));
    return Array.from(m.values()).sort((a, b) => b.tanggal.localeCompare(a.tanggal) || b.id.localeCompare(a.id));
  }, [histTerbaru, histFilter]);

  // Riwayat berubah (mis. pembukuan tanggal form ini baru disimpan dari HP lain) -> cek tanggal form
  useEffect(() => {
    historyRef.current = history;
    // Form basi: pembukuan tanggal form ini sudah tersimpan (dari HP ini / HP lain, mis. tab yang
    // tertidur semalaman) tapi rinciannya masih tertinggal -> kosongkan supaya tidak "nyangkut".
    if (!editingRef.current && adaInputManualRef.current && history.some((h) => h.tanggal === tanggalFormRef.current)) {
      kosongkanRincianRef.current();
    }
    gantiTanggalOtomatis();
  }, [history, gantiTanggalOtomatis]);



  const [filter, setFilter] = useState("Bulan Ini"); 
  const [filterMonth, setFilterMonth] = useState(today.getMonth() + 1);
  const [rangeStart, setRangeStart] = useState("");
  const [rangeEnd, setRangeEnd] = useState("");

  // Satu aturan periode untuk pembukuan, analitik & transaksi owner (lib/keuangan)
  const filteredHistory = useMemo(() => saringPeriode(history, filter, filterMonth, rangeStart, rangeEnd), [filter, history, filterMonth, rangeStart, rangeEnd]);

  const exportData = useMemo(() => ({
    tanggal, hari, shiftPegawai, absenPagi, absenSiang, rukoBuka, rukoTutup, catatan,
    rowsHarian, rowsJajanan, rowsJasaAks: rowsJasaAksLengkap, rowsSewa,
    totalHarian, totalJajanan, totalJasaAks, totalSewa,
    totalCash, totalTransfer, totalPengeluaran, history,
    rowsSetoran, rowsPengeluaran,
    ongkirMasukGaji: Boolean(ongkirConfig?.masukGaji),
    exportedBy: user?.email ? user.email.split("@")[0] : undefined,
  }), [
    tanggal, hari, shiftPegawai, absenPagi, absenSiang, rukoBuka, rukoTutup, catatan,
    rowsHarian, rowsJajanan, rowsJasaAksLengkap, rowsSewa,
    totalHarian, totalJajanan, totalJasaAks, totalSewa,
    totalCash, totalTransfer, totalPengeluaran, history,
    rowsSetoran, rowsPengeluaran, ongkirConfig?.masukGaji, user?.email,
  ]);

  // --- DIRTY CHECK LOGIC ---
  const currentFormSignature = useMemo(() => {
    return JSON.stringify({
      tanggal, hari, catatan,
      rukoBuka, rukoTutup,
      rowsHarian, rowsJajanan, rowsJasaAks, rowsSewa,
      // Total manual saja: nota POS dibaca realtime oleh tiap HP, jangan sampai memicu tulis draft bersama
      totalHarian, totalJajanan, totalJasaAks: totalJasaAksManual, totalSewa,
      totalCash: totalCashManual, totalTransfer: totalTransferManual,
      rowsSetoran, rowsPengeluaran
    });
  }, [tanggal, hari, rukoBuka, rukoTutup, catatan, rowsHarian, rowsJajanan, rowsJasaAks, rowsSewa, totalHarian, totalJajanan, totalJasaAksManual, totalSewa, totalCashManual, totalTransferManual, rowsSetoran, rowsPengeluaran]);

  useEffect(() => {
    if (isJustSavedOrLoaded.current) {
      setSavedSignature(currentFormSignature);
      isJustSavedOrLoaded.current = false;
    }
  }, [currentFormSignature]);

  /** Kosongkan rincian & catatan form (dipakai saat pembukuan tanggal form ini sudah disimpan dari HP lain). */
  const kosongkanRincianRef = useRef<() => void>(() => {});
  kosongkanRincianRef.current = () => {
    _setRukoBuka("");
    _setRukoTutup("");
    setCatatan("");
    setRowsHarian(Array.from({ length: 5 }, () => ({ ...blankHarian })));
    setRowsJajanan(Array.from({ length: 5 }, () => ({ ...blankJajanan })));
    setRowsJasaAks(Array.from({ length: 5 }, () => ({ ...blankJasaAks })));
    setRowsSewa(Array.from({ length: 5 }, () => newBlankSewa()));
    setRowsSetoran([{ ket: "", harga: "", bayar: "" }]);
    setRowsPengeluaran([{ ket: "", harga: "", bayar: "", buktiTransfer: "" }]);
    adaInputManualRef.current = false;
    isJustSavedOrLoaded.current = true;
  };
  const tanggalFormRef = useRef(tanggal);
  tanggalFormRef.current = tanggal;
  const notifiedCarryOverDateRef = useRef("");

  // Baris sewa yang _rowId-nya sudah ada di pembukuan tersimpan = sisa form lama yang "nyangkut"
  // (mis. draft HP lain yang tertidur). Semua baris sisa → kosongkan form; sebagian → buang barisnya saja.
  // _rowId wajib unik di form (data lama bisa kembar) — kembar → baris berikutnya diberi id baru
  useEffect(() => {
    const ada = new Set<string>();
    if (!rowsSewa.some((r: any) => r._rowId && (ada.has(r._rowId) || !ada.add(r._rowId)))) return;
    setRowsSewa((prev) => {
      const lihat = new Set<string>();
      return prev.map((r: any) => {
        if (!r._rowId || !lihat.has(r._rowId)) {
          if (r._rowId) lihat.add(r._rowId);
          return r;
        }
        return { ...r, _rowId: genRowId() };
      });
    });
  }, [rowsSewa]);

  useEffect(() => {
    if (editingId) return;
    const tersimpan = new Set<string>();
    history.forEach((h: any) => (h.rowsSewa || []).forEach((r: any) => r?._rowId && tersimpan.add(r._rowId)));
    if (!tersimpan.size) return;
    const terisi = rowsSewa.filter((r: any) => r._rowId && (r.ket || r.jenisPS || toInt(r.harga) > 0));
    const sisa = terisi.filter((r: any) => tersimpan.has(r._rowId));
    if (!sisa.length) return;
    if (sisa.length === terisi.length) {
      kosongkanRincianRef.current();
      return;
    }
    setRowsSewa((prev) => {
      const res = prev.filter((r: any) => !(r._rowId && tersimpan.has(r._rowId)));
      while (res.length < 5) res.push(newBlankSewa());
      return res;
    });
  }, [history, rowsSewa, editingId]);

  /** Cek apakah dokumen draft benar-benar berisi transaksi / catatan manual (bukan form kosong). */
  const draftPunyaIsi = (d: any): boolean => {
    if (!d || typeof d !== "object") return false;
    if (String(d.catatan || "").trim()) return true;
    if (toInt(d.totalHarian) > 0 || toInt(d.totalJajanan) > 0 || toInt(d.totalJasaAks) > 0 || toInt(d.totalSewa) > 0) return true;
    const adaBaris = (arr: any, keys: string[]) =>
      Array.isArray(arr) &&
      arr.some((r: any) =>
        r &&
        keys.some((k) => {
          const v = r[k];
          return typeof v === "number" ? v > 0 : String(v ?? "").trim() !== "";
        })
      );
    return (
      adaBaris(d.rowsHarian, ["jenisPS", "jamMasuk", "jumlahJam", "harga"]) ||
      adaBaris(d.rowsJajanan, ["jenisJajanan", "qtyJam", "harga"]) ||
      adaBaris(d.rowsJasaAks, ["tipe", "ket", "harga"]) ||
      adaBaris(d.rowsSewa, ["jenisPS", "ket", "waPenyewa", "harga"]) ||
      adaBaris(d.rowsPengeluaran, ["ket", "harga"])
    );
  };

  // Sinkronkan draft bersama:
  // - Bila draft berisi tanggal kemarin yang BELUM ditutup buku (belum ada di history_pembukuan) dan
  //   form lokal masih kosong (mis. pegawai lupa tutup buku lewat pukul 06:00 WIB), tetap pulihkan
  //   tanggal & isinya agar tidak "menghilang" atau tertimpa form kosong hari baru.
  // - Bila form lokal sudah punya input untuk hari baru atau draft tanggal lama kosong/sudah tersimpan, abaikan.
  const applyRemoteDraft = useCallback((data: any): boolean => {
    // HP lain baru menyimpan pembukuan: kosongkan form ini bila masih memegang tanggal yang sama
    if (data._disimpan) {
      if (!editingId && data._disimpan === tanggalFormRef.current) kosongkanRincianRef.current();
      return false;
    }
    if (data.tanggal && historyRef.current.some(h => h.tanggal === data.tanggal)) {
      return false;
    }

    const isCarryOverKemarin =
      !editingId &&
      Boolean(data.tanggal) &&
      data.tanggal < tanggalFormRef.current &&
      !adaInputManualRef.current &&
      draftPunyaIsi(data);

    if (!editingId && data.tanggal && data.tanggal < tanggalFormRef.current && !isCarryOverKemarin) {
      return false;
    }

    if (editingId || isCarryOverKemarin) {
      if (data.tanggal !== undefined) {
        setTanggal(data.tanggal);
        tanggalFormRef.current = data.tanggal;
        if (isCarryOverKemarin) tanggalSistemRef.current = data.tanggal;
      }
      if (data.hari !== undefined && data.hari !== "") {
        setHari(data.hari);
      } else if (data.tanggal) {
        const dt = dariYmd(data.tanggal);
        if (dt) setHari(namaHari(dt));
      }
    }
    if (isCarryOverKemarin) {
      adaInputManualRef.current = true;
      if (notifiedCarryOverDateRef.current !== data.tanggal) {
        notifiedCarryOverDateRef.current = data.tanggal;
        notify(`Draft pembukuan ${data.tanggal} belum ditutup buku — dimuat kembali agar bisa langsung disimpan.`, "warning");
      }
    }
    // Catatan: shiftPegawai, absenPagi, absenSiang TIDAK disinkron via draft umum
    // melainkan SSOT murni per-pegawai via log_absensi Firestore agar shift 1 tidak menimpa shift 2.
    if (data.rukoBuka !== undefined) _setRukoBuka(data.rukoBuka ? data.rukoBuka.split(" - ")[0] : "");
    if (data.rukoTutup !== undefined) _setRukoTutup(data.rukoTutup ? data.rukoTutup.split(" - ")[0] : "");
    if (data.catatan !== undefined) setCatatan(data.catatan);

    const cleanRows = (rows: any[], min: number) => {
       if (!Array.isArray(rows)) return [];
       const res = [...rows];
       while (res.length > min) {
          const last = res[res.length - 1];
          const isTrailingEmpty = !last.harga && !last.bayar && (!last.jenisPS && !last.jenisJajanan && !last.tipe && !last.ket);
          if (isTrailingEmpty) {
             res.pop();
          } else {
             break;
          }
       }
       return res;
    };

    if (data.rowsHarian) setRowsHarian(cleanRows(data.rowsHarian, 5));
    if (data.rowsJajanan) setRowsJajanan(cleanRows(data.rowsJajanan, 5));
    if (data.rowsJasaAks) setRowsJasaAks(cleanRows(data.rowsJasaAks.filter((r: any) => !isBarisNota(r)), 5));
    if (data.rowsSewa) setRowsSewa(cleanRows(data.rowsSewa, 5));
    if (data.rowsSetoran) setRowsSetoran(cleanRows(data.rowsSetoran, 1));
    if (data.rowsPengeluaran) setRowsPengeluaran(cleanRows(data.rowsPengeluaran, 1));
    return true;
  }, [editingId]);

  useFormDraft(currentFormSignature, applyRemoteDraft, activeTab, !!editingId, Boolean(user));

  // ===== PERINGATAN "WAKTU SEWA HABIS" (halaman Usaha Rental) =====
  // Data unit dari sumber yang sama dengan Monitoring Status Unit (lib/sewa).
  // Diisolasi agar tick 15 dtk tidak memicu re-render App jika daftar unit jatuh tempo belum berubah.
  const [unverifiedRentals, setUnverifiedRentals] = useState<ReturnType<typeof daftarSewaBerjalan>>([]);
  useEffect(() => {
    if (!user?.email || activeTab !== "USAHA RENTAL") {
      setUnverifiedRentals((prev) => (prev.length === 0 ? prev : []));
      return;
    }
    const emailUser = user.email;
    const evalRentals = () => {
      const now = Date.now();
      const next = daftarSewaBerjalan({ history, rowsSewa, activeDate: tanggal, now }).filter((u) =>
        perluKonfirmasiKembali(u, emailUser, now)
      );
      setUnverifiedRentals((prev) => {
        if (prev.length !== next.length) return next;
        for (let i = 0; i < prev.length; i++) {
          const a = prev[i];
          const b = next[i];
          if (
            a.uid !== b.uid ||
            a.namaPenyewa !== b.namaPenyewa ||
            a.jenis !== b.jenis ||
            a.endMs !== b.endMs ||
            a.isDone !== b.isDone ||
            a.isVerified !== b.isVerified ||
            a.waPenyewa !== b.waPenyewa ||
            a.isPaid !== b.isPaid ||
            a.diingatkan.length !== b.diingatkan.length
          ) {
            return next;
          }
        }
        return prev;
      });
    };
    evalRentals();
    const t = window.setInterval(() => {
      if (!document.hidden) evalRentals();
    }, 15000);
    const onVis = () => {
      if (!document.hidden) evalRentals();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [history, rowsSewa, tanggal, user?.email, activeTab]);

  const [paymentVerifyPrompt, setPaymentVerifyPrompt] = useState<any>(null);
  /** Unit kembali lewat batas: tawarkan catat denda telat (baris Jenis PS "Denda" di Rincian Sewa). */
  const [dendaPrompt, setDendaPrompt] = useState<null | { nama: string; jenis: string; wa: string; menit: number; jam: number; tarif: number | null; nominal: number }>(null);

  // Lock body scroll on active modals/popups
  useBodyScrollLock(openPOS);
  useBodyScrollLock(openGallery);
  useBodyScrollLock(openSettings);
  useBodyScrollLock(showChallenge);
  useBodyScrollLock(showDuplicateDateAlert);
  useBodyScrollLock(showUnsavedAlert);
  useBodyScrollLock(!!validationAlert);
  useBodyScrollLock(showSuccessAlert);
  useBodyScrollLock(!!openEditRincian);
  useBodyScrollLock(!!paymentVerifyPrompt);

  /**
   * Ubah SATU baris sewa di dokumen history (transaksi: aman bila beberapa HP mengubah bersamaan).
   * `ubah` mengembalikan baris baru, atau null untuk menghapus baris itu.
   */
  const ubahBarisSewaHistory = async (historyId: string, target: any, ubah: (r: any) => any | null) => {
    const ref = doc(db, "history_pembukuan", historyId);
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) return;
      const rows = Array.isArray(snap.data().rowsSewa) ? [...snap.data().rowsSewa] : [];
      const idx = cariBarisSewa(rows, target);
      if (idx < 0) return;
      const baru = ubah(rows[idx]);
      if (baru === null) rows.splice(idx, 1);
      else rows[idx] = baru;
      tx.update(ref, { rowsSewa: rows });
    });
  };

  const handleVerifyReturn = async (item: any) => {
      if (item.isPaid === "TIDAK" && !item._skipPaymentCheck) {
         setPaymentVerifyPrompt(item);
         return;
      }

      // Lewat batas kembali: tawarkan catat denda, kecuali admin menyatakan unit kembali tepat waktu
      // (pernyataan itu dicatat di baris sewa atas nama admin, supaya owner bisa menelusuri).
      let tanda: Record<string, any> = { _verifiedReturn: true };
      // Penjemput unit (dipilih di konfirmasi "Sudah kembali") -> bagian ongkir pegawai dibagi dengan pengantar
      if (item && typeof item === "object" && typeof item._dijemputOleh === "string") tanda.dijemputOleh = item._dijemputOleh;
      if (item && typeof item === "object" && Number(item.endMs) > 0) {
          const d = hitungDendaTelat(item.jenis, Number(item.endMs), Date.now());
          if (d.menit > 0 && item._tanpaDenda) {
              tanda = { ...tanda, _kembaliTepatWaktu: { ts: Date.now(), oleh: user?.email || auth.currentUser?.email || "admin", lewatMenit: d.menit } };
          } else if (d.menit > 0) {
              setDendaPrompt({ nama: item.namaPenyewa || "", jenis: item.jenis || "", wa: item.waPenyewa || "", ...d });
          }
      }

      if (typeof item === "number") {
          const sourceIdx = item;
          setRowsSewa((prev) => {
             const newRows = [...prev];
             if (newRows[sourceIdx]) {
                 newRows[sourceIdx] = { ...newRows[sourceIdx], ...tanda } as any;
             }
             return newRows;
          });
          return;
      }

      if (item.isLive && typeof item.sourceIdx === "number") {
          setRowsSewa((prev) => {
             const newRows = [...prev];
             if (newRows[item.sourceIdx]) {
                 newRows[item.sourceIdx] = { ...newRows[item.sourceIdx], ...tanda } as any;
             }
             return newRows;
          });
      }

      if (item.historyId) {
          await ubahBarisSewaHistory(item.historyId, item._rawRow, (r) => ({ ...r, ...tanda }))
            .catch((e) => console.error("Gagal verifikasi dari history:", e));
      }
  };

  /** Catat "sudah diingatkan via WA" pada baris sewa (form aktif atau history). */
  const handleCatatPengingat = async (item: { isLive?: boolean; sourceIdx?: number; historyId?: string; _rawRow?: any }) => {
    const log: CatatanPengingat = { ts: Date.now(), oleh: user?.email || auth.currentUser?.email || "admin" };
    const tambah = (r: any) => ({ ...r, _diingatkan: [...((r && r._diingatkan) || []), log].slice(-5) });
    if (item.isLive && typeof item.sourceIdx === "number") {
      setRowsSewa((prev) => prev.map((r, i) => (i === item.sourceIdx ? (tambah(r) as any) : r)));
      return;
    }
    if (!item.historyId) return;
    await ubahBarisSewaHistory(item.historyId, item._rawRow, tambah).catch((e) => console.error("Gagal mencatat pengingat:", e));
  };

  useEffect(() => {
    setCatatan((prev) => {
      const current = prev || "";
      const removeRegex = /.*?,\s*belum bayar\s*\([^)]*\),\s*sewa\s*.*?(?:\n|$)/gi;
      const hadAutoBlock = removeRegex.test(current);
      const unpaids = rowsSewa.filter((r) => r.isPaid === "TIDAK" && r.ket && r.jenisPS);
      if (!hadAutoBlock && unpaids.length === 0) return prev;

      const preClean = current.replace(removeRegex, "").replace(/\n{3,}/g, "\n\n").trim();
      let next = preClean;
      if (unpaids.length > 0) {
        const block = unpaids
          .map((r) => `${r.ket}, belum bayar (${rupiah(tagihanBelumBayar(r, sewaPriceTable))}), sewa ${r.jenisPS}`)
          .join("\n");
        next = preClean ? `${preClean}\n\n${block}` : block;
      }
      return next === current ? prev : next;
    });
  }, [rowsSewa, sewaPriceTable]);

  const validateTransactions = () => {
    const allLists = [ ...rowsHarian, ...rowsJajanan, ...rowsJasaAks, ...rowsSewa ] as any[];
    for (const r of allLists) {
      const price = toInt(r.harga);
      if (price > 0 && !bayarCash(r.bayar) && !bayarTransfer(r.bayar)) return "payment_empty";
    }

    for (const r of allLists) {
      const price = toInt(r.harga);
      if (price > 0 && bayarTransfer(r.bayar) && !r.buktiTransfer) {
        return "transfer_proof_empty";
      }
    }

    for (const r of rowsSewa) {
      const isFilled = r.ket || r.jenisPS || r.lamaSewa || r.jamMasukSewa || toInt(r.harga) > 0 || r.isPaid === "TIDAK";
      if (!isFilled) continue;

      if (r.jenisPS === "Hanya Ongkir") {
        const ong = toInt(r._ongkir);
        if (ong <= 0 || !r._bayarOngkir) return "ongkir_invalid";
        if (!(r as any).diantarOleh) return "diantar_oleh_empty";
        continue;
      }

      if (!r.isPaid) return "isPaid_empty";

      // Belum dibayar: kolom harga 0, jadi cek harga dasarnya (tabel Edit Rincian / isi sendiri)
      const basePrice = r.isPaid === "TIDAK" ? hargaDasarSewa(r, sewaPriceTable) : toInt(r.harga) + dpBookingBaris(r);

      if (basePrice <= 0) return "harga_sewa_empty";

      if (!r.isOngkir) return "ongkir_empty";
      if (r.isOngkir === "YA" && r.isPaid !== "TIDAK") {
          const ong = toInt(r._ongkir);
          if (ong <= 0 || !r._bayarOngkir) return "ongkir_invalid";
      }
      if (!r.jamMasukSewa) return "jam_masuk_sewa_empty";
      if (!(r as any).ket) return "keterangan_empty_sewa";
      // No. WA penyewa wajib untuk sewa unit (pengingat pengembalian)
      if (wajibWaPenyewa(r, tanggal)) {
        if (!waBaris(r)) return "wa_penyewa_empty";
        if (!waValid(waBaris(r))) return "wa_penyewa_invalid";
      }
      if (r.isOngkir !== "TIDAK" && !(r as any).diantarOleh) return "diantar_oleh_empty";
    }

    for (const r of rowsSetoran) {
      const nominal = toInt(r.harga);
      if (nominal > 0) {
        if (!r.ket) return "setoran_ket_empty";
        if (!r.bayar) return "setoran_tf_empty";
      }
    }

    for (const r of rowsPengeluaran) {
      const nominal = toInt(r.harga);
      const hasInput = (r.ket && r.ket.trim() !== "") || nominal > 0;
      if (hasInput && (!r.ket || !r.bayar || nominal <= 0)) return "pengeluaran_invalid";
      if (hasInput && r.bayar === "Transfer" && !r.buktiTransfer) {
        return "transfer_proof_pengeluaran_empty";
      }
    }

    return "ok";
  };

  const handleShareCheck = () => {
    if (!mandatoryFilled) {
      triggerValidationError("mandatory_empty");
      return;
    }

    const valStatus = validateTransactions();
    if (valStatus !== "ok") {
      triggerValidationError(valStatus);
      return;
    }

    // Langsung export PDF tanpa detour cek stok (stok sudah menyatu di salin laporan)
    pdfRef.current?.share();
  };

  const logActivity = (action: "CREATE" | "UPDATE" | "DELETE", targetDate: string, targetDay: string, recordData: any) =>
    catatLogPembukuan(action, targetDate, targetDay, recordData, user?.email);

  const addPencatatan = async () => {
    if (!tanggal || isSavingPencatatanRef.current) return;
    const isDuplicate = history.some((item) => item.tanggal === tanggal);
    if (isDuplicate) {
      setShowDuplicateDateAlert(true);
      return;
    }

    const valStatus = validateTransactions();
    if (valStatus !== "ok") {
      triggerValidationError(valStatus);
      return;
    }

    isSavingPencatatanRef.current = true;
    try {
      const uniqueId = (typeof crypto !== 'undefined' && crypto.randomUUID)
        ? crypto.randomUUID()
        : Date.now().toString() + Math.random().toString(36).slice(2);

      // Pastikan histori pembukuan harian menyimpan data yang valid & SSOT:
      // - Absen Masuk PALING PAGI
      // - Absen Pulang PALING MALAM / DINI HARI (toleransi s.d 03:00)
      const logsForToday = allLogAbsensi.filter((l: any) => isLogForDate(l, tanggal) && l.status !== "deleted");
      const sortedMasuk = logsForToday
        .filter((l: any) => l.jenisAbsen === "Masuk" && l.waktu)
        .sort((a: any, b: any) => menitHariKerja(a.waktu) - menitHariKerja(b.waktu));
      const sortedPulang = logsForToday
        .filter((l: any) => l.jenisAbsen === "Pulang" && l.waktu)
        .sort((a: any, b: any) => menitHariKerja(b.waktu) - menitHariKerja(a.waktu));

      const finalAbsenPagi = sortedMasuk[0]?.waktu || absenPagi;
      const finalAbsenSiang = sortedPulang[0]?.waktu || absenSiang;
      const finalRukoBuka = sortedMasuk[0]?.waktu ? sortedMasuk[0].waktu.split(" - ")[0]?.trim().replace(':', '.') : rukoBuka;
      const finalRukoTutup = sortedPulang[0]?.waktu ? sortedPulang[0].waktu.split(" - ")[0]?.trim().replace(':', '.') : rukoTutup;
      const finalShift = sortedMasuk[0]?.shift || shiftPegawai;

      const newItem = {
        id: uniqueId,
        tanggal, hari,
        absenPagi: finalAbsenPagi,
        absenSiang: finalAbsenSiang,
        shiftPegawai: finalShift,
        rukoBuka: finalRukoBuka,
        rukoTutup: finalRukoTutup,
        catatan,
        totalHarian, totalJajanan, totalJasaAks, totalSewa, totalCash, totalTransfer,
        rowsHarian: JSON.parse(JSON.stringify(rowsHarian)),
        rowsJajanan: JSON.parse(JSON.stringify(rowsJajanan)),
        rowsJasaAks: JSON.parse(JSON.stringify(rowsJasaAksLengkap)),
        rowsSewa: JSON.parse(JSON.stringify(rowsSewa.map((row) => siapkanOngkirSimpan(row, tanggal, ongkirConfig)))),
        rowsSetoran: JSON.parse(JSON.stringify(rowsSetoran)),
        rowsPengeluaran: JSON.parse(JSON.stringify(rowsPengeluaran)),
      };

      // Tunggu sampai dokumen benar-benar tersimpan sebelum mengosongkan form
      await setDoc(doc(db, "history_pembukuan", newItem.id), newItem);
      sinkronNotaKePembukuan(newItem.tanggal).catch(console.error);
      logActivity("CREATE", tanggal, hari, newItem);

      if (!editingId && shiftPegawai !== "Libur" && user?.email) {
        if (!absenPagi || !absenSiang || !shiftPegawai) {
          const dendaAmount = absenConfig?.dendaTidakAbsenPulang ?? 40000;
          if (dendaAmount > 0) {
            try {
              const docRef = doc(db, "gaji_pegawai", user.email.toLowerCase().trim());

              const idempKey = `dendaBolos_${tanggal}_${user.email}`;
              const newDenda = {
                id: Date.now().toString() + Math.random().toString(36).substring(2, 6),
                nominal: dendaAmount,
                ket: `[Auto-Sistem] Tidak Full Absen (Bolos/Lupa) pada ${tanggal}`,
                photoUrl: "",
                dateStr: new Date().toISOString(),
                _isAutoSistem: true,
                _idempKey: idempKey
              };
              let empCutoff = 1;
              try {
                const userSnap = await getDoc(doc(db, "users", user.email));
                if (userSnap.exists() && typeof userSnap.data()?.tanggalMulaiHitung === "number") {
                  empCutoff = userSnap.data().tanggalMulaiHitung;
                }
              } catch (e) {
                console.warn("Gagal mengambil cutoff user:", e);
              }

              const cycle = getAbsenCycleInfo(tanggal || toLocalYmd(), empCutoff);
              const currentBulanTahun = normalizeBulanTahun(cycle.bulanTahun);

              await runSalaryTransaction(db, async transaction => {
                const docSnap = await transaction.get(docRef);
                let basePokok = 0;
                if (docSnap.exists()) {
                  const data = docSnap.data();
                  let records = Array.isArray(data.records) ? data.records : [];

                  const alreadyInjected = records.some((r: any) =>
                    r.gajiPengurangan?.some((pg: any) => pg._idempKey === idempKey)
                  );

                  if (!alreadyInjected) {
                    for (const r of records) {
                      const v = Number(r.gajiPokok) || 0;
                      if (v > 0) { basePokok = v; break; }
                    }
                    if (basePokok === 0) basePokok = Number(data.gajiPokok) || 1500000;

                    const monthIndex = records.findIndex((r: any) => normalizeBulanTahun(r.bulanTahun) === currentBulanTahun);
                    if (monthIndex >= 0) {
                      const currentMonth = records[monthIndex];
                      const gajiPengurangan = Array.isArray(currentMonth.gajiPengurangan) ? currentMonth.gajiPengurangan : [];
                      records[monthIndex] = currentMonth.tutupBuku ? currentMonth : { ...currentMonth, gajiPengurangan: [...gajiPengurangan, newDenda] };
                    } else {
                      records = [{ id: `rec-${Date.now()}`, bulanTahun: currentBulanTahun, gajiPokok: basePokok, gajiTambahan: [], gajiPengurangan: [newDenda], isAutoGenerated: true }, ...records];
                    }
                    transaction.set(docRef, { salaryRevision: (Number(docSnap.data()?.salaryRevision) || 0) + 1, records, gajiPokok: basePokok, lastUpdated: new Date().toISOString() }, { merge: true });
                  }
                } else {
                  basePokok = 1500000;
                  const newMonth = { id: `rec-${Date.now()}`, bulanTahun: currentBulanTahun, gajiPokok: basePokok, gajiTambahan: [], gajiPengurangan: [newDenda], isAutoGenerated: true };
                  transaction.set(docRef, { salaryRevision: 1, records: [newMonth], gajiPokok: basePokok, lastUpdated: new Date().toISOString() }, { merge: true });
                }
              });

            } catch (err) {
              console.error("Gagal menerapkan denda bolos/lupa absen:", err);
            }
          }
        }
      }

      if (editingId) setEditingId(null);

      _setRukoBuka("");
      _setRukoBukaDate("");
      _setRukoTutup("");
      _setRukoTutupDate("");
      setAbsenPagi("");
      setAbsenSiang("");
      _setShiftPegawai("");
      setCatatan("");
      setRowsHarian(Array.from({ length: 5 }, () => ({ ...blankHarian })));
      setRowsJajanan(Array.from({ length: 5 }, () => ({ ...blankJajanan })));
      setRowsJasaAks(Array.from({ length: 5 }, () => ({ ...blankJasaAks })));
      setRowsSewa(Array.from({ length: 5 }, () => newBlankSewa()));
      setRowsSetoran([{ ket: "", harga: "", bayar: "" }]);
      setRowsPengeluaran([{ ket: "", harga: "", bayar: "", buktiTransfer: "" }]);

      // Tandai baru disimpan agar efek savedSignature menyelaraskan ke form kosong yang baru
      isJustSavedOrLoaded.current = true;
      adaInputManualRef.current = false;

      allLogAbsensi.filter((l: any) => isLogForDate(l, tanggal) && l.status !== "deleted").forEach((l: any) => {
        if (l.id) {
          updateDoc(doc(db, "log_absensi", l.id), { status: "completed" }).catch(console.error);
        }
      });
      const realNow = getWibDate();
      tanggalSistemRef.current = toLocalYmd(realNow);
      setTanggal(toLocalYmd(realNow));
      setHari(namaHari(realNow));

      // Penanda "tanggal ini sudah disimpan" — HP lain yang masih memegang form tanggal ini ikut dikosongkan
      setDoc(doc(db, "data", "draft"), { _disimpan: tanggal, _waktu: Date.now() }).catch(console.error);
      setDoc(doc(db, "data", "ruko_status"), { rukoBuka: "", rukoBukaDate: "", rukoTutup: "", rukoTutupDate: "", tanggal: "" }, { merge: false }).catch(console.error);
      if (user?.email) {
        setDoc(doc(db, "data", `shift_${user.email.toLowerCase().trim()}`), { shift: "", tanggal: "" }, { merge: false }).catch(console.error);
      }

      setSuccessMessage("Data pembukuan berhasil disimpan!");
      setShowSuccessAlert(true);
    } catch (err: any) {
      console.error("Gagal menyimpan pembukuan:", err);
      notify(`Gagal menyimpan pembukuan: ${err?.message || "Periksa koneksi internet Anda."}`, "negative");
    } finally {
      isSavingPencatatanRef.current = false;
    }
  };

  const updatePencatatan = async () => {
    if (!editingId) return;

    const valStatus = validateTransactions();
    if (valStatus !== "ok") {
        triggerValidationError(valStatus);
        return;
    }

    if (!(await konfirmasi("Simpan perubahan?", { ya: "Simpan" }))) return;
    const updatedData = {
        tanggal, hari, absenPagi, absenSiang, shiftPegawai, rukoBuka, rukoTutup, catatan,
        totalHarian, totalJajanan, totalJasaAks, totalSewa, totalCash, totalTransfer,
        rowsHarian: JSON.parse(JSON.stringify(rowsHarian)),
        rowsJajanan: JSON.parse(JSON.stringify(rowsJajanan)),
        rowsJasaAks: JSON.parse(JSON.stringify(rowsJasaAksLengkap)),
        rowsSewa: JSON.parse(JSON.stringify(rowsSewa.map((row) => siapkanOngkirSimpan(row, tanggal, ongkirConfig)))),
        rowsSetoran: JSON.parse(JSON.stringify(rowsSetoran)),
        rowsPengeluaran: JSON.parse(JSON.stringify(rowsPengeluaran)),
    };

    if (!isSuperAdminOrOwner) {
      const requestId = Date.now().toString() + Math.random().toString(36).substring(2, 6);
      const originalData = history.find(h => h.id === editingId) || null;

      const requestDoc = {
        id: requestId,
        historyId: editingId,
        tanggal,
        hari,
        requestedBy: user?.email || "unknown",
        requestedAt: new Date().toISOString(),
        status: "pending",
        originalData: originalData ? JSON.parse(JSON.stringify(originalData)) : null,
        proposedData: updatedData
      };

      try {
        await setDoc(doc(db, "edit_requests", requestId), requestDoc);
        setSavedSignature(currentFormSignature);
        isJustSavedOrLoaded.current = false;
        setEditingId(null);
        setSuccessMessage("Request edit telah dikirim, menunggu persetujuan owner.");
        setShowSuccessAlert(true);
        setTimeout(() => window.location.reload(), 2000);
      } catch (err: any) {
        console.error("Gagal mengirim request edit:", err);
        notify(`Gagal mengirim request edit ke server: ${err?.message || "Periksa koneksi."}`, "negative");
      }
      return;
    }

    try {
      await setDoc(doc(db, "history_pembukuan", editingId), updatedData, { merge: true });
      sinkronNotaKePembukuan(updatedData.tanggal).catch(console.error);
      logActivity("UPDATE", tanggal, hari, updatedData);

      setSavedSignature(currentFormSignature);
      isJustSavedOrLoaded.current = false;

      setSuccessMessage("Perubahan berhasil disimpan! Mengembalikan form...");
      setShowSuccessAlert(true);

      setTimeout(() => window.location.reload(), 1500);
    } catch (err: any) {
      console.error("Gagal memperbarui pembukuan:", err);
      notify(`Gagal menyimpan perubahan: ${err?.message || "Periksa koneksi."}`, "negative");
    }
  };

  const editHistoryItemRef = useRef<(id: string) => void>(() => {});
  editHistoryItemRef.current = (id: string) => {
    const item = history.find((x) => x.id === id) as any;
    if (!item) return;
    setEditingId(id);
    setTanggal(item.tanggal); setHari(item.hari);
    setAbsenPagi(item.absenPagi || ""); setAbsenSiang(item.absenSiang || "");
    setShiftPegawai(item.shiftPegawai || "");
    _setRukoBuka(item.rukoBuka ? item.rukoBuka.split(" - ")[0] : ""); _setRukoTutup(item.rukoTutup ? item.rukoTutup.split(" - ")[0] : "");
    setCatatan(item.catatan || "");
    setRowsHarian(item.rowsHarian || Array.from({ length: 5 }, () => ({ ...blankHarian })));
    setRowsJajanan(item.rowsJajanan || Array.from({ length: 5 }, () => ({ ...blankJajanan })));
    // Baris nota POS tidak diedit di form: dibaca ulang realtime dari pos_transaksi
    const jasaManual = (item.rowsJasaAks || []).filter((r: any) => !isBarisNota(r));
    setRowsJasaAks(jasaManual.length ? jasaManual : Array.from({ length: 5 }, () => ({ ...blankJasaAks })));
    setRowsSewa(item.rowsSewa || Array.from({ length: 5 }, () => newBlankSewa()));

    const setoranData = (item.rowsSetoran || [{ ket: "", harga: "", bayar: "" }]).map((r: any) => ({
       ket: r.ket || "",
       harga: r.harga ?? r.nominal ?? "",
       bayar: r.bayar ?? (r.isTransfer === "Ya" ? "Transfer" : r.isTransfer === "Belum" ? "" : r.jenis === "cash" ? "Cash" : r.jenis === "transfer" ? "Transfer" : "")
    }));
    setRowsSetoran(setoranData);

    const pengeluaranData = (item.rowsPengeluaran || [{ ket: "", harga: "", bayar: "", buktiTransfer: "" }]).map((r: any) => ({
       ket: r.ket || "",
       harga: r.harga ?? r.nominal ?? "",
       bayar: r.bayar ?? (r.jenis === "cash" ? "Cash" : r.jenis === "transfer" ? "Transfer" : ""),
       buktiTransfer: r.buktiTransfer || "",
       ...(r._autoOngkirKey ? { _autoOngkirKey: r._autoOngkirKey } : {})
    }));
    setRowsPengeluaran(pengeluaranData);

    isJustSavedOrLoaded.current = true;

    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const editHistoryItem = useCallback((id: string) => editHistoryItemRef.current(id), []);

  const deleteHistoryItemRef = useRef<(id: string) => Promise<void>>(async () => {});
  deleteHistoryItemRef.current = async (id: string) => {
    const itemToDelete = history.find((h) => h.id === id);
    try {
      await deleteDoc(doc(db, "history_pembukuan", id));
    } catch (e: any) {
      console.error("Hapus pembukuan gagal:", e);
      alert(e?.code === "permission-denied" ? "Hanya owner / super admin yang dapat menghapus pembukuan." : `Gagal menghapus pembukuan: ${e?.message || e}`);
      return;
    }
    if (itemToDelete) {
      logActivity("DELETE", itemToDelete.tanggal, itemToDelete.hari, itemToDelete);
    }
    if (id === editingId) {
      setTimeout(() => window.location.reload(), 500);
    }
  };
  const deleteHistoryItem = useCallback((id: string) => deleteHistoryItemRef.current(id), []);

  // THEME EFFECT
  useEffect(() => {
    try { localStorage.setItem("urban_theme_mode", themeMode); } catch { /* abaikan */ }
    if (themeMode === "light") {
      setDark(false);
    } else if (themeMode === "dark") {
      setDark(true);
    } else {
      const checkAuto = () => {
        const h = new Date().getHours();
        setDark(h >= 18 || h < 6);
      };
      checkAuto();
      const interval = setInterval(checkAuto, 60000);
      return () => clearInterval(interval);
    }
  }, [themeMode]);

  useEffect(() => {
    const root = document.documentElement;
    dark ? root.classList.add("dark") : root.classList.remove("dark");
    let meta = document.querySelector('meta[name="color-scheme"]');
    if (!meta) {
      meta = document.createElement("meta");
      meta.setAttribute("name", "color-scheme");
      document.head.appendChild(meta);
    }
    meta.setAttribute("content", dark ? "dark" : "light");
    let tc = document.querySelector('meta[name="theme-color"]');
    if (!tc) {
      tc = document.createElement("meta");
      tc.setAttribute("name", "theme-color");
      document.head.appendChild(tc);
    }
    tc.setAttribute("content", dark ? "#000000" : "#F2F2F7");
  }, [dark]);

  // HYDRATION & FIREBASE REALTIME SYNC
  useEffect(() => {
    if (!user) return;
    const settingsRef = doc(db, "data", "settings");
    const unsubSettings = onSnapshot(settingsRef, (snap) => {
      if (snap.exists()) {
        const data = snap.data();
        const pl = { ...data.settings?.priceLists, ...data.priceLists };
        if (pl) {
           if (Array.isArray(pl.hargaHarian)) setHargaHarian(pl.hargaHarian);
           if (Array.isArray(pl.hargaJajanan)) setHargaJajanan(pl.hargaJajanan);
           if (Array.isArray(pl.hargaJasaAks)) setHargaJasaAks(pl.hargaJasaAks);
           if (Array.isArray(pl.hargaSewa)) setHargaSewa(pl.hargaSewa);
        }
        if (data.ongkirConfig) {
           setOngkirConfig({
             pegawaiPersen: typeof data.ongkirConfig.pegawaiPersen === "number" ? data.ongkirConfig.pegawaiPersen : 70,
             masukGaji: Boolean(data.ongkirConfig.masukGaji)
           });
        }
        if (data.absenConfig) {
           setAbsenConfig(data.absenConfig);
        }
        setRincianVisibility({ ...DEFAULT_RINCIAN_VISIBILITY, ...(data.rincianVisibility || {}) });
      }
    }, (err) => console.error(err));

    return () => { unsubSettings(); };
  }, [user?.uid]);

  // Riwayat pembukuan = 62 hari terakhir (SELALU: cek tanggal ganda saat simpan, monitoring sewa,
  // laporan bulan berjalan, saran No. WA) + periode filter bila lebih lama (riwayat & analitik).
  useEffect(() => {
    if (!user) return;
    const awal = new Date();
    awal.setDate(awal.getDate() - 62);
    return onSnapshot(
      query(collection(db, "history_pembukuan"), where("tanggal", ">=", toLocalYmd(awal)), orderBy("tanggal", "desc")),
      (snap) => { setHistTerbaru(bacaDokHistory(snap)); setHydrated(true); },
      (err) => console.error("history_pembukuan:", err)
    );
  }, [user?.uid]);
  useEffect(() => {
    if (!user) return;
    const p = periodRange(filter, filterMonth, rangeStart, rangeEnd);
    const base = collection(db, "history_pembukuan");
    let q;
    if (filter === "Semua Bulan") q = query(base, orderBy("tanggal", "desc"));
    else if (filter === "Pilih Bulan" || (filter === "Rentang" && p.dari)) q = query(base, where("tanggal", ">=", p.dari), where("tanggal", "<=", p.sampai), orderBy("tanggal", "desc"));
    if (!q) { setHistFilter([]); return; }
    return onSnapshot(q, (snap) => setHistFilter(bacaDokHistory(snap)), (err) => console.error("history_pembukuan (filter):", err));
  }, [user?.uid, filter, filterMonth, rangeStart, rangeEnd]);

  // ===== BACKUP / RESTORE =====
  const restoreInputRef = useRef<HTMLInputElement>(null);

  // Backup berisi SELURUH pembukuan (bukan hanya yang sedang tampil di filter)
  const isiBackup = async () => ({
    build: "v3.0 Alpha",
    savedAt: new Date().toISOString(),
    settings: { dark, kualitasGambar, priceLists: { hargaHarian, hargaJajanan, hargaJasaAks, hargaSewa } },
    data: { history: await ambilSemuaHistory() },
  });

  const doBackup = async () => {
    let payload;
    try { payload = await isiBackup(); }
    catch (e: any) { alert("Gagal membaca data untuk backup: " + (e?.message || e)); return; }
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `URBAN_Backup_${tanggal}.json`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  const onPickRestoreFile = async (file: File | null) => {
    if (!file) return;
    try {
      const txt = await file.text();
      const json = JSON.parse(txt);
      setDark(json?.settings?.dark ?? dark);
      setKualitasGambar(json?.settings?.kualitasGambar ?? kualitasGambar);
      const restoredHistory = json?.data?.history ?? [];

      restoredHistory.forEach((h: any) => {
        if (h && h.id) {
          setDoc(doc(db, "history_pembukuan", h.id), h);
        }
      });

      const pl = json?.settings?.priceLists;
      if (pl) {
        const patch: Partial<Record<keyof typeof priceDefaults, Price[]>> = {};
        for (const field of Object.keys(priceDefaults) as (keyof typeof priceDefaults)[]) {
          if (pl[field] !== undefined) patch[field] = pl[field];
        }
        await persistPrices(patch);
      }
      setSuccessMessage("Restore data berhasil!");
      setShowSuccessAlert(true);
    } catch (e: any) { alert(e?.message || "File restore invalid / corrupt ❌"); }
    finally { if (restoreInputRef.current) restoreInputRef.current.value = ""; }
  };

  const handleBackupDrive = async () => {
    try {
      await uploadBackupToDrive(JSON.stringify(await isiBackup(), null, 2));
      alert("Berhasil dicadangkan ke Google Drive!");
    } catch (e: any) {
      alert(e.message || "Gagal backup ke Google Drive");
    }
  };

  const handleRestoreDrive = async () => {
    try {
      const txt = await downloadBackupFromDrive();
      const json = JSON.parse(txt);

      setDark(json?.settings?.dark ?? dark);
      setKualitasGambar(json?.settings?.kualitasGambar ?? kualitasGambar);
      const restoredHistory = json?.data?.history ?? [];

      restoredHistory.forEach((h: any) => {
        if (h && h.id) {
          setDoc(doc(db, "history_pembukuan", h.id), h);
        }
      });

      const pl = json?.settings?.priceLists;
      if (pl) {
        const patch: Partial<Record<keyof typeof priceDefaults, Price[]>> = {};
        for (const field of Object.keys(priceDefaults) as (keyof typeof priceDefaults)[]) {
          if (pl[field] !== undefined) patch[field] = pl[field];
        }
        await persistPrices(patch);
      }
      setSuccessMessage("Restore data dari Google Drive berhasil!");
      setShowSuccessAlert(true);
    } catch (e: any) {
      alert(e.message || "Gagal restore dari Google Drive");
    }
  };

  const exportCSV = () => {
    const headers = ["tanggal", "hari", "totalHarian", "totalJajanan", "totalJasaAks", "totalSewa", "totalCash", "totalTransfer", "catatan"];
    const escapeCSV = (v: unknown) => {
      const s = String(v ?? "");
      return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const rows = history.map((h) =>
      [h.tanggal, h.hari, h.totalHarian, h.totalJajanan, h.totalJasaAks, h.totalSewa, (h as any).totalCash || 0, (h as any).totalTransfer || 0, h.catatan ?? ""].map(escapeCSV)
    );
    const csv = [headers.join(","), ...rows.map((r) => r.join(","))].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = `URBAN_Export_${tanggal}.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };

  const handleUpdateOngkirConfig = useCallback((cfg: any) => {
    const sanitizedCfg = {
      pegawaiPersen: typeof cfg?.pegawaiPersen === "number" ? cfg.pegawaiPersen : 70,
      masukGaji: Boolean(cfg?.masukGaji)
    };
    setOngkirConfig(sanitizedCfg);
    setDoc(doc(db, "data", "settings"), { ongkirConfig: sanitizedCfg }, { merge: true }).catch(console.error);
  }, []);

  const handleUpdateAbsenConfig = useCallback((cfg: any) => {
    const sanitizedCfg = {
      nominalDenda: typeof cfg?.nominalDenda === "number" ? cfg.nominalDenda : 1500,
      waktuToleransi: typeof cfg?.waktuToleransi === "number" ? cfg.waktuToleransi : 15,
      durasiWaktuPotongan: typeof cfg?.durasiWaktuPotongan === "number" ? cfg.durasiWaktuPotongan : 15,
      dendaTidakAbsenPulang: typeof cfg?.dendaTidakAbsenPulang === "number" ? cfg.dendaTidakAbsenPulang : 40000,
      tanggalMulaiHitung: typeof cfg?.tanggalMulaiHitung === "number" ? Math.max(1, Math.min(31, cfg.tanggalMulaiHitung)) : 1
    };
    setAbsenConfig(sanitizedCfg);
    setDoc(doc(db, "data", "settings"), { absenConfig: sanitizedCfg }, { merge: true }).catch(console.error);
  }, []);

  const handleUpdateThemeMode = useCallback((mode: string) => {
    setThemeMode(mode as any);
    if (user?.email) setDoc(doc(db, "users", user.email.toLowerCase().trim()), { themeMode: mode }, { merge: true }).catch(console.error);
  }, [setThemeMode, user]);

  const handleUpdateTableMode = useCallback((mode: "Baru" | "Lama") => {
     setTableMode(mode);
     if (user?.email) setDoc(doc(db, "users", user.email.toLowerCase().trim()), { tableMode: mode }, { merge: true }).catch(console.error);
  }, [setTableMode, user]);

  const handleUpdateKualitasGambar = useCallback((val: ImageQuality) => {
     setKualitasGambar(val);
     if (user?.email) setDoc(doc(db, "users", user.email.toLowerCase().trim()), { kualitasGambar: val }, { merge: true }).catch(console.error);
  }, [setKualitasGambar, user]);

  const handleLogout = useCallback(() => {
     signOut(auth).catch(console.error);
  }, []);

  const handleUpdateProfileColor = useCallback((color: string) => {
    setUserProfileColor(color);
    if (user?.email) setDoc(doc(db, "users", user.email.toLowerCase().trim()), { profileColor: color }, { merge: true }).catch(console.error);
  }, [setUserProfileColor, user]);

  /**
   * Sewa yang belum dibayar sudah kembali: konfirmasi kembali, lalu baris aslinya dipindah
   * ke form hari ini (jadi baris pelunasan / perpanjangan). Hanya SATU baris yang dihapus
   * (2 unit identik tetap aman), dan catatan "belum bayar"-nya dibersihkan.
   */
  const pindahkanBarisBelumBayar = useCallback(async (prompt: any) => {
    await handleVerifyReturn({ ...prompt, _skipPaymentCheck: true });
    const raw = prompt._rawRow;
    if (raw) {
      if (raw._isActiveSession && typeof raw._sourceIdx === "number") {
        setRowsSewa((prev) => {
          const res = [...prev];
          const idx = cariBarisSewa(res, raw);
          if (idx !== -1) res.splice(idx, 1);
          return res.length === 0 ? [newBlankSewa()] : res;
        });
      }
      if (raw._historyId) {
        await ubahBarisSewaHistory(raw._historyId, raw, () => null).catch((e) => console.error("Gagal memindah baris sewa:", e));
      }
    }
    setCatatan((prev) => {
      if (!prev) return prev;
      const esc = (t: string) => String(t || "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const regex = new RegExp(`${esc(prompt.namaPenyewa)}, belum bayar \\(.*?\\), sewa ${esc(prompt.jenis)}\\n?`, "gi");
      return prev.replace(regex, "").trim();
    });
  }, [handleVerifyReturn, setRowsSewa, newBlankSewa, setCatatan]);

  const handlePaymentVerifyNo = useCallback(async () => {
    if (!paymentVerifyPrompt) return;
    await pindahkanBarisBelumBayar(paymentVerifyPrompt);

    const raw = paymentVerifyPrompt._rawRow || {};
    setPaymentVerifyPrompt(null);

    setActiveTab("USAHA RENTAL");
    setRowsSewa(prev => {
        const newRows = [...prev];
        let target = newRows.findIndex(r => !r.ket && !r.jenisPS && !r.harga && !r.bayar);
        if (target === -1) {
            target = newRows.length;
            newRows.push(newBlankSewa());
        }
        const now = new Date();
        const jamStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
        newRows[target] = {
            ...newRows[target],
            jenisPS: raw.jenisPS || paymentVerifyPrompt.jenis,
            lamaSewa: "Isi Sendiri",
            jamMasukSewa: jamStr,
            ket: raw.ket || paymentVerifyPrompt.namaPenyewa,
            isPaid: "TIDAK",
            harga: "",
            isOngkir: raw.isOngkir || "TIDAK",
            _ongkir: "",
            _bayarOngkir: "",
            diantarOleh: raw.diantarOleh || "",
            dijemputOleh: (typeof (paymentVerifyPrompt as any)?._dijemputOleh === "string" ? (paymentVerifyPrompt as any)._dijemputOleh : raw.dijemputOleh) || "",
            bayar: ""
        };
        return newRows;
    });
    setTimeout(() => {
       const el = document.getElementById("section-rincian");
       if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }, [paymentVerifyPrompt, pindahkanBarisBelumBayar, setRowsSewa, newBlankSewa, setActiveTab]);

  const handlePaymentVerifyYes = useCallback(async () => {
    if (!paymentVerifyPrompt) return;
    await pindahkanBarisBelumBayar(paymentVerifyPrompt);

    const raw = paymentVerifyPrompt._rawRow || {};
    // Tagihan = harga sewa (tabel Edit Rincian / isi sendiri) + ongkir — sama dengan kartu monitoring
    const getHarga = tagihanBelumBayar({ ...raw, isPaid: "TIDAK" }, sewaPriceTable);

    setPaymentVerifyPrompt(null);

    setActiveTab("USAHA RENTAL");
    setRowsSewa(prev => {
        const newRows = [...prev];
        let target = newRows.findIndex(r => !r.ket && !r.jenisPS && !r.harga && !r.bayar);
        if (target === -1) {
            target = newRows.length;
            newRows.push(newBlankSewa());
        }
        newRows[target] = {
            ...newRows[target],
            jenisPS: raw.jenisPS || paymentVerifyPrompt.jenis,
            lamaSewa: "PELUNASAN",
            jamMasukSewa: "-",
            ket: raw.ket || paymentVerifyPrompt.namaPenyewa,
            isPaid: "YA",
            harga: getHarga,
            isOngkir: raw.isOngkir || "TIDAK",
            _ongkir: raw._ongkir !== undefined ? raw._ongkir : "",
            _bayarOngkir: raw._bayarOngkir || "",
            diantarOleh: raw.diantarOleh || "",
            dijemputOleh: (typeof (paymentVerifyPrompt as any)?._dijemputOleh === "string" ? (paymentVerifyPrompt as any)._dijemputOleh : raw.dijemputOleh) || "",
            bayar: "",
            // Sewa dari hari lain: bagian ongkir pengantar sudah tercatat di pembukuan hari sewa
            ...(raw._historyId ? { _ongkirSudahDicatat: true } : {}),
        } as any;
        return newRows;
    });
    setTimeout(() => {
       const el = document.getElementById("section-rincian");
       if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 100);
  }, [paymentVerifyPrompt, pindahkanBarisBelumBayar, setRowsSewa, newBlankSewa, setActiveTab, sewaPriceTable]);

  // ===== BOOKING SEWA → RINCIAN SEWA (Monitoring › Booking) =====
  /** Masukkan baris ke form Rincian Sewa (isi baris kosong dulu), lalu buka Pembukuan. */
  /** Catat denda telat sebagai baris Rincian Sewa hari ini (ikut setoran cash & Analitik). */
  const catatDendaTelat = (nominal: number, metode: "Cash" | "Transfer") => {
    const d = dendaPrompt;
    setDendaPrompt(null);
    if (!d || !(nominal > 0)) return;
    tambahBarisSewa([{
      jenisPS: "Denda",
      lamaSewa: "-",
      jamMasukSewa: "-",
      ket: d.nama || "Tanpa nama",
      waPenyewa: d.wa,
      isPaid: "YA",
      isOngkir: "TIDAK",
      _ongkir: "",
      _bayarOngkir: "",
      _customBase: nominal,
      harga: nominal,
      bayar: metode,
      _dendaTelat: { jenis: d.jenis, menit: d.menit, jam: d.jam, tarif: d.tarif },
    }]);
    notify(metode === "Transfer" ? "Denda masuk Rincian Sewa. Upload bukti TF lalu simpan." : "Denda masuk Rincian Sewa. Simpan pembukuan.", "positive");
  };

  const tambahBarisSewa = useCallback((baris: Record<string, any>[]) => {
    const oleh = user?.email || auth.currentUser?.email || "";
    setRowsSewa((prev) => {
      const next = [...prev];
      baris.forEach((b) => {
        let t = next.findIndex((r) => !r.ket && !r.jenisPS && !r.harga && !r.bayar);
        if (t === -1) {
          t = next.length;
          next.push(newBlankSewa());
        }
        next[t] = { ...next[t], ...b, _addedBy: oleh } as any;
      });
      return next;
    });
    setActiveTab("USAHA RENTAL");
    setTimeout(() => document.getElementById("section-rincian")?.scrollIntoView({ behavior: "smooth", block: "start" }), 150);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setRowsSewa, user]);

  /** Form pembukuan bukan hari ini / sedang edit data lama → tanya dulu. */
  const formHariIniUntukBooking = async (aksi: string) => {
    if (!editingId && (tanggal === tanggalHariKerja() || tanggal === toLocalYmd(new Date()))) return true;
    return konfirmasi(
      `Form Pembukuan sedang ${editingId ? "mengedit pembukuan" : "berisi"} tanggal ${tanggal}. ${aksi} akan dicatat di tanggal itu.`,
      { judul: "Tanggal pembukuan berbeda", ya: "Tetap catat" }
    );
  };

  /** "Mulai sewa": baris sewa (nominal FULL termasuk DP) masuk Rincian Sewa, booking jadi DIAMBIL. */
  const mulaiSewaBooking = async (b: BookingSewa): Promise<boolean> => {
    if (rowsSewa.some((r: any) => r._bookingId === b.id)) {
      notify("Booking ini sudah ada di Rincian Sewa.", "info");
      setActiveTab("USAHA RENTAL");
      return false;
    }
    if (!(await formHariIniUntukBooking("Sewa"))) return false;
    const d = new Date();
    const { sewa } = barisSewaDariBooking(b, { jamSekarang: `${pad(d.getHours())}:${pad(d.getMinutes())}`, lamaOptions: sewaPriceTable.lamaOptions });
    tambahBarisSewa([sewa]);
    try {
      await ubahBooking(b.id, { status: "DIAMBIL", diambil: { ts: Date.now(), oleh: user?.email || "admin", tanggal }, batal: null });
      notify(
        b.dp && b.dp.nominal > 0
          ? "Sewa masuk Rincian Sewa (nominal full termasuk DP). Pilih status bayar lalu simpan."
          : "Sewa masuk Rincian Sewa. Pilih status bayar lalu simpan.",
        "positive"
      );
    } catch (e: any) {
      notify(`Baris sewa sudah masuk, tapi status booking gagal diubah: ${e?.message || e}`, "negative");
    }
    return true;
  };

  /** Booking batal, DP hangus → dicatat sebagai pemasukan DP Hangus di Transaksi (owner_incomes). */
  const dpHangusBooking = async (b: BookingSewa, alasan: string): Promise<boolean> => {
    if (!(b.dp && b.dp.nominal > 0)) return false;
    try {
      await ubahBooking(b.id, { status: "BATAL", batal: { alasan, oleh: user?.email || "admin", ts: Date.now(), dp: "HANGUS" } });
      notify("Booking dibatalkan. DP hangus dicatat sebagai pemasukan di Transaksi.", "positive");
      return true;
    } catch (e: any) {
      notify(`Gagal membatalkan booking: ${e?.message || e}`, "negative");
      return false;
    }
  };

  /** Urungkan Mulai sewa / batal: baris sewa dari booking ini di form dihapus, status booking kembali aktif. */
  const urungkanBooking = async (b: BookingSewa): Promise<boolean> => {
    const kembali = { status: (b.dp && b.dp.nominal > 0 ? "KONFIRMASI" : "BARU") as BookingSewa["status"], diambil: null, batal: null };
    // Batal: tidak ada baris di form pembukuan (catatan DP disinkronkan otomatis)
    if (b.status === "BATAL") {
      await ubahBooking(b.id, kembali);
      return true;
    }
    const adaDiForm = rowsSewa.some((r: any) => r._bookingId === b.id);
    const ok = await konfirmasi(
      adaDiForm
        ? "Baris sewa dari booking ini dihapus dari form Rincian Sewa dan booking kembali aktif."
        : "Baris sewa dari booking ini sudah tidak ada di form (mungkin sudah tersimpan). Hapus manual di pembukuan bila perlu. Booking tetap dikembalikan aktif.",
      { judul: "Urungkan booking?", ya: "Urungkan" }
    );
    if (!ok) return false;
    if (adaDiForm) setRowsSewa((prev) => prev.map((r: any) => (r._bookingId === b.id ? (newBlankSewa() as any) : r)));
    await ubahBooking(b.id, kembali);
    return true;
  };

  const resetSetting = async () => {
    try { await persistPrices(priceDefaults); }
    catch (error: any) { alert(error?.message || "Gagal reset pengaturan."); return; }
    setThemeMode("dark"); setDark(true); setKualitasGambar("Tinggi"); setTableMode("Baru");
    setGayaHeader("klasik", { simpanCloud: false });
    setBetaDesktop(true, { simpanCloud: false });
    setAplikasiWa("otomatis", { simpanCloud: false });
    if (user?.email) {
      setDoc(
        doc(db, "users", user.email.toLowerCase().trim()),
        { themeMode: "dark", kualitasGambar: "Tinggi", tableMode: "Baru", gayaHeader: "klasik", betaDesktop: true, aplikasiWa: "otomatis" },
        { merge: true }
      ).catch(console.error);
    }
    setHargaHarian(DEFAULT_HARGA_HARIAN as Price[]);
    setHargaJajanan(DEFAULT_HARGA_JAJANAN as Price[]);
    setHargaJasaAks(DEFAULT_HARGA_JASA_AKS as Price[]);
    setHargaSewa(DEFAULT_HARGA_SEWA as Price[]);
    setFilter("Bulan Ini"); 
    setFilterMonth(new Date().getMonth() + 1);

    setSuccessMessage("Semua pengaturan telah di-reset.");
    setShowSuccessAlert(true);
  };
  const handleResetRukoBuka = useCallback(async () => {
    setRukoBuka("");
    try {
      await setDoc(doc(db, "data", "ruko_status"), { rukoBuka: "", rukoBukaDate: "", tanggal }, { merge: true });
    } catch (e) {
      console.error("Gagal reset rukoBuka:", e);
    }
  }, [tanggal, setRukoBuka]);

  const handleResetRukoTutup = useCallback(async () => {
    setRukoTutup("");
    try {
      await setDoc(doc(db, "data", "ruko_status"), { rukoTutup: "", rukoTutupDate: "", tanggal }, { merge: true });
    } catch (e) {
      console.error("Gagal reset rukoTutup:", e);
    }
  }, [tanggal, setRukoTutup]);

  const handleResetAbsenPagi = useCallback(async () => {
    setAbsenPagi("");
    _setRukoBuka("");
    _setRukoBukaDate("");
    try {
      // 1. Hapus dari log_absensi menggunakan SSOT isLogForDate
      const targets = allLogAbsensi.filter((l: any) => isLogForDate(l, tanggal) && l.jenisAbsen === "Masuk");
      for (const target of targets) {
        if (target.id) {
          await deleteDoc(doc(db, "log_absensi", target.id)).catch(console.error);
        }
      }
      // Query fallback
      const q = query(collection(db, "log_absensi"), where("tanggal", "==", tanggal), where("jenisAbsen", "==", "Masuk"));
      const snapshot = await getDocs(q);
      snapshot.forEach((docSnap) => deleteDoc(docSnap.ref).catch(console.error));

      // Reset ruko buka di database
      await setDoc(doc(db, "data", "ruko_status"), { rukoBuka: "", rukoBukaDate: "" }, { merge: true }).catch(console.error);
    } catch (e) {
      console.error("Gagal reset absen pagi", e);
    }
  }, [tanggal, allLogAbsensi]);

  const handleResetAbsenSiang = useCallback(async () => {
    setAbsenSiang("");
    _setRukoTutup("");
    _setRukoTutupDate("");
    try {
      // 1. Hapus dari log_absensi menggunakan SSOT isLogForDate
      const targets = allLogAbsensi.filter((l: any) => isLogForDate(l, tanggal) && l.jenisAbsen === "Pulang");
      for (const target of targets) {
        if (target.id) {
          await deleteDoc(doc(db, "log_absensi", target.id)).catch(console.error);
        }
      }
      // Query fallback
      const q = query(collection(db, "log_absensi"), where("tanggal", "==", tanggal), where("jenisAbsen", "==", "Pulang"));
      const snapshot = await getDocs(q);
      snapshot.forEach((docSnap) => deleteDoc(docSnap.ref).catch(console.error));

      // Reset ruko tutup di database
      await setDoc(doc(db, "data", "ruko_status"), { rukoTutup: "", rukoTutupDate: "" }, { merge: true }).catch(console.error);
    } catch (e) {
      console.error("Gagal reset absen siang", e);
    }
  }, [tanggal, allLogAbsensi]);

  const handleResetForm = useCallback(async () => {
    setAbsenPagi(""); setAbsenSiang(""); setShiftPegawai(""); setRukoBuka(""); setRukoTutup(""); setCatatan(""); 
    try {
      await setDoc(doc(db, "data", "ruko_status"), { rukoBuka: "", rukoBukaDate: "", rukoTutup: "", rukoTutupDate: "", tanggal: "" }, { merge: false });
      const targets = allLogAbsensi.filter((l: any) => isLogForDate(l, tanggal));
      for (const target of targets) {
        if (target.id) {
          await deleteDoc(doc(db, "log_absensi", target.id)).catch(console.error);
        }
      }
      const q = query(collection(db, "log_absensi"), where("tanggal", "==", tanggal));
      const snapshot = await getDocs(q);
      snapshot.forEach((docSnap) => {
        deleteDoc(docSnap.ref).catch(console.error);
      });
    } catch (e) {
      console.error("Gagal menghapus log_absensi/ruko_status:", e);
    }
  }, [tanggal, allLogAbsensi, setShiftPegawai]);

  return {
    mulaiSewaBooking,
    dpHangusBooking,
    urungkanBooking,
    rootRef,
    appStokData,
    pdfRef,
    hydrated,
    dark,
    setDark,
    themeMode,
    setThemeMode,
    showChallenge,
    setShowChallenge,
    gameConfig,
    kualitasGambar,
    setKualitasGambar,
    tableMode,
    setTableMode,
    isExportingPDF,
    setIsExportingPDF,
    isMobileTable,
    user,
    authLoading,
    userRole,
    pushDimatikanOwner,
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
    setFocusedField,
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
    hasVersionUpdate,
    posUpdates,
    posBaseline,
    posBaselineLoaded,
    dbCatalogState,
    userProfileLoaded,
    isDeactivated,
    editingId,
    setEditingId,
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
    setSuccessMessage,
    triggerValidationError,
    savedSignature,
    hargaHarian,
    hargaJajanan,
    hargaJasaAks,
    hargaSewa,
    ongkirConfig,
    setOngkirConfig,
    absenConfig,
    setAbsenConfig,
    openEditRincian,
    setOpenEditRincian,
    getPrices,
    rincianVisibility,
    handleUpdateRincianVisibility,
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
    totalPengeluaranCash,
    manualPengeluaranCash,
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
    setPaymentVerifyPrompt,
    handleVerifyReturn,
    handleCatatPengingat,
    validateTransactions,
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
    setUserProfileColor,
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
    handlePaymentVerifyYes
  };
}
