import type { Metadata, Viewport } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { AppPrefsProvider } from "@/lib/i18n/I18nProvider";
import { StagedFilesProvider } from "@/lib/tools/StagedFilesContext";
import { MobileTabBar, Navbar } from "@/components/layout/Navbar";
import { Footer } from "@/components/layout/Footer";
import { CommandPalette } from "@/components/layout/CommandPalette";
import { PwaRegistrar } from "@/components/layout/PwaRegistrar";
import { ShortcutsOverlay } from "@/components/layout/ShortcutsOverlay";
import { RemindersProvider } from "@/lib/reminders/RemindersProvider";
import { RemindersHost } from "@/components/reminders/RemindersHost";
import { UpdatePrompt } from "@/components/updates/UpdatePrompt";

// Plus Jakarta Sans: drawn for Jakarta, friendly and legible at UI sizes.
const inter = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-mono",
  display: "swap",
});

const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "FormaKnot by IWNOTS — Free Universal File Converter, Compressor & PDF Studio",
    template: "%s | FormaKnot",
  },
  description:
    "Convert, compress, edit, and automate PDF, Office documents, images, video, and audio with zero daily paywalls, target file-size compression, and browser-first privacy — by IWNOTS.",
  manifest: "/manifest.webmanifest",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    type: "website",
    siteName: "FormaKnot by IWNOTS",
    title: "FormaKnot by IWNOTS — Universal File Converter, Compressor & PDF Studio",
    description:
      "Browser-first privacy, exact KB/MB target compression, PDF studio, and multi-step pipelines with zero daily limits.",
    url: SITE_URL,
  },
  twitter: {
    card: "summary_large_image",
    title: "FormaKnot by IWNOTS — Universal Converter & Compressor",
    description:
      "Convert, compress, and chain PDF, Office, image, video, and audio tasks without paywalls.",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" suppressHydrationWarning className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <head>
        {/* Resolve theme before first paint: saved choice, else the system setting. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{var t=localStorage.getItem("formaknot_theme");if(t==="dark"||(!t&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}catch(e){}`,
          }}
        />
      </head>
      <body className="min-h-screen flex flex-col bg-canvas text-fg antialiased pb-[calc(3.5rem+env(safe-area-inset-bottom))] lg:pb-[env(safe-area-inset-bottom)]">
        <AppPrefsProvider>
          <StagedFilesProvider>
            <RemindersProvider>
            <Navbar />
            <main className="flex-1">{children}</main>
            <Footer />
            <MobileTabBar />
            <CommandPalette />
            <ShortcutsOverlay />
            <PwaRegistrar />
            <RemindersHost />
            <UpdatePrompt />
            </RemindersProvider>
          </StagedFilesProvider>
        </AppPrefsProvider>
      </body>
    </html>
  );
}
