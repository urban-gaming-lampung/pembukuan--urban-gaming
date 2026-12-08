import React, { useEffect, useState } from "react";
import { PresenceData } from "../hooks/usePresence";
import { warnaPengguna } from "../ui/foundations/tokens";

/** Sama dengan warna chip pengguna aktif di header (satu sumber: tokens.ts). */
export const getColorForEmailHex = (email: string) => warnaPengguna(email);

type BoxRect = { top: number; left: number; width: number; height: number };

function rectsEqual(a: Record<string, BoxRect>, b: Record<string, BoxRect>): boolean {
  const keysA = Object.keys(a);
  const keysB = Object.keys(b);
  if (keysA.length !== keysB.length) return false;
  for (const k of keysA) {
    const ra = a[k];
    const rb = b[k];
    if (!rb) return false;
    if (
      Math.abs(ra.top - rb.top) > 0.5 ||
      Math.abs(ra.left - rb.left) > 0.5 ||
      Math.abs(ra.width - rb.width) > 0.5 ||
      Math.abs(ra.height - rb.height) > 0.5
    ) {
      return false;
    }
  }
  return true;
}

const LiveCursors = React.memo(function LiveCursors({
  users,
  currentUserEmail,
}: {
  users: PresenceData[];
  currentUserEmail?: string;
}) {
  const [rects, setRects] = useState<Record<string, BoxRect>>({});

  useEffect(() => {
    const remoteFocused = users.filter((u) => u.email !== currentUserEmail && Boolean(u.focusedField));
    if (remoteFocused.length === 0) {
      setRects((prev) => (Object.keys(prev).length === 0 ? prev : {}));
      return;
    }

    let rafId: number | null = null;
    const observedEls = new Set<Element>();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => scheduleUpdate()) : null;

    const measure = () => {
      rafId = null;
      if (document.hidden) return;
      const newRects: Record<string, BoxRect> = {};
      const activeEls = new Set<Element>();
      for (const u of remoteFocused) {
        if (!u.focusedField) continue;
        const el = document.querySelector(`[data-fieldid="${u.focusedField}"]`);
        if (el) {
          activeEls.add(el);
          if (ro && !observedEls.has(el)) {
            ro.observe(el);
            observedEls.add(el);
          }
          const r = el.getBoundingClientRect();
          newRects[u.uid] = { top: r.top, left: r.left, width: r.width, height: r.height };
        }
      }
      if (ro) {
        for (const el of Array.from(observedEls)) {
          if (!activeEls.has(el)) {
            ro.unobserve(el);
            observedEls.delete(el);
          }
        }
      }
      setRects((prev) => (rectsEqual(prev, newRects) ? prev : newRects));
    };

    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(measure);
    };

    scheduleUpdate();
    window.addEventListener("resize", scheduleUpdate, { passive: true });
    window.addEventListener("scroll", scheduleUpdate, { capture: true, passive: true });
    // Fallback interval lambat (1 dtk) untuk menangkap pergeseran layout akibat dropdown/expand tanpa polling 100 ms
    const interval = window.setInterval(scheduleUpdate, 1000);

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", scheduleUpdate);
      window.removeEventListener("scroll", scheduleUpdate, { capture: true });
      window.clearInterval(interval);
      ro?.disconnect();
    };
  }, [users, currentUserEmail]);

  return (
    <div className="pointer-events-none fixed inset-0 z-[9999]" style={{ contain: "layout style" }}>
      {users.map((u) => {
        if (u.email === currentUserEmail || !u.focusedField) return null;
        const rect = rects[u.uid];
        if (!rect) return null;

        const color = u.profileColor || getColorForEmailHex(u.email);

        return (
          <div
            key={u.uid}
            className="absolute left-0 top-0 border-2 transition-[transform,width,height] duration-200 ease-out shadow-[0_0_10px_rgba(0,0,0,0.2)] rounded-md"
            style={{
              transform: `translate3d(${rect.left - 2}px, ${rect.top - 2}px, 0)`,
              width: rect.width + 4,
              height: rect.height + 4,
              borderColor: color,
            }}
          >
            <div
              className="absolute -top-6 left-[-2px] px-2 py-0.5 text-caption2 font-bold text-white rounded-t-md rounded-br-md whitespace-nowrap shadow-sm"
              style={{ backgroundColor: color }}
            >
              {u.email.split("@")[0]}
            </div>
          </div>
        );
      })}
    </div>
  );
});

export default LiveCursors;
