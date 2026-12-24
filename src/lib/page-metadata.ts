import type { Metadata } from "next";
import { BRAND } from "./brand";

/** The product name used as the Open Graph site name. */
export const SITE_NAME = BRAND.name;

/** The page-level fields a route provides for its metadata. */
export interface PageInfo {
  /** The page's own title, without the site name. */
  title: string;
  /** A one-sentence description in the product's voice. */
  description: string;
}

/**
 * The description of the landing page, as the owner set it (issue 4). It is
 * no longer built from the eyebrow, which goes.
 */
export const HOME_DESCRIPTION =
  "Seal what you believe today. When it opens, say what you remember before you read a word.";

/**
 * Builds the Next.js metadata for one page: title, description, and the
 * Open Graph and Twitter fields that link previews read.
 *
 * `page` is null for the landing page. Then no title is set, so the root
 * layout's default title (the brand name) stays the document title (the template
 * would otherwise add " · Efterhand" a second time), and the site description is used.
 *
 * `path` is the page's root-relative URL (for example "/demo"). Next.js
 * resolves it against `metadataBase` set in the root layout.
 */
export function pageMetadata(page: PageInfo | null, path: string): Metadata {
  const title = page?.title ?? SITE_NAME;
  const description = page?.description ?? HOME_DESCRIPTION;
  return {
    ...(page === null ? {} : { title: page.title }),
    description,
    openGraph: {
      title,
      description,
      url: path,
      images: ["/opengraph-image"],
      type: "website",
      siteName: SITE_NAME,
    },
    twitter: {
      card: "summary_large_image",
    },
  };
}
