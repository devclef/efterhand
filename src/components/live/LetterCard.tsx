"use client";

import { useId, useMemo } from "react";

import { browserTimeZone, formatLongDate } from "@/components/ui/letter-date";
import type { WaxColour } from "@/components/wax/params";
import { Wax } from "@/components/wax/Wax";
import { WRITE_COPY } from "@/components/write/copy";
import { encodeQr, qrPath, letterCardSvg } from "@/lib/cards";
import card from "@/lib/cards/card.module.css";
import { formatFingerprint } from "@/lib/seal-format";

import { LIVE_COPY } from "./copy";
import { downloadTextFile, letterCardFileName, letterLinkText } from "./keepsake-files";
import live from "./live.module.css";

/** The wax on the card, in CSS pixels. */
const WAX_SIZE = 88;

/**
 * The letter card (spec 22, design.md "Cards"): the letter's wax, its opening
 * date, a QR code of the letter link, the link as text and the Fingerprint.
 * Cards get lost, so it shows no key and no letter name, and the QR code holds
 * only `{origin}/l/{letterId}`.
 *
 * The buttons are hidden in print through `.noPrint`. "Save the card as an
 * image" builds the picture in the browser and saves it as a file.
 */

export interface LetterCardProps {
  letterId: string;
  /** APP_ORIGIN without a trailing slash. */
  appOrigin: string;
  /** The opening instant, an ISO 8601 string in UTC. */
  opensAt: string;
  /** The sealing Fingerprint: 64 lowercase hex characters, from the seal response. */
  envelopeHash: string;
  /** The letter's wax. Letters sealed before wax colours existed have none and show red. */
  wax?: WaxColour | null;
}

export function LetterCard({
  letterId,
  appOrigin,
  opensAt,
  envelopeHash,
  wax,
}: LetterCardProps) {
  const headingId = useId();
  const linkText = letterLinkText(appOrigin, letterId);
  const qr = useMemo(() => qrPath(encodeQr(linkText, "M")), [linkText]);
  const opensText = WRITE_COPY.cardOpens.replace(
    "{date}",
    formatLongDate(new Date(opensAt), browserTimeZone()),
  );
  // A sealed letter always carries a verified 64-char hex hash, so this is
  // defensive: a malformed hash shows pressed wax and no Fingerprint.
  const fingerprint = formatFingerprint(envelopeHash);

  function onSaveImage(): void {
    if (fingerprint === null) return;
    const svg = letterCardSvg({
      qr,
      title: LIVE_COPY.letterCardTitle,
      opensLabel: opensText,
      link: linkText,
      fingerprintLabel: LIVE_COPY.letterCardFingerprint,
      fingerprint,
      seal: { hash: envelopeHash },
    });
    downloadTextFile(svg, letterCardFileName(letterId), "image/svg+xml;charset=utf-8");
  }

  return (
    <section
      className={`${card.card} ${card.page}`}
      aria-labelledby={headingId}
      data-live-letter-card
      data-surface="paper"
      data-seal-hash={fingerprint !== null ? envelopeHash : undefined}
      data-paper=""
      data-wax-seal=""
    >
      <div className={card.head}>
        <h2 id={headingId} className={card.title}>
          {LIVE_COPY.letterCardTitle}
        </h2>
        {/* With the section this makes the two marks the layout check counts (UQ1). */}
        <div className={card.wax} data-wax-seal="">
          <Wax
            hash={envelopeHash}
            wax={wax}
            state="sealed"
            size={WAX_SIZE}
            alt=""
            shadow={false}
          />
        </div>
      </div>
      <p className={card.date}>{opensText}</p>
      <div className={card.qr} aria-hidden="true" data-live-card-qr>
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${qr.side} ${qr.side}`}
          shapeRendering="crispEdges"
          role="img"
        >
          <path fill="#000" d={qr.d} />
        </svg>
      </div>
      <p className={card.muted}>{WRITE_COPY.cardHint}</p>
      <p className={card.link} data-live-card-link>
        {linkText}
      </p>
      {fingerprint !== null ? (
        <>
          <p className={`${card.label} ${card.muted}`}>{LIVE_COPY.letterCardFingerprint}</p>
          <p className={card.fingerprint} translate="no" data-live-card-fingerprint>
            {fingerprint}
          </p>
        </>
      ) : null}
      <div className={`${card.actions} ${live.noPrint}`}>
        <button
          type="button"
          className={card.button}
          onClick={() => window.print()}
          data-live-print
        >
          {LIVE_COPY.printCard}
        </button>
        {fingerprint !== null ? (
          <button
            type="button"
            className={card.button}
            onClick={onSaveImage}
            data-live-save-image
          >
            {LIVE_COPY.saveCardImage}
          </button>
        ) : null}
      </div>
    </section>
  );
}
