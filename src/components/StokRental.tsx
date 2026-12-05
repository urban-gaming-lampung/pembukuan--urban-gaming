import React, { useMemo, useState } from "react";
import { Activity, AlertCircle, CheckCircle, Plus, Wrench, EyeOff } from "lucide-react";
import useStokData from "../hooks/useStokData";
import { auth } from "../lib/firebase";
import { buildStokRows, fmtWaktu, parseLastEdit, useMinStok, StokRow, kunciStok } from "../lib/stokJualan";
import {
  barisPerangkat, kategoriBarangRental, labelKategoriRental, GrupPerangkat, LABEL_GRUP, isKategoriMonitoring, isKategoriDihapus, isKategoriJajanan,
} from "../lib/stokRental";
import { Button, Card, DataTable, EmptyState, Eyebrow, InspectorIsi, notify, Pill, PickerRow, Sheet, TextField, useDesktopMac, type KolomData } from "../ui";
import { KartuStok, StatusChip, StepperStok, StripStok, DOT_STATUS } from "./common/StokUI";

/** Buka Monitoring › Kondisi alat (didengar useAppController). */
export const EVENT_BUKA_KONDISI = "urban:buka-kondisi";
const bukaKondisi = () => window.dispatchEvent(new CustomEvent(EVENT_BUKA_KONDISI));

/**
 * STOK RENTAL — gaya UI sama dengan Stok Jualan.
 * - Perangkat (konsol, stik, TV, playbox) dihitung otomatis dari Monitoring → hanya dibaca.
 * - Barang habis pakai (jajanan / kategori lain) diubah langsung dan tersimpan otomatis.
 */
const GRUP_URUT: GrupPerangkat[] = ["KONSOL", "STIK", "PERANGKAT"];
const SATUAN: Record<GrupPerangkat, string> = { KONSOL: "unit", STIK: "pcs", PERANGKAT: "unit" };

