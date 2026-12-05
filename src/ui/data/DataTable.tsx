import React, { useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronRight, ChevronUp } from "lucide-react";
import { cx } from "../foundations/cn";
import { MenuMelayang, type MenuEntry } from "../presentations/ContextMenu";

/**
 * DATATABLE — tabel macOS 27 (khusus desktop): baris 28px, selang-seling, kolom bisa diurutkan,
 * grup bisa dilipat, ↑↓ pilih baris, Enter / klik ganda buka, klik kanan menu.
 * Angka rata kanan & tabular. Di HP pakai daftar inset (bukan komponen ini).
 */
export type KolomData<T> = {
  key: string;
  label: string;
  /** Lebar CSS (mis. "88px"). Kosong = sisa ruang. */
  width?: string;
  align?: "left" | "right" | "center";
  render: (row: T) => React.ReactNode;
  /** Nilai untuk mengurutkan; tanpa ini kolom tidak bisa diurutkan. */
  sort?: (row: T) => number | string;
  className?: string;
};

export type GrupData<T> = { key: string; title: React.ReactNode; right?: React.ReactNode; rows: T[] };

type Urut = { key: string; arah: 1 | -1 } | null;

const ALIGN = { left: "text-left", right: "text-right", center: "text-center" } as const;

export function DataTable<T>({
  columns,
  groups,
  rowKey,
  selectedKey,
  onSelect,
  onOpen,
  menu,
  empty,
  ariaLabel,
  className,
}: {
  columns: KolomData<T>[];
  groups: GrupData<T>[];
  rowKey: (row: T) => string;
  selectedKey?: string | null;
  onSelect?: (row: T) => void;
  onOpen?: (row: T) => void;
  menu?: (row: T) => MenuEntry[];
  empty?: React.ReactNode;
  ariaLabel?: string;
  className?: string;
}) {
  const [urut, setUrut] = useState<Urut>(null);
  const [lipat, setLipat] = useState<Set<string>>(new Set());
  const [menuAt, setMenuAt] = useState<{ x: number; y: number; row: T } | null>(null);
  const bodyRef = useRef<HTMLTableElement>(null);
  const satuGrup = groups.length <= 1;

  const grupUrut = useMemo(() => {
    if (!urut) return groups;
    const kol = columns.find((c) => c.key === urut.key);
    if (!kol?.sort) return groups;
    const f = kol.sort;
    return groups.map((g) => ({
      ...g,
      rows: [...g.rows].sort((a, b) => {
        const x = f(a), y = f(b);
        const r = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "id", { numeric: true });
        return r * urut.arah;
      }),
    }));
  }, [groups, urut, columns]);

  const datar = useMemo(() => grupUrut.flatMap((g) => (lipat.has(g.key) ? [] : g.rows)), [grupUrut, lipat]);

  const klikKepala = (c: KolomData<T>) => {
    if (!c.sort) return;
    setUrut((u) => (!u || u.key !== c.key ? { key: c.key, arah: 1 } : u.arah === 1 ? { key: c.key, arah: -1 } : null));
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (!datar.length || !onSelect) return;
    const i = datar.findIndex((r) => rowKey(r) === selectedKey);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const n = e.key === "ArrowDown" ? Math.min(datar.length - 1, i + 1) : Math.max(0, i < 0 ? 0 : i - 1);
      const row = datar[n];
      onSelect(row);
      requestAnimationFrame(() => bodyRef.current?.querySelector(`[data-rowkey="${CSS.escape(rowKey(row))}"]`)?.scrollIntoView({ block: "nearest" }));
    } else if (e.key === "Enter" && i >= 0) {
      e.preventDefault();
      (onOpen || onSelect)(datar[i]);
    }
  };

  const total = groups.reduce((s, g) => s + g.rows.length, 0);

  return (
    <div className={cx("overflow-clip rounded-card apple-card ring-1 ring-edge shadow-card", className)}>
      <table
        ref={bodyRef}
        role="grid"
        aria-label={ariaLabel}
        tabIndex={0}
        onKeyDown={onKey}
        className="w-full table-fixed border-separate border-spacing-0 text-callout focus:outline-none"
      >
        <colgroup>
          {columns.map((c) => <col key={c.key} style={c.width ? { width: c.width } : undefined} />)}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c, ci) => {
              const aktif = urut?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  aria-sort={aktif ? (urut!.arah === 1 ? "ascending" : "descending") : undefined}
                  onClick={() => klikKepala(c)}
                  className={cx(
                    "sticky top-[52px] z-[2] h-7 border-b border-sep apple-bar px-2.5 font-medium text-caption text-label-2 select-none whitespace-nowrap",
                    ALIGN[c.align || "left"],
                    ci > 0 && "border-l border-l-sep/60",
                    c.sort && "cursor-default hover:text-label"
                  )}
                >
                  <span className={cx("inline-flex max-w-full items-center gap-1", c.align === "right" && "flex-row-reverse")}>
                    <span className="truncate">{c.label}</span>
                    {aktif && (urut!.arah === 1 ? <ChevronUp className="h-3 w-3 shrink-0" /> : <ChevronDown className="h-3 w-3 shrink-0" />)}
                  </span>
                </th>
              );
            })}
          </tr>
        </thead>
        {total === 0 ? (
          <tbody>
            <tr>
              <td colSpan={columns.length} className="px-4 py-10 text-center text-callout text-label-2">{empty || "Tidak ada data."}</td>
            </tr>
          </tbody>
        ) : (
          grupUrut.map((g) => {
            const dilipat = lipat.has(g.key);
            return (
              <tbody key={g.key}>
                {!satuGrup && (
                  <tr>
                    <td colSpan={columns.length} className="h-7 border-b border-sep bg-fill/45 px-2.5">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          aria-expanded={!dilipat}
                          onClick={() => setLipat((s) => { const n = new Set(s); n.has(g.key) ? n.delete(g.key) : n.add(g.key); return n; })}
                          className="flex min-w-0 items-center gap-1 text-caption font-semibold text-label-2 hover:text-label"
                        >
                          {dilipat ? <ChevronRight className="h-3.5 w-3.5 shrink-0" /> : <ChevronDown className="h-3.5 w-3.5 shrink-0" />}
                          <span className="truncate">{g.title}</span>
                        </button>
                        <span className="ml-auto flex shrink-0 items-center gap-2 text-caption text-label-2 tabular-nums">{g.right}</span>
                      </div>
                    </td>
                  </tr>
                )}
                {!dilipat &&
                  g.rows.map((row, ri) => {
                    const k = rowKey(row);
                    const pilih = k === selectedKey;
                    return (
                      <tr
                        key={k}
                        data-rowkey={k}
                        aria-selected={pilih}
                        onClick={() => onSelect?.(row)}
                        onDoubleClick={() => onOpen?.(row)}
                        onContextMenu={menu ? (e) => { e.preventDefault(); onSelect?.(row); setMenuAt({ x: e.clientX, y: e.clientY, row }); } : undefined}
                        className={cx(
                          "group h-7",
                          pilih ? "bg-tint/[0.16]" : ri % 2 === 1 ? "bg-fill/40 hover:bg-fill/70" : "hover:bg-fill/70"
                        )}
                      >
                        {columns.map((c) => (
                          <td
                            key={c.key}
                            className={cx(
                              "truncate px-2.5 py-1 align-middle text-label",
                              ALIGN[c.align || "left"],
                              c.align === "right" && "tabular-nums",
                              c.className
                            )}
                          >
                            {c.render(row)}
                          </td>
                        ))}
                      </tr>
                    );
                  })}
              </tbody>
            );
          })
        )}
      </table>
      {menuAt && menu && <MenuMelayang x={menuAt.x} y={menuAt.y} items={menu(menuAt.row)} onClose={() => setMenuAt(null)} />}
    </div>
  );
}

export default DataTable;
