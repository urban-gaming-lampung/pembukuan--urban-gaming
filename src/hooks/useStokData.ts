import { useEffect, useSyncExternalStore, useCallback } from "react";

export type StokKategori = {
  kategori: string;
  items: string[];
};

export const INITIAL_STOK_RENTAL: StokKategori[] = [
  {
    kategori: "UPDATE JAJANAN",
    items: [
      "Luwak White Coffe",
      "Good Day",
      "Fresco kopi susu",
      "Top coffee",
      "Pop Mie",
      "Marimas",
      "Teh jus",
      "Nutrisari",
      "Kripik",
    ],
  },
  {
    kategori: "UPDATE STIK - STIK PS3",
    items: ["bagus", "rusak"],
  },
  {
    kategori: "UPDATE STIK - STIK PS3 ORI MESIN",
    items: ["Bagus", "Rusak"],
  },
  {
    kategori: "UPDATE STIK - STIK PS4",
    items: ["Bagus", "rusak"],
  },
  {
    kategori: "UPDATE STIK - STIK PS4 ORI MESIN",
    items: ["Bagus", "rusak"],
  },
  {
    kategori: "UPDATE KONSOL - PLAYSTATION 3",
    items: ["Bagus", "Rusak"],
  },
  {
    kategori: "UPDATE KONSOL - PLAYSTATION 4",
    items: ["Bagus", "Rusak"],
  },
  {
    kategori: "UPDATE KONSOL - PLAYSTATION 5",
    items: ["Bagus", "Rusak"],
  },
  {
    kategori: "UPDATE DEVICE - TV MONITOR",
    items: ["Bagus", "Rusak"],
  },
  {
    kategori: "UPDATE DEVICE - PLAYBOX / PORTABEL",
    items: ["Bagus", "Rusak"],
  },
];

export const INITIAL_STOK_JUALAN: StokKategori[] = [
  {
    kategori: "UNIT KONSOL BARU",
    items: [
      "PS3 SLIM 320GB",
      "PS3 SLIM 500GB",
      "PS4 FAT 500GB",
      "PS4 FAT 1TB",
      "PS4 SLIM 500GB",
      "PS4 SLIM 1TB",
      "PS4 PRO 500GB",
      "PS4 PRO 1TB",
      "PS5 FAT 1TB",
      "PS5 SLIM 1TB",
      "PS5 PRO 2TB",
    ],
  },
  {
    kategori: "UNIT KONSOL SEKEN",
    items: [
      "PS3 SLIM 320GB",
      "PS3 SLIM 500GB",
      "PS4 FAT 500GB",
      "PS4 FAT 1TB",
      "PS4 SLIM 500GB",
      "PS4 SLIM 1TB",
      "PS4 PRO 500GB",
      "PS4 PRO 1TB",
      "PS5 FAT 1TB",
      "PS5 SLIM 1TB",
      "PS5 PRO 2TB",
    ],
  },
  {
    kategori: "STIK PS3",
    items: ["Hitam", "Putih", "Merah", "Pink", "Gold", "Biru"],
  },
  {
    kategori: "STIK PS4",
    items: ["Hitam", "Merah", "Biru", "Putih", "Pink", "Gold"],
  },
  {
    kategori: "AKSESORIS",
    items: [
      "Kabel Charger PS3",
      "Kabel Charger PS4",
      "HDD Cover",
      "Port USB",
      "STB HEN 11",
      "LuckFox HEN 11",
      "HDMI Video Capture",
      "Kaset HEN",
      "HDD EKSTERNAL",
      "HDMI",
    ],
  },
];

export type StokItemValue = {
  jumlah: number;
  lastEditDate?: string;
  lastEditDelta?: number;
  lastEditBy?: string;
  /** waktu update (ms) — lebih andal daripada lastEditDate (teks) */
  lastEditTs?: number;
  /** catatan barang, mis. "servis", "di pakai rental 4" */
  catatan?: string;
  /** jumlah unit yang masih dalam perjalanan dari supplier (belum sampai di toko) */
  dalamPerjalanan?: number;
};