const StokRental: React.FC<{ isOwner?: boolean; tampilJajanan: boolean }> = ({ isOwner, tampilJajanan }) => {
  const { stokState, masterCategories, updateStok, addStokItem } = useStokData();
  const minMap = useMinStok();
  const [tambahOpen, setTambahOpen] = useState(false);

  const master = Array.isArray(masterCategories?.rental) ? masterCategories.rental : [];
  const dataRental = (stokState?.rental || {}) as Record<string, Record<string, any>>;

  const perangkat = useMemo(() => barisPerangkat(master, dataRental, parseLastEdit), [master, dataRental]);
  const kategoriBarang = useMemo(() => kategoriBarangRental(master, tampilJajanan), [master, tampilJajanan]);
  const barang = useMemo(() => buildStokRows(kategoriBarang, dataRental, minMap), [kategoriBarang, dataRental, minMap]);
  const jajananDisembunyikan = !tampilJajanan && master.some((c) => isKategoriJajanan(c.kategori));

  const totalBagus = perangkat.reduce((s, p) => s + p.bagus, 0);
  const totalRusak = perangkat.reduce((s, p) => s + p.rusak, 0);
  const habis = barang.filter((r) => r.status === "habis").length;
  const menipis = barang.filter((r) => r.status === "menipis").length;

  const ubah = (r: StokRow, n: number) => updateStok("rental", r.kategori, r.item, Math.max(0, n), auth.currentUser?.email || "Admin");

  const mac = useDesktopMac();
  type BarisPerangkat = (typeof perangkat)[number];
  const grupList = GRUP_URUT.map((g) => ({ grup: g, rows: perangkat.filter((p) => p.grup === g) })).filter((g) => g.rows.length);

  const kolomPerangkat: KolomData<BarisPerangkat>[] = [
    {
      key: "label",
      label: "Perangkat",
      sort: (p) => p.label,
      render: (p) => (
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${p.rusak ? "bg-negative" : "bg-positive"}`} aria-hidden />
          <span className="truncate font-medium">{p.label}</span>
        </span>
      ),
    },
    { key: "total", label: "Total", width: "72px", align: "right", sort: (p) => p.bagus + p.rusak, render: (p) => p.bagus + p.rusak },
    { key: "bagus", label: "Bagus", width: "72px", align: "right", sort: (p) => p.bagus, render: (p) => <span className="text-positive">{p.bagus}</span> },
    { key: "rusak", label: "Rusak", width: "72px", align: "right", sort: (p) => p.rusak, render: (p) => <span className={p.rusak ? "font-semibold text-negative" : "text-label-3"}>{p.rusak}</span> },
    { key: "waktu", label: "Diperbarui", width: "128px", sort: (p) => p.lastTs || 0, render: (p) => <span className="text-label-2">{fmtWaktu(p.lastTs)}</span> },
  ];
  const kolomBarang: KolomData<StokRow>[] = [
    {
      key: "item",
      label: "Barang",
      sort: (r) => r.item,
      render: (r) => (
        <span className="flex min-w-0 items-center gap-2">
          <span className={`h-2 w-2 shrink-0 rounded-full ${DOT_STATUS[r.status]}`} aria-hidden />
          <span className="truncate font-medium">{r.item}</span>
        </span>
      ),
    },
    { key: "status", label: "Status", width: "112px", render: (r) => (r.status === "aman" ? <span className="text-label-2">Aman</span> : <StatusChip status={r.status} kurang={r.kurang} />) },
    {
      key: "waktu",
      label: "Diperbarui",
      width: "176px",
      sort: (r) => r.lastTs || 0,
      render: (r) => <span className="text-label-2">{fmtWaktu(r.lastTs)}{r.lastBy ? ` · ${String(r.lastBy).split("@")[0]}` : ""}</span>,
    },
    {
      key: "jumlah",
      label: "Jumlah",
      width: "128px",
      align: "right",
      sort: (r) => r.jumlah,
      render: (r) => (
        <span className="inline-flex justify-end">
          <StepperStok value={r.jumlah} nama={r.item} onStep={(n) => ubah(r, r.jumlah + n)} onSet={(n) => ubah(r, n)} />
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-4 desk:space-y-3">
      {/* Ringkasan — satu baris */}
      <StripStok
        items={[
          { key: "siap", title: "Siap disewa", value: totalBagus, sub: "perangkat kondisi bagus", cls: "text-positive", icon: <CheckCircle /> },
          { key: "rusak", title: "Rusak", value: totalRusak, sub: totalRusak ? "perlu servis" : "semua perangkat baik", cls: totalRusak ? "text-negative" : "text-label", icon: <Wrench /> },
          ...(barang.length > 0
            ? [
                { key: "habis", title: "Habis", value: habis, sub: "harus beli", cls: "text-negative", icon: <AlertCircle /> },
                { key: "menipis", title: "Menipis", value: menipis, sub: "di bawah minimum", cls: "text-warning", icon: <AlertCircle /> },
              ]
            : []),
        ]}
      />

      {mac ? (
        <>
          {grupList.length > 0 && (
            <section className="space-y-2">
              <div className="flex items-center gap-2">
                <Eyebrow>Perangkat rental</Eyebrow>
                <Pill tone="positive" icon={<Activity />}>Otomatis dari Monitoring</Pill>
                <Button variant="gray" size="sm" className="ml-auto" onClick={bukaKondisi}>Buka Kondisi alat</Button>
              </div>
              <DataTable<BarisPerangkat>
                ariaLabel="Perangkat rental"
                columns={kolomPerangkat}
                groups={grupList.map((g) => ({
                  key: g.grup,
                  title: LABEL_GRUP[g.grup],
                  right: `${g.rows.reduce((s, r) => s + r.bagus + r.rusak, 0)} ${SATUAN[g.grup]}`,
                  rows: g.rows,
                }))}
                rowKey={(p) => p.kategori}
              />
            </section>
          )}
          {(barang.length > 0 || isOwner) && (
            <section className="space-y-2">
              <div className="flex items-center gap-2">
                <Eyebrow>Barang rental</Eyebrow>
                <span className="text-caption text-label-2">Perubahan jumlah langsung tersimpan</span>
                {isOwner && (
                  <Button variant="filled" size="sm" icon={<Plus />} className="ml-auto" onClick={() => setTambahOpen(true)}>
                    Barang
                  </Button>
                )}
              </div>
              <DataTable<StokRow>
                ariaLabel="Barang rental"
                columns={kolomBarang}
                groups={kategoriBarang
                  .map((c) => ({ c, list: barang.filter((r) => r.kategori === c.kategori) }))
                  .filter((x) => x.list.length)
                  .map(({ c, list }) => ({ key: c.kategori, title: labelKategoriRental(c.kategori), right: `${list.reduce((s, r) => s + r.jumlah, 0)} pcs`, rows: list }))}
                rowKey={kunciStok}
                empty="Belum ada barang rental yang dihitung manual."
              />
            </section>
          )}
          <p className="text-center text-caption text-label-3 px-4 leading-snug">Jumlah perangkat dihitung dari stiker. Ubah kondisi bagus / rusak lewat Monitoring › Kondisi alat.</p>
          <InspectorIsi bawaan>
            <div className="space-y-4 p-3">
              <section className="space-y-2">
                <Eyebrow>Ringkasan perangkat</Eyebrow>
                <ul className="divide-y divide-sep overflow-hidden rounded-tile bg-fill/40">
                  {grupList.map((g) => {
                    const b = g.rows.reduce((s, r) => s + r.bagus, 0);
                    const r = g.rows.reduce((s, x) => s + x.rusak, 0);
                    return (
                      <li key={g.grup} className="flex items-center gap-2 px-2.5 py-1.5 text-callout">
                        <span className="min-w-0 flex-1 truncate text-label">{LABEL_GRUP[g.grup]}</span>
                        <span className="shrink-0 tabular-nums text-positive">{b} bagus</span>
                        <span className={`w-16 shrink-0 text-right tabular-nums ${r ? "text-negative" : "text-label-3"}`}>{r} rusak</span>
                      </li>
                    );
                  })}
                </ul>
              </section>
              <p className="text-caption leading-snug text-label-2">
                Perangkat dihitung otomatis dari stiker di Monitoring, jadi tidak diubah di sini. Tandai rusak / sudah diperbaiki lewat Kondisi alat.
              </p>
              <Button variant="gray" size="sm" onClick={bukaKondisi}>Buka Kondisi alat</Button>
            </div>
          </InspectorIsi>
        </>
      ) : (
        <>
      {/* Perangkat dari Monitoring */}
      {grupList.length > 0 && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <Eyebrow>Perangkat rental</Eyebrow>
            <Pill tone="positive" icon={<Activity />}>Otomatis dari Monitoring</Pill>
          </div>
          {grupList.map((g) => (
            <KartuStok key={g.grup} judul={LABEL_GRUP[g.grup]} kanan={`${g.rows.reduce((s, r) => s + r.bagus + r.rusak, 0)} ${SATUAN[g.grup]}`}>
              {g.rows.map((p) => (
                <div key={p.kategori} className="px-4 py-3 flex items-center gap-3 border-t border-sep">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${p.rusak ? "bg-negative" : "bg-positive"}`} aria-hidden />
                      <span className="text-subhead font-semibold text-label truncate">{p.label}</span>
                    </div>
                    <div className="text-caption2 text-label-3 truncate pl-4">
                      {p.bagus + p.rusak} total · {fmtWaktu(p.lastTs)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Pill tone="positive" className="min-w-[68px] justify-center py-1 tabular-nums">
                      {p.bagus} bagus
                    </Pill>
                    <Pill tone={p.rusak ? "negative" : "neutral"} className="min-w-[64px] justify-center py-1 tabular-nums">
                      {p.rusak} rusak
                    </Pill>
                  </div>
                </div>
              ))}
            </KartuStok>
          ))}
          <p className="text-caption text-label-3 px-1 leading-snug">Jumlah dihitung dari stiker perangkat. Ubah kondisi bagus / rusak lewat Monitoring › Kondisi alat.</p>
        </div>
      )}

      {/* Barang habis pakai (jajanan, dll.) */}
      {(barang.length > 0 || isOwner) && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2 px-1">
            <Eyebrow>Barang rental</Eyebrow>
            {isOwner ? (
              <Button variant="filled" size="sm" icon={<Plus />} onClick={() => setTambahOpen(true)}>
                Barang
              </Button>
            ) : (
              <span className="text-caption font-medium text-label-3">Tersimpan otomatis</span>
            )}
          </div>

          {kategoriBarang.map((c) => {
            const list = barang.filter((r) => r.kategori === c.kategori);
            if (!list.length) return null;
            return (
              <KartuStok key={c.kategori} judul={labelKategoriRental(c.kategori)} kanan={`${list.reduce((s, r) => s + r.jumlah, 0)} pcs`}>
                {list.map((r) => (
                  <div key={kunciStok(r)} className="pl-4 pr-3 py-2.5 flex items-center gap-2 border-t border-sep">
                    <div className="flex-1 min-w-0 py-0.5">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className={`w-2 h-2 rounded-full shrink-0 ${DOT_STATUS[r.status]}`} aria-hidden />
                        <span className="text-subhead font-semibold text-label truncate">{r.item}</span>
                      </div>
                      <div className="mt-0.5 pl-4 flex items-center gap-1.5 min-w-0">
                        {r.status !== "aman" && <StatusChip status={r.status} kurang={r.kurang} />}
                        <span className="text-caption2 text-label-3 truncate">
                          {fmtWaktu(r.lastTs)}{r.lastBy ? ` · ${String(r.lastBy).split("@")[0]}` : ""}
                        </span>
                      </div>
                    </div>
                    <StepperStok value={r.jumlah} nama={r.item} onStep={(s) => ubah(r, r.jumlah + s)} onSet={(n) => ubah(r, n)} />
                  </div>
                ))}
              </KartuStok>
            );
          })}

          {barang.length === 0 && (
            <EmptyState title="Belum ada barang rental">
              Belum ada barang rental yang dihitung manual.
            </EmptyState>
          )}
          {isOwner && barang.length > 0 && <p className="text-caption text-label-3 px-1">Perubahan jumlah barang rental langsung tersimpan.</p>}
        </div>
      )}

        </>
      )}

      {isOwner && jajananDisembunyikan && (
        <Card>
          <div className="flex items-start gap-2.5 text-footnote leading-snug text-label-2">
            <EyeOff className="w-4 h-4 mt-0.5 shrink-0 text-label-3" />
            <span>Stok jajanan disembunyikan karena tabel <b className="text-label">Pemasukan Jajanan</b> dimatikan di Pengaturan › Tampilkan Tabel di Pembukuan.</span>
          </div>
        </Card>
      )}

      {tambahOpen && (
        <TambahBarangRental
          kategori={master.filter((c) => !isKategoriMonitoring(c.kategori) && !isKategoriDihapus(c.kategori) && (tampilJajanan || !isKategoriJajanan(c.kategori))).map((c) => c.kategori)}
          onClose={() => setTambahOpen(false)}
          onAdd={(kat, nama) => addStokItem("rental", kat, nama)}
        />
      )}
    </div>
  );
};

