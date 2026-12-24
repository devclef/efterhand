// The one line at the end of Home and How it is sealed (spec 22, design.md
// "Controls"). Its links and words come from the page.

import Link from "next/link";

import styles from "./Footer.module.css";

export interface FooterLink {
  label: string;
  href: string;
}

export interface FooterProps {
  links: readonly FooterLink[];
  /** The accessible name of the group of links. */
  navLabel: string;
  licence: string;
}

export function Footer({ links, navLabel, licence }: FooterProps) {
  return (
    <footer className={styles.footer}>
      {links.length > 0 ? (
        <nav aria-label={navLabel} className={styles.links}>
          {links.map((link) => (
            <Link key={link.href} href={link.href} className={styles.link}>
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
      <span className={styles.licence}>{licence}</span>
    </footer>
  );
}
