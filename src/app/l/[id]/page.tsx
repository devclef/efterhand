import { notFound } from "next/navigation";
import { LiveLetter } from "@/components/live/LiveLetter";
import { isLetterId } from "@/lib/seal-format";
import { pageMetadata } from "@/lib/page-metadata";
import { UI_COPY } from "@/components/ui/copy";
import type { Metadata } from "next";

/**
 * Title and description for one letter. The og url is the letter's own path
 * when the segment is a valid letter ID, so a link preview points at that
 * letter.
 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const path = isLetterId(id) ? `/l/${id}` : "/l";
  return pageMetadata(UI_COPY.pageMeta.letter, path);
}

/**
 * The Letter_Page at `/l/[id]` (spec 06 task 8, R17.1, R17.13, design.md
 * "Letter_Page").
 *
 * A server component. It awaits `params`, and calls `notFound()` unless the
 * segment is a letter ID (`isLetterId`). It renders the letter flow and passes
 * it APP_ORIGIN for the calendar file. Still sealed and Unlock have the new
 * look (spec 22) and draw their own header. Remember and the reveal bring the
 * plain Scene shell with them (`CeremonyFlow`), so the page loads no Scene code
 * for a letter that is still sealed.
 *
 * It imports no crypto module and no database module. The letter ID comes only
 * from this URL segment, after its shape is checked. The client flow fetches
 * the letter and the secret through the existing routes.
 */
export default async function LetterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  if (!isLetterId(id)) {
    notFound();
  }

  const appOrigin = (process.env.APP_ORIGIN ?? "").trim().replace(/\/+$/, "");
  return <LiveLetter letterId={id} appOrigin={appOrigin} />;
}
