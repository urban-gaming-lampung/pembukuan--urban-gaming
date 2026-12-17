import React, { useEffect, useMemo, useState } from "react";
import { collection, doc, getDocs, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import {
  Award,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Receipt,
  ShoppingBag,
  Sparkles,
  TrendingUp,
  Truck,
  Wallet,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { db } from "../lib/firebase";
import {
  BULAN_NAMES,
  getAbsenCycleInfo,
  getCycleInfoFromBulanTahun,
  normalizeBulanTahun,
  normalizeDateStr,
} from "../lib/absenPeriod";
import { toLocalYmd } from "../lib/dateLocal";
import { rpShort, rupiah, toInt } from "../lib/format";
import { gajiBersih, gajiPokokBerlaku, statusGaji, urutBulan } from "../lib/gajiBuku";
import { dihitungPenjualan, tanggalPenjualan, type PosSale } from "../lib/posSales";
import { bagianOngkirTersimpan, ongkirPengantarTersimpan } from "../lib/sewa";
import type { HistoryItem } from "../lib/types";
import { KartuIkuKaryawan, CincinSkor } from "./KesejahteraanGaji";
import {
  AKSEN_TILE,
  Amount,
  Card,
  ChartTip,
  DataTable,
  EmptyState,
  Eyebrow,
  ImagePreviewModal,
  InspectorIsi,
  LineItem,
  LineList,
  ListGroup,
  ListRow,
  MARK,
  Meter,
  PilihField,
  Pill,
  PopUpButton,
  SectionHeader,
  Spinner,
  SplitBar,
  StatTile,
  SubTabs,
  TileValue,
  ToolbarSlot,
  cx,
  sumbu,
  tile,
  useDesktopMac,
  useInspector,
  useTemaGrafik,
  type KolomData,
} from "../ui";

type Props = {
  userEmail: string;
  history: HistoryItem[];
  absenConfig?: {
    durasiWaktuPotongan: number;
    waktuToleransi: number;
    nominalDenda: number;
    dendaTidakAbsenPulang: number;
    tanggalMulaiHitung?: number;
  };
  ongkirConfig?: {
    pegawaiPersen: number;
    masukGaji: boolean;
  };
};

type AbsenRow = {
  id: string;
  tanggal: string;
  shift: string;
  masuk?: string;
  pulang?: string;
  telatMenit: number;
  efektifTelat: number;
  dendaTelat: number;
  lupaPulang: boolean;
  photoUrl?: string;
};

type MonthStats = {
  bt: string;
  labelPendek: string;
  labelPanjang: string;
  labelPeriode: string;
  record: any | null;
  status: "arsip" | "tutup" | "terbuka";
  pokok: number;
  bonusTotal: number;
  bonusSudah: number;
  bonusBelum: number;
  ongkirNominal: number;
  ongkirCount: number;
  potonganAktif: number;
  potonganDicoret: number;
  totalDiterima: number;
  yangDitransfer: number;
  tbItems: any[];
  pgItems: any[];
  // Kehadiran & kedisiplinan
  totalMasuk: number;
  shiftPagi: number;
  shiftSore: number;
  /** Shift Full 10–24 (format kerja 3 orang) — 0 di format 2 orang */
  shiftFull: number;
  shiftLibur: number;
  tepatWaktu: number;
  jumlahTelat: number;
  totalMenitTelat: number;
  lupaPulang: number;
  tingkatTepatWaktu: number; // 0..100
  kelengkapanAbsen: number; // 0..100
  // Operasional POS
  posNotaCount: number;
  posItemCount: number;
  // Skor performa gabungan 0..100
  skorPerforma: number;
  absenRows: AbsenRow[];
};

const labelBulanPanjang = (bt: string) => {
  const [mm, yy] = normalizeBulanTahun(bt).split("/");
  const m = parseInt(mm, 10);
  const y = 2000 + (parseInt(yy, 10) || 0);
  if (!m || m < 1 || m > 12) return bt;
  return `${BULAN_NAMES[m - 1]} ${y}`;
};

const labelBulanPendek = (bt: string) => {
  const [mm, yy] = normalizeBulanTahun(bt).split("/");
  const m = parseInt(mm, 10);
  if (!m || m < 1 || m > 12) return bt;
  return `${BULAN_NAMES[m - 1].slice(0, 3)} ${yy}`;
};

const AnalitikPegawai: React.FC<Props> = ({ userEmail, history, absenConfig, ongkirConfig }) => {
  const tema = useTemaGrafik();
  const mac = useDesktopMac();
  const { terlihat: inspTerlihat } = useInspector();
  const emailTrimmed = useMemo(() => String(userEmail || "").toLowerCase().trim(), [userEmail]);
  const shortName = useMemo(() => emailTrimmed.split("@")[0] || "pegawai", [emailTrimmed]);
  const namaTampil = useMemo(
    () => (shortName ? shortName.charAt(0).toUpperCase() + shortName.slice(1) : "Pegawai"),
    [shortName]
  );

  const [uDoc, setUDoc] = useState<any>({});
  const [gajiDoc, setGajiDoc] = useState<any>({ records: [] });
  const [logs, setLogs] = useState<any[]>([]);
  const [extraHistory, setExtraHistory] = useState<HistoryItem[]>([]);
  const [posSales, setPosSales] = useState<PosSale[]>([]);
  const [loading, setLoading] = useState(true);
  const [trendMode, setTrendMode] = useState<"penghasilan" | "disiplin">("penghasilan");
  const [showAllAbsen, setShowAllAbsen] = useState(false);
  const [previewImg, setPreviewImg] = useState<{ src: string; title: string } | null>(null);

  // Listener real-time hanya milik pegawai ini (sesuai firestore.rules isUrbanStaff)
  useEffect(() => {
    if (!emailTrimmed) return;
    setLoading(true);
    let readyCount = 0;
    const markReady = () => {
      readyCount++;
      if (readyCount >= 3) setLoading(false);
    };

    const unsubUser = onSnapshot(
      doc(db, "users", emailTrimmed),
      (snap) => {
        setUDoc(snap.exists() ? snap.data() : {});
        markReady();
      },
      (err) => {
        console.error("[AnalitikPegawai] users:", err);
        markReady();
      }
    );

    const unsubGaji = onSnapshot(
      doc(db, "gaji_pegawai", emailTrimmed),
      (snap) => {
        setGajiDoc(snap.exists() ? snap.data() : { records: [] });
        markReady();
      },
      (err) => {
        console.error("[AnalitikPegawai] gaji_pegawai:", err);
        markReady();
      }
    );

    const unsubLogs = onSnapshot(
      query(collection(db, "log_absensi"), where("email", "==", emailTrimmed)),
      (snap) => {
        setLogs(snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((l: any) => l.status !== "deleted"));
        markReady();
      },
      (err) => {
        console.error("[AnalitikPegawai] log_absensi:", err);
        markReady();
      }
    );

    // Ambil riwayat pembukuan 6 bulan terakhir agar statistik ongkir & tren 6 bulan akurat
    const enamBulanLalu = new Date();
    enamBulanLalu.setMonth(enamBulanLalu.getMonth() - 7);
    getDocs(
      query(
        collection(db, "history_pembukuan"),
        where("tanggal", ">=", toLocalYmd(enamBulanLalu)),
        orderBy("tanggal", "desc")
      )
    )
      .then((snap) => {
        setExtraHistory(snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) })));
      })
      .catch((err) => console.warn("[AnalitikPegawai] history_pembukuan:", err));

    // Ambil transaksi POS 6 bulan terakhir (hanya untuk hitung aktivitas kasir — tanpa harga modal)
    const batasTs = enamBulanLalu.getTime();
    getDocs(
      query(
        collection(db, "pos_transaksi"),
        where("ts", ">=", batasTs),
        orderBy("ts", "desc"),
        limit(1200)
      )
    )
      .then((snap) => {
        setPosSales(snap.docs.map((d) => ({ id: d.id, ...(d.data() as PosSale) })));
      })
      .catch((err) => console.warn("[AnalitikPegawai] pos_transaksi:", err));

    return () => {
      unsubUser();
      unsubGaji();
      unsubLogs();
    };
  }, [emailTrimmed]);

  const cutoffDay = useMemo(() => {
    if (typeof uDoc?.tanggalMulaiHitung === "number" && uDoc.tanggalMulaiHitung >= 1 && uDoc.tanggalMulaiHitung <= 31) {
      return uDoc.tanggalMulaiHitung;
    }
    return Number(absenConfig?.tanggalMulaiHitung) || 1;
  }, [uDoc?.tanggalMulaiHitung, absenConfig?.tanggalMulaiHitung]);

  const currentBt = useMemo(
    () => normalizeBulanTahun(getAbsenCycleInfo(toLocalYmd(), cutoffDay).bulanTahun),
    [cutoffDay]
  );

  // Gabung history live dari controller + extraHistory 6 bulan terakhir (dedup by id)
  const mergedHistory = useMemo(() => {
    const map = new Map<string, HistoryItem>();
    extraHistory.forEach((h) => map.set(h.id, h));
    history.forEach((h) => map.set(h.id, h));
    return Array.from(map.values());
  }, [history, extraHistory]);

  // Hitung statistik lengkap per bulan siklus (MM/YY) — SSOT identik dengan Pengaturan › Gaji Saya
  const byMonth = useMemo(() => {
    const toleransiCfg = absenConfig?.waktuToleransi ?? 15;
    const durasiBlokCfg = absenConfig?.durasiWaktuPotongan ?? 15;
    const nominalDendaCfg = absenConfig?.nominalDenda ?? 1500;
    const dendaPulangCfg = absenConfig?.dendaTidakAbsenPulang ?? 40000;
    const todayNorm = normalizeDateStr(toLocalYmd());

    // 1. Ongkir & jumlah antar per bulan
    const ongkirNominalMap = new Map<string, number>();
    const ongkirCountMap = new Map<string, number>();

    mergedHistory.forEach((h: any) => {
      if (!h?.tanggal) return;
      const bt = normalizeBulanTahun(getAbsenCycleInfo(h.tanggal, cutoffDay).bulanTahun);
      if (Array.isArray(h.rowsSewa)) {
        h.rowsSewa.forEach((r: any) => {
          const bagian = bagianOngkirTersimpan(r, emailTrimmed);
          if (bagian !== null) {
            ongkirNominalMap.set(bt, (ongkirNominalMap.get(bt) || 0) + bagian);
            ongkirCountMap.set(bt, (ongkirCountMap.get(bt) || 0) + 1);
          }
        });
      }
      if (Array.isArray(h.rowsHarian)) {
        h.rowsHarian.forEach((r: any) => {
          if (r?._ongkir && String(r.diantarOleh || "").toLowerCase().trim() === emailTrimmed) {
            const nominalAsli = toInt(r._ongkir);
            if (nominalAsli > 0) {
              const bagian = r._isNewOngkirSystem ? (ongkirPengantarTersimpan(r) ?? 0) : nominalAsli;
              ongkirNominalMap.set(bt, (ongkirNominalMap.get(bt) || 0) + bagian);
              ongkirCountMap.set(bt, (ongkirCountMap.get(bt) || 0) + 1);
            }
          }
        });
      }
    });

    // 2. Aktivitas POS yang dilayani oleh pegawai ini per bulan
    const posCountMap = new Map<string, { nota: number; item: number }>();
    posSales.forEach((s) => {
      if (!dihitungPenjualan(s)) return;
      const kEmail = String(s.kasir || "").toLowerCase().trim();
      const kNama = String(s.kasirNama || "").toLowerCase().trim();
      if (kEmail !== emailTrimmed && kNama !== shortName) return;
      const tgl = tanggalPenjualan(s);
      const bt = normalizeBulanTahun(getAbsenCycleInfo(tgl, cutoffDay).bulanTahun);
      const cur = posCountMap.get(bt) || { nota: 0, item: 0 };
      cur.nota += 1;
      cur.item += (s.items || []).reduce((acc, it) => acc + Math.max(0, Number(it.qty) || 0), 0);
      posCountMap.set(bt, cur);
    });

    // 3. Log absensi dikelompokkan per bulan & tanggal
    const logsPerBt = new Map<string, any[]>();
    logs.forEach((l) => {
      if (!l?.tanggal) return;
      const bt = normalizeBulanTahun(getAbsenCycleInfo(l.tanggal, cutoffDay).bulanTahun);
      const arr = logsPerBt.get(bt) || [];
      arr.push(l);
      logsPerBt.set(bt, arr);
    });

    // 4. Kumpulkan semua key bulan yang relevan (bulan berjalan + records gaji + log absensi + ongkir)
    const btSet = new Set<string>([currentBt]);
    const rawRecs: any[] = Array.isArray(gajiDoc?.records) ? gajiDoc.records : [];
    const recByBt = new Map<string, any>();
    rawRecs.forEach((r) => {
      const bt = normalizeBulanTahun(r?.bulanTahun);
      if (bt) {
        btSet.add(bt);
        recByBt.set(bt, r);
      }
    });
    logsPerBt.forEach((_, bt) => btSet.add(bt));
    ongkirNominalMap.forEach((_, bt) => btSet.add(bt));
    posCountMap.forEach((_, bt) => btSet.add(bt));

    const hasil = new Map<string, MonthStats>();

    btSet.forEach((bt) => {
      const cycle = getCycleInfoFromBulanTahun(bt, cutoffDay);
      const rawRec = recByBt.get(bt) || null;
      const monthLogs = logsPerBt.get(bt) || [];

      // Kelompokkan log per tanggal
      const byDate = new Map<string, { masuk?: any; pulang?: any; libur?: any }>();
      monthLogs.forEach((l) => {
        const dKey = normalizeDateStr(l.tanggal);
        if (!dKey) return;
        const cur = byDate.get(dKey) || {};
        if (String(l.shift || "").toLowerCase().includes("libur")) {
          cur.libur = l;
        } else if (l.jenisAbsen === "Masuk") {
          if (!cur.masuk || String(l.waktu || "") < String(cur.masuk.waktu || "")) cur.masuk = l;
        } else if (l.jenisAbsen === "Pulang") {
          if (!cur.pulang || String(l.waktu || "") > String(cur.pulang.waktu || "")) cur.pulang = l;
        }
        byDate.set(dKey, cur);
      });

      const autoPenaltyItems: any[] = [];
      const absenRows: AbsenRow[] = [];
      let totalMasuk = 0;
      let shiftPagi = 0;
      let shiftSore = 0;
      let shiftFull = 0;
      let shiftLibur = 0;
      let tepatWaktu = 0;
      let jumlahTelat = 0;
      let totalMenitTelat = 0;
      let lupaPulang = 0;

      Array.from(byDate.entries())
        .sort((a, b) => b[0].localeCompare(a[0]))
        .forEach(([tgl, pair]) => {
          if (pair.libur && !pair.masuk) {
            shiftLibur++;
            absenRows.push({
              id: `libur_${tgl}`,
              tanggal: tgl,
              shift: "Libur",
              telatMenit: 0,
              efektifTelat: 0,
              dendaTelat: 0,
              lupaPulang: false,
            });
            return;
          }
          if (!pair.masuk) return;
          totalMasuk++;
          const m = pair.masuk;
          const shiftStr = String(m.shift || "Shift Pagi");
          // Full (format 3 orang) dihitung sendiri; "Siang" = nama lama shift sore
          const sl = shiftStr.toLowerCase();
          if (sl.includes("full")) shiftFull++;
          else if (sl.includes("sore") || sl.includes("siang")) shiftSore++;
          else shiftPagi++;

          let denda = 0;
          let lateM = 0;
          let effLate = 0;
          if (typeof m.denda === "number" && typeof m.lateMinutes === "number") {
            denda = m.denda;
            lateM = m.lateMinutes;
            effLate = m.effectiveLate || Math.max(0, lateM - (m.toleransi ?? toleransiCfg));
          } else if (m.waktu) {
            const timePart = String(m.waktu).split(" - ")[0];
            const [jam, menit] = timePart.split(":").map(Number);
            const waktuAbsenMin = (jam || 0) * 60 + (menit || 0);
            const startMin = shiftStr.toLowerCase().includes("sore") ? 15 * 60 : 10 * 60;
            lateM = Math.max(0, waktuAbsenMin - startMin);
            if (lateM > toleransiCfg) {
              effLate = lateM - toleransiCfg;
              denda = Math.ceil(effLate / durasiBlokCfg) * nominalDendaCfg;
            }
          }

          if (denda > 0) {
            jumlahTelat++;
            totalMenitTelat += lateM;
            const timeDisplay = m.waktu ? String(m.waktu).split(" - ")[0] : "";
            const idempKey = `lateCheckin_${emailTrimmed}_${m.tanggal}_${shiftStr.replace(/\s+/g, "")}`;
            autoPenaltyItems.push({
              id: m.id || `late_${tgl}_${emailTrimmed}`,
              nominal: denda,
              ket: `[Auto-Sistem] Telat absen masuk (${timeDisplay}) - Telat ${lateM}m (efektif ${effLate}m). Shift: ${shiftStr}`,
              photoUrl: m.photoUrl || null,
              dateStr: m.timestamp || "",
              _isAutoSistem: true,
              _idempKey: idempKey,
              _tanggalAbsen: m.tanggal,
              isDibatalkan: false,
            });
          } else {
            tepatWaktu++;
          }

          const isLupaPulang = tgl < todayNorm && !pair.pulang;
          if (isLupaPulang) {
            lupaPulang++;
            autoPenaltyItems.push({
              id: `missed_checkout_${tgl}_${emailTrimmed}`,
              nominal: dendaPulangCfg,
              ket: `[Auto-Sistem] Tidak Absen Pulang (Tgl ${m.tanggal || tgl}). Shift: ${shiftStr}`,
              photoUrl: null,
              dateStr: m.timestamp || "",
              _isAutoSistem: true,
              _isDendaPulang: true,
              _idempKey: `missedCheckout_${emailTrimmed}_${tgl}`,
              _tanggalAbsen: m.tanggal || tgl,
              isDibatalkan: false,
            });
          }

          absenRows.push({
            id: m.id || tgl,
            tanggal: tgl,
            shift: shiftStr,
            masuk: m.waktu ? String(m.waktu).split(" - ")[0] : undefined,
            pulang: pair.pulang?.waktu ? String(pair.pulang.waktu).split(" - ")[0] : undefined,
            telatMenit: lateM,
            efektifTelat: effLate,
            dendaTelat: denda,
            lupaPulang: isLupaPulang,
            photoUrl: m.photoUrl || undefined,
          });
        });

      // Gabungkan potongan dari record gaji + potongan otomatis log absensi (menghormati isDibatalkan dari Owner)
      const ongkirNominal = ongkirNominalMap.get(bt) || 0;
      const ongkirCount = ongkirCountMap.get(bt) || 0;
      const ongkirMasukGaji =
        typeof ongkirConfig?.masukGaji === "boolean"
          ? ongkirConfig.masukGaji
            ? ongkirNominal
            : 0
          : ongkirNominal;

      const basePg: any[] = Array.isArray(rawRec?.gajiPengurangan) ? [...rawRec.gajiPengurangan] : [];
      autoPenaltyItems.forEach((autoItem) => {
        const idx = basePg.findIndex(
          (x: any) =>
            x._idempKey === autoItem._idempKey ||
            (x._isAutoSistem &&
              Boolean(x._isDendaPulang) === Boolean(autoItem._isDendaPulang) &&
              x.ket &&
              autoItem._tanggalAbsen &&
              x.ket.includes(autoItem._tanggalAbsen))
        );
        if (idx >= 0) {
          basePg[idx] = {
            ...autoItem,
            ...basePg[idx],
            nominal: basePg[idx].isDibatalkan ? basePg[idx].nominal : autoItem.nominal,
            photoUrl: basePg[idx].photoUrl || autoItem.photoUrl,
          };
        } else {
          basePg.push(autoItem);
        }
      });

      const tbItems: any[] = Array.isArray(rawRec?.gajiTambahan) ? rawRec.gajiTambahan : [];
      const pokok = rawRec ? Number(rawRec.gajiPokok) || 0 : gajiPokokBerlaku(gajiDoc, bt);
      const bonusTotal = tbItems.reduce((s, t) => s + (Number(t?.nominal) || 0), 0);
      const bonusSudah = tbItems
        .filter((t) => t?.status === "sudah")
        .reduce((s, t) => s + (Number(t?.nominal) || 0), 0);
      const bonusBelum = Math.max(0, bonusTotal - bonusSudah);
      const potonganAktif = basePg
        .filter((p) => !p?.isDibatalkan)
        .reduce((s, p) => s + (Number(p?.nominal) || 0), 0);
      const potonganDicoret = basePg
        .filter((p) => p?.isDibatalkan)
        .reduce((s, p) => s + (Number(p?.nominal) || 0), 0);

      const enrichedRec = {
        ...(rawRec || { id: `auto_${bt}`, bulanTahun: bt }),
        bulanTahun: bt,
        gajiPokok: pokok,
        gajiTambahan: tbItems,
        gajiPengurangan: basePg,
        ongkirBulanIni: ongkirNominal,
        ongkirMasukGajiBulanIni: ongkirMasukGaji,
      };

      const st = statusGaji(enrichedRec);
      const totalDiterima = Math.max(0, pokok + bonusTotal + ongkirNominal - potonganAktif);
      const yangDitransfer = gajiBersih(enrichedRec);

      const posInfo = posCountMap.get(bt) || { nota: 0, item: 0 };
      const tingkatTepatWaktu = totalMasuk > 0 ? Math.round((tepatWaktu / totalMasuk) * 100) : 100;
      const kelengkapanAbsen =
        totalMasuk > 0 ? Math.round(((totalMasuk - lupaPulang) / totalMasuk) * 100) : 100;

      // Skor performa karyawan 0..100 (disiplin tepat waktu 55% + kelengkapan absen 30% + aktivitas operasional 15%)
      const aktivitasCount = ongkirCount + posInfo.nota;
      const skorAktivitas = totalMasuk > 0 ? Math.min(100, Math.round((aktivitasCount / Math.max(4, totalMasuk * 0.5)) * 100)) : 0;
      const skorPerforma =
        totalMasuk === 0 && aktivitasCount === 0
          ? 0
          : Math.round(tingkatTepatWaktu * 0.55 + kelengkapanAbsen * 0.3 + Math.max(50, skorAktivitas) * 0.15);

      hasil.set(bt, {
        bt,
        labelPendek: labelBulanPendek(bt),
        labelPanjang: labelBulanPanjang(bt),
        labelPeriode: cycle.labelPeriode,
        record: enrichedRec,
        status: st,
        pokok,
        bonusTotal,
        bonusSudah,
        bonusBelum,
        ongkirNominal,
        ongkirCount,
        potonganAktif,
        potonganDicoret,
        totalDiterima,
        yangDitransfer,
        tbItems,
        pgItems: basePg,
        totalMasuk,
        shiftPagi,
        shiftSore,
        shiftFull,
        shiftLibur,
        tepatWaktu,
        jumlahTelat,
        totalMenitTelat,
        lupaPulang,
        tingkatTepatWaktu,
        kelengkapanAbsen,
        posNotaCount: posInfo.nota,
        posItemCount: posInfo.item,
        skorPerforma,
        absenRows,
      });
    });

    return hasil;
  }, [mergedHistory, logs, gajiDoc, posSales, cutoffDay, currentBt, emailTrimmed, shortName, absenConfig, ongkirConfig]);

  // Daftar bulan terurut terbaru → terlama
  const bulanList = useMemo(
    () => Array.from(byMonth.keys()).sort((a, b) => urutBulan(b) - urutBulan(a)),
    [byMonth]
  );

  const [selectedBt, setSelectedBt] = useState<string>(currentBt);

  useEffect(() => {
    if (bulanList.length > 0 && !byMonth.has(selectedBt)) {
      setSelectedBt(bulanList.includes(currentBt) ? currentBt : bulanList[0]);
    }
  }, [bulanList, byMonth, selectedBt, currentBt]);

  const active = byMonth.get(selectedBt) || byMonth.get(currentBt) || null;
  const activeIdx = bulanList.indexOf(active?.bt || "");
  const prevMonth = activeIdx >= 0 && activeIdx + 1 < bulanList.length ? byMonth.get(bulanList[activeIdx + 1]) : null;

  // Data grafik tren 6 bulan terakhir (kronologis kiri → kanan)
  const trendData = useMemo(() => {
    return bulanList
      .slice(0, 6)
      .reverse()
      .map((bt) => {
        const m = byMonth.get(bt)!;
        return {
          bt,
          label: m.labelPendek,
          full: m.labelPanjang,
          penghasilan: m.totalDiterima,
          bonusOngkir: m.bonusTotal + m.ongkirNominal,
          disiplin: m.totalMasuk > 0 ? m.tingkatTepatWaktu : 0,
          skor: m.skorPerforma,
          isSelected: bt === active?.bt,
        };
      });
  }, [bulanList, byMonth, active?.bt]);

  // Ringkasan motivasi berdasarkan skor performa bulan terpilih
  const motivasi = useMemo(() => {
    if (!active) return { tier: "Belum ada data", tone: "neutral" as const, pesan: "Mulai absen dan catat operasional bulan ini untuk melihat skor kinerja Anda." };
    if (active.totalMasuk === 0 && active.ongkirCount === 0 && active.posNotaCount === 0) {
      return {
        tier: "Baru dimulai",
        tone: "tint" as const,
        pesan: "Periode ini belum memiliki log absensi. Jaga ketepatan waktu dan pelayanan agar skor dan bonus maksimal.",
      };
    }
    if (active.skorPerforma >= 90 && active.jumlahTelat === 0 && active.lupaPulang === 0) {
      return {
        tier: "Performa Prima",
        tone: "positive" as const,
        pesan: "Luar biasa! Tanpa telat dan tanpa lupa absen pulang — pertahankan konsistensi agar bonus dan tunjangan maksimal.",
      };
    }
    if (active.skorPerforma >= 78) {
      return {
        tier: "Sangat Baik",
        tone: "positive" as const,
        pesan:
          active.jumlahTelat > 0
            ? `Kinerja sudah kuat. Kurangi ${active.jumlahTelat}× keterlambatan untuk menembus predikat Performa Prima.`
            : "Kedisiplinan sangat baik! Terus tingkatkan pelayanan antar unit dan transaksi POS.",
      };
    }
    return {
      tier: "Ayo Tingkatkan",
      tone: "warning" as const,
      pesan:
        active.lupaPulang > 0
          ? `Perhatikan ${active.lupaPulang}× absen pulang yang terlewat agar potongan berkurang dan skor naik signifikan.`
          : `Hadir tepat waktu pada shift berikutnya untuk menjaga potongan tetap nol dan menaikkan skor disiplin.`,
    };
  }, [active]);

  const deltaPenghasilan =
    active && prevMonth ? active.totalDiterima - prevMonth.totalDiterima : null;

  const opsiBulan = useMemo(
    () =>
      bulanList.map((bt) => ({
        key: bt,
        label: `${labelBulanPanjang(bt)}${bt === currentBt ? " (Berjalan)" : ""}`,
      })),
    [bulanList, currentBt]
  );

  const pilihBulan = (bt: string) => {
    setSelectedBt(bt);
    setShowAllAbsen(false);
  };

  const kolomAbsen: KolomData<AbsenRow>[] = useMemo(
    () => [
      { key: "tanggal", label: "Tanggal", width: "120px", sort: (r) => r.tanggal, render: (r) => <span className="font-medium tabular-nums">{r.tanggal}</span> },
      { key: "shift", label: "Shift", width: "110px", sort: (r) => r.shift, render: (r) => <span className="text-label-2">{r.shift}</span> },
      { key: "masuk", label: "Masuk", width: "86px", sort: (r) => r.masuk || "", render: (r) => <span className="tabular-nums">{r.shift === "Libur" ? "—" : r.masuk || "-"}</span> },
      { key: "pulang", label: "Pulang", width: "100px", sort: (r) => r.pulang || "", render: (r) => <span className="tabular-nums text-label-2">{r.shift === "Libur" ? "—" : r.pulang || (r.lupaPulang ? "Tidak absen" : "Belum")}</span> },
      {
        key: "status",
        label: "Status",
        align: "right",
        sort: (r) => (r.lupaPulang ? 3 : r.dendaTelat > 0 ? 2 : r.shift === "Libur" ? 0 : 1),
        render: (r) =>
          r.shift === "Libur" ? (
            <Pill tone="neutral">Libur</Pill>
          ) : r.lupaPulang ? (
            <Pill tone="negative">Lupa pulang</Pill>
          ) : r.dendaTelat > 0 ? (
            <Pill tone="warning">Telat {r.telatMenit}m</Pill>
          ) : (
            <Pill tone="positive">Tepat waktu</Pill>
          ),
      },
    ],
    []
  );

  if (loading && !active) {
    return (
      <div className="py-16 flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }

  const kartuIku = active ? (
    <KartuIkuKaryawan
      iku={(gajiDoc as any)?.iku}
      record={
        (gajiDoc?.records || []).find(
          (r: any) => normalizeBulanTahun(r.bulanTahun) === (gajiDoc as any)?.iku?.bulan
        ) || active.record
      }
    />
  ) : null;

  const kartuRincianGaji = active ? (
    <Card
      title="Rincian gaji & bonus"
      subtitle={`Periode ${active.labelPanjang}`}
      icon={<Wallet />}
      iconColor="green"
      accessory={
        <Pill tone={active.status === "tutup" ? "positive" : active.status === "arsip" ? "neutral" : "tint"}>
          {active.status === "tutup" ? "Sudah lunas" : active.status === "arsip" ? "Arsip" : "Berjalan"}
        </Pill>
      }
    >
      <div className="space-y-4">
        <SplitBar
          ariaLabel="Komposisi penghasilan"
          segments={[
            { key: "pokok", label: "Pokok", value: active.pokok, color: MARK.masuk, note: rpShort(active.pokok) },
            { key: "bonus", label: "Bonus", value: active.bonusTotal, color: tema.tint, note: rpShort(active.bonusTotal) },
            { key: "ongkir", label: "Ongkir", value: active.ongkirNominal, color: AKSEN_TILE.purple.bar, note: rpShort(active.ongkirNominal) },
          ]}
        />

        <LineList>
          <LineItem label="Gaji pokok" value={<Amount value={active.pokok} size="subhead" />} />
          <LineItem
            label="Bonus & tambahan"
            note={
              active.tbItems.length > 0
                ? `${active.tbItems.length} item · ${active.bonusSudah > 0 ? `${rpShort(active.bonusSudah)} sudah dibayar` : "menunggu transfer"}`
                : "Belum ada bonus bulan ini"
            }
            value={<Amount value={active.bonusTotal} signed tone={active.bonusTotal > 0 ? "tint" : "neutral"} />}
          />
          <LineItem
            label="Komisi ongkir antar"
            note={
              active.ongkirCount > 0
                ? `${active.ongkirCount}× pengantaran · ${ongkirConfig?.masukGaji ? "Masuk transfer gaji" : "Diterima langsung (tidak masuk transfer)"}`
                : "Belum ada pengantaran bulan ini"
            }
            value={<Amount value={active.ongkirNominal} signed tone={active.ongkirNominal > 0 ? "positive" : "neutral"} />}
          />
          <LineItem
            label="Potongan & denda"
            note={
              active.potonganAktif === 0
                ? active.potonganDicoret > 0
                  ? `Nol potongan aktif (${rpShort(active.potonganDicoret)} dicoret owner)`
                  : "Nol potongan — pertahankan!"
                : `${active.pgItems.filter((p) => !p.isDibatalkan && Number(p.nominal) > 0).length} potongan aktif`
            }
            value={
              <Amount
                value={active.potonganAktif > 0 ? -active.potonganAktif : 0}
                signed={active.potonganAktif > 0}
                tone={active.potonganAktif > 0 ? "negative" : "positive"}
              />
            }
          />
        </LineList>

        <div className={cx("grid gap-2.5", mac && inspTerlihat ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
          <div className={cx("rounded-tile px-3.5 py-3 flex items-center justify-between gap-2", AKSEN_TILE.orange.bg)}>
            <div className="min-w-0">
              <div className="text-caption font-semibold text-warning">Yang harus ditransfer</div>
              <div className="text-caption2 text-label-2 truncate">
                Pokok + bonus belum dibayar{ongkirConfig?.masukGaji ? " + ongkir" : ""} − potongan
              </div>
            </div>
            <Amount value={active.yangDitransfer} size="headline" tone="warning" />
          </div>

          <div className={cx("rounded-tile px-3.5 py-3 flex items-center justify-between gap-2", AKSEN_TILE.green.bg)}>
            <div className="min-w-0">
              <div className="text-caption font-semibold text-positive">Total diterima</div>
              <div className="text-caption2 text-label-2 truncate">Semua gaji, bonus &amp; komisi ongkir</div>
            </div>
            <Amount value={active.totalDiterima} size="headline" tone="positive" />
          </div>
        </div>

        {active.tbItems.filter((t) => Number(t?.nominal) > 0).length > 0 && (
          <div className="space-y-2 pt-2 border-t border-sep">
            <Eyebrow>Detail bonus &amp; tambahan</Eyebrow>
            <div className="space-y-1.5">
              {active.tbItems
                .filter((t) => Number(t?.nominal) > 0)
                .map((tb: any, idx: number) => (
                  <div key={tb.id || idx} className={cx(tile, "px-3.5 py-2.5 flex items-center justify-between gap-3")}>
                    <div className="min-w-0 flex-1">
                      <div className="text-subhead font-medium text-label truncate">{tb.ket || "Bonus tambahan"}</div>
                      <div className="mt-0.5 flex items-center gap-1.5 flex-wrap">
                        <Pill tone={tb.status === "sudah" ? "positive" : "warning"}>
                          {tb.status === "sudah" ? "Sudah dibayar" : "Belum dibayar"}
                        </Pill>
                        {tb.tglDibayar && <span className="text-caption2 text-label-3 tabular-nums">{tb.tglDibayar}</span>}
                      </div>
                    </div>
                    <Amount value={Number(tb.nominal)} signed tone="tint" />
                  </div>
                ))}
            </div>
          </div>
        )}

        {active.pgItems.filter((p) => Number(p?.nominal) > 0).length > 0 && (
          <div className="space-y-2 pt-2 border-t border-sep">
            <Eyebrow>Detail potongan &amp; denda</Eyebrow>
            <div className="space-y-1.5">
              {active.pgItems
                .filter((p) => Number(p?.nominal) > 0)
                .map((pg: any, idx: number) => {
                  const dicoret = Boolean(pg.isDibatalkan);
                  return (
                    <div
                      key={pg.id || idx}
                      className={cx(tile, "px-3.5 py-2.5 flex items-start justify-between gap-3", dicoret && "opacity-60")}
                    >
                      <div className="min-w-0 flex-1">
                        <div className={cx("text-footnote font-medium text-label leading-snug", dicoret && "line-through text-label-3")}>
                          {pg.ket || "Potongan gaji"}
                        </div>
                        <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                          {pg._isAutoSistem && <Pill tone="warning">Auto</Pill>}
                          {dicoret && <Pill tone="positive">Dicoret owner</Pill>}
                          {pg.photoUrl && (
                            <button
                              type="button"
                              onClick={() => setPreviewImg({ src: pg.photoUrl, title: `Bukti potongan · ${active.labelPanjang}` })}
                              className="inline-flex items-center gap-1 text-caption font-semibold text-tint hover:underline"
                            >
                              <Camera className="h-3.5 w-3.5" /> Lihat bukti
                            </button>
                          )}
                        </div>
                      </div>
                      <span className={cx("shrink-0 text-subhead font-semibold tabular-nums", dicoret ? "line-through text-label-3" : "text-negative")}>
                        −{rupiah(Number(pg.nominal))}
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {active.record?.buktiTransfer && (
          <div className="pt-2 border-t border-sep">
            <button
              type="button"
              onClick={() => setPreviewImg({ src: active.record.buktiTransfer, title: `Bukti transfer gaji · ${active.labelPanjang}` })}
              className={cx(tile, "w-full p-3 flex items-center gap-3 text-left hover:brightness-95 active:opacity-80")}
            >
              <img
                src={active.record.buktiTransfer}
                alt="Bukti transfer gaji"
                className="h-12 w-12 rounded-field object-cover bg-fill shrink-0"
                loading="lazy"
                decoding="async"
              />
              <div className="min-w-0 flex-1">
                <div className="text-subhead font-semibold text-label">Bukti transfer gaji</div>
                <div className="text-caption text-label-2">Ketuk untuk melihat ukuran penuh</div>
              </div>
              <ChevronRight className="h-4 w-4 text-label-3 shrink-0" />
            </button>
          </div>
        )}
      </div>
    </Card>
  ) : null;

  return (
    <div className="space-y-4 sm:space-y-5 pb-8 animate-in fade-in">
      {/* 1. FILTER PER BULAN — Desktop macOS: di ToolbarSlot; HP/Tablet: kartu iOS dengan PilihField */}
      {mac ? (
        <ToolbarSlot>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              aria-label="Bulan sebelumnya"
              title="Bulan sebelumnya"
              disabled={activeIdx < 0 || activeIdx + 1 >= bulanList.length}
              onClick={() => activeIdx >= 0 && activeIdx + 1 < bulanList.length && pilihBulan(bulanList[activeIdx + 1])}
              className="flex h-7 w-7 items-center justify-center rounded-md bg-fill text-label-2 transition-colors hover:text-label disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <PopUpButton
              label="Periode bulan"
              value={active?.bt || currentBt}
              options={opsiBulan}
              onChange={pilihBulan}
              className="desk:!h-7 desk:!rounded-md desk:!px-2.5"
            />
            <button
              type="button"
              aria-label="Bulan berikutnya"
              title="Bulan berikutnya"
              disabled={activeIdx <= 0}
              onClick={() => activeIdx > 0 && pilihBulan(bulanList[activeIdx - 1])}
              className="flex h-7 w-7 items-center justify-center rounded-md bg-fill text-label-2 transition-colors hover:text-label disabled:opacity-35"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </ToolbarSlot>
      ) : (
        <Card>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="min-w-0">
              <Eyebrow icon={<BarChart3 />}>Analitik kinerja · {namaTampil}</Eyebrow>
              <h2 className="mt-1 text-title3 text-label truncate">
                {active?.labelPanjang || labelBulanPanjang(currentBt)}
              </h2>
              {active && (
                <p className="text-caption text-label-2 mt-0.5 flex items-center gap-1.5">
                  <Calendar className="h-3.5 w-3.5 text-label-3 shrink-0" />
                  <span>Siklus {active.labelPeriode}</span>
                </p>
              )}
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                aria-label="Bulan sebelumnya"
                title="Bulan sebelumnya"
                disabled={activeIdx < 0 || activeIdx + 1 >= bulanList.length}
                onClick={() => activeIdx >= 0 && activeIdx + 1 < bulanList.length && pilihBulan(bulanList[activeIdx + 1])}
                className="hit-44 flex h-10 w-10 items-center justify-center rounded-field bg-fill text-label-2 hover:text-label disabled:opacity-35 transition-colors"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <div className="min-w-[168px] flex-1 sm:flex-none">
                <PilihField<string>
                  label="Filter bulan analitik"
                  placeholder="Pilih bulan"
                  value={active?.bt || currentBt}
                  options={opsiBulan}
                  onChange={pilihBulan}
                />
              </div>
              <button
                type="button"
                aria-label="Bulan berikutnya"
                title="Bulan berikutnya"
                disabled={activeIdx <= 0}
                onClick={() => activeIdx > 0 && pilihBulan(bulanList[activeIdx - 1])}
                className="hit-44 flex h-10 w-10 items-center justify-center rounded-field bg-fill text-label-2 hover:text-label disabled:opacity-35 transition-colors"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        </Card>
      )}

      {!active ? (
        <EmptyState icon={<BarChart3 />} title="Belum ada data kinerja">
          Data gaji, bonus, dan absensi Anda akan muncul otomatis di halaman ini.
        </EmptyState>
      ) : (
        <>
          {/* Panel kanan macOS: ringkasan IKU & rincian gaji selalu terlihat di samping grafik & riwayat */}
          {mac && inspTerlihat && (
            <InspectorIsi bawaan>
              <div className="space-y-4 p-3">
                {kartuIku}
                {kartuRincianGaji}
              </div>
            </InspectorIsi>
          )}

          {/* 2. HERO PERFORMA & MOTIVASI */}
          <Card variant="hero" accent="indigo">
            <div className="flex flex-col sm:flex-row sm:items-center gap-4">
              <CincinSkor skor={active.skorPerforma} size={mac ? 72 : 84} />
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-caption font-semibold text-label-2">
                    Skor kinerja · {active.labelPanjang}
                  </span>
                  <Pill tone={motivasi.tone} icon={<Award />}>
                    {motivasi.tier}
                  </Pill>
                  {active.status === "tutup" && <Pill tone="positive">Tutup buku</Pill>}
                  {active.status === "arsip" && <Pill tone="neutral">Arsip</Pill>}
                </div>
                <p className="text-subhead text-label leading-snug">{motivasi.pesan}</p>
                {mac && (
                  <p className="text-caption text-label-2 flex items-center gap-1.5">
                    <Calendar className="h-3.5 w-3.5 text-label-3 shrink-0" />
                    <span>{namaTampil} · Siklus {active.labelPeriode}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              <StatTile
                label="Estimasi diterima"
                icon={<Wallet />}
                accent="green"
                badge={
                  deltaPenghasilan !== null && deltaPenghasilan !== 0 ? (
                    <Pill tone={deltaPenghasilan > 0 ? "positive" : "negative"}>
                      {deltaPenghasilan > 0 ? `+${rpShort(deltaPenghasilan)}` : `−${rpShort(Math.abs(deltaPenghasilan))}`}
                    </Pill>
                  ) : undefined
                }
                value={<Amount value={active.totalDiterima} size="title3" tone="positive" />}
                sub={
                  active.bonusTotal + active.ongkirNominal > 0
                    ? `Termasuk bonus & ongkir ${rpShort(active.bonusTotal + active.ongkirNominal)}`
                    : "Gaji pokok bersih bulan ini"
                }
              />

              <StatTile
                label="Disiplin tepat waktu"
                icon={<Clock />}
                accent={active.tingkatTepatWaktu >= 90 ? "blue" : "orange"}
                value={
                  <TileValue tone={active.tingkatTepatWaktu >= 90 ? "positive" : "warning"}>
                    {active.totalMasuk > 0 ? `${active.tingkatTepatWaktu}%` : "—"}
                  </TileValue>
                }
                sub={
                  active.totalMasuk > 0
                    ? `${active.tepatWaktu} dari ${active.totalMasuk} shift tepat waktu`
                    : "Belum ada absen masuk"
                }
                progress={active.totalMasuk > 0 ? active.tingkatTepatWaktu / 100 : 0}
              />

              <StatTile
                label="Aktivitas layanan"
                icon={<Sparkles />}
                accent="purple"
                value={<TileValue>{active.ongkirCount + active.posNotaCount} aksi</TileValue>}
                sub={`${active.ongkirCount}× antar sewa · ${active.posNotaCount} nota POS`}
              />
            </div>
          </Card>

          {/* 3 & 4. IKU & RINCIAN GAJI — tampil di halaman bila bukan macOS atau panel kanan disembunyikan */}
          {!(mac && inspTerlihat) && (
            <>
              {kartuIku}
              {kartuRincianGaji}
            </>
          )}

          {/* 5. ANALISIS KEDISIPLINAN & KONTRIBUSI OPERASIONAL */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <Card title="Kedisiplinan absensi" subtitle="Berdasarkan log absensi siklus terpilih" icon={<CheckCircle2 />} iconColor="blue">
              <div className="space-y-3.5">
                <div className="grid grid-cols-3 gap-2">
                  <div className={cx(tile, "p-3 text-center")}>
                    <div className="text-caption2 text-label-3 font-semibold">Hadir</div>
                    <div className="mt-1 text-title3 font-bold tabular-nums text-label">{active.totalMasuk}</div>
                    <div className="text-caption2 text-label-2">
                      {active.shiftFull > 0 ? `Full ${active.shiftFull} · ` : ""}Pagi {active.shiftPagi} · Sore {active.shiftSore}
                    </div>
                  </div>
                  <div className={cx(tile, "p-3 text-center")}>
                    <div className="text-caption2 text-label-3 font-semibold">Telat</div>
                    <div className={cx("mt-1 text-title3 font-bold tabular-nums", active.jumlahTelat > 0 ? "text-warning" : "text-positive")}>
                      {active.jumlahTelat}×
                    </div>
                    <div className="text-caption2 text-label-2">
                      {active.totalMenitTelat > 0 ? `Total ${active.totalMenitTelat} mnt` : "Nol keterlambatan"}
                    </div>
                  </div>
                  <div className={cx(tile, "p-3 text-center")}>
                    <div className="text-caption2 text-label-3 font-semibold">Lupa pulang</div>
                    <div className={cx("mt-1 text-title3 font-bold tabular-nums", active.lupaPulang > 0 ? "text-negative" : "text-positive")}>
                      {active.lupaPulang}×
                    </div>
                    <div className="text-caption2 text-label-2">Libur {active.shiftLibur} hari</div>
                  </div>
                </div>

                <div className="space-y-2.5 pt-1">
                  <div>
                    <div className="flex items-center justify-between text-footnote mb-1">
                      <span className="font-medium text-label">Ketepatan waktu masuk</span>
                      <span className="font-semibold tabular-nums text-label">{active.tingkatTepatWaktu}%</span>
                    </div>
                    <Meter
                      fraction={active.tingkatTepatWaktu / 100}
                      color={active.tingkatTepatWaktu >= 90 ? MARK.masuk : AKSEN_TILE.orange.bar}
                      label="Ketepatan waktu masuk"
                    />
                  </div>
                  <div>
                    <div className="flex items-center justify-between text-footnote mb-1">
                      <span className="font-medium text-label">Kelengkapan absen masuk &amp; pulang</span>
                      <span className="font-semibold tabular-nums text-label">{active.kelengkapanAbsen}%</span>
                    </div>
                    <Meter
                      fraction={active.kelengkapanAbsen / 100}
                      color={active.kelengkapanAbsen >= 95 ? tema.tint : AKSEN_TILE.orange.bar}
                      label="Kelengkapan absen"
                    />
                  </div>
                </div>
              </div>
            </Card>

            <Card title="Kontribusi operasional" subtitle="Pengantaran sewa & pelayanan kasir POS" icon={<TrendingUp />} iconColor="purple">
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5">
                  <StatTile
                    label="Antar sewa"
                    icon={<Truck />}
                    accent="purple"
                    value={<TileValue>{active.ongkirCount}×</TileValue>}
                    sub={`Komisi ${rupiah(active.ongkirNominal)}`}
                  />
                  <StatTile
                    label="Kasir POS"
                    icon={<ShoppingBag />}
                    accent="teal"
                    value={<TileValue>{active.posNotaCount} nota</TileValue>}
                    sub={`${active.posItemCount} item dilayani`}
                  />
                </div>

                <div className={cx(tile, "p-3.5 text-footnote text-label-2 leading-relaxed")}>
                  Setiap pengantaran unit sewa menambah komisi ongkir langsung, dan pelayanan POS yang teliti membantu mendongkrak Indeks Kesejahteraan toko.
                </div>
              </div>
            </Card>
          </div>

          {/* 6. GRAFIK TREN 6 BULAN TERAKHIR */}
          {trendData.length > 1 && (
            <Card
              title={trendMode === "penghasilan" ? "Tren penghasilan 6 bulan" : "Tren ketepatan waktu 6 bulan"}
              subtitle="Pantau perkembangan kinerja Anda dari bulan ke bulan"
              icon={<BarChart3 />}
              iconColor="indigo"
              accessory={
                <SubTabs<"penghasilan" | "disiplin">
                  size="sm"
                  ariaLabel="Pilih metrik grafik tren"
                  value={trendMode}
                  onChange={setTrendMode}
                  options={[
                    { key: "penghasilan", label: "Penghasilan" },
                    { key: "disiplin", label: "Disiplin %" },
                  ]}
                />
              }
            >
              <div className="-ml-2 h-[210px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={trendData} margin={{ top: 8, right: 6, left: 0, bottom: 0 }} barCategoryGap="24%">
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={tema.grid} />
                    <XAxis dataKey="label" {...sumbu(tema.tick)} />
                    <YAxis
                      {...sumbu(tema.tick)}
                      width={46}
                      domain={trendMode === "disiplin" ? [0, 100] : [0, "auto"]}
                      tickFormatter={(v) => (trendMode === "disiplin" ? `${v}%` : rpShort(Number(v)))}
                    />
                    <Tooltip
                      cursor={{ fill: tema.cursor }}
                      content={({ active: isAct, payload }: any) =>
                        isAct && payload?.length ? (
                          <ChartTip
                            title={payload[0].payload.full}
                            rows={
                              trendMode === "penghasilan"
                                ? [
                                    { color: MARK.masuk, label: "Total diterima", value: rupiah(payload[0].payload.penghasilan) },
                                    { label: "Bonus & ongkir", value: rupiah(payload[0].payload.bonusOngkir) },
                                  ]
                                : [
                                    { color: tema.tint, label: "Tepat waktu", value: `${payload[0].payload.disiplin}%` },
                                    { label: "Skor kinerja", value: `${payload[0].payload.skor}/100` },
                                  ]
                            }
                          />
                        ) : null
                      }
                    />
                    <Bar
                      dataKey={trendMode === "penghasilan" ? "penghasilan" : "disiplin"}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={32}
                    >
                      {trendData.map((entry) => (
                        <Cell
                          key={entry.bt}
                          fill={trendMode === "penghasilan" ? MARK.masuk : tema.tint}
                          fillOpacity={entry.isSelected ? 1 : 0.42}
                        />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </Card>
          )}

          {/* 7. RIWAYAT ABSENSI BULAN TERPILIH */}
          <SectionHeader title={`Riwayat absensi · ${active.labelPanjang}`} />
          {active.absenRows.length === 0 ? (
            <EmptyState icon={<Receipt />} title="Belum ada riwayat absensi">
              Belum ada catatan absen pada siklus {active.labelPanjang}.
            </EmptyState>
          ) : mac ? (
            <DataTable<AbsenRow>
              ariaLabel={`Riwayat absensi ${active.labelPanjang}`}
              columns={kolomAbsen}
              groups={[
                {
                  key: active.bt,
                  title: active.labelPanjang,
                  right: <span className="tabular-nums">{active.absenRows.length} hari</span>,
                  rows: active.absenRows,
                },
              ]}
              rowKey={(r) => r.id}
            />
          ) : (
            <div className="space-y-2.5">
              <ListGroup>
                {(showAllAbsen ? active.absenRows : active.absenRows.slice(0, 7)).map((row) => (
                  <ListRow
                    key={row.id}
                    title={row.tanggal}
                    subtitle={
                      row.shift === "Libur"
                        ? "Hari libur"
                        : `${row.shift} · Masuk ${row.masuk || "-"} · Pulang ${row.pulang || (row.lupaPulang ? "Tidak absen" : "Belum")}`
                    }
                    value={
                      row.shift === "Libur" ? (
                        <Pill tone="neutral">Libur</Pill>
                      ) : row.lupaPulang ? (
                        <Pill tone="negative">Lupa pulang</Pill>
                      ) : row.dendaTelat > 0 ? (
                        <Pill tone="warning">Telat {row.telatMenit}m</Pill>
                      ) : (
                        <Pill tone="positive">Tepat waktu</Pill>
                      )
                    }
                  />
                ))}
              </ListGroup>
              {active.absenRows.length > 7 && (
                <button
                  type="button"
                  onClick={() => setShowAllAbsen((v) => !v)}
                  className="w-full hit-44 rounded-tile apple-tile ring-1 ring-edge py-2.5 text-subhead font-semibold text-tint hover:brightness-95 active:opacity-75"
                >
                  {showAllAbsen
                    ? "Tampilkan lebih ringkas"
                    : `Lihat semua ${active.absenRows.length} hari absensi`}
                </button>
              )}
            </div>
          )}
        </>
      )}

      <ImagePreviewModal
        open={Boolean(previewImg)}
        onClose={() => setPreviewImg(null)}
        src={previewImg?.src}
        title={previewImg?.title || "Pratinjau foto"}
        alt={previewImg?.title || "Pratinjau"}
        zClassName="z-[700]"
      />
    </div>
  );
};

export default AnalitikPegawai;
