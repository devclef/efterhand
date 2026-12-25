"use client";

import { useEffect, useState } from "react";
import { OpeningFlow } from "@/components/reveal/OpeningFlow";
import { takeBackupKeyFromLocation } from "@/lib/cards";

/**
 * The letter view on the Letter_Page (spec 06, design.md "Letter_Page").
 *
 * It renders the Opening_Flow for one letter ID: the reader
 * unlocks with a passkey or a backup key, and the letter opens after the
 * server releases the secret. The letter ID comes from the server page, which
 * checked its shape with `isLetterId`. The region label is the live copy's
 * `regionLabel`.
 *
 * The Still sealed and Unlock screens have the new look (spec 22). The rest of
 * the flow brings its own Scene when it is due, so this module loads none.
 *
 * This module imports no crypto module. The Opening_Flow loads crypto only
 * through its dynamic import.
 */
export function LiveLetter({
  letterId,
  appOrigin = "",
}: {
  letterId: string;
  /** APP_ORIGIN without a trailing slash, for the calendar file. */
  appOrigin?: string;
}) {
  // The backup key from the `#k=` fragment (R21.6). It is read and removed
  // from the address bar in the mount effect, before the flow renders, so no
  // request starts while the key is still in the URL. `undefined` means the
  // effect has not run yet, and the flow waits.
  const [backupKey, setBackupKey] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    // React Strict Mode runs this effect twice. The first run takes the key and
    // strips the fragment, so the second finds none: keep a key already held.
    // Updaters run twice too, so the location is read outside the updater.
    const taken = takeBackupKeyFromLocation(window);
    setBackupKey((held) => held ?? taken);
  }, []);

  if (backupKey === undefined) {
    return null;
  }

  return (
    <OpeningFlow
      letterId={letterId}
      appOrigin={appOrigin}
      initialBackupKey={backupKey ?? undefined}
    />
  );
}
