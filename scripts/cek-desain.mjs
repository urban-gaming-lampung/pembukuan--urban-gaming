// Cek utang desain (UDS v2): jumlah pola terlarang di src (kecuali src/games) tidak boleh bertambah.
// Jalankan `node scripts/cek-desain.mjs --perbarui` setelah membersihkan untuk menurunkan batas.
import { readFileSync, readdirSync, statSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const POLA = {
  // text-[16px] = pola resmi UDS untuk input HP (cegah zoom iPhone), tidak dihitung
  "ukuran huruf px": /text-\[(?!16px\])\d+(?:\.\d+)?px\]/g,
  "warna hex": /(?:bg|text|border|ring|fill|stroke)-\[#[0-9a-fA-F]{3,8}/g,
  "font-black": /\bfont-black\b/g,
  "transition-all": /\btransition-all\b/g,
  "<select> bawaan": /<select\b/g,
  "window.confirm/prompt": /window\.(?:confirm|prompt)\(/g,
};
const BATAS = new URL("./cek-desain.batas.json", import.meta.url);

const files = [];
(function jalan(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) {
      if (p.replace(/\\/g, "/").endsWith("src/games")) continue;
      jalan(p);
    } else if (/\.(tsx|ts)$/.test(n)) files.push(p);
  }
})("src");

const hitung = {};
for (const k of Object.keys(POLA)) hitung[k] = 0;
for (const f of files) {
  const s = readFileSync(f, "utf8");
  for (const [k, re] of Object.entries(POLA)) hitung[k] += (s.match(re) || []).length;
}

if (process.argv.includes("--perbarui") || !existsSync(BATAS)) {
  writeFileSync(BATAS, JSON.stringify(hitung, null, 2) + "\n");
  console.log("cek-desain: batas diperbarui", hitung);
  process.exit(0);
}
const batas = JSON.parse(readFileSync(BATAS, "utf8"));
const naik = Object.keys(hitung).filter((k) => hitung[k] > (batas[k] ?? 0));
if (naik.length) {
  console.error("cek-desain GAGAL — utang desain bertambah:");
  for (const k of naik) console.error(`  ${k}: ${batas[k]} → ${hitung[k]}`);
  process.exit(1);
}
const turun = Object.keys(hitung).filter((k) => hitung[k] < (batas[k] ?? 0));
console.log("cek-desain OK" + (turun.length ? ` (turun: ${turun.map((k) => `${k} ${batas[k]}→${hitung[k]}`).join(", ")}; jalankan --perbarui)` : ""));
