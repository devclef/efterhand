// The layout both not-found pages share (spec 22, design.md "No letter here",
// mockups/not-found.png): the wordmark, one heading and one line in the upper
// middle of a 420 px column, and the way on at the bottom.
//
// The error pages use it too (design.md "No letter here": errors "get this
// layout"), with a button that tries again in place of the link.
//
// No state and no data access. It knows no words or addresses of its own: the
// pages pass them in from copy.ts.

import { Button } from "@/components/shell/Button";
import { Header } from "@/components/shell/Header";
import { Page } from "@/components/shell/Page";
import { TextButton } from "@/components/shell/TextButton";

import { NOT_FOUND_COPY, ROUTES, type NotFoundAction, type RetryAction } from "./copy";
import styles from "./NotFoundView.module.css";

export interface NotFoundViewProps {
  heading: string;
  body: string;
  /** The one filled button: a link, or a button that tries again. */
  primary: NotFoundAction | RetryAction;
  /** A second way on below it, if the page has one. */
  secondary?: NotFoundAction;
  /**
   * How the second way on is drawn: an outlined button as wide as the filled
   * one ("Show my letters"), or an underlined link (the error pages). The
   * default is the link.
   */
  secondaryVariant?: "outlined" | "link";
  /** A link in the header beside the wordmark ("Your letters"), if any. */
  headerLink?: NotFoundAction;
}

export function NotFoundView({
  heading,
  body,
  primary,
  secondary,
  secondaryVariant = "link",
  headerLink,
}: NotFoundViewProps) {
  const wordmark = { label: NOT_FOUND_COPY.wordmark, href: ROUTES.home };
  return (
    <Page
      screen="not-found"
      layout="phone"
      header={
        headerLink ? (
          <Header wordmark={wordmark} links={[headerLink]} navLabel={NOT_FOUND_COPY.navLabel} />
        ) : (
          <Header wordmark={wordmark} />
        )
      }
    >
      <div className={styles.message}>
        <h1 className={styles.heading}>{heading}</h1>
        <p className={styles.body}>{body}</p>
      </div>
      <div className={styles.actions}>
        {"href" in primary ? (
          <Button variant="filled" href={primary.href}>
            {primary.label}
          </Button>
        ) : (
          <Button variant="filled" onClick={primary.onClick}>
            {primary.label}
          </Button>
        )}
        {secondary && secondaryVariant === "outlined" ? (
          <Button variant="outlined" href={secondary.href} data-secondary="">
            {secondary.label}
          </Button>
        ) : null}
        {secondary && secondaryVariant === "link" ? (
          <TextButton href={secondary.href}>{secondary.label}</TextButton>
        ) : null}
      </div>
    </Page>
  );
}
