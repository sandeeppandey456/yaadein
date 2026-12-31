import "./globals.css";
import Link from "next/link";
import { AuthProvider } from "@/lib/auth";
import AuthNav from "@/components/AuthNav";
import PendingBanner from "@/components/PendingBanner";
import ServiceWorkerRegister from "@/components/ServiceWorkerRegister";
import BottomNav from "@/components/BottomNav";

export const metadata = { title: "Yaadein — your life, in your voice",
  description: "Record your life stories by answering gentle guided questions. Yaadein turns them into a beautiful book you can read and hear in your own voice.",
  appleWebApp: { capable: true, title: "Yaadein", statusBarStyle: "default" },
};

export const viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" as const, themeColor: "#faf3e7" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body>
      <ServiceWorkerRegister />
      <AuthProvider><div className="wrap">
        <nav>
          <Link href="/" className="logo">Yaadein<span>.</span></Link>
          <div className="navlinks">
            <Link href="/journey">Journey</Link>
            <Link href="/record">Record</Link>
            <Link href="/book">My Book</Link>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/settings">Voice</Link>
            <AuthNav />
          </div>
        </nav>
        <PendingBanner />
        {children}
        <BottomNav />
        <footer>Yaadein — आपकी कहानी, आपकी आवाज़ में। Your life, in your voice.</footer>
      </div></AuthProvider>
    </body></html>
  );
}
