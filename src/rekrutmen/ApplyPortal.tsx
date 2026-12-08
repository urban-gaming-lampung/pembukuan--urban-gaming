import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  Briefcase,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileCheck2,
  FileText,
  Gamepad2,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
} from "lucide-react";
import {
  Button,
  Card,
  Eyebrow,
  FieldLabel,
  Footnote,
  IconBadge,
  Meter,
  Notice,
  Pill,
  Spinner,
  TextField,
  cx,
  notify,
  tile,
} from "../ui";
import {
  POSISI_LIST,
  POSISI_MAP,
  analisisNik,
  bersihkanNik,
  buildExamUrl,
  type PosisiRekrutmen,
  type ProfilJawaban,
} from "../lib/rekrutmenTypes";
import { rapikanWa, waValid } from "../lib/wa";
import {
  apiGetPublicVacancies,
  apiSubmitApplication,
  getClientDeviceInfo,
  getOrCreateDeviceBindHash,
  saveApplyResumeWa,
  type SubmitApplicationResponse,
} from "./examApi";
import {
  formatUkuranBytes,
  prosesDanKompresCv,
  type CompressedCvResult,
} from "./cvCompress";
import { ProfilFormFields, validateProfilFields } from "./ProfilFormFields";

type ApplyStage = "LOADING" | "CLOSED" | "ERROR" | "STEP_1" | "STEP_2" | "DONE";

const STEP_1_PROFIL_KEYS = ["tempatLahir", "tanggalLahir", "pendidikanTerakhir"];
const STEP_2_PROFIL_KEYS = [
  "domisili",
  "kabupatenLain",
  "kecamatan",
  "kelurahan",
  "alamatLengkap",
  "statusTinggal",
  "punyaKtp",
  "merokok",
  "kerja10Jam",
  "siapWeekendMalam",
  "punyaMotor",
  "punyaSimC",
  "pahamJalan",
  "siapBawaTv",
  "aktifMedsos",
  "pengalamanKamera",
  "publicSpeaking",
  "akunMedsos",
  "servisStik",
  "servisMesin",
  "pengalamanHen",
  "alatServis",
];

function isValidPosisi(raw?: string | null): raw is PosisiRekrutmen {
  return raw === "jaga_antar" || raw === "jaga_live" || raw === "jaga_servis";
}

function buildLocalOrProdExamHref(token: string): string {
  if (typeof window !== "undefined") {
    const base = `${window.location.origin}${window.location.pathname}`;
    return `${base}?tes=${encodeURIComponent(token)}`;
  }
  return buildExamUrl(token, true);
}

