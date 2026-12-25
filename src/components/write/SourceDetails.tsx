// Where one official figure comes from, and its value as published. The same
// lines as `live/SourceDetailsList.tsx`, which has the old look's styles.

import type { Ref } from "react";

import { formatShortDate } from "@/components/ui/letter-date";

import { WRITE_COPY } from "./copy";
import { asPublished, type OfficialFigure } from "./figure-facts";
import styles from "./NumbersScreen.module.css";

export interface SourceDetailsProps {
  /** The figure's name on its row. */
  name: string;
  figure: OfficialFigure;
  summaryRef?: Ref<HTMLElement>;
}

export function SourceDetails({ name, figure, summaryRef }: SourceDetailsProps) {
  const label = WRITE_COPY.sourceDetailsOf
    .replace("{name}", () => name)
    .replace("{region}", () => figure.region);
  return (
    <details className={styles.details}>
      <summary ref={summaryRef} aria-label={label} className={styles.summary}>
        {WRITE_COPY.sourceDetails}
      </summary>
      <dl className={styles.source}>
        <dt>{WRITE_COPY.sourceName}</dt>
        <dd>{figure.source}</dd>
        <dt>{WRITE_COPY.sourceSeries}</dt>
        <dd>{figure.series_id}</dd>
        <dt>{WRITE_COPY.sourceLink}</dt>
        <dd>
          {/* Another tab: this page holds writing that is saved nowhere. */}
          <a
            href={figure.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className={styles.link}
          >
            {figure.source_url}
          </a>
        </dd>
        <dt>{WRITE_COPY.sourceRetrieved}</dt>
        <dd>{formatShortDate(figure.retrieved_at)}</dd>
      </dl>
      <p className={styles.published}>{asPublished(figure)}</p>
    </details>
  );
}
