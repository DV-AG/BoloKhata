import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BoloKhata",
    short_name: "BoloKhata",
    description: "Bolo, aur khata likh jaaye. A voice-first ledger for Indian small businesses.",
    start_url: "/",
    display: "standalone",
    background_color: "#fbf6ee",
    theme_color: "#1f5c4a",
    lang: "hi-IN",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
  };
}
