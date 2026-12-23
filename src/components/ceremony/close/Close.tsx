//
// Close: the last Stage of the reveal. Reveal.tsx mounts it only once the
// figures have settled. It reads no figure or answer and sends no
// event.
//
// Two kinds:
// - `live`: the 30-second lock note, rendered by LiveLockNote.
// - `real`: nothing. A Real_Letter gets no 30-second note.

import { LiveLockNote } from "@/components/live/LiveLockNote";

export type CloseProps = { kind: "live" } | { kind: "real" };

export function Close({ kind }: CloseProps) {
  return kind === "live" ? <LiveLockNote /> : null;
}
