import type { NextConfig } from "next";

/** Every address but those under /api/email/ (see headers() below). */
export const SITE_POLICY_PATHS = "/:path((?!api/email/).*)";

/** What the browser may let pages use: see headers() below. */
export const PERMISSIONS_POLICY = "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()";

const nextConfig: NextConfig = {
  // Standalone output produces a self-contained server bundle that the
  // Dockerfile copies into a minimal runtime image (no full node_modules).
  output: "standalone",
  // Shipped as packages in that bundle rather than folded into the
  // server's code: @prisma/adapter-pg and bcryptjs so the scripts in
  // scripts/ (housekeeping, and the `myreads` command's reset-password)
  // can import them, undici (lib/net-guard.ts) to load as Node does.
  serverExternalPackages: ["@prisma/adapter-pg", "bcryptjs", "undici"],
  // No "X-Powered-By: Next.js" on every response.
  poweredByHeader: false,
  // Next's image optimizer (/_next/image) is off: MyReads makes its own
  // smaller copies of covers (lib/covers.ts), held to its own pixel limit
  // (lib/picture-size.ts), and uses no next/image. Left on, it resized any
  // picture the server serves, at any of its sizes, for anyone who asked,
  // with sharp's own ceiling of 268 megapixels, and kept every copy on disk.
  images: { unoptimized: true },
  // The Docker build sets MYREADS_SKIP_TYPE_CHECK=1 to leave out the type
  // check, which is over half of `next build`'s time and changes nothing
  // in what is built. CI type-checks every change before it reaches main,
  // and `npm run build` still checks.
  typescript: {
    ignoreBuildErrors: process.env.MYREADS_SKIP_TYPE_CHECK === "1",
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          // No other site may show MyReads in a frame, where it could be
          // dressed up to trick a signed-in reader into clicking Delete.
          { key: "X-Frame-Options", value: "DENY" },
          // Browsers take each response for the type it says it is.
          { key: "X-Content-Type-Options", value: "nosniff" },
          // Once a browser has opened MyReads over https, it keeps to https
          // for a year, so a fake sign-in page can't be served over plain
          // http on a hostile network. Browsers ignore it over http (and
          // for addresses like 192.168.1.20), so an http-only home server
          // is unaffected. Not includeSubDomains: other apps may share the
          // domain.
          { key: "Strict-Transport-Security", value: "max-age=31536000" },
          // The camera (the barcode scanner) and location (the weather's
          // "use my location") only for MyReads' own pages; nothing else
          // it never uses.
          { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
          // A page MyReads opens in a new tab, or one that opens MyReads,
          // can't reach back into it through window.opener.
          { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
        ],
      },
      {
        // Everything but the monthly email's two pages, which send stricter
        // ones of their own (nothing runs or loads there, and the stop link's
        // key never goes out as a referrer). A header set here replaces one
        // of the same name that a route sets, so these must leave them be.
        // Pages get a full policy from proxy.ts instead, which replaces this
        // one; it stays for everything else the proxy doesn't see.
        source: SITE_POLICY_PATHS,
        headers: [
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
          // Links out (Find it at, catalogue pages) say which site the
          // reader came from, not which book page.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        ],
      },
      {
        // The font files in public/fonts (scripts/download-fonts.mjs), whose
        // names change with what's in them: a browser keeps each for good,
        // and needs no network to draw a face it has seen, offline too.
        source: "/fonts/:face/:file([^/]+\\.woff2)",
        headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
      },
    ];
  },
};

export default nextConfig;
