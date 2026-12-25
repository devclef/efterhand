// The top line of a screen (spec 22, design.md "Controls"): the wordmark and
// at most two links, or one action in place of the links. An optional note
// follows the wordmark on a full row of its own (spec 23, design.md "Header
// note"), so a screen reader hears the name and then its meaning.
//
// It knows no address and no words of its own, so it cannot link to a page
// that is not built.

import Link from "next/link";
import type { MouseEventHandler } from "react";

import styles from "./Header.module.css";

export interface HeaderLink {
  label: string;
  href: string;
}

/** One link or two. A third does not compile. */
export type HeaderLinks =
  | readonly [HeaderLink]
  | readonly [HeaderLink, HeaderLink];

export interface HeaderWordmark extends HeaderLink {
  /** Call `preventDefault()` in it to ask before leaving (Requirement 4.7). */
  onClick?: MouseEventHandler<HTMLAnchorElement>;
}

/** "Leave" while writing, "Back" while sealing. */
export interface HeaderAction {
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
}

export type HeaderProps = {
  wordmark: HeaderWordmark;
  /** A line under the wordmark. Leave it out for no extra markup. */
  note?: string;
} & (
  | {
      links: HeaderLinks;
      /** The accessible name of the group of links. */
      navLabel: string;
      action?: never;
    }
  | { action: HeaderAction; links?: never; navLabel?: never }
  | { action?: never; links?: never; navLabel?: never }
);

export function Header({
  wordmark,
  note,
  links,
  navLabel,
  action,
}: HeaderProps) {
  return (
    <header className={styles.header}>
      <Link
        href={wordmark.href}
        onClick={wordmark.onClick}
        className={`${styles.item} ${styles.brand}`}
      >
        {wordmark.label}
      </Link>
      {note ? <p className={styles.note}>{note}</p> : null}
      {links ? (
        <nav aria-label={navLabel} className={styles.links}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={styles.item}>
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
      {action ? (
        <button type="button" onClick={action.onClick} className={styles.item}>
          {action.label}
        </button>
      ) : null}
    </header>
  );
}
