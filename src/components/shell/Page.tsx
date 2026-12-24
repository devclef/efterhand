// The root of every screen in the new look (spec 22, design.md "Look").
//
// It sets the hooks tools/qa reads, the page width and the side padding. The
// words and controls all come from the screen that uses it.

import type { ReactNode } from "react";

import styles from "./Page.module.css";

/** The screen names in design.md, "Check hooks and new layout rules". */
export type ScreenName =
  | "home"
  | "letter"
  | "questions"
  | "numbers"
  | "seal"
  | "confirm"
  | "failed"
  | "backup-only"
  | "sealed"
  | "letters-locked"
  | "letters"
  | "open"
  | "waiting"
  | "unlock"
  | "remember"
  | "reveal"
  | "not-found"
  | "how";

/**
 * `phone` keeps the whole page, header included, in one 420 px column on a
 * desktop. The others set the width of the main column, and their header,
 * footer and bottom bar span up to 1184 px.
 */
export type PageLayout = "phone" | "writing" | "reading" | "reveal" | "home";

export interface PageProps {
  screen: ScreenName;
  layout: PageLayout;
  /** Only for the screens design.md marks "fits". */
  fits?: boolean;
  header?: ReactNode;
  footer?: ReactNode;
  /** Stays at the bottom of the window while the page scrolls. */
  bottomBar?: ReactNode;
  children: ReactNode;
}

export function Page({
  screen,
  layout,
  fits = false,
  header,
  footer,
  bottomBar,
  children,
}: PageProps) {
  return (
    <div
      className={`${styles.page} ${styles[layout]}`}
      data-look="22"
      data-screen={screen}
      data-fits={fits ? "" : undefined}
    >
      {header ? <div className={styles.frame}>{header}</div> : null}
      <main className={styles.main}>{children}</main>
      {footer ? <div className={styles.frame}>{footer}</div> : null}
      {bottomBar ? (
        <div className={styles.bar}>
          <div className={styles.frame}>{bottomBar}</div>
        </div>
      ) : null}
    </div>
  );
}
