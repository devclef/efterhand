// Not-found page for `/l/[id]`, shown when the page calls `notFound()` because
// the segment is not a letter ID (spec 22, design.md "No letter here"). Next.js
// answers it with HTTP 404.
//
// A server component with no state and no data access. It makes no request and
// imports no crypto or database module. It links only to routes that are
// built: until `/open` is, the filled button goes to the home page, and until
// `/letters` is, there is no "Show my letters" button and no "Your letters"
// header link. "Show my letters" is an outlined button as wide as the filled
// one (mockups/not-found.png).

import { BUILT_ROUTES, letterNotFoundActions, NOT_FOUND_COPY } from "@/components/not-found/copy";
import { NotFoundView } from "@/components/not-found/NotFoundView";
import { UI_COPY } from "@/components/ui/copy";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata(UI_COPY.pageMeta.notFound, "/");

const copy = NOT_FOUND_COPY.letter;

export default function LetterNotFound() {
  return (
    <NotFoundView
      heading={copy.heading}
      body={copy.body}
      secondaryVariant="outlined"
      {...letterNotFoundActions(BUILT_ROUTES)}
    />
  );
}
