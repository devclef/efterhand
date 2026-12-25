import { HomeScreen } from "@/components/home/HomeScreen";
import { pageMetadata } from "@/lib/page-metadata";

/** Home keeps the site title and description (see pageMetadata). */
export const metadata = pageMetadata(null, "/");

/** Rendered per request, like the root layout around it, never at build time. */
export const dynamic = "force-dynamic";

/**
 * Home, `/` (spec 22, design.md "Home"). A server component that needs no
 * JavaScript to show or to use: no crypto, no API and no database import. It
 * has its own footer, so globals.css hides the shared one from the root layout.
 */
export default function Home() {
  return <HomeScreen />;
}
