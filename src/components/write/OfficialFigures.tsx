// The official figures a writer can add, one row each (spec 22, design.md
// "Numbers"). Every row has the same look, whichever way a figure moved.

import type { Ref } from "react";

import { TextButton } from "@/components/shell/TextButton";
import { Tick } from "@/components/shell/Tick";

import { WRITE_COPY } from "./copy";
import type { OfficialRow, OfficialView } from "./numbers-rules";
import styles from "./NumbersScreen.module.css";
import { SourceDetails } from "./SourceDetails";

export interface OfficialFiguresProps {
  id: string;
  view: OfficialView;
  /** One line: loading, not available or the limit. "" when there is none. */
  message: string;
  ticked: readonly string[];
  onToggle: (metricId: string) => void;
  onShowMore: () => void;
  /** For a row's box and its Source details. */
  boxRef?: (metricId: string) => Ref<HTMLInputElement>;
  detailsRef?: (metricId: string) => Ref<HTMLElement>;
}

export function OfficialFigures({
  id,
  view,
  message,
  ticked,
  onToggle,
  onShowMore,
  boxRef,
  detailsRef,
}: OfficialFiguresProps) {
  const row = ({ metricId, name, facts, figure }: OfficialRow) => {
    const checked = ticked.includes(metricId);
    const disabled = !checked && ticked.length >= view.limit;
    return (
      <li key={metricId} className={styles.row}>
        <Tick
          ref={boxRef?.(metricId)}
          name={`figure-${metricId}`}
          checked={checked}
          disabled={disabled}
          aria-describedby={disabled ? `${id}-message` : undefined}
          onChange={() => onToggle(metricId)}
          label={
            <>
              <span className={styles.name}>{name}</span>{" "}
              <span className={styles.facts}>{facts}</span>
            </>
          }
        />
        <SourceDetails name={name} figure={figure} summaryRef={detailsRef?.(metricId)} />
      </li>
    );
  };

  return (
    <section aria-labelledby={`${id}-heading`} className={styles.official}>
      <h2 id={`${id}-heading`} className={styles.officialHeading}>
        {WRITE_COPY.officialHeading}
      </h2>
      {view.hasFallback ? <p className={styles.note}>{WRITE_COPY.figuresNote}</p> : null}
      {view.groups.map(({ key, heading, rows }) => (
        <div key={key} className={styles.group}>
          {heading ? (
            <h3 id={`${id}-${key}`} className={styles.region}>
              {heading}
            </h3>
          ) : null}
          <ul aria-labelledby={heading ? `${id}-${key}` : `${id}-heading`} className={styles.rows}>
            {rows.map(row)}
          </ul>
        </div>
      ))}
      {view.hidden.length > 0 ? (
        <TextButton onClick={onShowMore}>
          {WRITE_COPY.showMore.replace("{n}", String(view.hidden.length))}
        </TextButton>
      ) : null}
      {/* Always there, so a screen reader hears it change. */}
      <p id={`${id}-message`} role="status" className={styles.note}>
        {message}
      </p>
    </section>
  );
}
