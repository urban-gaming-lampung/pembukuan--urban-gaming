import React, { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import {
  QrCode, Camera, Gamepad2, Monitor, Smartphone,
  Trash2, Edit, Save, CheckCircle2, XCircle, AlertCircle,
  Upload, Sparkles, Download, Plus, ChevronRight, Check,
  Flashlight, FlashlightOff, SlidersHorizontal
} from "lucide-react";
import { doc, setDoc, onSnapshot, deleteDoc, updateDoc } from "firebase/firestore";
import { db, auth } from "../lib/firebase";
import {
  Button, Card, cx, DataTable, EmptyState, Eyebrow, Footnote,
  IconBadge, InspectorIsi, kartu, kelasTombol, konfirmasi, ListGroup,
  MOTION, PickerRow, Pill, PilihField, SearchField, SectionHeader,
  Sheet, Stepper, SubTabs, TextAreaField, tile, useDesktopMac,
  useInspector, type KolomData, type MenuEntry, type WarnaIkon
} from "../ui";

import useStokData, { RegisteredDevice, DeviceType } from "../hooks/useStokData";
import { toLocalYmd } from "../lib/dateLocal";

interface WidgetMonitoringDeviceProps {
  isOwner?: boolean;
  /** Dipilih dari segmen halaman Monitoring: "kondisi" (semua akun) atau "stiker" (owner: buat + daftar stiker). */
  halaman?: "kondisi" | "stiker";
}

const DEVICE_LABELS: Record<DeviceType, string> = {
  ps3: "PLAYSTATION 3",
  ps4: "PLAYSTATION 4",
  ps5: "PLAYSTATION 5",
  stik_ps3: "STIK PS3",
  stik_ps4: "STIK PS4",
  tv: "TV MONITOR",
  playbox: "PLAYBOX / PORTABEL"
};

/** Tampilan ringkas di halaman Kondisi & grup Stiker (label cetak stiker & PDF tetap DEVICE_LABELS). */
const JENIS_ALAT: { type: DeviceType; label: string; color: WarnaIkon }[] = [
  { type: "ps3", label: "PS3", color: "gray" },
  { type: "ps4", label: "PS4", color: "blue" },
  { type: "ps5", label: "PS5", color: "indigo" },
  { type: "stik_ps3", label: "Stik PS3", color: "gray" },
  { type: "stik_ps4", label: "Stik PS4", color: "blue" },
  { type: "tv", label: "TV", color: "orange" },
  { type: "playbox", label: "Playbox / portabel", color: "teal" },
];
const ikonAlat = (type: DeviceType) => (type === "tv" ? <Monitor /> : type === "playbox" ? <Smartphone /> : <Gamepad2 />);

const PRESET_COLORS = [
  { name: "Cyber Black", bg: "#000000", text: "#ffffff" },
  { name: "Clean White", bg: "#ffffff", text: "#000000" },
  { name: "Neon Yellow", bg: "#facc15", text: "#000000" },
  { name: "Neon Blue", bg: "#1d4ed8", text: "#ffffff" },
  { name: "Acid Green", bg: "#15803d", text: "#ffffff" },
  { name: "Crimson Red", bg: "#b91c1c", text: "#ffffff" },
  { name: "Gaming Purple", bg: "#6d28d9", text: "#ffffff" },
];

const KELUHAN_CEPAT = [
  "Analog drift",
  "Tombol macet",
  "Baterai drop",
  "Port USB longgar",
  "Tidak bisa konek",
] as const;

const UKURAN_STIKER_LABEL: Record<"stik_ps4" | "stik_ps3" | "square", string> = {
  stik_ps4: "4,5 × 0,65 cm",
  stik_ps3: "2,25 × 1,28 cm",
  square: "3,2 × 3,2 cm",
};

const formatWaktuSingkat = (ts?: number) => {
  if (!ts) return "—";
  const d = new Date(ts);
  const tgl = d.toLocaleDateString("id-ID", { day: "2-digit", month: "2-digit" });
  const jam = d.toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", hour12: false });
  return `${tgl} ${jam}`;
};

const preloadQrCode = (id: string): Promise<string> => {
  return new Promise((resolve) => {
    const url = `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(id)}&ecc=M`;
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.src = url;
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.drawImage(img, 0, 0);
        try {
          resolve(canvas.toDataURL("image/png"));
          return;
        } catch (e) {
          console.error("CORS canvas conversion failed for", id, e);
        }
      }
      resolve(url); // fallback
    };
    img.onerror = () => {
      resolve(url); // fallback
    };
  });
};

