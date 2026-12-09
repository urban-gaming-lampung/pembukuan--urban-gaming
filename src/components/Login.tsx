import React, { useState, useEffect } from "react";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { Eye, EyeOff } from "lucide-react";
import { Button, Notice, useDesktopMac } from "../ui";
import logoUrban from "../assets/urban-emblem.png";

export default function Login({ deactivatedError }: { deactivatedError?: string }) {
  const mac = useDesktopMac();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(deactivatedError || "");
  const [loading, setLoading] = useState(false);
  const [lihatSandi, setLihatSandi] = useState(false);

  useEffect(() => {
    if (deactivatedError) {
      setError(deactivatedError);
    }
  }, [deactivatedError]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const userCred = await signInWithEmailAndPassword(auth, email, password);
      const userEmail = userCred.user?.email;
      if (userEmail && userEmail.toLowerCase().trim() !== "owner@gmail.com") {
        const userDoc = await getDoc(doc(db, "users", userEmail.toLowerCase().trim()));
        if (!userDoc.exists() || userDoc.data()?.status === "nonaktif") {
          await signOut(auth);
          setError("Email atau Password salah.");
          setLoading(false);
          return;
        }
      }
    } catch (err: any) {
      console.error("Login error:", err);
      setError("Email atau Password salah.");
      setLoading(false);
    }
  };

  const kolom =
    "h-11 w-full min-w-0 bg-transparent px-4 text-[16px] text-label placeholder:text-label-3 focus:outline-none desk:h-[26px] desk:rounded-md desk:bg-surface desk:px-2 desk:text-body desk:ring-1 desk:ring-inset desk:ring-edge desk:focus:ring-2 desk:focus:ring-tint/40";
  const baris = "flex items-center desk:grid desk:grid-cols-[76px_minmax(0,1fr)] desk:gap-x-3";
  const label = "w-[84px] shrink-0 pl-4 text-[16px] text-label desk:w-auto desk:pl-0 desk:text-right desk:text-body";

  return (
    <div className="fixed inset-0 flex items-center justify-center overflow-y-auto apple-canvas p-4 text-label sm:p-6" style={{ minHeight: "100dvh" }}>
      <div
        className={
          mac
            ? "relative z-10 w-full max-w-[360px] animate-in fade-in zoom-in-95 duration-300 rounded-[14px] p-6 apple-card shadow-float ring-1 ring-edge"
            : "relative z-10 w-full max-w-sm animate-in fade-in zoom-in-95 duration-300"
        }
      >
        {/* Logo URBAN (ikon aplikasi) */}
        <div className="mb-5 flex justify-center desk:mb-4">
          <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-[22px] bg-black shadow-float ring-1 ring-white/10 desk:h-16 desk:w-16 desk:rounded-[16px]">
            <img src={logoUrban} alt="URBAN Gaming Lampung" className="h-[78%] w-[78%] object-contain" decoding="async" {...({ fetchpriority: "high" } as any)} />
          </div>
        </div>
        <h1 className="text-center text-title2 font-bold tracking-tight text-label desk:text-title3">URBAN Gaming Lampung</h1>
        <p className="mb-7 mt-1 text-center text-footnote text-label-2 desk:mb-5 desk:text-callout">Masuk ke pembukuan digital</p>

        <form onSubmit={handleLogin} className="space-y-4 desk:space-y-3">
          {/* iOS: satu grup isian (Email / Password) — macOS: label kiri, isian 26px langsung di atas kartu induk */}
          <div className={mac ? "space-y-2.5" : "overflow-hidden rounded-card apple-card ring-1 ring-edge"}>
            <div className={baris}>
              <label htmlFor="login-email" className={label}>Email</label>
              <input
                id="login-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                autoComplete="username"
                autoCapitalize="none"
                inputMode="email"
                placeholder="nama@email.com"
                className={kolom}
              />
            </div>
            {!mac && <div className="ml-4 h-px bg-sep" />}
            <div className={baris}>
              <label htmlFor="login-password" className={label}>Password</label>
              <div className="relative flex min-w-0 flex-1 items-center">
                <input
                  id="login-password"
                  type={lihatSandi ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                  placeholder="Wajib diisi"
                  className={`${kolom} pr-11 desk:pr-7`}
                />
                <button
                  type="button"
                  onClick={() => setLihatSandi((v) => !v)}
                  aria-label={lihatSandi ? "Sembunyikan password" : "Tampilkan password"}
                  title={lihatSandi ? "Sembunyikan password" : "Tampilkan password"}
                  aria-pressed={lihatSandi}
                  className="hit-44 absolute right-1.5 flex h-8 w-8 items-center justify-center rounded-full text-label-2 hover:text-label desk:right-0.5 desk:h-5 desk:w-5"
                >
                  {lihatSandi ? <EyeOff className="h-4 w-4 desk:h-3.5 desk:w-3.5" /> : <Eye className="h-4 w-4 desk:h-3.5 desk:w-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {error && <Notice tone="negative">{error}</Notice>}

          <div className="pt-1 desk:flex desk:justify-end">
            <Button type="submit" variant="filled" size="lg" block loading={loading} className="desk:w-auto desk:min-w-[96px]">
              {loading ? "Memproses…" : "Masuk"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
