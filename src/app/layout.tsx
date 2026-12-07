import type { Metadata } from "next";
import { Geist_Mono, Readex_Pro } from "next/font/google";
import "./globals.css";

import { LocaleProvider } from "@/i18n/client";
import { dirOf } from "@/i18n/config";
import { common } from "@/i18n/messages/common";
import { getI18n, getLocale } from "@/i18n/server";

// One family for English and Arabic: Readex Pro was drawn for both scripts.
const readexPro = Readex_Pro({
  variable: "--font-readex-pro",
  subsets: ["latin", "arabic"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export async function generateMetadata(): Promise<Metadata> {
  const { m } = await getI18n(common);
  return {
    title: `${m.brandName} | ${m.brandTagline}`,
    description: m.metaDescription,
    manifest: "/site.webmanifest",
    icons: {
      icon: [
        { url: "/favicon.ico", sizes: "any" },
        { url: "/brand/nabta-icon-192-v2.png", sizes: "192x192", type: "image/png" },
        { url: "/brand/nabta-icon-512-v2.png", sizes: "512x512", type: "image/png" },
      ],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
    },
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const locale = await getLocale();
  return (
    <html
      className={`${readexPro.variable} ${geistMono.variable} h-full antialiased`}
      dir={dirOf(locale)}
      lang={locale}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">
        <LocaleProvider locale={locale}>{children}</LocaleProvider>
      </body>
    </html>
  );
}
