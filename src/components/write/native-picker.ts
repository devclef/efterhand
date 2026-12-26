// Opens the browser's own date picker for a field.

/**
 * True when the picker opened. False when the browser has none to open from a
 * script, or refuses: then the field itself has to be shown.
 */
export function openNativePicker(field: Partial<Pick<HTMLInputElement, "showPicker">> | null): boolean {
  if (!field?.showPicker) return false;
  try {
    field.showPicker();
    return true;
  } catch {
    return false;
  }
}
