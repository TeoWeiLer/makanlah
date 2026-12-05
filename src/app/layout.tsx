import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "MakanLah! — Group Makan Made Easy",
  description:
    "Effortless group makan decisions in Singapore with MUIS-verified halal options, vegetarian filters, and interactive 3D maps.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  themeColor: "#FAF6F0",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&family=Poppins:wght@400;500;600;700;800&display=swap"
          rel="stylesheet"
        />
      </head>
      <body
        suppressHydrationWarning
        className="min-h-[100dvh] bg-[#FAF6F0] md:bg-[#F2EAE0] text-[#1F1A17] font-sans antialiased selection:bg-[#E04F26]/15 selection:text-[#B33714] overflow-x-hidden"
      >
        <div className="relative min-h-[100dvh] w-full flex flex-col md:items-center md:justify-center">
          <div className="relative z-10 w-full flex-1 flex flex-col md:items-center md:justify-center">
            {children}
          </div>
        </div>
      </body>
    </html>
  );
}
