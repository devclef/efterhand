// The one-line field (spec 22, design.md "Controls").

import { useId, type ComponentProps } from "react";

import styles from "./Field.module.css";
import { Labelled, controlProps, type LabelledProps } from "./Labelled";
import shared from "./Labelled.module.css";

export type FieldProps = LabelledProps &
  Omit<ComponentProps<"input">, "className" | "style" | "children" | "aria-invalid">;

export function Field({
  label,
  hideLabel,
  hint,
  error,
  id,
  "aria-describedby": describedBy,
  ...input
}: FieldProps) {
  const ownId = useId();
  const fieldId = id ?? ownId;
  return (
    <Labelled id={fieldId} label={label} hideLabel={hideLabel} hint={hint} error={error}>
      <input
        {...input}
        {...controlProps(fieldId, { hint, error }, describedBy)}
        className={`${shared.control} ${styles.field}`}
      />
    </Labelled>
  );
}
