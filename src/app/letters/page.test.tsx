import { NextRequest } from "next/server";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { middleware } from "@/middleware";

import LettersPage, { dynamic, metadata } from "./page";

const render = () => renderToStaticMarkup(<LettersPage />);

afterEach(() => vi.unstubAllEnvs());

describe("/letters", () => {
  it("starts locked in the new look, with one heading", () => {
    vi.stubEnv("RP_ID", "localhost");
    const html = render();
    expect(html.match(/data-look="22"/g)).toHaveLength(1);
    expect(html).toContain('data-screen="letters-locked"');
    expect(html.match(/<h1[\s>]/g)).toHaveLength(1);
    expect(html).toContain("Show my letters");
  });

  it("reads RP_ID on each request, and offers no passkey button without one", () => {
    expect(dynamic).toBe("force-dynamic");
    for (const empty of ["", "  "]) {
      vi.stubEnv("RP_ID", empty);
      const html = render();
      expect(html).not.toContain("Show my letters");
      expect(html).not.toContain("<button");
      expect(html).toMatch(/data-primary="" href="\/open">Open a letter</);
    }
    vi.stubEnv("RP_ID", "localhost");
    expect(render()).toContain("Show my letters");
  });

  it("has its own title and address, and stays out of search engines", () => {
    expect(metadata.title).toBe("Your letters");
    expect(metadata.openGraph?.url).toBe("/letters");
    expect(metadata.robots).toEqual({ index: false, follow: false });
  });

  it("sends no referrer", () => {
    const response = middleware(new NextRequest("https://letters.example/letters"));
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
  });
});
