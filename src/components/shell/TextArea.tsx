// The field for longer text (spec 22, design.md "Controls").

import { useId, type ComponentProps } from "react";

import styles from "./TextArea.module.css";
import { Labelled, controlProps, type LabelledProps } from "./Labelled";
import shared from "./Labelled.module.css";

export type TextAreaProps = LabelledProps &
  Omit<ComponentProps<"textarea">, "className" | "style" | "children" | "aria-invalid">;

export function TextArea({
  label,
  hideLabel,
  hint,
  error,
  id,
  "aria-describedby": describedBy,
  ...area
}: TextAreaProps) {
  const ownId = useId();
  const fieldId = id ?? ownId;
  return (
    <Labelled id={fieldId} label={label} hideLabel={hideLabel} hint={hint} error={error}>
      <textarea
        {...area}
        {...controlProps(fieldId, { hint, error }, describedBy)}
        className={`${shared.control} ${styles.area}`}
      />
    </Labelled>
  );
}
