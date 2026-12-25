import { describe, expect, it } from "vitest";
import { BRAND_COPY } from "../components/brand/copy";
import { BRAND } from "./brand";
import { HOME_DESCRIPTION, SITE_NAME, pageMetadata } from "./page-metadata";

/** Spec 23's site description (.kiro/specs/23-in-hindsight/design.md). */
const NEW_DESCRIPTION =
  "Write a letter to yourself about what is true today. Seal it, and open it on a date you choose.";

describe("pageMetadata", () => {
  const page = {
    title: "How it is sealed",
    description: "The cryptography in plain words.",
  };

  it("sets the page title and description", () => {
    const meta = pageMetadata(page, "/how-it-is-sealed");
    expect(meta.title).toBe("How it is sealed");
    expect(meta.description).toBe("The cryptography in plain words.");
  });

  it("returns the full Open Graph set", () => {
    const og = pageMetadata(page, "/how-it-is-sealed").openGraph;
    expect(og).toEqual({
      title: "How it is sealed",
      description: "The cryptography in plain words.",
      url: "/how-it-is-sealed",
      images: ["/opengraph-image"],
      type: "website",
      siteName: SITE_NAME,
    });
  });

  it("uses spec 23's site description for the landing page (23-in-hindsight)", () => {
    expect(HOME_DESCRIPTION).toBe(NEW_DESCRIPTION);
    expect(HOME_DESCRIPTION).not.toBe(
      "Seal what you believe today. When it opens, say what you remember before you read a word.",
    );
    expect(HOME_DESCRIPTION).not.toContain("Your past self returns with the receipts.");
  });

  it("no longer carries the retired eyebrow", () => {
    expect(HOME_DESCRIPTION).not.toContain(BRAND_COPY.eyebrow);
    expect(HOME_DESCRIPTION).not.toContain("resurrected");
  });

  it("uses HOME_DESCRIPTION for the landing page when there is no page info", () => {
    const meta = pageMetadata(null, "/");
    expect(meta.description).toBe(HOME_DESCRIPTION);
    expect(meta.openGraph?.description).toBe(HOME_DESCRIPTION);
    expect(meta.description).toBe(NEW_DESCRIPTION);
    expect(meta.openGraph?.description).toBe(NEW_DESCRIPTION);
    expect(meta.title).toBeUndefined();
  });

  it("uses the brand name as the site name", () => {
    expect(SITE_NAME).toBe(BRAND.name);
  });

  it("returns a summary_large_image Twitter card", () => {
    expect(pageMetadata(page, "/how-it-is-sealed").twitter).toEqual({
      card: "summary_large_image",
    });
  });

  it("passes the given path through as the Open Graph url", () => {
    expect(pageMetadata(page, "/l/abc").openGraph?.url).toBe("/l/abc");
  });
});
