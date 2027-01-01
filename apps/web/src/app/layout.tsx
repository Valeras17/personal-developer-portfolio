import type { Metadata, Viewport } from "next";
import { IBM_Plex_Sans, Space_Grotesk } from "next/font/google";
import type { ReactNode } from "react";
import { DEFAULT_SITE_DESCRIPTION, DEFAULT_SITE_NAME, SITE_LOCALE } from "@/lib/seo";
import { getPublicSiteUrl } from "@/lib/site-config";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-display",
  display: "swap",
});

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-body",
  display: "swap",
});

export const dynamic = "force-dynamic";

export const viewport: Viewport = {
  themeColor: "#f8fafc",
};

export function generateMetadata(): Metadata {
  const siteOrigin = getPublicSiteUrl();
  return {
    metadataBase: new URL(siteOrigin),
    applicationName: DEFAULT_SITE_NAME,
    title: {
      default: DEFAULT_SITE_NAME,
      template: `%s | ${DEFAULT_SITE_NAME}`,
    },
    description: DEFAULT_SITE_DESCRIPTION,
    openGraph: {
      type: "website",
      locale: SITE_LOCALE,
      url: `${siteOrigin}/`,
      siteName: DEFAULT_SITE_NAME,
      title: DEFAULT_SITE_NAME,
      description: DEFAULT_SITE_DESCRIPTION,
    },
    twitter: {
      card: "summary",
      title: DEFAULT_SITE_NAME,
      description: DEFAULT_SITE_DESCRIPTION,
    },
    robots: {
      index: true,
      follow: true,
    },
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${spaceGrotesk.variable} ${ibmPlexSans.variable}`}>
      <body>
        <a href="#main-content" className="skip-link">
          Skip to main content
        </a>
        {children}
      </body>
    </html>
  );
}
