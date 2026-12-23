/**
 * Clipboard writes for the Seal_Page. Nothing here reads the clipboard, and
 * nothing logs, stores or sends what is written to it.
 */

/** The one part of the browser clipboard used here. Undefined on a page without HTTPS. */
export type ClipboardWriter = Pick<Clipboard, "writeText"> | undefined;

/**
 * Copies `text` and says whether it worked. False when the browser has no
 * clipboard (as on a page without HTTPS), refuses the write, or throws.
 */
export async function copyText(clipboard: ClipboardWriter, text: string): Promise<boolean> {
  if (!clipboard) return false;
  try {
    await clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Replaces what is on the clipboard with an empty string and says whether it
 * worked. A clipboard history kept by the device is out of reach.
 */
export function clearClipboard(clipboard: ClipboardWriter): Promise<boolean> {
  return copyText(clipboard, "");
}
