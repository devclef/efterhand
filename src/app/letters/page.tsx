import type { Metadata } from "next";

import { LETTERS_COPY } from "@/components/letters/copy";
import { LETTERS_HREF } from "@/components/letters/routes";
import { YourLetters } from "@/components/letters/YourLetters";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata: Metadata = {
  ...pageMetadata(LETTERS_COPY.list.pageMeta, LETTERS_HREF),
  robots: { index: false, follow: false },
};

/**
 * Your letters at `/letters` (spec 22). A server component that holds no letter
 * data. It reads RP_ID at request time. When RP_ID is empty the screen offers
 * no passkey button.
 */
export const dynamic = "force-dynamic";

export default function LettersPage() {
  return <YourLetters rpId={(process.env.RP_ID ?? "").trim()} />;
}