export type StokData = {
  rental: Record<string, Record<string, StokItemValue>>;
  jualan: Record<string, Record<string, StokItemValue>>;
};

export type MasterStokCategories = {
  rental: StokKategori[];
  jualan: StokKategori[];
};

import { doc, onSnapshot, setDoc, getDocFromServer, runTransaction, collection } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import { db, auth } from "../lib/firebase";

// ============================================================
// SINGLETON STORE — shared across all components using this hook
// Prevents race conditions from multiple onSnapshot listeners
// and multiple independent state copies writing to Firestore.
// ============================================================

type Listener = () => void;

export type DeviceType = "ps3" | "ps4" | "ps5" | "stik_ps3" | "stik_ps4" | "tv" | "playbox";

export interface RegisteredDevice {
  id: string; // type_number e.g. ps4_03
  type: DeviceType;
  number: number;
  stikType: "OP" | "OM" | "";
  status: "baik" | "rusak";
  keterangan: string;
  stickerColor: string;
  fontColor: string;
  updatedAt: number;
  updatedBy: string;
  history?: Array<{
    updatedAt: number;
    status: "baik" | "rusak";
    keterangan: string;
    updatedBy: string;
  }>;
}

let _stokState: StokData = { rental: {}, jualan: {} };
let _masterCategories: MasterStokCategories = { rental: INITIAL_STOK_RENTAL, jualan: INITIAL_STOK_JUALAN };
let _stokLoaded = false;
let _masterLoaded = false;
let _initialized = false;
let _unsubStok: (() => void) | null = null;
let _unsubMaster: (() => void) | null = null;
let _unsubAuth: (() => void) | null = null;
let _authUid: string | null = null;
let _subscriberCount = 0;
let _retryCount = 0;
let _retryTimer: ReturnType<typeof setTimeout> | null = null;

let _devicesState: RegisteredDevice[] = [];
let _capacitiesState: Record<string, number> = {
  ps3: 0,
  ps4: 0,
  ps5: 0,
  stik_ps3: 0,
  stik_ps4: 0,
  tv: 0,
  playbox: 0
};
let _devicesLoaded = false;
let _capacitiesLoaded = false;
let _unsubDevices: (() => void) | null = null;
let _unsubCapacities: (() => void) | null = null;

const _stokListeners = new Set<Listener>();
const _masterListeners = new Set<Listener>();
const _devicesListeners = new Set<Listener>();

function notifyStokListeners() {
  _stokListeners.forEach(fn => fn());
}
function notifyMasterListeners() {
  _masterListeners.forEach(fn => fn());
}
function notifyDevicesListeners() {
  _devicesListeners.forEach(fn => fn());
}

function subscribeStok(listener: Listener) {
  _stokListeners.add(listener);
  return () => { _stokListeners.delete(listener); };
}
function subscribeMaster(listener: Listener) {
  _masterListeners.add(listener);
  return () => { _masterListeners.delete(listener); };
}
function subscribeDevices(listener: Listener) {
  _devicesListeners.add(listener);
  return () => { _devicesListeners.delete(listener); };
}
function getStokSnapshot() { return _stokState; }
function getStokLoadedSnapshot() { return _stokLoaded; }
function getMasterSnapshot() { return _masterCategories; }
function getMasterLoadedSnapshot() { return _masterLoaded; }
function getDevicesSnapshot() { return _devicesState; }
function getDevicesLoadedSnapshot() { return _devicesLoaded; }

function getItemKey(items: string[], type: "bagus" | "rusak") {
  return items.find(item => item.toLowerCase() === type) || (type === "bagus" ? "Bagus" : "Rusak");
}

