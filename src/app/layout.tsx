import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MakanLah — MUIS-Verified Group Makan Decisions",
  description:
    "Singapore's AI group makan concierge with silent MUIS Halal hard-locks, real-time banter detection, and 3D fly-to consensus polls.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#06090e",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-[100dvh] bg-[#06090e] text-slate-100 font-sans antialiased selection:bg-emerald-500/30 selection:text-emerald-200 overflow-x-hidden">
        <div className="relative min-h-[100dvh] w-full bg-makan-ambient flex flex-col md:items-center md:justify-center">
          <div
            aria-hidden="true"
            className="pointer-events-none fixed inset-0 bg-makan-grid opacity-40"
          />
          <div className="relative z-10 w-full flex-1 flex flex-col md:items-center md:justify-center">
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
