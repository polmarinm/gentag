import type { MetadataRoute } from "next";

/** What Gentag looks like once it is on the home screen: an app, not a page. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Gentag",
    short_name: "Gentag",
    description: "Learn a language by repeating real texts until they're yours.",
    id: "/",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fffdf8",
    theme_color: "#fffdf8",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