function calculateIntegratedCounts(devices: RegisteredDevice[], capacities: Record<string, number>) {
  const counts: Record<string, { bagus: number; rusak: number }> = {
    "UPDATE STIK - STIK PS3": { bagus: 0, rusak: 0 },
    "UPDATE STIK - STIK PS3 ORI MESIN": { bagus: 0, rusak: 0 },
    "UPDATE STIK - STIK PS4": { bagus: 0, rusak: 0 },
    "UPDATE STIK - STIK PS4 ORI MESIN": { bagus: 0, rusak: 0 },
    "UPDATE KONSOL - PLAYSTATION 3": { bagus: 0, rusak: 0 },
    "UPDATE KONSOL - PLAYSTATION 4": { bagus: 0, rusak: 0 },
    "UPDATE KONSOL - PLAYSTATION 5": { bagus: 0, rusak: 0 },
    "UPDATE DEVICE - TV MONITOR": { bagus: 0, rusak: 0 },
    "UPDATE DEVICE - PLAYBOX / PORTABEL": { bagus: 0, rusak: 0 }
  };

  // 1. stik_ps3 OP vs OM (OM is counted explicitly from stickers; OP is the rest of the capacity)
  const capStikPs3 = capacities["stik_ps3"] || 0;
  const stikPs3Devices = devices.filter(d => d.type === "stik_ps3" && d.number <= capStikPs3);
  
  // Count OM
  const omPs3 = stikPs3Devices.filter(d => d.stikType === "OM");
  const omPs3Rusak = omPs3.filter(d => d.status === "rusak").length;
  const omPs3Bagus = omPs3.length - omPs3Rusak;

  // OP is the rest of the capacity. Unspecified stikType ("") stickers that are rusak count as OP Rusak.
  const opPs3Rusak = stikPs3Devices.filter(d => d.stikType !== "OM" && d.status === "rusak").length;
  const opPs3Bagus = Math.max(0, capStikPs3 - omPs3.length - opPs3Rusak);

  counts["UPDATE STIK - STIK PS3 ORI MESIN"] = { bagus: omPs3Bagus, rusak: omPs3Rusak };
  counts["UPDATE STIK - STIK PS3"] = { bagus: opPs3Bagus, rusak: opPs3Rusak };

  // 2. stik_ps4 OP vs OM
  const capStikPs4 = capacities["stik_ps4"] || 0;
  const stikPs4Devices = devices.filter(d => d.type === "stik_ps4" && d.number <= capStikPs4);

  // Count OM
  const omPs4 = stikPs4Devices.filter(d => d.stikType === "OM");
  const omPs4Rusak = omPs4.filter(d => d.status === "rusak").length;
  const omPs4Bagus = omPs4.length - omPs4Rusak;

  // OP is the rest of the capacity. Unspecified stikType ("") stickers that are rusak count as OP Rusak.
  const opPs4Rusak = stikPs4Devices.filter(d => d.stikType !== "OM" && d.status === "rusak").length;
  const opPs4Bagus = Math.max(0, capStikPs4 - omPs4.length - opPs4Rusak);

  counts["UPDATE STIK - STIK PS4 ORI MESIN"] = { bagus: omPs4Bagus, rusak: omPs4Rusak };
  counts["UPDATE STIK - STIK PS4"] = { bagus: opPs4Bagus, rusak: opPs4Rusak };

  // Helper for direct devices (ps3, ps4, ps5, tv, playbox)
  const computeDirectStats = (type: string, categoryKey: string) => {
    const capacity = capacities[type] || 0;
    const typeDevices = devices.filter(d => d.type === type && d.number <= capacity);
    const rusakCount = typeDevices.filter(d => d.status === "rusak").length;
    const bagusCount = Math.max(0, capacity - rusakCount);
    counts[categoryKey] = { bagus: bagusCount, rusak: rusakCount };
  };

  computeDirectStats("ps3", "UPDATE KONSOL - PLAYSTATION 3");
  computeDirectStats("ps4", "UPDATE KONSOL - PLAYSTATION 4");
  computeDirectStats("ps5", "UPDATE KONSOL - PLAYSTATION 5");
  computeDirectStats("tv", "UPDATE DEVICE - TV MONITOR");
  computeDirectStats("playbox", "UPDATE DEVICE - PLAYBOX / PORTABEL");

  return counts;
}

