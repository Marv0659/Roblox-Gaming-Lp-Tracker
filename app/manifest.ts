import type { MetadataRoute } from "next";

/** Lets phones add the app to the home screen with its own name and icon. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Dethrone",
    short_name: "Dethrone",
    description: "Our private ranked ladder.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#0b1020",
    theme_color: "#0b1020",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
