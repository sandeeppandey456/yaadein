"use client";
import Link from "next/link";
import { useAuth } from "@/lib/auth";

export default function AuthNav() {
  const { user, logout } = useAuth();
  if (!user) return <Link href="/login">Log in</Link>;
  return (
    <>
      <Link href="/family">Family</Link>
      <span style={{ color: "var(--muted)" }}>{user.name || user.email}</span>
      <button onClick={logout} style={{ background: "none", border: "none", cursor: "pointer",
        color: "var(--accent)", font: "inherit" }}>Log out</button>
    </>
  );
}
