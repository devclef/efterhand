// What `useLeaving` gives a screen, for tests that only render one.

import { WRITE_COPY } from "./copy";
import type { Leaving } from "./use-leaving";

export function leavingFor(open = false): Leaving {
  return {
    wordmark: { label: WRITE_COPY.wordmark, href: "/", onClick() {} },
    action: { label: WRITE_COPY.leave, onClick() {} },
    dialog: {
      open,
      title: WRITE_COPY.leaveTitle,
      text: WRITE_COPY.leaveBody,
      keepLabel: WRITE_COPY.keepWriting,
      leaveLabel: WRITE_COPY.leave,
      onKeep() {},
      onLeave() {},
    },
    goTo() {},
  };
}
