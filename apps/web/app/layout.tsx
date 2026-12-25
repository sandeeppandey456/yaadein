import "./globals.css";
import Link from "next/link";
import { AuthProvider } from "@/lib/auth";
import AuthNav from "@/components/AuthNav";
import PendingBanner from "@/components/PendingBanner";
import SessionBanner from "@/components/SessionBanner";

export const metadata = { title: "Yaadein — your life, in your voice",
  description: "Record your life stories by answering gentle guided questions. Yaadein turns them into a beautiful book you can read and hear in your own voice." };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en"><body>
      <AuthProvider><div className="wrap">
        <nav>
          <Link href="/" className="logo">Yaadein<span>.</span></Link>
          <div className="navlinks">
            <Link href="/journey">Journey</Link>
            <Link href="/record">Record</Link>
            <Link href="/book">My Book</Link>
            <Link href="/dashboard">Dashboard</Link>
            <Link href="/settings">Settings</Link>
            <AuthNav />
          </div>
        </nav>
        <SessionBanner />
        <PendingBanner />
        {children}
        <footer>Yaadein — आपकी कहानी, आपकी आवाज़ में। Your life, in your voice.</footer>
      </div></AuthProvider>
    </body></html>
  );
}
