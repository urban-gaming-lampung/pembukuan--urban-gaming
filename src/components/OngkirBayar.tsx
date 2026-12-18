import { useEffect, useMemo, useState } from "react";
import { addDoc, collection, doc, onSnapshot, query, updateDoc, where } from "firebase/firestore";
import { Truck } from "lucide-react";
import { auth, db } from "../lib/firebase";
import { rupiah } from "../lib/format";
import {
  KOLEKSI_ONGKIR_BAYAR,
  ONGKIR_BAYAR_LACAK_SEJAK,
  fmtRentang,
  fmtTglPendek,
  normalPembayaran,
  rincianBayar,
  ringkasOngkir,
  type MetodeBayarOngkir,
  type PembayaranOngkir,
  type RingkasanOngkir,
  kumpulkanOngkir,
} from "../lib/ongkirBayar";
import { Button, Card, EmptyState, Footnote, LineItem, LineList, ListGroup, Notice, PickerRow, SectionHeader, Sheet, konfirmasi, notify } from "../ui";

/** Langganan pembayaran ongkir: semua (owner) atau milik satu email (pegawai). */
export function usePembayaranOngkir(opts: { aktif: boolean; email?: string }) {
  const [data, setData] = useState<PembayaranOngkir[]>([]);
  useEffect(() => {
    if (!opts.aktif) return;
    const ref = collection(db, KOLEKSI_ONGKIR_BAYAR);
    const q = opts.email ? query(ref, where("email", "==", opts.email.toLowerCase().trim())) : ref;
    return onSnapshot(
      q,
      (snap) => setData(snap.docs.map((d) => ({ ...normalPembayaran(d.id, d.data()), dibatalkanAt: Number(d.data()?.dibatalkanAt) || 0 }) as any)),
      (err) => console.error("ongkir_pembayaran:", err)
    );
  }, [opts.aktif, opts.email]);
  return data as (PembayaranOngkir & { dibatalkanAt?: number })[];
}

export const pembayaranBerlaku = (list: (PembayaranOngkir & { dibatalkanAt?: number })[], email: string) =>
  list.filter((b) => b.email === email && !b.dibatalkanAt);

/** Teks status ringkas untuk baris pegawai. */
export function StatusOngkir({ ring }: { ring: RingkasanOngkir }) {
  if (ring.belum > 0)
    return (
      <span className="text-warning">
        Belum {rupiah(ring.belum)} · sejak {fmtTglPendek(ring.sejak || "")}
      </span>
    );
  if (ring.adaManual) return <span className="text-positive">Lunas</span>;
  if (ring.hari.some((h) => h.lewatGaji > 0 && h.dilacak)) return <span>Lewat gaji</span>;
  return null;
}

const statusHari = (h: RingkasanOngkir["hari"][number]): { teks: string; tone?: "warning" | "positive" } => {
  if (!h.dilacak) return { teks: "Sebelum pencatatan" };
  if (h.belum > 0) return h.dibayar > 0 ? { teks: `Tambahan ${rupiah(h.belum)} belum dibayar`, tone: "warning" } : { teks: "Belum dibayar", tone: "warning" };
  if (h.lewatGaji >= h.total && h.total > 0) return { teks: "Lewat gaji" };
  return { teks: h.lewatGaji > 0 ? "Lunas · sebagian lewat gaji" : "Lunas", tone: "positive" };
};

const hariPanjang = (s: string) =>
  new Date(`${s}T12:00:00`).toLocaleDateString("id-ID", { weekday: "short", day: "numeric", month: "short" });

