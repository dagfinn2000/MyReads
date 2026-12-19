import type { MetadataRoute } from "next";
import { LOG_PAGES_HREF } from "@/lib/shortcuts";

/**
 * PWA web app manifest — makes the app installable on a phone home screen
 * (handy since barcode-scanning books is naturally a phone flow), and with
 * the service worker (public/sw.js) it opens offline too. Served at
 * /manifest.webmanifest; the middleware exempts it from auth.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MyReads",
    short_name: "MyReads",
    description: "Personal self-hosted library and reading tracker",
    // The root route sends each reader to their chosen start page.
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#1e293b",
    theme_color: "#1e293b",
    // Long-press the home-screen icon → log pages in the book read last
    // (Now reading's #log, which works offline too), jump straight into
    // bookstore mode, or to the books being read.
    shortcuts: [
      {
        name: "Log pages",
        short_name: "Log",
        description: "Log where you are in the book you’re reading",
        url: LOG_PAGES_HREF,
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Now reading",
        short_name: "Reading",
        url: "/reading",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Do I own this?",
        short_name: "Check",
        url: "/books/check",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
      {
        name: "Add a book",
        short_name: "Add",
        url: "/books/new",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" }],
      },
    ],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icons/icon-maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
