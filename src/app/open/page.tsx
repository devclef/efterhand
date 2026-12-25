import { LETTERS_COPY } from "@/components/letters/copy";
import { OpenLetter } from "@/components/letters/OpenLetter";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata(LETTERS_COPY.pageMeta, "/open");

/**
 * Open a letter at `/open` (spec 22). A server component that holds no letter
 * data. The screen's root carries `data-look="22"`.
 */
export default function OpenPage() {
  return <OpenLetter />;
}
