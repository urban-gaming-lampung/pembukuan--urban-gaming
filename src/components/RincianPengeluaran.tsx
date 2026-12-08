import React from "react";
import { Zap } from "lucide-react";
import TableEditor from "./TableEditor";
import { rupiah, toInt } from "../lib/format";
import { AKSEN_ONGKIR, AKSEN_TILE, Pill } from "../ui";

interface Props {
  rows: any[];
  setRows: React.Dispatch<React.SetStateAction<any[]>>;
  currentDate?: string;
  currentDay?: string;
  isMobileTable?: boolean;
  userEmail?: string;
  isOwner?: boolean;
}

const BLANK_PENGELUARAN = { ket: "", harga: "", bayar: "", buktiTransfer: "" };

const RincianPengeluaran = React.memo(function RincianPengeluaran({
  rows,
  setRows,
  isMobileTable,
  userEmail,
  isOwner: isOwnerProp,
}: Props) {
  const isOwner = isOwnerProp ?? (userEmail?.toLowerCase() === "owner@gmail.com");
  const isAutoRow = (r: any) => !!r?._autoOngkirKey;

  // Group auto-ongkir by employee name (Single Source of Truth)
  const ongkirGroup = React.useMemo(() => {
    const groups: Record<string, number> = {};
    rows.forEach((r) => {
      if (r._autoOngkirKey || (r.ket && r.ket.startsWith("Ongkir"))) {
        let name = r._namaPengantar || "";
        if (!name && r.ket) {
          const match = r.ket.match(/Ongkir \(([^)]+)\)/);
          if (match) name = match[1];
        }
        if (!name) name = "Admin";

        const price = toInt(r.harga);
        groups[name] = (groups[name] || 0) + price;
      }
    });
    return groups;
  }, [rows]);

  const hasOngkir = Object.keys(ongkirGroup).length > 0;
  const filledCount = rows.filter(
    (r) => toInt(r.harga) > 0 || String(r.ket || "").trim() !== ""
  ).length;

  const subtitle = [
    filledCount > 0 ? `${filledCount} item terisi` : "Belum ada pengeluaran",
    hasOngkir ? "termasuk ongkir" : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const ongkirTableFooter = hasOngkir ? (
    <tfoot className={`border-t ${AKSEN_ONGKIR.garis} ${AKSEN_ONGKIR.latar}`}>
      {Object.entries(ongkirGroup).map(([name, totalOngkir]) => (
        <tr key={name} className={`font-semibold text-caption ${AKSEN_TILE.purple.iconText}`}>
          <td className="py-2.5 px-2 text-center">
            <span className={`inline-flex items-center justify-center w-5 h-5 rounded-full text-caption2 font-bold ${AKSEN_TILE.purple.pill}`}>
              ∑
            </span>
          </td>
          <td className="py-2.5 px-3">
            Total Ongkir <span className="font-bold uppercase">({name})</span>
          </td>
          <td className={`py-2.5 px-3 font-mono tabular-nums font-bold text-subhead ${AKSEN_TILE.purple.iconText}`}>
            {rupiah(totalOngkir)}
          </td>
          <td colSpan={isOwner ? 3 : 2} className="py-2.5 px-2" />
        </tr>
      ))}
    </tfoot>
  ) : undefined;

  const ongkirCardSummary = hasOngkir && isMobileTable ? (
    <div className={`rounded-tile px-3.5 py-3 sm:px-4 ${AKSEN_TILE.purple.bg}`}>
      <div className={`text-footnote font-semibold ${AKSEN_TILE.purple.iconText}`}>Rangkuman ongkir pegawai</div>
      <div className={`mt-1.5 divide-y ${AKSEN_ONGKIR.pemisah}`}>
        {Object.entries(ongkirGroup).map(([name, totalOngkir]) => (
          <div key={name} className="flex items-center justify-between gap-3 py-1.5">
            <span className="min-w-0 truncate text-subhead text-label">Ongkir {name}</span>
            <span className={`shrink-0 text-subhead font-semibold tabular-nums ${AKSEN_TILE.purple.iconText}`}>{rupiah(totalOngkir)}</span>
          </div>
        ))}
      </div>
    </div>
  ) : undefined;

  return (
    <TableEditor<any>
      title="Pengeluaran"
      subtitle={subtitle}
      totalLabel="Total keluar"
      columns={["No.", "Keterangan (Wajib)", "Nominal (Rp)", "Cash", "Transfer"]}
      rows={rows}
      setRows={setRows}
      blank={{ ...BLANK_PENGELUARAN }}
      minRows={1}
      onClear={() => {}}
      getHarga={(r) => toInt(String(r?.harga ?? ""))}
      isMobileTable={isMobileTable}
      hideRowActions={!isOwner}
      isRowLocked={isAutoRow}
      allowProofOnLocked
      placeholders={{ ket: "Keterangan..." }}
      renderNo={(r) =>
        isAutoRow(r) ? (
          <Pill color="purple" icon={<Zap size={10} className="fill-current" />}>
            <span className="whitespace-nowrap">AUTO</span>
          </Pill>
        ) : null
      }
      renderCell={({ keyName, row }) => {
        if (!isAutoRow(row)) return undefined;
        if (keyName === "ket") {
          return (
            <div className={`min-h-[44px] flex items-center rounded-control px-3 py-2 text-subhead font-medium select-none ${!isMobileTable ? "whitespace-nowrap" : ""} ${AKSEN_TILE.purple.bg} ${AKSEN_TILE.purple.iconText}`}>
              {row.ket}
            </div>
          );
        }
        if (keyName === "harga") {
          return (
            <div className={`min-h-[44px] flex items-center rounded-control px-3 py-2 text-subhead font-mono tabular-nums font-bold select-none whitespace-nowrap ${AKSEN_TILE.purple.bg} ${AKSEN_TILE.purple.iconText}`}>
              {rupiah(toInt(row.harga))}
            </div>
          );
        }
        return undefined;
      }}
      onResetRows={() =>
        setRows((prev) => [{ ...BLANK_PENGELUARAN }, ...prev.filter(isAutoRow)])
      }
      tableFooter={ongkirTableFooter}
      slotBawahTable={ongkirCardSummary}
    />
  );
});

export default RincianPengeluaran;
