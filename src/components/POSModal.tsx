import React, { useState, useEffect, useMemo } from "react";
import { X, ShoppingCart, Plus, Minus, Trash2, PlusCircle, Sparkles, Pencil, Receipt, Clock, AlertTriangle, Package, ClipboardCheck, MoreHorizontal } from "lucide-react";
import { collection, onSnapshot, query, addDoc, serverTimestamp, doc, setDoc, deleteDoc, deleteField } from "firebase/firestore";
import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import { db, storage, listGameDb } from "../lib/firebase";
import { Button, Card, ContextMenu, PickerRow, EmptyState, Eyebrow, IconBadge, IconButton, konfirmasi, MenuButton, Notice, notify, Pill, PopUpButton, SearchField, Sheet, SubTabs, Toast, useDesktopMac, useLebarMinimal, type MenuEntry } from "../ui";
import { useBodyScrollLock } from "../hooks/useBodyScrollLock";
import { useBackHandler } from "../lib/gestureBack";
import useStokData from "../hooks/useStokData";
import type { StokItemValue } from "../hooks/useStokData";
import PosCheckoutSheet from "./PosCheckoutSheet";
import NotaDpSheet from "./NotaDpSheet";
import NotaTandaJadiSheet from "./NotaTandaJadiSheet";
import { StokRefSelect } from "./StokRefSelect";
import { dipesanDari, hapusStokOtomatisBilaYatim, hariKeJatuhTempo, Kondisi, kondisiProduk, PILIH_SAAT_CHECKOUT, StokRef, stokBaruUntukProduk, useNotaDp, useNotaTandaJadi } from "../lib/posSales";
import { usePsBonusFifo } from "../lib/barangJualan";
import { alokasiBonusPsFifo } from "../lib/psBonusFifo";
import KondisiSwitch from "./KondisiSwitch";
import { getMinStok, otwEfektif, renameJualanItem, statusOf, useMinStok, kunciStok } from "../lib/stokJualan";
import { compareNatural } from "../lib/stokReport";
import { rupiah, formatRibuanInput } from "../lib/format";
import { resolveProductThumb } from "../lib/servisThumbnails";

const qrisImg = new URL("/images/QRIS.jpeg", import.meta.url).href;

interface Product {
  id: string;
  name: string;
  price: number;
  category: "JUALAN" | "RENTAL" | "SERVIS" | "ISI GAME";
  imageUrl: string;
  createdAt?: any;
  platform?: string;
  size?: string;
  available?: boolean;
  subcategory?: "Unit PS" | "Stik" | "Hardisk" | "Aksesoris" | "BD";
  stokRef?: StokRef | null; // barang stok jualan yang dipotong saat nota dibuat (undefined = belum disinkron)
  stokAuto?: boolean; // barang stok dibuat otomatis khusus untuk produk ini
  kondisi?: Kondisi | null; // JUALAN: BARU / SEKEN
  keterangan?: string; // keterangan barang (dari Atur Stok / data stok)
}

interface CartItem extends Product {
  quantity: number;
}

interface POSModalProps {
  open: boolean;
  onClose: () => void;
  isSuperAdminOrOwner: boolean;
  adminName: string;
  catalogChanges?: Record<string, "baru" | "update harga" | "update">;
}