/** Semua tanggal YYYY-MM-DD dari `dari` s/d `sampai` (dibatasi hari ini). */
const deretTanggal = (dari: string, sampai: string) => {
  const hariIni = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Jakarta" });
  const akhir = sampai > hariIni ? hariIni : sampai;
  const out: string[] = [];
  const d = new Date(`${dari}T12:00:00Z`);
  for (let i = 0; i < 400; i++) {
    const t = d.toISOString().slice(0, 10);
    if (t > akhir) break;
    out.push(t);
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
};

const tglJam = (ms: number) =>
  new Date(ms).toLocaleString("id-ID", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" });

/** Lembar rincian & tandai bayar ongkir satu pegawai (rentang sesuai filter). */
export function OngkirPegawaiSheet(props: {
  open: boolean;
  onClose: () => void;
  nama: string;
  email: string;
  dari: string;
  sampai: string;
  ring: RingkasanOngkir;
  riwayat: (PembayaranOngkir & { dibatalkanAt?: number })[];
  bolehUbah: boolean;
}) {
  const { open, onClose, nama, email, dari, sampai, ring, riwayat, bolehUbah } = props;
  const [metode, setMetode] = useState<MetodeBayarOngkir>("transfer");
  const [menyimpan, setMenyimpan] = useState(false);
  const bayarBaru = rincianBayar(ring);
  const lewatGaji = ring.hari.reduce((a, h) => a + (h.dilacak ? h.lewatGaji : 0), 0);
  const adaBelumDilacak = ring.hari.some((h) => !h.dilacak);
  const barisHari = useMemo(() => {
    const peta = new Map(ring.hari.map((h) => [h.tanggal, h]));
    const awal = ring.hari[0]?.tanggal && ring.hari[0].tanggal < dari ? ring.hari[0].tanggal : dari;
    const deret = deretTanggal(awal, sampai);
    ring.hari.forEach((h) => !deret.includes(h.tanggal) && deret.push(h.tanggal));
    return deret.sort().map((t) => ({ tanggal: t, h: peta.get(t) }));
  }, [ring.hari, dari, sampai]);
  const urutRiwayat = useMemo(() => [...riwayat].sort((a, b) => b.dibayarAt - a.dibayarAt), [riwayat]);

  const tandai = async () => {
    if (!bayarBaru) return;
    const ok = await konfirmasi(
      `Ongkir ${nama} tanggal ${fmtRentang(bayarBaru.dari, bayarBaru.sampai)} sebesar ${rupiah(bayarBaru.nominal)} ditandai sudah dibayar (${metode === "cash" ? "cash" : "transfer"}).`,
      { judul: "Tandai sudah dibayar?", ya: "Tandai" }
    );
    if (!ok) return;
    setMenyimpan(true);
    try {
      await addDoc(collection(db, KOLEKSI_ONGKIR_BAYAR), {
        email,
        ...bayarBaru,
        metode,
        dibayarAt: Date.now(),
        dibayarOleh: auth.currentUser?.email || "",
      });
      notify(`Ongkir ${nama} ditandai sudah dibayar.`, "positive");
    } catch {
      notify("Gagal menyimpan pembayaran ongkir.", "negative");
    } finally {
      setMenyimpan(false);
    }
  };

  const batalkan = async (b: PembayaranOngkir) => {
    const ok = await konfirmasi(
      `Pembayaran ongkir ${fmtRentang(b.dari, b.sampai)} sebesar ${rupiah(b.nominal)} dibatalkan. Tanggal-tanggalnya kembali berstatus belum dibayar.`,
      { judul: "Batalkan pembayaran?", ya: "Batalkan", bahaya: true }
    );
    if (!ok) return;
    try {
      await updateDoc(doc(db, KOLEKSI_ONGKIR_BAYAR, b.id), { dibatalkanAt: Date.now(), dibatalkanOleh: auth.currentUser?.email || "" });
      notify("Pembayaran dibatalkan.", "info");
    } catch {
      notify("Gagal membatalkan pembayaran.", "negative");
    }
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      size="sm"
      variant="grouped"
      icon={<Truck />}
      iconColor="purple"
      title={`Ongkir ${nama}`}
      subtitle={fmtRentang(dari, sampai)}
      footer={
        bolehUbah && bayarBaru ? (
          <Button size="lg" block disabled={menyimpan} onClick={tandai}>
            Tandai dibayar {rupiah(bayarBaru.nominal)}
          </Button>
        ) : undefined
      }
    >
      <div className="space-y-3">
        <Card flush>
          <LineList>
            <LineItem label="Total ongkir" value={rupiah(ring.total)} />
            {lewatGaji > 0 && <LineItem label="Lewat gaji" note="Dibayar saat tutup buku gaji" value={rupiah(lewatGaji)} />}
            <LineItem label="Belum dibayar" note={ring.sejak ? `Sejak ${fmtTglPendek(ring.sejak)}` : undefined} value={rupiah(ring.belum)} tone={ring.belum > 0 ? "warning" : "positive"} total />
          </LineList>
        </Card>

        {ring.adaTambahan && <Notice tone="warning">Ada ongkir baru di tanggal yang sudah dibayar. Selisihnya masuk belum dibayar.</Notice>}

        {bolehUbah && bayarBaru && (
          <ListGroup>
            <PickerRow<MetodeBayarOngkir>
              title="Dibayar lewat"
              value={metode}
              onChange={setMetode}
              options={[
                { key: "transfer", label: "Transfer" },
                { key: "cash", label: "Cash" },
              ]}
            />
          </ListGroup>
        )}

        <SectionHeader title="Per tanggal" />
        {ring.hari.length === 0 ? (
          <EmptyState title="Tidak ada ongkir">Belum ada antar sewa pada rentang ini.</EmptyState>
        ) : (
          <Card flush>
            <LineList>
              {barisHari.map(({ tanggal, h }) => {
                if (!h)
                  return <LineItem key={tanggal} label={hariPanjang(tanggal)} note="Tidak ada ongkir" value={rupiah(0)} muted />;
                const st = statusHari(h);
                return (
                  <LineItem
                    key={h.tanggal}
                    label={hariPanjang(h.tanggal)}
                    note={<span className={st.tone === "warning" ? "text-warning" : st.tone === "positive" ? "text-positive" : undefined}>{st.teks}</span>}
                    value={rupiah(h.total)}
                    muted={!h.dilacak}
                  />
                );
              })}
            </LineList>
          </Card>
        )}

        <SectionHeader title="Riwayat pembayaran" />
        {urutRiwayat.length === 0 ? (
          <EmptyState title="Belum ada pembayaran">Pembayaran yang ditandai akan muncul di sini.</EmptyState>
        ) : (
          <Card flush>
            <LineList>
              {urutRiwayat.map((b) => (
                <LineItem
                  key={b.id}
                  label={<span className={b.dibatalkanAt ? "line-through text-label-3" : undefined}>{fmtRentang(b.dari, b.sampai)}</span>}
                  note={`${b.metode === "cash" ? "Cash" : "Transfer"} · ${tglJam(b.dibayarAt)}${b.dibatalkanAt ? " · dibatalkan" : ""}`}
                  value={rupiah(b.nominal)}
                  muted={Boolean(b.dibatalkanAt)}
                  onClick={bolehUbah && !b.dibatalkanAt ? () => batalkan(b) : undefined}
                />
              ))}
            </LineList>
          </Card>
        )}
        {bolehUbah && urutRiwayat.some((b) => !b.dibatalkanAt) && <Footnote>Ketuk pembayaran untuk membatalkan bila salah tandai.</Footnote>}
        {adaBelumDilacak && <Footnote>Status bayar dicatat mulai {fmtTglPendek(ONGKIR_BAYAR_LACAK_SEJAK)} 2026; ongkir sebelumnya dianggap sudah beres.</Footnote>}
      </div>
    </Sheet>
  );
}

/** Kartu Gaji Saya (pegawai): ongkir antar 60 hari terakhir dan statusnya. */
export function OngkirSayaCard(props: {
  history: any[];
  email: string;
  lewatGaji: (email: string, tanggal: string, row: any) => boolean;
}) {
  const email = props.email.toLowerCase().trim();
  const bayar = usePembayaranOngkir({ aktif: Boolean(email), email });
  const [buka, setBuka] = useState(false);
  const dari = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 59);
    const pad = (n: number) => String(n).padStart(2, "0");
    const ymd = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    return ymd < ONGKIR_BAYAR_LACAK_SEJAK ? ONGKIR_BAYAR_LACAK_SEJAK : ymd;
  }, []);
  const ring = useMemo(() => {
    const peta = kumpulkanOngkir(props.history, { dari, lewatGaji: props.lewatGaji });
    return ringkasOngkir(peta.get(email), pembayaranBerlaku(bayar, email));
  }, [props.history, props.lewatGaji, dari, email, bayar]);

  if (ring.total <= 0) return null;
  const sampai = ring.hari[ring.hari.length - 1]?.tanggal || dari;
  return (
    <>
      <ListGroup>
        <button
          type="button"
          onClick={() => setBuka(true)}
          className="flex min-h-[52px] w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors active:bg-fill"
        >
          <span className="min-w-0">
            <span className="block text-callout font-medium text-label">Ongkir antar</span>
            <span className="block text-caption text-label-2">
              <StatusOngkir ring={ring} />
            </span>
          </span>
          <span className="shrink-0 text-callout font-semibold tabular-nums text-label">{rupiah(ring.total)}</span>
        </button>
      </ListGroup>
      <OngkirPegawaiSheet
        open={buka}
        onClose={() => setBuka(false)}
        nama="saya"
        email={email}
        dari={ring.hari[0]?.tanggal || dari}
        sampai={sampai}
        ring={ring}
        riwayat={bayar}
        bolehUbah={false}
      />
    </>
  );
}
