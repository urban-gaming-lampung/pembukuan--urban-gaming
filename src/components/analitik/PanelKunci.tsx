import React from "react";
import { InspectorIsi, useDesktopMac, useInspector } from "../../ui";

/** true bila desktop (macOS) dan panel kanan sedang terlihat. */
export const usePanelKanan = () => {
  const mac = useDesktopMac();
  const { terlihat } = useInspector();
  return mac && terlihat;
};

/**
 * Angka kunci halaman Analitik. Desktop dengan panel kanan terlihat → isi bawaan panel kanan
 * (tanpa bingkai kartu, dipisah garis tipis). Selain itu (HP, tablet, panel tersembunyi) → tampil di tempat.
 */
export const PanelKunci: React.FC<{ children: (panel: boolean) => React.ReactNode }> = ({ children }) => {
  const panel = usePanelKanan();
  if (!panel) return <>{children(false)}</>;
  return (
    <InspectorIsi bawaan>
      <div className="space-y-4 p-3 [&>*+*]:border-t [&>*+*]:border-sep [&>*+*]:pt-4">{children(true)}</div>
    </InspectorIsi>
  );
};