export default function ApplyPortal({ initialPosisi }: { initialPosisi?: string | null }) {
  const deviceBindHash = useMemo(() => getOrCreateDeviceBindHash(), []);
  const deviceInfo = useMemo(() => getClientDeviceInfo(), []);
  const cvInputId = useId();
  const cvInputRef = useRef<HTMLInputElement | null>(null);

  const [stage, setStage] = useState<ApplyStage>("LOADING");
  const [loadError, setLoadError] = useState("");
  const [openPositions, setOpenPositions] = useState<PosisiRekrutmen[]>([]);
  const [closedRequestedPosisi, setClosedRequestedPosisi] = useState<PosisiRekrutmen | null>(null);

  // Form state
  const [posisi, setPosisi] = useState<PosisiRekrutmen>("jaga_antar");
  const [nama, setNama] = useState("");
  const [wa, setWa] = useState("");
  const [nik, setNik] = useState("");
  const [profil, setProfil] = useState<Partial<ProfilJawaban>>({});

  // Field validation feedback (hanya muncul setelah interaksi/blur atau saat submit)
  const [touched, setTouched] = useState<{ nama?: boolean; wa?: boolean; nik?: boolean; dob?: boolean }>({});
  const [step1Error, setStep1Error] = useState("");
  const [step2Error, setStep2Error] = useState("");

  // CV state
  const [cv, setCv] = useState<CompressedCvResult | null>(null);
  const [processingCv, setProcessingCv] = useState(false);
  const [cvError, setCvError] = useState("");

  // Submit & result
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<SubmitApplicationResponse | null>(null);

  const loadVacancies = useCallback(async () => {
    setStage("LOADING");
    setLoadError("");
    setClosedRequestedPosisi(null);
    try {
      const res = await apiGetPublicVacancies();
      const opened = Array.isArray(res.posisiDibuka) ? res.posisiDibuka : [];
      setOpenPositions(opened);

      if (!res.pendaftaranAktif || opened.length === 0) {
        setStage("CLOSED");
        return;
      }

      if (isValidPosisi(initialPosisi)) {
        if (opened.includes(initialPosisi)) {
          setPosisi(initialPosisi);
        } else {
          setClosedRequestedPosisi(initialPosisi);
          setPosisi(opened[0]);
        }
      } else {
        setPosisi(opened[0]);
      }

      setStage("STEP_1");
    } catch (err: any) {
      setLoadError(err?.message || "Tidak dapat memuat halaman pendaftaran. Cek koneksi internet kamu.");
      setStage("ERROR");
    }
  }, [initialPosisi]);

  useEffect(() => {
    loadVacancies();
  }, [loadVacancies]);

  // Validasi NIK (struktur 16 digit + peringatan lunak cross-check TTL manual)
  const nikAnalisis = useMemo(
    () => (nik.length > 0 ? analisisNik(nik, profil.tanggalLahir) : null),
    [nik, profil.tanggalLahir]
  );

  const namaErr = touched.nama && nama.trim().length < 2 ? "Masukkan nama lengkap minimal 2 huruf sesuai e-KTP." : "";
  const waErr = touched.wa && !waValid(wa) ? "Nomor HP / WhatsApp belum valid (contoh: 0812xxxxxxxx)." : "";
  const nikErr =
    touched.nik && nik.length > 0 && nikAnalisis && !nikAnalisis.validFormat
      ? nikAnalisis.error || "NIK wajib tepat 16 angka sesuai e-KTP / KK."
      : touched.nik && nik.length === 0
      ? "NIK wajib diisi (16 angka sesuai e-KTP / KK)."
      : "";

  const softNikDobWarning =
    Boolean(nikAnalisis?.validFormat) &&
    Boolean(profil.tanggalLahir) &&
    nikAnalisis?.dobMatchesNik === false;

  const handleCopyCurrentUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify("Link pendaftaran disalin. Buka di Google Chrome atau Safari ya.", "positive");
    } catch {
      notify("Salin link dari bilah alamat browser, lalu buka di Chrome atau Safari.", "info");
    }
  };

  const handleNextStep1 = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched({ nama: true, wa: true, nik: true, dob: true });
    setStep1Error("");

    const cleanNama = nama.trim();
    const cleanWa = rapikanWa(wa);
    const cleanNik = bersihkanNik(nik);

    if (cleanNama.length < 2) {
      setStep1Error("Isi nama lengkap sesuai e-KTP dulu ya.");
      return;
    }
    if (!waValid(cleanWa)) {
      setStep1Error("Nomor HP / WhatsApp belum valid (gunakan format 08xx).");
      return;
    }
    const cekNik = analisisNik(cleanNik, profil.tanggalLahir);
    if (!cekNik.validFormat) {
      setStep1Error(cekNik.error || "NIK belum valid. Periksa kembali 16 angka NIK kamu.");
      return;
    }
    const errProfil1 = validateProfilFields(posisi, profil, STEP_1_PROFIL_KEYS);
    if (errProfil1) {
      setStep1Error(errProfil1);
      return;
    }

    setWa(cleanWa);
    setNik(cleanNik);
    setStage("STEP_2");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleSelectCvFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset value supaya memilih file yang sama lagi tetap memicu onChange
    e.target.value = "";
    if (!file) return;

    setCvError("");
    setStep2Error("");
    setProcessingCv(true);
    try {
      const compressed = await prosesDanKompresCv(file);
      setCv(compressed);
      if (compressed.isImage && compressed.originalBytes > compressed.compressedBytes) {
        notify(
          `CV siap diunggah (${formatUkuranBytes(compressed.originalBytes)} → ${formatUkuranBytes(compressed.compressedBytes)}).`,
          "positive"
        );
      } else {
        notify(`CV siap diunggah (${formatUkuranBytes(compressed.compressedBytes)}).`, "positive");
      }
    } catch (err: any) {
      setCv(null);
      setCvError(err?.message || "File CV tidak bisa diproses.");
    } finally {
      setProcessingCv(false);
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setStep2Error("");

    const errProfil2 = validateProfilFields(posisi, profil, STEP_2_PROFIL_KEYS);
    if (errProfil2) {
      setStep2Error(errProfil2);
      return;
    }
    if (!cv) {
      setStep2Error("Unggah file CV kamu dulu ya (format gambar JPG/PNG atau PDF maks 1 MB).");
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiSubmitApplication({
        nama: nama.trim(),
        wa: rapikanWa(wa),
        nik: bersihkanNik(nik),
        posisi,
        profil,
        cv: {
          dataUrl: cv.dataUrl,
          fileName: cv.fileName,
        },
        deviceInfo,
        deviceBindHash,
      });

      setResult(res);
      setStage("DONE");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (err: any) {
      setStep2Error(err?.message || "Gagal mengirim lamaran. Coba lagi sebentar.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleStartExamNow = (token: string, waLast4: string) => {
    saveApplyResumeWa(token, waLast4);
    window.location.href = buildLocalOrProdExamHref(token);
  };

  const containerCls =
    "min-h-[100dvh] apple-canvas text-label flex flex-col items-center px-4 py-6 sm:py-10 pb-[max(28px,env(safe-area-inset-bottom))]";

  // 1. LOADING
  if (stage === "LOADING") {
    return (
      <div className={cx(containerCls, "justify-center")}>
        <Card className="w-full max-w-[560px] py-10 text-center">
          <div className="flex flex-col items-center gap-3">
            <Spinner size="lg" />
            <p className="text-headline text-label">Memuat formulir lamaran...</p>
            <p className="text-footnote text-label-2">Menyambungkan ke portal rekrutmen URBAN Gaming Lampung.</p>
          </div>
        </Card>
      </div>
    );
  }

  // 2. ERROR
  if (stage === "ERROR") {
    return (
      <div className={cx(containerCls, "justify-center")}>
        <div className="w-full max-w-[560px] space-y-4">
          <Card variant="hero" accent="red">
            <div className="flex flex-col items-center text-center py-3">
              <IconBadge color="red" variant="tinted" className="h-14 w-14 rounded-card [&>svg]:h-7 [&>svg]:w-7 mb-4">
                <Lock />
              </IconBadge>
              <h1 className="text-title2 font-bold text-label">Halaman tidak bisa dimuat</h1>
              <p className="mt-2 text-subhead text-label-2 leading-relaxed">{loadError}</p>
              <div className="mt-5 w-full">
                <Button variant="filled" size="lg" block icon={<RefreshCw />} onClick={loadVacancies}>
                  Coba Muat Ulang
                </Button>
              </div>
            </div>
          </Card>
          <Footnote className="text-center">URBAN Gaming Lampung · Portal Rekrutmen Calon Karyawan</Footnote>
        </div>
      </div>
    );
  }

  // 3. LOWONGAN DITUTUP
  if (stage === "CLOSED") {
    return (
      <div className={cx(containerCls, "justify-center")}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in zoom-in-95 duration-300">
          <Card variant="hero" accent="indigo">
            <div className="flex flex-col items-center text-center py-4">
              <IconBadge color="indigo" variant="tinted" className="h-14 w-14 rounded-card [&>svg]:h-7 [&>svg]:w-7 mb-4">
                <Briefcase />
              </IconBadge>
              <Eyebrow>URBAN Gaming Lampung</Eyebrow>
              <h1 className="mt-1 text-title2 font-bold text-label">Lowongan sedang ditutup</h1>
              <p className="mt-2 text-subhead text-label-2 leading-relaxed">
                Terima kasih atas minat kamu bergabung bersama URBAN Gaming Lampung. Saat ini pendaftaran calon karyawan sedang ditutup sementara. Pantau terus info pembukaan berikutnya ya.
              </p>
            </div>
          </Card>
          <Footnote className="text-center">
            URBAN Gaming Lampung · Jl. Purnawirawan Raya No.114, Gn. Terang, Bandar Lampung
          </Footnote>
        </div>
      </div>
    );
  }

  // 4. STEP 1: POSISI & DATA DIRI (NAMA, WA, NIK, TTL MANUAL, PENDIDIKAN)
  if (stage === "STEP_1") {
    const pos = POSISI_MAP[posisi];
    const singlePosition = openPositions.length === 1;

    return (
      <div className={containerCls}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <Card variant="hero" accent="blue">
            <div className="flex items-center gap-3.5">
              <IconBadge color="blue" variant="solid" className="h-12 w-12 rounded-tile [&>svg]:h-6 [&>svg]:w-6">
                <Gamepad2 />
              </IconBadge>
              <div className="min-w-0 flex-1">
                <Eyebrow>URBAN Gaming Lampung</Eyebrow>
                <h1 className="text-title2 font-bold text-label leading-tight">Pendaftaran Karyawan</h1>
              </div>
              <Pill color="blue">1 / 2</Pill>
            </div>
            <p className="mt-3 text-footnote text-label-2 leading-relaxed">
              Isi biodata lengkap dan unggah CV kamu. Bila lolos seleksi administrasi awal, kamu bisa langsung lanjut ke ujian seleksi online.
            </p>
            <div className="mt-3">
              <Meter size="sm" fraction={0.5} color="rgb(var(--ui-tint))" label="Langkah 1 dari 2" />
            </div>
          </Card>

          {deviceInfo.isInAppBrowser && (
            <Notice tone="warning">
              <div className="space-y-2">
                <p className="font-semibold text-label">Disarankan buka di Google Chrome atau Safari</p>
                <p className="text-caption text-label-2 leading-relaxed">
                  Browser bawaan WhatsApp / Facebook kadang terkendala saat unggah CV atau buka kamera selfie ujian. Salin link ini lalu buka di Chrome / Safari.
                </p>
                <Button type="button" variant="gray" size="sm" icon={<Copy />} onClick={handleCopyCurrentUrl}>
                  Salin Link Pendaftaran
                </Button>
              </div>
            </Notice>
          )}

          {closedRequestedPosisi && (
            <Notice tone="info">
              Posisi <b>{POSISI_MAP[closedRequestedPosisi].label}</b> sedang ditutup. Berikut posisi yang masih terbuka saat ini.
            </Notice>
          )}

          <form onSubmit={handleNextStep1} className="space-y-4" noValidate>
            {/* Pilihan Posisi */}
            <Card title={singlePosition ? "Posisi yang dibuka" : "Pilih posisi yang dilamar"} icon={<Briefcase />} iconColor="indigo">
              {singlePosition ? (
                <div className={cx(tile, "p-3.5 space-y-1.5")}>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-headline text-label">{pos.label}</span>
                    <Pill tone="positive" icon={<Check />}>
                      Dibuka
                    </Pill>
                  </div>
                  <p className="text-footnote text-label-2 leading-relaxed">{pos.deskripsi}</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {POSISI_LIST.filter((p) => openPositions.includes(p.key)).map((p) => {
                    const active = posisi === p.key;
                    return (
                      <button
                        key={p.key}
                        type="button"
                        onClick={() => {
                          setPosisi(p.key);
                          setStep1Error("");
                        }}
                        className={cx(
                          "w-full rounded-tile p-3.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-tint",
                          active
                            ? "bg-tint/[0.13] dark:bg-tint/[0.22] ring-2 ring-tint"
                            : "apple-tile ring-1 ring-edge hover:bg-fill/70"
                        )}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-subhead font-semibold text-label">{p.label}</span>
                          {active && <Pill color="blue">Dipilih</Pill>}
                        </div>
                        <p className="mt-1 text-caption text-label-2 leading-snug">{p.deskripsi}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Biodata & Identitas */}
            <Card title="Identitas & TTL" subtitle="Isi sesuai e-KTP / Kartu Keluarga" icon={<UserCheck />} iconColor="blue">
              <div className="space-y-4">
                <TextField
                  name="nama"
                  label="Nama lengkap (sesuai e-KTP)"
                  autoComplete="name"
                  enterKeyHint="next"
                  placeholder="Contoh: Dimas Pratama"
                  required
                  value={nama}
                  error={namaErr}
                  onChange={(e) => {
                    setNama(e.target.value);
                    setStep1Error("");
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, nama: true }))}
                />

                <TextField
                  name="wa"
                  label="Nomor HP / WhatsApp aktif"
                  hint="Dipakai untuk konfirmasi hasil & undangan interview."
                  inputMode="tel"
                  autoComplete="tel"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  enterKeyHint="next"
                  placeholder="08xxxxxxxxxx"
                  required
                  value={wa}
                  error={waErr}
                  onChange={(e) => {
                    setWa(e.target.value);
                    setStep1Error("");
                  }}
                  onBlur={() => {
                    setTouched((t) => ({ ...t, wa: true }));
                    if (wa.trim()) setWa(rapikanWa(wa));
                  }}
                />

                <TextField
                  name="nik"
                  label="Nomor Induk Kependudukan (NIK 16 digit)"
                  hint={
                    nikAnalisis?.validFormat
                      ? `Format NIK valid (16 angka) · Data hanya dilihat Owner untuk verifikasi pelamar.`
                      : "Wajib 16 angka sesuai e-KTP / KK. Data tersimpan aman dan tidak dipublikasikan."
                  }
                  inputMode="numeric"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  maxLength={16}
                  enterKeyHint="next"
                  placeholder="16 angka NIK"
                  required
                  value={nik}
                  error={nikErr}
                  onChange={(e) => {
                    setNik(bersihkanNik(e.target.value));
                    setStep1Error("");
                  }}
                  onBlur={() => setTouched((t) => ({ ...t, nik: true }))}
                />

                <ProfilFormFields
                  posisi={posisi}
                  profil={profil}
                  onChange={setProfil}
                  onFieldInteraction={() => setStep1Error("")}
                  onDobBlur={() => setTouched((t) => ({ ...t, dob: true }))}
                  onlyKeys={STEP_1_PROFIL_KEYS}
                  showCatatan={false}
                />

                {softNikDobWarning && (
                  <Notice tone="warning">
                    Tanggal lahir yang kamu isi berbeda dengan kode tanggal di dalam NIK. Pastikan tidak ada salah ketik; jika di e-KTP asli kamu memang berbeda, kamu tetap bisa lanjut.
                  </Notice>
                )}
              </div>

              {step1Error && (
                <Notice tone="negative" className="mt-4">
                  {step1Error}
                </Notice>
              )}

              <div className="mt-5">
                <Button type="submit" variant="filled" size="lg" block icon={<ArrowRight />}>
                  Lanjut ke Alamat & Upload CV
                </Button>
              </div>
            </Card>
          </form>

          <Footnote className="text-center">
            URBAN Gaming Lampung · Jl. Purnawirawan Raya No.114, Gn. Terang, Bandar Lampung
          </Footnote>
        </div>
      </div>
    );
  }

  // 5. STEP 2: ALAMAT DETAIL, KELAYAKAN & UPLOAD CV
  if (stage === "STEP_2") {
    const pos = POSISI_MAP[posisi];

    return (
      <div className={containerCls}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <div className="flex items-center justify-between gap-2 px-1">
            <div>
              <Eyebrow>Langkah 2 dari 2</Eyebrow>
              <h1 className="text-title2 font-bold text-label mt-0.5">Alamat, Kelayakan & CV</h1>
            </div>
            <Pill color="indigo">{pos.pendek}</Pill>
          </div>
          <div className="px-1">
            <Meter size="sm" fraction={1} color="rgb(var(--ui-tint))" label="Langkah 2 dari 2" />
          </div>

          <Notice tone="info">
            Isi alamat tinggal sekarang secara lengkap dan jawab sejujurnya sesuai kondisimu saat ini.
          </Notice>

          <form onSubmit={handleSubmitApplication} className="space-y-4" noValidate>
            <Card title="Alamat & data kelayakan" icon={<UserCheck />} iconColor="blue">
              <ProfilFormFields
                posisi={posisi}
                profil={profil}
                onChange={setProfil}
                onFieldInteraction={() => setStep2Error("")}
                onlyKeys={STEP_2_PROFIL_KEYS}
                showCatatan={true}
              />
            </Card>

            {/* Kartu Upload CV Hemat Server */}
            <Card
              title="Upload CV terbaru"
              subtitle="JPG/PNG kompres otomatis · PDF ≤1 MB"
              icon={<FileText />}
              iconColor="teal"
            >
              <input
                ref={cvInputRef}
                id={cvInputId}
                name="cv"
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf,.pdf,.jpg,.jpeg,.png,.webp"
                className="sr-only"
                onChange={handleSelectCvFile}
              />

              {cv ? (
                <div className="space-y-3">
                  <div className={cx(tile, "p-3.5 flex items-center gap-3")}>
                    {cv.isImage ? (
                      <div className="h-16 w-14 shrink-0 overflow-hidden rounded-control bg-surface ring-1 ring-edge">
                        <img src={cv.dataUrl} alt="Pratinjau CV" className="h-full w-full object-cover" />
                      </div>
                    ) : (
                      <IconBadge color="teal" variant="tinted" className="h-12 w-12 rounded-tile [&>svg]:h-6 [&>svg]:w-6">
                        <FileCheck2 />
                      </IconBadge>
                    )}

                    <div className="min-w-0 flex-1">
                      <p className="truncate text-subhead font-semibold text-label">{cv.fileName}</p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <Pill tone="positive" icon={<Check />}>
                          {formatUkuranBytes(cv.compressedBytes)}
                        </Pill>
                        {cv.isImage && cv.originalBytes > cv.compressedBytes && (
                          <span className="text-caption text-label-2 tabular-nums">
                            Dikompres dari {formatUkuranBytes(cv.originalBytes)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="gray"
                      size="sm"
                      icon={<Upload />}
                      loading={processingCv}
                      onClick={() => cvInputRef.current?.click()}
                    >
                      Ganti File CV
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      size="sm"
                      icon={<Trash2 />}
                      onClick={() => {
                        setCv(null);
                        setCvError("");
                      }}
                    >
                      Hapus
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className={cx(tile, "p-5 text-center space-y-2")}>
                    <IconBadge color="teal" variant="tinted" className="mx-auto h-12 w-12 rounded-full [&>svg]:h-6 [&>svg]:w-6">
                      <Upload />
                    </IconBadge>
                    <p className="text-subhead font-semibold text-label">Pilih file CV dari HP kamu</p>
                    <p className="text-caption text-label-2 leading-relaxed">
                      Bisa berupa gambar CV (JPG / PNG / screenshot Canva) atau PDF maksimal 1 MB.
                    </p>
                  </div>

                  <FieldLabel htmlFor={cvInputId} className="sr-only">
                    Unggah file CV
                  </FieldLabel>
                  <Button
                    type="button"
                    variant="gray"
                    size="lg"
                    block
                    icon={<Upload />}
                    loading={processingCv}
                    onClick={() => cvInputRef.current?.click()}
                  >
                    {processingCv ? "Mengompres CV..." : "Pilih File CV (Gambar / PDF)"}
                  </Button>
                </div>
              )}

              {cvError && (
                <Notice tone="negative" className="mt-3">
                  {cvError}
                </Notice>
              )}
            </Card>

            <Card>
              {step2Error && (
                <Notice tone="negative" className="mb-4">
                  {step2Error}
                </Notice>
              )}

              <div className="flex gap-2.5">
                <Button
                  type="button"
                  variant="gray"
                  size="lg"
                  disabled={submitting}
                  onClick={() => {
                    setStage("STEP_1");
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  Kembali
                </Button>
                <Button
                  type="submit"
                  variant="filled"
                  size="lg"
                  block
                  loading={submitting}
                  disabled={processingCv}
                >
                  Kirim Lamaran
                </Button>
              </div>
            </Card>
          </form>

          <Footnote className="text-center">
            Data pribadi & CV kamu dijaga kerahasiaannya dan hanya dipakai untuk proses seleksi URBAN Gaming Lampung.
          </Footnote>
        </div>
      </div>
    );
  }

  // 6. DONE (HASIL TAHAP 1: LOLOS LANGSUNG UJIAN / RESUME / TUNGGU REVIEW / BELUM LOLOS)
  if (stage === "DONE" && result) {
    if (result.stage === "READY_EXAM" || result.stage === "RESUME_INVITE") {
      const isResume = result.stage === "RESUME_INVITE";
      const batas = new Date(result.expiresAt).toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Asia/Jakarta",
      });
      const examLinkToCopy = buildExamUrl(result.token, true);

      return (
        <div className={cx(containerCls, "justify-center")}>
          <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
            <Card variant="hero" accent="green">
              <div className="flex flex-col items-center text-center py-2">
                <IconBadge color="green" variant="tinted" className="h-14 w-14 rounded-card [&>svg]:h-7 [&>svg]:w-7 mb-3">
                  <CheckCircle2 />
                </IconBadge>
                <Pill tone="positive" icon={<ShieldCheck />}>
                  {isResume ? "Ujian Sudah Siap Dilanjutkan" : "Lolos Tahap 1 Administrasi"}
                </Pill>
                <h1 className="mt-3 text-title2 font-bold text-label">
                  {isResume ? `Halo lagi, ${result.nama}!` : `Selamat, ${result.nama}!`}
                </h1>
                <p className="mt-2 text-subhead text-label-2 leading-relaxed">
                  {isResume
                    ? "Data pendaftaran kamu sudah tercatat dan link ujian online kamu masih aktif. Kamu bisa langsung melanjutkan ke ujian seleksi sekarang."
                    : `Biodata dan CV kamu untuk posisi ${result.posisiLabel} lolos seleksi administrasi awal. Tahap berikutnya adalah mengerjakan ujian seleksi online (±20–25 menit).`}
                </p>
              </div>

              <div className={cx(tile, "mt-4 p-3.5 space-y-2")}>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Posisi</span>
                  <span className="text-subhead font-semibold text-label text-right">{result.posisiLabel}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Kode ujian</span>
                  <span className="font-mono text-subhead font-bold text-label">{result.token}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-caption text-label-2">Batas mulai ujian</span>
                  <span className="text-caption font-semibold tabular-nums text-label">{batas} WIB</span>
                </div>
              </div>

              <Notice tone="info" className="mt-4">
                <div className="space-y-1 text-caption leading-relaxed">
                  <p className="font-semibold text-label">Tips sebelum mulai ujian:</p>
                  <p>
                    Siapkan waktu fokus ±20–25 menit di tempat dengan sinyal stabil, aktifkan mode <b>Jangan Ganggu (DND)</b>{result.wajibSelfie ? ", dan siapkan kamera depan untuk 1 foto selfie verifikasi" : ""}.
                  </p>
                </div>
              </Notice>

              <div className="mt-4 space-y-2.5">
                <Button
                  type="button"
                  variant="filled"
                  size="lg"
                  block
                  icon={<ArrowRight />}
                  onClick={() => handleStartExamNow(result.token, result.waLast4)}
                >
                  Mulai Ujian Seleksi Sekarang
                </Button>
                <Button
                  type="button"
                  variant="gray"
                  size="md"
                  block
                  icon={<Copy />}
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(examLinkToCopy);
                      notify("Link ujian disalin. Simpan baik-baik dan kerjakan sebelum batas waktu ya.", "positive");
                    } catch {
                      notify(`Simpan kode ujian kamu: ${result.token}`, "info");
                    }
                  }}
                >
                  Salin Link Ujian (Kerjakan Nanti)
                </Button>
              </div>
            </Card>

            <Footnote className="text-center">
              Kalau belum sempat mengerjakan sekarang, kamu bisa menyalin link ujian di atas atau membuka ulang link pendaftaran sebelum {batas} WIB.
            </Footnote>
          </div>
        </div>
      );
    }

    const isWaitingReview = result.stage === "SCREENING_PASSED";
    const pesanHasil =
      "message" in result
        ? result.message
        : "Terima kasih, data lamaran kamu sudah kami terima.";
    return (
      <div className={cx(containerCls, "justify-center")}>
        <div className="w-full max-w-[560px] space-y-4 animate-in fade-in slide-in-from-bottom-3 duration-300">
          <Card variant="hero" accent={isWaitingReview ? "blue" : "indigo"}>
            <div className="flex flex-col items-center text-center py-3">
              <IconBadge
                color={isWaitingReview ? "blue" : "indigo"}
                variant="tinted"
                className="h-14 w-14 rounded-card [&>svg]:h-7 [&>svg]:w-7 mb-4"
              >
                {isWaitingReview ? <Clock /> : <CheckCircle2 />}
              </IconBadge>
              <Pill tone={isWaitingReview ? "tint" : "neutral"}>
                {isWaitingReview ? "Lamaran Diterima" : "Data Lamaran Tercatat"}
              </Pill>
              <h1 className="mt-3 text-title2 font-bold text-label">Terima kasih, {result.nama}</h1>
              <p className="mt-2 text-subhead text-label-2 leading-relaxed">{pesanHasil}</p>
            </div>
          </Card>

          <Footnote className="text-center">
            URBAN Gaming Lampung · Jl. Purnawirawan Raya No.114, Gn. Terang, Bandar Lampung
          </Footnote>
        </div>
      </div>
    );
  }

  return null;
}
