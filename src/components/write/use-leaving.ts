// Puts `leaving.ts` on the page (spec 22, Requirement 4.7). Call it once, in
// the component that stays mounted through all the writing steps.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import { useLeaveGuard } from "@/components/live/seal-step/leave-guard";
import type { HeaderAction, HeaderWordmark } from "@/components/shell/Header";
import type { LeaveDialogProps } from "@/components/shell/LeaveDialog";

import { WRITE_COPY } from "./copy";
import {
  HOME,
  goHome,
  goOn,
  goTo,
  pressWordmark,
  watchBack,
  watchLinks,
  watchRestored,
  type Heading,
} from "./leaving";

export interface Leaving {
  /** For `Header`. */
  wordmark: HeaderWordmark;
  action: HeaderAction;
  /** For `LeaveDialog`. */
  dialog: LeaveDialogProps;
  /** Goes to a page of this site and asks nothing. For when nothing can be lost. */
  goTo: (href: string) => void;
}

/**
 * `typed` is `hasAnythingTyped(draft)`. `oldStep` is true while a step in the
 * old look shows: its links do not take `wordmark`, so they are watched.
 */
export function useLeaving(typed: boolean, oldStep = false): Leaving {
  const router = useRouter();
  /** Where the writer is heading while the dialog asks, or null. */
  const [heading, setHeading] = useState<Heading | null>(null);
  /** The writer said yes, so nothing asks again. */
  const [confirmed, setConfirmed] = useState(false);

  useLeaveGuard(typed && !confirmed);

  useEffect(() => {
    // The browser can bring this page back later with its text still in it.
    if (confirmed) return watchRestored(window, () => setConfirmed(false));
    return watchBack(window, typed, () => setHeading("back"));
  }, [typed, confirmed]);

  useEffect(() => {
    if (!typed || confirmed || !oldStep) return;
    return watchLinks(window, () => setHeading("home"));
  }, [typed, confirmed, oldStep]);

  function leaveForHome() {
    if (typed) setHeading("home");
    else goHome(window.history, router);
  }

  function leave() {
    if (heading === null) return;
    // flushSync: the guards are gone before the page starts to leave.
    flushSync(() => {
      setHeading(null);
      setConfirmed(true);
    });
    goOn(heading, window.history, router);
  }

  return {
    wordmark: {
      label: WRITE_COPY.wordmark,
      href: HOME,
      onClick: (event) => pressWordmark(event, leaveForHome),
    },
    action: { label: WRITE_COPY.leave, onClick: leaveForHome },
    dialog: {
      open: heading !== null,
      title: WRITE_COPY.leaveTitle,
      text: WRITE_COPY.leaveBody,
      keepLabel: WRITE_COPY.keepWriting,
      leaveLabel: WRITE_COPY.leave,
      onKeep: () => setHeading(null),
      onLeave: leave,
    },
    goTo: (href) => goTo(href, window.history, router),
  };
}
