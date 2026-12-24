import Link from "next/link";
import BookSpread from "@/components/BookSpread";
import ExportButtons from "@/components/ExportButtons";

export default function Book() {
  return (
    <main>
      <h2 className="section">Your keepsake book</h2>
      <p className="sub">Turn the pages — every chapter can also be heard in the storyteller's own voice.</p>
      <BookSpread />
      <div style={{ textAlign: "center", marginTop: 34 }}>
        <Link href="/record" className="btn">🎙️ Add the next chapter</Link>{" "}
        
      </div>
      <div style={{ marginTop: 28 }}><ExportButtons /></div>
    </main>
  );
}
