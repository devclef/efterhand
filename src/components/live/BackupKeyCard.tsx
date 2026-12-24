"use client";

import { Fragment, useId, useMemo } from "react";

import { browserTimeZone, formatLongDate } from "@/components/ui/letter-date";
import { WRITE_COPY } from "@/components/write/copy";
import { encodeQr, qrPath } from "@/lib/cards";
import card from "@/lib/cards/card.module.css";

import { keyGroups } from "./BackupFallback";
import { LIVE_COPY } from "./copy";
import { letterLinkText } from "./keepsake-files";
import live from "./live.module.css";

/**
 * The backup key card (spec 22, design.md "Cards"). It opens the letter on its
 * own after the opening date. It shows a QR code of
 * `{origin}/l/{letterId}#k={key without hyphens}`, the key in groups of four,
 * and the letter link as text for when the code cannot be scanned. Cards get
 * lost, so it shows no letter name.
 *
 * The key sits in the URL fragment, which browsers never send to the server.
 * The card makes no request, writes nothing to storage and logs nothing. It
 * is shown only after the writer asks for it on the sealed view.
 */

export interface BackupKeyCardProps {
  letterId: string;
  /** APP_ORIGIN without a trailing slash. */
  appOrigin: string;
  /** The printed key from formatBackupKey: 27 characters with hyphens. */
  keyText: string;
  /** The opening instant, an ISO 8601 string in UTC. Without it the card names no date. */
  opensAt?: string;
}

/**
 * The URL the card's QR code encodes: the letter link followed by the key in
 * the fragment, with the hyphens removed. Exported so a test can check it.
 */
export function backupKeyFragmentUrl(appOrigin: string, letterId: string, keyText: string): string {
  return `${letterLinkText(appOrigin, letterId)}#k=${keyText.replace(/-/g, "")}`;
}

export function BackupKeyCard({
  letterId,
  appOrigin,
  keyText,
  opensAt,
}: BackupKeyCardProps) {
  const headingId = useId();
  const linkText = letterLinkText(appOrigin, letterId);
  const qr = useMemo(
    () => qrPath(encodeQr(backupKeyFragmentUrl(appOrigin, letterId, keyText), "M")),
    [appOrigin, letterId, keyText],
  );
  const opensText = opensAt
    ? WRITE_COPY.backupCardOpens.replace(
        "{date}",
        formatLongDate(new Date(opensAt), browserTimeZone()),
      )
    : LIVE_COPY.backupCardWhat;

  return (
    <section
      className={`${card.card} ${card.page}`}
      aria-labelledby={headingId}
      data-live-backup-card
      data-surface="paper"
      data-paper=""
    >
      <h2 id={headingId} className={card.title}>
        {LIVE_COPY.backupCardTitle}
      </h2>
      <p className={card.date}>{opensText}</p>
      <div className={`${card.qr} ${card.qrKey}`} aria-hidden="true" data-live-backup-qr>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${qr.side} ${qr.side}`}
          shapeRendering="crispEdges"
          role="img"
        >
          <path fill="#000" d={qr.d} />
        </svg>
      </div>
      <div
        className={card.key}
        role="group"
        aria-label={LIVE_COPY.backupCardKeyLabel}
        translate="no"
        data-live-key
      >
        {keyGroups(keyText).map((group, index) => (
          <Fragment key={index}>
            {index > 0 ? " " : null}
            <span className={card.group}>{group}</span>
          </Fragment>
        ))}
      </div>
      <p className={card.muted}>{WRITE_COPY.backupCardKeep}</p>
      <p className={card.link} data-live-card-link>
        {linkText}
      </p>
      <div className={`${card.actions} ${live.noPrint}`}>
        <button
          type="button"
          className={card.button}
          onClick={() => window.print()}
          data-live-print
        >
          {LIVE_COPY.printCard}
        </button>
      </div>
    </section>
  );
}
