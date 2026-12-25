// The page for any address that matches no route (spec 22, design.md "No
// letter here"). Next.js answers it with HTTP 404.
//
// A server component: no state, no data access, no crypto. Every word comes
// from src/components/not-found/copy.ts.

import { NOT_FOUND_COPY, ROUTES } from "@/components/not-found/copy";
import { NotFoundView } from "@/components/not-found/NotFoundView";
import { UI_COPY } from "@/components/ui/copy";
import { pageMetadata } from "@/lib/page-metadata";

export const metadata = pageMetadata(UI_COPY.pageMeta.notFound, "/");

const copy = NOT_FOUND_COPY.page;

export default function NotFound() {
  return (
    <NotFoundView
      heading={copy.heading}
      body={copy.body}
      primary={{ label: copy.home, href: ROUTES.home }}
    />
  );
}
