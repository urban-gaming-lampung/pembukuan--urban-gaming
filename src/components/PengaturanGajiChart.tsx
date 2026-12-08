import React, { useMemo } from "react";
import { PieChart, Pie, Cell, ResponsiveContainer, Tooltip } from "recharts";
import { rupiah } from "../lib/format";
import { ChartTip } from "../ui";

type Props = {
  totalPokok: number;
  totalBonus: number;
  totalOngkir: number;
  totalPotongan: number;
  totalDiterima: number;
};

const PengaturanGajiChart = React.memo(function PengaturanGajiChart({
  totalPokok,
  totalBonus,
  totalOngkir,
  totalPotongan,
  totalDiterima,
}: Props) {
  const data = useMemo(
    () =>
      [
        { name: "Pokok", value: totalPokok, color: "#34C759" },
        { name: "Tambahan", value: totalBonus, color: "#0088FF" },
        { name: "Total Ongkir", value: totalOngkir, color: "#CB30E0" },
        { name: "Pengurangan", value: totalPotongan, color: "#FF383C" },
      ].filter((d) => d.value > 0),
    [totalPokok, totalBonus, totalOngkir, totalPotongan]
  );

  return (
    <div className="w-full max-w-[280px] h-[220px] mx-auto relative mb-6">
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={data}
            innerRadius={60}
            outerRadius={85}
            paddingAngle={4}
            dataKey="value"
            stroke="none"
          >
            {data.map((e, i) => (
              <Cell key={i} fill={e.color} />
            ))}
          </Pie>
          <Tooltip
            content={({ active, payload }: any) =>
              active && payload?.length ? (
                <ChartTip
                  title={payload[0].name}
                  rows={[
                    {
                      color: payload[0].payload?.color,
                      label: "Nominal",
                      value: rupiah(Number(payload[0].value || 0)),
                    },
                  ]}
                />
              ) : null
            }
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="absolute inset-0 flex items-center justify-center pointer-events-none flex-col mt-1">
        <span className="text-caption2 text-label-2 font-bold uppercase tracking-widest text-center">
          Total
          <br />
          Sepanjang Waktu
        </span>
        <span className="text-headline font-bold tabular-nums text-positive">
          {rupiah(totalDiterima)}
        </span>
      </div>
    </div>
  );
});

export default PengaturanGajiChart;
