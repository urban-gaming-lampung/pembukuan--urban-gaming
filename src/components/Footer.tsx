import React from "react";
import versionData from "../version.json";
/** Tahun hak cipta mengikuti tahun berjalan; versi aplikasi tampil di sini (tidak melayang di atas konten). */
const Footer: React.FC = () => (
  <footer className="text-center text-caption text-label-3 pt-4 pb-3">
    © {new Date().getFullYear()} URBAN GAMING LAMPUNG · <span className="font-mono">V{versionData.version}</span>
  </footer>
);
export default Footer;
