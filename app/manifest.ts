import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Turnpot: savings circles",
    short_name: "Turnpot",
    description: "Ajo / Esusu savings circles that keep their own books. Testnet demo.",
    start_url: "/me",
    display: "standalone",
    background_color: "#f4eee2",
    theme_color: "#161f48",
    icons: [
      { src: "/pwa-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png" },
      { src: "/pwa-icon/512", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