function checkAndSyncIntegratedCounts() {
  const isLoaded = _stokLoaded && _devicesLoaded && _capacitiesLoaded;
  
  // Write initial execution diagnostics to debug_sync
  setDoc(doc(db, "data", "debug_sync"), {
    timestamp: new Date().toLocaleString('id-ID'),
    stokLoaded: _stokLoaded,
    devicesLoaded: _devicesLoaded,
    capacitiesLoaded: _capacitiesLoaded,
    isLoaded,
    devicesCount: _devicesState.length,
    capacities: _capacitiesState,
    masterCategoriesKeys: _masterCategories.rental.map(c => c.kategori)
  }, { merge: true }).catch(err => console.error("[useStokData] debug log failed:", err));

  if (!isLoaded) return;

  const computedCounts = calculateIntegratedCounts(_devicesState, _capacitiesState);
  const docRef = doc(db, "data", "stok");
  const payload: Record<string, any> = { rental: {} };
  let hasUpdates = false;

  Object.entries(computedCounts).forEach(([category, values]) => {
    const catObj = _masterCategories.rental.find(c => c.kategori.toUpperCase() === category.toUpperCase());
    if (!catObj) return;

    const bagusKey = getItemKey(catObj.items, "bagus");
    const rusakKey = getItemKey(catObj.items, "rusak");

    const currentBagusObj = _stokState.rental?.[category]?.[bagusKey];
    const currentRusakObj = _stokState.rental?.[category]?.[rusakKey];

    const currentBagus = currentBagusObj?.jumlah ?? -1;
    const currentRusak = currentRusakObj?.jumlah ?? -1;

    const categoryUpdates: Record<string, any> = {};

    if (currentBagus !== values.bagus) {
      const delta = values.bagus - (currentBagus === -1 ? 0 : currentBagus);
      categoryUpdates[bagusKey] = {
        jumlah: values.bagus,
        lastEditDate: new Date().toLocaleString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute:'2-digit' }).replace(/\./g, ':'),
        lastEditDelta: delta,
        lastEditBy: "System (Monitoring)"
      };
      hasUpdates = true;
    }

    if (currentRusak !== values.rusak) {
      const delta = values.rusak - (currentRusak === -1 ? 0 : currentRusak);
      categoryUpdates[rusakKey] = {
        jumlah: values.rusak,
        lastEditDate: new Date().toLocaleString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute:'2-digit' }).replace(/\./g, ':'),
        lastEditDelta: delta,
        lastEditBy: "System (Monitoring)"
      };
      hasUpdates = true;
    }

    if (Object.keys(categoryUpdates).length > 0) {
      payload.rental[category] = categoryUpdates;
    }
  });

  setDoc(doc(db, "data", "debug_sync"), {
    hasUpdates,
    payload: payload
  }, { merge: true }).catch(err => console.error("[useStokData] debug log failed:", err));

  if (hasUpdates) {
    setDoc(docRef, payload, { merge: true })
      .then(() => {
        setDoc(doc(db, "data", "debug_sync"), {
          writeStatus: "setDoc_success",
          writeError: null
        }, { merge: true }).catch(console.error);
      })
      .catch(err => {
        console.error("[useStokData] Failed to update monitoring counts via setDoc merge:", err);
        setDoc(doc(db, "data", "debug_sync"), {
          writeStatus: "setDoc_failed",
          writeError: err.message
        }, { merge: true }).catch(console.error);
      });
  }
}

function resetStokStoreState() {
  _stokState = { rental: {}, jualan: {} };
  _masterCategories = { rental: INITIAL_STOK_RENTAL, jualan: INITIAL_STOK_JUALAN };
  _stokLoaded = false;
  _masterLoaded = false;
  _devicesLoaded = false;
  _capacitiesLoaded = false;
  _devicesState = [];
  _capacitiesState = {
    ps3: 0,
    ps4: 0,
    ps5: 0,
    stik_ps3: 0,
    stik_ps4: 0,
    tv: 0,
    playbox: 0
  };
  notifyStokListeners();
  notifyMasterListeners();
  notifyDevicesListeners();
}

