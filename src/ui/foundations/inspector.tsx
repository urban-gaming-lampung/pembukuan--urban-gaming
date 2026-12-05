/**
 * macOS 27 — Inspector (panel kanan) & slot toolbar.
 * Inspector selalu ada di jendela desktop; pengguna bisa menyembunyikan (⌥⌘I / Ctrl+Alt+I),
 * dan otomatis disembunyikan bila jendela < 1280px supaya tabel tetap lega.
 * Halaman memakai `useInspector().terlihat` untuk memutuskan isi tampil di panel atau di halaman.
 */
import React, { createContext, useContext, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePlatform } from "./platform";

type Ctx = { terlihat: boolean; toggle: () => void };
const InspectorCtx = createContext<Ctx>({ terlihat: false, toggle: () => {} });

export const InspectorProvider = InspectorCtx.Provider;
export const useInspector = () => useContext(InspectorCtx);

function useHost(id: string, aktif: boolean) {
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    setHost(aktif ? document.getElementById(id) : null);
  }, [id, aktif]);
  return host;
}

/** Isi panel kanan. `bawaan` = isi default halaman; otomatis tersembunyi saat detail lain dibuka di panel. */
export function InspectorIsi({ children, bawaan = false }: { children: React.ReactNode; bawaan?: boolean }) {
  const { terlihat } = useInspector();
  const host = useHost("mac-inspector", terlihat);
  if (!terlihat || !host) return null;
  return createPortal(<div {...(bawaan ? { "data-inspector-bawaan": "" } : {})}>{children}</div>, host);
}

/** Isi bagian tengah toolbar (macOS). Di HP/tablet tidak merender apa pun. */
export function ToolbarSlot({ children }: { children: React.ReactNode }) {
  const mac = usePlatform() === "mac";
  const [host, setHost] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!mac) {
      setHost(null);
      return;
    }
    let raf = 0;
    let coba = 0;
    const cari = () => {
      const el = document.getElementById("mac-toolbar-tengah");
      if (el) setHost(el);
      else if (coba++ < 60) raf = requestAnimationFrame(cari);
    };
    cari();
    return () => cancelAnimationFrame(raf);
  }, [mac]);
  if (!mac || !host) return null;
  return createPortal(children, host);
}
