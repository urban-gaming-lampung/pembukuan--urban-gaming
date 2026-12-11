import { mergeSalaryEdits, runSalaryTransaction } from "../lib/salaryPersistence";
import { buatTutupBuku, gajiBersih, gajiPokokBerlaku, GAJI_SATU_JALUR_SEJAK, hitungGaji, isArsipGaji, riwayatGajiPokok, sinkronGajiKeTransaksi, statusGaji, tanggalTutupOtomatis, urutBulan } from "../lib/gajiBuku";
import { isTunjanganIku, sinkronIku, terapkanTunjangan } from "../lib/kesejahteraan";
import { PanelIkuOwner, UbahGajiPokokSheet } from "./KesejahteraanGaji";
import React, { useState, useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { collection, doc, onSnapshot, setDoc, deleteDoc, getDocs, serverTimestamp } from "firebase/firestore";
import { auth, db, firebaseConfig } from "../lib/firebase";
import { initializeApp, getApps } from "firebase/app";
import { getAuth, createUserWithEmailAndPassword } from "firebase/auth";
import { Users, Banknote, Save, Plus, ChevronDown, ChevronRight, Trash2, X, Camera, UserPlus, AlertTriangle, CalendarDays, RotateCcw, Ban } from "lucide-react";
import { getAbsenCycleInfo, getCycleInfoFromBulanTahun, getTodayYmd, BULAN_NAMES, normalizeBulanTahun, normalizeDateStr } from "../lib/absenPeriod";
import { isUrbanUserDocId } from "../lib/urbanUsers";
import { dariYmd, JAM_GANTI_HARI, tanggalHariKerja, toLocalYmd } from "../lib/dateLocal";
import { rpShort, rupiah, toInt, formatRibuanInput } from "../lib/format";
import { Amount, Button, Card, ContextMenu, DataTable, DateField, EmptyState, Eyebrow, Footnote, IconBadge, kartu, konfirmasi, LineItem, LineList, ListGroup, ListRow, Notice, notify, Pill, PickerRow, PopUpButton, SectionHeader, Sheet, SubTabs, TextField, TileValue, ToolbarSlot, UserAvatar, useDesktopMac, InspectorIsi, useInspector, type KolomData, type MenuEntry, PilihField } from "../ui";
import { ongkirPengantarTersimpan, penerimaOngkir } from "../lib/sewa";
import { buatCekLewatGaji, kumpulkanOngkir, ringkasOngkir } from "../lib/ongkirBayar";
import { OngkirPegawaiSheet, StatusOngkir, pembayaranBerlaku, usePembayaranOngkir } from "./OngkirBayar";

// === Helper tampilan & gaji (SSOT dashboard pegawai) ===
const namaPegawai = (email: string) => String(email || "").split("@")[0];
/** "10:12 - Shift Pagi" -> "10:12" */
const jamDari = (waktu: any) => String(waktu || "-").split(" - ")[0];
/** "11/26" -> "November 2026" */
const namaBulanGaji = (bt: string) => {
  const [m, y] = String(bt || "").split("/").map(Number);
  const N = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
  return m >= 1 && m <= 12 && y >= 0 ? `${N[m - 1]} ${2000 + y}` : bt;
};
/** "Sabtu - 2026-11-07" -> "Sabtu, 7 Nov 2026" */
const labelHari = (key: string) => {
  const [hari, tgl] = String(key || "").split(" - ");
  const d = tgl ? new Date(`${tgl}T12:00:00`) : null;
  return d && !isNaN(d.getTime()) ? `${hari}, ${d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" })}` : key;
};
/** "Shift Pagi" -> "Pagi · " (kosong bila tidak ada) */
const shiftPendek = (shift: any) => { const s = String(shift || "").toLowerCase(); return s.includes("sore") ? "Sore · " : s.includes("pagi") ? "Pagi · " : ""; };
/** Jumlah denda otomatis aktif (telat masuk / tidak absen pulang) di satu bulan gaji. */
const rinciDenda = (r: any) => {
  const auto = (r?.gajiPengurangan || []).filter((x: any) => x._isAutoSistem && !x.isDibatalkan);
  return {
    telat: auto.filter((x: any) => !x._isDendaPulang).length,
    pulang: auto.filter((x: any) => x._isDendaPulang).length,
    nominal: auto.reduce((a: number, x: any) => a + (Number(x.nominal) || 0), 0),
  };
};



export default function TabPegawai({ history = [], isOwner = false }: { history?: any[]; isOwner?: boolean }) {
  const [logs, setLogs] = useState<any[]>([]);
  const [gaji, setGaji] = useState<any[]>([]);
  const [usersProfile, setUsersProfile] = useState<any[]>([]);
  const [isGajiLoaded, setIsGajiLoaded] = useState(false);

  // Helper to check if email is Super Admin or Owner
  const isSuperAdminOrOwnerEmail = (email: string) => {
    const emailLower = email.toLowerCase().trim();
    return emailLower === "owner@gmail.com";
  };

  // 1. Fetch data logs (login)
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "pegawai_logs"), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setLogs(data);
    });
    return () => unsub();
  }, []);

  const [absenConfig, setAbsenConfig] = useState<any>({ dendaTidakAbsenPulang: 40000 });
  const [ongkirConfig, setOngkirConfig] = useState<any>({ pegawaiPersen: 70, masukGaji: false });
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "data", "settings"), (docSnap) => {
      if (docSnap.exists()) {
        const d = docSnap.data();
        if (d.absenConfig) setAbsenConfig(d.absenConfig);
        if (d.ongkirConfig) {
          setOngkirConfig({
            pegawaiPersen: typeof d.ongkirConfig.pegawaiPersen === "number" ? d.ongkirConfig.pegawaiPersen : 70,
            masukGaji: Boolean(d.ongkirConfig.masukGaji)
          });
        }
      }
    });
    return () => unsub();
  }, []);

  // 2. Fetch data gaji
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "gaji_pegawai"), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setGaji(data);
      setIsGajiLoaded(true);
    });
    return () => unsub();
  }, []);

  // 3. Fetch users profile
  const [isUsersLoaded, setIsUsersLoaded] = useState(false);
  useEffect(() => {
    const unsub = onSnapshot(collection(db, "users"), (snap) => {
      // Hanya akun URBAN (ID dokumen = email). Akun ProsperoEden (ID = UID) diabaikan.
      const data = snap.docs
        .filter(doc => isUrbanUserDocId(doc.id))
        .map(doc => ({ id: doc.id, ...doc.data() }));
      setUsersProfile(data);
      setIsUsersLoaded(true);
    });
    return () => unsub();
  }, []);

  // 4. Fetch data log_absensi (REALTIME SSOT)
  const [logAbsensi, setLogAbsensi] = useState<any[]>([]);
  const [isLogAbsensiLoaded, setIsLogAbsensiLoaded] = useState(false);
  const [loadingLogAbsensi, setLoadingLogAbsensi] = useState(false);

  useEffect(() => {
    setLoadingLogAbsensi(true);
    const unsub = onSnapshot(collection(db, "log_absensi"), (snap) => {
      const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setLogAbsensi(data);
      setIsLogAbsensiLoaded(true);
      setLoadingLogAbsensi(false);
    }, (err) => {
      console.error("Error subscribing to log_absensi:", err);
      setLoadingLogAbsensi(false);
    });
    return () => unsub();
  }, []);

  // States for Manage Account widget
  const [newEmail, setNewEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newRole, setNewRole] = useState<"admin" | "super admin">("admin");
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [createError, setCreateError] = useState("");
  const [createSuccess, setCreateSuccess] = useState("");
  const [isDeletingEmail, setIsDeletingEmail] = useState<string | null>(null);

  // States for Delivery Fee (Ongkir) Report Range Filter
  const [ongkirStart, setOngkirStart] = useState(() => toLocalYmd().slice(0, 8) + "01");
  const [ongkirEnd, setOngkirEnd] = useState(() => toLocalYmd());

  const handleCreateAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError("");
    setCreateSuccess("");
    const emailTrimmed = newEmail.toLowerCase().trim();
    if (!emailTrimmed || !newPassword) {
      setCreateError("Email dan password wajib diisi.");
      return;
    }
    if (newPassword.length < 6) {
      setCreateError("Password minimal 6 karakter.");
      return;
    }
    if (usersProfile.some(u => u.id.toLowerCase().trim() === emailTrimmed)) {
      setCreateError("Akun dengan email ini sudah terdaftar.");
      return;
    }

    setCreatingAccount(true);
    try {
      const apps = getApps();
      const secondaryApp = apps.find(a => a.name === "secondaryApp") || initializeApp(firebaseConfig, "secondaryApp");
      const secondaryAuth = getAuth(secondaryApp);

      await createUserWithEmailAndPassword(secondaryAuth, emailTrimmed, newPassword);

      await setDoc(doc(db, "users", emailTrimmed), {
        role: newRole,
        status: "aktif",
        createdAt: serverTimestamp(),
        profileColor: "#0088FF",
        photoUrl: null
      });

      await secondaryAuth.signOut();

      setCreateSuccess(`Akun ${emailTrimmed} berhasil dibuat!`);
      setNewEmail("");
      setNewPassword("");
      setNewRole("admin");
    } catch (err: any) {
      console.error(err);
      if (err.code === "auth/email-already-in-use") {
        setCreateError("Email sudah digunakan di Firebase.");
      } else {
        setCreateError(err.message || "Gagal membuat akun.");
      }
    } finally {
      setCreatingAccount(false);
    }
  };

  const handleDeleteAccount = async (email: string) => {
    if (email.toLowerCase().trim() === "owner@gmail.com") return;
    if (!(await konfirmasi(`${email}\nRiwayat gaji tetap disimpan untuk arsip.`, { judul: "Hapus profil akun?", ya: "Hapus", bahaya: true }))) return;

    setIsDeletingEmail(email);
    try {
      await deleteDoc(doc(db, "users", email));
      await deleteDoc(doc(db, "logs", email)).catch(() => {});
      // Removing a profile must never delete the employee's financial history.
      alert(`Profil akun ${email} berhasil dihapus. Riwayat gaji tetap disimpan.`);
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Gagal menghapus akun.");
    } finally {
      setIsDeletingEmail(null);
    }
  };

  const handleChangeRole = async (email: string, role: string) => {
    if (email.toLowerCase().trim() === "owner@gmail.com") return;
    try {
      await setDoc(doc(db, "users", email), { role }, { merge: true });
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Gagal mengubah role.");
    }
  };

  const handleChangeStatus = async (email: string, status: string) => {
    if (email.toLowerCase().trim() === "owner@gmail.com") return;
    try {
      await setDoc(doc(db, "users", email), { status }, { merge: true });
    } catch (err: any) {
      console.error(err);
      alert(err.message || "Gagal mengubah status akun.");
    }
  };

  const loadDataAbsensi = async () => {
     setLoadingLogAbsensi(true);
     try {
       const snap = await getDocs(collection(db, "log_absensi"));
       const data = snap.docs.map(doc => ({ id: doc.id, ...doc.data() }));
       setLogAbsensi(data);
       setIsLogAbsensiLoaded(true);
     } catch (e) {
       console.error(e);
       alert("Gagal memuat data absensi.");
     } finally {
       setLoadingLogAbsensi(false);
     }
  };

  // === Helper Akun Pegawai Nonaktif / Dihapus (SSOT) ===
  const isPegawaiNonaktif = (email: string) => {
    if (!email) return false;
    const em = email.toLowerCase().trim();
    if (em.includes("fauzanazim56")) return true;
    if (isUsersLoaded) {
      const up = usersProfile.find(u => u.id?.toLowerCase().trim() === em);
      // Jika akun tidak ditemukan di database users (sudah dihapus), otomatis nonaktif / hide!
      if (!up) return true;
      return up.status === "nonaktif";
    }
    const up = usersProfile.find(u => u.id?.toLowerCase().trim() === em);
    return up?.status === "nonaktif";
  };

  // === Helper Tanggal Cutoff Per-Akun Pegawai (SSOT) ===
  const getEmployeeCutoff = (email: string): number => {
    if (!email) return 1;
    const em = email.toLowerCase().trim();
    const up = usersProfile.find(u => u.id?.toLowerCase().trim() === em);
    if (up && typeof up.tanggalMulaiHitung === "number" && up.tanggalMulaiHitung >= 1 && up.tanggalMulaiHitung <= 31) {
      return up.tanggalMulaiHitung;
    }
    return Number(absenConfig?.tanggalMulaiHitung) || 1;
  };

  const handleUpdateEmployeeCutoff = async (email: string, tanggal: number) => {
    if (!email || email.toLowerCase().trim() === "owner@gmail.com") return;
    try {
      await setDoc(doc(db, "users", email), { tanggalMulaiHitung: Number(tanggal) || 1 }, { merge: true });
    } catch (err) {
      console.error("Gagal mengubah tanggal cutoff pegawai:", err);
      alert("Gagal mengubah tanggal cutoff pegawai.");
    }
  };

  const activeEmployees = useMemo(() => {
    return usersProfile.filter(u => !isSuperAdminOrOwnerEmail(u.id) && u.status !== "nonaktif" && !u.id.toLowerCase().includes("fauzanazim56"));
  }, [usersProfile]);

  const [filterPegawaiAbsen, setFilterPegawaiAbsen] = useState<string>("all");

  // === Classify shift dari string shift field (SSOT) ===
  const classifyShift = (shiftStr: string): 'pagi' | 'sore' | 'libur' => {
    if (!shiftStr) return 'pagi';
    const lower = shiftStr.toLowerCase();
    if (lower.includes('libur')) return 'libur';
    if (lower.includes('sore')) return 'sore';
    return 'pagi';
  };

  // Set-up grouping log_absensi by Bulan/Siklus -> Minggu -> Hari (SSOT Per-Pegawai)
  type WeekData = {
    weekNum: number;
    weekLabel: string;
    dateRange: string;
    summary: Map<string, { email: string; pagi: number; sore: number; libur: number }>;
    days: Map<string, any[]>;
  };

  const groupedLogAbsensi = useMemo(() => {
     // Step 1: Group semua log ke siklus periode -> hari -> logs (Hanya akun aktif)
     const rawMap = new Map<string, { cycle: any; hariMap: Map<string, any[]> }>();

     const filteredLogs = filterPegawaiAbsen === "all"
       ? logAbsensi
       : logAbsensi.filter(l => l.email?.toLowerCase().trim() === filterPegawaiAbsen.toLowerCase().trim());

     filteredLogs.forEach(log => {
        if (!log.tanggal) return;
        const em = log.email ? log.email.toLowerCase().trim() : "";
        if (isSuperAdminOrOwnerEmail(em) || isPegawaiNonaktif(em)) return;

        const normDate = normalizeDateStr(log.tanggal);
        // Monitoring absen = SSOT bulan kalender untuk SEMUA pegawai (cutoff gaji tidak dipakai di sini)
        const cycle = getAbsenCycleInfo(normDate, 1);
        const bulanTahun = cycle.bulanTahun;

        let hariIndo = "";
        try {
           const d = new Date(normDate);
           hariIndo = new Intl.DateTimeFormat("id-ID", { weekday: "long" }).format(d);
        } catch(e) { hariIndo = "" }

        const tglStr = `${hariIndo} - ${normDate}`;

        if (!rawMap.has(bulanTahun)) {
          rawMap.set(bulanTahun, { cycle, hariMap: new Map() });
        }
        const cycleEntry = rawMap.get(bulanTahun)!;
        if (!cycleEntry.hariMap.has(tglStr)) {
          cycleEntry.hariMap.set(tglStr, []);
        }
        cycleEntry.hariMap.get(tglStr)!.push(log);
     });

     // Step 2: Transform ke Siklus -> Week[] -> Days
     const finalData: Array<[
        string,
        WeekData[],
        number,
        Map<string, { email: string; pagi: number; sore: number; libur: number }>,
        string, // labelPeriode
        string  // shortLabelPeriode
     ]> = [];

     for (const [bulan, { cycle, hariMap }] of rawMap.entries()) {
        const monthlySummary = new Map<string, { email: string; pagi: number; sore: number; libur: number }>();
        const weekMap = new Map<number, { days: Map<string, any[]>, summary: Map<string, { email: string; pagi: number; sore: number; libur: number }> }>();

        for (const [hari, logs] of hariMap.entries()) {
           const datePart = hari.split(' - ')[1] || hari;
           const dateObj = new Date(datePart);

           // Hitung week number relatif terhadap awal siklus
           const diffDays = Math.max(0, Math.floor((dateObj.getTime() - cycle.startDate.getTime()) / (1000 * 60 * 60 * 24)));
           const wn = Math.min(4, Math.max(1, Math.floor(diffDays / 7) + 1));

           if (!weekMap.has(wn)) {
              weekMap.set(wn, { days: new Map(), summary: new Map() });
           }
           const weekEntry = weekMap.get(wn)!;

           // Aggregate pegawai per hari
           const emailMap = new Map<string, any>();
           logs.forEach((l: any) => {
               const em = l.email ? l.email.toLowerCase().trim() : "";
               if (isSuperAdminOrOwnerEmail(em) || isPegawaiNonaktif(em)) return;
               if (!emailMap.has(em)) {
                  emailMap.set(em, { email: em, waktuMasuk: "-", photoMasuk: null, waktuPulang: "-", photoPulang: null, isLibur: false });
               }
               if (l.jenisAbsen === "Masuk") {
                  emailMap.get(em).waktuMasuk = l.waktu;
                  emailMap.get(em).photoMasuk = l.photoUrl;
                  emailMap.get(em).shift = l.shift || "";
               } else if (l.jenisAbsen === "Pulang") {
                  emailMap.get(em).waktuPulang = l.waktu;
                  emailMap.get(em).photoPulang = l.photoUrl;
                  emailMap.get(em).evidencePulang = Array.isArray(l.evidence) ? l.evidence : [];
               } else if (l.jenisAbsen === "Libur") {
                  emailMap.get(em).isLibur = true;
                  emailMap.get(em).shift = "Libur";
               }
           });
           weekEntry.days.set(hari, Array.from(emailMap.values()));

           // Hitung summary shift per pegawai per hari (SSOT: dari emailMap)
           emailMap.forEach((pData, em) => {
              if (!weekEntry.summary.has(em)) {
                 weekEntry.summary.set(em, { email: em, pagi: 0, sore: 0, libur: 0 });
              }
              const s = weekEntry.summary.get(em)!;
              const cls = classifyShift(pData.shift || "");
              if (pData.isLibur || cls === 'libur') s.libur++;
              else if (cls === 'sore') s.sore++;
              else s.pagi++;

              // Monthly summary calculation
              if (!monthlySummary.has(em)) {
                 monthlySummary.set(em, { email: em, pagi: 0, sore: 0, libur: 0 });
              }
              const ms = monthlySummary.get(em)!;
              if (pData.isLibur || cls === 'libur') ms.libur++;
              else if (cls === 'sore') ms.sore++;
              else ms.pagi++;
           });
        }

        // Build WeekData array, sort days within each week
        const weeks: WeekData[] = [];
        const weekNums = Array.from(weekMap.keys()).sort((a, b) => a - b);
        let totalDays = 0;
        for (const wn of weekNums) {
           const entry = weekMap.get(wn)!;
           const sortedDays = new Map(
              Array.from(entry.days.entries()).sort((a, b) => {
                 const dateA = new Date(a[0].split(' - ')[1] || a[0]).getTime();
                 const dateB = new Date(b[0].split(' - ')[1] || b[0]).getTime();
                 return dateB - dateA;
              })
           );
           totalDays += sortedDays.size;

           // Calculate date range for wn
           let wStart = new Date(cycle.startDate.getTime() + (wn - 1) * 7 * 86400000);
           let wEnd = wn === 4 ? cycle.endDate : new Date(cycle.startDate.getTime() + (wn * 7 - 1) * 86400000);
           if (wEnd > cycle.endDate) wEnd = cycle.endDate;

           const rangeStr = `${wStart.getDate()} ${BULAN_NAMES[wStart.getMonth()]} - ${wEnd.getDate()} ${BULAN_NAMES[wEnd.getMonth()]}`;

           weeks.push({
              weekNum: wn,
              weekLabel: `Week ${wn}`,
              dateRange: rangeStr,
              summary: entry.summary,
              days: sortedDays
           });
        }

        finalData.push([
          bulan, 
          weeks, 
          totalDays, 
          monthlySummary,
          cycle.labelPeriode,
          cycle.shortLabelPeriode
        ]);
     }

     // Sort bulan desc
     finalData.sort((a, b) => {
        const [ma, ya] = a[0].split("/");
        const [mb, yb] = b[0].split("/");
        return new Date(2000 + parseInt(yb), parseInt(mb)-1).getTime() - new Date(2000 + parseInt(ya), parseInt(ma)-1).getTime();
     });

     return finalData;
  }, [logAbsensi, filterPegawaiAbsen, usersProfile, isUsersLoaded, absenConfig]);

  const [expandedLogBulan, setExpandedLogBulan] = useState<string[]>([]);
  const toggleLogBulan = (b: string) => setExpandedLogBulan(p => p.includes(b) ? p.filter(x => x !== b) : [...p, b]);

  const [expandedLogMinggu, setExpandedLogMinggu] = useState<string[]>([]);
  const toggleLogMinggu = (k: string) => setExpandedLogMinggu(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]);

  const [expandedLogHari, setExpandedLogHari] = useState<string[]>([]);
  const toggleLogHari = (k: string) => setExpandedLogHari(p => p.includes(k) ? p.filter(x => x !== k) : [...p, k]);

  const [photoPopup, setPhotoPopup] = useState<any | null>(null);

  // Merge Data
  const pegawaiData = useMemo(() => {
    const mergedMap = new Map();

    // Inisialisasi HANYA dari profil yang aktif dan tidak dicoret
    usersProfile.forEach(u => {
      if (!isSuperAdminOrOwnerEmail(u.id)) {
         if (u.status === "nonaktif") return; // Akun yang dicoret tidak dimasukkan
         const k = u.id.toLowerCase().trim();
         if (k.includes("fauzanazim56")) return;
         mergedMap.set(k, { email: u.id, photoUrl: u.photoUrl || null, profileColor: u.profileColor || "#0088FF", loginsCount: 0, records: [], cutoffDay: getEmployeeCutoff(u.id) });
      }
    });

    logs.forEach(l => {
      if (!isSuperAdminOrOwnerEmail(l.id)) {
        const k = l.id.toLowerCase().trim();
        if (isPegawaiNonaktif(k)) return; // Lewati akun nonaktif
        if (mergedMap.has(k)) {
          const p = mergedMap.get(k);
          p.loginsCount = Array.isArray(l.logins) ? l.logins.length : 0;
        }
      }
    });

    // 1. Kalkulasi Ongkir Otomatis dari history pembukuan (mengikuti siklus per pegawai)
    const ongkirMap = new Map(); // key: `email_MM/YY`, value: total_ongkir (tampilan saja)
    const ongkirMasukGajiMap = new Map(); // key: `email_MM/YY`, value: total ongkir yg benar-benar masuk Gaji Yang Harus Dibayar

    history.forEach((h) => {
       if (!h.tanggal) return;

       if (Array.isArray(h.rowsSewa)) {
           h.rowsSewa.forEach((r: any) => {
               if (r.isOngkir === "YA" && r._ongkir && (r.diantarOleh || r.dijemputOleh)) {
                   const nominalAsli = toInt(r._ongkir);
                   // Sistem baru: bagian pegawai dibagi pengantar & penjemput; sistem lama: penuh ke pengantar (tampil saja)
                   const daftar = r._isNewOngkirSystem
                       ? penerimaOngkir(r, ongkirPengantarTersimpan(r) ?? 0)
                       : penerimaOngkir({ diantarOleh: r.diantarOleh }, nominalAsli);
                   daftar.forEach(({ email, nominal }) => {
                       if (isPegawaiNonaktif(email) || !mergedMap.has(email)) return;
                       const empCutoff = getEmployeeCutoff(email);
                       const cycle = getAbsenCycleInfo(h.tanggal, empCutoff);
                       const key = `${email}_${cycle.bulanTahun}`;
                       ongkirMap.set(key, (ongkirMap.get(key) || 0) + nominal);
                       if (r._isNewOngkirSystem) {
                           const isMasukGaji = typeof ongkirConfig?.masukGaji === "boolean" ? ongkirConfig.masukGaji : Boolean(r._ongkirMasukGaji);
                           if (isMasukGaji) ongkirMasukGajiMap.set(key, (ongkirMasukGajiMap.get(key) || 0) + nominal);
                       }
                   });
               }
           });
       }

       // Tangani juga ongkir dari Pemasukan Harian (opsional jika user input ongkir di sana)
       if (Array.isArray(h.rowsHarian)) {
           h.rowsHarian.forEach((r: any) => {
               if (r._ongkir && r.diantarOleh) {
                   const email = r.diantarOleh.toLowerCase().trim();
                   if (isPegawaiNonaktif(email) || !mergedMap.has(email)) return;

                   const empCutoff = getEmployeeCutoff(email);
                   const cycle = getAbsenCycleInfo(h.tanggal, empCutoff);
                   const bulanTahun = cycle.bulanTahun;
                   const key = `${email}_${bulanTahun}`;
                   const nominalAsli = toInt(r._ongkir);

                   if (nominalAsli > 0) {
                       if (r._isNewOngkirSystem) {
                           const pegawaiNominal = ongkirPengantarTersimpan(r) ?? 0;

                           ongkirMap.set(key, (ongkirMap.get(key) || 0) + pegawaiNominal);

                           const isMasukGaji = typeof ongkirConfig?.masukGaji === "boolean" ? ongkirConfig.masukGaji : Boolean(r._ongkirMasukGaji);
                           if (isMasukGaji) {
                               ongkirMasukGajiMap.set(key, (ongkirMasukGajiMap.get(key) || 0) + pegawaiNominal);
                           }
                       } else {
                           ongkirMap.set(key, (ongkirMap.get(key) || 0) + nominalAsli);
                       }
                   }
               }
           });
       }
    });

    // 2. Kalkulasi Denda Keterlambatan Absen Masuk Otomatis dari log_absensi (mengikuti siklus per pegawai)
    const latePenaltyMap = new Map<string, number>(); // key: `email_MM/YY`, value: total late denda
    const latePenaltyItemsMap = new Map<string, any[]>(); // key: `email_MM/YY`, value: array of denda items

    const toleransiCfg = absenConfig.waktuToleransi ?? 15;
    const durasiBlokCfg = absenConfig.durasiWaktuPotongan ?? 15;
    const nominalDendaCfg = absenConfig.nominalDenda ?? 1500;

    logAbsensi.forEach((l: any) => {
      if (l.jenisAbsen === "Masuk" && l.email && l.tanggal) {
        const em = l.email.toLowerCase().trim();
        if (isSuperAdminOrOwnerEmail(em) || isPegawaiNonaktif(em) || !mergedMap.has(em)) return;

        const empCutoff = getEmployeeCutoff(em);
        const cycle = getAbsenCycleInfo(l.tanggal, empCutoff);
        const bulanTahun = cycle.bulanTahun;
        const key = `${em}_${bulanTahun}`;

        let denda = 0;
        let lateM = 0;
        let effLate = 0;

        if (typeof l.denda === "number" && typeof l.lateMinutes === "number") {
          denda = l.denda;
          lateM = l.lateMinutes;
          effLate = l.effectiveLate || Math.max(0, lateM - (l.toleransi ?? toleransiCfg));
        } else if (l.waktu) {
          const timePart = l.waktu.split(" - ")[0];
          const [jam, menit] = timePart.split(":").map(Number);
          const waktuAbsenMinutes = (jam || 0) * 60 + (menit || 0);
          const shiftStr = String(l.shift || "").toLowerCase();
          const shiftStartMinutes = shiftStr.includes("sore") ? 15 * 60 : 10 * 60;
          lateM = Math.max(0, waktuAbsenMinutes - shiftStartMinutes);

          if (lateM > toleransiCfg) {
            effLate = lateM - toleransiCfg;
            const blockDenda = Math.ceil(effLate / durasiBlokCfg);
            denda = blockDenda * nominalDendaCfg;
          }
        }

        if (denda > 0) {
          latePenaltyMap.set(key, (latePenaltyMap.get(key) || 0) + denda);

          const timeDisplay = l.waktu ? l.waktu.split(" - ")[0] : "";
          const shiftDisplay = l.shift || "Shift Pagi";
          const idempKey = `lateCheckin_${em}_${l.tanggal}_${shiftDisplay.replace(/\s+/g, '')}`;

          const item = {
            id: l.id || `late_${l.tanggal}_${em}`,
            nominal: denda,
            ket: `[Auto-Sistem] Telat absen masuk (${timeDisplay}) - Telat ${lateM}m (efektif ${effLate}m). Shift: ${shiftDisplay}`,
            photoUrl: l.photoUrl || null,
            dateStr: l.timestamp || new Date().toISOString(),
            _isAutoSistem: true,
            _idempKey: idempKey,
            _lateMinutes: lateM,
            _effectiveLate: effLate,
            _shift: shiftDisplay,
            _waktuAbsen: l.waktu,
            _tanggalAbsen: l.tanggal,
            isDibatalkan: false
          };

          if (!latePenaltyItemsMap.has(key)) {
            latePenaltyItemsMap.set(key, []);
          }
          const existingList = latePenaltyItemsMap.get(key)!;
          if (!existingList.some(x => x._idempKey === idempKey)) {
            existingList.push(item);
          }
        }
      }
    });

    // 3. Calculate auto-penalties for missing checkouts (mengikuti siklus per pegawai)
    const penaltyMap = new Map(); // key: `email_MM/YY`, value: count of missed checkouts * penalty
    const todayNorm = normalizeDateStr(toLocalYmd());

    // Pre-indeks absensi pulang O(N) untuk menghindari nested logAbsensi.find O(N^2)
    const pulangSet = new Set<string>();
    logAbsensi.forEach((o) => {
      if (o.jenisAbsen === "Pulang" && o.email && o.tanggal) {
        pulangSet.add(`${o.email.toLowerCase().trim()}|${normalizeDateStr(o.tanggal)}`);
      }
    });

    logAbsensi.forEach(l => {
        if (l.jenisAbsen === "Masuk" && l.email && l.tanggal) {
             const em = l.email.toLowerCase().trim();
             if (isSuperAdminOrOwnerEmail(em) || isPegawaiNonaktif(em) || !mergedMap.has(em)) return;

             const normLogTgl = normalizeDateStr(l.tanggal);
             // Jangan kenakan denda tidak absen pulang jika tanggalnya adalah hari ini (shift masih berjalan)
             if (normLogTgl >= todayNorm) return;

             const sameDayPulang = pulangSet.has(`${em}|${normLogTgl}`);
             if (!sameDayPulang) {
                 const empCutoff = getEmployeeCutoff(em);
                 const cycle = getAbsenCycleInfo(l.tanggal, empCutoff);
                 const bulanTahun = cycle.bulanTahun;
                 const key = `${em}_${bulanTahun}`;
                 const nominalDendaPulang = absenConfig.dendaTidakAbsenPulang ?? 40000;

                 penaltyMap.set(key, (penaltyMap.get(key) || 0) + nominalDendaPulang);

                 const shiftDisplay = l.shift || "Shift";
                 const idempKey = `missedCheckout_${em}_${normLogTgl}`;
                 const item = {
                   id: `missed_checkout_${normLogTgl}_${em}`,
                   nominal: nominalDendaPulang,
                   ket: `[Auto-Sistem] Tidak Absen Pulang (Tgl ${l.tanggal || normLogTgl}). Shift: ${shiftDisplay}`,
                   photoUrl: null,
                   dateStr: l.timestamp || new Date().toISOString(),
                   _isAutoSistem: true,
                   _isDendaPulang: true,
                   _idempKey: idempKey,
                   _tanggalAbsen: l.tanggal || normLogTgl,
                   isDibatalkan: false
                 };

                 if (!latePenaltyItemsMap.has(key)) {
                   latePenaltyItemsMap.set(key, []);
                 }
                 const existingList = latePenaltyItemsMap.get(key)!;
                 if (!existingList.some(x => x._idempKey === idempKey)) {
                   existingList.push(item);
                 }
             }
        }
    });

    gaji.forEach(g => {
      const k = g.id.toLowerCase().trim();
      if (isPegawaiNonaktif(k) || isSuperAdminOrOwnerEmail(g.id) || !mergedMap.has(k)) return;
      let records = Array.isArray(g.records) ? g.records : [];
      if (records.length === 0 && (g.gajiPokok || g.bonus || g.potongan)) {
          // Migrasi data lama on the fly
          const d = new Date();
          const empCutoff = getEmployeeCutoff(k);
          const cycle = getAbsenCycleInfo(toLocalYmd(d), empCutoff);
          const bulanTahun = normalizeBulanTahun(cycle.bulanTahun);
          records = [{
             id: `migrated-${bulanTahun}`,
             bulanTahun: bulanTahun,
             gajiPokok: Number(g.gajiPokok) || 0,
             gajiTambahan: (Number(g.bonus) || 0) > 0 ? [{ id: `tb_${Date.now()}_init`, nominal: Number(g.bonus) || 0, ket: g.ketPemasukan || g.ket || "Gaji Tambahan", status: "belum" }] : [],
             gajiPengurangan: (Number(g.potongan) || 0) > 0 ? [{ id: `pg_${Date.now()}_init`, nominal: Number(g.potongan) || 0, ket: g.ketPengeluaran || "Gaji Pengurangan", isDibatalkan: false }] : [],
             buktiTransfer: g.buktiTransfer || "",
             updatedAt: g.updatedAt || Date.now()
          }];
      } else {
          // Transform if already array but using old schema internally
          records = records.map((r: any) => {
              const normBulan = normalizeBulanTahun(r.bulanTahun);
              let tb = Array.isArray(r.gajiTambahan) ? [...r.gajiTambahan] : [];
              let pg = Array.isArray(r.gajiPengurangan) ? [...r.gajiPengurangan] : [];
              if (r.bonus && tb.length === 0) tb.push({ id: `tb_${normBulan}_init`, nominal: Number(r.bonus) || 0, ket: r.ketPemasukan || "Gaji Tambahan", status: "belum" });
              if (r.potongan && pg.length === 0) pg.push({ id: `pg_${normBulan}_init`, nominal: Number(r.potongan) || 0, ket: r.ketPengeluaran || "Gaji Pengurangan", isDibatalkan: false });

              // Ensure tb items have id and status
              tb = tb.map((t: any, idx: number) => ({
                id: t.id || `tb_${normBulan}_${idx}`,
                nominal: Number(t.nominal) || 0,
                ket: t.ket || "Gaji Tambahan",
                status: t.status === "sudah" ? "sudah" : "belum"
              }));

              const res = { ...r, bulanTahun: normBulan, gajiTambahan: tb, gajiPengurangan: pg };
              delete res.bonus;
              delete res.potongan;
              delete res.ketPemasukan;
              delete res.ketPengeluaran;
              return res;
          });
      }

      mergedMap.get(k).sourceRecords = g.records || [];
      mergedMap.get(k).records = records;
      mergedMap.get(k).gajiPokok = Number(g.gajiPokok) || 0;
      mergedMap.get(k).docGajiPokok = Number(g.gajiPokok) || 0;
      mergedMap.get(k).riwayatGajiPokok = riwayatGajiPokok(g);
    });
    // Attach ongkir yang belum tercover di records, dan rekap total
    Array.from(mergedMap.values()).forEach((p: any) => {
        const up = usersProfile.find(u => u.id?.toLowerCase().trim() === p.email?.toLowerCase().trim());
        if (up) {
            p.photoUrl = up.photoUrl || p.photoUrl || null;
            p.profileColor = up.profileColor || p.profileColor || "#0088FF";
        }
        p.cutoffDay = getEmployeeCutoff(p.email);
        if (!p.records) p.records = [];

        // Resolusi Gaji Pokok Dasar Pegawai yang cerdas dan konsisten
        let resolvedBasePokok = 0;
        for (const r of p.records) {
            const v = Number(r.gajiPokok) || 0;
            if (v > 0) { resolvedBasePokok = v; break; }
        }
        if (resolvedBasePokok === 0) {
            resolvedBasePokok = Number(p.gajiPokok) || 1500000;
        }
        // Gaji pokok sekali atur: riwayat / dokumen jadi patokan utama
        if (p.riwayatGajiPokok?.length || p.docGajiPokok) {
            resolvedBasePokok = gajiPokokBerlaku({ gajiPokok: p.docGajiPokok, riwayatGajiPokok: p.riwayatGajiPokok }, normalizeBulanTahun(getAbsenCycleInfo(getTodayYmd(), p.cutoffDay || 1).bulanTahun));
        }
        p.gajiPokok = resolvedBasePokok;

        let totalOngkir = 0;

        // Populate ongkirBulanIni, late penalties to existing records
        p.records.forEach((rec: any) => {
           rec.bulanTahun = normalizeBulanTahun(rec.bulanTahun);
           const k = `${p.email.toLowerCase()}_${rec.bulanTahun}`;
           rec.ongkirBulanIni = ongkirMap.get(k) || 0;
           rec.ongkirMasukGajiBulanIni = ongkirMasukGajiMap.get(k) || 0;
           rec.dendaAbsen = penaltyMap.get(k) || 0;
           rec.dendaTelat = latePenaltyMap.get(k) || 0;

           // Auto-merge late penalty items into rec.gajiPengurangan
           const lateItems = latePenaltyItemsMap.get(k) || [];
           let currentPg = Array.isArray(rec.gajiPengurangan) ? [...rec.gajiPengurangan] : [];

           lateItems.forEach(lateItem => {
             const existingIdx = currentPg.findIndex((x: any) => 
               x._idempKey === lateItem._idempKey || 
               (x._isAutoSistem && x.ket && x.ket.includes(lateItem._tanggalAbsen || ""))
             );
             if (existingIdx >= 0) {
               currentPg[existingIdx] = {
                 ...lateItem,
                 ...currentPg[existingIdx],
                 isDibatalkan: Boolean(currentPg[existingIdx].isDibatalkan),
                 nominal: currentPg[existingIdx].nominal !== undefined ? currentPg[existingIdx].nominal : lateItem.nominal,
                 photoUrl: currentPg[existingIdx].photoUrl || lateItem.photoUrl
               };
             } else {
               currentPg.push({
                 ...lateItem,
                 isDibatalkan: false
               });
             }
           });
           rec.gajiPengurangan = currentPg;

           // Jika record auto-generated sebelumnya sempat tersimpan 0, perbaiki ke gaji pokok pegawai
           if ((Number(rec.gajiPokok) || 0) === 0 && rec.isAutoGenerated) {
               rec.gajiPokok = resolvedBasePokok;
           }
           totalOngkir += rec.ongkirBulanIni;
           ongkirMap.delete(k); // remove processed keys
           ongkirMasukGajiMap.delete(k);
           penaltyMap.delete(k);
           latePenaltyMap.delete(k);
           latePenaltyItemsMap.delete(k);
        });

        // Any remaining keys in ongkirMap, latePenaltyMap, or penaltyMap for this specific email
        // means there is activity in a month where owner hasn't created a 'gaji record' for yet!
        // We create a stub "dummy" record automatically IF AND ONLY IF it doesn't already exist.
        const existingMonths = new Set(p.records.map((r: any) => normalizeBulanTahun(r.bulanTahun)));

        const allRemainingMonthKeys = new Set([
          ...Array.from(ongkirMap.keys()).filter(k => k.startsWith(`${p.email.toLowerCase()}_`)),
          ...Array.from(latePenaltyMap.keys()).filter(k => k.startsWith(`${p.email.toLowerCase()}_`)),
          ...Array.from(penaltyMap.keys()).filter(k => k.startsWith(`${p.email.toLowerCase()}_`))
        ]);

        allRemainingMonthKeys.forEach((key) => {
           const rawMonth = key.split("_")[1];
           const bTahun = normalizeBulanTahun(rawMonth);

           if (existingMonths.has(bTahun)) {
             // Already covered, just delete the map keys
             ongkirMap.delete(key);
             ongkirMasukGajiMap.delete(key);
             penaltyMap.delete(key);
             latePenaltyMap.delete(key);
             latePenaltyItemsMap.delete(key);
             return;
           }
           existingMonths.add(bTahun);

           const valOngkir = ongkirMap.get(key) || 0;
           const valMasukGaji = ongkirMasukGajiMap.get(key) || 0;
           const lateItems = (latePenaltyItemsMap.get(key) || []).map(li => ({ ...li, isDibatalkan: false }));
           const valLate = latePenaltyMap.get(key) || 0;
           const valPenaltyPulang = penaltyMap.get(key) || 0;

           p.records.push({
               id: `auto-rec-${bTahun}`,
               bulanTahun: bTahun,
               gajiPokok: resolvedBasePokok,
               gajiTambahan: [],
               gajiPengurangan: [...lateItems],
               buktiTransfer: "",
               ongkirBulanIni: valOngkir,
               ongkirMasukGajiBulanIni: valMasukGaji,
               dendaAbsen: valPenaltyPulang,
               dendaTelat: valLate,
               isAutoGenerated: true
           });
           totalOngkir += valOngkir;
           ongkirMap.delete(key);
           ongkirMasukGajiMap.delete(key);
           penaltyMap.delete(key);
           latePenaltyMap.delete(key);
           latePenaltyItemsMap.delete(key);
        });

        // Rekap untuk PieChart Nanti
        p.totalOngkirGlobal = totalOngkir;
        p.totalPokok = p.records.reduce((acc: number, r: any) => acc + (Number(r.gajiPokok)||0), 0);
        p.totalBonus = p.records.reduce((acc: number, r: any) => acc + (r.gajiTambahan?.reduce((sum: number, t: any) => sum + (Number(t.nominal) || 0), 0) || 0), 0);
        p.totalPotongan = p.records.reduce((acc: number, r: any) => acc + (r.gajiPengurangan?.filter((pg: any) => !pg.isDibatalkan).reduce((sum: number, pg: any) => sum + (Number(pg.nominal) || 0), 0) || 0), 0);
        p.grandTotalPendapatan = p.totalPokok + p.totalBonus + p.totalOngkirGlobal - p.totalPotongan;

        // Re-sort records by bulantahun (assuming "MM/YY") so new stub records appear correctly
        p.records.sort((a: any, b: any) => {
           const [ma, ya] = (a.bulanTahun || "").split("/");
           const [mb, yb] = (b.bulanTahun || "").split("/");
           const da = new Date(2000 + parseInt(ya), parseInt(ma) - 1);
           const db = new Date(2000 + parseInt(yb), parseInt(mb) - 1);
           return db.getTime() - da.getTime();
        });
    });

    return Array.from(mergedMap.values()).filter((p: any) => !isPegawaiNonaktif(p.email));
  }, [logs, gaji, usersProfile, history, logAbsensi, ongkirConfig, absenConfig]);

  const groupedByMonth = useMemo(() => {
      const map = new Map<string, any[]>();
      pegawaiData.forEach((p: any) => {
         p.records?.forEach((r: any) => {
             const normBulan = normalizeBulanTahun(r.bulanTahun);
             if (!map.has(normBulan)) map.set(normBulan, []);
             map.get(normBulan)!.push({ email: p.email, photoUrl: p.photoUrl, profileColor: p.profileColor, cutoffDay: p.cutoffDay, ...r });
         });
      });
      return Array.from(map.entries()).sort((a,b) => {
         const [ma, ya] = a[0].split("/");
         const [mb, yb] = b[0].split("/");
         return new Date(2000 + parseInt(yb), parseInt(mb)-1).getTime() - new Date(2000 + parseInt(ya), parseInt(ma)-1).getTime();
      });
  }, [pegawaiData]);

  // Ongkir antar per pegawai per tanggal (SSOT dengan status bayar ongkir)
  const pembayaranOngkir = usePembayaranOngkir({ aktif: isOwner });
  const [ongkirSheetEmail, setOngkirSheetEmail] = useState<string | null>(null);
  const cekLewatGaji = useMemo(
    () =>
      buatCekLewatGaji({
        masukGajiSekarang: Boolean(ongkirConfig?.masukGaji),
        cutoffDay: getEmployeeCutoff,
        records: (email) => ((gaji.find((g: any) => String(g.id).toLowerCase().trim() === email) as any)?.records as any[]) || [],
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [ongkirConfig?.masukGaji, gaji, usersProfile, absenConfig]
  );
  const petaOngkir = useMemo(
    () => kumpulkanOngkir(history, { dari: ongkirStart, sampai: ongkirEnd, abaikan: isPegawaiNonaktif, lewatGaji: cekLewatGaji }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [history, ongkirStart, ongkirEnd, usersProfile, isUsersLoaded, cekLewatGaji]
  );

  // Memoized delivery fee (ongkir) report by date range
  const ongkirReport = useMemo(() => {
     return Array.from(petaOngkir.entries())
       .map(([email, hari]) => {
         const profile = usersProfile.find(u => u.id.toLowerCase().trim() === email);
         const ring = ringkasOngkir(hari, pembayaranBerlaku(pembayaranOngkir, email));
         return {
             email,
             name: email.split("@")[0],
             total: ring.total,
             ring,
             photoUrl: profile?.photoUrl || null,
             profileColor: profile?.profileColor || "#0088FF"
         };
     }).sort((a, b) => b.total - a.total);
  }, [petaOngkir, pembayaranOngkir, usersProfile]);
  const totalBelumOngkir = ongkirReport.reduce((a, x) => a + x.ring.belum, 0);

  // Never delete financial history based on missing/cached user profiles.

  // Auto-persist ongkir stub records to Firestore when detected
  const autoPersistedRef = React.useRef<Set<string>>(new Set());

  useEffect(() => {
    // Guard: don't run if gaji hasn't loaded yet to avoid resetting existing data
    if (!isOwner || !isGajiLoaded) return;
    if (pegawaiData.length === 0) return;

    pegawaiData.forEach(async (p: any) => {
      const autoRecords = p.records?.filter((r: any) => r.isAutoGenerated);
      if (!autoRecords || autoRecords.length === 0) return;

      // Debounce: skip if we've already persisted for this employee in this session
      const persistKey = `${p.email}_${autoRecords.map((r: any) => r.bulanTahun).join(',')}`;
      if (autoPersistedRef.current.has(persistKey)) return;

      autoPersistedRef.current.add(persistKey);
      try {
      await runSalaryTransaction(db, async transaction => {
      const salaryRef = doc(db, "gaji_pegawai", p.email);
      const salarySnap = await transaction.get(salaryRef);
      // Read salary records inside the transaction, never from a UI snapshot.
      const existingGajiDoc = salarySnap.data();
      const existingRecords: any[] = existingGajiDoc?.records || [];

      // Determine robust base salary
      let basePokok = Number(existingGajiDoc?.gajiPokok) || 0;
      if (basePokok === 0) {
        for (const r of existingRecords) {
          const v = Number(r.gajiPokok) || 0;
          if (v > 0) { basePokok = v; break; }
        }
      }
      if (basePokok === 0) basePokok = Number(existingGajiDoc?.gajiPokok) || 1500000;

      // Only add stubs for months that have NO existing record at all, and repair 0 gajiPokok
      let needsUpdate = false;
      const updatedRecords = existingRecords.map((r: any) => {
        if ((Number(r.gajiPokok) || 0) === 0 && r.isAutoGenerated) {
          needsUpdate = true;
          return { ...r, gajiPokok: existingGajiDoc ? gajiPokokBerlaku(existingGajiDoc, r.bulanTahun) : basePokok };
        }
        return r;
      });

      autoRecords.forEach((autoRec: any) => {
        const alreadyExists = updatedRecords.some((r: any) => normalizeBulanTahun(r.bulanTahun) === normalizeBulanTahun(autoRec.bulanTahun));
        if (!alreadyExists) {
          updatedRecords.push({
            id: autoRec.id,
            bulanTahun: autoRec.bulanTahun,
            gajiPokok: existingGajiDoc ? gajiPokokBerlaku(existingGajiDoc, autoRec.bulanTahun) : basePokok,
            gajiTambahan: autoRec.gajiTambahan || [],
            gajiPengurangan: autoRec.gajiPengurangan || [],
            buktiTransfer: "",
            updatedAt: Date.now(),
            isAutoGenerated: true
          });
          needsUpdate = true;
        }
      });

      if (needsUpdate) {
        transaction.set(salaryRef, {
          salaryRevision: (Number(salarySnap.data()?.salaryRevision) || 0) + 1,
          records: updatedRecords,
          gajiPokok: Number(existingGajiDoc?.gajiPokok) || basePokok,
          updatedAt: Date.now()
        }, { merge: true });
      }
      });
      } catch (error) {
        autoPersistedRef.current.delete(persistKey);
        console.error("Gagal menyimpan bulan gaji otomatis:", error);
      }
    });
  }, [pegawaiData, gaji, isGajiLoaded, isOwner]);

  // Batch missing checkout penalties once per employee, rather than racing
  // one transaction per historical attendance date against the same document.
  const penaltyInFlight = React.useRef(new Set<string>());
  useEffect(() => {
    if (!isOwner || !isLogAbsensiLoaded || !isGajiLoaded) return;
    const days = new Map<string, any>();
    for (const log of logAbsensi) {
      const email = String(log.email || '').toLowerCase().trim();
      if (!email || !log.tanggal) continue;
      const key = email + '_' + log.tanggal;
      const day = days.get(key) || { email, tanggal: log.tanggal, shift: '', masuk: false, pulang: false };
      if (log.jenisAbsen === 'Masuk') { day.masuk = true; day.shift = log.shift || ''; }
      if (log.jenisAbsen === 'Pulang') day.pulang = true;
      days.set(key, day);
    }
    const pending = new Map<string, any[]>();
    for (const day of days.values()) {
      // Batas absen pulang = akhir hari kerja (besok pukul JAM_GANTI_HARI), sama dengan pembukuan:
      // pegawai yang pulang 03:00–05:59 masih di hari kerja yang sama, jangan didenda lebih dulu.
      const awalHari = dariYmd(day.tanggal);
      if (!awalHari) continue;
      const deadline = new Date(awalHari.getFullYear(), awalHari.getMonth(), awalHari.getDate() + 1, JAM_GANTI_HARI);
      if (!day.masuk || day.pulang || new Date() < deadline) continue;
      const idempKey = 'noCheckOut_' + day.email + '_' + day.tanggal;
      const stored = gaji.find(g => g.id.toLowerCase().trim() === day.email);
      if (stored?.records?.some((r: any) => r.gajiPengurangan?.some((p: any) => p._idempKey === idempKey))) continue;
      const items = pending.get(day.email) || [];
      items.push({ ...day, idempKey });
      pending.set(day.email, items);
    }
    for (const [email, entries] of pending) {
      if (penaltyInFlight.current.has(email)) continue;
      penaltyInFlight.current.add(email);
      const ref = doc(db, 'gaji_pegawai', email);
      void runSalaryTransaction(db, async transaction => {
        const snap = await transaction.get(ref);
        const data = snap.data() || {};
        const records = Array.isArray(data.records) ? data.records.map((r: any) => ({ ...r })) : [];
        const basePokok = Number(data.gajiPokok) || Number(records.find((r: any) => Number(r.gajiPokok) > 0)?.gajiPokok) || 1500000;
        let changed = false;
        for (const entry of entries) {
          if (records.some((r: any) => r.gajiPengurangan?.some((p: any) => p._idempKey === entry.idempKey))) continue;
          const month = normalizeBulanTahun(getAbsenCycleInfo(entry.tanggal, getEmployeeCutoff(email)).bulanTahun);
          let record = records.find((r: any) => normalizeBulanTahun(r.bulanTahun) === month);
          if (!record) {
            record = { id: 'rec-auto-' + month, bulanTahun: month, gajiPokok: gajiPokokBerlaku(data, month), gajiTambahan: [], gajiPengurangan: [], isAutoGenerated: true };
            records.push(record);
          }
          if (statusGaji(record) !== "terbuka") continue; // bulan arsip / sudah tutup buku: tidak ditambah denda
          record.gajiPengurangan = [...(record.gajiPengurangan || []), {
            id: entry.idempKey, _idempKey: entry.idempKey, _isAutoSistem: true, _isDendaPulang: true,
            _tanggalAbsen: entry.tanggal, nominal: absenConfig.dendaTidakAbsenPulang ?? 40000,
            ket: '[Auto-Sistem] Tidak absen pulang tanggal ' + entry.tanggal + '. Shift: ' + entry.shift,
            dateStr: new Date().toISOString(), isDibatalkan: false
          }];
          changed = true;
        }
        if (changed) transaction.set(ref, { records, gajiPokok: basePokok, salaryRevision: (Number(data.salaryRevision) || 0) + 1, updatedAt: Date.now() }, { merge: true });
      }).catch(error => console.error('Gagal menyimpan denda pulang:', error))
        .finally(() => penaltyInFlight.current.delete(email));
    }
  }, [logAbsensi, gaji, isOwner, isLogAbsensiLoaded, isGajiLoaded, absenConfig, usersProfile]);

  /** Tutup buku (snapshot dibekukan) atau buka kunci satu bulan gaji, lalu sinkronkan ke Transaksi. */
  const handleTutupBuku = async (email: string, bulanTahun: string, tutup: any | null) => {
    const em = String(email || "").toLowerCase().trim();
    const bt = normalizeBulanTahun(bulanTahun);
    if (!isOwner) throw new Error("Hanya super admin yang dapat menutup buku gaji.");
    if (isArsipGaji(bt)) throw new Error("Bulan arsip tidak bisa diubah.");
    const ref = doc(db, "gaji_pegawai", em);
    let hasil: any[] = [];
    await runSalaryTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const records = (Array.isArray(snap.data()?.records) ? snap.data()!.records : []).map((r: any) => ({ ...r }));
      const i = records.findIndex((r: any) => normalizeBulanTahun(r.bulanTahun) === bt);
      if (i < 0) throw new Error("Bulan gaji belum tersimpan. Simpan dulu sebelum tutup buku.");
      if (tutup && records[i].tutupBuku) { hasil = records; return; }
      if (tutup) {
        records[i] = terapkanTunjangan(records[i]);
        records[i].tutupBuku = { ...tutup, ...hitungGaji(records[i]) };
      } else delete records[i].tutupBuku;
      hasil = records;
      tx.set(ref, { records, salaryRevision: (Number(snap.data()?.salaryRevision) || 0) + 1, updatedAt: Date.now() }, { merge: true });
    });
    await sinkronGajiKeTransaksi(em, hasil);
  };

  // Sekali per buka halaman (owner): tutup otomatis bulan yang lewat masa tenggang, lalu sinkronkan
  // catatan gaji ke Transaksi (termasuk pegawai nonaktif — riwayat uang keluar tidak boleh hilang).
  const sinkronAwal = React.useRef(false);
  useEffect(() => {
    if (!isOwner || sinkronAwal.current || !isGajiLoaded || !isUsersLoaded || gaji.length === 0) return;
    sinkronAwal.current = true;
    const hariIni = tanggalHariKerja();
    const oleh = auth.currentUser?.email || "sistem";
    const hidup = new Map<string, any[]>(pegawaiData.map((p: any) => [String(p.email).toLowerCase().trim(), p.records || []]));
    (async () => {
      for (const g of gaji) {
        const em = String(g.id || "").toLowerCase().trim();
        if (!em || isSuperAdminOrOwnerEmail(em)) continue;
        try {
          const cutoff = getEmployeeCutoff(em);
          const telat = (Array.isArray(g.records) ? g.records : []).filter((r: any) =>
            statusGaji(r) === "terbuka" && tanggalTutupOtomatis(r.bulanTahun, cutoff) < hariIni);
          for (const r of telat) {
            const lengkap = (hidup.get(em) || []).find((x: any) => normalizeBulanTahun(x.bulanTahun) === normalizeBulanTahun(r.bulanTahun)) || r;
            await handleTutupBuku(em, r.bulanTahun, buatTutupBuku(lengkap, oleh, true, tanggalTutupOtomatis(r.bulanTahun, cutoff)));
          }
          if (telat.length === 0) await sinkronGajiKeTransaksi(em, g.records || []);
        } catch (e) {
          console.error("Sinkron gaji " + em + ":", e);
        }
      }
      await sinkronIku().catch((e) => console.warn("[iku]", e));
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOwner, isGajiLoaded, isUsersLoaded, gaji.length, pegawaiData]);

  const handleSaveGaji = async (email: string, records: any[], sourceRecords: any[], baseline: any[]) => {
      try {
        const cleanEmail = String(email || "").toLowerCase().trim();
        if (!cleanEmail) {
          throw new Error("Email pegawai tidak valid.");
        }
        if (!isOwner) throw new Error("Hanya super admin yang dapat mengubah gaji.");

        const docRef = doc(db, "gaji_pegawai", cleanEmail);
        let tersimpan: any[] = [];
        await runSalaryTransaction(db, async transaction => {
        const docSnap = await transaction.get(docRef);

        let dbRecords: any[] = [];
        let latestGajiPokok = 0;

        if (docSnap.exists()) {
          const dData = docSnap.data();
          dbRecords = Array.isArray(dData.records) ? dData.records : [];
          latestGajiPokok = Number(dData.gajiPokok) || 0;
        }

        const finalRecordsToSave = mergeSalaryEdits(sourceRecords, baseline, records, dbRecords).map((r: any) => (r.iku ? terapkanTunjangan(r) : r));
        tersimpan = finalRecordsToSave;
        latestGajiPokok = latestGajiPokok || Number(finalRecordsToSave[0]?.gajiPokok) || 1500000;

        transaction.set(docRef, {
          salaryRevision: (Number(docSnap.data()?.salaryRevision) || 0) + 1,
          records: finalRecordsToSave,
          gajiPokok: latestGajiPokok,
          updatedAt: Date.now()
        }, { merge: true });

        });
        await sinkronGajiKeTransaksi(cleanEmail, tersimpan);
        alert(`✅ Gaji ${cleanEmail.split("@")[0]} berhasil disimpan!`);
      } catch (err: any) {
        console.error("Gagal menyimpan gaji pegawai:", err);
        alert(`Gagal menyimpan gaji: ${err?.message || "Terjadi kesalahan jaringan."}`);
        throw err;
      }
  };

  /** Gaji pokok sekali atur: berlaku mulai bulan `dari` untuk semua bulan terbuka (kecuali yang diubah khusus). */
  const handleUbahGajiPokok = async (email: string, nominal: number, dari: string) => {
    if (!isOwner) throw new Error("Hanya super admin yang dapat mengubah gaji.");
    if (!(nominal > 0)) throw new Error("Nominal gaji pokok belum diisi.");
    const em = String(email || "").toLowerCase().trim();
    const bt = normalizeBulanTahun(dari);
    const btIni = normalizeBulanTahun(getAbsenCycleInfo(getTodayYmd(), getEmployeeCutoff(em)).bulanTahun);
    const ref = doc(db, "gaji_pegawai", em);
    await runSalaryTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const x: any = snap.data() || {};
      let riwayat = riwayatGajiPokok(x).filter((r) => r.dari !== bt);
      if (!riwayat.length && Number(x.gajiPokok) > 0 && Number(x.gajiPokok) !== nominal && urutBulan(bt) > urutBulan(GAJI_SATU_JALUR_SEJAK))
        riwayat.push({ dari: GAJI_SATU_JALUR_SEJAK, nominal: Number(x.gajiPokok), ts: Date.now(), oleh: "awal" });
      riwayat = [...riwayat, { dari: bt, nominal, ts: Date.now(), oleh: auth.currentUser?.email || "owner" }].sort((a, b) => urutBulan(a.dari) - urutBulan(b.dari));
      const records = (Array.isArray(x.records) ? x.records : []).map((r: any) => {
        if (statusGaji(r) !== "terbuka" || r.pokokKhusus || urutBulan(r.bulanTahun) < urutBulan(bt)) return r;
        return terapkanTunjangan({ ...r, gajiPokok: nominal });
      });
      tx.set(ref, {
        records,
        riwayatGajiPokok: riwayat,
        gajiPokok: gajiPokokBerlaku({ gajiPokok: x.gajiPokok, riwayatGajiPokok: riwayat }, btIni),
        salaryRevision: (Number(x.salaryRevision) || 0) + 1,
        updatedAt: Date.now(),
      }, { merge: true });
    });
    notify(`Gaji pokok ${em.split("@")[0]} mulai ${bt}: ${rupiah(nominal)}`, "positive");
  };

  // ======================= RINGKASAN (owner) =======================
  const [tabDash, setTabDash] = useState<"RINGKASAN" | "ABSENSI" | "GAJI" | "AKUN">("RINGKASAN");
  const mac = useDesktopMac();
  const { terlihat: panelKanan } = useInspector();
  // Detail gaji satu pegawai (lembar) — dari Ringkasan & tab Gaji
  const [gajiBuka, setGajiBuka] = useState<string | null>(null);
  // Desktop: baris absensi terpilih (detail di panel kanan); HP: bulan absensi yang dibuka (lembar)
  const [absenPilih, setAbsenPilih] = useState<any | null>(null);
  const [bulanBuka, setBulanBuka] = useState<string | null>(null);
  // Akun: detail akun (HP) & form akun baru (lembar)
  const [akunBuka, setAkunBuka] = useState<string | null>(null);
  const [formAkunBuka, setFormAkunBuka] = useState(false);
  const hariIni = normalizeDateStr(tanggalHariKerja());
  const labelHariIni = new Date(`${tanggalHariKerja()}T12:00:00`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });

  /** Menit telat absen masuk (0 bila tepat waktu / dalam toleransi) — aturan sama dengan denda otomatis. */
  const telatMenit = (l: any): number => {
    if (!l) return 0;
    if (typeof l.denda === "number" && typeof l.lateMinutes === "number") return l.denda > 0 ? l.lateMinutes : 0;
    if (!l.waktu) return 0;
    const [jam, menit] = jamDari(l.waktu).split(":").map(Number);
    const mulai = String(l.shift || "").toLowerCase().includes("sore") ? 15 * 60 : 10 * 60;
    const lateM = Math.max(0, (jam || 0) * 60 + (menit || 0) - mulai);
    return lateM > (absenConfig.waktuToleransi ?? 15) ? lateM : 0;
  };

  const statusHariIni = useMemo(() => {
    const urut: Record<string, number> = { belum: 0, kerja: 1, pulang: 2, libur: 3 };
    return activeEmployees
      .map((u) => {
        const em = u.id.toLowerCase().trim();
        const hari = logAbsensi.filter((l) => l.email?.toLowerCase().trim() === em && normalizeDateStr(l.tanggal) === hariIni);
        const masuk = hari.find((l) => l.jenisAbsen === "Masuk");
        const pulang = hari.find((l) => l.jenisAbsen === "Pulang");
        const libur = hari.some((l) => l.jenisAbsen === "Libur");
        const state: "belum" | "kerja" | "pulang" | "libur" = libur ? "libur" : pulang ? "pulang" : masuk ? "kerja" : "belum";
        return { email: u.id, photoUrl: u.photoUrl, profileColor: u.profileColor, masuk, pulang, state, telat: telatMenit(masuk) };
      })
      .sort((a, b) => urut[a.state] - urut[b.state] || a.email.localeCompare(b.email));
  }, [activeEmployees, logAbsensi, hariIni, absenConfig]);
  const hitungStatus = (s: string) => statusHariIni.filter((x) => x.state === s).length;

  /** Gaji periode berjalan tiap pegawai (siklus cutoff masing-masing). */
  const gajiPeriodeIni = useMemo(
    () =>
      pegawaiData.map((p: any) => {
        const cyc = getAbsenCycleInfo(getTodayYmd(), p.cutoffDay || 1);
        const bt = normalizeBulanTahun(cyc.bulanTahun);
        const rec = (p.records || []).find((r: any) => normalizeBulanTahun(r.bulanTahun) === bt);
        const d = rec ? rinciDenda(rec) : { telat: 0, pulang: 0, nominal: 0 };
        return { p, rec, periode: cyc.shortLabelPeriode, bersih: rec ? gajiBersih(rec) : Number(p.gajiPokok) || 0, ...d, ongkir: Number(rec?.ongkirBulanIni) || 0, bukti: Boolean(rec?.buktiTransfer) };
      }),
    [pegawaiData]
  );
  const totalGajiIni = gajiPeriodeIni.reduce((a, x) => a + x.bersih, 0);
  const totalTelat = gajiPeriodeIni.reduce((a, x) => a + x.telat, 0);
  const totalLupaPulang = gajiPeriodeIni.reduce((a, x) => a + x.pulang, 0);

  const bukaFotoAbsen = (s: { masuk?: any; pulang?: any }) => {
    const items: { label: string; url: string }[] = [];
    if (s.masuk?.photoUrl) items.push({ label: `Masuk · ${jamDari(s.masuk.waktu)}`, url: s.masuk.photoUrl });
    if (s.pulang?.photoUrl) items.push({ label: `Pulang · ${jamDari(s.pulang.waktu)}`, url: s.pulang.photoUrl });
    (Array.isArray(s.pulang?.evidence) ? s.pulang.evidence : []).forEach((e: any) => e?.url && items.push({ label: e.label || "Bukti", url: e.url }));
    if (items.length === 1) setPhotoPopup(items[0].url);
    else if (items.length > 1) setPhotoPopup({ title: "Foto absen hari ini", items });
  };

  const totalOngkirRentang = ongkirReport.reduce((acc, item) => acc + item.total, 0);
  const fmtTgl = (s: string) => (s ? new Date(`${s}T12:00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric" }) : "-");

  const segmenPegawai = (
    <SubTabs
      ariaLabel="Bagian dashboard pegawai"
      value={tabDash}
      onChange={setTabDash}
      options={[
        { key: "RINGKASAN", label: "Ringkasan" },
        { key: "ABSENSI", label: "Absensi" },
        { key: "GAJI", label: "Gaji" },
        ...(isOwner ? [{ key: "AKUN" as const, label: "Akun" }] : []),
      ]}
    />
  );
  const pilihanPegawai = [{ key: "all", label: `Semua pegawai (${activeEmployees.length})` }, ...activeEmployees.map((e) => ({ key: e.id, label: namaPegawai(e.id) }))];

  // Baris absensi datar (desktop: tabel per bulan)
  type BarisAbsen = { key: string; bulan: string; hari: string; email: string; shift: string; isLibur: boolean; waktuMasuk: string; waktuPulang: string; photoMasuk?: string; photoPulang?: string; evidencePulang?: any[] };
  const grupAbsen = groupedLogAbsensi.map(([bulan, weeks, totalDays, , labelPeriode]: any) => ({
    key: bulan,
    title: labelPeriode || `Bulan ${bulan}`,
    right: `${totalDays} hari tercatat`,
    rows: weeks.flatMap((w: any) =>
      Array.from(w.days.entries()).flatMap(([hari, list]: any) =>
        list.map((d: any, i: number): BarisAbsen => ({ key: `${bulan}_${hari}_${d.email}_${i}`, bulan, hari, email: d.email, shift: d.shift || "", isLibur: !!d.isLibur, waktuMasuk: d.waktuMasuk, waktuPulang: d.waktuPulang, photoMasuk: d.photoMasuk, photoPulang: d.photoPulang, evidencePulang: d.evidencePulang }))
      )
    ) as BarisAbsen[],
  }));
  const fotoAbsen = (r: BarisAbsen) => {
    const items: { label: string; url: string }[] = [];
    if (r.photoMasuk) items.push({ label: `Masuk · ${jamDari(r.waktuMasuk)}`, url: r.photoMasuk });
    if (r.photoPulang) items.push({ label: `Pulang · ${jamDari(r.waktuPulang)}`, url: r.photoPulang });
    (Array.isArray(r.evidencePulang) ? r.evidencePulang : []).forEach((e: any) => e?.url && items.push({ label: e.label || "Bukti", url: e.url }));
    return items;
  };
  const kolomAbsen: KolomData<BarisAbsen>[] = [
    { key: "hari", label: "Tanggal", width: "150px", sort: (r) => r.hari, render: (r) => <span className="text-label-2">{labelHari(r.hari)}</span> },
    { key: "pegawai", label: "Pegawai", sort: (r) => r.email, render: (r) => <span className="font-medium capitalize">{namaPegawai(r.email)}</span> },
    { key: "shift", label: "Shift", width: "150px", sort: (r) => r.shift, render: (r) => (r.isLibur ? <Pill>Libur</Pill> : <span className="text-label-2">{r.shift || "—"}</span>) },
    { key: "masuk", label: "Masuk", width: "72px", align: "right", sort: (r) => r.waktuMasuk, render: (r) => (r.isLibur ? <span className="text-label-3">—</span> : jamDari(r.waktuMasuk)) },
    {
      key: "pulang",
      label: "Pulang",
      width: "72px",
      align: "right",
      sort: (r) => r.waktuPulang,
      render: (r) => (r.isLibur ? <span className="text-label-3">—</span> : r.waktuPulang === "-" ? <span className="text-warning">Belum</span> : jamDari(r.waktuPulang)),
    },
    {
      key: "bukti",
      label: "Foto",
      width: "64px",
      align: "right",
      render: (r) => {
        const n = fotoAbsen(r).length;
        return n ? <span className="inline-flex items-center gap-1 text-tint"><Camera className="h-3.5 w-3.5" aria-hidden />{n}</span> : <span className="text-label-3">—</span>;
      },
    },
  ];

  // Gaji periode berjalan — tabel desktop & daftar HP
  type BarisGaji = (typeof gajiPeriodeIni)[number];
  const kolomGaji: KolomData<BarisGaji>[] = [
    {
      key: "pegawai",
      label: "Pegawai",
      sort: (g) => g.p.email,
      render: (g) => (
        <span className="flex min-w-0 items-center gap-2">
          <UserAvatar photoUrl={g.p.photoUrl} email={g.p.email} profileColor={g.p.profileColor} size="xs" />
          <span className="truncate font-medium capitalize">{namaPegawai(g.p.email)}</span>
        </span>
      ),
    },
    { key: "periode", label: "Periode", width: "196px", render: (g) => <span className="text-label-2">{g.periode}</span> },
    { key: "pokok", label: "Gaji pokok", width: "112px", align: "right", sort: (g) => Number(g.p.gajiPokok) || 0, render: (g) => rupiah(Number(g.p.gajiPokok) || 0) },
    {
      key: "potongan",
      label: "Potongan",
      width: "104px",
      align: "right",
      sort: (g) => g.nominal,
      render: (g) => (g.nominal > 0 ? <span className="text-warning" title={[g.telat && `telat ${g.telat}×`, g.pulang && `lupa pulang ${g.pulang}×`].filter(Boolean).join(" · ")}>−{rupiah(g.nominal)}</span> : <span className="text-label-3">—</span>),
    },
    { key: "bersih", label: "Perlu dibayar", width: "120px", align: "right", sort: (g) => g.bersih, render: (g) => <span className="font-semibold">{rupiah(g.bersih)}</span> },
    { key: "bukti", label: "Bukti TF", width: "88px", sort: (g) => (g.bukti ? 1 : 0), render: (g) => (g.bukti ? <Pill tone="positive">Ada</Pill> : <span className="text-label-2">Belum</span>) },
  ];
  const pegawaiGaji = pegawaiData.find((x: any) => x.email === gajiBuka) || null;

  // Akun
  const menuAkun = (u: any): MenuEntry[] => {
    const isOwnerAccount = u.id.toLowerCase().trim() === "owner@gmail.com";
    if (isOwnerAccount) return [{ label: "Akun pemilik dilindungi", disabled: true, onSelect: () => {} }];
    return [
      { label: u.role === "super admin" ? "Jadikan Admin" : "Jadikan Super Admin", onSelect: () => handleChangeRole(u.id, u.role === "super admin" ? "admin" : "super admin") },
      { label: u.status === "nonaktif" ? "Aktifkan akun" : "Nonaktifkan akun", onSelect: () => handleChangeStatus(u.id, u.status === "nonaktif" ? "aktif" : "nonaktif") },
      "separator",
      { label: "Hapus akun…", destructive: true, icon: <Trash2 />, onSelect: () => handleDeleteAccount(u.id) },
    ];
  };
  const akunDetail = usersProfile.find((u: any) => u.id === akunBuka) || null;

  return (
    <div className="space-y-3">
      {mac ? <ToolbarSlot>{segmenPegawai}</ToolbarSlot> : segmenPegawai}

      {/* Desktop: panel kanan bawaan = ringkasan hari ini & gaji perlu dibayar */}
      {mac && (
        <InspectorIsi bawaan>
          <div className="space-y-4 p-3">
            <section className="space-y-2">
              <Eyebrow icon={<CalendarDays />}>Hari ini · {labelHariIni}</Eyebrow>
              <div className="flex items-baseline gap-1.5">
                <span className="text-title1 tabular-nums text-label">{hitungStatus("kerja") + hitungStatus("pulang")}</span>
                <span className="text-callout text-label-2">/ {statusHariIni.length} pegawai hadir</span>
              </div>
              <ul className="divide-y divide-sep overflow-hidden rounded-tile bg-fill/40">
                {statusHariIni.map((x) => (
                  <li key={x.email} className="flex items-center gap-2 px-2.5 py-1.5">
                    <UserAvatar photoUrl={x.photoUrl} email={x.email} profileColor={x.profileColor} size="xs" />
                    <span className="min-w-0 flex-1 truncate text-callout capitalize text-label">{namaPegawai(x.email)}</span>
                    {x.state === "kerja" ? <Pill tone="tint">Bekerja</Pill> : x.state === "pulang" ? <Pill tone="positive">Pulang</Pill> : x.state === "libur" ? <Pill>Libur</Pill> : <Pill tone="neutral">Belum</Pill>}
                  </li>
                ))}
              </ul>
            </section>
            <section className="space-y-1.5 border-t border-sep pt-4">
              <Eyebrow icon={<Banknote />}>Gaji perlu dibayar</Eyebrow>
              <Amount value={totalGajiIni} size="title2" />
              {(totalTelat > 0 || totalLupaPulang > 0) && (
                <div className="flex flex-wrap gap-1.5">
                  {totalTelat > 0 && <Pill tone="warning">{totalTelat}× telat</Pill>}
                  {totalLupaPulang > 0 && <Pill tone="negative">{totalLupaPulang}× tidak absen pulang</Pill>}
                </div>
              )}
            </section>
          </div>
        </InspectorIsi>
      )}

      {/* ============ RINGKASAN ============ */}
      {tabDash === "RINGKASAN" && (() => {
        const kerjaCount = hitungStatus("kerja");
        const pulangCount = hitungStatus("pulang");
        const liburCount = hitungStatus("libur");
        const belumCount = hitungStatus("belum");
        const hadirCount = kerjaCount + pulangCount;
        const telatHariIni = statusHariIni.filter((s) => (s.telat || 0) > 0).length;
        return (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:items-stretch">
          <div className="flex flex-col gap-3">
            <SectionHeader
              className="lg:pt-0"
              title="Status pegawai hari ini"
              accessory={<button type="button" onClick={() => setTabDash("ABSENSI")} className="text-footnote font-medium text-tint">Riwayat</button>}
            />
            {statusHariIni.length === 0 ? (
              <EmptyState className="flex-1" icon={<Users />} title="Belum ada pegawai aktif">Tambahkan akun pegawai di bagian Akun.</EmptyState>
            ) : (
              <Card className="flex-1">
                <Eyebrow icon={<CalendarDays />}>Hari ini · {labelHariIni}</Eyebrow>
                <div className="mt-2 flex items-baseline gap-1.5">
                  <span className="text-display tabular-nums text-label">{hadirCount}</span>
                  <span className="text-headline font-medium text-label-2">/ {statusHariIni.length} pegawai hadir</span>
                </div>
                <p className="mt-1 text-footnote text-label-2">
                  Absensi harian otomatis reset pukul 06.00. Ketuk baris berikon kamera untuk lihat bukti foto absen.
                </p>
                {/* HP/tablet: 4 ringkasan kotak; Desktop macOS: pill sejajar ritme kartu Gaji */}
                <div className="mt-3 grid grid-cols-4 gap-2 lg:hidden">
                  {[
                    { l: "Bekerja", v: kerjaCount, t: "tint" as const },
                    { l: "Pulang", v: pulangCount, t: "positive" as const },
                    { l: "Libur", v: liburCount, t: "neutral" as const },
                    { l: "Belum", v: belumCount, t: belumCount ? ("warning" as const) : ("neutral" as const) },
                  ].map((x) => (
                    <div key={x.l} className="rounded-tile apple-tile px-2 py-2.5 text-center">
                      <TileValue tone={x.v ? x.t : "neutral"}>{x.v}</TileValue>
                      <div className="text-caption text-label-2">{x.l}</div>
                    </div>
                  ))}
                </div>
                <div className="mt-3 hidden flex-wrap gap-2 lg:flex">
                  {kerjaCount > 0 && <Pill tone="tint">{kerjaCount} bekerja</Pill>}
                  {pulangCount > 0 && <Pill tone="positive">{pulangCount} pulang</Pill>}
                  {liburCount > 0 && <Pill>{liburCount} libur</Pill>}
                  {belumCount > 0 && <Pill tone="neutral">{belumCount} belum absen</Pill>}
                  {telatHariIni > 0 && <Pill tone="warning" icon={<AlertTriangle />}>{telatHariIni} telat hari ini</Pill>}
                </div>
                <LineList className="mt-3 border-t border-sep">
                  {statusHariIni.map((s) => {
                    const ada = s.masuk?.photoUrl || s.pulang?.photoUrl;
                    const sub =
                      s.state === "belum"
                        ? "Belum absen masuk"
                        : s.state === "libur"
                        ? "Libur hari ini"
                        : `${shiftPendek(s.masuk?.shift)}masuk ${jamDari(s.masuk?.waktu)}${s.telat ? ` · telat ${s.telat} mnt` : ""}${s.pulang ? ` · pulang ${jamDari(s.pulang.waktu)}` : ""}`;
                    const pill =
                      s.state === "kerja" ? <Pill tone="tint">Bekerja</Pill> : s.state === "pulang" ? <Pill tone="positive">Pulang</Pill> : s.state === "libur" ? <Pill>Libur</Pill> : <Pill tone="neutral">Belum absen</Pill>;
                    const isi = (
                      <>
                        <UserAvatar photoUrl={s.photoUrl} email={s.email} profileColor={s.profileColor} size="sm" />
                        <div className="min-w-0 flex-1 text-left">
                          <div className="truncate text-subhead font-medium capitalize text-label">{namaPegawai(s.email)}</div>
                          <div className={`text-caption ${s.telat ? "text-warning" : "text-label-2"}`}>{sub}</div>
                        </div>
                        {pill}
                        {ada && <Camera className="h-4 w-4 shrink-0 text-label-3" aria-label="Ada foto" />}
                      </>
                    );
                    return ada ? (
                      <button key={s.email} type="button" onClick={() => bukaFotoAbsen(s)} className="flex w-full items-center gap-3 py-2.5 text-left transition-opacity active:opacity-50">{isi}</button>
                    ) : (
                      <div key={s.email} className="flex w-full items-center gap-3 py-2.5">{isi}</div>
                    );
                  })}
                </LineList>
              </Card>
            )}
          </div>

          <div className="flex flex-col gap-3">
            <SectionHeader className="lg:pt-0" title="Gaji periode berjalan" accessory={<button type="button" onClick={() => setTabDash("GAJI")} className="text-footnote font-medium text-tint">Kelola</button>} />
            <Card className="flex-1">
              <Eyebrow icon={<Banknote />}>Perlu dibayar</Eyebrow>
              <div className="mt-2"><Amount value={totalGajiIni} size="display" fitAt={15} /></div>
              <p className="mt-1 text-footnote text-label-2">Pokok + tambahan belum dibayar + ongkir (bila masuk gaji) − potongan, per siklus gaji masing-masing pegawai.</p>
              {(totalTelat > 0 || totalLupaPulang > 0) && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {totalTelat > 0 && <Pill tone="warning" icon={<AlertTriangle />}>{totalTelat}× telat masuk</Pill>}
                  {totalLupaPulang > 0 && <Pill tone="negative" icon={<AlertTriangle />}>{totalLupaPulang}× tidak absen pulang</Pill>}
                </div>
              )}
              <LineList className="mt-3 border-t border-sep">
                {gajiPeriodeIni.map((g) => (
                  <button key={g.p.email} type="button" onClick={() => setGajiBuka(g.p.email)} className="flex w-full items-center gap-3 py-2.5 text-left transition-opacity active:opacity-50">
                    <UserAvatar photoUrl={g.p.photoUrl} email={g.p.email} profileColor={g.p.profileColor} size="sm" />
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-subhead font-medium capitalize text-label">{namaPegawai(g.p.email)}</div>
                      <div className="truncate text-caption text-label-2">{g.periode}</div>
                      {g.nominal > 0 && (
                        <div className="text-caption text-warning">
                          {[g.telat && `telat ${g.telat}×`, g.pulang && `lupa pulang ${g.pulang}×`].filter(Boolean).join(" · ")} · −{rpShort(g.nominal)}
                        </div>
                      )}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-subhead font-semibold tabular-nums text-label">{rupiah(g.bersih)}</div>
                      <div className={`text-caption ${g.bukti ? "text-positive" : "text-label-2"}`}>{g.bukti ? "Ada bukti transfer" : "Belum ada bukti"}</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                  </button>
                ))}
              </LineList>
            </Card>
          </div>

          <Footnote className="lg:col-span-2">Hari kerja berganti pukul 06.00. Denda telat & tidak absen pulang dihitung otomatis dari absensi dan bisa dicoret di bagian Gaji.</Footnote>
        </div>
        );
      })()}

      {/* ============ ABSENSI ============ */}
      {tabDash === "ABSENSI" && (
        <>
          <div className="flex items-center gap-2">
            <PopUpButton label="Pegawai" value={filterPegawaiAbsen} options={pilihanPegawai} onChange={setFilterPegawaiAbsen} />
            {isLogAbsensiLoaded && <span className="text-caption text-label-2 tabular-nums">{groupedLogAbsensi.length} bulan</span>}
          </div>

          {!isLogAbsensiLoaded ? (
            <EmptyState icon={<CalendarDays />} title="Riwayat absensi belum dimuat">
              <span className="mb-3 block">Data absensi (jam & foto) dimuat saat dibutuhkan supaya hemat kuota database.</span>
              <Button onClick={loadDataAbsensi} disabled={loadingLogAbsensi}>{loadingLogAbsensi ? "Memuat…" : "Muat riwayat absensi"}</Button>
            </EmptyState>
          ) : groupedLogAbsensi.length === 0 ? (
            <EmptyState icon={<CalendarDays />} title="Belum ada riwayat absensi" />
          ) : mac ? (
            <DataTable<BarisAbsen>
              ariaLabel="Riwayat absensi"
              columns={kolomAbsen}
              groups={grupAbsen}
              rowKey={(r) => r.key}
              selectedKey={absenPilih?.key || null}
              onSelect={(r) => {
                if (panelKanan) setAbsenPilih(r);
                else {
                  const f = fotoAbsen(r);
                  if (f.length === 1) setPhotoPopup(f[0].url);
                  else if (f.length > 1) setPhotoPopup({ title: `Foto absen ${namaPegawai(r.email)}`, items: f });
                }
              }}
            />
          ) : (
            <ListGroup>
              {groupedLogAbsensi.map(([bulan, weeks, totalDays, , labelPeriode]: any) => (
                <ListRow
                  key={bulan}
                  icon={<CalendarDays />}
                  iconColor="blue"
                  title={labelPeriode || `Bulan ${bulan}`}
                  subtitle={`${totalDays} hari tercatat · ${weeks.length} minggu`}
                  onClick={() => setBulanBuka(bulan)}
                />
              ))}
            </ListGroup>
          )}
          <Footnote>Riwayat absensi per bulan kalender (sama untuk semua pegawai). {mac ? "Klik baris untuk melihat foto bukti." : "Ketuk bulan, lalu ketuk jam untuk melihat foto bukti."}</Footnote>
          {(() => {
            const g = groupedLogAbsensi.find((x: any) => x[0] === bulanBuka);
            if (!g) return null;
            const [bulan, weeks, totalDays, monthlySummary, labelPeriode] = g as any;
            return (
              <Sheet open onClose={() => setBulanBuka(null)} size="lg" variant="grouped" title={labelPeriode || `Bulan ${bulan}`} subtitle={`${totalDays} hari tercatat`}>
                <div className="space-y-4">
                  {monthlySummary && monthlySummary.size > 0 && (
                    <div className="overflow-hidden rounded-tile apple-tile">
                      <div className="grid grid-cols-[minmax(0,1fr)_repeat(3,3.25rem)] gap-1 px-3.5 py-2 text-caption font-medium text-label-2">
                        <span>Pegawai</span><span className="text-center">Pagi</span><span className="text-center">Sore</span><span className="text-center">Libur</span>
                      </div>
                      {Array.from(monthlySummary.values()).map((x: any) => (
                        <div key={x.email} className="grid grid-cols-[minmax(0,1fr)_repeat(3,3.25rem)] items-center gap-1 border-t border-sep px-3.5 py-2 text-subhead">
                          <span className="truncate capitalize text-label">{namaPegawai(x.email)}</span>
                          <span className="text-center font-semibold tabular-nums text-label">{x.pagi}</span>
                          <span className="text-center font-semibold tabular-nums text-label">{x.sore}</span>
                          <span className="text-center font-semibold tabular-nums text-label-2">{x.libur}</span>
                        </div>
                      ))}
                    </div>
                  )}
                  {weeks.map((week: any) => (
                    <section key={week.weekNum}>
                      <SectionHeader className="pt-0" title={`Minggu ${week.weekNum} · ${week.dateRange}`} />
                      <ListGroup>
                        {Array.from(week.days.entries()).map(([hari, listPegawai]: any) => (
                          <div key={hari} className="border-b border-sep px-4 py-2.5 last:border-b-0">
                            <div className="mb-1.5 text-footnote font-semibold text-label-2">{labelHari(hari)}</div>
                            <div className="space-y-1.5">
                              {listPegawai.map((pData: any, idx: number) => {
                                const r: BarisAbsen = { key: String(idx), bulan, hari, email: pData.email, shift: pData.shift || "", isLibur: !!pData.isLibur, waktuMasuk: pData.waktuMasuk, waktuPulang: pData.waktuPulang, photoMasuk: pData.photoMasuk, photoPulang: pData.photoPulang, evidencePulang: pData.evidencePulang };
                                const foto = fotoAbsen(r);
                                return (
                                  <button
                                    key={idx}
                                    type="button"
                                    disabled={!foto.length}
                                    onClick={() => (foto.length === 1 ? setPhotoPopup(foto[0].url) : setPhotoPopup({ title: `Foto absen ${namaPegawai(r.email)}`, items: foto }))}
                                    className="flex w-full items-center gap-2 rounded-control text-left disabled:cursor-default"
                                  >
                                    <span className="min-w-0 flex-1 truncate text-subhead font-medium capitalize text-label">{namaPegawai(r.email)}</span>
                                    {r.isLibur ? (
                                      <Pill>Libur</Pill>
                                    ) : (
                                      <span className="shrink-0 text-footnote tabular-nums text-label-2">
                                        {jamDari(r.waktuMasuk)} – {r.waktuPulang === "-" ? <span className="text-warning">belum pulang</span> : jamDari(r.waktuPulang)}
                                      </span>
                                    )}
                                    {foto.length > 0 && <Camera className="h-4 w-4 shrink-0 text-tint" aria-label="Lihat foto" />}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </ListGroup>
                    </section>
                  ))}
                </div>
              </Sheet>
            );
          })()}
          {mac && absenPilih && (
            <Sheet open inspector onClose={() => setAbsenPilih(null)} size="sm" variant="grouped" title={namaPegawai(absenPilih.email)} subtitle={labelHari(absenPilih.hari)}>
              <div className="space-y-3">
                <dl className="divide-y divide-sep overflow-hidden rounded-tile bg-fill/40 text-callout">
                  {[
                    ["Shift", absenPilih.isLibur ? "Libur" : absenPilih.shift || "—"],
                    ["Masuk", absenPilih.isLibur ? "—" : jamDari(absenPilih.waktuMasuk)],
                    ["Pulang", absenPilih.isLibur ? "—" : absenPilih.waktuPulang === "-" ? "Belum" : jamDari(absenPilih.waktuPulang)],
                  ].map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between gap-3 px-3 py-1.5"><dt className="text-label-2">{k}</dt><dd className="font-medium tabular-nums text-label">{v}</dd></div>
                  ))}
                </dl>
                {fotoAbsen(absenPilih).length === 0 ? (
                  <p className="text-caption text-label-2">Tidak ada foto bukti.</p>
                ) : (
                  <div className="grid grid-cols-2 gap-2">
                    {fotoAbsen(absenPilih).map((f) => (
                      <button key={f.url} type="button" onClick={() => setPhotoPopup(f.url)} className="overflow-hidden rounded-tile ring-1 ring-edge text-left">
                        <img src={f.url} alt={f.label} className="aspect-square w-full object-cover" loading="lazy" />
                        <span className="block truncate px-2 py-1 text-caption text-label-2">{f.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </Sheet>
          )}
        </>
      )}

      {/* ============ GAJI ============ */}
      {tabDash === "GAJI" && (
        <>
          {isOwner && <div className="pt-1"><PanelIkuOwner /></div>}
          <SectionHeader title="Gaji per pegawai" className="pt-1 desk:pt-0" />
          {pegawaiData.length === 0 ? (
            <EmptyState icon={<Users />} title="Belum ada pegawai" />
          ) : mac ? (
            <DataTable<BarisGaji>
              ariaLabel="Gaji per pegawai"
              columns={kolomGaji}
              groups={[{ key: "semua", title: "", rows: gajiPeriodeIni }]}
              rowKey={(g) => g.p.email}
              selectedKey={gajiBuka}
              onSelect={(g) => setGajiBuka(g.p.email)}
            />
          ) : (
            <ListGroup>
              {gajiPeriodeIni.map((g) => (
                <button key={g.p.email} type="button" onClick={() => setGajiBuka(g.p.email)} className="group/row flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill">
                  <UserAvatar photoUrl={g.p.photoUrl} email={g.p.email} profileColor={g.p.profileColor} size="md" />
                  <div className="flex min-h-[60px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-callout font-medium capitalize text-label">{namaPegawai(g.p.email)}</div>
                      <div className="text-caption text-label-2">{g.periode}</div>
                      {g.nominal > 0 && <div className="text-caption text-warning">Potongan −{rpShort(g.nominal)}</div>}
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="text-subhead font-semibold tabular-nums text-label">{rupiah(g.bersih)}</div>
                      <div className={`text-caption ${g.bukti ? "text-positive" : "text-label-2"}`}>{g.bukti ? "Ada bukti" : "Belum ada bukti"}</div>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                  </div>
                </button>
              ))}
            </ListGroup>
          )}
          {pegawaiGaji && (
            <Sheet open onClose={() => setGajiBuka(null)} size="lg" variant="grouped" title={`Gaji ${namaPegawai(pegawaiGaji.email)}`} subtitle={pegawaiGaji.email}>
              <PegawaiCard pegawai={pegawaiGaji} onSave={handleSaveGaji} onTutupBuku={handleTutupBuku} onUbahGajiPokok={handleUbahGajiPokok} isOwner={isOwner} onUpdateCutoff={handleUpdateEmployeeCutoff} />
            </Sheet>
          )}

          <div className="space-y-3 lg:grid lg:grid-cols-2 lg:items-start lg:gap-3 lg:space-y-0">
          <div>
          <SectionHeader title="Rangkuman per bulan" />
          {groupedByMonth.length === 0 ? (
            <EmptyState icon={<Banknote />} title="Belum ada riwayat gaji" />
          ) : (
            <ListGroup>
              {groupedByMonth.map(([bulan, records]) => (
                <RangkumanBulanItem key={bulan} bulan={bulan} records={records} />
              ))}
            </ListGroup>
          )}

          </div>
          <div className="space-y-3">
          <SectionHeader title="Ongkir antar pegawai" />
          <ListGroup>
            {[
              { l: "Dari", v: ongkirStart, set: setOngkirStart },
              { l: "Sampai", v: ongkirEnd, set: setOngkirEnd },
            ].map((x) => (
              <div key={x.l} className="group/row flex w-full items-center gap-3 pl-4 pr-3">
                <div className="flex min-h-[48px] min-w-0 flex-1 items-center justify-between gap-3 border-b border-sep py-1.5 group-last/row:border-b-0 desk:min-h-[36px]">
                  <span className="text-callout text-label">{x.l}</span>
                  <DateField value={x.v} onChange={x.set} ariaLabel={`${x.l} tanggal ongkir`} className="w-[184px] desk:w-[150px]" />
                </div>
              </div>
            ))}
          </ListGroup>
          {ongkirReport.length === 0 ? (
            <EmptyState icon={<Banknote />} title="Tidak ada ongkir">Belum ada antar sewa oleh pegawai pada rentang tanggal ini.</EmptyState>
          ) : (
            <Card flush>
              {ongkirReport.map((item) => (
                <button
                  key={item.email}
                  type="button"
                  onClick={() => setOngkirSheetEmail(item.email)}
                  className="group/row flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill"
                >
                  <UserAvatar photoUrl={item.photoUrl} email={item.email} name={item.name} profileColor={item.profileColor} size="md" />
                  <div className="flex min-h-[56px] min-w-0 flex-1 items-center justify-between gap-3 border-b border-sep py-2.5">
                    <span className="min-w-0">
                      <span className="block truncate text-callout font-medium capitalize text-label">{item.name}</span>
                      <span className="block truncate text-caption text-label-2"><StatusOngkir ring={item.ring} /></span>
                    </span>
                    <span className="flex shrink-0 items-center gap-1.5">
                      <span className="text-subhead font-semibold tabular-nums text-label">{rupiah(item.total)}</span>
                      <ChevronRight className="h-4 w-4 text-label-3" aria-hidden />
                    </span>
                  </div>
                </button>
              ))}
              <div className="flex items-center justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0">
                  <div className="text-subhead font-semibold text-label">Total ongkir</div>
                  <div className="truncate text-caption text-label-2">{fmtTgl(ongkirStart)} – {fmtTgl(ongkirEnd)}</div>
                </div>
                <div className="text-right">
                  <Amount value={totalOngkirRentang} size="headline" />
                  {totalBelumOngkir > 0 && <div className="text-caption tabular-nums text-warning">Belum dibayar {rupiah(totalBelumOngkir)}</div>}
                </div>
              </div>
            </Card>
          )}
          {(() => {
            const item = ongkirReport.find((x) => x.email === ongkirSheetEmail);
            if (!item) return null;
            return (
              <OngkirPegawaiSheet
                open
                onClose={() => setOngkirSheetEmail(null)}
                nama={item.name}
                email={item.email}
                dari={ongkirStart}
                sampai={ongkirEnd}
                ring={item.ring}
                riwayat={pembayaranOngkir.filter((b) => b.email === item.email)}
                bolehUbah={isOwner}
              />
            );
          })()}
          </div>
          </div>
        </>
      )}

      {/* ============ AKUN ============ */}
      {tabDash === "AKUN" && isOwner && (
        <>
          <div className="flex items-center gap-2">
            <SectionHeader title={`Akun terdaftar · ${usersProfile.length}`} className="flex-1 pt-1 desk:pt-0" />
            <Button variant="filled" size="sm" icon={<UserPlus />} onClick={() => setFormAkunBuka(true)}>Akun</Button>
          </div>
          <ListGroup>
            {usersProfile.map((u) => {
              const isOwnerAccount = u.id.toLowerCase().trim() === "owner@gmail.com";
              const nonaktif = u.status === "nonaktif";
              const p = pegawaiData.find((x: any) => x.email.toLowerCase().trim() === u.id.toLowerCase().trim());
              const peran = u.role === "super admin" ? "Super Admin" : isOwnerAccount ? "Root Owner" : "Admin";
              return (
                <ContextMenu key={u.id} items={() => menuAkun(u)} label={u.id}>
                  <div className="group/row flex w-full items-center gap-3 pl-4 pr-3">
                    <UserAvatar photoUrl={u.photoUrl} email={u.id} profileColor={u.profileColor} size="md" showStatusBadge statusBadgeActive={!nonaktif} />
                    <div className="flex min-h-[56px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2 group-last/row:border-b-0 desk:min-h-[44px]">
                      <button type="button" disabled={isOwnerAccount || mac} onClick={() => setAkunBuka(u.id)} className="min-w-0 flex-1 text-left disabled:cursor-default">
                        <span className={`block truncate text-callout font-medium ${nonaktif ? "text-label-3 line-through" : "text-label"}`}>{u.id}</span>
                        <span className="block truncate text-caption text-label-2">{peran}{p ? ` · buka aplikasi ${p.loginsCount}×` : ""}</span>
                      </button>
                      {isOwnerAccount ? <Pill tone="tint">Pemilik</Pill> : nonaktif ? <Pill tone="negative">Nonaktif</Pill> : null}
                      {/* Desktop: pop-up hak akses & status langsung di baris; Hapus lewat klik kanan */}
                      {mac && !isOwnerAccount && (
                        <>
                          <PopUpButton label={`Hak akses ${u.id}`} value={u.role || "admin"} options={[{ key: "admin", label: "Admin" }, { key: "super admin", label: "Super Admin" }]} onChange={(v) => handleChangeRole(u.id, v)} />
                          <PopUpButton label={`Status ${u.id}`} value={u.status || "aktif"} options={[{ key: "aktif", label: "Aktif" }, { key: "nonaktif", label: "Nonaktif" }]} onChange={(v) => handleChangeStatus(u.id, v)} />
                        </>
                      )}
                      {!mac && !isOwnerAccount && <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />}
                    </div>
                  </div>
                </ContextMenu>
              );
            })}
          </ListGroup>

          {/* HP: detail akun (Hak akses & Status = menu iOS, Hapus di dasar) */}
          {akunDetail && (
            <Sheet open inspector onClose={() => setAkunBuka(null)} size="sm" variant="grouped" title={namaPegawai(akunDetail.id)} subtitle={akunDetail.id}>
              <div className="space-y-5">
                <ListGroup>
                  <PickerRow<string>
                    title="Hak akses"
                    value={akunDetail.role || "admin"}
                    options={[{ key: "admin", label: "Admin", desc: "Pembukuan, monitoring, analitik pegawai" }, { key: "super admin", label: "Super Admin", desc: "Ditambah dashboard & pengaturan" }]}
                    onChange={(v) => handleChangeRole(akunDetail.id, v)}
                  />
                  <PickerRow<string>
                    title="Status"
                    value={akunDetail.status || "aktif"}
                    options={[{ key: "aktif", label: "Aktif" }, { key: "nonaktif", label: "Nonaktif", desc: "Tidak bisa masuk aplikasi" }]}
                    onChange={(v) => handleChangeStatus(akunDetail.id, v)}
                  />
                </ListGroup>
                <ListGroup>
                  <ListRow
                    icon={<Trash2 />}
                    title={isDeletingEmail === akunDetail.id ? "Menghapus…" : "Hapus akun"}
                    destructive
                    onClick={() => { handleDeleteAccount(akunDetail.id); setAkunBuka(null); }}
                  />
                </ListGroup>
                <Footnote className="px-4">Menghapus akun tidak menghapus riwayat gaji.</Footnote>
              </div>
            </Sheet>
          )}

          {/* Form akun baru (lembar) */}
          <Sheet open={formAkunBuka} onClose={() => setFormAkunBuka(false)} size="sm" variant="grouped" title="Daftarkan akun baru">
            <Card>
            <form onSubmit={handleCreateAccount} className="space-y-3">
              <TextField label="Email akun" type="email" value={newEmail} onChange={(e) => setNewEmail(e.target.value)} placeholder="pegawai@gmail.com" required autoComplete="off" />
              <TextField label="Password" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} placeholder="Minimal 6 karakter" required autoComplete="new-password" />
              <div>
                <span className="mb-1.5 block px-1 text-footnote font-medium text-label-2">Hak akses</span>
                <SubTabs size="sm" ariaLabel="Hak akses akun baru" value={newRole} onChange={setNewRole} options={[{ key: "admin", label: "Admin" }, { key: "super admin", label: "Super Admin" }]} />
              </div>
              {createError && <Notice tone="negative">{createError}</Notice>}
              {createSuccess && <Notice tone="info">{createSuccess}</Notice>}
              <Button type="submit" size="lg" block className="desk:ml-auto desk:flex" disabled={creatingAccount} icon={<UserPlus />}>
                {creatingAccount ? "Mendaftarkan…" : "Daftarkan akun"}
              </Button>
            </form>
            </Card>
          </Sheet>
          <Footnote>Super Admin bisa membuka Dashboard & Pengaturan. Akun pemilik (owner@gmail.com) dilindungi dan tidak bisa dihapus. Menghapus akun tidak menghapus riwayat gaji.</Footnote>
        </>
      )}

      {/* POPUP FOTO BUKTI */}
      {photoPopup && typeof document !== "undefined" && createPortal(
        <div className="fixed inset-0 z-[400] flex items-center justify-center p-4 font-sans">
          <div className="absolute inset-0 bg-black/75" onClick={() => setPhotoPopup(null)} />
          <div className="relative w-full max-w-sm apple-sheet rounded-sheet border border-white/50 dark:border-white/[0.12] overflow-hidden shadow-float ring-1 ring-edge animate-in zoom-in-95 duration-200 flex flex-col max-h-[85vh]">
            <button
              type="button"
              aria-label="Tutup"
              title="Tutup (Esc)"
              onClick={() => setPhotoPopup(null)}
              className="absolute top-2.5 right-2.5 w-11 h-11 flex items-center justify-center bg-black/55 text-white rounded-full hover:bg-black/70 backdrop-blur-md transition z-20"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
            {typeof photoPopup === "string" ? (
              <>
                <img src={photoPopup} alt="Bukti Absen" className="w-full object-contain" style={{ maxHeight: '70vh' }} loading="lazy" decoding="async" />
                <div className="p-4 text-center bg-surface-2 border-t border-sep shrink-0">
                  <p className="text-subhead font-semibold text-label">Foto Bukti Kehadiran</p>
                  <p className="text-caption text-label-2 mt-0.5">Disimpan secara real-time saat absen</p>
                </div>
              </>
            ) : (
              <>
                <div className="p-4 text-center bg-surface-2 border-b border-sep shrink-0">
                  <p className="text-subhead font-semibold text-label">{photoPopup.title || "Foto Bukti Kehadiran"}</p>
                  <p className="text-caption text-label-2 mt-0.5">{photoPopup.items?.length || 0} Foto Bukti Lengkap</p>
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  {photoPopup.items?.map((it: any, idx: number) => (
                    <div key={idx} className="bg-surface-2 rounded-tile p-2.5 ring-1 ring-edge">
                      <div className="text-caption font-semibold text-label mb-2 px-1 flex items-center justify-between">
                        <span>{it.label}</span>
                        <span className="text-caption2 text-label-3 tabular-nums">#{idx + 1}</span>
                      </div>
                      <div className="rounded-field overflow-hidden aspect-[4/3] bg-black">
                        <img src={it.url} alt={it.label} className="w-full h-full object-cover" loading="lazy" decoding="async" />
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </div>,
        document.body
      )}

    </div>
  );
}

/** Tombol "Sudah dibayar" satu bulan gaji: catat uang keluar ke Transaksi & kunci bulan (di luar fieldset agar tetap aktif saat terkunci). */
const PanelTutupBuku = ({ r, pegawai, isOwner, isChanged, onTutupBuku }: any) => {
    const [busy, setBusy] = useState(false);
    const st = statusGaji(r);
    const kunciOtomatis = tanggalTutupOtomatis(r.bulanTahun, pegawai.cutoffDay || 1);
    const jalankan = async (tutup: boolean) => {
        if (busy) return;
        if (tutup) {
            const s = buatTutupBuku(r, auth.currentUser?.email || "owner");
            const ok = await konfirmasi(
                `Transfer ke pegawai ${rupiah(s.bersih)}. Dicatat sebagai pengeluaran Gaji Pegawai di Transaksi ${rupiah(s.dicatat)}` +
                (s.ongkir > 0 ? ` (ongkir ${rupiah(s.ongkir)} tidak ikut, sudah tercatat di pengeluaran harian).` : ".") +
                " Gaji bulan ini jadi hanya baca.",
                { judul: `Gaji ${r.bulanTahun} sudah dibayar?`, ya: "Sudah dibayar" });
            if (!ok) return;
            setBusy(true);
            try { await onTutupBuku(pegawai.email, r.bulanTahun, s); } catch (e: any) { alert("Gagal mencatat pembayaran gaji: " + (e?.message || e)); }
            setBusy(false);
        } else {
            const ok = await konfirmasi("Catatan pengeluaran gaji bulan ini dihapus dari Transaksi & Analitik, dan angkanya bisa diubah lagi.", { judul: `Batalkan "Sudah dibayar" ${r.bulanTahun}?`, ya: "Batalkan", bahaya: true });
            if (!ok) return;
            setBusy(true);
            try { await onTutupBuku(pegawai.email, r.bulanTahun, null); } catch (e: any) { alert("Gagal membatalkan: " + (e?.message || e)); }
            setBusy(false);
        }
    };
    if (st === "arsip") {
        return <div className="border-t border-sep px-3.5 py-2.5 text-caption text-label-2">Arsip, sebelum {GAJI_SATU_JALUR_SEJAK}. Uang keluarnya tercatat di Transaksi.</div>;
    }
    if (st === "tutup") {
        return (
            <div className="flex items-center justify-between gap-3 border-t border-sep px-3.5 py-3">
                <div className="min-w-0">
                    <div className="text-subhead font-semibold text-positive">Sudah dibayar</div>
                    <div className="text-caption text-label-2">
                        {r.tutupBuku.tanggal}{r.tutupBuku.otomatis ? " (otomatis)" : ""} · masuk Transaksi <span className="font-semibold tabular-nums text-label">{rupiah(Number(r.tutupBuku.dicatat) || 0)}</span>
                    </div>
                </div>
                {isOwner && <Button variant="gray" size="sm" disabled={busy} onClick={() => jalankan(false)}>Batalkan</Button>}
            </div>
        );
    }
    return (
        <div className="space-y-1.5 border-t border-sep px-3.5 py-3">
            {isOwner && (
                <Button variant="filled" block disabled={busy || isChanged} onClick={() => jalankan(true)}>
                    {busy ? "Mencatat…" : "Sudah dibayar"}
                </Button>
            )}
            <div className="text-caption text-label-2 text-center">
                {isChanged ? "Simpan gaji dulu sebelum menandai sudah dibayar." : `Belum dibayar · otomatis dianggap dibayar ${kunciOtomatis} bila tidak ditandai.`}
            </div>
        </div>
    );
};

const PegawaiCard = ({ pegawai, onSave, onTutupBuku, onUbahGajiPokok, isOwner = false, onUpdateCutoff }: any) => {
    const [records, setRecords] = useState<any[]>(pegawai.records || []);
    const [ubahPokok, setUbahPokok] = useState(false);
    const [expandedRecordId, setExpandedRecordId] = useState<string | null>(null);
    const [isSaving, setIsSaving] = useState(false);
    const [saveSuccess, setSaveSuccess] = useState(false);
    const isDirtyRef = React.useRef(false);
    const sourceRecordsRef = React.useRef(pegawai.sourceRecords || []);
    const baselineRef = React.useRef(pegawai.records || []);

    // Sync state when DB updates ONLY IF user is not actively editing
    useEffect(() => {
        if (!isDirtyRef.current) {
            setRecords(pegawai.records || []);
            sourceRecordsRef.current = pegawai.sourceRecords || [];
            baselineRef.current = pegawai.records || [];
        }
    }, [pegawai, isSaving]);

    const handleAddRecord = () => {
        isDirtyRef.current = true;
        const newId = `rec-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`;
        const newBulanTahun = normalizeBulanTahun(getAbsenCycleInfo(getTodayYmd(), pegawai.cutoffDay || 1).bulanTahun);

        let defaultPokok = Number(pegawai.gajiPokok) || 0;
        if (defaultPokok === 0 && records.length > 0) {
            for (const r of records) {
                const v = Number(r.gajiPokok) || 0;
                if (v > 0) { defaultPokok = v; break; }
            }
        }
        if (defaultPokok === 0) defaultPokok = 1500000;

        const newRecord = {
             id: newId,
             bulanTahun: newBulanTahun,
             gajiPokok: defaultPokok,
             gajiTambahan: [],
             gajiPengurangan: [],
             buktiTransfer: ""
        };
        setRecords([newRecord, ...records]);
        setExpandedRecordId(newId);
    };

    const handleUpdateRecord = (id: string, patch: any) => {
        isDirtyRef.current = true;
        setRecords(prev => prev.map(r => r.id === id ? { ...r, ...patch } : r));
    };

    const handleDeleteRecord = async (id: string) => {
        if (await konfirmasi("Hapus rekam gaji ini?", { ya: "Hapus", bahaya: true })) {
            isDirtyRef.current = true;
            setRecords(prev => prev.filter(r => r.id !== id));
        }
    };

    const handleFileChange = (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (file) {
            isDirtyRef.current = true;
            const reader = new FileReader();
            reader.onloadend = () => handleUpdateRecord(id, { buktiTransfer: reader.result as string });
            reader.readAsDataURL(file);
        }
    };

    const isChanged = JSON.stringify(records) !== JSON.stringify(pegawai.records || []);

    const handleSave = async () => {
        if (isSaving) return;
        setIsSaving(true);
        try {
            await onSave(pegawai.email, records, sourceRecordsRef.current, baselineRef.current);
            isDirtyRef.current = false;
            setSaveSuccess(true);
            setTimeout(() => setSaveSuccess(false), 3000);
        } catch (err) {
            console.error("Save error:", err);
        } finally {
            setIsSaving(false);
        }
    };

    const todayStr = getTodayYmd();
    const empCutoff = pegawai.cutoffDay || 1;
    const currentCycle = getAbsenCycleInfo(todayStr, empCutoff);

    return (
        <fieldset disabled={isSaving} className={`min-w-0 rounded-card apple-card p-4 sm:p-5 shadow-card flex flex-col gap-3 transition ${
            isChanged ? 'ring-2 ring-warning/50' : 'ring-1 ring-edge'
        }`}>

            {/* Header User */}
            <div className="flex items-center justify-between pb-1">
                <div className="flex items-center gap-3 w-full">
                    <UserAvatar
                      photoUrl={pegawai.photoUrl}
                      email={pegawai.email}
                      profileColor={pegawai.profileColor}
                      size="xl"
                    />
                    <div className="flex-1 min-w-0">
                       <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-headline text-label truncate capitalize">{pegawai.email.split("@")[0]}</h3>
                          {saveSuccess && (
                              <Pill tone="positive">Tersimpan</Pill>
                          )}
                       </div>
                       <p className="text-footnote text-label-2 truncate">{pegawai.email}</p>
                    </div>
                    <div className="flex flex-col items-end shrink-0">
                        <span className="text-caption text-label-2">Buka aplikasi</span>
                        <span className="text-subhead font-semibold tabular-nums text-label">{pegawai.loginsCount}×</span>
                    </div>
                </div>
            </div>

            {/* Unsaved Changes Banner */}
            {isChanged && (
                <div className="flex items-center justify-between gap-2 rounded-tile bg-warning/10 px-3.5 py-2.5 text-footnote text-label dark:bg-warning/15">
                    <span className="flex min-w-0 items-center gap-1.5 truncate">
                        <AlertTriangle size={15} className="shrink-0 text-warning" /> Ada perubahan belum disimpan
                    </span>
                    <Button size="sm" onClick={handleSave} disabled={isSaving}>{isSaving ? "Menyimpan…" : "Simpan"}</Button>
                </div>
            )}

            {/* Cutoff Setting & Siklus Badge Row */}
            <div className="flex items-center justify-between gap-2 rounded-tile apple-tile px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                    <CalendarDays className="w-4 h-4 text-tint shrink-0" />
                    <div className="flex flex-col min-w-0">
                        <span className="text-caption text-label-2">Siklus berjalan · gaji {currentCycle.bulanTahun}</span>
                        <span className="text-subhead font-semibold text-label truncate">
                           {currentCycle.shortLabelPeriode}
                        </span>
                    </div>
                </div>
                {isOwner ? (
                    <div className="flex items-center gap-1.5 shrink-0">
                      <PilihField<string>
                          label="Tanggal cutoff gaji & absensi"
                          placeholder="Cutoff"
                          value={String(empCutoff)}
                          onChange={(v) => onUpdateCutoff?.(pegawai.email, Number(v))}
                          className="!h-8 !w-auto !gap-1 !px-2.5 !text-footnote !font-semibold !text-tint desk:!h-6"
                          options={[{ key: "1", label: "Tgl 1 (normal)" }, ...Array.from({ length: 30 }, (_, i) => ({ key: String(i + 2), label: `Tgl ${i + 2}` }))]}
                      />
                    </div>
                ) : (
                    <Pill tone="tint">Tgl {empCutoff}</Pill>
                )}
            </div>

            {isOwner && (() => {
                const btIni = normalizeBulanTahun(currentCycle.bulanTahun);
                const [mIni, yIni] = btIni.split("/").map(Number);
                const btDepan = mIni >= 12 ? `01/${String(yIni + 1).padStart(2, "0")}` : `${String(mIni + 1).padStart(2, "0")}/${String(yIni).padStart(2, "0")}`;
                const riwayat = pegawai.riwayatGajiPokok || [];
                const aktif = [...riwayat].reverse().find((x: any) => urutBulan(x.dari) <= urutBulan(btIni));
                return (<>
                  <button type="button" onClick={() => setUbahPokok(true)} className="flex w-full items-center justify-between gap-2 rounded-tile apple-tile px-3.5 py-2.5 text-left active:bg-fill transition-colors">
                    <span className="flex min-w-0 items-center gap-2">
                      <Banknote className="w-4 h-4 text-positive shrink-0" />
                      <span className="flex min-w-0 flex-col">
                        <span className="text-caption text-label-2 truncate">Gaji pokok{aktif ? ` · sejak ${aktif.dari}` : ""}</span>
                        <span className="text-subhead font-semibold tabular-nums text-label">{rupiah(Number(pegawai.gajiPokok) || 0)}</span>
                      </span>
                    </span>
                    <span className="text-footnote font-semibold text-tint shrink-0">Ubah</span>
                  </button>
                  <UbahGajiPokokSheet
                    open={ubahPokok}
                    nama={pegawai.email.split("@")[0]}
                    sekarang={Number(pegawai.gajiPokok) || 0}
                    pilihan={[{ bt: btIni, label: `Bulan ini · ${btIni}` }, ...(btDepan !== btIni ? [{ bt: btDepan, label: `Bulan depan · ${btDepan}` }] : [])]}
                    riwayat={riwayat}
                    onTutup={() => setUbahPokok(false)}
                    onSimpan={(nominal: number, dari: string) => onUbahGajiPokok(pegawai.email, nominal, dari)}
                  />
                </>);
            })()}

            {/* List Gaji with internal scrolling if too long */}
            <div className="flex flex-col gap-2 w-full">
                {records.length === 0 && (
                    <div className="flex-1 flex items-center justify-center rounded-tile apple-tile py-8 text-footnote text-label-2">
                        Belum ada riwayat gaji.
                    </div>
                )}
                {records.map(r => {
                    const isExpanded = expandedRecordId === r.id;
                    const totalBersih = gajiBersih(r);
                    return (
                        <div key={r.id} className="overflow-hidden rounded-tile apple-tile transition-colors w-full">
                            <div 
                                className="flex items-center justify-between gap-3 px-3.5 py-3 cursor-pointer active:bg-fill transition-colors select-none" 
                                onClick={() => setExpandedRecordId(isExpanded ? null : r.id)}
                            >
                                <span className="min-w-0">
                                    <span className="block text-subhead font-semibold text-label">Gaji bulan {r.bulanTahun}</span>
                                    <span className={`block text-caption ${statusGaji(r) === "tutup" ? "text-positive" : "text-label-2"}`}>{statusGaji(r) === "arsip" ? "Arsip · hanya baca" : statusGaji(r) === "tutup" ? `Sudah dibayar · ${r.tutupBuku.tanggal}` : r.buktiTransfer ? "Belum dibayar · ada bukti transfer" : "Belum dibayar"}</span>
                                </span>
                                <div className="flex items-center gap-2 shrink-0">
                                    <span className="text-subhead font-semibold tabular-nums text-label">{rupiah(Math.max(0, totalBersih))}</span>
                                    <ChevronDown size={16} className={`text-label-3 transition-transform ${isExpanded ? 'rotate-180' : ''}`} />
                                </div>
                            </div>

                            {isExpanded && (<>
                                <fieldset disabled={statusGaji(r) !== "terbuka"} className="min-w-0 p-3.5 border-t border-sep space-y-4 animate-in slide-in-from-top-2 duration-200 disabled:opacity-70">

                                   <div className="flex justify-between items-end gap-3 w-full">
                                      <div className="flex-1">
                                        <label className="mb-1.5 block text-footnote font-medium text-label-2">Bulan & Tahun</label>
                                        <input type="text" value={r.bulanTahun} onChange={e => handleUpdateRecord(r.id, { bulanTahun: e.target.value })} placeholder="MM/YY" className="w-full h-11 bg-surface rounded-control px-3 py-0 text-[16px] border-0 font-bold text-tint outline-none focus:ring-2 focus:ring-tint/40" />
                                      </div>
                                      <button type="button" onClick={() => handleDeleteRecord(r.id)} className="h-11 w-11 flex items-center justify-center shrink-0 bg-negative/10 text-negative rounded-full hover:bg-negative/20 transition-colors" title="Hapus Gaji Ini" aria-label="Hapus gaji ini">
                                         <Trash2 size={16} />
                                      </button>
                                   </div>

                                   <div>
                                      <div className="mb-1.5 flex items-center justify-between gap-2">
                                        <label className="block text-footnote font-medium text-label-2">Gaji Pokok</label>
                                        {statusGaji(r) === "terbuka" && (r.pokokKhusus ? (
                                          <button type="button" className="text-caption font-semibold text-tint" onClick={() => handleUpdateRecord(r.id, { pokokKhusus: false, gajiPokok: gajiPokokBerlaku({ gajiPokok: pegawai.docGajiPokok || pegawai.gajiPokok, riwayatGajiPokok: pegawai.riwayatGajiPokok }, r.bulanTahun) })}>Ikuti gaji pokok</button>
                                        ) : (
                                          <button type="button" className="text-caption font-semibold text-tint" onClick={() => handleUpdateRecord(r.id, { pokokKhusus: true })}>Ubah khusus bulan ini</button>
                                        ))}
                                      </div>
                                      {!r.pokokKhusus ? (
                                        <div className="h-11 bg-surface rounded-control px-3 flex items-center justify-between gap-2">
                                          <span className="text-[16px] font-bold tabular-nums text-label">{rupiah(toInt(r.gajiPokok))}</span>
                                          <span className="text-caption text-label-3 truncate">Dari gaji pokok</span>
                                        </div>
                                      ) : (
                                      <div className="relative">
                                        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-subhead font-semibold text-label-3">Rp</span>
                                        <input
                                          type="text"
                                          inputMode="numeric"
                                          value={r.gajiPokok === "" || r.gajiPokok === undefined || r.gajiPokok === null ? "" : formatRibuanInput(r.gajiPokok, { allowZero: true })}
                                          onChange={e => handleUpdateRecord(r.id, { gajiPokok: e.target.value.replace(/\D/g, "") })}
                                          placeholder="0"
                                          className="w-full h-11 bg-surface rounded-control pl-10 pr-3 py-0 text-[16px] border-0 font-bold tabular-nums text-label outline-none focus:ring-2 focus:ring-positive/40"
                                        />
                                      </div>
                                      )}
                                   </div>

                                   <div className="w-full space-y-2">
                                       <div className="flex items-center justify-between">
                                           <label className="block text-footnote font-medium text-label-2">Gaji Tambahan</label>
                                              <button type="button" onClick={() => {
                                                  const newTb = [...(r.gajiTambahan || []), { id: `tb_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, nominal: 0, ket: "Tambahan", status: "belum" }];
                                                  handleUpdateRecord(r.id, { gajiTambahan: newTb });
                                              }} className="min-h-[32px] text-caption2 font-bold text-positive flex items-center gap-1 bg-positive/10 hover:bg-positive/15 px-3 py-1 rounded-full transition-colors">
                                                <Plus size={12} strokeWidth={3} /> Tambah
                                              </button>
                                       </div>
                                       {(r.gajiTambahan || []).map((tb: any, i: number) => isTunjanganIku(tb) ? (
                                          <div key="iku" className="flex items-center justify-between gap-2 w-full bg-positive/10 px-3 py-2.5 rounded-field">
                                              <span className="min-w-0">
                                                  <span className="block text-footnote font-semibold text-label truncate">{tb.ket}</span>
                                                  <span className="block text-caption text-label-2">Otomatis · dibayar bersama gaji</span>
                                              </span>
                                              <span className="text-subhead font-bold tabular-nums text-positive shrink-0">+{rupiah(toInt(tb.nominal))}</span>
                                          </div>
                                       ) : (
                                          <div key={tb.id || i} className="flex flex-col gap-2 w-full bg-canvas/70 p-2.5 rounded-field border border-sep">
                                              <div className="flex gap-2 items-center w-full">
                                                  <div className="relative w-32 sm:w-36 shrink-0">
                                                    <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-caption font-semibold text-label-3">Rp</span>
                                                    <input
                                                      type="text"
                                                      inputMode="numeric"
                                                      value={tb.nominal === "" || tb.nominal === undefined || tb.nominal === null ? "" : formatRibuanInput(tb.nominal, { allowZero: true })}
                                                      onChange={e => {
                                                        const newTb = [...r.gajiTambahan];
                                                        newTb[i] = { ...newTb[i], nominal: e.target.value.replace(/\D/g, "") };
                                                        handleUpdateRecord(r.id, { gajiTambahan: newTb });
                                                      }}
                                                      className="w-full h-11 bg-surface rounded-control pl-8 pr-2.5 py-0 text-[16px] border-0 font-bold tabular-nums text-positive outline-none"
                                                      placeholder="0"
                                                    />
                                                  </div>
                                                  <input type="text" value={tb.ket} onChange={e => {
                                                      const newTb = [...r.gajiTambahan];
                                                      newTb[i] = { ...newTb[i], ket: e.target.value };
                                                      handleUpdateRecord(r.id, { gajiTambahan: newTb });
                                                  }} className="flex-1 min-w-0 h-11 bg-surface rounded-control px-3 py-0 text-[16px] border-0 font-medium text-label outline-none" placeholder="Keterangan" />
                                                  <button type="button" onClick={() => {
                                                      const newTb = r.gajiTambahan.filter((_: any, idx: number) => idx !== i);
                                                      handleUpdateRecord(r.id, { gajiTambahan: newTb });
                                                  }} className="h-11 w-11 flex items-center justify-center shrink-0 bg-negative/10 text-negative rounded-full hover:bg-negative/20 transition-colors" aria-label="Hapus tambahan">
                                                      <Trash2 size={15} />
                                                  </button>
                                              </div>
                                              <div className="flex apple-segmented p-1 rounded-full gap-1">
                                                  <button type="button" onClick={() => {
                                                      const newTb = [...r.gajiTambahan];
                                                      newTb[i] = { ...newTb[i], status: 'belum', tglDibayar: '' };
                                                      handleUpdateRecord(r.id, { gajiTambahan: newTb });
                                                  }} className={`flex-1 min-h-[36px] py-1.5 text-caption2 font-bold rounded-full transition ${tb.status !== 'sudah' ? 'apple-segmented-thumb text-warning !ring-1 !ring-warning/30' : 'text-label-2 hover:text-label'}`}>Belum Dibayar</button>
                                                  <button type="button" onClick={() => {
                                                      const newTb = [...r.gajiTambahan];
                                                      newTb[i] = { ...newTb[i], status: 'sudah', tglDibayar: newTb[i].status === 'sudah' && newTb[i].tglDibayar ? newTb[i].tglDibayar : tanggalHariKerja() };
                                                      handleUpdateRecord(r.id, { gajiTambahan: newTb });
                                                  }} className={`flex-1 min-h-[36px] py-1.5 text-caption2 font-bold rounded-full transition ${tb.status === 'sudah' ? 'apple-segmented-thumb text-positive !ring-1 !ring-positive/30' : 'text-label-2 hover:text-label'}`}>Sudah Dibayar</button>
                                              </div>
                                          </div>
                                       ))}
                                   </div>

                                   {(Boolean(r.isAutoGenerated) || r.ongkirBulanIni > 0) && (
                                     <div className="grid grid-cols-2 gap-3 w-full mt-2 mb-3">
                                        <div className="w-full">
                                           <label className="text-caption2 font-semibold uppercase tracking-wide text-tint mb-1.5 block">Total Ongkir (Otomatis)</label>
                                           <div className="w-full bg-tint/10 ring-1 ring-tint/20 rounded-field px-3 py-2 flex items-center justify-between overflow-hidden">
                                              <span className="text-subhead font-bold tabular-nums text-tint">+ {rupiah(Number(r.ongkirBulanIni || 0))}</span>
                                              <span className="text-caption2 font-semibold uppercase text-tint/70 text-right shrink-0 ml-1">Histori</span>
                                           </div>
                                        </div>
                                        <div className="w-full flex flex-col justify-end">
                                            {(Number(r.ongkirMasukGajiBulanIni) || 0) > 0 ? (
                                               <Pill tone="positive" className="w-fit uppercase">✓ Masuk Gaji</Pill>
                                            ) : (
                                               <Pill tone="neutral" className="w-fit uppercase">Tidak Masuk Gaji</Pill>
                                            )}
                                        </div>
                                     </div>
                                   )}
                                   {(() => {
                                      const dendaTelatAktif = (r.gajiPengurangan || []).filter((pg: any) => pg._isAutoSistem && !pg._isDendaPulang && !pg.isDibatalkan).reduce((sum: number, pg: any) => sum + (Number(pg.nominal) || 0), 0);
                                      const dendaAbsenAktif = (r.gajiPengurangan || []).filter((pg: any) => pg._isAutoSistem && pg._isDendaPulang && !pg.isDibatalkan).reduce((sum: number, pg: any) => sum + (Number(pg.nominal) || 0), 0);
                                      const totalDendaAktif = dendaTelatAktif + dendaAbsenAktif;
                                      if (totalDendaAktif <= 0) return null;
                                      return (
                                        <div className="w-full bg-negative/10 ring-1 ring-negative/20 rounded-tile p-3 flex items-center justify-between gap-2">
                                          <div className="flex flex-col">
                                            <span className="text-caption2 font-semibold uppercase tracking-wide text-negative">Total Denda Absensi (Otomatis)</span>
                                            <span className="text-subhead font-bold tabular-nums text-negative">- {rupiah(totalDendaAktif)}</span>
                                          </div>
                                          <Pill tone="negative" className="uppercase">
                                            {dendaTelatAktif > 0 && `Telat: -${rupiah(dendaTelatAktif)}`}
                                            {dendaTelatAktif > 0 && dendaAbsenAktif > 0 && ' · '}
                                            {dendaAbsenAktif > 0 && `Bolos/Pulang: -${rupiah(dendaAbsenAktif)}`}
                                          </Pill>
                                        </div>
                                      );
                                    })()}

                                   <div className="w-full space-y-2">
                                       <div className="flex items-center justify-between">
                                           <label className="block text-footnote font-medium text-label-2">Gaji Pengurangan</label>
                                               <button type="button" onClick={() => {
                                                   const newPg = [...(r.gajiPengurangan || []), { id: `pg_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`, nominal: 0, ket: "Pengurangan", isDibatalkan: false }];
                                                   handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                               }} className="min-h-[32px] text-caption2 font-bold text-negative flex items-center gap-1 bg-negative/10 hover:bg-negative/15 px-3 py-1 rounded-full transition-colors">
                                                 <Plus size={12} strokeWidth={3} /> Tambah
                                               </button>
                                       </div>
                                       {(r.gajiPengurangan || []).map((pg: any, i: number) => {
                                          const isCanceled = Boolean(pg.isDibatalkan);
                                          return (
                                            <div 
                                              key={pg.id || pg._idempKey || i} 
                                              className={`flex flex-col gap-2 w-full p-2.5 rounded-field border transition ${
                                                isCanceled 
                                                  ? 'bg-fill/40 border-dashed border-sep opacity-75' 
                                                  : 'bg-canvas/70 border-sep'
                                              }`}
                                            >
                                                <div className="flex gap-2 items-center w-full">
                                                    <div className="relative w-32 sm:w-36 shrink-0">
                                                      <span className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-caption font-semibold text-label-3">Rp</span>
                                                      <input
                                                        type="text"
                                                        inputMode="numeric"
                                                        value={pg.nominal === "" || pg.nominal === undefined || pg.nominal === null ? "" : formatRibuanInput(pg.nominal, { allowZero: true })}
                                                        onChange={e => {
                                                          const newPg = [...r.gajiPengurangan];
                                                          newPg[i] = { ...newPg[i], nominal: e.target.value.replace(/\D/g, "") };
                                                          handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                                        }}
                                                        className={`w-full h-11 border rounded-control pl-8 pr-2.5 py-0 text-[16px] font-bold tabular-nums outline-none transition-colors ${
                                                          isCanceled
                                                            ? 'line-through text-label-3 bg-fill border-sep'
                                                            : 'bg-surface border-transparent text-negative'
                                                        }`}
                                                        placeholder="0"
                                                      />
                                                    </div>
                                                    <input 
                                                      type="text" 
                                                      value={pg.ket} 
                                                      onChange={e => {
                                                        const newPg = [...r.gajiPengurangan];
                                                        newPg[i] = { ...newPg[i], ket: e.target.value };
                                                        handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                                      }} 
                                                      className={`flex-1 min-w-0 h-11 border rounded-control px-3 py-0 text-[16px] outline-none transition-colors ${
                                                        isCanceled
                                                          ? 'line-through text-label-3 bg-fill border-sep'
                                                          : 'bg-surface border-transparent text-label'
                                                      }`} 
                                                      placeholder="Keterangan" 
                                                    />
                                                </div>
                                                <div className="flex items-center gap-2 justify-end flex-wrap">
                                                    {pg._isAutoSistem && (
                                                      <span className="text-caption2 font-semibold uppercase tracking-wide text-warning bg-warning/10 px-2 py-0.5 rounded-icon mr-auto">
                                                        Otomatis
                                                      </span>
                                                    )}
                                                    {isCanceled && (
                                                      <span className="text-caption2 font-semibold uppercase tracking-wide text-warning bg-warning/15 px-2 py-0.5 rounded-icon mr-auto flex items-center gap-1">
                                                        <Ban size={10} /> Dicoret (Tidak Memotong Gaji)
                                                      </span>
                                                    )}
                                                    {pg.photoUrl && (
                                                      <a href={pg.photoUrl} target="_blank" rel="noreferrer" className="h-9 w-9 flex items-center justify-center shrink-0 bg-tint/10 text-tint rounded-full hover:bg-tint/20 transition-colors" title="Lihat Foto Bukti Telat">
                                                          <Camera size={14} />
                                                      </a>
                                                    )}
                                                    {isOwner && (
                                                      <>
                                                        {isCanceled ? (
                                                          <button 
                                                            type="button"
                                                            onClick={() => {
                                                              const newPg = [...r.gajiPengurangan];
                                                              newPg[i] = { ...newPg[i], isDibatalkan: false };
                                                              handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                                            }} 
                                                            className="hit-44 h-9 px-3.5 flex items-center justify-center gap-1.5 shrink-0 bg-positive/10 text-positive rounded-full hover:bg-positive/20 transition-colors text-caption2 font-bold" 
                                                            title="Lepas Coretan (Aktifkan Kembali Pemotongan)"
                                                          >
                                                              <RotateCcw size={12} /> Undo Coret
                                                          </button>
                                                        ) : (
                                                          <button 
                                                            type="button"
                                                            onClick={async () => {
                                                              const isAuto = Boolean(pg._isAutoSistem);
                                                              const ok = isAuto
                                                                ? await konfirmasi("Gaji tidak dipotong. Bisa di-undo kapan saja.", { judul: "Coret pengurangan otomatis?", ya: "Coret", bahaya: true })
                                                                : await konfirmasi("Hapus pengurangan ini?", { ya: "Hapus", bahaya: true });
                                                              if (ok) {
                                                                if (isAuto) {
                                                                  const newPg = [...r.gajiPengurangan];
                                                                  newPg[i] = { ...newPg[i], isDibatalkan: true };
                                                                  handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                                                } else {
                                                                  const newPg = r.gajiPengurangan.filter((_: any, idx: number) => idx !== i);
                                                                  handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                                                }
                                                              }
                                                            }} 
                                                            className="h-9 px-3.5 flex items-center justify-center gap-1.5 shrink-0 bg-negative/10 text-negative rounded-full hover:bg-negative/20 transition-colors text-caption2 font-bold" 
                                                            title={pg._isAutoSistem ? "Coret Pengurangan Otomatis (Bisa di-Undo)" : "Hapus Pengurangan"}
                                                          >
                                                              <Trash2 size={12} /> {pg._isAutoSistem ? "Coret" : "Hapus"}
                                                          </button>
                                                        )}
                                                        {isCanceled && !pg._isAutoSistem && (
                                                          <button 
                                                            type="button"
                                                            onClick={async () => {
                                                              if (await konfirmasi("Hapus permanen pengurangan manual ini?", { ya: "Hapus", bahaya: true })) {
                                                                const newPg = r.gajiPengurangan.filter((_: any, idx: number) => idx !== i);
                                                                handleUpdateRecord(r.id, { gajiPengurangan: newPg });
                                                              }
                                                            }} 
                                                            className="hit-44 h-9 w-9 flex items-center justify-center shrink-0 bg-fill text-label-2 hover:text-negative rounded-full transition-colors" 
                                                            title="Hapus Permanen Baris Manual"
                                                          >
                                                              <Trash2 size={12} />
                                                          </button>
                                                        )}
                                                      </>
                                                    )}
                                                </div>
                                            </div>
                                          );
                                       })}
                                   </div>

                                   {/* NEW FIELD: Gaji yang harus saya bayar */}
                                   <div className="w-full mt-4 mb-2">
                                       <label className="text-caption2 font-semibold uppercase tracking-wide text-warning mb-1.5 block">Gaji Yang Harus Saya Bayar</label>
                                       <div className="w-full bg-warning/10 ring-1 ring-warning/25 rounded-tile px-4 py-3 flex justify-between items-center gap-2">
                                           <span className="text-caption2 font-semibold text-warning/80 hidden sm:block">POKOK + TAMBAHAN + ONGKIR (JIKA AKTIF) - PENGURANGAN</span>
                                           <span className="text-caption2 font-semibold text-warning/80 sm:hidden">PK+TB+ONG-KT</span>
                                           <span className="text-headline font-bold tabular-nums text-warning shrink-0">{rupiah(Math.max(0, totalBersih))}</span>
                                       </div>
                                   </div>

                                   <div>
                                      <label className="mb-1 block text-footnote font-medium text-label-2">Bukti Transfer (Opsional)</label>
                                      <div className="mt-2 flex items-center gap-4">
                                         {r.buktiTransfer ? (
                                            <div className="relative group w-fit">
                                              <img src={r.buktiTransfer} alt="Bukti Transfer" className="h-16 w-16 object-cover rounded-field ring-1 ring-edge shadow-sm" loading="lazy" decoding="async" />
                                              <button 
                                                type="button"
                                                onClick={() => handleUpdateRecord(r.id, { buktiTransfer: "" })} 
                                                className="absolute -top-2 -right-2 bg-negative text-white rounded-full p-1 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity shadow-sm"
                                                title="Hapus gambar"
                                              >
                                                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" className="w-3 h-3"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>
                                              </button>
                                            </div>
                                         ) : (
                                            <label className="h-16 w-16 flex flex-col items-center justify-center border-2 border-dashed border-sep bg-surface rounded-field cursor-pointer hover:bg-fill transition-colors">
                                               <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6 text-label-3"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                               <input type="file" accept="image/*" onChange={(e) => handleFileChange(r.id, e)} className="hidden" />
                                            </label>
                                         )}
                                         <div className="text-caption text-label-2 max-w-[180px]">
                                            {r.buktiTransfer ? "Gambar siap disimpan." : "Upload foto bukti transfer / mutasi."}
                                         </div>
                                      </div>
                                   </div>
                                </fieldset>
                                <PanelTutupBuku r={r} pegawai={pegawai} isOwner={isOwner} isChanged={isChanged} onTutupBuku={onTutupBuku} />
                            </>)}
                        </div>
                    );
                })}
            </div>

            {/* Actions Footer */}
            <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 pt-1 w-full">
                <Button variant="gray" icon={<Plus />} onClick={handleAddRecord}>Bulan gaji</Button>
                <Button variant={isChanged ? "filled" : "tinted"} icon={<Save />} disabled={isSaving} onClick={handleSave}>
                   {isSaving ? "Menyimpan…" : isChanged ? "Simpan perubahan" : "Simpan gaji"}
                </Button>
            </div>

        </fieldset>
    );
};

