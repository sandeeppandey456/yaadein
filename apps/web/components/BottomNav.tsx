"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/dashboard", label: "Home", icon: "⌂" },
  { href: "/journey", label: "Journey", icon: "✦" },
  { href: "/record", label: "Record", icon: "🎙" },
  { href: "/book", label: "My Book", icon: "📖" },
  { href: "/settings", label: "Voice", icon: "♪" },
];

export default function BottomNav() {
  const path = usePathname();
  return (
    <nav className="bottomnav" aria-label="App">
      {ITEMS.map((it) => (
        <Link key={it.href} href={it.href} className={path === it.href ? "active" : ""}>
          <span aria-hidden>{it.icon}</span>
          <small>{it.label}</small>
        </Link>
      ))}
    </nav>
  );
}