function clearStokRetry() {
  if (_retryTimer) {
    clearTimeout(_retryTimer);
    _retryTimer = null;
  }
}

function scheduleStokRetry(source: string, err: unknown) {
  console.error(`Firestore onSnapshot error (${source}):`, err);
  const code = (err as { code?: string } | null)?.code;
  // Izinkan maks 1x retry bila listener gagal sesaat saat auth/token baru tersambung
  if (_retryCount < 1 && auth.currentUser && _subscriberCount > 0 && !_retryTimer && (code === "permission-denied" || code === "unavailable")) {
    _retryCount++;
    _retryTimer = setTimeout(() => {
      _retryTimer = null;
      if (!auth.currentUser || _subscriberCount <= 0) return;
      cleanupStokListeners();
      initStokListeners();
    }, 1500);
  }
}

function initStokListeners() {
  if (_initialized || !auth.currentUser) return;
  clearStokRetry();
  _initialized = true;

  const docRef = doc(db, "data", "stok");

  _unsubStok = onSnapshot(docRef, (snap) => {
    if (snap.exists()) {
      const data = snap.data() as StokData;
      _stokState = {
        rental: data.rental || {},
        jualan: data.jualan || {},
      };
      _stokLoaded = true;
      if (_masterLoaded) _retryCount = 0;
      notifyStokListeners();
      checkAndSyncIntegratedCounts();
    } else if (!snap.metadata.fromCache && !_stokLoaded) {
      // Pastikan ke server sebelum menandai termuat; listener baca tidak boleh menimpa dokumen di server
      getDocFromServer(docRef)
        .then((srv) => {
          if (srv.exists() || !_initialized) return;
          _stokState = { rental: {}, jualan: {} };
          _stokLoaded = true;
          notifyStokListeners();
        })
        .catch((err) => console.error("[useStokData] Server check (stok) failed:", err));
    }
  }, (err) => {
    scheduleStokRetry("stok", err);
  });

  const masterDocRef = doc(db, "data", "master_stok_categories");
  _unsubMaster = onSnapshot(masterDocRef, (snap) => {
    if (snap.exists()) {
      const raw = snap.data() as Partial<MasterStokCategories>;
      const rentalList = Array.isArray(raw.rental) ? [...raw.rental] : [];
      const jualanList = Array.isArray(raw.jualan)
        ? [...raw.jualan]
        : _masterLoaded
          ? _masterCategories.jualan
          : INITIAL_STOK_JUALAN;
      let modified = false;
      const existingCategories = rentalList.map(c => c.kategori.toUpperCase());

      const newRentalCategories = [
        { kategori: "UPDATE KONSOL - PLAYSTATION 3", items: ["Bagus", "Rusak"] },
        { kategori: "UPDATE KONSOL - PLAYSTATION 4", items: ["Bagus", "Rusak"] },
        { kategori: "UPDATE KONSOL - PLAYSTATION 5", items: ["Bagus", "Rusak"] },
        { kategori: "UPDATE DEVICE - TV MONITOR", items: ["Bagus", "Rusak"] },
        { kategori: "UPDATE DEVICE - PLAYBOX / PORTABEL", items: ["Bagus", "Rusak"] }
      ];

      if (!snap.metadata.fromCache && Array.isArray(raw.rental)) {
        newRentalCategories.forEach(newCat => {
          if (!existingCategories.includes(newCat.kategori.toUpperCase())) {
            rentalList.push(newCat);
            modified = true;
          }
        });
      }

      if (modified) {
        setDoc(masterDocRef, { rental: rentalList }, { merge: true }).catch(console.error);
      }

      _masterCategories = { rental: rentalList, jualan: jualanList };
      _masterLoaded = true;
      if (_stokLoaded) _retryCount = 0;
      notifyMasterListeners();
      checkAndSyncIntegratedCounts();
    } else if (!snap.metadata.fromCache) {
      const initialMaster = { rental: INITIAL_STOK_RENTAL, jualan: INITIAL_STOK_JUALAN };
      runTransaction(db, async (tx) => {
        const srv = await tx.get(masterDocRef);
        if (srv.exists()) return false;
        tx.set(masterDocRef, initialMaster, { merge: true });
        return true;
      })
        .then((created) => {
          if (!created || !_initialized) return;
          _masterCategories = initialMaster;
          _masterLoaded = true;
          notifyMasterListeners();
        })
        .catch((err) => console.error("[useStokData] Server check (master_stok_categories) failed:", err));
    }
  }, (err) => {
    scheduleStokRetry("master_stok_categories", err);
  });

  // Listen to Registered Devices
  _unsubDevices = onSnapshot(collection(db, "monitoring_devices"), (snap) => {
    const list: RegisteredDevice[] = [];
    snap.forEach((docSnap) => {
      list.push({ id: docSnap.id, ...docSnap.data() } as RegisteredDevice);
    });
    _devicesState = list;
    _devicesLoaded = true;
    notifyDevicesListeners();
    checkAndSyncIntegratedCounts();
  }, (err) => {
    console.error("Firestore onSnapshot error (monitoring_devices):", err);
  });

  // Listen to Master Capacities
  _unsubCapacities = onSnapshot(doc(db, "data", "master_devices"), (snap) => {
    if (snap.exists()) {
      _capacitiesState = snap.data() as Record<string, number>;
    }
    _capacitiesLoaded = true;
    checkAndSyncIntegratedCounts();
  }, (err) => {
    console.error("Firestore onSnapshot error (master_devices):", err);
  });
}

