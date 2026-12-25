// A number of the writer's own (spec 22, design.md "Numbers"). It is never
// shown as an official figure.

import type { Ref } from "react";

import type { SelfReportedField, SelfReportedRow } from "@/components/live/write-draft";
import { Field } from "@/components/shell/Field";

import { WRITE_COPY } from "./copy";
import type { OwnNumberProblems } from "./numbers-rules";
import styles from "./NumbersScreen.module.css";

const LABEL: Record<SelfReportedField, string> = {
  name: WRITE_COPY.ownName,
  value: WRITE_COPY.ownAmount,
  unit: WRITE_COPY.ownUnit,
  region: WRITE_COPY.ownRegion,
  period: WRITE_COPY.ownPeriod,
};

export interface OwnNumberProps {
  id: string;
  /** What the fields show, the prefilled period included. */
  row: SelfReportedRow;
  /** What to say about it, or null. */
  problems: OwnNumberProblems | null;
  onChange: (field: SelfReportedField, text: string) => void;
  fieldRef?: (field: SelfReportedField) => Ref<HTMLInputElement>;
}

export function OwnNumber({ id, row, problems, onChange, fieldRef }: OwnNumberProps) {
  const unfinished = problems?.unfinished ?? false;
  // No maxLength: it counts an emoji as two. No inputMode either: a decimal
  // keypad can have a comma and no point, and the rule asks for a point.
  const field = (name: SelfReportedField) => (
    <Field
      ref={fieldRef?.(name)}
      name={`own-${name}`}
      type="text"
      autoComplete="off"
      label={LABEL[name]}
      error={problems?.words[name]}
      aria-describedby={unfinished && problems?.words[name] ? `${id}-unfinished` : undefined}
      value={row[name]}
      onChange={(event) => onChange(name, event.target.value)}
    />
  );
  return (
    <section aria-labelledby={`${id}-heading`} className={styles.own}>
      <h2 id={`${id}-heading`} className={styles.ownHeading}>
        {WRITE_COPY.ownHeading}
      </h2>
      <div className={styles.three}>
        {field("name")}
        {field("value")}
        {field("unit")}
      </div>
      <div className={styles.two}>
        {field("region")}
        {field("period")}
      </div>
      {unfinished ? (
        <p id={`${id}-unfinished`} className={styles.problem}>
          {WRITE_COPY.ownUnfinished}
        </p>
      ) : null}
      <p className={styles.note}>{WRITE_COPY.ownNote}</p>
    </section>
  );
}
