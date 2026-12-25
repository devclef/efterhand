"use client";

// Your letters (spec 22, design.md "Your letters"): one press, one passkey
// prompt, then the list.
//
// The list and the names live in this component's state only. The token and the
// name key never leave `loadShelf`. Nothing is stored, so a reload is locked.

import { useRef, useState } from "react";
import { flushSync } from "react-dom";

import { useCryptoModule } from "@/components/live/useCryptoModule";
import { browserTimeZone } from "@/components/ui/letter-date";

import { loadShelf, type LoadShelfResult } from "./load-shelf";
import { requestShelf } from "./shelf-api";
import { afterResult, LOCKED, type ShelfState } from "./shelf-state";
import { markLettersOpened } from "./visit";
import { YourLettersView } from "./YourLettersView";

export interface YourLettersProps {
  /** The passkey relying-party ID (RP_ID). Empty when the server has none. */
  rpId: string;
}

export function YourLetters({ rpId }: YourLettersProps) {
  // Loaded before the press, so the prompt starts inside the press itself.
  const crypto = useCryptoModule();
  const [state, setState] = useState<ShelfState>(LOCKED);
  const [busy, setBusy] = useState(false);
  // A ref, so a second press in the same tick is ignored too.
  const running = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  function finish(result: LoadShelfResult) {
    running.current = false;
    if (result.kind === "open") markLettersOpened();
    const next = afterResult(result);
    // flushSync: the new heading must be on the page when focus lands.
    flushSync(() => {
      setState(next);
      setBusy(false);
    });
    if (next.kind !== state.kind) heading.current?.focus();
  }

  /** The only place a passkey prompt starts. */
  function show() {
    if (crypto === null || rpId === "" || running.current) return;
    running.current = true;
    // First, with no await before it: the browser wants the user's press.
    const loading = loadShelf({
      crypto,
      port: crypto.browserAuthenticatorPort,
      requestShelf,
      rpId,
      browserTimeZone: browserTimeZone(),
    });
    setBusy(true);
    void loading.then(finish, () => finish({ kind: "failed" }));
  }

  return (
    <YourLettersView
      state={state}
      available={rpId !== ""}
      ready={crypto !== null}
      busy={busy}
      onShow={show}
      headingRef={heading}
    />
  );
}