function cleanupStokListeners() {
  clearStokRetry();
  if (_unsubStok) { _unsubStok(); _unsubStok = null; }
  if (_unsubMaster) { _unsubMaster(); _unsubMaster = null; }
  if (_unsubDevices) { _unsubDevices(); _unsubDevices = null; }
  if (_unsubCapacities) { _unsubCapacities(); _unsubCapacities = null; }
  _initialized = false;
  _stokLoaded = false;
  _masterLoaded = false;
  _devicesLoaded = false;
  _capacitiesLoaded = false;
}

// ============================================================
// updateStok — writes ONLY the specific item field path
// using updateDoc with dot-notation, preventing full-doc overwrites
// ============================================================
function updateStokItem(tipe: "rental" | "jualan", kategori: string, item: string, value: number, adminName?: string) {
  const oldItem = _stokState[tipe]?.[kategori]?.[item];
  const oldJumlah = oldItem?.jumlah || 0;

  const safeValue = Math.max(0, value);
  const delta = safeValue - oldJumlah;

  let nextItemValue: StokItemValue = { jumlah: safeValue };

  if (delta !== 0) {
    const tz = new Date().toLocaleString('id-ID', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute:'2-digit' }).replace(/\./g, ':');
    nextItemValue.lastEditDate = tz;
    nextItemValue.lastEditDelta = delta;
    nextItemValue.lastEditBy = adminName || "Admin";
  } else {
    nextItemValue.lastEditDate = oldItem?.lastEditDate;
    nextItemValue.lastEditDelta = oldItem?.lastEditDelta;
    nextItemValue.lastEditBy = oldItem?.lastEditBy;
  }

  // Update local state immediately for instant UI feedback
  _stokState = {
    ..._stokState,
    [tipe]: {
      ..._stokState[tipe],
      [kategori]: {
        ...(_stokState[tipe]?.[kategori] || {}),
        [item]: nextItemValue,
      },
    },
  };
  notifyStokListeners();

  // Write to Firestore using setDoc with merge: true to avoid dot-notation and slash issues
  const docRef = doc(db, "data", "stok");
  const payload = {
    [tipe]: {
      [kategori]: {
        [item]: nextItemValue
      }
    }
  };

  setDoc(docRef, payload, { merge: true }).catch((err) => {
    console.error("[useStokData] setDoc merge update failed:", err);
  });
}

