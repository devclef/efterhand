"use client";

// The error boundary below the root layout, in the new look (spec 22, design.md
// "No letter here": errors get the not-found layout). One heading, one line
// that says what happened and what to do, a filled button that tries again and
// a link home. It never renders the error message or the digest: those can
// carry internal detail.

import { ERROR_COPY, ROUTES } from "@/components/not-found/copy";
import { NotFoundView } from "@/components/not-found/NotFoundView";

export type ErrorPageProps = {
  error: Error & { digest?: string };
  reset: () => void;
};

const copy = ERROR_COPY.page;

export default function ErrorPage({ reset }: ErrorPageProps) {
  return (
    <NotFoundView
      heading={copy.heading}
      body={copy.body}
      primary={{ label: copy.retry, onClick: () => reset() }}
      secondary={{ label: copy.home, href: ROUTES.home }}
    />
  );
}
