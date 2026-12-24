// The large button (spec 22, design.md "Controls"): filled or outlined, as a
// native button or as a link that looks the same.

import Link from "next/link";
import type { ComponentProps } from "react";

import styles from "./Button.module.css";

type Styling = "className" | "style";

export type NativeButtonProps = Omit<ComponentProps<"button">, Styling> & {
  href?: never;
};

/** A link cannot be disabled. Show a disabled button, or no link at all. */
export type LinkButtonProps = Omit<ComponentProps<typeof Link>, Styling> & {
  disabled?: never;
  "aria-disabled"?: never;
  type?: never;
};

export type ButtonProps = (NativeButtonProps | LinkButtonProps) & {
  /** One filled button per screen: it carries `data-primary`. */
  variant: "filled" | "outlined";
};

export function Button({ variant, ...props }: ButtonProps) {
  const shared = {
    className: `${styles.button} ${styles[variant]}`,
    "data-primary": variant === "filled" ? "" : undefined,
  };
  if (props.href !== undefined) return <Link {...props} {...shared} />;
  return <button type="button" {...props} {...shared} />;
}