const DEFAULT_PRODUCTS: Omit<Product, "id">[] = [
  // JUALAN
  { name: "Stik PS3 Baru - Hitam Tanpa Box", price: 60000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS3 Baru - Hitam Dengan Box", price: 65000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS3 Baru - Putih Dengan Box", price: 70000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS3 Baru - Biru Dengan Box", price: 70000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS3 Baru - Merah Dengan Box", price: 70000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS3 Baru - Pink Dengan Box", price: 70000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS3 Baru - Gold Dengan Box", price: 75000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS4 Baru - Semua Warna + Box", price: 140000, category: "JUALAN", imageUrl: "" },
  { name: "Stik PS4 Baru - Semua Warna Tanpa Box", price: 130000, category: "JUALAN", imageUrl: "" },
  { name: "PS3 Slim 320GB", price: 2050000, category: "JUALAN", imageUrl: "" },
  { name: "PS3 Slim Limited Edition 160GB", price: 2050000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Fat HEN 500 GB – 2 Stik", price: 3050000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Fat HEN 1TB – 2 Stik", price: 3550000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Slim HEN 500 GB – 2 Stik", price: 3650000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Slim HEN 1 TB – 2 Stik", price: 4050000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Pro HEN 1 TB – 2 Stik", price: 4450000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Fat 500GB Original - 2 Stik (Seken)", price: 2150000, category: "JUALAN", imageUrl: "" },
  { name: "PS4 Pro 1TB HEN - 2 Stik (Seken)", price: 3750000, category: "JUALAN", imageUrl: "" },
  { name: "PS5 Slim Disc (Baru)", price: 10450000, category: "JUALAN", imageUrl: "" },
  { name: "PS5 Slim Digital (Baru)", price: 8950000, category: "JUALAN", imageUrl: "" },
  { name: "Kabel Charger PS3", price: 20000, category: "JUALAN", imageUrl: "" },
  { name: "Kabel Charger PS4", price: 20000, category: "JUALAN", imageUrl: "" },
  { name: "HDD Cover", price: 60000, category: "JUALAN", imageUrl: "" },
  { name: "Kaset HEN VDJB", price: 100000, category: "JUALAN", imageUrl: "" },
  { name: "LuckFox HEN 11", price: 100000, category: "JUALAN", imageUrl: "" },
  { name: "HDD External Full Game 500GB", price: 450000, category: "JUALAN", imageUrl: "" },
  { name: "HDD External 1TB", price: 700000, category: "JUALAN", imageUrl: "" },
  { name: "HDMI", price: 50000, category: "JUALAN", imageUrl: "" },
  { name: "Kabel Power Premium", price: 20000, category: "JUALAN", imageUrl: "" },
  { name: "Kaset PS4 - The Sims 4", price: 50000, category: "JUALAN", imageUrl: "" },
  { name: "Kaset PS4 - Days Gone", price: 150000, category: "JUALAN", imageUrl: "" },
  { name: "Downgrade PS4 HEN", price: 500000, category: "JUALAN", imageUrl: "" },
  
  // RENTAL tidak dijual lewat POS: sewa dicatat di Rincian Pemasukan SEWA PS (nota sewa di sana)

  // SERVIS
  { name: "Jasa Servis Stik PS3 (Tombol/Analog)", price: 30000, category: "SERVIS", imageUrl: "" },
  { name: "Jasa Servis Stik PS4 (Drift/R2/L2)", price: 45000, category: "SERVIS", imageUrl: "" },
  { name: "Jasa Reflash HEN PS3", price: 50000, category: "SERVIS", imageUrl: "" },
  { name: "Jasa Reflash GoldHEN PS4", price: 75000, category: "SERVIS", imageUrl: "" },
  { name: "Jasa Downgrade Konsol PS3", price: 100000, category: "SERVIS", imageUrl: "" }
];

import { calculatePOSDiscount, PromosConfig, DEFAULT_PROMOS_CONFIG } from "../utils/promoDiscount";

function getProductSubCategory(name: string): "Unit PS" | "Stik" | "Hardisk" | "Aksesoris" | "BD" {
  const lower = name.toLowerCase();
  
  if (lower.startsWith("bd ") || lower.includes(" bd ") || lower.includes("kaset") || lower.includes("blu-ray") || lower.startsWith("kaset bd")) {
    return "BD";
  }
  
  if (lower.includes("hdd") || lower.includes("hardisk") || lower.includes("hard disk") || lower.includes("external")) {
    return "Hardisk";
  }
  
  if (
    (lower.startsWith("ps3") || lower.startsWith("ps4") || lower.startsWith("ps5") || lower.startsWith("playstation") || lower.startsWith("konsol")) &&
    !lower.includes("kabel") && !lower.includes("charger") && !lower.includes("kaset") && !lower.includes("servis")
  ) {
    return "Unit PS";
  }
  
  if (lower.includes("stik") || lower.includes("controller")) {
    return "Stik";
  }
  
  return "Aksesoris";
}

function getSubCategory(p: Product): "Unit PS" | "Stik" | "Hardisk" | "Aksesoris" | "BD" {
  return p.subcategory || getProductSubCategory(p.name);
}

const getGameDisplayName = (name: string) => (name || "").replace(/^\s*\//, "").trim();

const POSModal = React.memo(function POSModal({ open, onClose, isSuperAdminOrOwner, adminName, catalogChanges = {} }: POSModalProps) {
  const [activeSub, setActiveSub] = useState<"JUALAN" | "RENTAL" | "SERVIS" | "ISI GAME">("JUALAN");
  const [activeJualanSub, setActiveJualanSub] = useState<"Unit PS" | "Stik" | "Hardisk" | "Aksesoris" | "BD">("Unit PS");
  const [activeKondisi, setActiveKondisi] = useState<Kondisi>("BARU");
  const jualanSubCount = (k: Kondisi, sub: string) => products.filter((p) => p.category === "JUALAN" && Number(p.price) > 0 && kondisiProduk(p) === k && getSubCategory(p) === sub).length;
  const [activeIsiGameSub, setActiveIsiGameSub] = useState<"PS3 CFW/HEN" | "PS4 HEN" | "PS5 HEN" | "Switch CFW" | "PC">("PS4 HEN");
  const [searchQuery, setSearchQuery] = useState("");
  const [products, setProducts] = useState<Product[]>([]);
  const [games, setGames] = useState<Product[]>([]);
  const [cart, setCart] = useState<CartItem[]>([]);

  useEffect(() => {
    setActiveJualanSub("Unit PS");
    setActiveIsiGameSub("PS4 HEN");
    setSearchQuery("");
  }, [activeSub]);
  
  // Halaman Baru / Seken: bila sub-kategori aktif kosong, pindah ke yang ada isinya
  useEffect(() => {
    if (activeSub !== "JUALAN" || products.length === 0 || jualanSubCount(activeKondisi, activeJualanSub) > 0) return;
    const ada = (["Unit PS", "Stik", "Hardisk", "Aksesoris", "BD"] as const).find((s) => jualanSubCount(activeKondisi, s) > 0);
    if (ada) setActiveJualanSub(ada);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeKondisi, activeSub, products]);

  // Form states for adding product
  const [openAddProduct, setOpenAddProduct] = useState(false);
  const [newProdName, setNewProdName] = useState("");
  const [newProdPrice, setNewProdPrice] = useState<number | "">("");
  const [newProdCategory, setNewProdCategory] = useState<"JUALAN" | "RENTAL" | "SERVIS">("SERVIS");
  const [newProdSubCategory, setNewProdSubCategory] = useState<"Unit PS" | "Stik" | "Hardisk" | "Aksesoris" | "BD">("Aksesoris");
  const [newProdImage, setNewProdImage] = useState<File | null>(null);
  const [isUploading, setIsUploading] = useState(false);

  // Form states for editing product
  const [openEditProduct, setOpenEditProduct] = useState(false);
  const [selectedProductForEdit, setSelectedProductForEdit] = useState<Product | null>(null);
  const [editProdName, setEditProdName] = useState("");
  const [editProdPrice, setEditProdPrice] = useState<number | "">("");
  const [editProdCategory, setEditProdCategory] = useState<"JUALAN" | "RENTAL" | "SERVIS">("SERVIS");
  const [editProdSubCategory, setEditProdSubCategory] = useState<"Unit PS" | "Stik" | "Hardisk" | "Aksesoris" | "BD">("Aksesoris");
  const [editProdImage, setEditProdImage] = useState<File | null>(null);
  const [editProdImageUrl, setEditProdImageUrl] = useState("");

  // Autofill subcategory when name changes in Add Product Form
  useEffect(() => {
    const lower = newProdName.toLowerCase();
    if (lower.startsWith("bd ") || lower.includes(" bd ") || lower.includes("kaset") || lower.includes("blu-ray") || lower.startsWith("kaset bd")) {
      if (newProdCategory === "JUALAN") setNewProdSubCategory("BD");
    } else if (newProdCategory === "JUALAN") {
      setNewProdSubCategory(getProductSubCategory(newProdName));
    }
  }, [newProdName, newProdCategory]);

  // Autofill subcategory when name changes in Edit Product Form
  useEffect(() => {
    const lower = editProdName.toLowerCase();
    if (lower.startsWith("bd ") || lower.includes(" bd ") || lower.includes("kaset") || lower.includes("blu-ray") || lower.startsWith("kaset bd")) {
      if (editProdCategory === "JUALAN") setEditProdSubCategory("BD");
    } else if (editProdCategory === "JUALAN") {
      setEditProdSubCategory(getProductSubCategory(editProdName));
    }
  }, [editProdName, editProdCategory]);

  // Cart Popup state for mobile view
  const [openMobileCart, setOpenMobileCart] = useState(false);

  // Checkout (nota + potong stok) & hubungkan produk ke stok
  const [openCheckout, setOpenCheckout] = useState(false);
  // undefined = Otomatis (sistem hubungkan / buat barang stok)
  const [newProdStokRef, setNewProdStokRef] = useState<StokRef | null | undefined>(undefined);
  const [editProdStokRef, setEditProdStokRef] = useState<StokRef | null | undefined>(undefined);
  const { stokState, masterCategories } = useStokData();
  const minStokMap = useMinStok();
  const stokCats = Array.isArray(masterCategories?.jualan) ? masterCategories.jualan : [];
  const stokData = (stokState?.jualan || {}) as Record<string, Record<string, StokItemValue>>;

  // Nota DP (belum lunas): barangnya "dipesan" — stok belum berkurang
  const { list: notaDp } = useNotaDp();
  // Nota Tanda Jadi (belum ada harga, mis. servis PS)
  const { list: notaTandaJadi } = useNotaTandaJadi();
  const { batches: psBonusBatches } = usePsBonusFifo();
  const dipesan = useMemo(() => dipesanDari(notaDp), [notaDp]);
  const dpLewat = notaDp.filter((s) => (hariKeJatuhTempo(s.jatuhTempo) ?? 0) < 0).length;
  const [openDp, setOpenDp] = useState(false);
  const [openTandaJadi, setOpenTandaJadi] = useState(false);
  const [toast, setToast] = useState("");
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 3800);
    return () => clearTimeout(t);
  }, [toast]);

  // Payment states
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "TRANSFER">("CASH");
  const [showQrisModal, setShowQrisModal] = useState(false);

  // Lock body scroll on main POS modal (nested sheets handle their own locks)
  useBodyScrollLock(open);
  useBackHandler(open, onClose, { priority: 55, label: "Tutup" });

  // Real-time Firestore sync for products (aktif hanya saat POS terbuka; cache state tetap tersimpan saat ditutup)
  useEffect(() => {
    if (!open) return;
    const q = query(collection(db, "products"));
    const unsub = onSnapshot(q, (snap) => {
      const list: Product[] = [];
      snap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Product);
      });
      setProducts(list);
    }, (err) => {
      console.error("Firestore onSnapshot error (products):", err);
    });
    return () => unsub();
  }, [open]);

  // Real-time Firestore sync for games (from secondary database list-game-digital)
  useEffect(() => {
    if (!open) return;
    const q = query(collection(listGameDb, "games"));
    const unsub = onSnapshot(q, (snap) => {
      const list: Product[] = [];
      snap.forEach((docSnap) => {
        if (docSnap.id.startsWith('_')) return; // Filter dokumen sistem seperti _metadata_ dan _promos_
        const data = docSnap.data();
        const originalName = data.name || "";
        list.push({
          id: docSnap.id,
          name: getGameDisplayName(originalName),
          price: data.price || 0,
          category: "ISI GAME",
          imageUrl: data.cover || "",
          platform: data.platform || "",
          size: data.size || "",
          available: true,
        });
      });
      setGames(list);
    }, (err) => {
      console.error("Firestore onSnapshot error (games):", err);
    });
    return () => unsub();
  }, [open]);

  const [promosConfig, setPromosConfig] = useState<PromosConfig>(DEFAULT_PROMOS_CONFIG);

  // Real-time Firestore sync for promos (Single Source of Truth from list-game-digital)
  useEffect(() => {
    if (!open) return;
    const promoDocRef = doc(listGameDb, "games", "_promos_");
    const unsub = onSnapshot(
      promoDocRef,
      (snapshot) => {
        if (snapshot.exists()) {
          const data = snapshot.data() as PromosConfig;
          setPromosConfig({
            enabled: data.enabled ?? true,
            targetPlatforms: data.targetPlatforms || DEFAULT_PROMOS_CONFIG.targetPlatforms,
            rules: Array.isArray(data.rules) && data.rules.length > 0 ? data.rules : DEFAULT_PROMOS_CONFIG.rules,
            updatedAt: data.updatedAt,
          });
        } else {
          setPromosConfig(DEFAULT_PROMOS_CONFIG);
        }
      },
      (err) => {
        console.warn("Firestore onSnapshot error (promos from listGameDb):", err);
        setPromosConfig(DEFAULT_PROMOS_CONFIG);
      }
    );
    return () => unsub();
  }, [open]);

  // Total price & discount calculator (SSOT)
  const {
    subtotal,
    discountPercent,
    discountAmount,
    total,
    qualifyingCount,
    nextRule,
    gamesNeededForNext,
  } = useMemo(() => {
    return calculatePOSDiscount(cart, promosConfig);
  }, [cart, promosConfig]);

  // Sinkronkan harga/nama item keranjang dengan katalog terbaru (realtime)
  useEffect(() => {
    setCart((prev) => {
      let changed = false;
      const next = prev.map((item) => {
        const src = (item.category === "ISI GAME" ? games : products).find((p) => p.id === item.id);
        if (
          src &&
          (src.price !== item.price ||
            src.name !== item.name ||
            String(src.keterangan || "") !== String(item.keterangan || "") ||
            JSON.stringify(src.stokRef || null) !== JSON.stringify(item.stokRef || null))
        ) {
          changed = true;
          return { ...item, price: src.price, name: src.name, keterangan: src.keterangan || "", stokRef: src.stokRef || null };
        }
        return item;
      });
      return changed ? next : prev;
    });
  }, [products, games]);

  // Cart operations
  const addToCart = (product: Product) => {
    // Peringatan bila stok bebas (stok − dipesan DP) tidak cukup
    const r = product.stokRef;
    if (r && r.item !== PILIH_SAAT_CHECKOUT) {
      const v = stokData?.[r.kategori]?.[r.item];
      const d = dipesan.get(kunciStok(r)) || 0;
      if (v && d > 0) {
        const n = Math.max(0, Math.round(Number(v.jumlah) || 0));
        const diKeranjang = (cart.find((c) => c.id === product.id)?.quantity || 0) + 1;
        if (diKeranjang > n - d) setToast(`${r.item}: stok ${n}, ${d} sudah dipesan DP — cek barang sebelum dijual.`);
      }
    }
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.id === product.id);
      if (idx >= 0) {
        return prev.map((item, i) =>
          i === idx ? { ...item, quantity: item.quantity + 1 } : item
        );
      }
      return [...prev, { ...product, quantity: 1 }];
    });
  };

  const removeFromCart = (productId: string) => {
    setCart((prev) => {
      const idx = prev.findIndex((item) => item.id === productId);
      if (idx >= 0) {
        const item = prev[idx];
        if (item.quantity > 1) {
          return prev.map((item, i) =>
            i === idx ? { ...item, quantity: item.quantity - 1 } : item
          );
        }
        return prev.filter((_, i) => i !== idx);
      }
      return prev;
    });
  };

  const removeAllFromCart = (productId: string) => {
    setCart((prev) => prev.filter((item) => item.id !== productId));
  };

  const clearCart = () => {
    setCart([]);
  };

  // Add Product action handler
  const handleAddProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProdName.trim() || newProdPrice === "" || newProdPrice < 0) {
      notify("Masukkan nama produk dan harga yang valid.", "warning");
      return;
    }
    
    setIsUploading(true);
    try {
      let downloadURL = "";
      if (newProdImage) {
        if (!newProdImage.type.startsWith("image/")) {
          notify("File harus bertipe gambar (PNG/JPEG).", "warning");
          setIsUploading(false);
          return;
        }
        if (newProdImage.size > 2 * 1024 * 1024) {
          notify("Ukuran file maksimal 2MB.", "warning");
          setIsUploading(false);
          return;
        }
        const fileRef = ref(storage, `products/${Date.now()}_${newProdImage.name}`);
        const uploadResult = await uploadBytes(fileRef, newProdImage);
        downloadURL = await getDownloadURL(uploadResult.ref);
      }

      const productPayload: any = {
        name: newProdName.trim(),
        price: Number(newProdPrice),
        category: newProdCategory,
        imageUrl: downloadURL,
        createdAt: serverTimestamp()
      };
      if (newProdCategory === "JUALAN") {
        productPayload.subcategory = newProdSubCategory;
      }
      // Otomatis (undefined): field dibiarkan kosong -> langsung disinkron ke stok oleh sistem
      if ((newProdCategory === "JUALAN" || newProdCategory === "SERVIS") && newProdStokRef !== undefined) {
        productPayload.stokRef = newProdStokRef;
        productPayload.stokAuto = false;
      }

      await addDoc(collection(db, "products"), productPayload);

      // Reset form
      setNewProdName("");
      setNewProdPrice("");
      setNewProdSubCategory("Aksesoris");
      setNewProdStokRef(undefined);
      setNewProdImage(null);
      setOpenAddProduct(false);
      notify("Produk berhasil ditambahkan.", "positive");
    } catch (err: any) {
      console.error("Failed to add product:", err);
      notify("Gagal menambahkan produk: " + err.message, "negative");
    } finally {
      setIsUploading(false);
    }
  };

  const handleEditClick = (p: Product) => {
    setSelectedProductForEdit(p);
    setEditProdName(p.name);
    setEditProdPrice(p.price);
    setEditProdCategory(p.category as any);
    setEditProdSubCategory(p.subcategory || getProductSubCategory(p.name));
    setEditProdImageUrl(p.imageUrl || "");
    setEditProdStokRef(p.stokRef === undefined ? undefined : p.stokRef);
    setEditProdImage(null);
    setOpenEditProduct(true);
  };

  const handleEditProductSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedProductForEdit) return;
    if (!editProdName.trim() || editProdPrice === "" || editProdPrice < 0) {
      notify("Masukkan nama produk dan harga yang valid.", "warning");
      return;
    }

    setIsUploading(true);
    try {
      let downloadURL = editProdImageUrl;
      if (editProdImage) {
        if (!editProdImage.type.startsWith("image/")) {
          notify("File harus bertipe gambar (PNG/JPEG).", "warning");
          setIsUploading(false);
          return;
        }
        if (editProdImage.size > 2 * 1024 * 1024) {
          notify("Ukuran file maksimal 2MB.", "warning");
          setIsUploading(false);
          return;
        }
        const fileRef = ref(storage, `products/${Date.now()}_${editProdImage.name}`);
        const uploadResult = await uploadBytes(fileRef, editProdImage);
        downloadURL = await getDownloadURL(uploadResult.ref);
      }

      const docRef = doc(db, "products", selectedProductForEdit.id);
      const updateData: any = {
        name: editProdName.trim(),
        price: Number(editProdPrice),
        category: editProdCategory,
        imageUrl: downloadURL
      };
      if (editProdCategory === "JUALAN") {
        updateData.subcategory = editProdSubCategory;
      } else {
        updateData.subcategory = null;
      }
      // --- Sinkron produk <-> stok ---
      const prod = selectedProductForEdit;
      const namaBaru = editProdName.trim();
      let bersihkan: StokRef | null = null;
      if (editProdCategory !== "JUALAN" && editProdCategory !== "SERVIS") {
        updateData.stokRef = null;
        updateData.stokAuto = false;
        if (prod.stokAuto && prod.stokRef) bersihkan = prod.stokRef;
      } else if (editProdStokRef === undefined) {
        // Otomatis: kosongkan supaya sistem menghubungkan / membuat ulang barang stok
        updateData.stokRef = deleteField();
        updateData.stokAuto = deleteField();
      } else {
        let ref = editProdStokRef;
        const tetap = JSON.stringify(ref ?? null) === JSON.stringify(prod.stokRef ?? null);
        // Barang stok yang dibuat otomatis untuk produk ini ikut ganti nama
        if (tetap && ref && prod.stokAuto && namaBaru !== prod.name) {
          const dipakaiLain = products.some((x) => x.id !== prod.id && x.stokRef?.kategori === ref!.kategori && x.stokRef?.item === ref!.item);
          if (!dipakaiLain) {
            const target = stokBaruUntukProduk({ name: namaBaru, subcategory: editProdCategory === "JUALAN" ? editProdSubCategory : null });
            try {
              const renamed = await renameJualanItem(ref.kategori, ref.item, target.item);
              if (renamed) ref = { kategori: ref.kategori, item: renamed };
            } catch (err: any) {
              console.warn("Ganti nama barang stok gagal:", err);
            }
          }
        }
        updateData.stokRef = ref;
        updateData.stokAuto = tetap ? !!prod.stokAuto : false;
        if (!tetap && prod.stokAuto && prod.stokRef) bersihkan = prod.stokRef;
      }
      await setDoc(docRef, updateData, { merge: true });
      if (bersihkan) {
        await hapusStokOtomatisBilaYatim(bersihkan, products.filter((x) => x.id !== prod.id), stokData?.[bersihkan.kategori]?.[bersihkan.item]?.jumlah).catch(() => false);
      }

      // Sync updated product info in cart
      setCart((prev) =>
        prev.map((item) =>
          item.id === selectedProductForEdit.id
            ? { ...item, name: editProdName.trim(), price: Number(editProdPrice), category: editProdCategory, imageUrl: downloadURL, subcategory: editProdCategory === "JUALAN" ? editProdSubCategory : undefined }
            : item
        )
      );

      setOpenEditProduct(false);
      setSelectedProductForEdit(null);
      setEditProdImage(null);
      notify("Produk berhasil diperbarui.", "positive");
    } catch (err: any) {
      console.error("Failed to update product:", err);
      notify("Gagal memperbarui produk: " + err.message, "negative");
    } finally {
      setIsUploading(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    if (!(await konfirmasi("Produk dihapus permanen dari database.", { judul: "Hapus produk ini?", ya: "Hapus", bahaya: true }))) return;
    try {
      const docRef = doc(db, "products", productId);
      const prod = products.find((x) => x.id === productId);
      await deleteDoc(docRef);
      // Barang stok yang dibuat otomatis untuk produk ini ikut dihapus bila stoknya 0 & tidak dipakai produk lain
      if (prod?.stokAuto && prod.stokRef) {
        await hapusStokOtomatisBilaYatim(prod.stokRef, products.filter((x) => x.id !== productId), stokData?.[prod.stokRef.kategori]?.[prod.stokRef.item]?.jumlah).catch(() => false);
      }
      setOpenEditProduct(false);
      setSelectedProductForEdit(null);
      // Remove from cart if present
      setCart((prev) => prev.filter((item) => item.id !== productId));
      notify("Produk berhasil dihapus.", "positive");
    } catch (err: any) {
      console.error("Failed to delete product:", err);
      notify("Gagal menghapus produk: " + err.message, "negative");
    }
  };

  // Initialize Default Products
  const handleInitializeDefaults = async () => {
    if (!(await konfirmasi("Produk bawaan yang belum ada akan ditambahkan ke database.", { judul: "Muat produk bawaan?", ya: "Muat" }))) return;
    try {
      const existing = new Set(products.map((x) => String(x.name || "").trim().toLowerCase()));
      const toAdd = DEFAULT_PRODUCTS.filter((p) => !existing.has(String(p.name || "").trim().toLowerCase()));
      if (toAdd.length === 0) {
        notify("Semua produk bawaan sudah ada di database.", "info");
        return;
      }
      for (const p of toAdd) {
        await addDoc(collection(db, "products"), {
          ...p,
          createdAt: serverTimestamp()
        });
      }
      notify("Produk bawaan awal berhasil dimuat.", "positive");
    } catch (err: any) {
      console.error("Failed to load default products:", err);
      notify("Gagal memuat produk bawaan: " + err.message, "negative");
    }
  };

  // Keterangan produk jualan (prioritas dari data/stok agar selalu sinkron dengan laporan usaha)
  const keteranganProduk = (p: Product): string => {
    if (p.category !== "JUALAN") return "";
    const r = p.stokRef;
    if (r && r.item !== PILIH_SAAT_CHECKOUT) {
      const fromStok = String(stokData?.[r.kategori]?.[r.item]?.catatan || "").trim();
      if (fromStok) return fromStok;
    }
    return String(p.keterangan || "").trim();
  };

  // Badge stok di kartu produk
  const stokBadge = (p: Product): { label: string; tone: "habis" | "menipis" | "aman" | "belum" } | null => {
    const r = p.stokRef;
    if (!r) return null;
    if (r.item === PILIH_SAAT_CHECKOUT) {
      const items = stokCats.find((c) => c.kategori === r.kategori)?.items || [];
      if (!items.length) return null;
      if (!items.some((it) => stokData?.[r.kategori]?.[it])) return { label: "Stok ?", tone: "belum" };
      const n = items.reduce((s, it) => s + Math.max(0, Math.round(Number(stokData?.[r.kategori]?.[it]?.jumlah) || 0)), 0);
      const otw = items.reduce((s, it) => s + otwEfektif(stokData?.[r.kategori]?.[it]), 0);
      const d = items.reduce((s, it) => s + (dipesan.get(`${r.kategori}||${it}`) || 0), 0);
      const bebas = n - d - otw;
      const otwSuffix = otw > 0 ? (otw >= n ? " · dlm perjalanan" : ` · ${otw} dlm perjalanan`) : "";
      return {
        label: n > 0 ? `Stok ${n}${d ? ` · ${d} dipesan` : ""}${otwSuffix}` : "Habis",
        tone: bebas > 0 ? "aman" : n > 0 ? "menipis" : "habis",
      };
    }
    const v = stokData?.[r.kategori]?.[r.item];
    const diMaster = stokCats.some((c) => c.kategori === r.kategori && c.items.includes(r.item));
    if (!v && !diMaster) return null;
    if (!v) return { label: "Stok ?", tone: "belum" };
    const n = Math.max(0, Math.round(Number(v?.jumlah) || 0));
    const otw = otwEfektif(v);
    const d = dipesan.get(kunciStok(r)) || 0;
    const diTokoBebas = n - d - otw;
    const otwSuffix = otw > 0 ? (otw >= n ? " · dlm perjalanan" : ` · ${otw} dlm perjalanan`) : "";
    return {
      label: n > 0 ? `Stok ${n}${d ? ` · ${d} dipesan` : ""}${otwSuffix}` : d ? `Habis · ${d} dipesan` : "Habis",
      tone: n === 0 ? "habis" : diTokoBebas <= 0 ? "menipis" : statusOf(diTokoBebas, getMinStok(minStokMap, r.kategori, r.item)),
    };
  };

  // Filter products by category, sort alphabetically by name, search query, and filter by sub-category if in JUALAN
  const filteredProducts = useMemo(() => {
    if (activeSub === "ISI GAME") {
      let result = games;
      
      // Search query filter
      if (searchQuery.trim() !== "") {
        const q = searchQuery.toLowerCase();
        result = result.filter((p) => p.name.toLowerCase().includes(q));
      }
      
      // Platform filter
      result = result.filter((p) => p.platform === activeIsiGameSub);
      
      // Sort alphabetically by name
      return result.sort((a, b) => a.name.localeCompare(b.name, "id", { sensitivity: "base" }));
    }

    let result = products.filter((p) => p.category === activeSub && (p.category !== "JUALAN" || Number(p.price) > 0));
    const searching = searchQuery.trim() !== "";
    
    // Search query filter
    if (searching) {
      const q = searchQuery.toLowerCase();
      result = result.filter((p) => p.name.toLowerCase().includes(q) || keteranganProduk(p).toLowerCase().includes(q));
    }
    
    // JUALAN: halaman Baru / Seken + sub-kategori (saat mencari, cari di semua barang jualan)
    if (activeSub === "JUALAN" && !searching) {
      result = result.filter((p) => kondisiProduk(p) === activeKondisi && getSubCategory(p) === activeJualanSub);
    }
    
    // Barang ready di atas, stok habis di bawah; masing-masing urut natural A-Z / 1-10
    const habis = (p: Product) => (stokBadge(p)?.tone === "habis" ? 1 : 0);
    return result.sort((a, b) => habis(a) - habis(b) || compareNatural(a.name, b.name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [products, games, activeSub, activeJualanSub, activeKondisi, activeIsiGameSub, searchQuery, stokData, stokCats, dipesan]);

  const totalCartQty = cart.reduce((sum, item) => sum + item.quantity, 0);

  const bonusDiKeranjang = useMemo(
    () =>
      alokasiBonusPsFifo(
        cart.map((c) => ({
          id: c.id,
          nama: c.name,
          kategori: c.category,
          subkategori: c.category === "JUALAN" ? getSubCategory(c) : null,
          kondisi: c.category === "JUALAN" ? kondisiProduk(c) : null,
          harga: c.price,
          qty: c.quantity,
          stokRef: c.stokRef || null,
        })),
        psBonusBatches
      ).slots,
    [cart, psBonusBatches]
  );

  const renderCartItems = (gaya: "hp" | "mac") =>
    cart.map((item, idx) => {
      const bonusSlots = bonusDiKeranjang.filter((s) => s.parentIndex === idx);
      const ket = keteranganProduk(item);
      const mac = gaya === "mac";
      const tombol = mac
        ? "flex h-6 w-6 items-center justify-center rounded-md bg-fill text-label-2 transition hover:text-label active:opacity-70"
        : "hit-44 flex h-8 w-8 items-center justify-center rounded-full bg-fill text-label-2 transition hover:text-label active:scale-90";
      return (
        <div
          key={item.id}
          className={mac ? "flex items-start gap-2 px-3 py-2" : "flex items-center justify-between gap-2 rounded-tile apple-card p-3 ring-1 ring-edge"}
        >
          <div className="min-w-0 flex-1">
            <div className={`line-clamp-2 font-semibold leading-snug text-label ${mac ? "text-callout" : "text-subhead"}`}>{item.name}</div>
            {ket && <div className="mt-0.5 truncate text-caption2 text-label-2">{ket}</div>}
            {item.category === "ISI GAME" && item.platform && <div className="mt-0.5 text-caption2 font-medium text-label-2">{item.platform}</div>}
            <div className="mt-0.5 text-caption tabular-nums text-label-2">
              {!item.price && item.category === "JUALAN" && <span className="mr-1 font-semibold text-accent">Bonus</span>}
              {rupiah(item.price)} × {item.quantity}
            </div>
            {bonusSlots.map((bs) => (
              <div key={bs.key} className="mt-0.5 truncate text-caption2 font-medium text-tint">
                + Bonus {bs.totalStikQty}× {bs.bonusStik.produkNama} (Rp 0)
              </div>
            ))}
          </div>
          <div className={`flex shrink-0 items-center ${mac ? "gap-1 pt-0.5" : "gap-1.5"}`}>
            <button type="button" onClick={() => removeFromCart(item.id)} aria-label={`Kurangi ${item.name}`} className={tombol}>
              <Minus size={mac ? 12 : 14} />
            </button>
            <span className={`text-center font-semibold tabular-nums text-label ${mac ? "w-5 text-callout" : "w-5 text-footnote"}`}>{item.quantity}</span>
            <button type="button" onClick={() => addToCart(item)} aria-label={`Tambah ${item.name}`} className={tombol}>
              <Plus size={mac ? 12 : 14} />
            </button>
            <button
              type="button"
              onClick={() => removeAllFromCart(item.id)}
              aria-label={`Hapus ${item.name}`}
              title="Hapus dari keranjang"
              className={mac ? "ml-0.5 flex h-6 w-6 items-center justify-center rounded-md text-negative transition hover:bg-negative/10" : "hit-44 ml-1 flex h-8 w-8 items-center justify-center rounded-full bg-negative/10 text-negative transition active:scale-90"}
            >
              <Trash2 size={mac ? 12 : 13} />
            </button>
          </div>
        </div>
      );
    });

  const renderCartFooter = (withClearAction: boolean) => (
    <div className="space-y-3 desk:space-y-2.5">
      {withClearAction && cart.length > 0 && (
        <div className="-mt-1 flex justify-end">
          <button type="button" onClick={clearCart} className="hit-44 inline-flex items-center gap-1 text-footnote font-semibold text-negative">
            <Trash2 size={12} />
            Bersihkan keranjang
          </button>
        </div>
      )}

      <div className="space-y-2">
        <div className="text-footnote font-semibold uppercase tracking-wide text-label-2 desk:text-caption desk:normal-case desk:tracking-normal desk:text-label-3">Metode pembayaran</div>
        <div className="flex items-center gap-2">
          <SubTabs<"CASH" | "TRANSFER">
            size="sm"
            ariaLabel="Metode pembayaran"
            value={paymentMethod}
            onChange={setPaymentMethod}
            className="min-w-0 flex-1"
            options={[
              { key: "CASH", label: "Tunai" },
              { key: "TRANSFER", label: "Transfer" },
            ]}
          />
          <Button variant="gray" size="sm" onClick={() => setShowQrisModal(true)}>QRIS</Button>
        </div>
      </div>

      <div className="space-y-1.5">
        {discountAmount > 0 ? (
          <>
            <div className="flex items-center justify-between text-footnote text-label-2 desk:text-callout">
              <span>Subtotal</span>
              <span className="tabular-nums">{rupiah(subtotal)}</span>
            </div>
            <div className="flex items-center justify-between text-footnote font-medium text-positive desk:text-callout">
              <span className="flex items-center gap-1.5">Diskon promo <Pill tone="positive">{discountPercent}%</Pill></span>
              <span className="tabular-nums">−{rupiah(discountAmount)}</span>
            </div>
          </>
        ) : (
          qualifyingCount > 0 &&
          nextRule && (
            <Notice tone="warning">
              <div className="flex items-center justify-between gap-2 text-caption">
                <span>Tambah {gamesNeededForNext} game {promosConfig.targetPlatforms.join("/")}</span>
                <span className="shrink-0 font-semibold">Diskon {nextRule.percent}%</span>
              </div>
            </Notice>
          )
        )}
        <div className={`flex items-baseline justify-between ${discountAmount > 0 ? "border-t border-sep pt-2" : ""}`}>
          <span className="text-subhead font-semibold text-label-2 desk:text-callout">{discountAmount > 0 ? "Total bayar" : "Total"}</span>
          <span className="text-title2 font-bold tabular-nums tracking-tight text-label desk:text-title3">{rupiah(total)}</span>
        </div>
      </div>

      <Button variant="filled" size="lg" block disabled={cart.length === 0} icon={<Receipt />} onClick={() => setOpenCheckout(true)} className="desk:w-full" title="Selesaikan transaksi (⌘↩)">
        Selesaikan &amp; cetak nota
      </Button>
    </div>
  );

  const inputCls =
    "w-full h-11 px-3.5 rounded-field bg-fill text-[16px] sm:text-footnote font-medium text-label placeholder:text-label-3 focus:outline-none focus:bg-surface dark:focus:bg-surface-elevated focus:ring-2 focus:ring-tint/35 transition";
  const labelCls = "mb-1.5 block text-caption font-semibold uppercase tracking-[0.06em] text-label-2";

  // Tata letak: Mac (beta desktop) · split (tablet mendatar / desktop lama ≥1000px) · HP (HP & tablet tegak)
  const mac = useDesktopMac();
  const lebar = useLebarMinimal(1000);
  const tata: "mac" | "split" | "hp" = mac ? "mac" : lebar ? "split" : "hp";

  // Mac: ⌘F cari · ⌘↩ selesaikan · Esc tutup kasir (bila tidak ada lembar terbuka)
  useEffect(() => {
    if (!open || !mac) return;
    const onKey = (e: KeyboardEvent) => {
      const ada = document.querySelector('[aria-modal="true"]');
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && !ada) {
        e.preventDefault();
        (document.getElementById("pos-cari") as HTMLInputElement | null)?.focus();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter" && !ada && cart.length > 0) {
        e.preventDefault();
        setOpenCheckout(true);
      } else if (e.key === "Escape" && !ada) {
        const t = e.target as HTMLElement;
        if (t?.id === "pos-cari" && searchQuery) return;
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const titikMerah = <span className="h-1.5 w-1.5 rounded-full bg-negative" aria-label="Katalog berubah" />;
  const adaUpdate = (sub: "JUALAN" | "ISI GAME" | "SERVIS") =>
    sub === "ISI GAME" ? games.some((g) => catalogChanges[g.id] !== undefined) : products.some((p) => p.category === sub && catalogChanges[p.id] !== undefined);
  const LABEL_JENIS = { JUALAN: "Jualan", "ISI GAME": "Isi game", SERVIS: "Servis" } as const;
  const segJenis = (
    <SubTabs<"JUALAN" | "ISI GAME" | "SERVIS">
      ariaLabel="Jenis katalog"
      value={activeSub as "JUALAN" | "ISI GAME" | "SERVIS"}
      onChange={setActiveSub}
      options={(["JUALAN", "ISI GAME", "SERVIS"] as const).map((s) => ({
        key: s,
        label: LABEL_JENIS[s],
        icon: adaUpdate(s) ? titikMerah : undefined,
      }))}
    />
  );

  const jumlahKondisi = {
    BARU: products.filter((p) => p.category === "JUALAN" && Number(p.price) > 0 && kondisiProduk(p) === "BARU").length,
    SEKEN: products.filter((p) => p.category === "JUALAN" && Number(p.price) > 0 && kondisiProduk(p) === "SEKEN").length,
  };
  const SUB_JUALAN = ["Unit PS", "Stik", "Hardisk", "Aksesoris", "BD"] as const;
  const SUB_GAME = ["PS3 CFW/HEN", "PS4 HEN", "PS5 HEN", "Switch CFW", "PC"] as const;
  const subUpdate = (s: string) =>
    activeSub === "ISI GAME"
      ? games.some((g) => g.platform === s && catalogChanges[g.id] !== undefined)
      : products.some((p) => p.category === "JUALAN" && kondisiProduk(p) === activeKondisi && getSubCategory(p) === s && catalogChanges[p.id] !== undefined);
  const daftarSub: { key: string; count: number; aktif: boolean; pilih: () => void }[] =
    activeSub === "JUALAN"
      ? SUB_JUALAN.map((s) => ({ key: s as string, count: jualanSubCount(activeKondisi, s), aktif: activeJualanSub === s, pilih: () => setActiveJualanSub(s) })).filter((x) => x.count > 0 || x.aktif)
      : activeSub === "ISI GAME"
        ? SUB_GAME.map((s) => ({ key: s as string, count: games.filter((g) => g.platform === s).length, aktif: activeIsiGameSub === s, pilih: () => setActiveIsiGameSub(s) }))
        : [];
  const mencari = searchQuery.trim() !== "";

  // Chip satu baris (HP & split): Baru/Seken (pop-up) + kategori
  const barisChip = (activeSub === "JUALAN" || activeSub === "ISI GAME") && (
    <div className="-mx-4 flex items-center gap-1.5 overflow-x-auto px-4 no-scrollbar">
      {activeSub === "JUALAN" && (
        <PopUpButton<Kondisi>
          label="Kondisi barang"
          value={activeKondisi}
          options={[
            { key: "BARU", label: `Baru · ${jumlahKondisi.BARU}` },
            { key: "SEKEN", label: `Seken · ${jumlahKondisi.SEKEN}` },
          ]}
          onChange={setActiveKondisi}
          className="bg-surface ring-1 ring-edge"
        />
      )}
      {activeSub === "JUALAN" && <span className="mx-0.5 h-5 w-px shrink-0 bg-sep" aria-hidden />}
      {daftarSub.map((s) => (
        <button
          key={s.key}
          type="button"
          onClick={s.pilih}
          aria-pressed={s.aktif}
          className={`inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-footnote font-semibold transition active:scale-95 ${
            s.aktif ? "bg-action text-action-label" : "bg-surface text-label-2 ring-1 ring-edge"
          } ${mencari ? "opacity-50" : ""}`}
        >
          {s.key}
          {subUpdate(s.key) && titikMerah}
          <span className={`tabular-nums ${s.aktif ? "opacity-70" : "text-label-3"}`}>{s.count}</span>
        </button>
      ))}
    </div>
  );

  const catatanKatalog = isSuperAdminOrOwner && activeSub === "JUALAN" && (
    <p className="px-1 pt-4 text-center text-caption text-label-2">
      Tambah &amp; ubah barang jualan (harga, modal, stok) di <b className="text-label">Stok › Atur stok</b>.
    </p>
  );
  const bukaTambahServis = () => {
    setNewProdCategory("SERVIS");
    setOpenAddProduct(true);
  };

  const menuProduk = (p: Product): MenuEntry[] => {
    const qty = cart.find((c) => c.id === p.id)?.quantity || 0;
    const m: MenuEntry[] = [
      { label: "Tambah ke keranjang", icon: <Plus />, onSelect: () => addToCart(p) },
      { label: "Kurangi 1", icon: <Minus />, disabled: qty === 0, onSelect: () => removeFromCart(p.id) },
    ];
    if (isSuperAdminOrOwner && p.category !== "ISI GAME" && p.category !== "JUALAN") m.push("separator", { label: "Edit produk…", icon: <Pencil />, onSelect: () => handleEditClick(p) });
    return m;
  };

  const kartuProduk = (p: Product) => {
    const qty = cart.find((item) => item.id === p.id)?.quantity || 0;
    const changeType = catalogChanges[p.id];
    const thumbSrc = resolveProductThumb(p);
    const b = stokBadge(p);
    const ket = keteranganProduk(p);
    return (
      <ContextMenu key={p.id} items={() => menuProduk(p)} label={p.name}>
        <div
          role="button"
          tabIndex={0}
          onClick={() => addToCart(p)}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); addToCart(p); } }}
          aria-label={`Tambah ${p.name}`}
          className={`group relative flex h-full cursor-pointer flex-col overflow-hidden rounded-tile apple-card shadow-card outline-none transition active:scale-[0.98] focus-visible:ring-2 focus-visible:ring-tint desk:rounded-[10px] ${
            qty > 0 ? "ring-2 ring-action" : "ring-1 ring-edge hover:ring-label-3"
          }`}
        >
          {isSuperAdminOrOwner && p.category !== "ISI GAME" && p.category !== "JUALAN" && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); handleEditClick(p); }}
              className="hit-44 absolute right-1.5 top-1.5 z-10 flex h-7 w-7 items-center justify-center rounded-full bg-surface/95 text-label-2 shadow-card ring-1 ring-edge transition hover:text-label active:scale-90 desk:h-6 desk:w-6"
              title="Edit produk"
              aria-label={`Edit ${p.name}`}
            >
              <Pencil size={12} />
            </button>
          )}
          <div className={`relative flex w-full shrink-0 items-center justify-center overflow-hidden bg-fill ${p.category === "ISI GAME" ? "aspect-[3/4]" : "aspect-square"}`}>
            {thumbSrc ? (
              <>
                <img
                  src={thumbSrc}
                  alt={p.name}
                  loading="lazy"
                  className="h-full w-full object-cover transition-transform group-hover:scale-105"
                  onError={(e) => {
                    e.currentTarget.style.display = "none";
                    e.currentTarget.parentElement?.querySelector(".img-fallback")?.classList.remove("hidden");
                  }}
                />
                <div className="img-fallback hidden text-label-3"><Package className="h-7 w-7" strokeWidth={1.75} /></div>
              </>
            ) : (
              <Package aria-hidden className="h-7 w-7 text-label-3" strokeWidth={1.75} />
            )}
            {b && (
              <div
                className={`absolute bottom-1.5 left-1.5 z-10 select-none rounded-full px-2 py-0.5 text-caption2 font-semibold shadow-card ${
                  b.tone === "habis" ? "bg-negative text-white" : b.tone === "menipis" ? "bg-warning text-white" : b.tone === "belum" ? "bg-label-3/85 text-white" : "bg-black/75 text-white"
                }`}
              >
                {b.label}
              </div>
            )}
            {qty > 0 && (
              <div className="absolute bottom-1.5 right-1.5 z-10 flex h-[22px] min-w-[22px] items-center justify-center rounded-full bg-action px-1.5 text-caption2 font-bold tabular-nums text-action-label shadow-card">
                {qty}
              </div>
            )}
            {changeType && (
              <div className="absolute left-1.5 top-1.5 z-10 select-none rounded-full bg-negative px-2 py-0.5 text-caption2 font-semibold text-white shadow-card">
                {changeType.charAt(0).toUpperCase() + changeType.slice(1)}
              </div>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col justify-between gap-1 p-2.5 desk:p-2">
            <div className="flex flex-col gap-1">
              <h4 className="line-clamp-2 text-footnote font-semibold leading-snug text-label desk:text-callout">{p.name}</h4>
              {ket && <p className="line-clamp-2 text-caption2 leading-snug text-label-2">{ket}</p>}
              {p.category === "JUALAN" && mencari && (
                <div><Pill tone={kondisiProduk(p) === "SEKEN" ? "warning" : "neutral"}>{kondisiProduk(p) === "SEKEN" ? "Seken" : "Baru"}</Pill></div>
              )}
              {p.category === "ISI GAME" && (
                <div className="flex items-center gap-1.5">
                  <Pill tone="neutral">{p.platform}</Pill>
                  {p.size && <span className="text-caption2 font-medium tabular-nums text-label-2">{p.size}</span>}
                </div>
              )}
            </div>
            <div className="mt-1 flex items-center justify-between gap-1">
              {p.category === "JUALAN" && !p.price ? (
                <Pill color="purple">Bonus · Rp 0</Pill>
              ) : (
                <span className="whitespace-nowrap text-footnote font-semibold tabular-nums text-label desk:text-callout">{rupiah(p.price)}</span>
              )}
              {qty > 0 && (
                <button
                  type="button"
                  onClick={(e) => { e.stopPropagation(); removeFromCart(p.id); }}
                  aria-label={`Kurangi ${p.name}`}
                  className="hit-44 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-fill text-label-2 transition hover:text-label active:scale-90 desk:h-5 desk:w-5"
                >
                  <Minus size={12} />
                </button>
              )}
            </div>
          </div>
        </div>
      </ContextMenu>
    );
  };

  const kosongKatalog = (
    <EmptyState icon={<ShoppingCart />} title="Katalog kosong" className="my-6">
      <p>
        {activeSub === "JUALAN"
          ? `Belum ada barang ${activeKondisi === "SEKEN" ? "seken" : "baru"} di kategori ini.`
          : `Belum ada produk di kategori ${LABEL_JENIS[activeSub as "SERVIS"] || activeSub}.`}
        {isSuperAdminOrOwner && (activeSub === "JUALAN" ? " Tambahkan lewat Stok › Atur stok." : activeSub === "SERVIS" ? " Ketuk tombol di bawah untuk menambahkan produk." : "")}
      </p>
      {isSuperAdminOrOwner && activeSub === "SERVIS" && (
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Button variant="filled" size="sm" icon={<PlusCircle />} onClick={bukaTambahServis}>Tambah produk pertama</Button>
          {products.length === 0 && <Button variant="gray" size="sm" icon={<Sparkles />} onClick={handleInitializeDefaults}>Inisialisasi awal</Button>}
        </div>
      )}
    </EmptyState>
  );

  const jumlahBelumLunas = notaDp.length + notaTandaJadi.length;
  const lencanaBelumLunas = jumlahBelumLunas > 0 && (
    <span className={`flex h-[18px] min-w-[18px] items-center justify-center rounded-full px-1 text-caption2 font-bold tabular-nums text-white ${dpLewat ? "bg-negative" : notaDp.length > 0 ? "bg-warning" : "bg-tint"}`}>
      {jumlahBelumLunas}
    </span>
  );
  const labelBelumLunas = `Belum lunas, ${notaDp.length} nota DP, ${notaTandaJadi.length} nota tanda jadi`;

  const keranjangKosong = (
    <EmptyState icon={<ShoppingCart />} title="Keranjang masih kosong" className="my-8">
      {tata === "hp" ? "Pilih produk dari katalog terlebih dahulu" : "Pilih produk dari katalog"}
    </EmptyState>
  );

  /* ═════════ Mac ═════════ */
  const tubuhMac = tata === "mac" && (
      <div className={`fixed inset-0 z-[100] flex-col apple-canvas font-sans text-label ${open ? "flex" : "hidden"}`} role="dialog" aria-label="Kasir">
        <header className="relative z-20 flex h-[52px] shrink-0 items-center gap-3 border-b border-sep px-3 apple-bar">
          <IconButton label="Tutup kasir (Esc)" variant="gray" size="sm" onClick={onClose}><X /></IconButton>
          <div className="flex min-w-0 items-center gap-2">
            <ShoppingCart className="h-4 w-4 text-label-2" aria-hidden />
            <h2 className="truncate text-headline text-label">Kasir</h2>
          </div>
          <div className="absolute left-1/2 -translate-x-1/2">{segJenis}</div>
          <div className="ml-auto flex items-center gap-2">
            <SearchField inputId="pos-cari" value={searchQuery} onChange={setSearchQuery} placeholder="Cari produk" className="w-52" />
            <Button variant="gray" size="sm" icon={<ClipboardCheck />} onClick={() => setOpenTandaJadi(true)}>Tanda jadi</Button>
            <Button variant="gray" size="sm" icon={<Clock />} onClick={() => setOpenDp(true)} aria-label={labelBelumLunas}>
              Belum lunas
              {lencanaBelumLunas}
            </Button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-[220px] shrink-0 flex-col justify-between overflow-y-auto border-r border-sep bg-surface/40 p-2">
            <div className="space-y-2">
              {activeSub === "JUALAN" && (
                <SubTabs<Kondisi>
                  size="sm"
                  ariaLabel="Kondisi barang"
                  value={activeKondisi}
                  onChange={setActiveKondisi}
                  options={[
                    { key: "BARU", label: "Baru", count: jumlahKondisi.BARU },
                    { key: "SEKEN", label: "Seken", count: jumlahKondisi.SEKEN },
                  ]}
                />
              )}
              <div className="px-2 pt-1 text-caption font-semibold text-label-3">{activeSub === "ISI GAME" ? "Platform" : activeSub === "JUALAN" ? "Kategori" : "Servis"}</div>
              <nav className="space-y-0.5" aria-label="Kategori katalog">
                {activeSub === "SERVIS" ? (
                  <div className="flex h-7 items-center justify-between rounded-md bg-tint/[0.16] px-2 text-body text-label">
                    <span>Semua servis</span>
                    <span className="text-callout tabular-nums text-label-2">{products.filter((p) => p.category === "SERVIS").length}</span>
                  </div>
                ) : (
                  daftarSub.map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={s.pilih}
                      aria-current={s.aktif && !mencari ? "true" : undefined}
                      className={`flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-body transition-colors ${
                        s.aktif && !mencari ? "bg-tint/[0.16] text-label" : "text-label hover:bg-fill/70"
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">{s.key}</span>
                      {subUpdate(s.key) && titikMerah}
                      <span className="text-callout tabular-nums text-label-2">{s.count}</span>
                    </button>
                  ))
                )}
              </nav>
            </div>
            {isSuperAdminOrOwner && (
              <div className="space-y-1.5 border-t border-sep pt-2">
                {products.length === 0 && <Button variant="gray" size="sm" block icon={<Sparkles />} onClick={handleInitializeDefaults}>Inisialisasi produk</Button>}
                {activeSub === "SERVIS" && <Button variant="gray" size="sm" block icon={<PlusCircle />} onClick={bukaTambahServis}>Tambah produk</Button>}
              </div>
            )}
          </aside>

          <main className="min-w-0 flex-1 overflow-y-auto p-4">
            {mencari && <div className="mb-3 text-callout text-label-2">Hasil cari “{searchQuery.trim()}” · {filteredProducts.length} produk</div>}
            {filteredProducts.length === 0 ? (
              kosongKatalog
            ) : (
              <div className="grid grid-cols-[repeat(auto-fill,minmax(148px,1fr))] gap-3">{filteredProducts.map(kartuProduk)}</div>
            )}
            {catatanKatalog}
          </main>

          <aside className="flex w-[320px] shrink-0 flex-col border-l border-sep apple-bar" aria-label="Keranjang">
            <div className="flex h-9 shrink-0 items-center justify-between border-b border-sep px-3">
              <span className="text-callout font-semibold text-label">Keranjang{totalCartQty ? ` · ${totalCartQty}` : ""}</span>
              {cart.length > 0 && (
                <button type="button" onClick={clearCart} className="text-callout text-negative hover:underline">Bersihkan</button>
              )}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto">{cart.length === 0 ? keranjangKosong : <div className="divide-y divide-sep">{renderCartItems("mac")}</div>}</div>
            <div className="shrink-0 border-t border-sep p-3">{renderCartFooter(false)}</div>
          </aside>
        </div>
      </div>
  );

  /* ═════════ HP & tablet ═════════ */
  const bilahAtas = (
    <header className="relative z-20 flex h-[52px] shrink-0 items-center justify-between border-b border-sep px-2 apple-bar pt-[env(safe-area-inset-top)] box-content">
      <Button variant="plain" size="md" onClick={onClose} className="text-tint">Tutup</Button>
      <h2 className="pointer-events-none absolute left-1/2 -translate-x-1/2 text-headline text-label">Kasir</h2>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => setOpenDp(true)}
          aria-label={labelBelumLunas}
          className="hit-44 relative flex h-9 items-center gap-1.5 rounded-full bg-fill px-3 text-footnote font-semibold text-label transition active:scale-95"
        >
          <Clock className="h-4 w-4 text-label-2" aria-hidden />
          <span className={tata === "hp" ? "hidden min-[400px]:inline" : ""}>Belum lunas</span>
          {lencanaBelumLunas}
        </button>
        <MenuButton
          label="Menu kasir"
          className="h-9 w-9"
          items={[
            { label: "Tanda jadi baru", icon: <ClipboardCheck />, onSelect: () => setOpenTandaJadi(true) },
            ...(isSuperAdminOrOwner && activeSub === "SERVIS" ? [{ label: "Tambah produk servis", icon: <PlusCircle />, onSelect: bukaTambahServis }] : []),
            ...(isSuperAdminOrOwner && products.length === 0 ? [{ label: "Inisialisasi produk awal", icon: <Sparkles />, onSelect: handleInitializeDefaults }] : []),
          ]}
        >
          <MoreHorizontal />
        </MenuButton>
      </div>
    </header>
  );

  const kontrol = (
    <div className="relative z-10 shrink-0 space-y-2.5 border-b border-sep px-4 pb-2.5 pt-2 apple-bar">
      {segJenis}
      <SearchField value={searchQuery} onChange={setSearchQuery} placeholder="Cari produk" />
      {barisChip}
    </div>
  );

  const katalog = (
    <div className={`min-h-0 flex-1 overflow-y-auto p-4 no-scrollbar ${tata === "hp" ? "pb-28" : ""}`}>
      {filteredProducts.length === 0 ? (
        kosongKatalog
      ) : (
        <div className={`grid gap-2.5 ${tata === "hp" ? "grid-cols-2 min-[560px]:grid-cols-3 min-[720px]:grid-cols-4" : "grid-cols-[repeat(auto-fill,minmax(150px,1fr))]"}`}>
          {filteredProducts.map(kartuProduk)}
        </div>
      )}
      {catatanKatalog}
    </div>
  );

  const tubuhHp = tata !== "mac" && (
    <div className={`fixed inset-0 z-[100] flex-col apple-canvas font-sans text-label ${open ? "flex" : "hidden"}`} role="dialog" aria-label="Kasir">
      {bilahAtas}
      {tata === "split" ? (
        <div className="flex min-h-0 flex-1">
          <div className="flex min-w-0 flex-1 flex-col">
            {kontrol}
            {katalog}
          </div>
          <aside className="flex w-[360px] shrink-0 flex-col border-l border-sep apple-bar" aria-label="Keranjang">
            <div className="flex min-h-[44px] shrink-0 items-center justify-between border-b border-sep px-4">
              <span className="text-subhead font-semibold text-label">Keranjang{totalCartQty ? ` · ${totalCartQty}` : ""}</span>
              {cart.length > 0 && <button type="button" onClick={clearCart} className="hit-44 text-footnote font-semibold text-negative">Bersihkan</button>}
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">{cart.length === 0 ? keranjangKosong : <div className="space-y-2">{renderCartItems("hp")}</div>}</div>
            <div className="shrink-0 border-t border-sep p-4">{renderCartFooter(false)}</div>
          </aside>
        </div>
      ) : (
        <>
          {kontrol}
          {katalog}
          {cart.length > 0 && (
            <div className="fixed bottom-[max(16px,env(safe-area-inset-bottom))] left-0 right-0 z-40 px-4 animate-in slide-in-from-bottom-5 duration-300">
              <button
                type="button"
                onClick={() => setOpenMobileCart(true)}
                className="flex min-h-[54px] w-full items-center justify-between gap-3 rounded-full bg-action px-5 text-action-label shadow-float transition active:scale-[0.98]"
              >
                <span className="flex items-center gap-2.5">
                  <span className="relative">
                    <ShoppingCart size={18} />
                    <span className="absolute -right-2 -top-1.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-action-label px-1 text-caption2 font-bold tabular-nums text-action">{totalCartQty}</span>
                  </span>
                  <span className="text-subhead font-semibold">Keranjang</span>
                </span>
                <span className="text-headline tabular-nums">{rupiah(total)}</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <>
      {tubuhMac}
      {tubuhHp}

      <Sheet
        open={openMobileCart && tata === "hp"}
        onClose={() => setOpenMobileCart(false)}
        title="Keranjang"
        subtitle={`${totalCartQty} barang · ${rupiah(total)}`}
        size="md"
        variant="grouped"
        zClassName="z-[150]"
        footer={renderCartFooter(true)}
      >
        {cart.length === 0 ? keranjangKosong : <div className="space-y-2">{renderCartItems("hp")}</div>}
      </Sheet>

      {/* TAMBAH PRODUK SHEET (Super Admin only) */}
      <Sheet
        open={openAddProduct && isSuperAdminOrOwner}
        onClose={() => setOpenAddProduct(false)}
        title="Tambah produk"
        subtitle="Produk baru tersimpan & langsung muncul di katalog kasir"
        icon={<PlusCircle />}
        iconColor="gray"
        size="sm"
        variant="grouped"
        zClassName="z-[200]"
      >
        <form onSubmit={handleAddProductSubmit} className="space-y-3">
          <Card bodyClassName="space-y-3.5">
            <div>
              <label className={labelCls}>Nama barang</label>
              <input
                type="text"
                required
                placeholder="Contoh: Kabel HDMI 2 Meter"
                value={newProdName}
                onChange={(e) => setNewProdName(e.target.value)}
                className={inputCls}
              />
            </div>

            <div>
              <label className={labelCls}>Harga</label>
              <div className="relative">
                <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subhead text-label-3">Rp</span>
                <input
                  type="text"
                  inputMode="numeric"
                  required
                  placeholder="35.000"
                  value={newProdPrice === "" ? "" : formatRibuanInput(newProdPrice, { allowZero: true })}
                  onChange={(e) => {
                    const raw = e.target.value.replace(/\D/g, "");
                    setNewProdPrice(raw === "" ? "" : Number(raw));
                  }}
                  className={`${inputCls} pl-10 tabular-nums`}
                />
              </div>
              {newProdPrice !== "" && newProdPrice >= 0 && (
                <div className="mt-1 text-caption tabular-nums text-label-2">
                  Preview: {rupiah(Number(newProdPrice))}
                </div>
              )}
            </div>

            <div>
              <label className={labelCls}>Kategori</label>
              <div className="flex h-11 items-center justify-between rounded-field bg-fill px-3.5 text-[16px] font-medium text-label sm:text-footnote">
                <span>Servis</span>
                <span className="text-caption text-label-2">Jasa servis stik / konsol</span>
              </div>
            </div>

            {newProdCategory === "SERVIS" && (
              <div>
                <label className={labelCls}>Barang stok (dipotong saat nota dicetak)</label>
                <StokRefSelect
                  value={newProdStokRef}
                  onChange={setNewProdStokRef}
                  categories={stokCats}
                  data={stokData}
                  className={inputCls}
                />
              </div>
            )}

            <div>
              <label className={labelCls}>Foto produk (maks. 2 MB)</label>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setNewProdImage(e.target.files?.[0] ?? null)}
                className="w-full text-caption text-label-2 file:mr-3 file:py-2 file:px-3.5 file:rounded-field file:border-0 file:text-caption file:font-semibold file:bg-fill file:text-label hover:file:brightness-95 cursor-pointer"
              />
            </div>
          </Card>

          <Button type="submit" variant="filled" size="lg" block loading={isUploading}>
            {isUploading ? "Mengunggah..." : "Simpan produk"}
          </Button>
        </form>
      </Sheet>

      {/* EDIT PRODUK SHEET (Super Admin only) */}
      <Sheet
        open={!!(openEditProduct && isSuperAdminOrOwner && selectedProductForEdit)}
        onClose={() => {
          setOpenEditProduct(false);
          setSelectedProductForEdit(null);
        }}
        title="Edit produk"
        subtitle="Ubah data produk atau hapus dari katalog"
        icon={<Pencil />}
        iconColor="gray"
        size="sm"
        variant="grouped"
        zClassName="z-[200]"
      >
        {selectedProductForEdit && (
          <form onSubmit={handleEditProductSubmit} className="space-y-3">
            <Card bodyClassName="space-y-3.5">
              <div>
                <label className={labelCls}>Nama barang</label>
                <input
                  type="text"
                  required
                  placeholder="Contoh: Kabel HDMI 2 Meter"
                  value={editProdName}
                  onChange={(e) => setEditProdName(e.target.value)}
                  className={inputCls}
                />
              </div>

              <div>
                <label className={labelCls}>Harga</label>
                <div className="relative">
                  <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-subhead text-label-3">Rp</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    required
                    placeholder="35.000"
                    value={editProdPrice === "" ? "" : formatRibuanInput(editProdPrice, { allowZero: true })}
                    onChange={(e) => {
                      const raw = e.target.value.replace(/\D/g, "");
                      setEditProdPrice(raw === "" ? "" : Number(raw));
                    }}
                    className={`${inputCls} pl-10 tabular-nums`}
                  />
                </div>
                {editProdPrice !== "" && editProdPrice >= 0 && (
                  <div className="mt-1 text-caption tabular-nums text-label-2">
                    Preview: {rupiah(Number(editProdPrice))}
                  </div>
                )}
              </div>

              <div>
                <PickerRow<"RENTAL" | "SERVIS">
                  title="Kategori"
                  value={editProdCategory === "RENTAL" ? "RENTAL" : "SERVIS"}
                  onChange={(v) => setEditProdCategory(v)}
                  options={[
                    ...(editProdCategory === "RENTAL" ? [{ key: "RENTAL" as const, label: "Rental", desc: "Lama — tidak tampil di kasir" }] : []),
                    { key: "SERVIS" as const, label: "Servis", desc: "Jasa servis stik / konsol" },
                  ]}
                  className="rounded-field bg-fill"
                />
              </div>

              {editProdCategory === "SERVIS" && (
                <div>
                  <label className={labelCls}>Barang stok (dipotong saat nota dicetak)</label>
                  <StokRefSelect
                    value={editProdStokRef}
                    onChange={setEditProdStokRef}
                    categories={stokCats}
                    data={stokData}
                    className={inputCls}
                  />
                </div>
              )}

              <div>
                <label className={labelCls}>Foto baru (opsional, maks. 2 MB)</label>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(e) => setEditProdImage(e.target.files?.[0] ?? null)}
                  className="w-full text-caption text-label-2 file:mr-3 file:py-2 file:px-3.5 file:rounded-field file:border-0 file:text-caption file:font-semibold file:bg-fill file:text-label hover:file:brightness-95 cursor-pointer"
                />
                {editProdImageUrl && !editProdImage && (
                  <div className="mt-2 text-caption text-label-2 flex items-center gap-1.5">
                    <span className="font-medium">Foto saat ini:</span>
                    <a
                      href={editProdImageUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="text-tint hover:underline truncate max-w-[200px]"
                    >
                      Lihat foto
                    </a>
                  </div>
                )}
              </div>
            </Card>

            <div className="space-y-2">
              <Button type="submit" variant="filled" size="lg" block loading={isUploading}>
                {isUploading ? "Mengunggah..." : "Simpan perubahan"}
              </Button>
              <Button
                variant="destructive"
                size="lg"
                block
                disabled={isUploading}
                onClick={() => handleDeleteProduct(selectedProductForEdit.id)}
              >
                Hapus produk
              </Button>
            </div>
          </form>
        )}
      </Sheet>

      {/* QRIS POPUP SHEET */}
      <Sheet
        open={showQrisModal}
        onClose={() => setShowQrisModal(false)}
        title="QRIS"
        subtitle="Scan kode QRIS di bawah ini untuk pembayaran transfer"
        size="sm"
        variant="grouped"
        zClassName="z-[250]"
        footer={
          <Button variant="filled" size="lg" block onClick={() => setShowQrisModal(false)}>
            Tutup
          </Button>
        }
      >
        <div className="w-full bg-white rounded-tile overflow-hidden ring-1 ring-edge shadow-card">
          <img src={qrisImg} alt="QRIS" className="w-full h-auto object-contain block" loading="lazy" decoding="async" />
        </div>
      </Sheet>

      <PosCheckoutSheet
        open={openCheckout}
        onClose={() => setOpenCheckout(false)}
        lines={cart.map((c) => ({
          id: c.id,
          name: c.name,
          price: c.price,
          quantity: c.quantity,
          category: c.category,
          platform: c.platform,
          subcategory: c.category === "JUALAN" ? getSubCategory(c) : undefined,
          kondisi: c.category === "JUALAN" ? kondisiProduk(c) : undefined,
          stokRef: c.stokRef || null,
        }))}
        subtotal={subtotal}
        discountPercent={discountPercent}
        discountAmount={discountAmount}
        total={total}
        metode={paymentMethod}
        setMetode={setPaymentMethod}
        kasirNama={adminName}
        categories={stokCats}
        data={stokData}
        dipesan={dipesan}
        psBonusBatches={psBonusBatches}
        bonusProducts={products.map((p) => ({
          id: p.id,
          name: p.name,
          stokRef: p.stokRef ?? null,
          kondisi: p.category === "JUALAN" ? kondisiProduk(p) : undefined,
          subcategory: p.category === "JUALAN" ? getSubCategory(p) : undefined,
        }))}
        onCompleted={() => {
          setCart([]);
          setOpenMobileCart(false);
        }}
        hitungDiskon={(items) => calculatePOSDiscount(items, promosConfig)}
      />

      <NotaDpSheet
        open={openDp}
        onClose={() => setOpenDp(false)}
        list={notaDp}
        tandaJadiList={notaTandaJadi}
        isOwner={isSuperAdminOrOwner}
        kasirNama={adminName}
        data={stokData}
        onBuatTandaJadi={() => setOpenTandaJadi(true)}
      />

      <NotaTandaJadiSheet
        open={openTandaJadi}
        onClose={() => setOpenTandaJadi(false)}
        kasirNama={adminName}
      />

      {/* Peringatan stok dipesan DP */}
      <Toast
        open={Boolean(toast)}
        message={toast}
        tone="warning"
        onClose={() => setToast("")}
        zClassName="z-[240]"
      />
    </>
  );
});

export default POSModal;
