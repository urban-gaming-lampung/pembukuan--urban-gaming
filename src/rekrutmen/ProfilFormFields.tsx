import React from "react";
import {
  FieldLabel,
  SelectField,
  TextAreaField,
  TextField,
} from "../ui";
import {
  KECAMATAN_BANDAR_LAMPUNG,
  profilFieldsForPosisi,
  type PosisiRekrutmen,
  type ProfilJawaban,
} from "../lib/rekrutmenTypes";

const BULAN_INDO = [
  { value: "01", label: "Januari" },
  { value: "02", label: "Februari" },
  { value: "03", label: "Maret" },
  { value: "04", label: "April" },
  { value: "05", label: "Mei" },
  { value: "06", label: "Juni" },
  { value: "07", label: "Juli" },
  { value: "08", label: "Agustus" },
  { value: "09", label: "September" },
  { value: "10", label: "Oktober" },
  { value: "11", label: "November" },
  { value: "12", label: "Desember" },
];

export interface ManualDobDraft {
  day: string;
  month: string;
  year: string;
}

export function splitYmdToManualDob(ymd?: string): ManualDobDraft {
  if (!ymd || !/^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    return { day: "", month: "", year: "" };
  }
  const [year, month, day] = ymd.split("-");
  return { day: String(Number(day)), month, year };
}

export function composeManualDobToYmd(draft: ManualDobDraft): string {
  const d = Number(draft.day);
  const m = Number(draft.month);
  const y = Number(draft.year);
  if (!draft.day || !draft.month || draft.year.length !== 4) return "";
  if (!Number.isInteger(d) || !Number.isInteger(m) || !Number.isInteger(y)) return "";
  if (y < 1960 || y > 2015 || m < 1 || m > 12 || d < 1 || d > 31) return "";
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** Validasi bersama profil biodata & kelayakan (dipakai ApplyPortal & ExamPortal). */
export function validateProfilFields(
  posisi: PosisiRekrutmen,
  profil: Partial<ProfilJawaban>,
  onlyKeys?: string[]
): string | null {
  const fields = profilFieldsForPosisi(posisi).filter((f) =>
    onlyKeys ? onlyKeys.includes(f.key) : true
  );

  for (const f of fields) {
    if (f.key === "kabupatenLain") {
      if (profil.domisili === "kabupaten_lain" || profil.domisili === "luar_lampung") {
        if (!String(profil.kabupatenLain || "").trim()) {
          return "Sebutkan nama Kabupaten / Kota tempat tinggal kamu ya.";
        }
      }
      continue;
    }

    if (!f.wajib) continue;
    const val = String((profil as Record<string, unknown>)[f.key] ?? "").trim();
    if (!val) {
      return `Bagian "${f.label}" wajib diisi dulu ya.`;
    }
    if (f.key === "tanggalLahir") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        return "Isi tanggal lahir (tanggal, bulan, dan tahun 4 angka) dengan benar ya.";
      }
      const [yr, mo, dy] = val.split("-").map(Number);
      const dt = new Date(Date.UTC(yr, mo - 1, dy));
      if (
        yr < 1960 ||
        yr > 2015 ||
        dt.getUTCFullYear() !== yr ||
        dt.getUTCMonth() !== mo - 1 ||
        dt.getUTCDate() !== dy
      ) {
        return "Tanggal lahir tidak valid sesuai kalender. Cek lagi ya.";
      }
    }
    if (f.key === "alamatLengkap" && val.length < 5) {
      return "Isi alamat lengkap tempat tinggal sekarang minimal nama jalan / gang & RT-RW ya.";
    }
  }
  return null;
}

/** Input tanggal lahir manual (Tanggal / Bulan / Tahun) agar cepat & nyaman di HP tanpa scroll kalender panjang. */
export const ManualDateOfBirthInput: React.FC<{
  label: string;
  hint?: string;
  required?: boolean;
  value: string;
  onChange: (nextYmd: string) => void;
  onBlurDob?: () => void;
}> = ({ label, hint, required, value, onChange, onBlurDob }) => {
  const [draft, setDraft] = React.useState<ManualDobDraft>(() => splitYmdToManualDob(value));

  React.useEffect(() => {
    if (!value) return;
    const composed = composeManualDobToYmd(draft);
    if (composed !== value) {
      setDraft(splitYmdToManualDob(value));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  const updateDraft = (patch: Partial<ManualDobDraft>) => {
    const next = { ...draft, ...patch };
    setDraft(next);
    onChange(composeManualDobToYmd(next));
  };

  return (
    <fieldset className="min-w-0 space-y-1.5">
      <FieldLabel required={required}>{label}</FieldLabel>
      <div className="grid grid-cols-[minmax(68px,0.8fr)_minmax(116px,1.35fr)_minmax(88px,1fr)] gap-2">
        <TextField
          name="dobDay"
          aria-label="Tanggal lahir"
          inputMode="numeric"
          autoComplete="bday-day"
          maxLength={2}
          placeholder="Tgl (01-31)"
          value={draft.day}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 2);
            updateDraft({ day: digits });
          }}
          onBlur={onBlurDob}
        />
        <SelectField
          name="dobMonth"
          aria-label="Bulan lahir"
          autoComplete="bday-month"
          value={draft.month}
          onChange={(e) => updateDraft({ month: e.target.value })}
          onBlur={onBlurDob}
        >
          <option value="">Bulan</option>
          {BULAN_INDO.map((b) => (
            <option key={b.value} value={b.value}>
              {b.label}
            </option>
          ))}
        </SelectField>
        <TextField
          name="dobYear"
          aria-label="Tahun lahir"
          inputMode="numeric"
          autoComplete="bday-year"
          maxLength={4}
          placeholder="Tahun (2001)"
          value={draft.year}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
            updateDraft({ year: digits });
          }}
          onBlur={onBlurDob}
        />
      </div>
      {hint && <p className="text-caption text-label-2">{hint}</p>}
    </fieldset>
  );
};

