//
// User-facing strings for the shared site footer (design.md "Copy", R12).
// Tone (tone.md) and neutrality (neutrality.md) apply.
//
// Plain readonly constants only. No JSX lives here.

import { BRAND } from "@/lib/brand";

export const UI_COPY = {
  /**
   * Strings for BrandedPage, the shared body of the not-found and error pages.
   * Calm and literal (tone.md): say what happened and what the reader can do.
   */
  branded: {
    /** The link to the home page, shown on every branded page. */
    homeLink: "Go to the home page",
    /** The link to /seal, shown on every branded page but /seal itself. */
    sealLink: "Seal a letter",
  },

  notFound: {
    /** The not-found heading. Spec 15 prototype wording (docs/design/15-flow). */
    heading: "No letter here",
    body: "This link does not match a letter. Check the link and try again.",
  },

  error: {
    heading: "This page could not be shown.",
    body: "Something failed while the page was loading. Try again in a moment, go to the home page, or seal a letter.",
    /** The control that asks the page to render again. */
    retry: "Try again",
  },

  /**
   * The root error boundary (app/global-error.tsx). It replaces the root
   * layout, so it carries its own document title.
   */
  globalError: {
    title: "Something failed",
    heading: "This page could not be shown.",
    body: "Something failed before the page could load. Try again in a moment, go to the home page, or seal a letter.",
    retry: "Try again",
  },

  /** The root loading state (app/loading.tsx). Calm and literal. */
  loading: {
    label: "Loading the page.",
  },

  footer: {
    /** The link to the How_Page. */
    how: "How a letter is sealed",
  },

  /**
   * Page titles and descriptions for the route metadata. Titles are unique per
   * route except the two not-found pages, which share "Not found". The root
   * layout adds " · " and the product name, so titles here omit it.
   */
  pageMeta: {
    seal: {
      title: "Seal a letter",
      description:
        "Write a letter to your future self, seal it, and open it on the date you choose.",
    },
    letter: {
      title: "Your letter",
      description:
        `A letter sealed with ${BRAND.name}. It stays closed until its opening date.`,
    },
    howItIsSealed: {
      title: "How a letter is sealed",
      description:
        `How an ${BRAND.name} letter is sealed, what it holds, and what ${BRAND.name} cannot read.`,
    },
    notFound: {
      title: "Not found",
      description: "This page does not exist, or the letter is not here.",
    },
  },
} as const;

export type UiCopy = typeof UI_COPY;
