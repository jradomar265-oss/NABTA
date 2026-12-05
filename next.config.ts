import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A dev server for design work builds into its own folder, so it never touches the build a running server uses.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@napi-rs/canvas", "pdfjs-dist", "tesseract.js"],
  experimental: {
    // Lesson materials allow up to 5 MB; leave room for multipart overhead.
    serverActions: {
      bodySizeLimit: "6mb",
    },
    // Session-scale client Router Cache: route segments stay warm between client
    // navigations and are invalidated by revalidatePath/actions. This is bounded
    // to one hour and is per browser session/memory, not shared or persistent.
    staleTimes: {
      dynamic: 3600,
      static: 3600,
    },
  },
};

export default nextConfig;

