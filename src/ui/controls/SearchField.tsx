import React from "react";
import { Search, X } from "lucide-react";
import { cx } from "../foundations/cn";

/** Kolom cari ala iOS 27 & macOS (kapsul frosted, cincin fokus biru sistem, tombol hapus). */
export const SearchField: React.FC<{
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  /** id input (mis. untuk fokus lewat ⌘F) */
  inputId?: string;
}> = ({ value, onChange, placeholder = "Cari", className, inputId }) => (
  <label
    className={cx(
      "flex h-11 items-center gap-2 rounded-full bg-fill px-3.5 transition desk:h-6 desk:gap-1.5 desk:rounded-md desk:px-2 desk:[&>svg]:h-3.5 desk:[&>svg]:w-3.5 focus-within:bg-surface focus-within:ring-2 focus-within:ring-tint/35",
      className
    )}
  >
    <Search className="h-4 w-4 shrink-0 text-label-2" aria-hidden />
    <input
      id={inputId}
      type="search"
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      aria-label={placeholder}
      className="min-w-0 flex-1 bg-transparent text-[16px] text-label desk:text-body placeholder:text-label-3 focus:outline-none [&::-webkit-search-cancel-button]:hidden"
    />
    {value && (
      <button
        type="button"
        onClick={() => onChange("")}
        aria-label="Hapus pencarian"
        className="-mr-1 flex hit-44 h-7 w-7 desk:-mr-0.5 desk:h-5 desk:w-5 items-center justify-center rounded-full text-label-3 hover:text-label"
      >
        <X className="h-4 w-4" />
      </button>
    )}
  </label>
);
