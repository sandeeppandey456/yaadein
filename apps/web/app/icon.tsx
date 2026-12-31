import { ImageResponse } from "next/og";

export const size = { width: 512, height: 512 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#faf3e7", border: "24px solid #b3541e", borderRadius: 96, fontSize: 280, color: "#b3541e", fontFamily: "Georgia, serif" }}>
        📖
      </div>
    ),
    { ...size }
  );
}
