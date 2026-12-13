import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono, Instrument_Serif } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/providers";

// Workshop type system (see DESIGN.md): Geist for the interface, Geist Mono
// for identifiers and code, Instrument Serif for a handful of display
// headlines on the marketing and auth surfaces only.
const geist = Geist({
  variable: "--font-sans",
  display: "swap",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-mono",
  display: "swap",
  subsets: ["latin"],
});

const instrumentSerif = Instrument_Serif({
  variable: "--font-display",
  display: "swap",
  weight: "400",
  style: ["normal", "italic"],
  subsets: ["latin"],
});

// Production uses the stable production domain, not the per-deployment
// VERCEL_URL; localhost is only the fallback for local development.
const siteUrl = process.env.NEXT_PUBLIC_SITE_URL
  ? process.env.NEXT_PUBLIC_SITE_URL
  : process.env.VERCEL_ENV === "production" &&
      process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : process.env.VERCEL_URL
      ? `https://${process.env.VERCEL_URL}`
      : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: "Forge — project management where your code lives",
    template: "%s · Forge",
  },
  description:
    "Forge brings GitHub issues, pull requests, commits and team workflow into one calm, keyboard-first workspace. Your project management should live where your code already lives.",
  applicationName: "Forge",
  openGraph: {
    title: "Forge",
    description:
      "GitHub, redesigned as a team workspace. Issues, pull requests, tasks and activity in one place.",
    url: siteUrl,
    siteName: "Forge",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Forge",
    description: "GitHub, redesigned as a team workspace.",
  },
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F4F1E9" },
    { media: "(prefers-color-scheme: dark)", color: "#181A17" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${geist.variable} ${geistMono.variable} ${instrumentSerif.variable} font-sans`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
