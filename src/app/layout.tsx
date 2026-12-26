import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import localFont from "next/font/local";
import "./globals.css";
import { BRAND } from "@/lib/brand";
import { HOME_DESCRIPTION } from "@/lib/page-metadata";

// Efterhand's one typeface, Geist (spec 22, design.md "Type"), self-hosted via
// next/font/local: a build-time local import that bundles the woff2 file and
// serves it from the app's own origin. It emits a <style> tag (allowed by
// style-src 'unsafe-inline') and a font file from 'self' (allowed by font-src
// 'self'); it makes no remote font request, so the strict CSP is satisfied.
// One variable file covers the full weight range. See src/app/fonts/NOTE.md.
const geist = localFont({
  src: "./fonts/Geist-Variable.woff2",
  variable: "--font-geist",
  weight: "100 900",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "Segoe UI", "Roboto", "sans-serif"],
});

const FALLBACK_ORIGIN = "http://localhost:3000";

/**
 * Site-wide metadata. Runs per request so APP_ORIGIN is read from the
 * environment at runtime, not frozen at build time. Pages set their own title
 * through the template; metadataBase makes relative Open Graph URLs absolute.
 */
export async function generateMetadata(): Promise<Metadata> {
  const origin = (process.env.APP_ORIGIN ?? "").trim().replace(/\/+$/, "");
  return {
    metadataBase: new URL(origin || FALLBACK_ORIGIN),
    title: {
      default: BRAND.name,
      template: `%s · ${BRAND.name}`,
    },
    description: HOME_DESCRIPTION,
    icons: {
      icon: "/icon.svg",
      apple: "/apple-icon",
    },
  };
}

/**
 * Viewport settings. `interactiveWidget: "resizes-content"` makes the on-screen
 * keyboard shrink the layout viewport instead of covering the page, so a focused
 * field stays in view on small phones.
 */
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  interactiveWidget: "resizes-content",
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  // Reading the per-request nonce the middleware set opts this layout into
  // dynamic rendering. That is what makes Next.js inject the matching nonce
  // onto every inline bootstrap script it emits, so the strict
  // `script-src 'self' 'nonce-...'` CSP permits them instead of blocking them.
  // Statically prerendered pages bake un-nonced inline scripts at build time,
  // which the browser's CSP then refuses; dynamic rendering avoids that.
  await headers();

  return (
    <html lang="en" className={geist.variable}>
      {/* Every page brings its own header and footer (src/components/shell). */}
      <body>{children}</body>
    </html>
  );
}
