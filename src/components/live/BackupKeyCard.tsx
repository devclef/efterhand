"use client";

import { Fragment, useId, useMemo } from "react";

import { browserTimeZone, formatLongDate } from "@/components/ui/letter-date";
import { WRITE_COPY } from "@/components/write/copy";
import { encodeQr, qrPath } from "@/lib/cards";
import { cardImageFileName } from "@/lib/cards/card-image";
import card from "@/lib/cards/card.module.css";
import { useSaveImage } from "@/lib/cards/use-save-image";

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
 * The card makes no request with it, writes nothing to storage and logs nothing.
 * "Save as an image" paints the card in the browser and saves it as a PNG file
 * whose name does not hold the key. The card is shown only after the writer asks for it on the sealed view.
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
  const groups = keyGroups(keyText);
  const image = useSaveImage(
    {
      title: LIVE_COPY.backupCardTitle,
      opens: opensText,
      qr,
      // Three groups, then the rest, as card.module.css breaks them.
      keyLines: [groups.slice(0, 3).join(" "), groups.slice(3).join(" ")],
      hint: WRITE_COPY.backupCardKeep,
      link: linkText,
    },
    cardImageFileName("backup-key-card", letterId),
  );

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
        {groups.map((group, index) => (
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
        <button
          type="button"
          className={card.button}
          onClick={(event) => void image.save(event.currentTarget.closest("section"))}
          data-live-save-image
        >
          {WRITE_COPY.saveImage}
        </button>
      </div>
      <p className={`${card.status} ${live.noPrint}`} role="status" data-live-save-status>
        {image.failed ? WRITE_COPY.saveImageFailed : ""}
      </p>
    </section>
  );
}

/**
 * The same card for a letter that is not sealed yet, for print only. The server
 * gives the letter its ID while it seals, so here there is no link and no code:
 * only the title, the key and how to keep it. The screen that uses it hides it
 * on screen. It has no `data-live-key`, which marks the one key on the screen.
 */
export function UnsealedBackupKeyCard({ keyText }: Pick<BackupKeyCardProps, "keyText">) {
  return (
    <section
      className={`${card.card} ${card.page}`}
      data-live-print-card=""
      data-surface="paper"
      data-paper=""
    >
      <h2 className={card.title}>{LIVE_COPY.backupCardTitle}</h2>
      <div className={card.key} translate="no">
        {keyGroups(keyText).map((group, index) => (
          <Fragment key={index}>
            {index > 0 ? " " : null}
            <span className={card.group}>{group}</span>
          </Fragment>
        ))}
      </div>
      <p className={card.muted}>{WRITE_COPY.backupCardKeep}</p>
    </section>
  );
}
