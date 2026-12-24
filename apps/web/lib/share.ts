/** WhatsApp sharing helpers: wa.me deep links + Web Share API fallback. */

export function waMeUrl(text: string, phone?: string) {
  const digits = (phone || "").replace(/\D/g, "");
  const base = digits ? `https://wa.me/${digits}` : "https://wa.me/";
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function chapterShareText(title: string, summary?: string, url?: string) {
  const link = url || (typeof window !== "undefined" ? window.location.href : "");
  return `📖 “${title}” — a chapter from our Yaadein family book.` +
    (summary ? `\n\n${summary}` : "") +
    `\n\nRead & listen here: ${link}`;
}

export function bookShareText(title: string, url?: string) {
  const link = url || (typeof window !== "undefined"
    ? `${window.location.origin}/book` : "");
  return `📖 “${title}” — our family's stories, in their own voice, on Yaadein.\n\n${link}`;
}

export function inviteShareText(inviteUrl: string, bookTitle?: string) {
  return `🙏 You're invited to our Yaadein family book${bookTitle ? ` “${bookTitle}”` : ""} — ` +
    `read, listen and suggest questions:\n\n${inviteUrl}`;
}

/** Native share sheet when available (mobile), else open WhatsApp. */
export async function shareText(text: string, title = "Yaadein") {
  if (typeof navigator !== "undefined" && navigator.share) {
    try { await navigator.share({ title, text }); return "shared"; }
    catch { /* user cancelled — fall through to WhatsApp */ }
  }
  window.open(waMeUrl(text), "_blank", "noopener");
  return "whatsapp";
}