async function addStokItemToMaster(tipe: "rental" | "jualan", kategoriName: string, itemName: string): Promise<boolean> {
  try {
    const masterDocRef = doc(db, "data", "master_stok_categories");
    return await runTransaction(db, async (tx) => {
      const snap = await tx.get(masterDocRef);
      const existing = snap.exists() ? (snap.data() as Record<string, unknown>) : null;
      const rawList = existing?.[tipe];
      if (snap.exists() && rawList !== undefined && !Array.isArray(rawList)) {
        throw new Error("Format master_stok_categories tidak valid");
      }
      const fallback = tipe === "rental" ? INITIAL_STOK_RENTAL : INITIAL_STOK_JUALAN;
      const list: StokKategori[] = Array.isArray(rawList)
        ? (rawList as StokKategori[]).map((c) => ({ ...c, items: Array.isArray(c?.items) ? [...c.items] : [] }))
        : fallback.map((c) => ({ ...c, items: [...c.items] }));

      const catIndex = list.findIndex(c => c.kategori.toLowerCase() === kategoriName.toLowerCase());

      if (catIndex >= 0) {
        if (!list[catIndex].items.includes(itemName)) {
          list[catIndex].items.push(itemName);
        } else {
          return false; // Item already exists
        }
      } else {
        list.push({ kategori: kategoriName.toUpperCase(), items: [itemName] });
      }

      tx.set(masterDocRef, { [tipe]: list }, { merge: true });
      return true;
    });
  } catch (err) {
    console.error("Add stok item failed:", err);
    return false;
  }
}

function ensureStokAuthListener() {
  if (_unsubAuth) return;
  _authUid = auth.currentUser?.uid ?? null;
  if (_authUid && _subscriberCount > 0) {
    initStokListeners();
  }
  _unsubAuth = onAuthStateChanged(auth, (currentUser) => {
    const nextUid = currentUser?.uid ?? null;
    if (!nextUid) {
      _retryCount = 0;
      cleanupStokListeners();
      if (_authUid !== null) {
        _authUid = null;
        resetStokStoreState();
      }
      return;
    }
    if (_authUid && _authUid !== nextUid) {
      _retryCount = 0;
      cleanupStokListeners();
      resetStokStoreState();
    }
    _authUid = nextUid;
    if (_subscriberCount > 0 && !_initialized) {
      initStokListeners();
    }
  });
}

// ============================================================
// React Hook — thin wrapper around the singleton
// ============================================================
export default function useStokData() {
  const stokState = useSyncExternalStore(subscribeStok, getStokSnapshot, getStokSnapshot);
  const stokLoaded = useSyncExternalStore(subscribeStok, getStokLoadedSnapshot, getStokLoadedSnapshot);
  const masterCategories = useSyncExternalStore(subscribeMaster, getMasterSnapshot, getMasterSnapshot);
  const masterLoaded = useSyncExternalStore(subscribeMaster, getMasterLoadedSnapshot, getMasterLoadedSnapshot);
  const devices = useSyncExternalStore(subscribeDevices, getDevicesSnapshot, getDevicesSnapshot);
  const devicesLoaded = useSyncExternalStore(subscribeDevices, getDevicesLoadedSnapshot, getDevicesLoadedSnapshot);

  useEffect(() => {
    _subscriberCount++;
    ensureStokAuthListener();
    return () => {
      _subscriberCount--;
      // Only cleanup if no more subscribers (all components unmounted)
      if (_subscriberCount <= 0) {
        _subscriberCount = 0;
        _retryCount = 0;
        cleanupStokListeners();
        if (_unsubAuth) {
          _unsubAuth();
          _unsubAuth = null;
        }
        _authUid = null;
      }
    };
  }, []);

  const updateStok = useCallback(
    (tipe: "rental" | "jualan", kategori: string, item: string, value: number, adminName?: string) => {
      updateStokItem(tipe, kategori, item, value, adminName);
    },
    []
  );

  const addStokItem = useCallback(
    async (tipe: "rental" | "jualan", kategoriName: string, itemName: string) => {
      return addStokItemToMaster(tipe, kategoriName, itemName);
    },
    []
  );

  return { stokState, stokLoaded, masterLoaded, updateStok, masterCategories, addStokItem, devices, devicesLoaded };
}
