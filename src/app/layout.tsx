import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Alegreya, Cinzel } from "next/font/google";
import "./globals.css";
import "./paper.css";
import "./design-system.css";
import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { BackToTop } from "@/components/content/BackToTop";
import { HoverGlowController } from "@/components/ui/HoverGlowController";
import { TimeZoneProvider } from "@/components/system/time-zone-provider";
import { LiveRefresh } from "@/components/system/live-refresh";
import { getViewerTimeZone } from "@/lib/time/viewer";
import { NAV_LINKS, SITE } from "@/lib/content/site-config";
import { getSiteSettings } from "@/lib/site/settings";
import { getLayoutConfig } from "@/lib/site/layout";
import { getSiteUrl } from "@/lib/env";

const siteUrl = getSiteUrl();

/**
 * Cinzel is the closest free match to the Trajan-style capitals on the official
 * Sea of Thieves site; Alegreya carries the body copy with an old-print feel
 * that stays readable at small sizes. Both are self-hosted by next/font at
 * build time, so there is no third-party request at runtime.
 */
const cinzel = Cinzel({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-cinzel",
  display: "swap",
});

const alegreya = Alegreya({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-alegreya",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: {
    default: SITE.name,
    template: `%s | ${SITE.name}`,
  },
  description: SITE.description,
  applicationName: SITE.name,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: siteUrl,
    siteName: SITE.name,
    title: SITE.name,
    description: SITE.description,
  },
  twitter: {
    card: "summary",
    title: SITE.name,
    description: SITE.description,
  },
  robots: { index: true, follow: true },
};

export default async function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  const [settings, layout, timeZone] = await Promise.all([
    getSiteSettings(),
    getLayoutConfig(),
    getViewerTimeZone(),
  ]);
  const flagByHref: Record<string, keyof typeof settings.features> = {
    "/events": "events",
    "/gallery": "gallery",
    "/announcements": "news",
  };
  const configuredOrder = layout.nav.order.filter((href) =>
    NAV_LINKS.some((link) => link.href === href),
  );
  const navOrder = [
    "/",
    ...configuredOrder.filter((href) => href !== "/" && href !== "/community"),
    "/community",
  ];
  const navLinks = NAV_LINKS.filter((link) => {
    const flag = flagByHref[link.href];
    return !flag || settings.features[flag];
  })
    .slice()
    .sort((a, b) => navOrder.indexOf(a.href) - navOrder.indexOf(b.href));

  return (
    <html lang="en" className={`${cinzel.variable} ${alegreya.variable}`}>
      <body className="flex min-h-dvh flex-col overflow-x-clip">
        <TimeZoneProvider initial={timeZone}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-canvas"
        >
          Skip to content
        </a>
        <SiteHeader navLinks={navLinks} />
        {layout.killSwitches.maintenanceMode ? (
          <div
            role="status"
            className="relative z-20 border-b border-brand/40 bg-surface-raised px-4 py-2.5 text-center text-xs text-content"
          >
            Maintenance mode is on — community sections are read-only right now. Staff members and Guardians can still manage content.
          </div>
        ) : null}
        <main id="main-content" className="flex-1">
          {children}
        </main>
        <SiteFooter navLinks={navLinks} />
        <HoverGlowController />
        <BackToTop />
        <LiveRefresh />
        </TimeZoneProvider>
      </body>
    </html>
  );
}
