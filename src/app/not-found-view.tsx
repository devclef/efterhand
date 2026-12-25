// The layout both not-found pages share (spec 22, design.md "No letter here",
// mockups/not-found.png): the wordmark, one heading and one line in the middle
// of a 420 px column, and the way on at the bottom.
//
// A server component with no state and no data access. It knows no words or
// addresses of its own: the pages pass them in from not-found-copy.ts.

import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";

import { NOT_FOUND_COPY, ROUTES, type NotFoundAction } from "./not-found-copy";
import styles from "./not-found.module.css";

export interface NotFoundViewProps {
  heading: string;
  body: string;
  /** The one filled button. */
  primary: NotFoundAction;
  /** An underlined link below it, if the page has one. */
  secondary?: NotFoundAction;
}

export function NotFoundView({ heading, body, primary, secondary }: NotFoundViewProps) {
  return (
    <Page
      screen="not-found"
      layout="phone"
      header={<Header wordmark={{ label: NOT_FOUND_COPY.wordmark, href: ROUTES.home }} />}
    >
      <div className={styles.message}>
        <h1 className={styles.heading}>{heading}</h1>
        <p className={styles.body}>{body}</p>
      </div>
      <div className={styles.actions}>
        <Button variant="filled" href={primary.href}>
          {primary.label}
        </Button>
        {secondary ? <TextButton href={secondary.href}>{secondary.label}</TextButton> : null}
      </div>
    </Page>
  );
}