/** Lembar tambah barang rental (owner) — menggantikan "Master Inventaris". */
const TambahBarangRental: React.FC<{ kategori: string[]; onClose: () => void; onAdd: (kat: string, nama: string) => Promise<boolean> }> = ({ kategori, onClose, onAdd }) => {
  const BARU = "__baru__";
  const [kat, setKat] = useState(kategori[0] || BARU);
  const [katBaru, setKatBaru] = useState("");
  const [nama, setNama] = useState("");
  const [saving, setSaving] = useState(false);
  const katFinal = kat === BARU ? katBaru.trim().toUpperCase() : kat;
  const bisa = !!nama.trim() && !!katFinal && !saving;

  const simpan = async () => {
    if (!bisa) return;
    setSaving(true);
    const ok = await onAdd(katFinal, nama.trim());
    setSaving(false);
    if (ok) {
      notify("Barang rental ditambahkan", "positive");
      onClose();
    } else {
      notify("Barang sudah ada di kategori ini atau gagal menyimpan.", "warning");
    }
  };

  return (
    <Sheet
      open
      onClose={() => !saving && onClose()}
      title="Tambah Barang Rental"
      size="sm"
      variant="grouped"
      zClassName="z-[320]"
      footer={
        <Button variant="filled" size="lg" block loading={saving} disabled={!bisa} onClick={simpan}>
          {saving ? "Menyimpan…" : "Simpan barang"}
        </Button>
      }
    >
      <div className="space-y-3">
        <Card flush>
          <PickerRow
            title="Kategori"
            value={kat}
            onChange={setKat}
            options={[...kategori.map((k) => ({ key: k, label: labelKategoriRental(k) })), { key: BARU, label: "+ Kategori baru" }]}
          />
        </Card>
        <Card bodyClassName="space-y-3">
          {kat === BARU && (
            <TextField
              label="Kategori baru"
              value={katBaru}
              onChange={(e) => setKatBaru(e.target.value.toUpperCase())}
              placeholder="Mis. ALAT KEBERSIHAN"
              autoCapitalize="characters"
            />
          )}
          <TextField
            label="Nama barang"
            value={nama}
            onChange={(e) => setNama(e.target.value)}
            placeholder="Mis. Kopi Susu"
            onKeyDown={(e) => e.key === "Enter" && simpan()}
          />
        </Card>
      </div>
    </Sheet>
  );
};

export default StokRental;
