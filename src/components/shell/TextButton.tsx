// The underlined button (spec 22, design.md "Controls"), as a native button or
// as a link.

import Link from "next/link";

import type { LinkButtonProps, NativeButtonProps } from "./Button";
import styles from "./TextButton.module.css";

export type TextButtonProps = NativeButtonProps | LinkButtonProps;

export function TextButton(props: TextButtonProps) {
  if (props.href !== undefined) return <Link {...props} className={styles.text} />;
  return <button type="button" {...props} className={styles.text} />;
}
