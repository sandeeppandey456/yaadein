"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth";

/** Shown when a session expires mid-use: explains what happened and that
 *  recordings saved on this device are still safe. */
export default function SessionBanner() {
  const { user, sessionExpired, dismissSessionExpired } = useAuth();
  const pathname = usePathname();
  if (!sessionExpired || user) return null;
  const next = pathname && pathname !== "/login" ? `?next=${encodeURIComponent(pathname)}` : "";
  return (
    <div className="promptcard" role="status" aria-live="polite"
         style={{ padding: "16px 20px", margin: "14px 0", textAlign: "left",
                  display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
      <span>🔐 Your session expired. Please log in again — any recording saved on this
        device is still safe and will upload after login.</span>
      <Link href={`/login${next}`} className="btn" style={{ padding: "6px 16px", fontSize: 15 }}>
        Log in again</Link>
      <button className="btn secondary" onClick={dismissSessionExpired}
              style={{ padding: "6px 16px", fontSize: 15 }}>Dismiss</button>
    </div>
  );
}