const WidgetMonitoringDevice: React.FC<WidgetMonitoringDeviceProps> = ({ isOwner = false, halaman = "kondisi" }) => {
  // Satu lapis navigasi: segmen dipilih di halaman Monitoring, bukan tab di dalam kartu ini
  const hal = isOwner ? halaman : "kondisi";
  const mac = useDesktopMac();
  const { terlihat: inspTerlihat } = useInspector();
  const pakaiInspector = mac && inspTerlihat;
  const formStikerRef = useRef<HTMLFormElement>(null);

  // Filter & pencarian Kondisi / Stiker + Studio Sheet (HP/tablet/inspector tertutup)
  const [kondisiFilter, setKondisiFilter] = useState<"semua" | "baik" | "rusak">("semua");
  const [kondisiSearch, setKondisiSearch] = useState("");
  const [stikerSearch, setStikerSearch] = useState("");
  const [stikerTypeFilter, setStikerTypeFilter] = useState<"semua" | DeviceType>("semua");
  const [stickerStudioOpen, setStickerStudioOpen] = useState(false);
  const [mobileSelectMode, setMobileSelectMode] = useState(false);

  // Tutup editor unit / studio sheet saat berpindah tab Kondisi ↔ Stiker agar tidak menyisakan pop-up nyasar
  useEffect(() => {
    setUpdatingDevice(null);
    setStickerStudioOpen(false);
  }, [hal]);

  // Auth State
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  useEffect(() => {
    const unsub = auth.onAuthStateChanged(u => {
      setCurrentUserEmail(u?.email || null);
    });
    return () => unsub();
  }, []);

  // Master Capacities State
  const [masterCapacities, setMasterCapacities] = useState<Record<DeviceType, number>>({
    ps3: 0,
    ps4: 0,
    ps5: 0,
    stik_ps3: 0,
    stik_ps4: 0,
    tv: 0,
    playbox: 0
  });
  const [tempCapacities, setTempCapacities] = useState<Record<DeviceType, string>>({
    ps3: "0",
    ps4: "0",
    ps5: "0",
    stik_ps3: "0",
    stik_ps4: "0",
    tv: "0",
    playbox: "0"
  });
  const [isEditingMaster, setIsEditingMaster] = useState(false);

  // Registered Devices from global store
  const { devices } = useStokData();

  // Scanner state
  const [showScanner, setShowScanner] = useState(false);
  const [scanningError, setScanningError] = useState<string | null>(null);
  const qrCodeRef = useRef<any>(null);
  const [isTorchSupported, setIsTorchSupported] = useState(false);
  const [isTorchOn, setIsTorchOn] = useState(false);

  // Selected device for Status Update Modal
  const [updatingDevice, setUpdatingDevice] = useState<Partial<RegisteredDevice> | null>(null);
  const [updateStatus, setUpdateStatus] = useState<"baik" | "rusak">("baik");
  const [updateKeterangan, setUpdateKeterangan] = useState("");
  const [updateStikType, setUpdateStikType] = useState<"OP" | "OM">("OP");

  // Generator form state
  const [genType, setGenType] = useState<DeviceType>("ps4");
  const [genNumber, setGenNumber] = useState<number | "">(1);
  const [genStikType, setGenStikType] = useState<"OP" | "OM" | "">("OM");
  const [genBgColor, setGenBgColor] = useState("#1e1b4b");
  const [genTextColor, setGenTextColor] = useState("#ffffff");
  const [editingStickerId, setEditingStickerId] = useState<string | null>(null);

  const stickerPreviewRef = useRef<HTMLDivElement>(null);

  // PDF Download States
  const [isGeneratingPdf, setIsGeneratingPdf] = useState(false);
  const [pdfProgress, setPdfProgress] = useState(0);
  const [pdfLoadingText, setPdfLoadingText] = useState("");
  const [preloadedQrCodes, setPreloadedQrCodes] = useState<Record<string, string>>({});

  // Stiker terpilih di Riwayat (checkbox). pdfTargetIds = daftar yang sedang dicetak (null = semua).
  const [selectedStickerIds, setSelectedStickerIds] = useState<string[]>([]);
  const [pdfTargetIds, setPdfTargetIds] = useState<string[] | null>(null);
  const toggleStickerSelect = (id: string) =>
    setSelectedStickerIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const buildStickerPages = (devices: RegisteredDevice[]) => {
    // Group devices by category
    const squareDevices: RegisteredDevice[] = [];
    const stikPs4Devices: RegisteredDevice[] = [];
    const stikPs3Devices: RegisteredDevice[] = [];

    devices.forEach((dev) => {
      if (dev.type === "stik_ps4") {
        stikPs4Devices.push(dev);
      } else if (dev.type === "stik_ps3") {
        stikPs3Devices.push(dev);
      } else {
        squareDevices.push(dev);
      }
    });

    // Sort each group
    const sortByNum = (a: RegisteredDevice, b: RegisteredDevice) => a.type.localeCompare(b.type) || a.number - b.number;
    squareDevices.sort(sortByNum);
    stikPs4Devices.sort(sortByNum);
    stikPs3Devices.sort(sortByNum);

    const chunkedPages: { type: "square" | "stik_ps4" | "stik_ps3"; devices: RegisteredDevice[] }[] = [];

    // Chunk square devices (15 per page)
    for (let i = 0; i < squareDevices.length; i += 15) {
      chunkedPages.push({
        type: "square",
        devices: squareDevices.slice(i, i + 15)
      });
    }

    // Chunk stik_ps4 devices (44 per page)
    for (let i = 0; i < stikPs4Devices.length; i += 44) {
      chunkedPages.push({
        type: "stik_ps4",
        devices: stikPs4Devices.slice(i, i + 44)
      });
    }

    // Chunk stik_ps3 devices (65 per page)
    for (let i = 0; i < stikPs3Devices.length; i += 65) {
      chunkedPages.push({
        type: "stik_ps3",
        devices: stikPs3Devices.slice(i, i + 65)
      });
    }

    return chunkedPages;
  };

  const pages = useMemo(
    () => buildStickerPages(pdfTargetIds ? devices.filter((d) => pdfTargetIds.includes(d.id)) : devices),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [devices, pdfTargetIds]
  );

  const sortedDevicesAll = useMemo(
    () => [...devices].sort((a, b) => a.type.localeCompare(b.type) || a.number - b.number),
    [devices]
  );

  // Buang pilihan yang unitnya sudah dihapus
  useEffect(() => {
    setSelectedStickerIds((prev) => {
      const next = prev.filter((id) => devices.some((d) => d.id === id));
      return next.length === prev.length ? prev : next;
    });
  }, [devices]);

  // Listen to Master Capacities
  useEffect(() => {
    const unsub = onSnapshot(doc(db, "data", "master_devices"), (snap) => {
      if (snap.exists()) {
        const data = snap.data() as Record<DeviceType, number>;
        const sanitized: Record<DeviceType, number> = {
          ps3: data.ps3 || 0,
          ps4: data.ps4 || 0,
          ps5: data.ps5 || 0,
          stik_ps3: data.stik_ps3 || 0,
          stik_ps4: data.stik_ps4 || 0,
          tv: data.tv || 0,
          playbox: data.playbox || 0
        };
        setMasterCapacities(sanitized);
        setTempCapacities({
          ps3: String(sanitized.ps3),
          ps4: String(sanitized.ps4),
          ps5: String(sanitized.ps5),
          stik_ps3: String(sanitized.stik_ps3),
          stik_ps4: String(sanitized.stik_ps4),
          tv: String(sanitized.tv),
          playbox: String(sanitized.playbox)
        });
      }
    });
    return () => unsub();
  }, []);



  // Save Master Capacities
  const handleSaveMaster = async () => {
    if (!isOwner) return;
    const updatePayload: Record<DeviceType, number> = {
      ps3: Math.max(0, parseInt(tempCapacities.ps3) || 0),
      ps4: Math.max(0, parseInt(tempCapacities.ps4) || 0),
      ps5: Math.max(0, parseInt(tempCapacities.ps5) || 0),
      stik_ps3: Math.max(0, parseInt(tempCapacities.stik_ps3) || 0),
      stik_ps4: Math.max(0, parseInt(tempCapacities.stik_ps4) || 0),
      tv: Math.max(0, parseInt(tempCapacities.tv) || 0),
      playbox: Math.max(0, parseInt(tempCapacities.playbox) || 0)
    };
    try {
      await setDoc(doc(db, "data", "master_devices"), updatePayload, { merge: true });
      setIsEditingMaster(false);
    } catch (e) {
      console.error("Error saving master capacities:", e);
      alert("Gagal menyimpan data master kapasitas.");
    }
  };

  // Check if torch is supported
  const checkTorchSupport = () => {
    try {
      if (qrCodeRef.current && qrCodeRef.current.isScanning) {
        const capabilities = qrCodeRef.current.getRunningTrackCameraCapabilities();
        if (capabilities && typeof capabilities.torchFeature === "function") {
          const torch = capabilities.torchFeature();
          if (torch.isSupported()) {
            setIsTorchSupported(true);
            setIsTorchOn(!!torch.value());
          }
        }
      }
    } catch (e) {
      console.warn("Error checking torch support:", e);
    }
  };

  // Toggle the torch
  const toggleTorch = async () => {
    if (!isTorchSupported) {
      alert("Lampu senter tidak didukung oleh browser di perangkat ini. Silakan aktifkan senter secara manual dari Control Center.");
      return;
    }
    try {
      if (qrCodeRef.current && qrCodeRef.current.isScanning) {
        const capabilities = qrCodeRef.current.getRunningTrackCameraCapabilities();
        if (capabilities && typeof capabilities.torchFeature === "function") {
          const torch = capabilities.torchFeature();
          if (torch.isSupported()) {
            const nextState = !isTorchOn;
            await torch.apply(nextState);
            setIsTorchOn(nextState);
          }
        }
      }
    } catch (e) {
      console.error("Error toggling torch:", e);
      alert("Gagal mengontrol lampu senter di perangkat ini.");
    }
  };

  // QR Scanning trigger
  const startScanning = async () => {
    setShowScanner(true);
    setScanningError(null);
    setTimeout(async () => {
      try {
        const element = document.getElementById("qr-reader-view");
        if (!element) {
          console.warn("qr-reader-view not found in DOM yet");
          return;
        }

        const { Html5Qrcode } = await import("html5-qrcode");
      const html5QrCode = new Html5Qrcode("qr-reader-view");
        qrCodeRef.current = html5QrCode;
        
        const config = { 
          fps: 15, 
          qrbox: (width: number, height: number) => {
            const size = Math.min(width, height) * 0.75;
            return { width: size, height: size };
          }
        };
        
        // Try environment/back camera first
        try {
          await html5QrCode.start(
            { facingMode: "environment" },
            config,
            (decodedText) => {
              handleScannedId(decodedText);
              stopScanning();
            },
            () => {} // scan silently
          );
          checkTorchSupport();
        } catch (firstErr) {
          console.warn("Failed back camera, trying front camera...", firstErr);
          try {
            await html5QrCode.start(
              { facingMode: "user" },
              config,
              (decodedText) => {
                handleScannedId(decodedText);
                stopScanning();
              },
              () => {} // scan silently
            );
            checkTorchSupport();
          } catch (secondErr) {
            console.warn("Failed front camera, trying default available camera...", secondErr);
            const { Html5Qrcode } = await import("html5-qrcode");
      const devices = await Html5Qrcode.getCameras();
            if (devices && devices.length > 0) {
              await html5QrCode.start(
                devices[0].id,
                config,
                (decodedText) => {
                  handleScannedId(decodedText);
                  stopScanning();
                },
                () => {} // scan silently
              );
              checkTorchSupport();
            } else {
              throw new Error("No camera devices found");
            }
          }
        }
      } catch (err: any) {
        console.error("Camera access error:", err);
        setScanningError("Gagal mengakses kamera. Pastikan izin kamera telah diberikan atau gunakan opsi Upload Gambar.");
      }
    }, 350);
  };

  const stopScanning = async () => {
    if (qrCodeRef.current) {
      if (qrCodeRef.current.isScanning) {
        try {
          await qrCodeRef.current.stop();
        } catch (e) {
          console.error("Stop scanning error:", e);
        }
      }
      qrCodeRef.current = null;
    }
    setShowScanner(false);
    setIsTorchSupported(false);
    setIsTorchOn(false);
  };

  useEffect(() => {
    const handleGlobalScan = () => {
      startScanning();
    };
    window.addEventListener("trigger-device-scan", handleGlobalScan);

    return () => {
      window.removeEventListener("trigger-device-scan", handleGlobalScan);
      if (qrCodeRef.current && qrCodeRef.current.isScanning) {
        qrCodeRef.current.stop().catch(console.error);
      }
    };
  }, []);

  // Process scanned or manual device ID
  const handleScannedId = async (idText: string) => {
    const trimmedId = idText.trim();
    
    // Validate if it is a valid format: e.g. type_number
    const match = trimmedId.match(/^([a-z0-9_]+)_(\d+)$/);
    if (!match) {
      alert(`Format QR Code tidak dikenali: "${trimmedId}". Pastikan QR Code digenerate dari aplikasi ini.`);
      return;
    }

    const typeCandidate = match[1] as DeviceType;
    const numCandidate = parseInt(match[2]);

    if (!DEVICE_LABELS[typeCandidate]) {
      alert(`Tipe device "${typeCandidate}" tidak terdaftar dalam sistem.`);
      return;
    }

    // Lookup device in Firestore
    const existing = devices.find(d => d.id === trimmedId);

    if (existing) {
      setUpdatingDevice(existing);
      setUpdateStatus(existing.status);
      setUpdateKeterangan(existing.keterangan);
      if (existing.type.startsWith("stik")) {
        setUpdateStikType(existing.stikType === "OM" ? "OM" : "OP");
      }
    } else {
      // Create temporary mock device if scanned unregistered sticker
      setUpdatingDevice({
        id: trimmedId,
        type: typeCandidate,
        number: numCandidate,
        status: "baik",
        keterangan: "",
        stikType: typeCandidate.startsWith("stik") ? "OP" : ""
      });
      setUpdateStatus("baik");
      setUpdateKeterangan("");
      if (typeCandidate.startsWith("stik")) {
        setUpdateStikType("OP");
      }
    }
  };

  // Upload scan file fallback
  const handleUploadScanFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const file = e.target.files[0];
      const { Html5Qrcode } = await import("html5-qrcode");
      const html5QrCode = new Html5Qrcode("qr-reader-file-temp");
      html5QrCode.scanFile(file, false)
        .then((decodedText) => {
          handleScannedId(decodedText);
          html5QrCode.clear();
        })
        .catch((err) => {
          alert("Gagal membaca QR Code dari file. Pastikan QR code terlihat jelas & berada di tengah gambar.");
          console.error(err);
          html5QrCode.clear();
        });
    }
  };

  // Update device status in Firestore
  const handleSaveStatusUpdate = async () => {
    if (!updatingDevice?.id) return;
    
    const deviceId = updatingDevice.id;
    const isNew = !devices.some(d => d.id === deviceId);
    const existingDevice = devices.find(d => d.id === deviceId);

    const newHistoryEntry = {
      updatedAt: Date.now(),
      updatedBy: currentUserEmail || "Admin",
      status: updateStatus,
      keterangan: updateStatus === "rusak" ? updateKeterangan : "Diperbaiki / Kondisi Normal"
    };

    const currentHistory = existingDevice?.history || [];
    const updatedHistory = [...currentHistory, newHistoryEntry];

    const updatedData: Partial<RegisteredDevice> = {
      status: updateStatus,
      keterangan: updateStatus === "rusak" ? updateKeterangan : "",
      updatedAt: Date.now(),
      updatedBy: currentUserEmail || "Admin",
      history: updatedHistory
    };

    if (updatingDevice.type?.startsWith("stik")) {
      updatedData.stikType = updateStikType;
    }

    try {
      if (isNew) {
        // If it's a completely new scanned device, initialize other values
        const payload: RegisteredDevice = {
          id: deviceId,
          type: updatingDevice.type as DeviceType,
          number: updatingDevice.number || 1,
          stikType: updatingDevice.type?.startsWith("stik") ? updateStikType : "",
          status: updateStatus,
          keterangan: updateStatus === "rusak" ? updateKeterangan : "",
          stickerColor: "#1e1b4b", // default navy
          fontColor: "#ffffff",
          updatedAt: Date.now(),
          updatedBy: currentUserEmail || "Admin",
          history: [newHistoryEntry]
        };
        await setDoc(doc(db, "monitoring_devices", deviceId), payload);
      } else {
        await updateDoc(doc(db, "monitoring_devices", deviceId), updatedData);
      }
      setUpdatingDevice(null);
    } catch (e) {
      console.error("Error updating device status:", e);
      alert("Gagal mengupdate status kondisi device.");
    }
  };

  // Save/Generate Sticker Config
  const handleSaveSticker = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOwner) return;

    const numValue = genNumber === "" ? 1 : genNumber;
    const deviceId = `${genType}_${String(numValue).padStart(2, "0")}`;

    // check if it's already registered under another ID
    const duplicate = devices.find(d => d.id === deviceId && d.id !== editingStickerId);
    if (duplicate && !editingStickerId) {
      if (!(await konfirmasi(`${DEVICE_LABELS[genType]} nomor ${numValue} sudah terdaftar. Desain stikernya akan diganti.`, { judul: "Timpa stiker?", ya: "Timpa", bahaya: true }))) {
        return;
      }
    }

    try {
      const existingData = devices.find(d => d.id === deviceId);
      
      const payload: RegisteredDevice = {
        id: deviceId,
        type: genType,
        number: numValue,
        stikType: genType.startsWith("stik") ? genStikType : "",
        status: existingData?.status || "baik",
        keterangan: existingData?.keterangan || "",
        stickerColor: genBgColor,
        fontColor: genTextColor,
        updatedAt: Date.now(),
        updatedBy: currentUserEmail || "Owner"
      };

      await setDoc(doc(db, "monitoring_devices", deviceId), payload);
      
      // If we edited a sticker and changed its ID (type/number changed), delete the old one
      if (editingStickerId && editingStickerId !== deviceId) {
        await deleteDoc(doc(db, "monitoring_devices", editingStickerId));
      }

      setEditingStickerId(deviceId); // Display current preview
      alert("Stiker berhasil disimpan ke database!");
    } catch (e) {
      console.error(e);
      alert("Gagal menyimpan konfigurasi stiker.");
    }
  };

  // Open sticker editor from list (Mac: langsung di Inspector kanan; HP/inspector tertutup: buka Sheet Studio)
  const startEditSticker = (dev: RegisteredDevice, bukaSheetJikaPerlu = true) => {
    setGenType(dev.type);
    setGenNumber(dev.number);
    setGenStikType(dev.stikType || (dev.type.startsWith("stik") ? "OM" : ""));
    setGenBgColor(dev.stickerColor);
    setGenTextColor(dev.fontColor);
    setEditingStickerId(dev.id);
    if (!pakaiInspector && bukaSheetJikaPerlu) {
      setStickerStudioOpen(true);
    }
  };

  // Start creating a new sticker (auto-next number for current type)
  const startCreateSticker = (typeOverride?: DeviceType) => {
    const tipe = typeOverride ?? (stikerTypeFilter !== "semua" ? stikerTypeFilter : genType);
    const maxNum = devices
      .filter((d) => d.type === tipe)
      .reduce((m, d) => Math.max(m, d.number), 0);
    setGenType(tipe);
    setGenNumber(maxNum + 1);
    setGenStikType(tipe.startsWith("stik") ? "OM" : "");
    setEditingStickerId(null);
    if (!pakaiInspector) {
      setStickerStudioOpen(true);
    }
  };

  // Toggle 1-tap complaint preset into updateKeterangan
  const toggleKeluhanCepat = (label: string) => {
    setUpdateKeterangan((prev) => {
      const parts = prev
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const idx = parts.findIndex((p) => p.toLowerCase() === label.toLowerCase());
      if (idx >= 0) {
        parts.splice(idx, 1);
      } else {
        parts.push(label);
      }
      return parts.join(", ");
    });
  };

  // Delete device registration
  const handleDeleteDevice = async (id: string) => {
    if (!(await konfirmasi("Riwayat kondisi device ini ikut hilang.", { judul: "Hapus dari monitoring?", ya: "Hapus", bahaya: true }))) {
      return;
    }
    try {
      await deleteDoc(doc(db, "monitoring_devices", id));
      if (editingStickerId === id) {
        setEditingStickerId(null);
        setStickerStudioOpen(false);
      }
    } catch (e) {
      console.error(e);
      alert("Gagal menghapus device.");
    }
  };

  // Download Sticker PNG
  const handleDownloadSticker = async () => {
    if (!stickerPreviewRef.current) return;
    try {
      // Tunggu font selesai dimuat
      if (document.fonts) {
        await document.fonts.ready;
      }

      // Create a temporary container for rendering off-screen
      const tempContainer = document.createElement("div");
      tempContainer.style.position = "fixed";
      tempContainer.style.top = "0";
      tempContainer.style.left = "0";
      tempContainer.style.width = genType === "stik_ps4" ? "529px" : (genType === "stik_ps3" ? "265px" : "378px");
      tempContainer.style.height = genType === "stik_ps4" ? "76px" : (genType === "stik_ps3" ? "151px" : "378px");
      tempContainer.style.overflow = "hidden";
      tempContainer.style.zIndex = "-9999";
      tempContainer.style.opacity = "1";
      tempContainer.style.visibility = "visible";
      tempContainer.style.pointerEvents = "none";
      
      // Copy the HTML content of the sticker
      tempContainer.innerHTML = stickerPreviewRef.current.outerHTML;
      document.body.appendChild(tempContainer);
      
      const clonedSticker = tempContainer.firstChild as HTMLDivElement;
      clonedSticker.style.transform = "none";
      clonedSticker.style.margin = "0";
      clonedSticker.style.position = "relative";
      clonedSticker.style.boxShadow = "none"; // Remove shadow for clean stickers
      
      // Wait for any images (like the QR code) inside the clone to load
      const images = clonedSticker.getElementsByTagName("img");
      if (images.length > 0) {
        const qrImg = images[0];
        if (!qrImg.complete) {
          await new Promise((resolve) => {
            qrImg.onload = resolve;
            qrImg.onerror = resolve; // Continue anyway if it fails
          });
        }
      }

      const { default: html2canvas } = await import("html2canvas");
      const canvas = await html2canvas(clonedSticker, {
        scale: 8, // 8x scale (2x of previous 4x) for ultra-high resolution print quality
        useCORS: true,
        backgroundColor: null,
        logging: false,
        width: genType === "stik_ps4" ? 529 : (genType === "stik_ps3" ? 265 : 378),
        height: genType === "stik_ps4" ? 76 : (genType === "stik_ps3" ? 151 : 378)
      });

      document.body.removeChild(tempContainer);

      const link = document.createElement("a");
      link.download = `sticker_${editingStickerId || `${genType}_${String(genNumber === "" ? 1 : genNumber).padStart(2, "0")}`}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
    } catch (e) {
      console.error("Error capturing sticker:", e);
      alert("Gagal mengunduh stiker PNG.");
    }
  };

  // Download All Stickers PDF
  const handleDownloadAllStickersPDF = async (onlyIds?: string[]) => {
    const targetDevices = onlyIds && onlyIds.length ? devices.filter((d) => onlyIds.includes(d.id)) : devices;
    if (targetDevices.length === 0) {
      alert(onlyIds ? "Pilih minimal satu stiker untuk dicetak." : "Tidak ada stiker yang tersimpan di database.");
      return;
    }
    // Halaman PDF dihitung dari daftar target (bukan `pages` lama di closure)
    const targetPages = buildStickerPages(targetDevices);
    setPdfTargetIds(onlyIds && onlyIds.length ? targetDevices.map((d) => d.id) : null);

    setIsGeneratingPdf(true);
    setPdfProgress(5);
    setPdfLoadingText("Menyiapkan data stiker...");

    try {
      if (document.fonts) {
        await document.fonts.ready;
      }
      const sortedDevices = [...targetDevices].sort(
        (a, b) => a.type.localeCompare(b.type) || a.number - b.number
      );
      
      setPdfLoadingText("Mengunduh QR Code...");
      const loadedQrCodes: Record<string, string> = {};
      const totalDevices = sortedDevices.length;
      
      const batchSize = 5;
      for (let i = 0; i < totalDevices; i += batchSize) {
        const batch = sortedDevices.slice(i, i + batchSize);
        await Promise.all(
          batch.map(async (dev) => {
            const base64 = await preloadQrCode(dev.id);
            loadedQrCodes[dev.id] = base64;
          })
        );
        const loadedCount = Math.min(i + batchSize, totalDevices);
        setPdfProgress(Math.round(5 + (loadedCount / totalDevices) * 45));
      }

      setPreloadedQrCodes(loadedQrCodes);
      setPdfProgress(50);
      
      // Tunggu React untuk me-render halaman ke DOM
      await new Promise((resolve) => setTimeout(resolve, 650));

      const [{ default: jsPDF }, { default: html2canvas }] = await Promise.all([
        import("jspdf"),
        import("html2canvas"),
      ]);
      const pdf = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
        compress: true
      });

      const scale = 3.2; // Optimized 3.2x scale (600 DPI print quality, perfect balance between crispness and performance)

      const yieldToMain = async () => {
        const s = (window as any).scheduler;
        if (s && typeof s.yield === "function") {
          await s.yield();
        } else {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      };

      for (let pageIdx = 0; pageIdx < targetPages.length; pageIdx++) {
        setPdfLoadingText(`Merender halaman ${pageIdx + 1} dari ${targetPages.length}...`);
        await yieldToMain();

        const pageEl = document.getElementById(`pdf-page-${pageIdx}`);
        if (!pageEl) {
          console.error(`Elemen halaman pdf-page-${pageIdx} tidak ditemukan!`);
          continue;
        }

        const canvas = await html2canvas(pageEl, {
          scale,
          useCORS: true,
          backgroundColor: "#ffffff",
          logging: false
        });

        await yieldToMain();

        // Use JPEG with 92% compression quality instead of PNG to drastically reduce PDF file size and rendering load
        const imgData = canvas.toDataURL("image/jpeg", 0.92);

        if (pageIdx > 0) {
          pdf.addPage();
        }

        pdf.addImage(imgData, "JPEG", 0, 0, 210, 297, undefined, "FAST");
        setPdfProgress(Math.round(50 + ((pageIdx + 1) / targetPages.length) * 45));
      }

      setPdfLoadingText("Menyimpan PDF...");
      setPdfProgress(98);
      
      pdf.save(`stiker_${onlyIds && onlyIds.length ? `terpilih_${targetDevices.length}` : "all"}_urban_gaming_${toLocalYmd()}.pdf`);
      setPdfProgress(100);
      
      setTimeout(() => {
        setIsGeneratingPdf(false);
      }, 500);

    } catch (error) {
      console.error("Gagal generate PDF stiker:", error);
      alert("Terjadi kesalahan saat membuat PDF stiker.");
      setIsGeneratingPdf(false);
    }
  };

  // Helper to get device count by status
  const getDeviceStats = (type: DeviceType) => {
    const capacity = masterCapacities[type] || 0;
    const list = devices.filter(d => d.type === type && d.number <= capacity);
    
    // Count broken
    const rusakCount = list.filter(d => d.status === "rusak").length;
    
    // We assume default status of capacity slots are "baik" unless flagged "rusak"
    const baikCount = Math.max(0, capacity - rusakCount);

    return { total: capacity, baik: baikCount, rusak: rusakCount };
  };

  /** Unit terdaftar per "jenis#nomor" (urutan sama dengan find(): yang pertama dipakai). */
  const perNomor = useMemo(() => {
    const m = new Map<string, RegisteredDevice>();
    devices.forEach((d) => { const k = `${d.type}#${d.number}`; if (!m.has(k)) m.set(k, d); });
    return m;
  }, [devices]);
  const statsJenis = useMemo(
    () => JENIS_ALAT.map((j) => ({ ...j, stats: getDeviceStats(j.type) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [devices, masterCapacities]
  );
  const totalAlat = statsJenis.reduce((a, j) => a + j.stats.total, 0);
  const totalBaik = statsJenis.reduce((a, j) => a + j.stats.baik, 0);
  const totalRusak = statsJenis.reduce((a, j) => a + j.stats.rusak, 0);
  const persenSiap = totalAlat > 0 ? Math.round((totalBaik / totalAlat) * 100) : 0;

  const totalBelumDidata = useMemo(() => {
    let n = 0;
    for (const j of statsJenis) {
      for (let i = 1; i <= j.stats.total; i++) {
        if (!perNomor.has(`${j.type}#${i}`)) n++;
      }
    }
    return n;
  }, [statsJenis, perNomor]);

  const rusakDevices = useMemo(() => {
    const out: { deviceId: string; type: DeviceType; label: string; number: number; stikType: string; keterangan: string }[] = [];
    for (const j of statsJenis) {
      for (let i = 1; i <= j.stats.total; i++) {
        const reg = perNomor.get(`${j.type}#${i}`);
        if (reg && reg.status === "rusak") {
          out.push({
            deviceId: reg.id,
            type: j.type,
            label: j.label,
            number: i,
            stikType: reg.stikType || "",
            keterangan: reg.keterangan || "Belum ada keterangan kerusakan",
          });
        }
      }
    }
    return out;
  }, [statsJenis, perNomor]);

  /** Tutup lembar kapasitas tanpa menyimpan: isian kembali ke angka tersimpan. */
  const batalEditMaster = () => {
    setTempCapacities({
      ps3: String(masterCapacities.ps3),
      ps4: String(masterCapacities.ps4),
      ps5: String(masterCapacities.ps5),
      stik_ps3: String(masterCapacities.stik_ps3),
      stik_ps4: String(masterCapacities.stik_ps4),
      tv: String(masterCapacities.tv),
      playbox: String(masterCapacities.playbox),
    });
    setIsEditingMaster(false);
  };

  // QR Code creation string helper — selalu sinkron dengan tipe & nomor aktif
  const activeStickerId = `${genType}_${String(genNumber === "" ? 1 : genNumber).padStart(2, "0")}`;
  const qrUrl = useMemo(() => {
    return `https://api.qrserver.com/v1/create-qr-code/?size=500x500&data=${encodeURIComponent(activeStickerId)}&ecc=M`;
  }, [activeStickerId]);

  // Filter & grup daftar Stiker
  const filteredStickerDevices = useMemo(() => {
    const q = stikerSearch.trim().toLowerCase();
    return sortedDevicesAll.filter((d) => {
      if (stikerTypeFilter !== "semua" && d.type !== stikerTypeFilter) return false;
      if (!q) return true;
      const numPad = String(d.number).padStart(2, "0");
      return (
        d.id.toLowerCase().includes(q) ||
        DEVICE_LABELS[d.type].toLowerCase().includes(q) ||
        numPad.includes(q) ||
        String(d.number).includes(q) ||
        (d.stikType || "").toLowerCase().includes(q) ||
        (d.status === "rusak" ? "rusak" : "normal baik").includes(q) ||
        (d.keterangan || "").toLowerCase().includes(q) ||
        (d.stickerColor || "").toLowerCase().includes(q) ||
        (d.updatedBy || "").toLowerCase().includes(q)
      );
    });
  }, [sortedDevicesAll, stikerTypeFilter, stikerSearch]);

  const stickerGroups = useMemo(() => {
    return JENIS_ALAT.map((j) => {
      const rows = filteredStickerDevices.filter((d) => d.type === j.type);
      const rusak = rows.filter((d) => d.status === "rusak").length;
      return { ...j, rows, rusak };
    }).filter((g) => g.rows.length > 0);
  }, [filteredStickerDevices]);

  const countByType = useMemo(() => {
    const m: Partial<Record<DeviceType, number>> = {};
    for (const d of devices) m[d.type] = (m[d.type] || 0) + 1;
    return m;
  }, [devices]);

  // Keyboard shortcuts macOS: ⌘F cari & ⌘S simpan (hanya saat tidak ada modal di atasnya)
  useEffect(() => {
    if (!mac) return;
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const adaModal = Boolean(document.querySelector('[aria-modal="true"]'));
      if (k === "f" && !adaModal) {
        const id = hal === "stiker" ? "cari-stiker" : "cari-kondisi";
        const el = document.getElementById(id) as HTMLInputElement | null;
        if (el) {
          e.preventDefault();
          el.focus();
          el.select();
        }
      } else if (k === "s" && !adaModal) {
        if (hal === "kondisi" && updatingDevice && pakaiInspector) {
          e.preventDefault();
          handleSaveStatusUpdate();
        } else if (hal === "stiker" && pakaiInspector && formStikerRef.current) {
          e.preventDefault();
          formStikerRef.current.requestSubmit();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // 2-Tier pemisahan Kondisi (Tier 1: Konsol & Layar pas tinggi isi; Tier 2: Stik 2 kolom seimbang)
  const kondisiQuery = kondisiSearch.trim().toLowerCase();
  const filterSlotKondisi = (type: DeviceType, label: string, total: number) => {
    const items: { badgeNum: number; deviceId: string; registered?: RegisteredDevice }[] = [];
    for (let index = 0; index < total; index++) {
      const badgeNum = index + 1;
      const deviceId = `${type}_${String(badgeNum).padStart(2, "0")}`;
      const registered = perNomor.get(`${type}#${badgeNum}`);
      const isRusak = registered?.status === "rusak";
      if (kondisiFilter === "rusak" && !isRusak) continue;
      if (kondisiFilter === "baik" && isRusak) continue;
      if (kondisiQuery) {
        const numPad = String(badgeNum).padStart(2, "0");
        const hay = `${deviceId} ${label} ${numPad} ${registered?.stikType || ""} ${registered?.keterangan || ""} ${isRusak ? "rusak" : registered ? "baik normal" : "belum didata"}`.toLowerCase();
        if (!hay.includes(kondisiQuery)) continue;
      }
      items.push({ badgeNum, deviceId, registered });
    }
    return items;
  };

  const activeJenisDenganSlot = useMemo(() => {
    return statsJenis
      .filter((j) => j.stats.total > 0)
      .map((j) => ({ ...j, slots: filterSlotKondisi(j.type, j.label, j.stats.total) }))
      .filter((j) => (kondisiFilter === "semua" && !kondisiQuery ? true : j.slots.length > 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [statsJenis, perNomor, kondisiFilter, kondisiQuery]);

  const tierKonsolLayar = activeJenisDenganSlot.filter((j) => !j.type.startsWith("stik"));
  const tierStik = activeJenisDenganSlot.filter((j) => j.type.startsWith("stik"));

  const renderKondisiCard = (
    item: (typeof activeJenisDenganSlot)[number],
    padatStik: boolean
  ) => {
    const { type, label, color, stats, slots } = item;
    return (
      <section
        key={type}
        className={cx(mac ? kartu : tile, "min-w-0 p-3.5 desk:p-3.5")}
        aria-label={`${label}: ${stats.baik} baik, ${stats.rusak} rusak`}
      >
        <div className="flex items-center gap-2">
          <IconBadge color={color} size="sm">{ikonAlat(type)}</IconBadge>
          <h3 className="min-w-0 flex-1 truncate text-subhead font-semibold text-label">{label}</h3>
          <span className="shrink-0 text-caption font-medium tabular-nums text-label-2">
            <b className="font-semibold text-positive">{stats.baik}</b> baik
            {stats.rusak > 0 || padatStik ? (
              <>
                {" · "}
                <b className={cx("font-semibold", stats.rusak ? "text-negative" : "text-label-2")}>{stats.rusak}</b> rusak
              </>
            ) : null}
          </span>
        </div>
        <div
          className={cx(
            "mt-2.5 grid gap-1.5",
            padatStik
              ? "grid-cols-5 sm:grid-cols-6 desk:grid-cols-6"
              : "grid-cols-[repeat(auto-fill,minmax(42px,1fr))]"
          )}
        >
          {slots.map(({ badgeNum, deviceId, registered }) => {
            const dipilih = updatingDevice?.id === deviceId;
            const gaya = !registered
              ? "border border-dashed border-sep text-label-3 hover:border-label-3/70"
              : registered.status === "rusak"
                ? "bg-negative/10 text-negative ring-1 ring-inset ring-negative/30 hover:bg-negative/15"
                : "bg-positive/10 text-positive ring-1 ring-inset ring-positive/25 hover:bg-positive/15";
            return (
              <button
                type="button"
                key={deviceId}
                onClick={() => handleScannedId(deviceId)}
                aria-pressed={dipilih || undefined}
                className={cx(
                  "flex hit-44 h-10 desk:h-9 min-w-0 flex-col items-center justify-center rounded-control font-mono text-footnote font-semibold leading-none tabular-nums transition-[transform,background-color,box-shadow] active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                  gaya,
                  dipilih && "ring-2 ring-tint ring-offset-1 ring-offset-surface"
                )}
                title={
                  registered?.status === "rusak"
                    ? `Rusak: ${registered.keterangan || "Tanpa keterangan"}`
                    : registered
                      ? "Kondisi normal"
                      : "Belum didata"
                }
                aria-label={`${label} nomor ${badgeNum}${registered?.stikType ? ` ${registered.stikType}` : ""}: ${registered ? (registered.status === "rusak" ? "rusak" : "baik") : "belum didata"}`}
              >
                <span>{String(badgeNum).padStart(2, "0")}</span>
                {registered?.stikType && (
                  <span className="mt-0.5 text-caption2 font-semibold leading-none opacity-80">{registered.stikType}</span>
                )}
              </button>
            );
          })}
        </div>
      </section>
    );
  };

  /** Legenda resmi kondisi (detail kotak persegi membulat & kotak garis putus-putus Belum didata dipertahankan 100%). */
  const legendaKondisi = (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-0.5 text-caption text-label-2" aria-hidden>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm bg-positive/25 ring-1 ring-inset ring-positive/40" />
        Baik{totalAlat > 0 ? ` (${totalBaik})` : ""}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm bg-negative/20 ring-1 ring-inset ring-negative/40" />
        Rusak{totalAlat > 0 ? ` (${totalRusak})` : ""}
      </span>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-label-3" />
        Belum didata{totalBelumDidata > 0 ? ` (${totalBelumDidata})` : ""}
      </span>
      <span className="text-label-3">
        {pakaiInspector ? "Klik nomor untuk ubah kondisi di panel kanan." : "Ketuk nomor untuk ubah kondisi."}
      </span>
    </div>
  );

  // Kolom DataTable macOS 27 untuk halaman Stiker (kolom Keterangan fleksibel, Warna & Diperbarui rata kanan ke tepi)
  const kolomStiker: KolomData<RegisteredDevice>[] = [
    {
      key: "sel",
      label: "✓",
      width: "36px",
      align: "center",
      render: (dev) => (
        <input
          type="checkbox"
          aria-label={`Pilih stiker ${dev.id}`}
          checked={selectedStickerIds.includes(dev.id)}
          onClick={(e) => e.stopPropagation()}
          onChange={() => toggleStickerSelect(dev.id)}
          className="h-3.5 w-3.5 cursor-pointer accent-tint"
        />
      ),
    },
    {
      key: "id",
      label: "ID unit",
      width: "136px",
      sort: (d) => d.id,
      render: (d) => <span className="font-mono font-semibold text-label">{d.id}</span>,
    },
    {
      key: "no",
      label: "No",
      width: "48px",
      align: "right",
      sort: (d) => d.number,
      render: (d) => <span className="font-mono tabular-nums text-label-2">{String(d.number).padStart(2, "0")}</span>,
    },
    {
      key: "kat",
      label: "Kategori",
      width: "76px",
      sort: (d) => d.stikType || "",
      render: (d) =>
        d.stikType ? (
          <Pill tone={d.stikType === "OM" ? "tint" : "positive"}>{d.stikType}</Pill>
        ) : (
          <span className="text-label-3">—</span>
        ),
    },
    {
      key: "kondisi",
      label: "Kondisi",
      width: "84px",
      sort: (d) => (d.status === "rusak" ? 0 : 1),
      render: (d) => (
        <Pill tone={d.status === "baik" ? "positive" : "negative"}>
          {d.status === "baik" ? "Normal" : "Rusak"}
        </Pill>
      ),
    },
    {
      key: "keterangan",
      label: "Keterangan",
      sort: (d) => (d.status === "rusak" ? d.keterangan || "" : ""),
      render: (d) =>
        d.status === "rusak" && d.keterangan ? (
          <span className="block truncate text-caption text-label-2" title={d.keterangan}>
            {d.keterangan}
          </span>
        ) : (
          <span className="text-label-3">—</span>
        ),
    },
    {
      key: "warna",
      label: "Warna stiker",
      width: "124px",
      render: (d) => (
        <span className="inline-flex items-center gap-2">
          <span
            className="h-3.5 w-3.5 shrink-0 rounded-full ring-1 ring-inset ring-black/20 dark:ring-white/30"
            style={{ backgroundColor: d.stickerColor }}
          />
          <span className="font-mono text-caption text-label-2">{d.stickerColor.toUpperCase()}</span>
        </span>
      ),
    },
    {
      key: "upd",
      label: "Diperbarui",
      width: "168px",
      align: "right",
      sort: (d) => d.updatedAt || 0,
      render: (d) => (
        <span className="block truncate text-caption text-label-2" title={d.updatedAt ? new Date(d.updatedAt).toLocaleString("id-ID") : undefined}>
          {d.updatedBy.split("@")[0]} · {formatWaktuSingkat(d.updatedAt)}
        </span>
      ),
    },
  ];

  const menuBarisStiker = (dev: RegisteredDevice): MenuEntry[] => {
    const dipilih = selectedStickerIds.includes(dev.id);
    return [
      { label: "Ubah desain di Studio", icon: <Edit className="h-3.5 w-3.5" />, onSelect: () => startEditSticker(dev, true) },
      { label: dipilih ? "Batal pilih untuk PDF" : "Pilih untuk cetak PDF", icon: <Check className="h-3.5 w-3.5" />, onSelect: () => toggleStickerSelect(dev.id) },
      { label: "Cetak PDF unit ini", icon: <QrCode className="h-3.5 w-3.5" />, onSelect: () => handleDownloadAllStickersPDF([dev.id]) },
      "separator",
      { label: "Hapus unit", icon: <Trash2 className="h-3.5 w-3.5" />, destructive: true, onSelect: () => handleDeleteDevice(dev.id) },
    ];
  };

  const activePresetName = PRESET_COLORS.find(
    (c) => c.bg.toLowerCase() === genBgColor.toLowerCase() && c.text.toLowerCase() === genTextColor.toLowerCase()
  )?.name;

  const ukuranStikerSaatIni =
    genType === "stik_ps4"
      ? UKURAN_STIKER_LABEL.stik_ps4
      : genType === "stik_ps3"
        ? UKURAN_STIKER_LABEL.stik_ps3
        : UKURAN_STIKER_LABEL.square;

  /** DOM Live Preview Stiker (ukuran & struktur html2canvas 100% dipertahankan; hanya pembungkus skalanya adaptif). */
  const renderStickerPreviewElement = (untukInspector: boolean) => {
    const scaleCls = untukInspector
      ? genType === "stik_ps4"
        ? "scale-[0.46]"
        : genType === "stik_ps3"
          ? "scale-[0.82]"
          : "scale-[0.43]"
      : genType === "stik_ps4"
        ? "scale-[0.52] min-[400px]:scale-[0.60]"
        : genType === "stik_ps3"
          ? "scale-[0.78] min-[400px]:scale-[0.88]"
          : "scale-[0.42] min-[400px]:scale-[0.48]";
    const stageH = untukInspector
      ? genType === "stik_ps4"
        ? "h-[86px]"
        : genType === "stik_ps3"
          ? "h-[150px]"
          : "h-[188px]"
      : genType === "stik_ps4"
        ? "h-[84px]"
        : genType === "stik_ps3"
          ? "h-[150px]"
          : "h-[196px]";

    return (
      <div className={cx("relative flex w-full items-center justify-center overflow-hidden rounded-tile border border-dashed border-sep bg-surface-2/80 p-3", stageH)}>
        <div className={cx(scaleCls, "origin-center shrink-0")}>
          <div
            ref={stickerPreviewRef}
            className={`keep-case flex ${genType === "stik_ps4" || genType === "stik_ps3" ? "flex-row" : "flex-col"} items-center justify-between ${
              genType === "stik_ps4" ? "p-2.5" : (genType === "stik_ps3" ? "p-3.5" : "p-6")
            } relative select-none shadow-2xl`}
            style={{
              width: genType === "stik_ps4" ? "529px" : (genType === "stik_ps3" ? "265px" : "378px"),
              height: genType === "stik_ps4" ? "76px" : (genType === "stik_ps3" ? "151px" : "378px"),
              backgroundColor: genBgColor,
              color: genTextColor,
              fontFamily: "Inter, Roboto, sans-serif",
              borderRadius: genType === "stik_ps4" ? "8px" : (genType === "stik_ps3" ? "12px" : "24px"),
              boxSizing: "border-box",
              textAlign: genType === "stik_ps4" || genType === "stik_ps3" ? "left" : "center",
              border: genBgColor.toLowerCase() === "#ffffff" || genBgColor.toLowerCase() === "#fff"
                ? "2px dashed #cbd5e1"
                : "none"
            }}
          >
            {genType === "stik_ps4" && (
              <>
                {/* Left side details */}
                <div className="flex flex-col justify-center items-start h-full text-left gap-0.5">
                  <h2 className="text-[12px] font-black tracking-wide leading-tight select-none uppercase">URBAN GAMING</h2>
                  <p className="text-[8px] font-black tracking-widest opacity-85 uppercase select-none">STIK PS4</p>
                  <div className="flex items-center gap-1.5 mt-0.5 select-none">
                    {/* OM Badge */}
                    <svg width="24" height="12" style={{ display: "inline-block" }}>
                      <rect width="24" height="12" rx="3" fill="#000000" />
                      <text
                        x="12"
                        y="9"
                        textAnchor="middle"
                        fontFamily="Inter, Roboto, sans-serif"
                        fontWeight="900"
                        fontSize="7"
                        fill="#ffffff"
                      >OM</text>
                    </svg>
                    {/* OP Badge */}
                    <svg width="24" height="12" style={{ display: "inline-block" }}>
                      <rect x="0.5" y="0.5" width="23" height="11" rx="2.5" fill="#ffffff" stroke="#000000" strokeWidth="0.75" />
                      <text
                        x="12"
                        y="9"
                        textAnchor="middle"
                        fontFamily="Inter, Roboto, sans-serif"
                        fontWeight="900"
                        fontSize="7"
                        fill="#000000"
                      >OP</text>
                    </svg>
                  </div>
                </div>

                {/* Right side: Number and QR Code */}
                <div className="flex items-center gap-3">
                  <h1 className="text-[32px] font-black font-mono tracking-tighter select-none leading-none">
                    {genNumber === "" ? "00" : String(genNumber).padStart(2, "0")}
                  </h1>
                  <div
                    className={`p-1 bg-white rounded-lg shadow-inner flex items-center justify-center shrink-0 border ${
                      genBgColor.toLowerCase() === "#ffffff" || genBgColor.toLowerCase() === "#fff"
                        ? "border-zinc-200"
                        : "border-white/20"
                    }`}
                  >
                    <img
                      src={qrUrl}
                      alt="QR Code"
                      className="w-11 h-11 object-contain select-none"
                      crossOrigin="anonymous"
                    />
                  </div>
                </div>
              </>
            )}

            {genType === "stik_ps3" && (
              <>
                {/* Left side details */}
                <div className="flex-1 flex flex-col justify-between items-start h-full text-left pr-3">
                  <div className="flex flex-col items-start">
                    <h2 className="text-[10px] font-black tracking-[0.2em] leading-tight select-none uppercase">URBAN GAMING</h2>
                    <p className="text-[7px] font-black tracking-widest opacity-85 mt-0.5 uppercase select-none">STIK PS3</p>
                  </div>

                  <div className="flex flex-col items-start gap-1 mt-1">
                    <div className="flex items-center gap-1 select-none my-0.5" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}>
                      <svg width="24" height="12" style={{ display: "inline-block", verticalAlign: "middle" }}>
                        <rect width="24" height="12" rx="3" fill="#000000" />
                        <text
                          x="12"
                          y="9"
                          textAnchor="middle"
                          fontFamily="Inter, Roboto, sans-serif"
                          fontWeight="900"
                          fontSize="7"
                          fill="#ffffff"
                        >OM</text>
                      </svg>
                      <svg width="24" height="12" style={{ display: "inline-block", verticalAlign: "middle" }}>
                        <rect x="0.5" y="0.5" width="23" height="11" rx="2.5" fill="#ffffff" stroke="#000000" strokeWidth="0.75" />
                        <text
                          x="12"
                          y="9"
                          textAnchor="middle"
                          fontFamily="Inter, Roboto, sans-serif"
                          fontWeight="900"
                          fontSize="7"
                          fill="#000000"
                        >OP</text>
                      </svg>
                    </div>
                    <h1 className="text-3xl font-black font-mono tracking-tighter select-none leading-none">
                      {genNumber === "" ? "00" : String(genNumber).padStart(2, "0")}
                    </h1>
                  </div>
                </div>

                {/* Right side: QR Code */}
                <div
                  className={`p-1.5 rounded-xl shadow-inner flex items-center justify-center shrink-0 border ${
                    genBgColor.toLowerCase() === "#ffffff" || genBgColor.toLowerCase() === "#fff"
                      ? "bg-white border-zinc-200"
                      : "bg-white border-white/20"
                  }`}
                >
                  <img
                    src={qrUrl}
                    alt="QR Code"
                    className="w-16 h-16 object-contain select-none"
                    crossOrigin="anonymous"
                  />
                </div>
              </>
            )}

            {genType !== "stik_ps4" && genType !== "stik_ps3" && (
              <>
                <div className="flex flex-col items-center text-center">
                  <h2 className="text-[16px] font-black tracking-[0.25em] leading-tight select-none uppercase">URBAN GAMING</h2>
                  <p className="text-[10px] font-black tracking-widest opacity-85 mt-1.5 uppercase select-none">
                    {genType === "tv" ? "TV MONITOR" : DEVICE_LABELS[genType]}
                  </p>
                </div>

                <h1 className="text-7xl font-black font-mono tracking-tighter select-none leading-none my-4">
                  {genNumber === "" ? "00" : String(genNumber).padStart(2, "0")}
                </h1>

                {/* QR Code */}
                <div
                  className={`p-2.5 rounded-2xl shadow-inner flex items-center justify-center shrink-0 border ${
                    genBgColor.toLowerCase() === "#ffffff" || genBgColor.toLowerCase() === "#fff"
                      ? "bg-white border-zinc-200"
                      : "bg-white border-white/20"
                  }`}
                >
                  <img
                    src={qrUrl}
                    alt="QR Code"
                    className="w-24 h-24 object-contain select-none"
                    crossOrigin="anonymous"
                  />
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    );
  };

  /** Isi Studio Stiker (Apple macOS 27 Grouped Form + Apple Color Wells — dipakai di Inspector kanan & Bottom Sheet iOS). */
  const renderStickerStudioForm = (untukInspector: boolean) => (
    <form
      ref={formStikerRef}
      onSubmit={handleSaveSticker}
      aria-label="Desain stiker unit"
      className="flex flex-col gap-3.5"
    >
      {/* Live Preview Stage */}
      {renderStickerPreviewElement(untukInspector)}

      {/* Aksi Ekspor Cepat (monokrom) */}
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          variant="gray"
          size={untukInspector ? "sm" : "md"}
          icon={<Download />}
          onClick={handleDownloadSticker}
          className="w-full"
        >
          Unduh PNG
        </Button>
        <Button
          type="button"
          variant="tinted"
          size={untukInspector ? "sm" : "md"}
          icon={<QrCode />}
          disabled={isGeneratingPdf || (!editingStickerId && devices.length === 0)}
          onClick={() =>
            editingStickerId
              ? handleDownloadAllStickersPDF([editingStickerId])
              : handleDownloadAllStickersPDF()
          }
          className="w-full"
        >
          {editingStickerId ? "PDF unit" : "Semua PDF"}
        </Button>
      </div>

      {/* Grouped Form ala Apple macOS 27 / iOS 27 Settings */}
      <ListGroup className="rounded-tile">
        <PickerRow<DeviceType>
          title="Tipe alat"
          value={genType}
          onChange={(v) => {
            setGenType(v);
            if (v.startsWith("stik") && !genStikType) setGenStikType("OM");
          }}
          options={JENIS_ALAT.map((j) => ({ key: j.type, label: j.label, desc: DEVICE_LABELS[j.type] }))}
        />

        {/* Nomor unit: Stepper + input angka langsung */}
        <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-sep px-4 py-2.5 desk:min-h-[40px] desk:py-1.5">
          <label htmlFor="stiker-nomor-unit" className="text-callout font-medium text-label">
            Nomor unit
          </label>
          <div className="flex items-center gap-2">
            <input
              id="stiker-nomor-unit"
              type="text"
              inputMode="numeric"
              autoCorrect="off"
              spellCheck={false}
              aria-label="Nomor unit stiker"
              value={genNumber === "" ? "" : String(genNumber)}
              onChange={(e) => {
                const raw = e.target.value.replace(/\D/g, "");
                if (raw === "") {
                  setGenNumber("");
                } else {
                  const parsed = Math.min(999, Math.max(1, parseInt(raw, 10)));
                  setGenNumber(parsed);
                }
              }}
              className="w-12 rounded-md bg-fill px-2 py-1 text-center font-mono text-[16px] font-semibold tabular-nums text-label ring-1 ring-inset ring-edge/70 focus:bg-surface focus:outline-none focus:ring-2 focus:ring-tint desk:text-callout"
            />
            <Stepper
              size="sm"
              hideValue
              value={genNumber === "" ? 1 : genNumber}
              min={1}
              max={999}
              onChange={(n) => setGenNumber(n)}
              ariaLabel="nomor unit"
            />
          </div>
        </div>

        {/* Kategori Stik (khusus Stik PS3 / PS4) */}
        {genType.startsWith("stik") && (
          <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-sep px-4 py-2.5 desk:min-h-[40px] desk:py-1.5">
            <span className="text-callout font-medium text-label">Kategori stik</span>
            <div className="inline-flex rounded-full bg-fill p-0.5 ring-1 ring-inset ring-edge/60 desk:rounded-lg">
              {(["OM", "OP"] as const).map((kat) => {
                const aktif = (genStikType || "OM") === kat;
                return (
                  <button
                    key={kat}
                    type="button"
                    aria-pressed={aktif}
                    onClick={() => setGenStikType(kat)}
                    title={kat === "OM" ? "Original Mesin (OM)" : "Original Pabrik (OP)"}
                    className={cx(
                      "hit-44 rounded-full px-3 py-1 text-caption font-semibold transition-colors desk:rounded-md desk:px-2.5 desk:py-0.5",
                      aktif
                        ? kat === "OM"
                          ? "bg-tint/15 text-tint ring-1 ring-inset ring-tint/40"
                          : "bg-positive/15 text-positive ring-1 ring-inset ring-positive/40"
                        : "text-label-2 hover:text-label"
                    )}
                  >
                    {kat}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Preset warna — Apple Circular Color Wells */}
        <div className="flex min-h-[54px] flex-wrap items-center justify-between gap-2 border-b border-sep px-4 py-2.5 desk:min-h-[44px] desk:py-2">
          <div className="min-w-0">
            <span className="block text-callout font-medium text-label">Preset warna</span>
            {activePresetName && (
              <span className="block text-caption2 text-label-3">{activePresetName}</span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 desk:gap-1.5" role="group" aria-label="Preset warna stiker">
            {PRESET_COLORS.map((color) => {
              const isSelected =
                genBgColor.toLowerCase() === color.bg.toLowerCase() &&
                genTextColor.toLowerCase() === color.text.toLowerCase();
              return (
                <button
                  key={color.name}
                  type="button"
                  aria-label={`Preset ${color.name}`}
                  aria-pressed={isSelected}
                  title={color.name}
                  onClick={() => {
                    setGenBgColor(color.bg);
                    setGenTextColor(color.text);
                  }}
                  className={cx(
                    "hit-44 relative h-6 w-6 shrink-0 rounded-full transition-transform active:scale-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint desk:h-5 desk:w-5",
                    isSelected
                      ? "ring-2 ring-tint ring-offset-2 ring-offset-surface"
                      : "ring-1 ring-inset ring-black/20 dark:ring-white/30 hover:scale-110"
                  )}
                  style={{ backgroundColor: color.bg }}
                />
              );
            })}
          </div>
        </div>

        {/* Warna latar custom */}
        <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-sep px-4 py-2.5 desk:min-h-[40px] desk:py-1.5">
          <label htmlFor="stiker-bg-hex" className="text-callout font-medium text-label">
            Warna latar
          </label>
          <div className="flex items-center gap-1.5 rounded-control bg-fill p-1 pr-2 ring-1 ring-inset ring-edge/60">
            <input
              type="color"
              aria-label="Pilih warna latar stiker"
              value={/^#[0-9a-fA-F]{6}$/.test(genBgColor) ? genBgColor : "#1e1b4b"}
              onChange={(e) => setGenBgColor(e.target.value)}
              className="h-6 w-7 shrink-0 cursor-pointer rounded bg-transparent p-0 border-0"
            />
            <input
              id="stiker-bg-hex"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Kode hex warna latar"
              value={genBgColor.toUpperCase()}
              onChange={(e) => setGenBgColor(e.target.value)}
              className="w-[74px] bg-transparent font-mono text-[16px] font-medium text-label focus:outline-none desk:text-caption"
            />
          </div>
        </div>

        {/* Warna teks custom */}
        <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5 desk:min-h-[40px] desk:py-1.5">
          <label htmlFor="stiker-text-hex" className="text-callout font-medium text-label">
            Warna teks
          </label>
          <div className="flex items-center gap-1.5 rounded-control bg-fill p-1 pr-2 ring-1 ring-inset ring-edge/60">
            <input
              type="color"
              aria-label="Pilih warna teks stiker"
              value={/^#[0-9a-fA-F]{6}$/.test(genTextColor) ? genTextColor : "#ffffff"}
              onChange={(e) => setGenTextColor(e.target.value)}
              className="h-6 w-7 shrink-0 cursor-pointer rounded bg-transparent p-0 border-0"
            />
            <input
              id="stiker-text-hex"
              type="text"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-label="Kode hex warna teks"
              value={genTextColor.toUpperCase()}
              onChange={(e) => setGenTextColor(e.target.value)}
              className="w-[74px] bg-transparent font-mono text-[16px] font-medium text-label focus:outline-none desk:text-caption"
            />
          </div>
        </div>
      </ListGroup>

      {/* Tombol Aksi Utama (WAJIB monokrom hitam/putih — Button variant="filled") */}
      <div className="flex items-center gap-2 pt-0.5">
        {editingStickerId ? (
          <Button
            type="button"
            variant="destructive"
            size={untukInspector ? "md" : "lg"}
            icon={<Trash2 />}
            onClick={() => handleDeleteDevice(editingStickerId)}
          >
            Hapus
          </Button>
        ) : (
          <Button
            type="button"
            variant="gray"
            size={untukInspector ? "md" : "lg"}
            onClick={() => {
              setGenBgColor("#1e1b4b");
              setGenTextColor("#ffffff");
              setGenNumber(devices.length + 1);
            }}
          >
            Reset
          </Button>
        )}
        <Button
          type="submit"
          variant="filled"
          size={untukInspector ? "md" : "lg"}
          icon={<Save />}
          title={mac ? "Simpan stiker ke database (⌘S)" : "Simpan stiker ke database"}
          className="flex-1"
        >
          Simpan stiker
        </Button>
      </div>

      <Footnote className="px-1">
        Ukuran cetak PDF ({ukuranStikerSaatIni}): Stik PS4 4,5×0,65 cm · Stik PS3 2,25×1,28 cm · Konsol/TV/Playbox 3,2×3,2 cm.
      </Footnote>
    </form>
  );

  return (
    <>
      {/* ═══════════════════ HALAMAN 1: KONDISI ALAT ═══════════════════ */}
      {hal === "kondisi" && (
        <div className="flex w-full flex-col gap-3.5">
          {/* Toolbar & Ringkasan Kondisi */}
          {mac ? (
            <search aria-label="Filter dan aksi kondisi alat" className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <SubTabs<"semua" | "baik" | "rusak">
                  size="sm"
                  ariaLabel="Filter status kondisi alat"
                  value={kondisiFilter}
                  onChange={setKondisiFilter}
                  options={[
                    { key: "semua", label: "Semua", count: totalAlat },
                    { key: "baik", label: "Baik", count: totalBaik, tone: "text-positive" },
                    { key: "rusak", label: "Rusak", count: totalRusak, tone: "text-negative" },
                  ]}
                />
                <SearchField
                  inputId="cari-kondisi"
                  value={kondisiSearch}
                  onChange={setKondisiSearch}
                  placeholder="Cari unit / keterangan…"
                  className="w-52"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <Button type="button" variant="filled" size="sm" icon={<Camera />} onClick={startScanning} title="Pindai QR alat lewat kamera">
                  Scan QR
                </Button>
                <label className={kelasTombol("gray", "sm")} title="Unggah foto QR dari komputer">
                  <Upload className="text-label-2" aria-hidden />
                  Unggah foto
                  <input type="file" accept="image/*" onChange={handleUploadScanFile} className="hidden" />
                </label>
                {isOwner && (
                  <Button type="button" variant="tinted" size="sm" icon={<SlidersHorizontal />} onClick={() => setIsEditingMaster(true)}>
                    Atur kapasitas
                  </Button>
                )}
              </div>
            </search>
          ) : (
            <Card
              title="Monitoring kondisi alat"
              subtitle={totalAlat ? `${totalBaik} baik · ${totalRusak} rusak · ${totalAlat} alat` : "Kapasitas alat belum diatur"}
              icon={<QrCode />}
              iconColor="teal"
              accessory={
                isOwner ? (
                  <Button type="button" variant="tinted" size="sm" onClick={() => setIsEditingMaster(true)}>
                    Atur kapasitas
                  </Button>
                ) : undefined
              }
            >
              <div className="flex flex-col gap-3">
                {/* Bar kesiapan ringkas di HP */}
                {totalAlat > 0 && (
                  <div className={cx(tile, "p-3")}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-subhead font-bold tabular-nums text-label">{persenSiap}% siap pakai</span>
                      <span className="text-caption font-medium tabular-nums text-label-2">
                        <b className="text-positive">{totalBaik}</b> baik ·{" "}
                        <b className={totalRusak ? "text-negative" : "text-label-2"}>{totalRusak}</b> rusak
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-negative/25" role="progressbar" aria-valuenow={persenSiap} aria-valuemin={0} aria-valuemax={100} aria-label="Persentase alat siap pakai">
                      <div className="h-full rounded-full bg-positive transition-[width] duration-300" style={{ width: `${persenSiap}%` }} />
                    </div>
                  </div>
                )}

                {/* Aksi scan kamera / unggah foto (tombol utama hitam/putih) */}
                <div className="grid grid-cols-2 gap-2">
                  <Button type="button" variant="filled" size="md" block icon={<Camera />} onClick={startScanning}>
                    Scan QR
                  </Button>
                  <label className={kelasTombol("gray", "md")}>
                    <Upload className="text-label-2" aria-hidden />
                    Unggah foto
                    <input type="file" accept="image/*" onChange={handleUploadScanFile} className="hidden" />
                  </label>
                </div>

                {/* Filter status & cari */}
                <search aria-label="Filter dan cari kondisi alat" className="flex flex-col gap-2">
                  <SubTabs<"semua" | "baik" | "rusak">
                    size="sm"
                    ariaLabel="Filter status kondisi alat"
                    value={kondisiFilter}
                    onChange={setKondisiFilter}
                    options={[
                      { key: "semua", label: "Semua", count: totalAlat },
                      { key: "baik", label: "Baik", count: totalBaik, tone: "text-positive" },
                      { key: "rusak", label: "Rusak", count: totalRusak, tone: "text-negative" },
                    ]}
                  />
                  <SearchField
                    inputId="cari-kondisi"
                    value={kondisiSearch}
                    onChange={setKondisiSearch}
                    placeholder="Cari nomor alat atau kerusakan…"
                  />
                </search>
              </div>
            </Card>
          )}

          {/* Grid Kondisi 2-Tier (Nol ruang kosong vertikal pada Konsol & Layar!) */}
          {totalAlat === 0 ? (
            <EmptyState icon={<QrCode />} title="Kapasitas alat belum diatur">
              <p>{isOwner ? "Atur kapasitas terlebih dahulu untuk memantau kondisi tiap unit." : "Kapasitas alat belum diatur owner."}</p>
              {isOwner && (
                <div className="mt-3 flex justify-center">
                  <Button type="button" variant="filled" size="md" onClick={() => setIsEditingMaster(true)}>
                    Atur kapasitas
                  </Button>
                </div>
              )}
            </EmptyState>
          ) : activeJenisDenganSlot.length === 0 ? (
            <EmptyState icon={<QrCode />} title="Tidak ada unit yang cocok">
              <p>Coba ubah filter status atau kata kunci pencarian.</p>
              <div className="mt-3 flex justify-center">
                <Button
                  type="button"
                  variant="gray"
                  size="sm"
                  onClick={() => {
                    setKondisiFilter("semua");
                    setKondisiSearch("");
                  }}
                >
                  Reset filter
                </Button>
              </div>
            </EmptyState>
          ) : (
            <div className="flex flex-col gap-3.5">
              {/* Tier 1: Konsol & Layar (tinggi pas isi — 2 col HP, 4 col Mac) */}
              {tierKonsolLayar.length > 0 && (
                <div className="flex flex-col gap-2">
                  <Eyebrow>Konsol & layar</Eyebrow>
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4 items-start">
                    {tierKonsolLayar.map((item) => renderKondisiCard(item, false))}
                  </div>
                </div>
              )}

              {/* Tier 2: Stik Kontroler (2 kolom seimbang di Desktop, 1 kolom lega di HP) */}
              {tierStik.length > 0 && (
                <div className="flex flex-col gap-2">
                  <Eyebrow>Stik kontroler</Eyebrow>
                  <div className="grid grid-cols-1 gap-2.5 lg:grid-cols-2 items-start">
                    {tierStik.map((item) => renderKondisiCard(item, true))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Legenda Kondisi (detail kotak persegi membulat & putus-putus dipertahankan persis) */}
          {legendaKondisi}

          {/* Inspector Kanan Bawaan macOS (otomatis tersembunyi saat unit diklik & Sheet inspector terbuka) */}
          {mac && (
            <InspectorIsi bawaan>
              <div className="flex flex-col gap-4 p-4">
                <div className="flex flex-col gap-2">
                  <Eyebrow>Ringkasan kondisi</Eyebrow>
                  <div className={cx(tile, "p-3.5")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-title3 font-bold tabular-nums text-label">{persenSiap}% siap pakai</span>
                      <Pill tone={totalRusak === 0 ? "positive" : "neutral"}>
                        {totalBaik} / {totalAlat}
                      </Pill>
                    </div>
                    <div
                      className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-negative/25"
                      role="progressbar"
                      aria-valuenow={persenSiap}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label="Persentase alat siap pakai"
                    >
                      <div className="h-full rounded-full bg-positive transition-[width] duration-300" style={{ width: `${persenSiap}%` }} />
                    </div>
                    <p className="mt-2 text-caption tabular-nums text-label-2">
                      {totalBaik} baik · {totalRusak} rusak{totalBelumDidata > 0 ? ` · ${totalBelumDidata} belum didata` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-col gap-2">
                  <div className="flex items-center justify-between gap-2">
                    <Eyebrow>Perlu perhatian</Eyebrow>
                    <Pill tone={rusakDevices.length > 0 ? "negative" : "positive"}>
                      {rusakDevices.length} rusak
                    </Pill>
                  </div>
                  {rusakDevices.length > 0 ? (
                    <ListGroup className="rounded-tile">
                      {rusakDevices.map((r) => (
                        <button
                          key={r.deviceId}
                          type="button"
                          onClick={() => handleScannedId(r.deviceId)}
                          className="group/row flex w-full items-center justify-between gap-2 border-b border-sep px-3.5 py-2.5 text-left transition-colors last:border-b-0 hover:bg-fill/60 focus-visible:bg-fill focus-visible:outline-none"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-callout font-semibold text-label">
                                {r.label} #{String(r.number).padStart(2, "0")}
                              </span>
                              {r.stikType && (
                                <span className="shrink-0 font-mono text-caption2 font-semibold text-label-3">
                                  ({r.stikType})
                                </span>
                              )}
                            </div>
                            <p className="mt-0.5 truncate text-caption text-label-2" title={r.keterangan}>
                              {r.keterangan}
                            </p>
                          </div>
                          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-label-3" aria-hidden />
                        </button>
                      ))}
                    </ListGroup>
                  ) : (
                    <div className={cx(tile, "px-3.5 py-4 text-center text-footnote text-label-2")}>
                      Semua alat dalam kondisi siap pakai.
                    </div>
                  )}
                </div>

                <Footnote className="px-0.5">
                  Klik nomor unit di grid untuk ubah kondisi langsung di sini. ⌘F cari · ⌘S simpan.
                </Footnote>
              </div>
            </InspectorIsi>
          )}
        </div>
      )}

      {/* ═══════════════════ HALAMAN 2: STIKER UNIT (OWNER) ═══════════════════ */}
      {hal === "stiker" && (
        <div className="flex w-full flex-col gap-3.5">
          {mac ? (
            <>
              {/* Toolbar macOS 27 Stiker */}
              <search aria-label="Filter dan aksi stiker" className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <PilihField<"semua" | DeviceType>
                    label="Filter tipe alat"
                    placeholder="Semua tipe"
                    value={stikerTypeFilter}
                    onChange={setStikerTypeFilter}
                    className="w-44"
                    options={[
                      { key: "semua", label: `Semua tipe (${devices.length})` },
                      ...JENIS_ALAT.filter((j) => (countByType[j.type] || 0) > 0).map((j) => ({
                        key: j.type,
                        label: `${j.label} (${countByType[j.type] || 0})`,
                      })),
                    ]}
                  />
                  <SearchField
                    inputId="cari-stiker"
                    value={stikerSearch}
                    onChange={setStikerSearch}
                    placeholder="Cari ID / tipe / nomor…"
                    className="w-52"
                  />
                  {filteredStickerDevices.length > 0 && (
                    <Button
                      type="button"
                      variant="plain"
                      size="sm"
                      onClick={() => {
                        const filteredIds = filteredStickerDevices.map((d) => d.id);
                        const allSelected = filteredIds.every((id) => selectedStickerIds.includes(id));
                        setSelectedStickerIds(allSelected ? [] : filteredIds);
                      }}
                    >
                      {filteredStickerDevices.every((d) => selectedStickerIds.includes(d.id))
                        ? "Batal pilih"
                        : "Pilih semua"}
                    </Button>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <Button
                    type="button"
                    variant="tinted"
                    size="sm"
                    icon={<QrCode />}
                    disabled={selectedStickerIds.length === 0 || isGeneratingPdf}
                    onClick={() => handleDownloadAllStickersPDF(selectedStickerIds)}
                    title="Cetak PDF hanya unit yang dicentang"
                  >
                    Cetak ({selectedStickerIds.length})
                  </Button>
                  <Button
                    type="button"
                    variant="gray"
                    size="sm"
                    icon={<QrCode />}
                    disabled={devices.length === 0 || isGeneratingPdf}
                    onClick={() => handleDownloadAllStickersPDF()}
                    title="Unduh semua stiker terdaftar dalam 1 file PDF A4"
                  >
                    Semua PDF
                  </Button>
                  <Button
                    type="button"
                    variant="filled"
                    size="sm"
                    icon={<Plus />}
                    onClick={() => startCreateSticker()}
                    title="Buat desain stiker unit baru"
                  >
                    Stiker baru
                  </Button>
                </div>
              </search>

              {/* Grouped DataTable macOS 27 */}
              <DataTable<RegisteredDevice>
                ariaLabel="Daftar stiker unit terdaftar"
                columns={kolomStiker}
                groups={stickerGroups.map((g) => ({
                  key: g.type,
                  title: g.label,
                  right: (
                    <span>
                      {g.rows.length} unit{g.rusak > 0 ? ` · ${g.rusak} rusak` : ""}
                    </span>
                  ),
                  rows: g.rows,
                }))}
                rowKey={(d) => d.id}
                selectedKey={editingStickerId}
                onSelect={(d) => startEditSticker(d, !pakaiInspector)}
                onOpen={(d) => startEditSticker(d, true)}
                menu={menuBarisStiker}
                empty={
                  devices.length === 0
                    ? "Belum ada stiker terdaftar. Klik Stiker baru untuk mulai membuat."
                    : "Tidak ada unit yang cocok dengan filter atau pencarian."
                }
              />

              <Footnote className="px-1">
                {pakaiInspector
                  ? "Klik baris untuk pratinjau & ubah desain stiker di panel kanan · Klik kanan untuk menu · ↑↓ navigasi · ⌘F cari · ⌘S simpan."
                  : "Klik dua kali atau klik baris untuk membuka Studio Stiker · Klik kanan untuk menu · ⌘F cari."}
              </Footnote>

              {/* Inspector Kanan macOS: Studio Stiker Live */}
              {pakaiInspector && (
                <InspectorIsi bawaan>
                  <div className="flex min-h-full flex-col">
                    <header className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-sep apple-bar px-4 py-2.5">
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-headline text-label">
                          {editingStickerId ? `Stiker · ${editingStickerId}` : `Stiker baru · ${activeStickerId}`}
                        </h3>
                        <p className="truncate text-caption text-label-2">
                          Pratinjau langsung · {ukuranStikerSaatIni}
                        </p>
                      </div>
                      {editingStickerId && (
                        <Button
                          type="button"
                          variant="gray"
                          size="sm"
                          onClick={() => startCreateSticker()}
                        >
                          Baru
                        </Button>
                      )}
                    </header>
                    <div className="flex-1 p-4">{renderStickerStudioForm(true)}</div>
                  </div>
                </InspectorIsi>
              )}
            </>
          ) : (
            /* ═════════ iOS 27 Mobile / iPad Stiker ═════════ */
            <div className="flex w-full flex-col gap-3">
              {/* Bar Aksi Utama + Pencarian + Filter Chip */}
              <Card
                title="Stiker unit"
                subtitle={`${devices.length} unit terdaftar`}
                icon={<Sparkles />}
                iconColor="indigo"
                accessory={
                  devices.length > 0 ? (
                    <Button
                      type="button"
                      variant={mobileSelectMode ? "filled" : "tinted"}
                      size="sm"
                      onClick={() => {
                        setMobileSelectMode((v) => {
                          if (v) setSelectedStickerIds([]);
                          return !v;
                        });
                      }}
                    >
                      {mobileSelectMode ? "Selesai" : "Pilih cetak"}
                    </Button>
                  ) : undefined
                }
              >
                <div className="flex flex-col gap-2.5">
                  {mobileSelectMode ? (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="gray"
                        size="md"
                        block
                        onClick={() => {
                          const filteredIds = filteredStickerDevices.map((d) => d.id);
                          const allSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedStickerIds.includes(id));
                          setSelectedStickerIds(allSelected ? [] : filteredIds);
                        }}
                      >
                        {filteredStickerDevices.length > 0 && filteredStickerDevices.every((d) => selectedStickerIds.includes(d.id))
                          ? "Batal semua"
                          : `Pilih semua (${filteredStickerDevices.length})`}
                      </Button>
                      <Button
                        type="button"
                        variant="filled"
                        size="md"
                        block
                        icon={<QrCode />}
                        disabled={selectedStickerIds.length === 0 || isGeneratingPdf}
                        onClick={() => handleDownloadAllStickersPDF(selectedStickerIds)}
                      >
                        Cetak ({selectedStickerIds.length})
                      </Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-2 gap-2">
                      <Button
                        type="button"
                        variant="filled"
                        size="md"
                        block
                        icon={<Plus />}
                        onClick={() => startCreateSticker()}
                      >
                        Buat stiker
                      </Button>
                      <Button
                        type="button"
                        variant="gray"
                        size="md"
                        block
                        icon={<QrCode />}
                        disabled={devices.length === 0 || isGeneratingPdf}
                        onClick={() => handleDownloadAllStickersPDF()}
                      >
                        Semua PDF
                      </Button>
                    </div>
                  )}

                  <search aria-label="Cari dan filter stiker" className="flex flex-col gap-2">
                    <SearchField
                      inputId="cari-stiker"
                      value={stikerSearch}
                      onChange={setStikerSearch}
                      placeholder="Cari ID, tipe alat, atau nomor…"
                    />
                    {devices.length > 0 && (
                      <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5" role="group" aria-label="Filter tipe alat">
                        <button
                          type="button"
                          aria-pressed={stikerTypeFilter === "semua"}
                          onClick={() => setStikerTypeFilter("semua")}
                          className={cx(
                            "shrink-0 rounded-full px-3 py-1.5 text-caption font-semibold transition-colors",
                            stikerTypeFilter === "semua"
                              ? "bg-action text-action-label"
                              : "bg-fill text-label-2 hover:text-label"
                          )}
                        >
                          Semua ({devices.length})
                        </button>
                        {JENIS_ALAT.filter((j) => (countByType[j.type] || 0) > 0).map((j) => {
                          const aktif = stikerTypeFilter === j.type;
                          return (
                            <button
                              key={j.type}
                              type="button"
                              aria-pressed={aktif}
                              onClick={() => setStikerTypeFilter(j.type)}
                              className={cx(
                                "shrink-0 rounded-full px-3 py-1.5 text-caption font-semibold transition-colors",
                                aktif
                                  ? "bg-action text-action-label"
                                  : "bg-fill text-label-2 hover:text-label"
                              )}
                            >
                              {j.label} ({countByType[j.type]})
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </search>
                </div>
              </Card>

              {/* Grouped iOS 27 ListGroup per tipe alat */}
              {devices.length === 0 ? (
                <EmptyState icon={<QrCode />} title="Belum ada unit terdaftar">
                  <p>Ketuk Buat stiker untuk mendaftarkan unit dan mencetak stiker QR.</p>
                  <div className="mt-3 flex justify-center">
                    <Button type="button" variant="filled" size="md" icon={<Plus />} onClick={() => startCreateSticker()}>
                      Buat stiker pertama
                    </Button>
                  </div>
                </EmptyState>
              ) : stickerGroups.length === 0 ? (
                <EmptyState icon={<QrCode />} title="Stiker tidak ditemukan">
                  <p>Coba ubah filter tipe alat atau kata kunci pencarian.</p>
                  <div className="mt-3 flex justify-center">
                    <Button
                      type="button"
                      variant="gray"
                      size="sm"
                      onClick={() => {
                        setStikerTypeFilter("semua");
                        setStikerSearch("");
                      }}
                    >
                      Reset filter
                    </Button>
                  </div>
                </EmptyState>
              ) : (
                <div className="flex flex-col gap-1">
                  {stickerGroups.map((group) => (
                    <div key={group.type}>
                      <SectionHeader
                        title={`${group.label} · ${group.rows.length} unit`}
                        accessory={group.rusak > 0 ? <span className="text-negative">{group.rusak} rusak</span> : undefined}
                      />
                      <ListGroup>
                        {group.rows.map((dev, idx) => {
                          const terpilih = selectedStickerIds.includes(dev.id);
                          return (
                            <button
                              key={dev.id}
                              type="button"
                              onClick={() =>
                                mobileSelectMode ? toggleStickerSelect(dev.id) : startEditSticker(dev, true)
                              }
                              className={cx(
                                "group/row flex w-full items-center gap-3 pl-4 pr-3.5 text-left transition-colors hover:bg-fill/55 active:bg-fill focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-tint",
                                idx >= 8 && "cv-auto-row"
                              )}
                            >
                              {mobileSelectMode && (
                                <span
                                  aria-hidden
                                  className={cx(
                                    "flex h-5 w-5 shrink-0 items-center justify-center rounded-full ring-1 transition-colors",
                                    terpilih
                                      ? "bg-action text-action-label ring-action"
                                      : "bg-transparent ring-label-3"
                                  )}
                                >
                                  {terpilih && <Check className="h-3 w-3" strokeWidth={3} />}
                                </span>
                              )}

                              {/* Lencana warna & nomor stiker */}
                              <span
                                aria-hidden
                                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full font-mono text-caption font-bold ring-1 ring-inset ring-black/20 dark:ring-white/25"
                                style={{ backgroundColor: dev.stickerColor, color: dev.fontColor || "#ffffff" }}
                              >
                                {String(dev.number).padStart(2, "0")}
                              </span>

                              <div className="flex min-h-[56px] min-w-0 flex-1 items-center gap-2.5 border-b border-sep py-2.5 group-last/row:border-b-0">
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="truncate font-mono text-callout font-semibold text-label">
                                      {dev.id}
                                    </span>
                                    {dev.stikType && (
                                      <Pill tone={dev.stikType === "OM" ? "tint" : "positive"}>
                                        {dev.stikType}
                                      </Pill>
                                    )}
                                  </div>
                                  <p className="truncate text-caption text-label-2">
                                    {dev.stickerColor.toUpperCase()} · {dev.updatedBy.split("@")[0]} · {formatWaktuSingkat(dev.updatedAt)}
                                  </p>
                                  {dev.status === "rusak" && dev.keterangan && (
                                    <p className="mt-0.5 truncate text-caption text-negative/90">
                                      {dev.keterangan}
                                    </p>
                                  )}
                                </div>
                                <Pill tone={dev.status === "baik" ? "positive" : "negative"}>
                                  {dev.status === "baik" ? "Normal" : "Rusak"}
                                </Pill>
                                {!mobileSelectMode && (
                                  <ChevronRight className="h-4 w-4 shrink-0 text-label-3" aria-hidden />
                                )}
                              </div>
                            </button>
                          );
                        })}
                      </ListGroup>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Bottom Sheet / iPad Split-View Studio Stiker (HP / iPad / Desktop ketika Inspector kanan disembunyikan) */}
          {!pakaiInspector && (
            <Sheet
              open={stickerStudioOpen}
              onClose={() => setStickerStudioOpen(false)}
              inspector={!mac}
              size="md"
              variant="grouped"
              zClassName="z-[260]"
              icon={<Sparkles />}
              iconColor="indigo"
              title={editingStickerId ? `Studio · ${editingStickerId}` : `Stiker baru · ${activeStickerId}`}
              subtitle={`Pratinjau langsung · ${ukuranStikerSaatIni}`}
            >
              {renderStickerStudioForm(false)}
            </Sheet>
          )}
        </div>
      )}

      {/* Hidden container for QR file reader temp scanner initialization */}
      <div id="qr-reader-file-temp" className="hidden" />

      {/* Modal 1: QR Scanner Modal (UDS Sheet) */}
      <Sheet
        open={showScanner}
        onClose={stopScanning}
        size="sm"
        variant="surface"
        zClassName="z-[9999]"
        icon={<QrCode />}
        iconColor="blue"
        title="Pindai QR code device"
        footer={
          <div className="space-y-3">
            <p className="text-center text-footnote text-label-2">
              Posisikan QR code di dalam kotak untuk memindai secara otomatis.
            </p>
            <div className="flex gap-2.5">
              <label className={cx(kelasTombol("gray", "lg"), "flex-1")}>
                <Upload className="text-tint" />
                Unggah file QR
                <input type="file" accept="image/*" onChange={handleUploadScanFile} className="hidden" />
              </label>
              <Button type="button" variant="destructive" size="lg" onClick={stopScanning} className="flex-1">
                Batal
              </Button>
            </div>
          </div>
        }
      >
        <div className="relative aspect-square w-full overflow-hidden rounded-tile bg-black ring-1 ring-edge">
          <div id="qr-reader-view" className="h-full w-full" />
          <button
            type="button"
            onClick={toggleTorch}
            className={`absolute bottom-4 left-4 z-20 inline-flex h-11 w-11 items-center justify-center rounded-full border backdrop-blur-md transition-transform active:scale-95 ${
              isTorchOn
                ? "border-warning bg-warning text-black shadow-lg"
                : "border-white/25 bg-black/60 text-white hover:bg-black/80"
            }`}
            title="Nyalakan/matikan lampu kilat"
            aria-label="Nyalakan atau matikan lampu kilat"
          >
            {isTorchOn ? <Flashlight className="h-5 w-5 fill-current" /> : <FlashlightOff className="h-5 w-5" />}
          </button>

          {scanningError && (
            <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-surface p-6 text-center">
              <AlertCircle className="mb-3 h-12 w-12 text-negative" />
              <p className="mb-4 text-callout font-semibold text-label">{scanningError}</p>
              <div className="flex w-full flex-col gap-2.5">
                <label className={cx(kelasTombol("gray", "lg"), "w-full")}>
                  <Upload className="text-tint" />
                  Unggah file QR
                  <input type="file" accept="image/*" onChange={handleUploadScanFile} className="hidden" />
                </label>
                <Button type="button" variant="gray" size="lg" block onClick={stopScanning}>
                  Tutup
                </Button>
              </div>
            </div>
          )}
        </div>
      </Sheet>

      {/* Lembar kapasitas alat (owner) */}
      {isOwner && (
        <Sheet
          open={isEditingMaster}
          onClose={batalEditMaster}
          size="sm"
          variant="grouped"
          zClassName="z-[9999]"
          title="Atur kapasitas"
          subtitle="Jumlah alat yang punya stiker per jenis"
          footer={
            <Button type="button" variant="filled" size="lg" block onClick={handleSaveMaster}>
              Simpan
            </Button>
          }
        >
          <ListGroup>
            {JENIS_ALAT.map(({ type, label, color }) => (
              <div key={type} className="group/row flex items-center gap-3 pl-4 pr-3.5 sm:pr-4">
                <IconBadge color={color}>{ikonAlat(type)}</IconBadge>
                <div className="flex min-h-[52px] min-w-0 flex-1 items-center gap-3 border-b border-sep py-2.5 group-last/row:border-b-0">
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-callout text-label">{label}</div>
                    <div className="truncate text-footnote text-label-2">{getDeviceStats(type).rusak} rusak</div>
                  </div>
                  <Stepper
                    value={parseInt(tempCapacities[type]) || 0}
                    min={0}
                    max={999}
                    onChange={(n) => setTempCapacities((prev) => ({ ...prev, [type]: String(n) }))}
                    ariaLabel={`kapasitas ${label}`}
                  />
                </div>
              </div>
            ))}
          </ListGroup>
          <p className="mt-2 px-4 text-footnote leading-snug text-label-2">Nomor 01 sampai kapasitas tampil di halaman Kondisi. Alat tanpa catatan rusak dihitung baik.</p>
        </Sheet>
      )}

      {/* Modal 2 / Inspector Kanan: Ubah Kondisi Unit */}
      <Sheet
        open={Boolean(updatingDevice)}
        onClose={() => setUpdatingDevice(null)}
        inspector={hal === "kondisi"}
        size="sm"
        variant="grouped"
        zClassName="z-[9999]"
        title={
          updatingDevice
            ? `${JENIS_ALAT.find((j) => j.type === updatingDevice.type)?.label || DEVICE_LABELS[updatingDevice.type as DeviceType]} · Unit ${String(updatingDevice.number).padStart(2, "0")}`
            : ""
        }
        subtitle={
          updatingDevice
            ? updateStatus === "rusak"
              ? `Sedang rusak${updatingDevice.type?.startsWith("stik") ? ` · Kategori ${updateStikType}` : ""}`
              : `Kondisi normal${updatingDevice.type?.startsWith("stik") ? ` · Kategori ${updateStikType}` : ""}`
            : undefined
        }
        footer={
          <div className="flex w-full gap-2">
            <Button
              type="button"
              variant="gray"
              size={pakaiInspector && hal === "kondisi" ? "md" : "lg"}
              onClick={() => setUpdatingDevice(null)}
              className="flex-1 desk:flex-none"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="filled"
              size={pakaiInspector && hal === "kondisi" ? "md" : "lg"}
              onClick={handleSaveStatusUpdate}
              title={mac ? "Simpan status kondisi (⌘S)" : "Simpan status kondisi"}
              className="flex-1"
            >
              Simpan status
            </Button>
          </div>
        }
      >
        {updatingDevice && (
          <div className="flex flex-col gap-4">
            {/* Grouped Form: Kategori Stik & Kondisi Alat */}
            <ListGroup className="rounded-tile">
              {updatingDevice.type?.startsWith("stik") && (
                <div className="flex min-h-[52px] items-center justify-between gap-3 border-b border-sep px-4 py-2.5 desk:min-h-[42px] desk:py-1.5">
                  <span className="text-callout font-medium text-label">Kategori stik</span>
                  <div className="inline-flex rounded-full bg-fill p-0.5 ring-1 ring-inset ring-edge/60 desk:rounded-lg">
                    <button
                      type="button"
                      aria-pressed={updateStikType === "OP"}
                      onClick={() => setUpdateStikType("OP")}
                      title="Original Pabrik (OP)"
                      className={cx(
                        "hit-44 rounded-full px-3.5 py-1 text-caption font-semibold transition-colors desk:rounded-md desk:px-2.5 desk:py-0.5",
                        updateStikType === "OP"
                          ? "bg-positive/15 text-positive ring-1 ring-inset ring-positive/40"
                          : "text-label-2 hover:text-label"
                      )}
                    >
                      OP
                    </button>
                    <button
                      type="button"
                      aria-pressed={updateStikType === "OM"}
                      onClick={() => setUpdateStikType("OM")}
                      title="Original Mesin (OM)"
                      className={cx(
                        "hit-44 rounded-full px-3.5 py-1 text-caption font-semibold transition-colors desk:rounded-md desk:px-2.5 desk:py-0.5",
                        updateStikType === "OM"
                          ? "bg-tint/15 text-tint ring-1 ring-inset ring-tint/40"
                          : "text-label-2 hover:text-label"
                      )}
                    >
                      OM
                    </button>
                  </div>
                </div>
              )}

              <div className="flex min-h-[52px] items-center justify-between gap-3 px-4 py-2.5 desk:min-h-[42px] desk:py-1.5">
                <span className="text-callout font-medium text-label">Kondisi alat</span>
                <div className="inline-flex rounded-full bg-fill p-0.5 ring-1 ring-inset ring-edge/60 desk:rounded-lg">
                  <button
                    type="button"
                    aria-pressed={updateStatus === "baik"}
                    onClick={() => setUpdateStatus("baik")}
                    className={cx(
                      "hit-44 inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption font-semibold transition-colors desk:rounded-md desk:px-2.5 desk:py-0.5",
                      updateStatus === "baik"
                        ? "bg-positive/15 text-positive ring-1 ring-inset ring-positive/40"
                        : "text-label-2 hover:text-label"
                    )}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden />
                    Normal
                  </button>
                  <button
                    type="button"
                    aria-pressed={updateStatus === "rusak"}
                    onClick={() => setUpdateStatus("rusak")}
                    className={cx(
                      "hit-44 inline-flex items-center gap-1 rounded-full px-3 py-1 text-caption font-semibold transition-colors desk:rounded-md desk:px-2.5 desk:py-0.5",
                      updateStatus === "rusak"
                        ? "bg-negative/15 text-negative ring-1 ring-inset ring-negative/40"
                        : "text-label-2 hover:text-label"
                    )}
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden />
                    Rusak
                  </button>
                </div>
              </div>
            </ListGroup>

            {/* Keterangan Kerusakan + Pilihan Cepat Keluhan (1 ketuk) */}
            {updateStatus === "rusak" && (
              <div className={cx("flex flex-col gap-2.5", MOTION.panel)}>
                <TextAreaField
                  label="Keterangan kerusakan"
                  value={updateKeterangan}
                  onChange={(e) => setUpdateKeterangan(e.target.value)}
                  placeholder="Contoh: Tombol R2 macet, analog kiri ngedrift..."
                  rows={3}
                />
                <div className="flex flex-col gap-1.5">
                  <span className="text-caption font-medium text-label-2">Pilihan cepat keluhan</span>
                  <div className="flex flex-wrap gap-1.5" role="group" aria-label="Pilihan cepat keluhan">
                    {KELUHAN_CEPAT.map((keluhan) => {
                      const aktif = updateKeterangan.toLowerCase().includes(keluhan.toLowerCase());
                      return (
                        <button
                          key={keluhan}
                          type="button"
                          aria-pressed={aktif}
                          onClick={() => toggleKeluhanCepat(keluhan)}
                          className={cx(
                            "rounded-full px-2.5 py-1 text-caption font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                            aktif
                              ? "bg-action text-action-label"
                              : "bg-fill text-label-2 ring-1 ring-inset ring-edge/60 hover:text-label"
                          )}
                        >
                          {keluhan}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* Update Log metadata (dipertahankan) */}
            {updatingDevice.updatedAt && (
              <div className="text-center text-caption text-label-3">
                Diupdate oleh: {updatingDevice.updatedBy?.split("@")[0]}
                <span className="mt-0.5 block">Waktu: {new Date(updatingDevice.updatedAt || 0).toLocaleString("id-ID")}</span>
              </div>
            )}

            {/* Riwayat Kerusakan & Perbaikan (dipertahankan penuh) */}
            <div className="border-t border-sep pt-3.5">
              <div className="mb-2 flex items-center justify-between gap-2">
                <Eyebrow>Riwayat kerusakan & perbaikan</Eyebrow>
                <span className="text-caption tabular-nums text-label-3">{updatingDevice.history?.length || 0}</span>
              </div>
              {updatingDevice.history && updatingDevice.history.length > 0 ? (
                <div className="flex max-h-40 flex-col gap-2 overflow-y-auto pr-1 text-left">
                  {[...updatingDevice.history].reverse().map((entry, idx) => (
                    <div
                      key={idx}
                      className="rounded-tile bg-surface-2 p-2.5 text-footnote ring-1 ring-edge"
                    >
                      <div className="mb-1 flex items-center justify-between">
                        <Pill tone={entry.status === "rusak" ? "negative" : "positive"}>
                          {entry.status === "rusak" ? "Rusak" : "Normal"}
                        </Pill>
                        <span className="font-mono text-caption2 text-label-3">
                          {new Date(entry.updatedAt).toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "2-digit" })}
                        </span>
                      </div>
                      {entry.keterangan && (
                        <p className="mb-0.5 text-footnote font-medium leading-relaxed text-label">
                          {entry.keterangan}
                        </p>
                      )}
                      <span className="block text-caption2 text-label-3">
                        Oleh: {entry.updatedBy?.split("@")[0]}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="py-2 text-center text-footnote italic text-label-3">
                  Belum ada riwayat kondisi
                </p>
              )}
            </div>
          </div>
        )}
      </Sheet>
      {/* Off-screen PDF Page Renderer */}
      {isGeneratingPdf && (
        <div 
          id="pdf-render-pages-container"
          style={{ position: "absolute", left: "-9999px", top: 0, pointerEvents: "none" }}
        >
          {pages.map((page, pageIdx) => (
            <div 
              key={pageIdx} 
              id={`pdf-page-${pageIdx}`}
              data-keep-case
              style={{
                width: "1588px",
                height: "2246px",
                backgroundColor: "#ffffff",
                position: "relative",
                overflow: "hidden",
                boxSizing: "border-box",
                display: "grid",
                padding: page.type === "square" ? "100px 117px" : (page.type === "stik_ps4" ? "130px 125px" : "80px 79px"),
                gridTemplateColumns: page.type === "square" ? "repeat(3, 378px)" : (page.type === "stik_ps4" ? "repeat(2, 529px)" : "repeat(5, 265px)"),
                gridTemplateRows: page.type === "square" ? "repeat(5, 378px)" : (page.type === "stik_ps4" ? "repeat(22, 76px)" : "repeat(13, 151px)"),
                columnGap: page.type === "square" ? "40px" : (page.type === "stik_ps4" ? "80px" : "26px"),
                rowGap: page.type === "square" ? "30px" : (page.type === "stik_ps4" ? "15px" : "10px"),
              }}
            >
              {page.devices.map((dev) => (
                <div
                  key={dev.id}
                  className={`flex ${dev.type === "stik_ps4" || dev.type === "stik_ps3" ? "flex-row" : "flex-col"} items-center justify-between ${
                    dev.type === "stik_ps4" ? "p-2.5" : (dev.type === "stik_ps3" ? "p-3.5" : "p-6")
                  } relative select-none`}
                  style={{
                    width: dev.type === "stik_ps4" ? "529px" : (dev.type === "stik_ps3" ? "265px" : "378px"),
                    height: dev.type === "stik_ps4" ? "76px" : (dev.type === "stik_ps3" ? "151px" : "378px"),
                    boxSizing: "border-box",
                    backgroundColor: dev.stickerColor || "#1e1b4b",
                    color: dev.fontColor || "#ffffff",
                    fontFamily: "Inter, Roboto, sans-serif",
                    borderRadius: dev.type === "stik_ps4" ? "8px" : (dev.type === "stik_ps3" ? "12px" : "24px"),
                    border: dev.stickerColor?.toLowerCase() === "#ffffff" || dev.stickerColor?.toLowerCase() === "#fff"
                      ? "2px dashed #9ca3af"
                      : "1px solid rgba(120, 120, 120, 0.2)",
                    textAlign: dev.type === "stik_ps4" || dev.type === "stik_ps3" ? "left" : "center"
                  }}
                >
                  {dev.type === "stik_ps4" && (
                    <>
                      {/* Left side details */}
                      <div className="flex flex-col justify-center items-start h-full text-left gap-0.5">
                        <h2 className="text-[12px] font-black tracking-wide leading-tight select-none uppercase">URBAN GAMING</h2>
                        <p className="text-[8px] font-black tracking-widest opacity-85 uppercase select-none">STIK PS4</p>
                        <div className="flex items-center gap-1.5 mt-0.5 select-none">
                          {/* OM Badge */}
                          <svg width="24" height="12" style={{ display: "inline-block" }}>
                            <rect width="24" height="12" rx="3" fill="#000000" />
                            <text 
                              x="12" 
                              y="9" 
                              textAnchor="middle" 
                              fontFamily="Inter, Roboto, sans-serif" 
                              fontWeight="900" 
                              fontSize="7" 
                              fill="#ffffff"
                            >OM</text>
                          </svg>
                          {/* OP Badge */}
                          <svg width="24" height="12" style={{ display: "inline-block" }}>
                            <rect x="0.5" y="0.5" width="23" height="11" rx="2.5" fill="#ffffff" stroke="#000000" strokeWidth="0.75" />
                            <text 
                              x="12" 
                              y="9" 
                              textAnchor="middle" 
                              fontFamily="Inter, Roboto, sans-serif" 
                              fontWeight="900" 
                              fontSize="7" 
                              fill="#000000"
                            >OP</text>
                          </svg>
                        </div>
                      </div>

                      {/* Right side: Number and QR Code */}
                      <div className="flex items-center gap-3">
                        <h1 className="text-[32px] font-black font-mono tracking-tighter select-none leading-none">
                          {String(dev.number).padStart(2, "0")}
                        </h1>
                        <div
                          className={`p-1 bg-white rounded-lg shadow-inner flex items-center justify-center shrink-0 border ${
                            dev.stickerColor?.toLowerCase() === "#ffffff" || dev.stickerColor?.toLowerCase() === "#fff"
                              ? "border-zinc-200"
                              : "border-white/20"
                          }`}
                        >
                          <img
                            src={preloadedQrCodes[dev.id]}
                            alt="QR Code"
                            className="w-11 h-11 object-contain select-none"
                            crossOrigin="anonymous"
                          />
                        </div>
                      </div>
                    </>
                  )}

                  {dev.type === "stik_ps3" && (
                    <>
                      {/* Left side details */}
                      <div className="flex-1 flex flex-col justify-between items-start h-full text-left pr-3">
                        <div className="flex flex-col items-start">
                          <h2 className="text-[10px] font-black tracking-[0.2em] leading-tight select-none uppercase">URBAN GAMING</h2>
                          <p className="text-[7px] font-black tracking-widest opacity-85 mt-0.5 uppercase select-none">STIK PS3</p>
                        </div>

                        <div className="flex flex-col items-start gap-1 mt-1">
                          <div className="flex items-center gap-1 select-none my-0.5" style={{ display: "flex", flexDirection: "row", alignItems: "center" }}>
                            <svg width="24" height="12" style={{ display: "inline-block", verticalAlign: "middle" }}>
                              <rect width="24" height="12" rx="3" fill="#000000" />
                              <text 
                                x="12" 
                                y="9" 
                                textAnchor="middle" 
                                fontFamily="Inter, Roboto, sans-serif" 
                                fontWeight="900" 
                                fontSize="7" 
                                fill="#ffffff"
                              >OM</text>
                            </svg>
                            <svg width="24" height="12" style={{ display: "inline-block", verticalAlign: "middle" }}>
                              <rect x="0.5" y="0.5" width="23" height="11" rx="2.5" fill="#ffffff" stroke="#000000" strokeWidth="0.75" />
                              <text 
                                x="12" 
                                y="9" 
                                textAnchor="middle" 
                                fontFamily="Inter, Roboto, sans-serif" 
                                fontWeight="900" 
                                fontSize="7" 
                                fill="#000000"
                              >OP</text>
                            </svg>
                          </div>
                          <h1 className="text-3xl font-black font-mono tracking-tighter select-none leading-none">
                            {String(dev.number).padStart(2, "0")}
                          </h1>
                        </div>
                      </div>

                      {/* Right side: QR Code */}
                      <div
                        className={`p-1.5 rounded-xl shadow-inner flex items-center justify-center shrink-0 border ${
                          dev.stickerColor?.toLowerCase() === "#ffffff" || dev.stickerColor?.toLowerCase() === "#fff"
                            ? "bg-white border-zinc-200"
                            : "bg-white border-white/20"
                        }`}
                      >
                        <img
                          src={preloadedQrCodes[dev.id]}
                          alt="QR Code"
                          className="w-16 h-16 object-contain select-none"
                          crossOrigin="anonymous"
                        />
                      </div>
                    </>
                  )}

                  {dev.type !== "stik_ps4" && dev.type !== "stik_ps3" && (
                    <>
                      <div className="flex flex-col items-center text-center">
                        <h2 className="text-[16px] font-black tracking-[0.25em] leading-tight select-none uppercase">URBAN GAMING</h2>
                        <p className="text-[10px] font-black tracking-widest opacity-85 mt-1.5 uppercase select-none">
                          {dev.type === "tv" ? "TV MONITOR" : DEVICE_LABELS[dev.type]}
                        </p>
                      </div>

                      <h1 className="text-7xl font-black font-mono tracking-tighter select-none leading-none my-4">
                        {String(dev.number).padStart(2, "0")}
                      </h1>

                      {/* QR Code */}
                      <div
                        className={`p-2.5 rounded-2xl shadow-inner flex items-center justify-center shrink-0 border ${
                          dev.stickerColor?.toLowerCase() === "#ffffff" || dev.stickerColor?.toLowerCase() === "#fff"
                            ? "bg-white border-zinc-200"
                            : "bg-white border-white/20"
                        }`}
                      >
                        <img
                          src={preloadedQrCodes[dev.id]}
                          alt="QR Code"
                          className="w-24 h-24 object-contain select-none"
                          crossOrigin="anonymous"
                        />
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {/* PDF Loader Modal */}
      {isGeneratingPdf && createPortal(
        <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" role="dialog" aria-modal="true">
          <div className={`absolute inset-0 bg-black/45 ${MOTION.backdrop}`} />
          <div className={`relative z-10 flex w-full max-w-sm flex-col items-center rounded-sheet apple-sheet border border-white/50 dark:border-white/[0.12] p-6 text-center shadow-float ring-1 ring-edge sm:p-8 ${MOTION.dialog}`}>
            {/* PDF Icon */}
            <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-tile bg-tint/10 text-tint">
              <QrCode className="h-7 w-7 animate-pulse" />
            </div>

            <h3 className="mb-1.5 text-title3 font-bold text-label">Membuat PDF stiker</h3>
            <p className="mb-5 flex min-h-[2.5rem] max-w-[260px] items-center justify-center text-subhead text-label-2">
              {pdfLoadingText}
            </p>

            {/* Progress Bar */}
            <div className="mb-2 h-2.5 w-full overflow-hidden rounded-full bg-fill">
              <div
                className="h-full rounded-full bg-tint transition-[width] duration-300 ease-out"
                style={{ width: `${pdfProgress}%` }}
              />
            </div>

            {/* Percentage */}
            <div className="font-mono text-footnote font-semibold tabular-nums text-tint">
              {pdfProgress}%
            </div>
          </div>
        </div>,
        document.body
      )}
    </>
  );
};

export default WidgetMonitoringDevice;