const RangkumanBulanItem = ({ bulan, records }: { bulan: string, records: any[] }) => {
    const [isExpanded, setIsExpanded] = useState(false);
    // Periode header hanya ditampilkan jika semua pegawai di bulan ini memakai cutoff yang sama.
    const cycleInfo = useMemo(() => {
        const cutoffs = Array.from(new Set(records.map((r: any) => Number(r.cutoffDay) || 1)));
        return cutoffs.length === 1 ? getCycleInfoFromBulanTahun(bulan, cutoffs[0]) : null;
    }, [bulan, records]);

    const rinci = records.map((r: any) => {
       const pokok = Number(r.gajiPokok) || 0;
       const tambahan = (r.gajiTambahan || []).reduce((sum: number, t: any) => sum + (Number(t.nominal)||0), 0);
       const potongan = (r.gajiPengurangan || []).filter((pg: any) => !pg.isDibatalkan).reduce((sum: number, pg: any) => sum + (Number(pg.nominal)||0), 0);
       const ongkirMasukGaji = Number(r.ongkirMasukGajiBulanIni) || 0;
       const ongkirDisplay = Number(r.ongkirBulanIni) || 0;
       return { r, pokok, tambahan, potongan, ongkirDisplay, bersih: Math.max(0, pokok + tambahan + ongkirMasukGaji - potongan) };
    });
    const totalSatuBulan = rinci.reduce((a, x) => a + x.bersih, 0);

    return (
       <div className="group/row">
           <button type="button" onClick={() => setIsExpanded(!isExpanded)} aria-expanded={isExpanded} className="flex w-full items-center gap-3 pl-4 pr-3 text-left transition-colors active:bg-fill">
               <IconBadge color="green"><Banknote /></IconBadge>
               <div className={`flex min-h-[56px] min-w-0 flex-1 items-center gap-3 py-2.5 ${isExpanded ? "" : "border-b border-sep group-last/row:border-b-0"}`}>
                   <div className="min-w-0 flex-1">
                       <div className="truncate text-callout font-medium text-label">Gaji {namaBulanGaji(bulan)}</div>
                       <div className="truncate text-footnote text-label-2">{records.length} pegawai{cycleInfo?.shortLabelPeriode ? ` · ${cycleInfo.shortLabelPeriode}` : ""}</div>
                   </div>
                   <span className="shrink-0 text-subhead font-semibold tabular-nums text-label">{rupiah(totalSatuBulan)}</span>
                   <ChevronDown className={`h-4 w-4 shrink-0 text-label-3 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
               </div>
           </button>
           {isExpanded && (
               <div className="border-b border-sep bg-surface-2 px-4 py-1 group-last/row:border-b-0">
                   <LineList>
                       {rinci.map((x, i) => (
                           <LineItem
                               key={i}
                               label={<span className="capitalize">{namaPegawai(x.r.email)}</span>}
                               note={`Pokok ${rpShort(x.pokok)} · tambahan ${rpShort(x.tambahan)} · ongkir ${rpShort(x.ongkirDisplay)} · potongan −${rpShort(x.potongan)} · ${getCycleInfoFromBulanTahun(bulan, Number(x.r.cutoffDay) || 1).shortLabelPeriode}`}
                               value={rupiah(x.bersih)}
                           />
                       ))}
                       <LineItem label="Total bulan ini" total value={rupiah(totalSatuBulan)} />
                   </LineList>
               </div>
           )}
       </div>
    );
};
