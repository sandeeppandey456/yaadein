import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Yaadein — your life, in your voice",
    short_name: "Yaadein",
    description:
      "Record your life stories by answering gentle guided questions. Yaadein turns them into a beautiful book you can read and hear in your own voice.",
    id: "/",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#faf3e7",
    theme_color: "#faf3e7",
    lang: "en",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/apple-icon", sizes: "180x180", type: "image/png", purpose: "any" },
    ],
  };
}
