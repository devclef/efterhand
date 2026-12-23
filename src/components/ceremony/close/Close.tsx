// Feature: 07-judge-journey, spec 07 task 6 (design.md "Close")
//
// Close: the last Stage of the reveal. Reveal.tsx mounts it only once the
// figures have settled (R15.2). It reads no figure or answer and sends no
// event (R15.3, R15.5).
//
// Two kinds:
// - `live`: the spec 06 R18.6 note, rendered by LiveLockNote (R15.6, R17.11).
// - `real`: nothing. A Real_Letter gets no 30-second note (spec 08, R24.11).

import { LiveLockNote } from "@/components/live/LiveLockNote";

export type CloseProps = { kind: "live" } | { kind: "real" };

export function Close({ kind }: CloseProps) {
  return kind === "live" ? <LiveLockNote /> : null;
}