/**
 * Komponen form profil & kelayakan posisi bersama (SSOT).
 * Dipakai oleh ApplyPortal (?lamar) dan ExamPortal (?tes=TOKEN untuk jalur manual).
 */
export const ProfilFormFields: React.FC<{
  posisi: PosisiRekrutmen;
  profil: Partial<ProfilJawaban>;
  onChange: (updater: (prev: Partial<ProfilJawaban>) => Partial<ProfilJawaban>) => void;
  onFieldInteraction?: () => void;
  onDobBlur?: () => void;
  /** Opsional: batasi hanya menampilkan subset key tertentu (mis. untuk membagi step). */
  onlyKeys?: string[];
  /** Tampilkan textarea catatan tambahan di bagian bawah. */
  showCatatan?: boolean;
}> = ({
  posisi,
  profil,
  onChange,
  onFieldInteraction,
  onDobBlur,
  onlyKeys,
  showCatatan = true,
}) => {
  const fields = React.useMemo(
    () =>
      profilFieldsForPosisi(posisi).filter((f) =>
        onlyKeys ? onlyKeys.includes(f.key) : true
      ),
    [posisi, onlyKeys]
  );

  const setField = (key: string, val: string) => {
    onChange((prev) => {
      const next: Partial<ProfilJawaban> = { ...prev, [key]: val };
      if (key === "domisili") {
        if (val !== "kabupaten_lain" && val !== "luar_lampung") {
          next.kabupatenLain = "";
        }
        // Reset kecamatan bila berpindah antara dropdown Bandar Lampung <-> teks bebas luar kota
        if (prev.domisili !== val && (prev.domisili === "bandar_lampung" || val === "bandar_lampung")) {
          next.kecamatan = "";
        }
      }
      return next;
    });
    onFieldInteraction?.();
  };

  return (
    <div className="space-y-4">
      {fields.map((f) => {
        const val = String((profil as Record<string, unknown>)[f.key] ?? "");

        if (f.key === "kabupatenLain") {
          if (profil.domisili !== "kabupaten_lain" && profil.domisili !== "luar_lampung") {
            return null;
          }
          return (
            <TextField
              key={f.key}
              name={f.key}
              label={f.label}
              placeholder={f.placeholder}
              required
              value={val}
              onChange={(e) => setField(f.key, e.target.value)}
            />
          );
        }

        if (f.key === "tanggalLahir") {
          return (
            <ManualDateOfBirthInput
              key={f.key}
              label={f.label}
              hint={f.hint}
              required={f.wajib}
              value={val}
              onChange={(nextYmd) => setField("tanggalLahir", nextYmd)}
              onBlurDob={onDobBlur}
            />
          );
        }

        if (f.key === "kecamatan" && profil.domisili === "bandar_lampung") {
          const customLegacy = val && !KECAMATAN_BANDAR_LAMPUNG.includes(val);
          return (
            <SelectField
              key={f.key}
              name={f.key}
              label={f.label}
              hint="Pilih kecamatan sesuai alamat tinggal kamu di Kota Bandar Lampung."
              required={f.wajib}
              value={val}
              onChange={(e) => setField(f.key, e.target.value)}
            >
              <option value="">-- Pilih kecamatan di Bandar Lampung --</option>
              {customLegacy && <option value={val}>{val}</option>}
              {KECAMATAN_BANDAR_LAMPUNG.map((kec) => (
                <option key={kec} value={kec}>
                  {kec}
                </option>
              ))}
            </SelectField>
          );
        }

        if (f.key === "alamatLengkap") {
          return (
            <TextAreaField
              key={f.key}
              name={f.key}
              label={f.label}
              hint="Tulis nama jalan, gang, nomor rumah, dan RT/RW tempat tinggal sekarang."
              placeholder={f.placeholder}
              required={f.wajib}
              rows={2}
              value={val}
              onChange={(e) => setField(f.key, e.target.value)}
            />
          );
        }

        if (f.tipe === "select") {
          return (
            <SelectField
              key={f.key}
              name={f.key}
              label={f.label}
              hint={f.hint}
              required={f.wajib}
              value={val}
              onChange={(e) => setField(f.key, e.target.value)}
            >
              <option value="">-- Pilih jawaban --</option>
              {(f.opsi || []).map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </SelectField>
          );
        }

        return (
          <TextField
            key={f.key}
            name={f.key}
            label={f.label}
            hint={f.hint}
            required={f.wajib}
            placeholder={f.placeholder}
            value={val}
            onChange={(e) => setField(f.key, e.target.value)}
          />
        );
      })}

      {showCatatan && (
        <TextAreaField
          name="catatanTambahan"
          label="Catatan tambahan / pengalaman kerja singkat (opsional)"
          placeholder="Contoh: Pernah jaga konter HP 1 tahun, terbiasa pakai kasir HP, dan hobi main PS4/PS5."
          rows={3}
          value={profil.catatanTambahan || ""}
          onChange={(e) => setField("catatanTambahan", e.target.value)}
        />
      )}
    </div>
  );
};
